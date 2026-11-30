/**
 * manager.js — Docker-backed sandbox runner for CodeForge agent workers.
 *
 * Every agent subtask runs in its own throwaway container built from
 * docker/worker.Dockerfile (non-root user, dropped capabilities, memory/CPU
 * limits). The project checkout is mounted at /work so the agent can change
 * files, and a per-task directory at /task carries input.json in and
 * artifacts.json out. The host filesystem, Docker socket and secrets are never
 * mounted into the sandbox.
 *
 * Used by `.kilo/orchestrator.js`. On a machine without Docker the orchestrator
 * falls back to running the same commands on the host.
 *
 * Env overrides:
 *   KILO_SANDBOX_IMAGE       image tag (default codeforge/cadet:latest)
 *   KILO_WORKSPACE_ROOT      host directory for per-task dirs (default tmp)
 *   KILO_SANDBOX_MEMORY      container memory limit (default 2g)
 *   KILO_SANDBOX_CPUS        container CPU limit (default 2)
 *   KILO_SANDBOX_TIMEOUT_MS  hard timeout per container (default 30 min)
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const REPO_ROOT = path.resolve(__dirname, "../..");
const IMAGE = process.env.KILO_SANDBOX_IMAGE || "codeforge/cadet:latest";
const DOCKERFILE = path.join(REPO_ROOT, "docker", "worker.Dockerfile");
const WORK_ROOT =
  process.env.KILO_WORKSPACE_ROOT ||
  path.join(os.tmpdir(), "codeforge-workers");
const SANDBOX_TIMEOUT_MS = Number(
  process.env.KILO_SANDBOX_TIMEOUT_MS || 30 * 60 * 1000,
);

function run(cmd, args, { timeoutMs = 600000, cwd } = {}) {
  return new Promise(resolve => {
    const proc = spawn(cmd, args, {
      shell: false,
      cwd,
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
      resolve({ code: 127, stdout, stderr: err.message, timedOut });
    });
    proc.on("close", code => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr, timedOut });
    });
  });
}

/** True when a reachable Docker daemon exists on this host. */
async function sandboxAvailable() {
  const res = await run(
    "docker",
    ["version", "--format", "{{.Server.Version}}"],
    { timeoutMs: 20000 },
  );
  return res.code === 0;
}

let imagePromise = null;

/** Build the sandbox image once per process if it is not present yet. */
function ensureImage() {
  if (imagePromise) return imagePromise;
  imagePromise = (async () => {
    const inspect = await run("docker", ["image", "inspect", IMAGE], {
      timeoutMs: 20000,
    });
    if (inspect.code === 0) return IMAGE;

    if (!fs.existsSync(DOCKERFILE)) {
      throw new Error(`sandbox Dockerfile missing: ${DOCKERFILE}`);
    }
    console.log(`[sandbox] building image ${IMAGE} from ${DOCKERFILE}…`);
    const build = await run(
      "docker",
      ["build", "-f", DOCKERFILE, "-t", IMAGE, REPO_ROOT],
      { timeoutMs: 15 * 60 * 1000 },
    );
    if (build.code !== 0) {
      throw new Error(
        `sandbox image build failed (exit ${build.code}): ${
          build.stderr || build.stdout
        }`,
      );
    }
    return IMAGE;
  })().catch(err => {
    imagePromise = null;
    throw err;
  });
  return imagePromise;
}

function safeId(value) {
  return String(value)
    .replace(/[^a-zA-Z0-9_.-]/g, "-")
    .slice(0, 80);
}

/**
 * Run one agent subtask inside a sandbox container.
 *
 * @param {object} options
 * @param {object} options.template agent template ({ id, commands, … })
 * @param {object} options.task     subtask ({ id, description, domain })
 * @param {string} [options.projectDir] checkout mounted at /work (default cwd)
 * @returns {Promise<{success: boolean, artifacts: object, improvements: string[]}>}
 */
async function runInSandbox({ template, task, projectDir = process.cwd() }) {
  const taskDir = path.join(
    WORK_ROOT,
    `${safeId(template.id)}_${safeId(task.id)}`,
  );
  fs.mkdirSync(taskDir, { recursive: true });
  fs.writeFileSync(
    path.join(taskDir, "input.json"),
    JSON.stringify({ task, template }, null, 2),
    "utf8",
  );

  const image = await ensureImage();

  // Run as the owner of the checkout so agent writes land with sane ownership
  // and never as root. The per-task directory is chowned to match, because the
  // container writes artifacts.json into it.
  const resolvedProjectDir = path.resolve(projectDir);
  const owner = fs.statSync(resolvedProjectDir);
  const uid = owner.uid;
  const gid = owner.gid;
  if (uid === 0) {
    console.warn(
      "[sandbox] project directory is owned by root — the sandbox will run as " +
        "root too. Chown the checkout to a non-root deploy user for isolation.",
    );
  }
  try {
    fs.chownSync(taskDir, uid, gid);
    fs.chownSync(path.join(taskDir, "input.json"), uid, gid);
  } catch {
    // Already owned by the right user (or not running as root) — fine.
  }

  const args = [
    "run",
    "--rm",
    "--init",
    "--user",
    `${uid}:${gid}`,
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--pids-limit",
    "512",
    "--memory",
    process.env.KILO_SANDBOX_MEMORY || "2g",
    "--cpus",
    process.env.KILO_SANDBOX_CPUS || "2",
    "-v",
    `${resolvedProjectDir}:/work`,
    "-v",
    `${taskDir}:/task`,
    // Mount the current executor over the baked-in copy so edits to runTask.js
    // take effect without rebuilding the image.
    "-v",
    `${path.join(REPO_ROOT, ".kilo", "workers", "runTask.js")}:/opt/codeforge/runTask.js:ro`,
    "-w",
    "/work",
    image,
  ];

  const result = await run("docker", args, { timeoutMs: SANDBOX_TIMEOUT_MS });

  let artifacts = null;
  const artifactsPath = path.join(taskDir, "artifacts.json");
  if (fs.existsSync(artifactsPath)) {
    try {
      artifacts = JSON.parse(fs.readFileSync(artifactsPath, "utf8"));
    } catch {
      artifacts = null;
    }
  }

  if (!artifacts) {
    const timedOut = result.timedOut
      ? `\n[sandbox] killed after ${SANDBOX_TIMEOUT_MS}ms`
      : "";
    artifacts = {
      success: false,
      logs: `${result.stdout}${result.stderr}${timedOut}`,
    };
  }

  const success = result.code === 0 && artifacts.success === true;
  const improvements =
    Array.isArray(artifacts.improvements) && artifacts.improvements.length
      ? artifacts.improvements
      : [success ? "Sandbox run completed" : "Sandbox run failed"];

  return { success, artifacts, improvements };
}

module.exports = { sandboxAvailable, ensureImage, runInSandbox };
