# syntax=docker/dockerfile:1
#
# Sandbox image for CodeForge agent workers.
#
# `.kilo/workers/manager.js` runs every agent subtask inside a throwaway
# container built from this image: the project checkout is mounted at /work
# (read-write, so the agent can change files) and a per-task directory at /task
# (input.json in, artifacts.json out). Nothing else from the host is exposed.
#
# Build: docker build -f docker/worker.Dockerfile -t codeforge/cadet:latest .

FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      git \
      ripgrep \
 && rm -rf /var/lib/apt/lists/*

# Agents run unprivileged inside the sandbox. The official Node image already
# ships a non-root "node" user (UID 1000), so reuse it instead of creating one.
COPY --chown=node:node .kilo/workers/runTask.js /opt/codeforge/runTask.js

WORKDIR /work
USER node

ENTRYPOINT ["node", "/opt/codeforge/runTask.js"]
