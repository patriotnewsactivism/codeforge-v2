import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api, signUp } from "./helpers.mjs";

async function getRun(baseUrl, token, runId) {
  const res = await api(baseUrl, "POST", "/api/query", {
    token,
    body: { path: "relay.getRun", args: { runId } },
  });
  assert.equal(res.status, 200, JSON.stringify(res.payload));
  return res.payload.result;
}

// A stand-in key and model, so no test depends on the machine or the network.
const FAKE_KEYS = {
  OPENROUTER_API_KEY: "test",
  NODE_OPTIONS: `--import ${new URL("./fake-ai.mjs", import.meta.url).href}`,
};

test("relay registry seeds and reports reachability (workers routable, judges blocked)", async () => {
  const { baseUrl, stop } = await startServer(FAKE_KEYS);
  try {
    const { token } = await signUp(baseUrl, "relay-models@example.com");
    const res = await api(baseUrl, "POST", "/api/query", {
      token,
      body: { path: "relay.listModels", args: {} },
    });
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    const models = res.payload.result;
    assert.equal(models.length, 4);
    const workers = models.filter(m => m.role === "worker");
    const judges = models.filter(m => m.role === "judge");
    assert.equal(workers.length, 2);
    assert.equal(judges.length, 2);
    for (const w of workers) {
      assert.equal(w.keyAvailable, true, `${w.modelId} should have the platform OpenRouter key`);
      assert.equal(w.routable, true, `${w.modelId} should be routable`);
    }
    for (const j of judges) {
      assert.equal(j.routable, false, `${j.modelId} must not be routable without a paid key`);
      assert.equal(j.keyAvailable, false, `${j.modelId} has no paid key on file`);
      // Free tier blocks judges by tier first; the key gap is the second reason.
      assert.match(j.blockedReason, /Pro \(\$20/);
    }
    // Free tier never routes to judges.
    assert.ok(judges.every(j => j.blockedReason.length > 0));
  } finally {
    await stop();
  }
});

test("relay startRun validates its input", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const { token } = await signUp(baseUrl, "relay-validate@example.com");
    const bad = async args =>
      api(baseUrl, "POST", "/api/mutation", {
        token,
        body: { path: "relay.startRun", args },
      });

    const empty = await bad({ goal: "   " });
    assert.equal(empty.status, 400);
    assert.match(empty.payload.error, /goal is required/i);

    const zeroCap = await bad({ goal: "hi", costCap: 0 });
    assert.equal(zeroCap.status, 400);
    assert.match(zeroCap.payload.error, /greater than 0/i);

    const badCap = await bad({ goal: "hi", hopCap: 11 });
    assert.equal(badCap.status, 400);
    assert.match(badCap.payload.error, /hopCap/i);

    const badTag = await bad({ goal: "hi", capabilities: ["teleport"] });
    assert.equal(badTag.status, 400);
    assert.match(badTag.payload.error, /Unknown capability tag/i);
  } finally {
    await stop();
  }
});

test("relay run needing web-search ends with no model can answer this", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const { token } = await signUp(baseUrl, "relay-nosearch@example.com");
    const started = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: {
        path: "relay.startRun",
        args: { goal: "What is the current Vercel Hobby function limit?", capabilities: ["web-search"] },
      },
    });
    assert.equal(started.status, 200, JSON.stringify(started.payload));
    const run = await getRun(baseUrl, token, started.payload.result);
    assert.equal(run.run.status, "failed");
    assert.equal(run.run.stopReason, "no model can answer this");
    assert.equal(run.hops.length, 0);
  } finally {
    await stop();
  }
});

test("relay stopRun stops a run; approval mutations reject non-waiting runs; runs are private", async () => {
  const { baseUrl, stop } = await startServer(FAKE_KEYS);
  try {
    const { token } = await signUp(baseUrl, "relay-owner@example.com");
    const { token: otherToken } = await signUp(baseUrl, "relay-other@example.com");
    const started = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: { path: "relay.startRun", args: { goal: "Summarize relay in one sentence." } },
    });
    assert.equal(started.status, 200, JSON.stringify(started.payload));
    const runId = started.payload.result;

    const stopped = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: { path: "relay.stopRun", args: { runId } },
    });
    assert.equal(stopped.status, 200, JSON.stringify(stopped.payload));
    assert.equal(stopped.payload.result.status, "stopped");

    const approve = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: { path: "relay.approveScope", args: { runId, scope: "write" } },
    });
    assert.equal(approve.status, 400);
    assert.match(approve.payload.error, /not waiting for approval/i);

    const deny = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: { path: "relay.denyScope", args: { runId } },
    });
    assert.equal(deny.status, 400);
    assert.match(deny.payload.error, /not waiting for approval/i);

    // Another user cannot read the run.
    const stolen = await api(baseUrl, "POST", "/api/query", {
      token: otherToken,
      body: { path: "relay.getRun", args: { runId } },
    });
    assert.equal(stolen.status, 403); // refused at the access boundary
    assert.match(stolen.payload.error, /not found/i);
  } finally {
    await stop();
  }
});

test("relay runs end to end on free models (live OpenRouter :free)", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const { token } = await signUp(baseUrl, "relay-e2e@example.com");
    const started = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: {
        path: "relay.startRun",
        args: {
          goal: "Answer in one short sentence: what is 2 + 2?",
          hopCap: 3,
          costCap: 2,
        },
      },
    });
    assert.equal(started.status, 200, JSON.stringify(started.payload));
    const runId = started.payload.result;

    let run = await getRun(baseUrl, token, runId);
    if (run.run.status === "failed" && run.run.stopReason === "no model can answer this") {
      // No usable model key in this environment (e.g. local run without
      // OPENROUTER_API_KEY). The loop cannot be exercised — skip, do not fail.
      console.log("relay e2e skipped: no model key available in this environment");
      return;
    }

    const finished = await api(baseUrl, "POST", "/api/action", {
      token,
      body: { path: "relay.runRelay", args: { runId } },
    });
    assert.equal(finished.status, 200, JSON.stringify(finished.payload));
    const result = finished.payload.result;
    assert.ok(["done", "failed"].includes(result.status), `unexpected status ${result.status}`);
    assert.ok(result.hopCount >= 1, "expected at least one hop");
    assert.equal(typeof result.costSoFar, "number");

    run = await getRun(baseUrl, token, runId);
    assert.ok(run.hops.length >= 1);
    const hop = run.hops[0];
    assert.match(hop.modelId, /or-(nemotron-3-ultra|flint)-free/);
    assert.equal(typeof hop.costUsd, "number");
    assert.equal(hop.costUsd, 0, "free models cost $0");
    assert.ok(run.events.length >= 2, "expected run_started + hop events");
    if (result.status === "done") {
      assert.ok((result.output ?? "").length > 0, "done run should carry output");
    }
  } finally {
    await stop();
  }
});
