# Raucous Deterministic QA Scans (`qa-scans/`)

Standalone, LLM-free, **registry-driven** Playwright + raw-WebSocket QA scan suite targeting the bug classes distilled from QA Passes 1–24.

Games are discovered live from the target server's `GET /api/games` — the runner never hardcodes a game count or game list. Every discovered game gets automatic Tier-1 baseline coverage; deep Tier-2 coverage is supplied by adapters in `qa-scans/games/<gameId>.mjs`, and any missing adapter/deep coverage is reported as a blocking P2 `COV` finding plus a row in the report's **Game Coverage Matrix**.

## Usage

Make sure a Raucous server is running (default `http://127.0.0.1:3001`), then run:

```bash
# Run against a self-hosted fresh server + temp DB (no manual server needed; used by CI / test:e2e)
pnpm test:qa

# Run against an already-running server on BASE_URL (writes qa-scans/reports/latest.{json,md} on the fly)
pnpm qa:scan
# or directly:
node qa-scans/run-all.mjs

# List available suites & rule IDs
pnpm qa:scan:list

# Run one or more suites
node qa-scans/run-all.mjs --suite secrets
node qa-scans/run-all.mjs --suite layout,shell

# Target a different server or adjust per-suite timeout
BASE_URL=http://127.0.0.1:3001 QA_SUITE_TIMEOUT_MS=240000 node qa-scans/run-all.mjs
```

### Environment Variables & Flags
- `BASE_URL` — Server base URL (default: `http://127.0.0.1:3001`). Runner validates `GET /api/health` returns `{ ok: true }` and discovers the registered games from `GET /api/games` (no hardcoded count).
- `HEADED=1` / `--headed` — Run Chromium headed instead of headless.
- `QA_SUITE_TIMEOUT_MS` / `--timeout-ms <ms>` — Per-suite timeout guard (default: `240000`).
- `--suite <name[,name...]>` — Filter suites to run.
- `--list` — Print available suites and exit `0`.
- `--no-report` — Skip writing `qa-scans/reports/latest.{json,md}`.
- Reports are generated on the fly under `qa-scans/reports/` (gitignored) — never commit QA scan reports or historical findings reports into the repo.
- `pnpm test:qa` / `node qa-scans/self-host.mjs` boots the built server with a temporary SQLite DB (`DB_PATH` in the OS temp dir), runs the scan against it, and cleans up the server + DB. `pnpm test:e2e` runs the Playwright smoke suite followed by this deterministic QA scan, and CI runs `pnpm test:e2e` on every push/PR.

### Exit Codes
- `0` — Zero P1 and zero P2 findings (`P3` informational findings are still reported).
- `1` — One or more P1/P2 findings, or an unhandled suite error/timeout.
- `2` — Invalid CLI flags or target server unreachable / unhealthy.


## Registry-driven coverage (adding games)

- **Discovery:** `qa-scans/lib/registry.mjs` calls `GET /api/games` on every run. The report starts with a **Game Coverage Matrix** showing every discovered game and whether it has an adapter plus Tier-1 `generic` coverage and deep `layout`, `secrets`, `guards`, `copy` coverage.
- **Tier 1 — automatic for every registered game:** the `generic` suite runs with no per-game code. For each discovered game it verifies manifest validity, lobby game selection, SetupPanel load/overflow/touch targets in both themes @390×844, starting a game with the server's default `selectedGameConfig`, and live initial-phase phone + TV Stage 1280×800 layout/hygiene checks.
- **Tier 2 — per-game adapter contract:** add `qa-scans/games/<gameId>.mjs` (default export), matching the manifest `id`:
  ```js
  export default {
    id: "newgame",
    // Optional worst-case pack items for the layout suite (object[] or (ctx) => object[]):
    stressItems: [...],
    // Deep live-phase layout/TV driver (called by the layout suite):
    async layout(ctx) { /* ctx: roomCode, seats, host, guests, stage, all, byId, packs, hostPhone, guestPhone, modPhone, tvPage, auditLiveScreens, returnToLobby, sleep, report */ },
    // Optional hooks for future games (run by the corresponding suites after inline coverage):
    async secrets(ctx) { /* ctx: shared clients + tracker + browser + gmPhone + tvPage + report + manifest */ },
    async guards(ctx) { /* ctx: shared clients + tracker + browser + hostPhone + report + manifest */ },
    async copy(ctx) { /* ctx: shared clients + tracker + browser + phones/TV + report + manifest */ },
    // Optional P0-class regression hooks (run by the regressions suite; assertions live in lib/auditors.mjs):
    async regressionFormSubmit(ctx) { /* class P0A: pointer-tap form submission / inert primary form controls */ },
    async regressionSecretReset(ctx) { /* class P0B: secret reveal re-shield + peek/ready gate reset on deal change */ },
    async regressionModeCopy(ctx) { /* class P0C: alternate-mode forbidden copy lexicon across all surfaces */ },
    async regressionRematchGate(ctx) { /* class P0D: min-player victory/rematch gating + role-switch recovery */ },
  };
  ```
  Every registered game adapter must provide real executable `layout(ctx)`, `secrets(ctx)`, `guards(ctx)`, and `copy(ctx)` functions — all six game-facing suites (`generic`, `layout`, `secrets`, `guards`, `copy`, `regressions`) contain zero hardcoded game IDs and delegate state traversal strictly to the adapters while running shared bug-class auditors from `qa-scans/lib/auditors.mjs`.
