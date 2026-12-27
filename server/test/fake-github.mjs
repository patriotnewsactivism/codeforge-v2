// Preloaded with --import: api.github.com is answered from a local folder.
import fs from "node:fs";
import path from "node:path";
const root = process.env.FAKE_REPO_DIR;
const realFetch = globalThis.fetch;
const json = (body) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) { if (rel !== ".git" && e.name !== "node_modules") walk(rel, out); }
    else if (e.isFile()) out.push(rel);
  }
  return out;
};
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://blob.test/")) {
    const rel = decodeURIComponent(u.slice("https://blob.test/".length));
    return json({ encoding: "base64", content: fs.readFileSync(path.join(root, rel)).toString("base64") });
  }
  if (u.includes("/git/trees/")) {
    return json({ truncated: false, tree: walk("").map(p => ({ path: p, type: "blob", size: fs.statSync(path.join(root, p)).size, url: `https://blob.test/${encodeURIComponent(p)}` })) });
  }
  if (u.startsWith("https://api.github.com/repos/")) return json({ default_branch: "main" });
  return realFetch(url, init);
};
