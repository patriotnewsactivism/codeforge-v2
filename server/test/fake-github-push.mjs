// Preloaded with --import: answers the model and GitHub, and logs GitHub writes.
import fs from "node:fs";
// Read as a plan by the swarm's planner, and as plain text by everyone else.
const PLAN = JSON.stringify({ complexity: "simple", reasoning: "test", agents: [{ agentId: "coder-agent", task: "tidy" }] });
const realFetch = globalThis.fetch;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.includes("/chat/completions")) return json({ choices: [{ message: { content: PLAN } }], usage: {} });
  if (!u.startsWith("https://api.github.com/")) return realFetch(url, init);
  const method = init.method ?? "GET";
  if (method !== "GET") {
    fs.appendFileSync(process.env.GH_LOG, `${method} ${u}\n`);
    if (process.env.GH_WRITE === "deny") return json({ message: "Resource not accessible by personal access token" }, 403);
    if (u.endsWith("/pulls")) return json({ html_url: "https://github.com/o/r/pull/1", number: 1 }, 201);
    return json({ sha: "abc123" }, 201);
  }
  if (u.includes("/git/refs/heads/agent")) return json({ message: "Not Found" }, 404);
  if (u.includes("/git/refs/heads/")) return json({ object: { sha: "base" } });
  return json({ default_branch: "main" });
};