- **Fail-loud policy:** if a new game is registered on the server with no `qa-scans/games/<id>.mjs`, or an adapter is missing any of `layout`/`secrets`/`guards`/`copy`, the `generic` suite records a **P2 `COV`** finding (exit code 1) and the coverage matrix marks it **MISSING** — never a silent skip. Tier-1 baseline checks still run for that game.
- **P0 regression hooks:** the coverage matrix tracks the four deep suites (`layout`, `secrets`, `guards`, `copy`). P0 regression hooks (`regressionFormSubmit`, `regressionSecretReset`, `regressionModeCopy`, `regressionRematchGate`) are optional, feature-specific hooks listed in the `regressions` suite notes. Static P0A form-wiring inspection and `E5` UI hygiene (`assertUiHygiene`) run automatically on every registered game screen in `generic` and `layout` (plus Home/Join/Lobby shell screens); games exposing secret peek gates, alternate-mode copy, or min-player victory gating should add the matching P0 hook so the class auditor exercises them.

## Suites & Rule IDs

| Suite | Rule IDs | Scope |
|---|---|---|
| `generic` | `COV`, `D0`, `A1`, `A3`, `A4`, `A5`, `A6`, `E5`, `F1`, `H1` | Automatic Tier-1 baseline over every game discovered from `/api/games`: Dedicated Setup Flow wizard forward/back/step-pill round-trip (including crushed / mid-word-broken text `A6` at both `390×844` and `412×915` mobile breakpoints), Skip Setup launch + Room-Wide Teams preservation on team-capable games, live phone + TV layout/form/UI-hygiene sweep in both themes, mid-game `commitScores` save/discard contract, and fail-loud adapter coverage gate. |
| `secrets` | `B1`, `F1`, `H1` | Pure registry-driven per-frame raw-WS + live DOM secret-projection audit across all registered games via `secrets(ctx)` adapter hooks. |
| `shell` | `A6`, `D1`, `D3`, `D4`, `D5`, `H1` | Non-GM WS authority matrix (12 room mutations + in-game + stage read-only + >64KB frame), REST validation & builtin pack immutability, closed-room JoinPage, expired/missing saved seats, sole-GM 30s rescue & grace reset, kick 4003 token revocation, Room-Wide Teams config sync (incl. Co-GM), Skip Setup / Quick Start (Defaults), mid-game Save Scores sheet, legacy `gaggle:v1:*` storage migration, theme persistence, and a11y/reduced-motion basics. |
| `copy` | `E1`, `E2`, `E3`, `E4`, `E5`, `H1` | Pure registry-driven copy, edition scoping, Zero-Alcohol lexicon, UI hygiene (`assertUiHygiene`), vocabulary, and empty-state checks across all registered games via `copy(ctx)` adapter hooks. |
| `guards` | `C1`, `C2`, `C3`, `C4`, `D2`, `H1` | Pure registry-driven rapid double-tap & coordinate-drift guards, raw-WS debounce, socket-blip/reconnect recovery, pause contracts, and turn/swap/recycle/disconnect/scoring invariants via `guards(ctx)` adapter hooks, plus room-shell 2-tap destructive confirmations (`D2`). |
| `regressions` | `P0A`, `P0B`, `P0C`, `P0D`, `H1` | Historical P0-class invariants implemented as generic class auditors: pointer form submit controls (also statically audited on every game screen in `generic`/`layout`), secret reveal gate re-shield on deal/version change, alternate-mode copy lexicon across all surfaces, and min-player victory/rematch gating with role-switch recovery. Registry-driven adapter hooks supply state traversal; assertions are class-generic. |
| `layout` | `A1`, `A2`, `A3`, `A4`, `A5`, `A6`, `E5`, `F1`, `H1` | Worst-case unbroken string stress test (80-char pack titles, 58-char categories, 60-char room names, 28-char team names, 24-char nicknames, 50-char tokens), crushed / mid-word-broken text (`A6`), and UI copy/design-system hygiene across Home, Join, Lobby, Sheets, ALL registered SetupPanels, and live in-game + TV Stage (`1280×800`) views in both themes via `layout(ctx)` adapter hooks. |

## Isolation & Cleanup
- Every suite creates unique `QASCAN*` room codes, closes rooms it creates, and deletes ONLY the fixture packs it creates via `DELETE /api/packs/:id` in `finally` blocks.
- Existing rooms and packs in the target server DB are never modified or relied upon.
