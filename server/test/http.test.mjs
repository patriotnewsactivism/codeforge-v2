import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api } from "./helpers.mjs";

test("http actions: stripe webhook exists (400 on bad signature, not 404)", async () => {
  const { baseUrl, stop } = await startServer({ STRIPE_WEBHOOK_SECRET: "whsec_test" });
  try {
    const res = await fetch(`${baseUrl}/http/stripe/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
      body: JSON.stringify({ type: "checkout.session.completed", data: { object: {} } }),
    });
    // No valid Stripe signature -> the handler returns 400 "Invalid signature".
    assert.equal(res.status, 400);
    assert.match(await res.text(), /Invalid signature/);

    // Unknown /http route -> 404.
    const missing = await fetch(`${baseUrl}/http/no-such-route`);
    assert.equal(missing.status, 404);
  } finally {
    await stop();
  }
});

test("http actions: swarm routes exist and enforce the orchestrator secret", async () => {
  const { baseUrl, stop } = await startServer({ RAILWAY_ORCHESTRATOR_SECRET: "orch-secret" });
  try {
    // No bearer secret -> 401 from the route itself (route exists).
    const noAuth = await fetch(`${baseUrl}/http/api/swarm/tasks/pending`);
    assert.equal(noAuth.status, 401);

    // Wrong secret -> 401.
    const wrong = await fetch(`${baseUrl}/http/api/swarm/tasks/pending`, {
      headers: { Authorization: "Bearer wrong" },
    });
    assert.equal(wrong.status, 401);

    // Right secret -> 200 with an (empty) task list.
    const ok = await fetch(`${baseUrl}/http/api/swarm/tasks/pending`, {
      headers: { Authorization: "Bearer orch-secret" },
    });
    assert.equal(ok.status, 200);
    const payload = await ok.json();
    assert.ok(Array.isArray(payload.tasks));
  } finally {
    await stop();
  }
});
