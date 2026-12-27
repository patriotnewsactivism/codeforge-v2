import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { startServer, api, signUp } from "./helpers.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

async function loadReport() {
  const source = fs.readFileSync(path.join(here, "..", "functions", "lib", "missionReport.ts"), "utf8");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

const call = (tool, file, status = "done", result = "") => ({
  tool, args: JSON.stringify({ path: file }), status, result,
});

test("mission report: warns when the agent names a file it did not change", async () => {
  const { buildMissionSummary } = await loadReport();
  const summary = buildMissionSummary({
    result: "Added the button to index.html and click handling in script.js",
    toolCalls: [call("edit_file", "index.html", "error"), call("edit_file", "index.html")],
    projectPaths: ["index.html", "script.js", "styles.css"],
  });
  assert.doesNotMatch(summary, /Mission complete/);
  assert.match(summary, /did not change `script\.js`/);
  assert.match(summary, /\*\*Files modified:\*\* `index\.html`/);
});

test("mission report: failed writes and blocked deletes are not listed", async () => {
  const { buildMissionSummary } = await loadReport();
  const summary = buildMissionSummary({
    result: "Done. Built with Node.js.",
    toolCalls: [
      call("create_file", "a.js", "error"),
      call("delete_file", "old.css", "done", "Delete rejected by debate"),
    ],
    projectPaths: ["old.css"],
  });
  assert.doesNotMatch(summary, /Mission complete|Files (created|modified|deleted)|Node\.js`/);
  assert.match(summary, /no files were changed/i);
});

test("mission report: a clean run still says complete", async () => {
  const { buildMissionSummary } = await loadReport();
  const summary = buildMissionSummary({
    result: "Created `app.js` and updated src/index.html.",
    toolCalls: [call("create_file", "app.js"), call("edit_file", "src/index.html")],
    projectPaths: ["app.js", "src/index.html"],
  });
  assert.match(summary, /Mission complete/);
  assert.doesNotMatch(summary, /did not change/);
});

test("a new mission's tool calls are found in a project with a long history", async () => {
  const { baseUrl, stop } = await startServer();
  try {
    const user = await signUp(baseUrl, "carol@test.local");
    const run = (kind, p, args) => api(baseUrl, "POST", `/api/${kind}`, { token: user.token, body: { path: p, args } });
    const projectId = (await run("mutation", "projects.create", { name: "busy" })).payload.result;
    const add = (missionId) => run("mutation", "engine.createToolCall", {
      projectId, missionId, agentId: "a", agentName: "A", tool: "edit_file", args: "{}", status: "done",
    });
    for (let i = 0; i < 205; i++) await add("old");
    const added = await add("new");
    assert.equal(added.status, 200, JSON.stringify(added.payload));
    const listed = await run("query", "engine.listToolCalls", { projectId, missionId: "new" });
    assert.equal(listed.payload.result.length, 1, JSON.stringify(listed.payload).slice(0, 300));
  } finally {
    await stop();
  }
});
