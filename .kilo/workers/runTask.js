#!/usr/bin/env node
/**
 * runTask.js — in-container executor for CodeForge agent sandboxes.
 *
 * Runs inside the image built from docker/worker.Dockerfile. Reads the task
 * from /task/input.json, installs dependencies on a fresh checkout, executes
 * the agent template's commands in /work (the mounted project), and writes
 * /task/artifacts.json for the host-side runner (.kilo/workers/manager.js) to
 * read back.
 *
 * Deliberately dependency-free: the sandbox image ships only Node, git and
 * ripgrep, and this script must work on any project checkout.
 */
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const TASK_DIR = process.env.TASK_DIR || "/task";
const WORK_DIR = process.env.WORK_DIR || "/work";
const COMMAND_TIMEOUT_MS = Number(process.env.COMMAND_TIMEOUT_MS || 600000);
const SETUP_TIMEOUT_MS = Number(process.env.SETUP_TIMEOUT_MS || 900000);
const OUTPUT_TAIL_BYTES = 64 * 1024;
const COMMAND_ORDER = ["lint", "typecheck", "build", "test"];
const INSTALL_COMMAND = "npm install --legacy-peer-deps --no-audit --no-fund";

function readInput() {
  const inputPath = path.join(TASK_DIR, "input.json");
  if (!fs.existsSync(inputPath)) {
    throw new Error(`no input.json in ${TASK_DIR}`);
  }
  return JSON.parse(fs.readFileSync(inputPath, "utf8"));
}

function tail(text) {
  if (!text) return "";
  return text.length > OUTPUT_TAIL_BYTES
    ? `…${text.slice(-OUTPUT_TAIL_BYTES)}`
    : text;
}

function runCommand(command, timeoutMs = COMMAND_TIMEOUT_MS) {
  return new Promise(resolve => {
    const proc = spawn(command, {
      shell: true,
      cwd: WORK_DIR,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);

    proc.stdout.on("data", chunk => (stdout += chunk.toString()));
    proc.stderr.on("data", chunk => (stderr += chunk.toString()));
    proc.on("error", err => {
      clearTimeout(timer);
      resolve({
        code: 127,
        stdout,
        stderr: `${stderr}${err.message}`,
        timedOut,
      });
    });
    proc.on("close", code => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr, timedOut });
    });
  });
}

function record(results, name, command, result) {
  results.push({
    name,
    command,
    exitCode: result.code,
    timedOut: result.timedOut,
    stdout: tail(result.stdout),
    stderr: tail(result.stderr),
  });
  return result.code === 0;
}

function needsInstall() {
  return (
    fs.existsSync(path.join(WORK_DIR, "package.json")) &&
    !fs.existsSync(path.join(WORK_DIR, "node_modules"))
  );
}

async function main() {
  const { task, template } = readInput();
  const commands = template?.commands ?? {};
  const results = [];
  let success = true;

  // A fresh checkout has no node_modules; install once inside the sandbox so
  // the verification commands below have dependencies to run against.
  if (needsInstall()) {
    console.log(`[sandbox] ${INSTALL_COMMAND}`);
    const setup = await runCommand(INSTALL_COMMAND, SETUP_TIMEOUT_MS);
    success = record(results, "setup", INSTALL_COMMAND, setup);
  }

  if (success) {
    for (const name of COMMAND_ORDER) {
      const command = commands[name];
      if (!command) continue;
      console.log(`[sandbox] ${template?.id ?? "agent"} → ${command}`);
      const result = await runCommand(command);
      if (!record(results, name, command, result)) {
        success = false;
        break;
      }
    }
  }

  const verification = results.filter(r => r.name !== "setup");
  if (!verification.length && success) {
    // Reporting success without executing anything would hide a broken agent
    // template, so treat it as a failure instead.
    success = false;
    console.warn("[sandbox] template declares no commands — nothing to verify");
  }

  const failed = results.find(r => r.exitCode !== 0);
  const artifacts = {
    success,
    task: task?.description ?? "",
    templateId: template?.id ?? "unknown",
    executed: verification.map(r => r.name),
    commands: results,
    improvements: success
      ? [
          `Agent ${template?.id ?? "unknown"} completed ${
            task?.description ?? "task"
          }`,
        ]
      : [
          !verification.length
            ? "Template declares no commands — nothing was verified"
            : `Command failed: ${failed?.command ?? "unknown"}`,
        ],
    finishedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(TASK_DIR, "artifacts.json"),
    JSON.stringify(artifacts, null, 2),
    "utf8",
  );

  process.exit(success ? 0 : 1);
}

main().catch(err => {
  const artifacts = {
    success: false,
    error: String(err?.message ?? err),
    improvements: ["Sandbox executor crashed"],
    finishedAt: new Date().toISOString(),
  };
  try {
    fs.mkdirSync(TASK_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(TASK_DIR, "artifacts.json"),
      JSON.stringify(artifacts, null, 2),
      "utf8",
    );
  } catch {
    // Nothing more we can do inside the container.
  }
  console.error(err);
  process.exit(1);
});
