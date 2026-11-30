# AGENTS.md

This file is for agentic coding agents working in this repository. Read it before
making changes, and update it when project conventions change.

## Architecture

- **Frontend:** React 19 + TypeScript + Vite 7 + Tailwind v4 + shadcn/ui (New
  York style), React Router v7, Monaco Editor for the IDE.
- **Backend:** Docker backend (`server/`) — plain Node HTTP + SSE server
  (`server/server.js`), JSON file store; backend functions in
  `server/functions/`, auth, HTTP routes, file storage.
- **`.kilo/`** contains the Kilo orchestrator (worker metadata, templates,
  knowledge base). Do not delete `.kilo/AGENTS.md`,
  `.kilo/knowledgeBase.json`, or `.kilo/templates.json`.

## Docker backend

The backend is `server/server.js` (plain Node HTTP + SSE) with its function
modules in `server/functions/` — the same query/mutation/action shapes as
the old hosted backend, run on local shims (`server/shims/`) and the runtime
in `server/runtime/`. The client calls it through `src/lib/api.ts` (the `api`
object is generated in `src/lib/api.gen.ts`; regenerate with
`node scripts/generate-api.mjs`).

Repo-specific backend conventions:

- Auth uses password + email OTP (Resend) and GitHub/Google OAuth
  (`server/functions/auth.ts`). The app sets up `AuthProvider` in
  `src/main.tsx`.
- HTTP routes require the `RAILWAY_ORCHESTRATOR_SECRET` Bearer token for the
  swarm orchestrator endpoints. Auth routes are exempt.
- Backend state lives in the JSON file store on the `codeforge-v2-data`
  volume in production; locally it is `server/data/` (git-ignored).

## Commands

```sh
npm ci
npm run dev          # Vite dev server + HMR
npm run build        # Vite production build
npm run preview      # Preview built app on port 4173
```

Type checking (not exposed as npm scripts):

```sh
npx tsc -b                        # App + Node configs
```

Formatting and linting (Biome):

```sh
npx biome check .
npx biome check --write .    # Auto-fix
npx biome format . --write
```

Backend operations:

```sh
node server/server.js     # Run the backend locally (port 4101)
docker compose -f docker-compose.prod.yml up -d --build   # Full prod stack
```

## Testing

Unit tests run with Vitest (`npm run test`, suites in `src/`). Backend
suites live in `server/test/` (node:test — run with `node --test server/test/`).
Smoke tests live in `scripts/` and run with
Bun + Playwright. Build first, then run tests through the preview harness:

```sh
npm run build
bun run scripts/test.ts scripts/demo-test.ts
bun run scripts/test.ts scripts/demo-test.ts scripts/screenshot.ts
```

The test runner starts `npm run preview` (port 4173), waits for readiness, runs
each test file as a Bun script with `APP_URL=http://localhost:4173`, then stops
the server.

`scripts/auth.ts` is a Playwright test helper (browser automation + test user
sign-in). It is unrelated to `server/functions/auth.ts`. `scripts/testUser.ts` exports
hardcoded test credentials used by Playwright smoke tests. Set `IS_PREVIEW=true`
in the environment to enable test credential login in the Docker backend.

## Project structure

| Directory           | Purpose                                          |
| ------------------- | ------------------------------------------------ |
| `src/`              | Vite app entry, pages, components, hooks, lib    |
| `src/App.tsx`       | React Router route definitions                   |
| `src/components/ui/`| shadcn/ui primitives (generated, don't hand-edit)|
| `server/`           | Docker backend: HTTP + SSE server, runtime, shims  |
| `server/functions/` | Backend functions, schema, auth, HTTP routes     |
| `server/test/`      | Backend suites (node:test)                       |
| `scripts/`          | Smoke tests and operational scripts (Bun)        |
| `.kilo/`            | Kilo orchestrator metadata and worker config     |

## TypeScript and React style

- Strict mode enabled. Use explicit types for context, props, and event handlers.
- Prefer `interface` for props and exported shapes; `type` for unions and
  aliases.
- Use type-only imports: `import type { Doc, Id } from ...`.
- React 19 function components. Named exports for components and utilities;
  default export only for entry points.
- Move complex state and side effects into hooks; keep components small.
- Use `React.ChangeEvent`, `React.KeyboardEvent`, etc. for handler annotations.

## Imports

Order: external packages → `@/` aliases → relative imports. Use shadcn aliases
from `components.json`:

```ts
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
```

The client imports the generated backend function map, not backend code:

```ts
import { api } from "@/lib/api.gen";
import type { Doc, Id } from "@/lib/dataModel";
```

## Tailwind and UI

- Tailwind v4 configured in `src/index.css`.
- shadcn/ui New York style with CSS variables. Prefer shadcn components over raw
  controls.
- Use `cn()` from `@/lib/utils` to merge Tailwind classes.
- Use `oklch()` colors consistent with the existing theme.
- Avoid horizontal overflow: `min-w-0`, `overflow-hidden`, `break-words`.
- Use `type="button"` on non-submit buttons.

## Formatting

Run `npx biome check --write .` before finishing. Config enforces:
- 2-space indent, 80-char line width
- Double quotes, semicolons
- Arrow parens as-needed
- Organize imports on save

## Error handling

- UI async handlers: `try/catch/finally`, clear loading state, show errors via
  `sonner` toasts or inline messages. Never expose raw server errors.
- Backend functions: check auth via `ctx.auth.getUserIdentity()`, return `null` or
  structured errors.
- HTTP routes: return JSON with correct status codes.
- Never log secrets, tokens, or full request bodies with credentials.

## Environment variables

Required:
- `VITE_API_URL` — empty = same origin; set only if the API lives on another origin
- At least one AI API key: `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `MOONSHOT_API_KEY`,
  or `OPENAI_API_KEY`
- `RESEND_API_KEY` — for auth emails (OTP, password reset)
- `RAILWAY_ORCHESTRATOR_SECRET` — for swarm HTTP route auth

Dev-only:
- `IS_PREVIEW=true` — enables test credential login (never in production)

## Deployment

- **Vercel**: SPA rewrite to `index.html`. Build command is `npm run build`.
- **Docker (self-hosted, Hermes Contabo VPS — primary)**: `docker-compose.prod.yml`
  builds the api service from `server/Dockerfile` and the SPA with the root
  `Dockerfile` (Vite build → nginx). Web serves on port 3002 and the api on
  4101, both bound to the Docker gateway IP and reached through the host Caddy. `docker/nginx.conf` must keep the COOP/COEP headers — the in-browser
  WebContainer sandbox will not boot without cross-origin isolation. Agent
  sandbox containers come from `docker/worker.Dockerfile` via
  `.kilo/workers/manager.js`. Runbook: `docs/deploy-hermes.md`.

## Secrets

Never commit `.env.local`, private keys, API keys,
or tokens. Treat GitHub tokens, AI keys, email provider keys, and JWT private
keys as secrets.
