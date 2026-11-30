import test from "node:test";
import assert from "node:assert/strict";
import { startServer, api, signUp } from "./helpers.mjs";

test("query + mutation round-trip through the HTTP API (projects)", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const { token } = await signUp(baseUrl, "api-test@example.com");

    // Unauthenticated list returns [] (handler returns [] without a user).
    const anonList = await api(baseUrl, "POST", "/api/query", {
      body: { path: "projects.list", args: {} },
    });
    assert.equal(anonList.status, 200);
    assert.deepEqual(anonList.payload.result, []);

    // Mutation without a token is rejected by the handler.
    const anonCreate = await api(baseUrl, "POST", "/api/mutation", {
      body: { path: "projects.create", args: { name: "nope" } },
    });
    assert.equal(anonCreate.status, 400);
    assert.match(anonCreate.payload.error, /Not authenticated/);

    // Create a project.
    const created = await api(baseUrl, "POST", "/api/mutation", {
      token,
      body: { path: "projects.create", args: { name: "demo-project" } },
    });
    assert.equal(created.status, 200, JSON.stringify(created.payload));
    const projectId = created.payload.result;
    assert.match(projectId, /^projects:/);

    // List shows it.
    const list = await api(baseUrl, "POST", "/api/query", {
      token,
      body: { path: "projects.list", args: {} },
    });
    assert.equal(list.status, 200);
    assert.equal(list.payload.result.length, 1);
    assert.equal(list.payload.result[0].name, "demo-project");

    // Get by id.
    const got = await api(baseUrl, "POST", "/api/query", {
      token,
      body: { path: "projects.get", args: { projectId } },
    });
    assert.equal(got.status, 200);
    assert.equal(got.payload.result.name, "demo-project");

    // Unknown function path -> 400.
    const unknown = await api(baseUrl, "POST", "/api/query", {
      token,
      body: { path: "nope.nope", args: {} },
    });
    assert.equal(unknown.status, 400);
    assert.match(unknown.payload.error, /not found/);

    // Malformed path -> 400.
    const bad = await api(baseUrl, "POST", "/api/query", {
      token,
      body: { path: "nondotted", args: {} },
    });
    assert.equal(bad.status, 400);
  } finally {
    await stop();
  }
});
