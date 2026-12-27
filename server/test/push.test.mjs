import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-github-push.mjs")).href}`;

async function withProject(write, body) {
  const log = path.join(os.tmpdir(), `gh-${process.pid}-${write}-${Math.random()}.log`);
  fs.writeFileSync(log, "");
  const { baseUrl, stop } = await startServer({ NODE_OPTIONS: FAKE, GH_LOG: log, GH_WRITE: write, GROQ_API_KEY: "test" });
  try {
    const { token } = await signUp(baseUrl, "g@x.com");
    const run = (kind, ref, args) => api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
    await run("mutation", "github.saveToken", { token: "users-own-token" });
    const projectId = (await run("mutation", "projects.create", { name: "p" })).payload.result;
    await run("mutation", "projects.setGithubRepo", { projectId, githubRepo: "o/r" });
    await body({ run, projectId, writes: () => fs.readFileSync(log, "utf8") });
  } finally {
    await stop();
    fs.rmSync(log, { force: true });
  }
}

const push = (run, projectId) =>
  run("action", "git.pushToGitHub", { projectId, repoFullName: "o/r", branchName: "agent/x", commitMessage: "m", createPR: true });

test("a push GitHub refuses is reported as refused and not recorded", () =>
  withProject("deny", async ({ run, projectId }) => {
    const res = (await push(run, projectId)).payload.result;
    assert.equal(res.success, false, JSON.stringify(res));
    assert.match(res.error, /403|not accessible/i);
    const commits = (await run("query", "git.listCommits", { projectId })).payload.result;
    assert.deepEqual(commits, []);
  }));

test("a push GitHub accepts is reported with its commit", () =>
  withProject("ok", async ({ run, projectId }) => {
    const res = (await push(run, projectId)).payload.result;
    assert.equal(res.success, true, JSON.stringify(res));
    assert.equal(res.commitSha, "abc123");
  }));

test("a swarm run never writes to GitHub by itself", () =>
  withProject("ok", async ({ run, projectId, writes }) => {
    const res = await run("action", "agents.runMultiAgent", { projectId, prompt: "tidy up" });
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    assert.equal(writes(), "");
    const thoughts = (await run("query", "agentThoughts.listRecent", { projectId, limit: 100 })).payload.result;
    assert.ok(thoughts.some((t) => /nothing was pushed/i.test(t.content)), "says it did not push");
  }));

test("the error fixer changes the file but opens no pull request", () =>
  withProject("ok", async ({ run, projectId, writes }) => {
    const incidentId = (await run("mutation", "errorIngestion.recordIncident", {
      projectId, source: "webhook", errorType: "TypeError", errorMessage: "boom",
      affectedFile: "script.js", environment: "test", occurrenceCount: 1,
      rawPayload: "{}", fingerprint: "f1",
    })).payload.result;
    const res = await run("action", "errorIngestion.autoFix", { projectId, incidentId, repoFullName: "o/r" });
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    assert.equal(res.payload.result.success, true, JSON.stringify(res.payload));
    assert.equal(writes(), "");
  }));
