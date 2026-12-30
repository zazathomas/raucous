<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/raucous-banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/raucous-banner-light.svg" />
  <img alt="Raucous — Play Loud" src="docs/assets/raucous-banner-light.svg" width="880" />
</picture>

<br />
<br />

[![CI & Docker Release](https://github.com/zazathomas/raucous/actions/workflows/ci-release.yml/badge.svg)](https://github.com/zazathomas/raucous/actions/workflows/ci-release.yml)
[![GHCR Image](https://img.shields.io/badge/ghcr.io-raucous-111111?logo=docker&logoColor=white)](https://github.com/zazathomas/raucous/pkgs/container/raucous)
[![Multi-Arch](https://img.shields.io/badge/arch-amd64%20%7C%20arm64-234DF2)](#docker-compose)
[![Games](https://img.shields.io/badge/games-12%20%C2%B7%2061%20packs-FF4D29)](#games-in-the-box)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-1D7A2E?logo=node.js&logoColor=white)](#local-development)
[![License: MIT](https://img.shields.io/badge/license-MIT-FFD400)](LICENSE)

<br />

**Self-hosted, mobile-first party games for friends, house parties, and social clubs.**
<br />
Scan a QR code on any phone, pair an optional Big Screen TV, and jump straight into 12 games with zero app installs.

<br />

[Screenshots](#screenshots) · [Features](#highlights) · [Games](#games-in-the-box) · [Cloudflare Workers](#cloudflare-workers-free-plan) · [Docker Compose](#docker-compose) · [Kubernetes (Helm)](#kubernetes-helm) · [Local Dev](#local-development) · [Architecture](#architecture)

</div>

---

## Screenshots

<table>
  <tr>
    <td align="center" width="24%">
      <img src="docs/assets/screenshot-phone-home.png" alt="Raucous mobile home screen" width="210" />
      <br />
      <sub><b>Mobile Home</b> · Riso Party Zine</sub>
    </td>
    <td align="center" width="24%">
      <img src="docs/assets/screenshot-phone-lobby.png" alt="Raucous mobile room lobby" width="210" />
      <br />
      <sub><b>Phone Lobby</b> · Co-GMs, Teams &amp; Reactions</sub>
    </td>
    <td align="center" width="52%">
      <img src="docs/assets/screenshot-tv-stage.png" alt="Raucous Big Screen TV stage" width="460" />
      <br />
      <sub><b>Big Screen TV Stage</b> · Live QR, Avatars &amp; Floating Reactions</sub>
    </td>
  </tr>
</table>

---

## Highlights

- **Zero-Friction Phone Join + PWA**: Works straight in iPhone Safari and Android Chrome via QR code or custom 4–10 character room codes. Supports Home Screen install, Screen Wake Lock, auto-reconnecting WebSockets, and offline-cached audio.
- **Phones + Optional Big Screen TV**:
  - Bookmark **`/tv`** on any living-room TV, laptop, or tablet to pair and beam rooms in one tap (`/tv/link/:tvCode`).
  - Open **`/room/:code/stage`** for a 10-foot dark stage with live prompts, timers, leaderboards, floating avatar reactions, and a full-screen **Victory Ceremony** podium.
- **Dual Switchable Themes**: Flip live between **Riso Party Zine** (default halftone print) and **Sunlit Clubhouse** (warm tabletop cardstock), synced across tabs.
- **Live Crowd Energy**:
  - **Real Audio Reactions**: 6 rate-limited reaction buttons (`FIRE!`, `DEAD!`, `CAP!`, `CLAP!`, `NO WAY!`, `MVP!`) with bundled soundbites and floating TV chips, plus a join chime on TV and Host phones.
  - **Synchronized Spin-the-Wheel**: Let the lobby wheel pick the next game live across every screen.
  - **16 Custom Operative Avatars**: Crisp inline SVG character portraits with eyewear filters and color swatches.
- **Flexible Hosting & Teams**:
  - Promote or demote **Co-GMs** mid-session, toggle independently between **Playing** (server strips secret answers/prompts) and **Moderating**, or rescue a room if all GMs disconnect.
  - Enable **Room-Wide Persistent Teams** once in the lobby so squads carry across team games (*Trivia*, *Charades*, *Taboo*, *Debate*, *Word Shake*, *Riddle Me This*) with fair per-member session scoring.
- **3-Tier Leaderboards & Pack Workshop**: Track **This Game**, **Tonight's Session** (with consecutive Win Streaks), and **Club All-Time** (handle + 4-digit PIN in SQLite). Duplicate built-in decks, build custom packs with bulk paste, or import/export JSON.

---

## Games in the Box

**12 modular games · 61 built-in packs** (Naija-first editions alongside Global decks, plus custom categories):

| Game | Packs | Players | Modes & Highlights |
| --- | :---: | :---: | --- |
| **Trivia** | 9 *(160 Qs)* | 1–30 | Solo & Shared-Lock Squads, MC / True-False / Open Text, speed & streak bonuses, GM overrides |
| **Charades** | 6 | 2–30 | Solo & Teams, actor-only secret prompts, live timer, skip limits, turn-recap disputes |
| **Imposter** | 4 | 3–20 | Social deduction, tap-to-peek privacy shield, optional category hint, speaking order & unmasking |
| **Debate** | 4 | 2–30 | Solo & Teams, Agree/Disagree stance lock, Devil's Advocate flip, secret judging & Mic-Drop bonus |
| **Name · Place · Animal · Thing** | 3 | 2–20 | Live letter spin, unique (10 pts) vs. duplicate (5 pts) scoring, table **Cap!** challenges |
| **Taboo** | 4 | 4–30 | Team clues with live opposing-team Buzzer Police phones and forbidden-word lists |
| **Most Likely To…** | 4 | 3–30 | Secret majority voting with a 15-second defense spotlight for the winner |
| **Banter Battle** | 6 | 3–20 | Fill-in-the-blank caption clashes scaling from All-In tables to 1v1 duels & 2× Grand Finale |
| **Do or Drink** | 4 | 2–24 | Hot-Seat dares & table-wide cards, plus a full **Zero-Alcohol Mode** toggle |
| **On The Dial** | 5 | 2–24 | Spectrum clue-giving with shared team needles, Left/Right steal bets, and shutter reveal |
| **Word Shake** | 4 | 1–20 | Shaken letter grid, swipe/tap/type words with Scrabble letter values & length multipliers, Unique Only vs. Keep All scoring, Theme Bonus Packs |
| **Riddle Me This** | 6 | 1–20 | Solo run, Turn-by-Turn, Group Steals & Free-for-All speed race with smart answer matching, hints & GM overrides |

---

## Deployment

Pre-built multi-architecture images (`linux/amd64` and `linux/arm64`) are published automatically to GitHub Container Registry:

- **Latest `main` build**: `ghcr.io/zazathomas/raucous:main`
- **Pinned releases**: `ghcr.io/zazathomas/raucous:vX.Y.Z` *(plus `:latest` on stable GitHub Releases)*

### Cloudflare Workers (Free Plan)

Run Raucous globally for **$0/month** via [`apps/cloudflare/`](apps/cloudflare/) using **Workers Static Assets** (unlimited free PWA/audio requests), **SQLite-backed Durable Objects** (`RoomDO` + `TvPairingDO` with Hibernatable WebSockets and Alarms), and **Cloudflare D1** — without touching the Docker/Kubernetes setup:

```bash
# 1. Login & create D1 database (paste the returned database_id into apps/cloudflare/wrangler.jsonc)
pnpm --filter @raucous/cloudflare exec wrangler login
pnpm --filter @raucous/cloudflare exec wrangler d1 create raucous-db

# 2. Apply schema, set signing secret & deploy
pnpm --filter @raucous/cloudflare db:migrate:remote
openssl rand -hex 32 | pnpm --filter @raucous/cloudflare exec wrangler secret put RAUCOUS_SECRET
pnpm deploy:cf
```

See [`apps/cloudflare/README.md`](apps/cloudflare/README.md) for local `wrangler dev`, `pnpm test:cf`, custom domains, and Free Plan quota notes.

### Docker Compose

The repository includes a production-ready [`docker-compose.yml`](docker-compose.yml) with persistent SQLite storage (`/data`), health checks, and non-root execution:

```bash
# Optional: pin a custom signing secret (otherwise auto-generated in /data/.raucous-secret)
export RAUCOUS_SECRET="$(openssl rand -hex 32)"

docker compose up -d
```

Open **`http://<your-lan-ip>:3001`** on phones or **`http://<your-lan-ip>:3001/tv`** on a Big Screen TV.

> **Updating to the newest image:**
> ```bash
> docker compose pull && docker compose up -d
> ```
> To build from local source instead of pulling GHCR, swap `image:` for `build: .` in `docker-compose.yml`.

### Docker CLI

```bash
docker run -d \
  --name raucous \
  --restart unless-stopped \
  -p 3001:3001 \
  -v raucous-data:/data \
  -e RAUCOUS_SECRET="$(openssl rand -hex 32)" \
  ghcr.io/zazathomas/raucous:main
```

### Kubernetes (Helm)

A dedicated, hardened Helm chart lives in [`charts/raucous/`](charts/raucous/) with:

- **SQLite-safe lifecycle**: `replicaCount: 1` with `strategy.type: Recreate` and a `ReadWriteOnce` PVC (`helm.sh/resource-policy: keep`) so upgrades never lock the database or lose Club Profiles and custom packs.
- **Hardened container defaults**: Non-root UID `1000`, `readOnlyRootFilesystem: true` (writable mounts restricted to `/data` PVC and `/tmp` `emptyDir`), `allowPrivilegeEscalation: false`, `RuntimeDefault` seccomp, and startup/liveness/readiness probes on `/api/health`.
- **Flexible routing**: Supports classic **Ingress** (`networking.k8s.io/v1` with NGINX WebSocket timeout presets & cert-manager TLS) and **Kubernetes Gateway API `HTTPRoute`** (`gateway.networking.k8s.io/v1`).
- **GitOps secret support**: Auto-generates and preserves `RAUCOUS_SECRET` across upgrades, or consumes an external `auth.existingSecret`.

```bash
# Quick install (ClusterIP + 2Gi PVC)
helm upgrade --install raucous ./charts/raucous \
  --namespace raucous --create-namespace
```

```bash
# Install with NGINX Ingress + TLS + WebSocket timeouts
helm upgrade --install raucous ./charts/raucous \
  --namespace raucous --create-namespace \
  --set ingress.enabled=true \
  --set ingress.className=nginx \
  --set 'ingress.annotations.cert-manager\.io/cluster-issuer=letsencrypt-prod' \
  --set 'ingress.annotations.nginx\.ingress\.kubernetes\.io/proxy-read-timeout=3600' \
  --set 'ingress.annotations.nginx\.ingress\.kubernetes\.io/proxy-send-timeout=3600' \
  --set ingress.hosts[0].host=raucous.example.com \
  --set ingress.hosts[0].paths[0].path=/ \
  --set ingress.hosts[0].paths[0].pathType=Prefix \
  --set ingress.tls[0].secretName=raucous-tls \
  --set ingress.tls[0].hosts[0]=raucous.example.com
```

See [`charts/raucous/README.md`](charts/raucous/README.md) and [`charts/raucous/values.yaml`](charts/raucous/values.yaml) for Gateway API `HTTPRoute`, `existingSecret`, `existingClaim`, and full configuration values.

> **PWA & HTTPS Note**: iOS Safari ("Add to Home Screen") and Android Chrome require HTTPS (or `localhost`) for full Service Worker offline caching. Terminate TLS via Ingress, Gateway API, Caddy, Cloudflare Tunnel, or Tailscale Serve.

---

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | HTTP & WebSocket listen port |
| `HOST` | `0.0.0.0` | Network interface bind address |
| `DB_PATH` | `./data/raucous.db` | SQLite database file path (`:memory:` supported for tests) |
| `STATIC_DIR` | `../../web/dist` | Path to compiled PWA static bundle served by Fastify |
| `RAUCOUS_SECRET` | *(auto-generated)* | Signing secret for Club Profile auth tokens (persisted beside `DB_PATH` if omitted) |

---

## Local Development

Requires **Node.js 22+** and **pnpm 12+**.

```bash
pnpm install
pnpm dev
```

- **Web PWA (Vite)**: `http://localhost:5173` *(proxies `/api` and `/ws` to `:3001`)*
- **Server (Fastify + WS + SQLite)**: `http://localhost:3001`

### Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run Fastify server and Vite PWA concurrently |
| `pnpm build` | Build production PWA (`apps/web/dist`) and server (`apps/server/dist`) |
| `pnpm typecheck` | Strict `tsc --noEmit` across all 14 workspace packages |
| `pnpm test` | Run all 697 Vitest unit and WebSocket full-game integration tests |
| `pnpm test:e2e` | Run the 3-client Playwright Chromium E2E smoke suite + self-hosted deterministic QA scan suite against the built Node app |
| `pnpm test:qa` | Run only the self-hosted deterministic Playwright + raw-WS QA scan suite (all registered games + shell) |
| `pnpm dev:cf` | Build PWA and run Raucous locally on Cloudflare Workers (`wrangler dev` + D1 + SQLite DOs) |
| `pnpm test:cf` | Run the full 3-client E2E test suite against local Cloudflare Workers (`wrangler dev`) |
| `pnpm deploy:cf` | Build PWA and deploy Raucous to Cloudflare Workers |

### Routes

| Route | Purpose |
| --- | --- |
| `/` | Home — join a room, host a table, manage Club Profile or Pack Workshop |
| `/join/:code` | Direct QR join screen for a specific room |
| `/room/:code` | Phone controller — lobby, games, teams, reactions, leaderboards |
| `/room/:code/stage` | Big Screen TV stage for an active room |
| `/tv` | Bookmarkable Big Screen TV launcher with pairing QR code |
| `/tv/link/:tvCode` | Phone-side TV pairing — beam an existing room or spin up a new one |

---

## Architecture

Monorepo with **14 workspace packages** (`@raucous/*`), server-authoritative pure state machines, and lazy-loaded frontend game bundles:

```text
raucous/
├── apps/
│   ├── server/              # Fastify REST + WebSocket server, RoomManager, TV pairing, Drizzle/SQLite
│   ├── web/                 # React 19 + Tailwind v4 PWA, lazy game loader, TV Stage, Pack Workshop
│   └── cloudflare/          # Optional Cloudflare Workers + SQLite Durable Objects + D1 deployment target
├── packages/
│   ├── shared/              # Domain types, Zod WS/REST/pack schemas, avatars & scoring helpers
│   ├── game-sdk/            # ServerGameModule & ClientGameModule contracts + SVG operative avatars
│   └── games/               # 10 self-contained modules (shared / server / client + Vitest suites)
├── charts/raucous/          # Production Kubernetes Helm chart (PVC, Ingress + Gateway HTTPRoute)
├── scripts/e2e-smoke.mjs    # Playwright multi-client (Host + Guest + TV) E2E smoke suite
├── docker-compose.yml       # Single-command self-hosted Docker Compose setup
└── Dockerfile               # 3-stage BuildKit multi-arch (amd64 + arm64) production image
```

<details>
<summary><b>Adding a new pluggable game module</b></summary>

1. Create `packages/games/<game-id>/` exposing `./shared` (`GameManifest`, Zod `configSchema` & `actionSchema`, projected view types), `./server` (`defineServerGameModule` with pure transitions & secret-safe `projectState`), and `./client` (`SetupPanel`, `PlayerView`, optional `ModeratorView`, `StageView`).
2. Add the pack item schema in `packages/shared/src/packs.ts`.
3. Register the module on the server (`apps/server/src/registry.ts`, `apps/server/src/services/packService.ts`) and lazy loader on the web (`apps/web/src/lib/games.ts`, Pack Workshop metadata).
4. Add the workspace dependency to `apps/server/package.json`, `apps/web/package.json`, and the `package.json` copy lists in `Dockerfile`, then run `pnpm install && pnpm typecheck && pnpm test`.

</details>

---

## License

Released under the [MIT License](LICENSE) © 2026 Zaza Thomas.
