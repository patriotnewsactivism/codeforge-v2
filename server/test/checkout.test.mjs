import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-stripe.mjs")).href}`;

test("checkout is tied to the signed-in buyer, whatever the browser sends", async () => {
  const log = path.join(os.tmpdir(), `stripe-${process.pid}.log`);
  const { baseUrl, stop } = await startServer({ NODE_OPTIONS: FAKE, STRIPE_LOG: log, STRIPE_SECRET_KEY: "test" });
  try {
    const { token } = await signUp(baseUrl, "buyer@x.com");
    const res = await api(baseUrl, "POST", "/api/action", {
      token,
      body: { path: "stripe.createCheckoutSession", args: { plan: "pro", email: "someone@else.com" } },
    });
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    const sent = new URLSearchParams(fs.readFileSync(log, "utf8"));
    assert.match(sent.get("metadata[userId]") ?? "", /^users:/);
    assert.equal(sent.get("metadata[plan]"), "pro");
    assert.equal(sent.get("customer_email"), "buyer@x.com");
    assert.equal(sent.get("managed_payments[enabled]"), "false");
  } finally {
    await stop();
    fs.rmSync(log, { force: true });
  }
});
