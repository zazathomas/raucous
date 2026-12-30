# Deploying Raucous on Cloudflare Workers (Free Plan)

This package (`apps/cloudflare/`) runs **Raucous — Play Loud** completely serverless at the Cloudflare edge on the **$0/month Workers Free Plan**, while leaving the Node/Docker/Kubernetes target (`apps/server/`, `Dockerfile`, `docker-compose.yml`, `charts/raucous/`) completely untouched.

## Architecture on Cloudflare Free Tier

| Concern | Cloudflare Primitive | Why It Stays Free |
| --- | --- | --- |
| **React PWA, icons & 6 reaction MP3s** | **Workers Static Assets** (`../web/dist`) | Unlimited free requests; `run_worker_first: ["/api/*", "/ws/*"]` ensures static files never touch your 100k/day Worker budget. |
| **Live Rooms & Real-Time WebSockets** | **SQLite-backed Durable Object (`RoomDO`)** | Available on the Free Plan (`100k req/day`, `13,000 GB-s/day`). Uses **WebSocket Hibernation** (`ctx.acceptWebSocket` + `setWebSocketAutoResponse` for pings) and **DO Alarms** for game timers, so idle rooms burn **0 GB-s** and incoming WS messages bill at **20:1**. |
| **Big Screen `/tv` Pairing** | **SQLite-backed Durable Object (`TvPairingDO`)** | Hibernatable WebSockets + edge ping auto-response. |
| **Club Profiles, Leaderboards & Custom Packs** | **Cloudflare D1** (`5M reads/day`, `100k writes/day`, `5 GB`) | All 59 built-in packs are served directly from Worker memory (**0 D1 reads**); D1 stores only Club Profiles, custom packs, and completed match results. |
| **PIN Hashing** | **Web Crypto `PBKDF2-SHA256`** | Native BoringSSL `crypto.subtle` (~1–2 ms CPU) — stays safely inside the **10 ms Free Plan CPU limit**. |

## Local Development & Testing

```bash
# 1. Install workspace dependencies & build the PWA
pnpm install
pnpm --filter @raucous/web build

# 2. Apply D1 schema locally
pnpm --filter @raucous/cloudflare db:migrate:local

# 3. Start local Cloudflare Workers + D1 + Durable Objects dev server
pnpm dev:cf
```

Run the full automated Cloudflare Workers E2E test suite (real `wrangler dev` + D1 + SQLite Durable Objects + 3-client Chromium):

```bash
pnpm test:cf
```

## Deploy to Cloudflare Workers ($0/month)

### 1. Authenticate Wrangler

```bash
pnpm --filter @raucous/cloudflare exec wrangler login
```

### 2. Configure GitHub Secrets & Automated Release Deploys

Production deploys run automatically via `.github/workflows/ci-release.yml` on every **published GitHub Release** (or manually via **Actions → CI & Docker Release → Run workflow → Deploy to Cloudflare**).

Configured resources:
- **Custom domain**: `https://raucous.app` (bound via `custom_domain: true` in `apps/cloudflare/wrangler.jsonc`)
- **D1 database**: `raucous-db` (`269e0039-c1bd-4711-bd54-ee1e8067cc5c`)

Required GitHub Actions repository secrets:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` *(Account API Token or User API Token starting from the **Edit Cloudflare Workers** template + **Account → D1 → Edit**, scoped to your account and the `raucous.app` zone)*
- `RAUCOUS_SECRET` *(32+ byte random signing secret for Club Profile tokens)*

### 3. Manual Deploy from Local CLI (Optional)

```bash
pnpm --filter @raucous/cloudflare db:migrate:remote
pnpm deploy:cf
```
