# syntax=docker/dockerfile:1
#
# Production image for the CodeForge web app (React + Vite SPA).
#
# The Convex backend stays on Convex Cloud — this image only serves the built
# static bundle behind nginx. `convex/_generated` is committed, so the build
# needs no Convex deployment or deploy key.
#
# Build:  docker build --build-arg VITE_CONVEX_URL=https://<deployment>.convex.cloud -t codeforge/web .
# Or:     docker compose -f docker-compose.prod.yml up -d --build

# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Vite bakes the Convex deployment URL into the bundle at build time. A real
# process env var wins over any .env file, so this cannot be shadowed.
ARG VITE_CONVEX_URL
ENV VITE_CONVEX_URL=${VITE_CONVEX_URL}
# Fail the build loudly instead of shipping a bundle that cannot reach Convex.
RUN test -n "$VITE_CONVEX_URL" || { \
      echo "ERROR: --build-arg VITE_CONVEX_URL is required (see .env.production.example)" >&2; \
      exit 1; \
    }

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
