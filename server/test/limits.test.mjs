import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-ai.mjs")).href}`;
const register = (baseUrl, email) =>
  api(baseUrl, "POST", "/api/auth/signUp", { body: { email, password: "password-123" } });

async function run(baseUrl, token, kind, ref, args) {
  return api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
}

async function aiCall(baseUrl, token) {
  const project = await run(baseUrl, token, "mutation", "projects.create", { name: "p" });
  return run(baseUrl, token, "action", "ciGenerator.generateSmokeTests", { projectId: project.payload.result });
}

test("nobody can password-register the founder address", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const res = await register(baseUrl, "PatriotNewsActivism@gmail.com");
    assert.equal(res.status, 403);
  } finally { await stop(); }
});

test("sign-ups are capped per address and per day", async () => {
  const { baseUrl, stop } = await startServer({ SIGNUPS_PER_IP_DAY: "2", SIGNUPS_PER_DAY: "3" });
  const from = (ip, email) => fetch(`${baseUrl}/api/auth/signUp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: JSON.stringify({ email, password: "password-123" }),
  }).then((r) => r.status);
  try {
    assert.equal(await from("1.1.1.1", "a@x.com"), 200);
    assert.equal(await from("1.1.1.1", "b@x.com"), 200);
    assert.equal(await from("1.1.1.1", "c@x.com"), 429);
    assert.equal(await from("9.9.9.9, 2.2.2.2", "d@x.com"), 200);
    assert.equal(await from("3.3.3.3", "e@x.com"), 429); // daily total
    const signIn = await api(baseUrl, "POST", "/api/auth/signIn", { body: { email: "a@x.com", password: "password-123" } });
    assert.equal(signIn.status, 200);
  } finally { await stop(); }
});

test("an AI action outside chat stops at the per-user daily cap", async () => {
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE, GROQ_API_KEY: "test", AI_CALLS_PER_USER_DAY: "2",
  });
  try {
    const { token } = await signUp(baseUrl, "u@x.com");
    assert.equal((await aiCall(baseUrl, token)).status, 200);
    assert.equal((await aiCall(baseUrl, token)).status, 200);
    const third = await aiCall(baseUrl, token);
    assert.match(third.payload.error ?? "", /daily AI limit/i);
  } finally { await stop(); }
});

test("new accounts cannot get around the free-tier daily total", async () => {
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE, GROQ_API_KEY: "test", AI_CALLS_TOTAL_DAY: "1",
  });
  try {
    const one = await signUp(baseUrl, "one@x.com");
    const two = await signUp(baseUrl, "two@x.com");
    assert.equal((await aiCall(baseUrl, one.token)).status, 200);
    assert.match((await aiCall(baseUrl, two.token)).payload.error ?? "", /daily AI limit/i);
  } finally { await stop(); }
});
