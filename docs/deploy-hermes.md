# Deploying CodeForge on Hermes (Contabo VPS, Docker)

The production stack is two services in `docker-compose.prod.yml`:

| Piece | Where it runs | Config |
| --- | --- | --- |
| API backend (Node HTTP + SSE server, JSON file store) | `api` container on the VPS | `server/Dockerfile`, `docker-compose.prod.yml` |
| Web app (React SPA) | `web` container (nginx) on the VPS | `Dockerfile`, `docker/nginx.conf`, `docker-compose.prod.yml` |
| Agent sandbox (isolated worker containers) | spawned on the VPS by `.kilo/workers/manager.js` | `docker/worker.Dockerfile`, `.kilo/workers/manager.js` |

State lives in the `codeforge-v2-data` Docker volume (mounted at `/data` in
the api container). AI provider keys, `RESEND_API_KEY`, Stripe keys and OAuth
secrets live in `/home/hermes/codeforge-v2.env` (the api service's `env_file`
on the host), not in the repo.

The host Caddy (`apex-contabo-caddy-1`) is the public front door:
`code.donmatthews.live` proxies `/api/*`, `/http/*` and `/preview/*` to the
api service and everything else to web. Both containers bind to the Docker
gateway IP (`172.18.0.1`) — api on `:4101`, web on `:3002` — so the app is
only reachable through HTTPS, not on the raw ports. Do NOT add a bundled
Caddy/tls profile to this compose file — the host already terminates HTTPS.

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
$EDITOR .env        # set VITE_API_URL (empty = same origin) and the ports
```

`.env` holds compose-time variables only (`VITE_API_URL`, `SITE_URL`,
`WEB_PORT`, `WEB_BIND`, `API_PORT`). The api service's secrets come from
`/home/hermes/codeforge-v2.env` — create it on the host with the keys listed
in `.env.production.example` before starting the stack.

`VITE_API_URL` is baked into the bundle at **build** time, so changing it
requires a rebuild (step 3), not just a restart. Empty means the SPA calls
`/api/*` on the same origin and the host Caddy proxies those to the api
service.

## 3. Build and start

```sh
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps          # api and web should be "healthy"
```

The app is then served on `https://code.donmatthews.live` through the host
Caddy. The api health endpoint is `GET /api/health` on `:4101`; the web
container health check probes `GET /healthz`.

### HTTPS (host Caddy, `code.donmatthews.live`)

Hermes already runs Caddy on the host, so do **not** start a bundled one.
The host Caddy terminates TLS and forwards to the containers on the Docker
gateway IP:

- `code.donmatthews.live` → web container (`172.18.0.1:3002`) for the SPA,
  `/api/*`, `/http/*` and `/preview/*` → api container (`172.18.0.1:4101`).
- Confirm the host Caddyfile block for `code.donmatthews.live` exists before
  announcing the site live.

### Reloading the host Caddy

There is **no** `caddy` systemd unit on Hermes, so `systemctl reload caddy`
does nothing. Validate and reload the container instead:

```sh
docker exec apex-contabo-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker exec apex-contabo-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
docker logs --tail 50 apex-contabo-caddy-1   # watch for "certificate obtained"
```

Caddy issues the certificate by itself once DNS points at the VPS and the site
block is loaded. A `tlsv1 alert internal error` on 443 means Caddy has no
certificate for that name yet.

Prerequisites, once:

1. **DNS** — an `A` (and `AAAA` if the VPS has IPv6) record for
   `code.donmatthews.live` pointing at the VPS public IP.
   `dig +short code.donmatthews.live` must return that IP.
2. **Firewall** — inbound TCP 80 and 443 (and UDP 443 for HTTP/3) open.
   Port 80 must stay open: Let's Encrypt validates the domain over it and Caddy
   uses it for HTTP→HTTPS redirects and renewals.
3. **Nothing else on 80/443** — stop any host-level nginx/Apache first.

Verify:

```sh
curl -sI http://code.donmatthews.live | head -3      # 308 → https://
curl -sI https://code.donmatthews.live/ | head -5    # 200, strict-transport-security
curl -sI https://code.donmatthews.live/ | grep -i cross-origin
#   cross-origin-opener-policy: same-origin
#   cross-origin-embedder-policy: credentialless
```

## 4. Verify the deployment

```sh
# API health (from the host, via the Docker gateway IP)
curl -s http://172.18.0.1:4101/api/health

# App shell + SPA fallback for a deep route
curl -sI http://172.18.0.1:3002/ | head -1
curl -s  http://172.18.0.1:3002/project/anything | head -5

# The in-browser sandbox needs cross-origin isolation — both headers must be present
curl -sI http://172.18.0.1:3002/ | grep -i 'cross-origin'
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
docker compose -f docker-compose.prod.yml up -d --build   # rebuilds api + web
docker image prune -f
```

Roll back by checking out the previous commit and repeating the rebuild.

## 7. Operations

```sh
docker compose -f docker-compose.prod.yml logs -f web     # request logs
docker compose -f docker-compose.prod.yml logs -f api     # backend logs
docker compose -f docker-compose.prod.yml restart web
docker compose -f docker-compose.prod.yml down            # stop (volumes kept)
```

Log rotation is capped at 3 × 10 MB per container in the compose file.
