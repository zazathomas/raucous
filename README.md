# Raucous — Play Loud

Mobile-first modular party-game web app (PWA) for friends and social clubs *(workspace scope `@gaggle/*`)*. Scan a QR code, jump into a shared room, play multiple games back-to-back, and track live leaderboards across the round, the night, and the club.

## Highlights

- **Instant QR Join + Mobile-First PWA**: Works out of the box in iPhone Safari and Android Chrome with standalone PWA install support, safe-area layout, pinch-to-zoom, auto-reconnecting WebSockets, Screen Wake Lock, and zero-asset Web Audio sound cues.
- **10 Modular Games & 49 Built-in Packs**: Trivia, Charades, Imposter, Debate, Name · Place · Animal · Thing, Taboo, Most Likely To…, Banter Battle, Do or Drink, and On The Dial (Wavelength). Every game ships Naija-first packs alongside Global packs, and GMs can build custom packs and custom subcategories in the Pack Workshop.
- **Dual Switchable Themes**: Flip live between **Sunlit Clubhouse** (tactile tabletop cardstock) and **Riso Party Zine** (neo-brutalist halftone print). The choice is saved per device and syncs across open tabs.
- **Phones + Optional Big Screen TV**:
  - **TV Launcher (`/tv`)**: A bookmarkable, remote-friendly landing page for any TV, laptop, or tablet. It shows a pairing QR code so a phone can beam a room in one tap (`/tv/link/:tvCode`) or spin up a fresh room and send it straight to the TV.
  - **Room Stage (`/room/:code/stage`)**: Open directly on a big screen for a dark-felt lobby QR code, live prompts, timers, and leaderboards.
- **Flexible Room Codes & QR Modes**: Any 4–10 character custom room code is valid. The invite QR toggles between **App Auto-Fill** (opens Raucous with the code pre-filled) and **Direct Join** (opens the join screen for that code), with one-tap **Save QR** PNG export, copy link, and native share.
- **Live Co-GM Promotion & Playing/Moderating Modes**: Any Game Master can promote or demote Co-GMs live in the lobby or mid-game. Each GM toggles independently between **Playing** (competes blind with secret answers/prompts stripped server-side) and **Moderating** (full host view with answers and manual overrides).
- **Room-Wide Persistent Teams**: Turn on Room-Wide Teams once in the lobby and teams persist across the entire night, with shuffle and manual reassignment. Team-enabled games sync with the room roster by default and can switch to **Game-Specific Teams** per game.
- **Live Crowd Reactions, Spin-the-Wheel & Victory Ceremony**: Phones can fire rate-limited live crowd reactions (`room:react`: fire, laugh, cap, clap, shock, crown) that pop on every screen and the Big Screen TV. In the lobby, a GM can trigger a synchronized **Spin-the-Wheel** (`room:spin_wheel`) across all phones and the stage to pick the next game. Finished games roll into a full-screen **Victory Ceremony** on the Stage, while **Session Win Streaks** track consecutive game-night wins.
- **3-Tier Live Leaderboards**:
  1. **This Game** — Live per-game standings with rank movement, deltas, streaks, and player/team views.
  2. **Tonight's Session** — Cumulative room standings across multiple games (fair placement points or raw points), including **Session Team Standings** when Room-Wide Teams are active.
  3. **Club All-Time** — Optional zero-SMTP Club Profiles (handle + 4-digit PIN) tracked permanently in SQLite.
- **Pluggable Starter Modules + Pack Workshop**: Duplicate built-in packs, build custom packs on mobile (including bulk paste), manage custom subcategories, or import/export packs as JSON.

## The 10 Built-in Games (49 Packs)

