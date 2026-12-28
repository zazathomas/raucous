# Deploying Raucous on Cloudflare Workers (Free Plan)

This package (`apps/cloudflare/`) runs **Raucous — Play Loud** completely serverless at the Cloudflare edge on the **$0/month Workers Free Plan**, while leaving the Node/Docker/Kubernetes target (`apps/server/`, `Dockerfile`, `docker-compose.yml`, `charts/raucous/`) completely untouched.

## Architecture on Cloudflare Free Tier

| Concern | Cloudflare Primitive | Why It Stays Free |
| --- | --- | --- |
| **React PWA, icons & 6 reaction MP3s** | **Workers Static Assets** (`../web/dist`) | Unlimited free requests; `run_worker_first: ["/api/*", "/ws/*"]` ensures static files never touch your 100k/day Worker budget. |
| **Live Rooms & Real-Time WebSockets** | **SQLite-backed Durable Object (`RoomDO`)** | Available on the Free Plan (`100k req/day`, `13,000 GB-s/day`). Uses **WebSocket Hibernation** (`ctx.acceptWebSocket` + `setWebSocketAutoResponse` for pings) and **DO Alarms** for game timers, so idle rooms burn **0 GB-s** and incoming WS messages bill at **20:1**. |
| **Big Screen `/tv` Pairing** | **SQLite-backed Durable Object (`TvPairingDO`)** | Hibernatable WebSockets + edge ping auto-response. |
| **Club Profiles, Leaderboards & Custom Packs** | **Cloudflare D1** (`5M reads/day`, `100k writes/day`, `5 GB`) | All 49 built-in packs are served directly from Worker memory (**0 D1 reads**); D1 stores only Club Profiles, custom packs, and completed match results. |
| **PIN Hashing** | **Web Crypto `PBKDF2-SHA256`** | Native BoringSSL `crypto.subtle` (~1–2 ms CPU) — stays safely inside the **10 ms Free Plan CPU limit**. |

## Local Development & Testing

```bash
# 1. Install workspace dependencies & build the PWA
pnpm install
pnpm --filter @gaggle/web build

# 2. Apply D1 schema locally
pnpm --filter @gaggle/cloudflare db:migrate:local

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
pnpm --filter @gaggle/cloudflare exec wrangler login
```

### 2. Create the D1 Database & Apply Schema

```bash
pnpm --filter @gaggle/cloudflare exec wrangler d1 create raucous-db
```

Copy the `database_id` UUID printed by Wrangler into `apps/cloudflare/wrangler.jsonc` (`d1_databases[0].database_id`), then apply the schema remotely:

```bash
pnpm --filter @gaggle/cloudflare db:migrate:remote
```

### 3. Set Your Signing Secret

```bash
openssl rand -hex 32 | pnpm --filter @gaggle/cloudflare exec wrangler secret put GAGGLE_SECRET
```

### 4. Build & Deploy!

```bash
pnpm deploy:cf
```

Wrangler uploads the static PWA assets, registers the `RoomDO` and `TvPairingDO` SQLite-backed Durable Objects, and prints your live HTTPS URL (e.g., `https://raucous.<your-subdomain>.workers.dev`).

> **Custom domain**: Add a `"routes"` entry in `wrangler.jsonc` or bind a custom domain (like `raucous.app` or `raucous.gg`) directly in the Cloudflare Dashboard under **Workers & Pages → raucous → Settings → Domains & Routes**. HTTPS + Service Worker PWA install work automatically out of the box.
