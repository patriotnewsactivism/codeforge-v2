# CodeForge dash V2 backend

Plain Node HTTP + SSE server replacing the Convex deployment. The app's
function modules live in `functions/` (ported from `convex/` — see
`scripts/port-convex.mjs`); they run on the runtime in `runtime/` with the
Convex API compatibility shims in `shims/`.

## Run locally

```sh
npm install          # esbuild (bundles functions/*.ts) + jszip (git.ts)
node server.js       # listens on 127.0.0.1:4101 by default
```

Smoke test:

```sh
curl localhost:4101/api/health
curl -X POST localhost:4101/api/auth/signUp \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"change-me-123","name":"You"}'
curl localhost:4101/api/auth/me -H "Authorization: Bearer <token>"
curl -X POST localhost:4101/api/mutation \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"path":"projects.create","args":{"name":"demo"}}'
curl -X POST localhost:4101/api/query \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"path":"projects.list","args":{}}'
```

## Endpoints

| Route | Purpose |
| --- | --- |
| `GET /api/health` | `{ ok: true, version }` |
| `GET /api/events` | SSE `event: change` with `{ version }`, heartbeat comments |
| `POST /api/query\|mutation\|action` | `{ path: "module.function", args }`, `Authorization: Bearer <token>` |
| `POST /api/auth/signUp\|signIn\|signOut` | scrypt password auth, session token |
| `GET /api/auth/me` | current user or `null` |
| `POST /api/auth/email/code` + `/email/verify` | Resend OTP sign-in (15 min code) |
| `POST /api/auth/password/forgot` + `/password/reset` | Resend OTP password reset |
| `GET /api/auth/oauth/github\|google[/callback]` | server-side OAuth, redirects to the SPA with `?token=...` (also `/api/auth/github`, `/api/auth/google`, `/api/auth/callback/<provider>`) |
| `POST /api/auth/test/signIn` | `@test.local` credentials, `IS_PREVIEW=true` only |
| `ANY /http/*` | HTTP actions from `functions/http.ts` (Stripe webhook, swarm routes, error ingest) |
| `ANY /preview/*` | preview routes from `functions/http.ts` |

## Environment

| Var | Default | Notes |
| --- | --- | --- |
| `API_PORT` | `4101` | `BACKEND_PORT` also accepted |
| `API_DATA_FILE` | `server/data/db.json` | in Docker: `/data/db.json` (`BACKEND_DATA_FILE` also accepted) |
| `BACKEND_HOST` | `127.0.0.1` | Docker sets `0.0.0.0` |
| `BACKEND_WATCH` | (on) | `0` disables the function watcher (set in Docker) |
| `IS_PREVIEW` | (off) | `true` enables test credentials + seeds the `@test.local` test user at startup |
| `RESEND_API_KEY`, `EMAIL_FROM` | — | Resend OTP / password-reset email (defaults to `onboarding@resend.dev`) |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` | — | GitHub OAuth (repo scope; token captured on the user as `githubToken`) |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | — | Google OAuth |
| `SITE_URL` | — | SPA origin the OAuth callback redirects back to with `?token=...` |
| `API_PUBLIC_URL` | request Host | public origin of this API, for the OAuth `redirect_uri` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | — | Stripe billing (`functions/stripe.ts`) |
| `RAILWAY_ORCHESTRATOR_SECRET` | — | bearer secret for the `/http/api/swarm/*` routes |
| `INGEST_SECRET` | — | optional bearer secret for `/http/api/error-ingest` |
| AI provider keys | — | `OPENAI_API_KEY`, `GEMINI_API_KEY`, `CEREBRAS_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `MOONSHOT_API_KEY`, `KIMI_API_KEY`, `MISTRAL_API_KEY`, `COHERE_API_KEY`, `KILOCODE_API_KEY`, `XAI_API_KEY`, `AZURE_OPENAI_KEY`, `AZURE_OPENAI_ENDPOINT`, `TAVILY_API_KEY`, `GITHUB_TOKEN`, `VERCEL_TOKEN` |

## Data

One JSON file (`API_DATA_FILE`): the 51 schema tables plus the auth tables
(`users`, `authSessions`, `authAccounts`, `authVerificationCodes`,
`authRefreshTokens`, created lazily) and a `sessions` map
`token -> { userId, createdAt }`. A `version` counter bumps on every write
and is broadcast over SSE (debounced ~40 ms) so the client re-runs queries.

## Crons

`convex/crons.ts` had one live cron: `taskQueue.schedulerTick` every 30 s.
It runs as a `setInterval` in `server.js`. The AI crons stay commented out,
as in `convex/crons.ts`.

## Regenerating the port

```sh
node server/scripts/port-convex.mjs        # re-copy convex/ -> server/functions/
node scripts/generate-api-registry.mjs     # regenerate functions/_generated/api.ts
node --test server/test/                   # node:test suite
```

## Docker

Build only (from the repo root): `docker build -f server/Dockerfile -t codeforge-v2-backend .`

## Relay (model-to-model)

`functions/relay.ts` — one goal in, models hand it between each other until
it is done. Spec: `~/workspace/codeforge-relay/relay-spec.md`. UI: `/relay`.

- Deterministic router: cheapest eligible model by capability tags +
  permission scopes (ties: stronger tier, then model id). Workers first;
  judges only for supervision needs or when no worker can serve the tag.
- Hard stops: 10 hops, $2.00/run cost cap (configurable per run, > 0),
  loop detection (repeated question key, or summary unchanged across two
  hops), 30-min wall clock. Runs start `read` scope only; `write` / `exec` /
  `git-push` / `deploy` pause the run for per-run user approval.
- Keys: BYOK from `userApiKeys` first; platform env key only as a fallback
  for $0-cost models. Judges fire only on paid tiers (pro/power/lifetime/
  founder) and only when a real paid API key exists — a ChatGPT or Grok
  subscription is not an API key. No Base44 channel exists; Relay runs on
  CodeForge's own models.
- Launch lineup (verified live Nov. 30, 2026 — the OpenRouter `:free`
  catalog rotates; `ensureRegistry` drops dead rows and adds missing
  defaults on read): workers `or-nemotron-3-ultra-free`,
  `or-flint-free` (both $0 via `OPENROUTER_API_KEY`); judges `gpt-4o`,
  `grok-4` (registered, unreachable until `OPENAI_API_KEY` / `XAI_API_KEY`
  lands — note `GROK_API_KEY` / `GROK_ENDPOINT` are not wired to xAI).
- Tables: `relayRuns`, `relayHops`, `relayArtifacts`, `relayEvents`,
  `relayModels` (admin-editable via `relay.upsertModel`, founder only).
- Runs execute synchronously in the `relay.runRelay` action; every hop is
  persisted as it completes and broadcast over SSE, so the UI polls the
  run record and survives a dropped connection.

Regenerate the client/server registries after touching `functions/`:

```sh
node scripts/generate-api-registry.mjs     # server/functions/_generated/api.ts
node scripts/generate-api.mjs              # src/lib/api.gen.ts
```