| Game | Package | Built-in Packs | What it does |
| --- | --- | --- | --- |
| **Trivia** | `packages/games/trivia` | 9 packs, 160 questions | 7 built-in subcategories plus custom club subcategories, including three Nigerian Trivia packs (*Naija & Beyond*, *Naira, Leaders & Heritage*, *Naija Pop, Afrobeats & Culture*). Multiple Choice, True-False, and Open Text formats, speed or flat scoring, streak bonuses, and GM overrides. |
| **Charades** | `packages/games/charades` | 6 decks | Team and Solo modes with private actor-only prompts, live timers, skip limits, and turn-summary dispute toggles. |
| **Imposter** | `packages/games/imposter` | 4 word decks | Everyone shares a secret word except the Imposter. Tap-to-peek privacy shield, optional category hint, speaking-order spotlight, single-vote balloting, and dramatic unmasking reveals. |
| **Debate** | `packages/games/debate` | 4 topic packs | Researched party motions with Solo & Team modes, **Agree / Disagree** stance lock-in (plus GM Devil's Advocate flip), speaking spotlight + timer, secret **Valid / Not Buying It** judging, proportional scoring, and Unanimous Mic-Drop bonuses. |
| **Name · Place · Animal · Thing** | `packages/games/npat` | 3 packs | The notebook letter race live on phones and TV: spin a letter, fill every column, score 10 for unique answers or 5 for duplicates, and call **Cap!** on bogus entries. |
| **Taboo** | `packages/games/taboo` | 4 packs | Fast-paced team Taboo with live opposing-team Buzzer Police phones, forbidden-word lists, and round recaps. |
| **Most Likely To…** | `packages/games/nawho` | 4 packs | Read the prompt, secretly point at someone at the table, match the majority for points, and give the winner 15 seconds to defend themselves. |
| **Banter Battle** | `packages/games/banter` | 6 packs | Fill-in-the-blank caption clashes that auto-scale from All-In tables to 1v1 duels, ending in a double-points Grand Finale. |
| **Do or Drink** | `packages/games/doordrink` | 4 packs | Solo Hot-Seat dares and Table-Wide Take-a-Shot-If cards with an optional **Zero-Alcohol Mode** that rewrites every shot prompt into clean pass penalties. |
| **On The Dial** | `packages/games/wavelength` | 5 decks | One Psychic sees the hidden target on a spectrum and gives a single clue; everyone else slides their dial needle to hit Bullseye (+4), Close (+3), or Near (+2). Solo and Team modes, shared team needle, Left/Right steal bets, synergy bonuses, and a sweeping shutter reveal. |

## Quick Start

Requires **Node.js 22+** and **pnpm 12+**.

```bash
pnpm install
pnpm dev
```

- Web PWA (Vite): `http://localhost:5173` (proxies `/api` and `/ws` to the server)
- Server (Fastify + WebSockets + SQLite): `http://localhost:3001`

### Production Build & Run (Single Port)

```bash
pnpm build
PORT=3001 DB_PATH=./data/gaggle.db pnpm --filter @gaggle/server start
```

When built, the Node server serves the compiled PWA, REST API, and WebSockets together on port `3001`. Open `http://<your-lan-ip>:3001` on your laptop or TV so friends on the same Wi-Fi can scan the QR code from their phones, or bookmark `/tv` on the big screen for the TV launcher.

> **Note on PWA Installation**: Both iOS Safari ("Add to Home Screen") and Android Chrome require HTTPS (or `localhost`) for full service-worker offline caching. For public or club hosting, deploy behind any TLS reverse proxy (Caddy, Fly.io, Railway, Cloudflare Tunnel, or Tailscale Serve).

### Docker

```bash
docker build -t gaggle .
docker run -p 3001:3001 -v gaggle-data:/data -e GAGGLE_SECRET=change-me gaggle
```

The production image runs as the non-root `node` user with `/data` mounted for SQLite persistence, and build tooling is purged after native modules are compiled.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Home — pick a game, host a room, or open the TV launcher |
| `/join/:code` | Join a room by code (QR target) |
| `/room/:code` | Phone room — lobby, games, leaderboards, teams, Pack Workshop |
| `/room/:code/stage` | Big Screen stage for a specific room |
| `/tv` | Bookmarkable Big Screen TV Launcher and pairing screen |
| `/tv/link/:tvCode` | Phone side of TV pairing — beam a live room or create one |

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run Fastify server and Vite PWA in parallel |
| `pnpm build` | Build production PWA (`apps/web/dist`) and server bundle (`apps/server/dist`) |
| `pnpm typecheck` | Run strict `tsc --noEmit` across all 14 workspace packages |
| `pnpm test` | Run all Vitest unit & WebSocket integration suites |

## Architecture

14 workspace packages: `shared`, `game-sdk`, 10 game modules, `server`, and `web`.

```text
gaggle/
├── packages/
│   ├── shared/              # Domain types, Zod WS/REST schemas, avatar/team presets, scoring helpers
│   ├── game-sdk/            # Pluggable ServerGameModule & ClientGameModule contracts + registries
│   └── games/
│       ├── trivia/          # Trivia (9 packs, 160 questions, subcategories)
│       ├── charades/        # Charades (6 decks: team & solo)
│       ├── imposter/        # Imposter (4 word decks)
│       ├── debate/          # Debate (4 topic packs)
│       ├── npat/            # Name · Place · Animal · Thing (3 packs)
│       ├── taboo/           # Taboo (4 packs)
│       ├── nawho/           # Most Likely To… (4 packs)
│       ├── banter/          # Banter Battle (6 packs)
│       ├── doordrink/       # Do or Drink (4 packs + Zero-Alcohol mode)
│       └── wavelength/      # On The Dial (5 spectrum decks)
└── apps/
    ├── server/              # Fastify REST + WS server, TV pairing, Drizzle/SQLite, Club & Pack APIs
    └── web/                 # Mobile-first React 19 + Tailwind v4 PWA, Lobby, TV Launcher/Stage, Pack Workshop
```

Every game package exposes three clean entry points (`./shared`, `./server`, `./client`) and ships its own tests, packs, and theme styling.

## Adding a New Game Module

1. **Create `packages/games/<game-id>/`** exposing:
   - `src/shared/index.ts`: `GameManifest`, Zod `configSchema` & `actionSchema`, and projected `TView` type.
   - `src/server/index.ts`: `defineServerGameModule({ ... })` implementing pure transitions (`createInitialState`, `handleAction`, `handleTimer`, `handleParticipantChange`), secret-safe `projectState(state, viewer)`, and `getLeaderboard(state)`.
   - `src/client/index.ts`: `defineClientGameModule({ ... })` exporting `SetupPanel`, `PlayerView`, optional `ModeratorView`, and `StageView`.
2. **Register it in two one-line spots**:
   - Server: `apps/server/src/registry.ts` (`.register(myGameServerModule)` + any built-in packs) and `apps/server/src/services/packService.ts` (pack item validator)
   - Client: `apps/web/src/lib/games.ts` (manifest + lazy module loader) and the Pack Workshop game metadata/editors
3. Add the workspace dependency to `apps/server/package.json` and `apps/web/package.json`, add the package's `package.json` to the `Dockerfile` copy lists, run `pnpm install`, and the new game automatically appears in Home, Lobby, TV Launcher/Stage, Co-GM controls, and Tonight's Session & Club leaderboards.
