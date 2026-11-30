# GEMINI.md - CodeForge V2 Instructions

This file provides architectural context, development standards, and operational guidelines for Gemini CLI interactions within the CodeForge V2 project.

---

## 🏗 Project Overview
**CodeForge V2** is an AI-powered software engineering platform designed for autonomous development. It combines a high-performance web-based IDE with a sophisticated multi-agent backend to automate the full software lifecycle.

### Core Tech Stack
- **Frontend:** React 19, TypeScript, Vite 7, Tailwind CSS v4, shadcn/ui (New York style).
- **Backend:** Docker backend — plain Node HTTP + SSE server (`server/server.js`), JSON file store, functions in `server/functions/`.
- **IDE:** Monaco Editor integration with custom AI-assisted features.
- **AI Orchestration:** Multi-agent "Swarm" system with persistent memory, self-correction (forensics/mutations), and debate mechanisms.
- **Auth:** Password + email OTP (via Resend) and GitHub/Google OAuth (`server/functions/auth.ts`).

---

## 🚀 Key Commands

### Development
- `npm run dev`: Starts the Vite development server with HMR.
- `node server/server.js`: Runs the backend locally (port 4101).
- `docker compose -f docker-compose.prod.yml up -d --build`: Full production stack (api + web).

### Build & Verification
- `npm run build`: Generates the production build in `/dist`.
- `npx tsc -b`: Runs TypeScript type-checking for the frontend and node configs.
- `npx biome check .`: Runs linting and formatting checks (Biome).
- `npx biome check --write .`: Automatically fixes linting and formatting issues.

### Testing
- `npm run build && bun run scripts/test.ts scripts/demo-test.ts`: Runs smoke tests using Bun and Playwright.
- **Note:** Smoke tests require `IS_PREVIEW=true` in the environment to bypass production auth constraints.

---

## 📐 Architecture & Conventions

### Directory Map
- `src/`: Main React application (Pages, Components, Hooks, Contexts).
- `server/`: Backend logic (HTTP + SSE server, runtime, shims).
- `server/functions/`: Backend functions (Schema, Mutations, Queries, Actions, HTTP routes).
- `server/functions/_generated/`: Generated function registry (**DO NOT EDIT MANUALLY** — regenerate with `node scripts/generate-api-registry.mjs`).
- `.kilo/`: Metadata and configurations for the Kilo agent orchestrator.
- `scripts/`: Operational scripts and smoke tests (run with Bun).
- `public/`: Static assets.

### Docker Backend Development
- **Auth:** Use `ctx.auth.getUserIdentity()` to verify users in backend functions.
- **HTTP Routes:** Custom endpoints in `server/functions/http.ts` often require a `RAILWAY_ORCHESTRATOR_SECRET` Bearer token.

### UI & Styling
- **Styling:** Use Tailwind CSS v4 utility classes and `oklch()` color space.
- **Components:** Prefer existing shadcn/ui components located in `src/components/ui`.
- **Merging Classes:** Use the `cn()` utility from `@/lib/utils`.
- **Icons:** Use `lucide-react`.

### Coding Standards
- **TypeScript:** Strict mode enabled. Use type-only imports (`import type { ... }`).
- **Formatting:** Enforced by Biome (2-space indentation, double quotes, semicolons).
- **State Management:** Keep components lean; move complex logic into custom hooks.
- **Error Handling:** Use `try/catch` in async handlers and report errors to users via `sonner` toasts.

---

## 🔐 Security & Environment
- **Secrets:** Never log or commit API keys (`OPENAI_API_KEY`, `RESEND_API_KEY`, etc.) or internal secrets (`RAILWAY_ORCHESTRATOR_SECRET`).
- **Environment:**
    - `VITE_API_URL`: API origin baked into the SPA bundle (empty = same origin).
    - `IS_PREVIEW`: Set to `true` ONLY in dev/test environments for automation.

---

## 🤖 Agent Specifics
- **Task Logs:** Agents track their progress in `agentTasks`, `agentThoughts`, and `toolCalls` tables.
- **Self-Correction:** The "Forensic" and "Mutation" systems allow the platform to learn from agent failures and improve prompts/strategies automatically.
- **Debate:** Destructive or high-impact architectural changes are mediated by a Proponent/Opponent agent debate system.
