# AGENTS.md — Raucous Engineering Blueprint

Raucous is a mobile-first, modular party-game PWA for friends and social clubs: instant QR/code joining on phones, optional Big Screen TV Stage (`/tv` pairing & `/room/:code/stage`), live Co-GM promotion, dual visual themes, room-wide persistent teams, and pluggable game modules.

## 1. Repository Layout

```text
raucous/
├── packages/
│   ├── shared/              # Domain types, Zod REST/WS/pack schemas, avatar/team presets, scoring helpers
│   ├── game-sdk/            # ServerGameModule & ClientGameModule contracts + registries
│   └── games/<gameId>/      # Self-contained pluggable game modules (12 total: trivia, charades, imposter,
│                            # debate, npat, taboo, nawho, banter, doordrink, wavelength, wordshake, riddles)
│       └── src/
│           ├── shared/      # Manifest (with rules[]), Zod config/action schemas, public view types
│           ├── server/      # Pure state machine engine, secret-safe projectState, built-in packs
│           ├── client/      # SetupPanel, PlayerView, ModeratorView?, StageView, scoped theme.ts
│           └── __tests__/   # Vitest engine & projection tests
├── apps/
│   ├── server/              # Fastify REST + WebSocket server, Drizzle + better-sqlite3, RoomManager,
│   │                        # TvPairingHub, ClubService, PackService
│   └── web/                 # React 19 + Tailwind v4 + Vite PWA
│       └── src/
│           ├── pages/       # HomePage, JoinPage, RoomPage, StagePage, TvPage, TvLinkPage
│           ├── components/  # ui.tsx, ErrorBoundary, RoomTeamsCard, LeaderboardSheet, ThemeToggle,
│           │                # PackWorkshopModal + pack-workshop/*
│           ├── hooks/       # useRoomSocket, useWakeLock, usePwaInstall
│           └── lib/         # api.ts, games.ts (lazy module loader), storage.ts, sound.ts
└── Dockerfile               # Multi-stage Node 22 build (must list every workspace package.json)
```

## 2. Commands

Requires Node `>=22` and `pnpm 12` (ESM throughout, strict TypeScript).

```bash
pnpm dev        # Run Fastify server (:3001) + Vite PWA (:5173, proxies /api & /ws)
pnpm typecheck  # tsc --noEmit across all workspace packages
pnpm test       # Vitest unit + WebSocket integration suites
pnpm build      # Production PWA (apps/web/dist) + server bundle (apps/server/dist)
```

Production server env vars: `PORT` (default `3001`), `HOST` (`0.0.0.0`), `DB_PATH` (`./data/raucous.db`, supports `:memory:`), `STATIC_DIR` (`../../web/dist`), `RAUCOUS_SECRET`.

## 3. Architecture & Core Patterns

### Server-Authoritative State & Secret-Safe Projections
- All game transitions are pure functions in `ServerGameModule`: `createInitialState`, `handleAction`, `handleTimer`, `handleParticipantChange`, `projectState`, `getLeaderboard`, `isFinished`.
- Side effects (`schedule_timer`, `pause_timer`, `resume_timer`, `clear_timer`, `cue_sound`, `toast`, `commit_result`) are returned declaratively in `TransitionResult.effects` and executed by `apps/server/src/rooms/roomManager.ts`.
- **Never leak secrets to clients.** `projectState(state, viewer)` receives `{ kind: "stage" }` or `{ kind: "participant", participantId, isGm, gmMode }`.
  - Playing GMs (`isGm && gmMode === "playing"`) must receive the exact same secret-stripped view as regular players (no trivia answers, imposter words, actor prompts, taboo cards, or unrevealed votes).
  - Only Moderating GMs (`isGm && gmMode === "moderating"`) receive host answers/spoilers.
  - Big Screen (`viewer.kind === "stage"`) must never expose private player cards or secret votes prior to reveal.

### Frontend Code-Splitting & Isolation
- `apps/web/src/lib/games.ts` imports lightweight `*_MANIFEST` constants from `@raucous/game-*/shared` and dynamically lazy-loads each game's React UI from `@raucous/game-*/client` via `useClientGameModule(gameId)`. Never statically import `@raucous/game-*/client` in `App.tsx`, `HomePage.tsx`, or `RoomPage.tsx`.
- Lazy-load secondary routes (`JoinPage`, `RoomPage`, `StagePage`, `TvPage`, `TvLinkPage`) and `PackWorkshopModal`.
- Wrap routes, active game views (`PlayerView` / `ModeratorView`), and `StageView` in `apps/web/src/components/ErrorBoundary.tsx`.

