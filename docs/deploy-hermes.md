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

### HTTPS with Caddy (`code.donmatthews.live`)

The `tls` profile runs [Caddy](https://caddyserver.com) as the public entry
point. It obtains and renews a Let's Encrypt certificate for `DOMAIN`
automatically, redirects `http://` to `https://`, adds HSTS, and proxies to the
nginx container on the internal network — so the WebContainer isolation headers
still reach the browser.

Prerequisites, once:

1. **DNS** — an `A` (and `AAAA` if the VPS has IPv6) record for
   `code.donmatthews.live` pointing at the VPS public IP.
   `dig +short code.donmatthews.live` must return that IP.
2. **Firewall** — inbound TCP 80 and 443 (and UDP 443 for HTTP/3) open.
   Port 80 must stay open: Let's Encrypt validates the domain over it and Caddy
   uses it for HTTP→HTTPS redirects and renewals.
3. **Nothing else on 80/443** — stop any host-level nginx/Apache first.

Configure `.env`:

```sh
VITE_CONVEX_URL=https://<deployment>.convex.cloud
DOMAIN=code.donmatthews.live
WEB_BIND=127.0.0.1      # keep :3000 off the public interface
# ACME_EMAIL=you@donmatthews.live   # optional expiry notices
```

Start the stack with TLS:

```sh
docker compose -f docker-compose.prod.yml --profile tls up -d --build
docker compose -f docker-compose.prod.yml ps        # web and caddy both healthy
```

Verify:

```sh
curl -sI http://code.donmatthews.live | head -3      # 308 → https://
curl -sI https://code.donmatthews.live/ | head -5    # 200, strict-transport-security
curl -sI https://code.donmatthews.live/ | grep -i cross-origin
#   cross-origin-opener-policy: same-origin
#   cross-origin-embedder-policy: credentialless
```

Certificates live in the `caddy_data` volume and renew ~30 days before expiry —
keep that volume. Logs: `docker compose -f docker-compose.prod.yml logs -f caddy`.

Troubleshooting:

- **No certificate / `challenge failed`** — DNS not pointing here yet, port 80
  blocked, or a Cloudflare "orange cloud" proxying the record (set it to
  "DNS only" until the first certificate is issued).
- **Too many failed validations** — Let's Encrypt rate-limits; fix the cause and
  wait, or test with `DOMAIN=localhost` (internal self-signed cert).
- **502 from Caddy** — the `web` container is down or unhealthy:
  `docker compose -f docker-compose.prod.yml ps web` and its logs.

### Existing Caddy (current Hermes setup)

Hermes already runs Caddy in its own container, so do **not** start the bundled
one — leave `--profile tls` off or the two fight over ports 80/443. That Caddy
terminates TLS and forwards to the web container:

- Keep the web port published (`WEB_BIND=0.0.0.0`, the default) so the Caddy
  container can reach it through the host gateway. Do not open 3000 in the
  Contabo firewall — only 80/443 are public.
- From a bridge-network Caddy, proxy to `host.docker.internal:3000` (that
  container needs `extra_hosts: ["host.docker.internal:host-gateway"]`), or to
  the app container name on a shared network. `127.0.0.1:3000` inside the Caddy
  container is Caddy itself and will not reach the app.

Caddyfile block:

```
code.donmatthews.live {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000; includeSubDomains"
	reverse_proxy host.docker.internal:3000
}
```

There is **no** `caddy` systemd unit on Hermes, so `systemctl reload caddy`
does nothing. Validate and reload the container instead:

```sh
docker exec <caddy-container> caddy validate --config /etc/caddy/Caddyfile
docker exec <caddy-container> caddy reload --config /etc/caddy/Caddyfile
docker logs --tail 50 <caddy-container>   # watch for "certificate obtained"
```

Caddy issues the certificate by itself once DNS points at the VPS and the site
block is loaded — the app container does not need to be up first, and failed
issuance is retried automatically. A `tlsv1 alert internal error` on 443 means
Caddy has no certificate for that name yet. Leave the nginx COOP/COEP headers
alone — they pass through Caddy untouched.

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
