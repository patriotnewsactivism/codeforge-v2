# Nimble Tiger: Real Docker-backed Agents

This repo includes a real Docker-based worker runner. Run
`node ./.kilo/orchestrator.js "Describe task here"` to spawn per-subtask workers
in isolated containers.

How it works:

- `.kilo/workers/manager.js` — host-side runner. Checks for a reachable Docker
  daemon, builds `docker/worker.Dockerfile` into `codeforge/cadet:latest` on
  first use, then runs one throwaway container per subtask with the project
  mounted at `/work` and a per-task directory at `/task`.
- `.kilo/workers/runTask.js` — runs inside the container: reads
  `/task/input.json`, installs dependencies once when the checkout has no
  `node_modules`, executes the template's `lint` → `typecheck` → `build` →
  `test` commands, writes `/task/artifacts.json`, exits non-zero on failure. A
  template with no `commands` is a failure, not a silent pass.
- `.kilo/orchestrator.js` — delegates each subtask to the sandbox; without
  Docker it falls back to running the same commands on the host with a warning.

Sandbox limits are configurable with `KILO_SANDBOX_MEMORY`,
`KILO_SANDBOX_CPUS`, `KILO_SANDBOX_TIMEOUT_MS`, `KILO_SANDBOX_IMAGE` and
`KILO_WORKSPACE_ROOT`. See `docs/deploy-hermes.md` for the production setup.
