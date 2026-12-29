# Raucous Deterministic QA Scans (`qa-scans/`)

Standalone, LLM-free Playwright + raw-WebSocket QA scan suite targeting the bug classes distilled from QA Passes 1–24 (`docs/qa-findings-passes-1-24.md`).

## Usage

Make sure a Raucous server is running (default `http://127.0.0.1:3001`), then run:

```bash
# Run all suites (writes qa-scans/reports/latest.json & latest.md)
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
- `BASE_URL` — Server base URL (default: `http://127.0.0.1:3001`). Runner validates `GET /api/health` returns `{ ok: true, games: 10 }`.
- `HEADED=1` / `--headed` — Run Chromium headed instead of headless.
- `QA_SUITE_TIMEOUT_MS` / `--timeout-ms <ms>` — Per-suite timeout guard (default: `240000`).
- `--suite <name[,name...]>` — Filter suites to run.
- `--list` — Print available suites and exit `0`.
- `--no-report` — Skip writing `qa-scans/reports/latest.{json,md}`.

### Exit Codes
- `0` — Zero P1 and zero P2 findings (`P3` informational findings are still reported).
- `1` — One or more P1/P2 findings, or an unhandled suite error/timeout.
- `2` — Invalid CLI flags or target server unreachable / unhealthy.

## Suites & Rule IDs

| Suite | Rule IDs | Scope |
|---|---|---|
| `secrets` | `B1`, `F1`, `H1` | Per-frame raw-WS + live DOM secret-projection audit across all 10 games (Playing GM vs Regular Player vs Moderating GM vs Big Screen TV Stage). |
| `shell` | `D1`, `D3`, `D4`, `D5`, `H1` | Non-GM WS authority matrix (12 room mutations + in-game + stage read-only + >64KB frame), REST validation & builtin pack immutability, closed-room JoinPage, expired/missing saved seats, sole-GM 30s rescue & grace reset, kick 4003 token revocation, Room-Wide Teams config sync (incl. Co-GM), legacy `gaggle:v1:*` storage migration, theme persistence, and a11y/reduced-motion basics. |
| `copy` | `E1`, `E2`, `E3`, `E4`, `H1` | Do or Drink Zero-Alcohol copy audit (packs, WS view, timer metadata, DOM), normal mode shot wording, Banter Global edition scoping & finale fallback, Banter setup/rules copy, NPAT Classic header, Debate vocabulary & zero-vote neutral stamp, Trivia pluralization, NPAT paused review hint, Nawho aborted-defend rejoin copy, and Banter all-blank voting capability. |
| `guards` | `C1`, `C2`, `C3`, `C4`, `D2`, `H1` | Rapid double-tap & 8–16px coordinate-drift guards (Taboo, Charades, Imposter, Debate), raw-WS duplicate debounce (`next_speaker`, `gm_skip_round`, `gm_skip_topic`, stale `expectedPhase`), socket-blip/reconnect control recovery (Trivia), pause contracts across games, turn/swap/recycle/disconnect/Clean-Sweep/bet invariants, and 2-tap destructive confirmations. |
| `layout` | `A1`, `A2`, `A3`, `A4`, `A5`, `F1`, `H1` | Worst-case unbroken string stress test (80-char pack titles, 58-char categories, 60-char room names, 28-char team names, 24-char nicknames, 50-char tokens) across Home, Join, Lobby, Sheets, all 10 SetupPanels, and live in-game + TV Stage (`1280×800`) views in both Riso and Clubhouse themes. |

## Isolation & Cleanup
- Every suite creates unique `QASCAN*` room codes, closes rooms it creates, and deletes ONLY the fixture packs it creates via `DELETE /api/packs/:id` in `finally` blocks.
- Existing rooms and packs in the target server DB are never modified or relied upon.
