# CodeForge V2

AI-powered coding platform with multi-model chat, live in-browser preview, multi-agent build mode, and real-time collaboration.

- **Stack:** React + TypeScript + Vite + Tailwind CSS + Monaco Editor + shadcn/ui
- **Backend:** Docker backend on Hermes — plain Node HTTP + SSE server (`server/server.js`), JSON file store on the `codeforge-v2-data` volume. The SPA calls it same-origin (`/api/*`); `VITE_API_URL` stays empty unless the API lives on another origin. Backend functions live in `server/functions/` (ported from the old hosted backend); see `server/README.md`.
- **Live:** [code.donmatthews.live](https://code.donmatthews.live) (also aliased at codeforge-v2.vercel.app)
- **Architecture reference:** see `PROJECT_CHAPTERS.md` for a full file-by-file map of every subsystem (auth, projects, file system/editor, AI chat, multi-agent build loop, deployment, billing, etc.)

## Pricing

- **Free — $0, forever.** Generous free tier: the quick relay debate runs on free models, so you can see it work at zero cost.
- **Pro — $20/mo.** Unlocks the ChatGPT and Grok judge models, plus more builds and relay runs.
- **Power — $50/mo.** Heavy-use tier.

See `src/pages/PricingPage.tsx` for the live pricing page. Checkout requires Stripe keys in the server environment (`STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`).

## Development

```bash
npm install
npm run dev      # starts the Vite dev server
```

The backend is the `api` service in `docker-compose.prod.yml` (`server/server.js` on port 4101). See `server/README.md` for the backend and `docs/deploy-hermes.md` for the production stack.

## Testing & CI

`.github/workflows/ci.yml` runs lint (Biome), typecheck (`tsc -b`), build, and tests (Vitest) on every push/PR to `main`. Backend suites live in `server/test/` (node:test — run with `node --test server/test/`).

## BYOK (Bring Your Own Key)

Grandfathered Lifetime/Founder users supply their own AI provider API keys instead of using the platform's shared keys. Lifetime is no longer sold — new users choose Free, Pro, or Power (see Pricing above). See `BYOK_IMPLEMENTATION.md` for the full design, and `server/functions/apiKeys.ts` for the implementation (key validation, obfuscated storage, per-provider routing).
