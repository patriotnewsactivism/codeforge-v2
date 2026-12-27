import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-ai-script.mjs")).href}`;
const call = (tool, args) => JSON.stringify({ tool, args });
const done = call("complete_task", { summary: "Done." });
const replace = (file, find, next) =>
  `${call("replace_in_file", { path: file })}\n<<<<<<< FIND\n${find}\n=======\n${next}\n>>>>>>> REPLACE`;
const filler = Array.from({ length: 80 }, (_, i) => `// line ${i}`).join("\n");
const original = `export function greet() {\n  return "hi";\n}\n${filler}\n`;

async function mission(replies, role = "coder") {
  const log = path.join(os.tmpdir(), `swarm-${process.pid}-${Math.random()}.log`);
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE, GROQ_API_KEY: "test", FAKE_AI_LOG: log, FAKE_AI_REPLIES: JSON.stringify(replies),
  });
  const run = (token, kind, ref, args) =>
    api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
  try {
    const { token } = await signUp(baseUrl, "w@x.com");
    const projectId = (await run(token, "mutation", "projects.create", { name: "p" })).payload.result;
    await run(token, "mutation", "files.create", { projectId, path: "lib.ts", name: "lib.ts", content: original, isDirectory: false });
    const res = await run(token, "action", "engine.runMission", { projectId, prompt: "change the greeting", role });
    const files = (await run(token, "query", "files.listByProject", { projectId })).payload.result;
    const sent = fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).messages);
    return { out: res.payload.result, lib: files.find((f) => f.path === "lib.ts").content, sent };
  } finally {
    await stop();
    fs.rmSync(log, { force: true });
  }
}
const lastUser = (messages) => messages.at(-2).content;

test("a lead delegates and the coder changes only the targeted lines", async () => {
  const { out, lib } = await mission(
    [
      call("spawn_agent", { role: "coder", task: "make greet return hello \"there\"" }),
      replace("lib.ts", '  return "hi";', '  return "hello \\"there\\"";'),
      done,
      done,
    ],
    "orchestrator",
  );
  assert.equal(lib, original.replace('"hi"', '"hello \\"there\\""'));
  assert.match(out, /Mission complete/);
  assert.match(out, /lib\.ts/);
});

test("an edit that would break the syntax is refused with the error", async () => {
  const { lib, sent } = await mission([replace("lib.ts", '  return "hi";', '  return "hi;'), done, done]);
  assert.equal(lib, original);
  assert.match(lastUser(sent[1]), /syntax/i);
});

test("text that is not in the file is refused with a useful message", async () => {
  const { lib, sent } = await mission([replace("lib.ts", "no such line", "x"), done, done]);
  assert.equal(lib, original);
  assert.match(lastUser(sent[1]), /not found/i);
});

test("a whole new file can be sent without JSON escaping", async () => {
  const body = 'export const q = "a \\n b";\nexport const t = `x`;';
  const { out } = await mission([`${call("create_file", { path: "new.ts" })}\n<<<<<<< CONTENT\n${body}\n>>>>>>> END`, done]);
  assert.match(out, /Files created:\*\* `new\.ts`/);
});

test("several files can be read in one turn", async () => {
  const { sent } = await mission([call("read_file", { paths: ["lib.ts", "script.js"] }), done, done]);
  const result = lastUser(sent[1]);
  assert.match(result, /--- lib\.ts ---/);
  assert.match(result, /--- script\.js ---/);
});
