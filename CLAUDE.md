# CLAUDE.md

CodeForge V2 uses the Docker backend (`server/`) — a plain Node HTTP + SSE
server, not a hosted backend service. Backend functions live in
`server/functions/`; the client data layer is `src/lib/api.ts` with the
generated function map in `src/lib/api.gen.ts` (regenerate with
`node scripts/generate-api.mjs`).
