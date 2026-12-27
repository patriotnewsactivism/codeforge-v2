/**
 * Shared test helper: spawns the real server as a child process on a scratch
 * port with a scratch data file, waits for /api/health, and kills it after.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "server.js",
);

const DEBUG = !!process.env.CF_TEST_DEBUG;
const dbg = (...args) => {
  if (DEBUG) console.log("[test-debug]", ...args);
};

export async function startServer(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-v2-test-"));
  const dataFile = path.join(dir, "db.json");
  dbg("spawning server, dataFile:", dataFile);
  const child = spawn(process.execPath, [SERVER_FILE], {
    env: {
      ...process.env,
      API_PORT: "0",
      API_DATA_FILE: dataFile,
      BACKEND_WATCH: "0",
      SIGNUPS_PER_IP_DAY: "1000",
      SIGNUPS_PER_DAY: "1000",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  const baseUrl = await new Promise((resolve, reject) => {
    let poll = null;
    const timeout = setTimeout(() => {
      if (poll) clearInterval(poll);
      reject(new Error(`server did not start:\n${output}`));
    }, 30000);
    let ticks = 0;
    poll = setInterval(async () => {
      ticks += 1;
      const match = output.match(/listening on http:\/\/[^:]+:(\d+)/);
      if (!match) {
        if (ticks % 50 === 0) dbg(`still waiting for listen line (${ticks} ticks), output so far:`, JSON.stringify(output.slice(0, 200)));
        return;
      }
      const url = `http://127.0.0.1:${match[1]}`;
      try {
        const res = await fetch(`${url}/api/health`);
        dbg("health check:", url, res.status);
        if (res.ok) {
          clearTimeout(timeout);
          clearInterval(poll);
          resolve(url);
        }
      } catch (error) {
        dbg("health fetch threw:", error.message);
      }
    }, 100);
    child.on("exit", (code) => {
      clearTimeout(timeout);
      clearInterval(poll);
      reject(new Error(`server exited early (code ${code}):\n${output}`));
    });
  });
  dbg("server up at", baseUrl);

  const stop = async () => {
    dbg("stopping server", baseUrl);
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.on("exit", resolve);
      setTimeout(resolve, 5000);
    });
    dbg("server stopped, removing", dir);
    fs.rmSync(dir, { recursive: true, force: true });
  };

  return { baseUrl, dataFile, stop, output: () => output };
}

export async function api(baseUrl, method, path, { token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await res.json().catch(() => null);
  return { status: res.status, payload };
}

export async function signUp(baseUrl, email = "test@example.com", password = "password-123") {
  const { status, payload } = await api(baseUrl, "POST", "/api/auth/signUp", {
    body: { email, password, name: "Test User" },
  });
  if (status !== 200) throw new Error(`signUp failed: ${JSON.stringify(payload)}`);
  return payload; // { token, user }
}
