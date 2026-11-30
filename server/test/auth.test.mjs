import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api, signUp } from "./helpers.mjs";

test("auth: health, sign-up, me, sign-in, duplicate, wrong password, sign-out", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const health = await api(baseUrl, "GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.payload.ok, true);
    assert.equal(typeof health.payload.version, "number");

    // me without a token -> null user
    const anon = await api(baseUrl, "GET", "/api/auth/me");
    assert.equal(anon.status, 200);
    assert.equal(anon.payload.user, null);

    // sign-up
    const { token, user } = await signUp(baseUrl, "auth-test@example.com");
    assert.ok(token);
    assert.equal(user.email, "auth-test@example.com");

    // me with the token
    const me = await api(baseUrl, "GET", "/api/auth/me", { token });
    assert.equal(me.status, 200);
    assert.equal(me.payload.user.email, "auth-test@example.com");

    // duplicate sign-up rejected
    const dup = await api(baseUrl, "POST", "/api/auth/signUp", {
      body: { email: "auth-test@example.com", password: "password-123" },
    });
    assert.equal(dup.status, 400);

    // short password rejected
    const short = await api(baseUrl, "POST", "/api/auth/signUp", {
      body: { email: "short@example.com", password: "short" },
    });
    assert.equal(short.status, 400);

    // wrong password rejected
    const wrong = await api(baseUrl, "POST", "/api/auth/signIn", {
      body: { email: "auth-test@example.com", password: "nope-nope-nope" },
    });
    assert.equal(wrong.status, 400);

    // sign-in works
    const inRes = await api(baseUrl, "POST", "/api/auth/signIn", {
      body: { email: "auth-test@example.com", password: "password-123" },
    });
    assert.equal(inRes.status, 200);
    assert.ok(inRes.payload.token);

    // sign-out invalidates the token
    const out = await api(baseUrl, "POST", "/api/auth/signOut", { token });
    assert.equal(out.status, 200);
    const meAfter = await api(baseUrl, "GET", "/api/auth/me", { token });
    assert.equal(meAfter.payload.user, null);
  } finally {
    await stop();
  }
});

test("auth: OAuth start without credentials is a clean 400, not a crash", async () => {
  const { baseUrl, stop } = await startServer({
    AUTH_GITHUB_ID: "",
    AUTH_GITHUB_SECRET: "",
    AUTH_GOOGLE_ID: "",
    AUTH_GOOGLE_SECRET: "",
  });
  try {
    for (const provider of ["github", "google"]) {
      const res = await fetch(`${baseUrl}/api/auth/oauth/${provider}`, { redirect: "manual" });
      assert.equal(res.status, 400);
    }
  } finally {
    await stop();
  }
});
