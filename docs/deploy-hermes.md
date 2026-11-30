# Deploying CodeForge on Hermes (Contabo VPS, Docker)

The production stack is two pieces:

| Piece | Where it runs | Config |
| --- | --- | --- |
| Web app (React SPA) | nginx container on the VPS | `Dockerfile`, `docker/nginx.conf`, `docker-compose.prod.yml` |
| Convex backend (database, auth, functions) | Convex Cloud — **not** on the VPS | `convex/`, deployed by CI on `main` |
| Agent sandbox (isolated worker containers) | spawned on the VPS by `.kilo/orchestrator.js` | `docker/worker.Dockerfile`, `.kilo/workers/manager.js` |

The VPS therefore only serves static files and runs throwaway sandbox containers;
it needs no database, no Convex deployment and no AI keys. AI keys, `RESEND_API_KEY`,
`JWT_PRIVATE_KEY` etc. live on the Convex deployment, not here.

## 1. Prerequisites on the server

```sh
docker --version        # 24+ recommended
docker compose version  # v2 plugin
git --version
```

Add the deploy user to the `docker` group so the orchestrator can spawn sandbox
containers without `sudo`:

```sh
sudo usermod -aG docker "$USER"   # then log out and back in
```

## 2. Get the code and configure

```sh
git clone https://github.com/patriotnewsactivism/codeforge-v2.git
cd codeforge-v2
cp .env.production.example .env
$EDITOR .env        # set VITE_CONVEX_URL to the production Convex deployment
```

`VITE_CONVEX_URL` is baked into the bundle at **build** time, so changing it
requires a rebuild (step 3), not just a restart. Find the value in the Convex
dashboard, or in the repo's `.env.local` as `VITE_CONVEX_URL`.

## 3. Build and start

```sh
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps          # web should be "healthy"
```

The app is then served on `http://<server-ip>:3000`. The container health check
probes `GET /healthz`.

### HTTPS

If the VPS has no reverse proxy yet, the bundled Caddy profile obtains a
Let's Encrypt certificate automatically (ports 80/443 must be open and DNS for
`DOMAIN` must point at the server):

```sh
echo "DOMAIN=code.yourdomain.com" >> .env
docker compose -f docker-compose.prod.yml --profile tls up -d
```

If nginx/Traefik/Caddy already runs on the host, skip the profile and proxy to
`127.0.0.1:3000` instead.

## 4. Verify the deployment

```sh
# App shell + SPA fallback for a deep route
curl -sI http://127.0.0.1:3000/ | head -1
curl -s  http://127.0.0.1:3000/project/anything | head -5

# The in-browser sandbox needs cross-origin isolation — both headers must be present
curl -sI http://127.0.0.1:3000/ | grep -i 'cross-origin'
#   cross-origin-opener-policy: same-origin
#   cross-origin-embedder-policy: credentialless
```

Then open the app in a browser, sign in, open a project and start a live build:
the preview tab must boot the WebContainer sandbox (it refuses to start with a
"needs cross-origin isolation" message if the headers are missing).

## 5. Agent sandbox workers

```sh
docker build -f docker/worker.Dockerfile -t codeforge/cadet:latest .
node .kilo/orchestrator.js "Add a settings page"
```

The orchestrator builds the image on first use if it is missing, then runs each
subtask in a fresh container:

- project checkout mounted read-write at `/work`
- per-task directory at `/task` (`input.json` in, `artifacts.json` out)
- `npm install --legacy-peer-deps` runs once when the checkout has no
  `node_modules`, then the template's `lint` → `typecheck` → `build` → `test`
  commands run in order; the first failure stops the run
- a template that declares no commands is reported as **failed** instead of
  silently "succeeding"
- `--cap-drop ALL`, `no-new-privileges`, memory/CPU limits, and the container
  runs as the owner of the checkout (keep the checkout owned by a non-root
  deploy user — a root-owned checkout makes the sandbox run as root)
- host filesystem, Docker socket and secrets are **not** mounted

Tune with `KILO_SANDBOX_MEMORY`, `KILO_SANDBOX_CPUS`, `KILO_SANDBOX_TIMEOUT_MS`,
`KILO_SANDBOX_IMAGE` and `KILO_WORKSPACE_ROOT` (see `.env.production.example`).
Without Docker the orchestrator falls back to running commands on the host and
logs a warning.

## 6. Updating a running deployment

```sh
cd codeforge-v2
git pull
docker compose -f docker-compose.prod.yml up -d --build   # rebuilds the SPA
docker image prune -f
```

Roll back by checking out the previous commit and repeating the rebuild.

## 7. Operations

```sh
docker compose -f docker-compose.prod.yml logs -f web     # request logs
docker compose -f docker-compose.prod.yml restart web
docker compose -f docker-compose.prod.yml down            # stop (volumes kept)
```

Log rotation is capped at 3 × 10 MB per container in the compose file.
