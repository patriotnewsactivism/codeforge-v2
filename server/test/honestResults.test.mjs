import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-ai-script.mjs")).href}`;
const call = (tool, args) => JSON.stringify({ tool, args });
const done = call("complete_task", { summary: "Updated script.js." });

async function mission(replies) {
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE, GROQ_API_KEY: "test", FAKE_AI_REPLIES: JSON.stringify(replies),
  });
  const run = (token, kind, ref, args) =>
    api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
  try {
    const { token } = await signUp(baseUrl, "h@x.com");
    const projectId = (await run(token, "mutation", "projects.create", { name: "p" })).payload.result;
    const res = await run(token, "action", "engine.runMission", { projectId, prompt: "edit script.js", role: "coder" });
    const files = (await run(token, "query", "files.listByProject", { projectId })).payload.result;
    return { out: res.payload.result, script: files.find((f) => f.path === "script.js").content };
  } finally {
    await stop();
  }
}

test("a reply with raw line breaks inside its text is still applied", async () => {
  const raw = '{"tool":"edit_file","args":{"path":"script.js","content":"let a = {};\nlet b = 2;\t// {x}"}}';
  const { out, script } = await mission([raw, done]);
  assert.equal(script, "let a = {};\nlet b = 2;\t// {x}");
  assert.match(out, /Mission complete/);
});

test("an unreadable reply is reported, not passed off as done", async () => {
  const broken = '{"tool":"edit_file","args":{"path":"script.js","content":"say "hi" }';
  const { out } = await mission([broken, done, done]);
  assert.match(out, /could not be read/);
  assert.doesNotMatch(out, /Mission complete/);
});

test("a mission that never finishes says so", async () => {
  const { out } = await mission([call("list_files", {})]);
  assert.match(out, /Mission did not finish/);
  assert.match(out, /repeated/i);
  assert.doesNotMatch(out, /completed: edit script\.js/);
});