### Universal Games + Regional Subcategories
- Games use universal top-level names (e.g., *Taboo*, *Most Likely To…*, *Do or Drink*, *Banter Battle*, *On The Dial*, *Word Shake*, *Riddle Me This*).
- `pack.category` serves as the **Edition / Subcategory** (Nigerian editions pre-selected by default alongside Global packs, plus `+ Custom Subcategory` creation in Pack Workshop).
- Every `GameManifest` includes a `rules: string[]` array (3 concise bullets) surfaced in the waiting player lobby and the in-game `? Rules` sheet.

### Room-Wide Persistent Teams
- Managed in the lobby via `room:update_teams` and persisted in SQLite (`rooms.room_teams_json`).
- Team-capable games (`supportsTeams: true`: `charades`, `taboo`, `debate`, `trivia`, `wordshake`, `riddles`) include `useRoomTeams: z.boolean().default(true)` in their config schema and render a **Room Teams vs. Game-Specific Teams** toggle in `SetupPanel.tsx`.
- When `roomTeams.enabled` is true and `config.useRoomTeams !== false`, `RoomManager` injects resolved `{ teamCount, teamNames, teamAssignments }` into `room:start_game`.
- `buildSessionTeamLeaderboard` averages `sessionPoints` per squad member (`Math.round(total / memberCount)`) so uneven squads stay fair across both solo and team games.

### Rooms, Scoring, Resilience & Auth
- **Room codes**: 4–10 uppercase alphanumeric characters (`isValidRoomCode` / `normalizeRoomCode` in `packages/shared/src/helpers.ts`).
- **Leaderboards**: *This Game* (game engine), *Tonight's Session* (placement-normalized by default via `computePlacementPoints`, plus Room Teams when enabled), and *Club All-Time* (optional handle + 4-digit PIN in SQLite).
- **Sole-GM disconnect rescue**: `RoomManager` tracks `allGmsDisconnectedSince`. Once all GMs are offline for `gmClaimGraceMs` (30s default), any connected player can send `{ type: "room:claim_gm" }` to take over hosting.
- **Pack ownership**: Built-in packs are immutable (`403`). Custom packs created by a signed-in Club Profile (`authorProfileId !== null`) require a matching `Authorization: Bearer <token>` on `PUT` and `DELETE /api/packs/:id`. Guest-created custom packs remain editable.
- **Live Crowd Reactions**: `room:react` (rate-limited per participant) broadcasts ephemeral `room:reaction` events (`fire`, `laugh`, `cap`, `clap`, `shock`, `crown`, `boom`, `ehee`, `quiet`, `haveit`, `win`, `problems`) to phones and the Big Screen Stage with normalized single-channel MP3 soundboard playback.
- **Synchronized Spin-the-Wheel**: GM-only `room:spin_wheel` (lobby only) picks a candidate game from `gameIds` or all eligible registered games, updates `selectedGameId` and its default config, and broadcasts `room:wheel_spin` (`spinId`, `candidates`, `winnerGameId`, `startedAt`, `durationMs`, `triggeredBy`) for a shared spin animation.
- **Victory Ceremony & Session Win Streaks**: Finished games show a full-screen Stage `VictoryCeremony` over podium results; `RoomManager` tracks each participant's consecutive-win `winStreak` on `SessionLeaderboardEntry` (reset on a non-win, shown live in session standings).

## 4. Checklist: Adding a New Game Module

1. **Create `packages/games/<id>/`** with `package.json`, `tsconfig.json`, and three subpath exports (`./shared`, `./server`, `./client`):
   - `src/shared/index.ts`: `MANIFEST` (including `rules` of 3 short strings), Zod `configSchema` (include `useRoomTeams` if `supportsTeams: true`) & `actionSchema`, projected view types.
   - `src/server/packs.ts`: Built-in packs using `pack.category` for regional/global editions.
   - `src/server/engine.ts` + `index.ts`: `defineServerGameModule(...)` with deterministic `ctx.random` / `ctx.now`, full `disconnected`/`left` handling, secret-safe `projectState`, and `commit_result` on finish.
   - `src/client/`: `SetupPanel.tsx` (with Edition filter pills and `"Pack Workshop"` trigger), `PlayerView.tsx`, optional `ModeratorView.tsx`, `StageView.tsx`, scoped `theme.ts` (`.<id>-*` classes + `:focus-visible` + `prefers-reduced-motion`).
   - `src/__tests__/<id>.test.ts`: Test full gameplay loop, secret projection (playing GM vs moderating GM vs stage), timers, disconnects, and tie-breaking.
