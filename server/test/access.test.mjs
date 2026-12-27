import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api, signUp } from "./helpers.mjs";

const call = (base, kind, path, args, token) =>
  api(base, "POST", `/api/${kind}`, { token, body: { path, args } });

test("outsiders cannot reach private data, keys or plans", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const alice = await signUp(baseUrl, "alice@test.local");
    const bob = await signUp(baseUrl, "bob@test.local");
    const aliceId = alice.user._id;
    // Ids are base36, so keep creating until this one contains a letter.
    let projectId = "";
    for (let i = 0; i < 40 && !/:.*[a-z]/.test(projectId); i++) {
      projectId = (await call(baseUrl, "mutation", "projects.create", { name: "secret" }, alice.token)).payload.result;
    }
    assert.match(projectId, /:.*[a-z]/);
    assert.match(projectId, /^projects:/);
    const own = await call(baseUrl, "mutation", "files.create", { projectId, path: "a.txt", name: "a.txt", content: "PRIVATE", language: "text" }, alice.token);
    assert.equal(own.status, 200, JSON.stringify(own.payload));

    const attacks = [
      ["query", "files.listByProjectInternal", { projectId }],
      ["mutation", "files.createInternal", { projectId, path: "x", name: "x", content: "x", language: "text" }],
      ["query", "apiKeys.getAllKeysForUser", { userId: aliceId }],
      ["mutation", "apiKeys.upsertKey", { userId: aliceId, provider: "openai", key: "sk-x", source: "manual" }],
      ["mutation", "stripe.upsertSubscription", { userId: aliceId, planKey: "power", stripeCustomerId: "cus_x", stripeSubscriptionId: "sub_x", status: "active" }],
      ["query", "planner.listWorkItems", { projectId }],
      ["query", "files.listByProject", { projectId }],
    ];
    for (const token of [undefined, bob.token]) {
      for (const [kind, path, args] of attacks) {
        const res = await call(baseUrl, kind, path, args, token);
        const who = token ? "bob" : "anonymous";
        assert.notEqual(res.status, 200, `${who} got ${path}: ${JSON.stringify(res.payload)}`);
        assert.ok(!JSON.stringify(res.payload).includes("PRIVATE"), `${who} read via ${path}`);
      }
    }

    // Paid web search is not open to signed-out callers.
    const search = await call(baseUrl, "action", "webSearch.search", { query: "x" });
    assert.notEqual(search.status, 200);

    // The owner and signed-out visitors keep what they need.
    const mine = await call(baseUrl, "query", "files.listByProject", { projectId }, alice.token);
    assert.equal(mine.status, 200);
    assert.ok(mine.payload.result.some((f) => f.content === "PRIVATE"));
    for (const path of ["auth.currentUser", "limits.getMyLimits", "auth.enabledOAuthProviders"]) {
      const res = await call(baseUrl, "query", path, {});
      assert.equal(res.status, 200, `${path}: ${JSON.stringify(res.payload)}`);
    }
  } finally {
    await stop();
  }
});
