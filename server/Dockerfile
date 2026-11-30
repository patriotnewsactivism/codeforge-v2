# CodeForge dash V2 backend — the app's own local backend (server/server.js)
# as a Docker image, so it runs on Hermes instead of a laptop.
#
# The server is plain Node (no framework): auth, projects, files, AI chat,
# live updates over SSE, all in a JSON file store. It cannot run on Vercel
# serverless functions (long-lived SSE + a file store), so it lives here.
#
# Build (from the repo root — the build context is the repo root):
#   docker build -f server/Dockerfile -t codeforge-v2-backend .
# Run:
#   docker run -d --name codeforge-v2-backend --restart unless-stopped \
#     -p 127.0.0.1:4101:4101 \
#     -v codeforge-v2-data:/data \
#     --env-file /path/to/codeforge-v2.env \
#     codeforge-v2-backend
# (Build only here — never start a container from this task's scope.)
FROM node:22-bookworm-slim
WORKDIR /app

COPY server ./server

# esbuild is what server/runtime/load.js uses to bundle server/functions/*.ts
# at startup; jszip is bundled into functions/git.ts. Install both into
# server/node_modules so esbuild can resolve them (the repo's root
# node_modules are not copied into this image).
RUN npm install --no-save --prefix ./server esbuild@0.27.0 jszip@3.10.1

ENV NODE_ENV=production \
    API_PORT=4101 \
    BACKEND_HOST=0.0.0.0 \
    API_DATA_FILE=/data/db.json \
    BACKEND_WATCH=0

VOLUME ["/data"]
EXPOSE 4101
CMD ["node", "server/server.js"]