2. **Pack schema (`packages/shared/src/packs.ts`)**: Add the Zod item schema and export it.
3. **Server wiring (`apps/server/`)**:
   - Add dependency in `apps/server/package.json`.
   - Register module & built-in packs in `apps/server/src/registry.ts`.
   - Register pack item validator in `apps/server/src/services/packService.ts`.
   - Add an end-to-end WebSocket flow test in `apps/server/src/__tests__/fullGames.test.ts`.
4. **Web wiring (`apps/web/`)**:
   - Add dependency in `apps/web/package.json`.
   - Add manifest + dynamic `import()` loader in `apps/web/src/lib/games.ts`.
   - Add icon mapping in `apps/web/src/components/ui.tsx` (`GameIcon`) if using a new icon key.
   - Add Riso theme overrides in `apps/web/src/index.css` for `.<id>-*` classes.
   - Wire into Pack Workshop (`apps/web/src/components/pack-workshop/` & `RoomPage.tsx` `workshopGameIds`).
5. **Docker & Docs**: Add `COPY packages/games/<id>/package.json ./packages/games/<id>/` to both stages of `Dockerfile` and update `README.md`.

## 5. UI, Theme & UX Standards

- **Dual Themes**: Every screen and game must look intentional in both **Sunlit Clubhouse** (`data-theme="clubhouse"`) and **Riso Party Zine** (`data-theme="riso"`). Consume `--g-*` CSS custom properties (`--g-cream`, `--g-card`, `--g-ink`, `--g-terracotta`, `--g-font-display`, `--g-font-body`, etc.) rather than hardcoding palette hex values.
- **Icons & Numerals**: Use `lucide-react` SVGs exclusively (no raw emoji icons). Apply `font-variant-numeric: tabular-nums` to all timers, scores, and counts. Keep timer units lowercase (`20s`, not `20S`).
- **Mobile-First (`390×844`)**:
  - Maintain `0px` horizontal overflow and `>= 40px` (`44px` preferred) touch targets on interactive controls.
  - Keep modal primary CTAs visible above the fold using `SheetModal`'s sticky `footer` prop.
  - Require 2-tap confirmation on destructive mid-session actions (kick player, end active game).
  - Never show interactive-looking GM controls to waiting non-GM players.
- **Big Screen TV (`1280×800`)**:
  - `StagePage.tsx` owns the top bar (room code, player count, QR overlay toggle, fullscreen, theme, mute). Individual game `StageView` components must **not** duplicate room codes, join URLs, or theme-specific branding.
  - Design for 10-foot viewing distance: large high-contrast typography, no overlapping corner pills.
- **Accessibility**: Preserve pinch-to-zoom (never add `maximum-scale=1.0`), include `aria-label` on icon-only buttons, support `:focus-visible`, and respect `@media (prefers-reduced-motion: reduce)`.

## 6. Server, Database & Security Guardrails

- Validate every REST body and WebSocket frame with Zod schemas from `@raucous/shared`.
- Never use synchronous crypto on request paths—use async `hashPinAsync` / `verifyPinAsync` (`apps/server/src/services/crypto.ts`).
- Keep auth tokens in headers (`Authorization: Bearer` / `x-club-token`), not URL query strings on REST endpoints.
- Preserve rate limiting on auth/room creation, WS `maxPayload` (`64 KB`), per-socket WS message throttling, and `RoomManager`'s idle-room memory sweep.
- Keep SQLite schema changes backward-compatible: update both `apps/server/src/db/schema.ts` and `CREATE_TABLES_SQL` + additive `PRAGMA table_info` migrations in `apps/server/src/db/client.ts`.

## 7. Pre-Completion Verification

Before finishing any non-trivial change:
1. `pnpm typecheck` — zero errors across all workspace packages.
2. `pnpm test` — all unit and WebSocket integration suites green.
3. `pnpm build` — both `@raucous/web` (check split chunks stay lean) and `@raucous/server` build cleanly.
4. For UI/UX changes, verify live rendered screens in a headless browser at `390×844` (mobile) and `1280×800` (Big Screen TV) in both **Clubhouse** and **Riso** themes with zero console errors and zero horizontal overflow.
