import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startServer, api, signUp } from "./helpers.mjs";

const FAKE = `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-github.mjs")).href}`;
const TITLE = "<title>CaseBuddy — Legal ⚖️ café</title>";

test("import keeps non-ASCII text, takes source before tool files, and says what it left out", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "repo-"));
  const put = (p, c) => {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), c);
  };
  put("index.html", TITLE);
  put("vite.config.ts", "export default {}");
  put("types.ts", "export type A = 1;");
  put("test/a.test.ts", "// t");
  for (let i = 0; i < 510; i++) put(`.local/skills/s${i}/SKILL.md`, "skill");
  for (let i = 0; i < 500; i++) put(`docs/d${String(i).padStart(3, "0")}.md`, "doc");

  const { baseUrl, stop } = await startServer({ NODE_OPTIONS: FAKE, FAKE_REPO_DIR: dir, GITHUB_TOKEN: "test" });
  const run = (token, kind, ref, args) =>
    api(baseUrl, "POST", `/api/${kind}`, { token, body: { path: ref, args } });
  try {
    const { token } = await signUp(baseUrl, "i@x.com");
    const projectId = (await run(token, "mutation", "projects.create", { name: "p" })).payload.result;
    const res = await run(token, "action", "git.importFromGitHub", { projectId, repoFullName: "o/r" });
    assert.equal(res.payload.result.success, true, JSON.stringify(res.payload));
    const files = (await run(token, "query", "files.listByProject", { projectId })).payload.result;
    const byPath = new Map(files.map((f) => [f.path, f.content]));
    assert.equal(byPath.get("index.html"), TITLE);
    for (const p of ["vite.config.ts", "types.ts", "test/a.test.ts"]) assert.ok(byPath.has(p), p);
    assert.ok(![...byPath.keys()].some((p) => p.startsWith(".local/")));
    assert.match(res.payload.result.omitted, /4 files left out by the 500-file limit/);
    assert.match(res.payload.result.omitted, /510 files in tool or build folders skipped/);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
