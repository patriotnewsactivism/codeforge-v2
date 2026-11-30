# syntax=docker/dockerfile:1
#
# Production image for the CodeForge dash V2 web app (React + Vite SPA).
#
# The backend is the Docker backend on Hermes (server/server.js) — no Convex.
# The SPA talks to it same-origin: VITE_API_URL is empty by default, so the
# browser calls /api/* on this same host and the host Caddy proxies those to
# the backend container. Set VITE_API_URL only if the API lives on another
# origin.
#
# Build:  docker build -t codeforge-v2/web .
# Or:     docker compose -f docker-compose.prod.yml up -d --build

# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Optional: a non-empty value bakes an absolute API origin into the bundle.
# Empty (default) = same origin as the SPA.
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}

# Dependency layer — cached until the lockfile changes. The project's CI uses
# `npm install --legacy-peer-deps`, so keep that here too.
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npm run build

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM nginx:alpine AS runtime

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
