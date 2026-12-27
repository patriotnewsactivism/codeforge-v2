import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-ai-script.mjs")).href}`;
const call = (tool, args) => JSON.stringify({ tool, args });
const body = Array.from({ length: 60 }, (_, i) => `// line ${i}`).join("\n");
const original = `export function keep() {}\nexport const ALSO = 1;\n${body}\n`;

async function edit(tool, content) {
  const { baseUrl, stop } = await startServer({
    NODE_OPTIONS: FAKE,
    GROQ_API_KEY: "test",
    FAKE_AI_REPLIES: JSON.stringify([
      call(tool, { path: "lib.ts", content }),
      call("complete_task", { summary: "Fixed lib.ts." }),
    ]),
  });
  const run = (token, kind, ref, args) =>
    api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
  try {
    const { token } = await signUp(baseUrl, "s@x.com");
    const projectId = (await run(token, "mutation", "projects.create", { name: "p" })).payload.result;
    await run(token, "mutation", "files.create", { projectId, path: "lib.ts", name: "lib.ts", content: original, isDirectory: false });
    await run(token, "action", "engine.runMission", { projectId, prompt: "fix lib.ts", role: "coder" });
    const files = (await run(token, "query", "files.listByProject", { projectId })).payload.result;
    return files.find((f) => f.path === "lib.ts").content;
  } finally {
    await stop();
  }
}

for (const tool of ["edit_file", "create_file"]) {
  test(`${tool} cannot replace a file with a fragment of it`, async () => {
    assert.equal(await edit(tool, "function keep() {}\n"), original);
  });
}

test("an edit cannot silently drop an export", async () => {
  assert.equal(await edit("edit_file", original.replace("export const ALSO = 1;\n", "")), original);
});

test("an ordinary full-file edit is applied", async () => {
  const next = original.replace("// line 5\n", "// changed\n");
  assert.equal(await edit("edit_file", next), next);
});
