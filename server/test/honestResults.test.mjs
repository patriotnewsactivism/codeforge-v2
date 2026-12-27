import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-ai-script.mjs")).href}`;
const call = (tool, args) => JSON.stringify({ tool, args });
const done = call("complete_task", { summary: "Updated script.js." });

async function mission(replies, { role = "coder", log = "", bigFile = "" } = {}) {
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE, GROQ_API_KEY: "test", FAKE_AI_REPLIES: JSON.stringify(replies), FAKE_AI_LOG: log,
  });
  const run = (token, kind, ref, args) =>
    api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
  try {
    const { token } = await signUp(baseUrl, "h@x.com");
    const projectId = (await run(token, "mutation", "projects.create", { name: "p" })).payload.result;
    if (bigFile) await run(token, "mutation", "files.create", { projectId, path: "big.ts", name: "big.ts", content: bigFile, isDirectory: false });
    const res = await run(token, "action", "engine.runMission", { projectId, prompt: "edit script.js", role });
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

test("agents see whole files, only their own tools, and get one chance after a repeat", async () => {
  const log = path.join(os.tmpdir(), `ai-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const big = `${"// filler line\n".repeat(600)}export const END_MARKER = 1;\n`;
  const read = call("read_file", { path: "big.ts" });
  const { out } = await mission([read, read, call("complete_task", { summary: "Read it." })], { role: "orchestrator", log, bigFile: big });
  const sent = fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).messages);
  assert.ok(sent[1].some((m) => m.content.startsWith("Tool result:") && m.content.includes("END_MARKER")));
  assert.doesNotMatch(sent[0][0].content, /- edit_file:/);
  assert.match(sent[0][0].content, /- spawn_agent:/);
  assert.doesNotMatch(out, /did not finish/);
  fs.rmSync(log, { force: true });
});
