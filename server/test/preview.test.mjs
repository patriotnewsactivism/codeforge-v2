import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer, api } from "./helpers.mjs";

// The seed test user's password lives in the ported backend source
// (server/functions/seedTestUser.ts); read it from there rather than
// duplicating a credential into this test.
function seedTestPassword() {
  const source = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "functions", "seedTestUser.ts"),
    "utf8",
  );
  const match = source.match(/password:\s*"([^"]+)"/);
  if (!match) throw new Error("could not read the seed test password from server/functions/seedTestUser.ts");
  return match[1];
}

test("preview mode: test user is seeded and test sign-in works", async () => {
  const { baseUrl, stop } = await startServer({ IS_PREVIEW: "true" });
  try {
    // Seeding also runs at startup in preview mode, so this call should
    // report the user already exists — either way it must succeed.
    const seeded = await api(baseUrl, "POST", "/api/action", {
      body: { path: "seedTestUser.seedTestUser", args: {} },
    });
    assert.equal(seeded.status, 200, JSON.stringify(seeded.payload));
    assert.equal(seeded.payload.result.success, true);

    const signedIn = await api(baseUrl, "POST", "/api/auth/test/signIn", {
      body: { email: "agent-c96b4570@test.local", password: seedTestPassword() },
    });
    assert.equal(signedIn.status, 200, JSON.stringify(signedIn.payload));
    assert.ok(signedIn.payload.token);
    assert.equal(signedIn.payload.user.email, "agent-c96b4570@test.local");

    const me = await api(baseUrl, "GET", "/api/auth/me", { token: signedIn.payload.token });
    assert.equal(me.payload.user.email, "agent-c96b4570@test.local");
  } finally {
    await stop();
  }
});

test("test sign-in is disabled outside preview mode", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const res = await api(baseUrl, "POST", "/api/auth/test/signIn", {
      body: { email: "agent-c96b4570@test.local", password: "whatever-123" },
    });
    assert.equal(res.status, 404);
  } finally {
    await stop();
  }
});
