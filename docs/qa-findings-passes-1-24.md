# Raucous QA Findings — Playwright Passes 1–24

**Scope:** All findings reported by the Playwright/raw-WebSocket QA sub-agent passes 1 through 24 for Raucous (10 games + core app shell), tested at 390×844 phones (Host / guest / Playing GM / Moderating GM) and 1280×800 Big Screen TV Stage, in both **Riso Party Zine** and **Sunlit Clubhouse** themes.

**Source material:** Sub-agent reports and logs under `/tmp/qa-pass1` … `/tmp/qa-pass24`, plus repo git history through `6c3b429`.

**Severity legend (used during QA):**
- **P0** — Complete blocker (no P0 was classified separately after pass 1; P0-class issues were fixed in the pre-pass baseline playtests).
- **P1** — Game-breaking / stuck state / crash / 5xx / any secret leak / authority bypass / data loss.
- **P2** — Broken logic, scoring, turns, timers, GM controls, progression, secret-safe projection, reconnect/rescue/teams bug, wrong copy (e.g. alcohol copy in Zero-Alcohol mode), TV leak/sync/clip, non-GM control exposed, horizontal overflow >1px @390×844, blocked/overlapping CTA, touch target <40px, uncaught console/page error.
- **P3** — Minor polish, subjective lint, intentional single-line secondary-badge ellipsis (outside viewport clipping is P2), copy/vocabulary nits, internal-scroll panel when content is reachable.

> **P0/P1 across passes 1–24:** **0 P0 and 0 P1** in every pass (all 100+ reports). All findings below are P2 or P3. The final three passes (22, 23, 24) each reported **P1=0, P2=0**.

---

## 1. Per-pass summary

| Pass | Areas / agents | P1 | P2 | P3 | Fix commit(s) |
|---|---|---|---|---|---|
| 1 | TC, NP, ID, NT, DW, Shell (6) | 0 | 4 | 11 | `5a7bc6b` |
| 2 | TC, NP, ID, NT, DW, Shell (6) | 0 | 4 | 11 | `6de55c3` |
| 3 | TC, NP, ID, NT, DW, Shell (6) | 0 | 1 | 11 | `e924053` |
| 4 | TC, NP (pass 4e; other 4 agents failed) | 0 | 3 | 1 | `263a63d` |
| 5 | TC, NP, ID (3) | 0 | 7 | 5 | `a0d9999` |
| 6 | TC, NP, ID (3) | 0 | 4 | 2 | `6430bd7` |
| 7 | TC, NP, ID (3) | 0 | 2 | 4 | `71a42a0` |
| 8 | TC, NP, ID (3) | 0 | 2 | 4 | `7eae0a6` |
| 9 | TC, NP, ID (3) | 0 | 3 | 3 | `b0fafe1` |
| 10 | TC, NP, ID (3) | 0 | 4 | 2 | `171e70e` |
| 11 | TC, NP, ID (3) | 0 | 1 | 2 | `a1d7a05` |
| 12 | TC, NP, ID (3) | 0 | 3 | 1 | `c96dd06` |
| 13 | TC, NP, ID (3) | 0 | 8 | 2 | `ecd06a2` |
| 14 | TC, NP, ID (3) | 0 | 7 | 6 | `8d38ca6` |
| 15 | TC, NP, ID (3) | 0 | 2 | 6 | `d42cd9b` |
| 16 | TC, NP, ID (3) | 0 | 1 | 5 | `be85673` |
| 17 | TC, NP, ID (3) | 0 | 1 | 7 | `4f2ce2e` |
| 18 | TC, NP, ID, NT, DW, Shell (6) | 0 | 16 | 11 | `0db59ee`, `6b5d106` |
| 19 | NT, DW, Shell (3, wave 2) | 0 | 3 | 6 | `7361619` |
| 20 | TC, NP, ID (3, wave 1) | 0 | 1* | 5 | `d2e43c1`, `b5617e6` |
| 21 | TC (logs; agent failed), NP, ID (3) | 0 | 1* | 5 | `6c3b429` |
| 22 | TC, NP, ID, NT, DW, Shell (6) | 0 | 0 | 7 | — (clean) |
| 23 | TC, NP, ID, NT, DW, Shell (6) | 0 | 0 | 7 | — (clean) |
| 24 | TC, NP, ID, NT, DW, Shell (6) | 0 | 0 | 7 | — (clean) |

* Pass 20 and 21 each found one additional P2 **within the pass**, which was fixed and re-verified before the pass closed; their final RESULT lines report P2=0. TC=Trivia+Charades; NP=NPAT+Banter; ID=Imposter+Debate; NT=Nawho+Taboo; DW=Doordrink+Wavelength; Shell=app shell/TV/storage.

**Pass-24 per-area RESULT lines:**
- TC: `PASS 24 RESULT: P1=0, P2=0, P3=0`
- NP: `PASS 24 RESULT: P1=0, P2=0, P3=4`
- ID: `PASS 24 RESULT: P1=0, P2=0, P3=1`
- NT: `PASS 24 RESULT: P1=0, P2=0, P3=0`
- DW: `PASS 24 RESULT: P1=0, P2=0, P3=2`
- Shell: `PASS 24 RESULT: P1=0, P2=0, P3=0`

---

## 2. Complete findings by pass

### Pass 1
1. **BANTER-SETUP-HINT-4P-DUELS — P2** — Banter setup hint says 4 competing players in Duels runs one All-In clash; engine starts two 1v1 duels (2 clashes + finale). `SetupPanel.tsx formatHint` threshold wrong (`>=5`).
2. **BANTER-DBLCLICK-TOAST — P3** — Double-click on "Lock in punchline" sends duplicate `submit_caption`; second rejected with error toast ("Caption writing is not open right now") after phase advanced. Needs client in-flight guard/idempotency.
3. **NAWHO-DEFEND-DISCONNECT — P3** — Sole crowned winner disconnects mid-defend: `defend.active` stays true / spotlight continues on offline player until timer or GM ends; should clear/end defend spotlight on disconnect.
4. **TAB-01 — P2** — Taboo rapid double-tap (20–30ms) on clue-giver `Got It +1` or Buzzer Police `TABOO! BUZZ` resolves two consecutive cards in one gesture (score +2 or −2), because no client debounce and server resolves next card immediately.
5. **F-01 — P2** — JoinPage for a room already closed (`preview.status === "closed"`) still shows "Lobby open" and join form; submit then 409 "This room is closed." HomePage correctly shows Closed pill.
6. **F-02 — P3** — RoomPage fixed `ToastStack` (top 76px, pointer-events auto) overlays in-game GM control row (~4s after rescue claim); tapping "Lobby" hits toast instead of control.
7. **QA-DOD-01 — P3** — Do or Drink Zero-Alcohol mode timer metadata still carries label "Do it or take the shot!" (not rendered in DOM, but WS `timers[0].label`).
8. **QA-DOD-02 — P3** — Zero-Alcohol brand chrome still contains the game's own title "DO OR DRINK" / "Do or Drink Standings" (product decision; all instructional/result copy is pass-penalty clean).
9. **QA-WAV-01 — P3** — Wavelength playing-GM `PlayingGmControls` only shows "Skip Psychic" in clue phase; server/ModeratorView allow skip in clue/guess/bet; "Force Reveal" also gated to guess/bet while server capability true in clue.
10. **P2-1 — P2** — Charades GM "Swap Actor" overwrites current `turnQueue` slot instead of exchanging positions → one player acts twice, replaced player never acts (solo + teams).
11. **P3-1 — P3** — Trivia & Charades GM advance/scoring taps within ~350ms of a phase change are silently swallowed with enabled-looking button and no feedback.
12. **P3-2 — P3** — "Tonight's Session" leaderboard gives tied co-winners different ranks (1, 2) while podium/VictoryCeremony calls both co-winners rank 1; session points equal.
13. **F-1 — P3** — Imposter secret role/word card stays fully rendered through clue circle/voting/reveal if player does not tap "Hide Card"; shield only re-arms on entering `roles`, not on leaving. (Own screen only; no cross-player leak.)
14. **F-2 — P3** — Imposter `Skip Round (No Points)` / `Re-deal Word` and Debate `Skip Topic` destructive GM controls fire on single tap without 2-tap confirm or undo.
15. **F-3 — P3** — Debate moderating GM judging tally uses "Cap" while vote button/verdict use "Not Buying It"; host-only copy inconsistency.

### Pass 2
1. **NPAT-CAP-MAJORITY-SHRINKS-ON-DISCONNECT — P2** — NPAT Cap! review with 1 strike + 1 keep; two other competitors disconnect (plain disconnect, no vote) → eligible voter count drops so 1 strike > half of 1 → answer silently flips from 10 pts to 0, overriding earlier Valid vote. Also 2-player lone Challenge immediately strikes target.
2. **NPAT-DBLCLICK-LOCKIN-TOAST — P3** — Same-tick double "Lock In Answers" sends 2 `lock_in` → second rejected with error toast; need ref-based in-flight guard like Banter (real dblclick unaffected).
3. **BANTER-SUMMARY-CLASH-COUNT-5P — P3** — 5 competing players Banter setup summary says "4 clashes"; actual game has 3 (2 duels + finale). `Math.ceil(count/2)` should be `floor`.
4. **P3-1 (shell) — P3** — StagePage error screen for ROOM_NOT_FOUND/INVALID_TOKEN renders legacy "G" glyph instead of Raucous bullhorn mark.
5. **P3-2 (shell) — P3** — GM room rename is not visible to players on phone in-room header (only TV/Join preview/Share); guest snapshot has new name.
6. **P3-3 (shell) — P3** — Room-Wide team names/assignments drift out of `room.selectedGameConfig` after `select_game` / `update_game_config` (only re-injected at `start_game`); latent mismatch, live teams still correct at start.
7. **TAB-1 — P2** — Taboo Moderating GM `ModeratorView` has no double-tap guard on `Got It (+1)` / `TABOO!` / `Pass`; two rapid frames resolve two cards / double penalty / burn two passes.
8. **NAW-1 — P3** — Nawho defend spotlight aborted by sole winner disconnect shows collapsed copy "Time's up! … survived the defence." / TV "survived the roast" even though spotlight was aborted.
9. **TC-01 — P2** — Trivia/Charades GM or actor control can be permanently dead if tap lands while socket is not open: optimistic dedupe/lock key armed though `send()` dropped frame; after reconnect, control stays enabled but sends nothing until page reload (phase stuck).
10. **TC-02 — P3** — GM advance / actor scoring taps within 350ms of phase change silently swallowed (same class as Pass-1 P3-1).
11. **TC-03 — P3** — Trivia Teams: squad whose last competing member switches to Moderating remains rendered but drops out of lock-in denominator; guest sees "0 / 1 squads locked in" while 2 team cards visible.
12. **P2-1 DD-DROP-SPOTLIGHT — P2** — Do or Drink solo Hot-Seat spotlight does not rotate when spotlight player disconnects (unlike `left` / `gm_changed`); untimed game waits indefinitely for offline player (non-GM no controls; only GM override).
13. **P3-1 DD-PENALTY-COPY — P3** — Normal-mode (Zero-Alcohol off) waiting copy says "take the penalty" instead of "take the shot"; Zero-Alcohol copy correct.
14. **P3-2 DD-TOUCH-ROUNDS — P3** — Do or Drink round-count chips "6"/"8" measure 37×45 / 36×45 px (<40 wide) at 390×844.
15. **DEBATE-COPY-01 — P3** — Debate judging panel header chip still reads "VALID OR CAP? — LIVE TALLY" after vocabulary standardized on Valid / Not Buying It.

### Pass 3
1. **QA3-CS-01 — P3** — Stale saved seat for a deleted/missing room shows "Your saved seat expired" instead of "This room has closed" (ROOM_NOT_FOUND); missing room closes participant socket with 4001 instead of 4004.
2. **QA3-CS-02 — P3** — Non-GM authority rejections use inconsistent codes: 11 room mutations return `NOT_GM`, `room:spin_wheel` returns `FORBIDDEN`; all correctly reject with untouched state.
3. **F1 — P3** — Banter SetupPanel "All" edition pill is 39×40 px (<40px) at 390×844.
4. **F2 — P3** — NPAT `GmControls` "Resume clock" button is dead code: `hideTimerControls={view.paused}` prevents showing Resume while paused; PausedBanner Resume chip still works.
5. **F3 — P3** — Banter "+250 clean sweep knockout" is unreachable in All-In rounds (including every Grand Finale) because sweep requires `voteCount === totalVotes` while an author cannot vote for own caption; only duels/early-close trigger it.
6. **P3-NAWHO-01 — P3** — Nawho defend banner copy flips after winner rejoins: "Spotlight ended — left table" changes to "Time's up! survived defence" on reconnect while `defend.active` false.
7. **F1 — P2** — Charades PlayerView lacks rapid double-tap guard on `gm_next`: double-tap "End Turn" hits freshly rendered "Next Turn" → `acting → ready` skipping Dispute Desk; double-tap "Next Turn" hits "I'm Ready" → skips ready and starts turn. ModeratorView also lacks guard.
8. **F2 — P3** — Trivia/Charades optimistic lock releases on fixed 1200ms timer; first tap after fast (~400–600ms) auto-reconnect snapshot is swallowed.
9. **IMPD-01 — P3** — Imposter late joiner during live `clue_circle` lands in full speaking-order screen with no "joined mid-round, spectating" notice (roles/voting show it).
10. **DEB-01 — P3** — Debate zero-vote verdict stamp reads "PARTIAL VOTE · NOT BUYING IT" with 0/3 voted; should be neutral "NO VOTES CAST".
11. **F1 (DW) — P3** — Wavelength playing-GM `PlayingGmControls` in clue phase only shows "Skip Psychic"; "Force Reveal" gated to guess/bet while server capability says canForceReveal true in clue and ModeratorView renders it.
12. **F2 (DW) — P3** — `StagePage` in-game container switches to `min-h-dvh`: TV document scrollHeight 853px at 1280×800 for Do or Drink/Wavelength every phase (no content below fold; extra empty padding).

### Pass 4 (pass 4e; four other area agents failed before report)
1. **P2 (TC) — P2** — Charades legitimate "Start Turn" / "I'm Ready — Show Prompt" tap within 400ms of "Next Turn" is silently dropped; side effect of e924053 `lastGmNextAtRef < 400` guard applied to `actor_ready` (also set by gm_show_leaderboard); button looks enabled.
2. **P2-1 (NP) — P2** — "All" edition filter pill is 39×40 px in both NPAT and Banter setup panels at 390×844.
3. **P2-2 (NP) — P2** — NPAT host Pause is not honoured: lock-ins while paused auto-advance phase and cancel pause (`handleLockIn` / auto-advance ignores `state.paused`).
4. **P3-1 (NP) — P3** — Banter moderating-GM intro shows wrong clash count for odd-player duels (e.g. 5p says 4 clashes vs actual 3).

### Pass 5
1. **Banter Global edition shows Naija copy — P2** — With only Global packs selected, lobby estimate says "minutes of Naija banter" and player/TV copy references "Naija punchline" (hardcoded copy outside edition filter).
2. **NPAT draft revert race — P3** — Same seat edited from two tabs/connections: a second-socket `update_answers` + two rapid UI fills can drop last typed answer from server `myAnswers` and DOM (scored 0 at review); single-connection typing clean.
3. **Imposter Playing-GM-imposter switches to Moderating mid-round — P2** — Round becomes void: no imposter among remaining competing players / no one can score; must reconcile/redeal.
4. **Imposter is kicked/leaves mid-round — P2** — Nobody can score round / tie handling awards imposter-wins; need reconciliation/redeal or clean round resolution.
5. **Debate verdict stamp pop animation transient horizontal overflow — P2** — Verdict stamp pop animation momentarily causes horizontal overflow at 390×844 (later verified fixed via rAF; historically reported P2).
6. **Debate stance lock-in counter includes disconnected debaters — P3** — `totalEntities` counts disconnected participant (e.g. 4 total with one disconnected).
7. **Imposter ModeratorView reveal omits per-voter breakdown — P3** — Players get per-voter breakdown at reveal; moderating GM view omits it.
8. **Charades End Turn double-tap flips Dispute Desk word — P2** — Double-tap "End Turn" (70ms) lands 2nd tap on freshly rendered `TAP TO FLIP` row; flips guessed↔skipped and awards +1; no guard on `gm_toggle_word_result`.
9. **Trivia Room-Wide Teams smart-default fails with promoted Co-GM — P2** — Promote guest to Co-GM, enable Room-Wide Teams → Trivia stays Individuals (`selectedGameConfig.mode="solo"`), started game runs solo while Room-Wide Teams ON.
10. **Trivia teams reveal overflows @390 phone — P2** — Moderating GM and Playing-GM PlayerView teams reveal grid blows out (393–521px) with long answers/nowrap team rows/"Mark wrong" button fixed; content-dependent.
11. **Trivia GM "Next Question" within 350ms of timeout-reveal dropped — P3** — Same 350ms freshness guard; tap right as button enables does nothing, next after 450ms works.
12. **Charades Room-Wide Teams rapid back-to-back team renames drop first — P3** — `RoomTeamsCard` commit builds from stale prop; fast rename of team2 overwrites team1's new name; 500ms gap works.

### Pass 6
1. **Trivia TV Stage teams reveal long-text overflow — P2** — At 1280×800, long option/answer text pushes "Team results" card to x=1500, clipping scores/streak pills; root StageView reveal grid lacks minmax(0,1fr)/minWidth:0/wrap.
2. **Charades turn-summary heading copy mismatch — P3** — PlayerView titles "Actor's Turn / Turn recap", ModeratorView "Turn Recap — Dispute Desk"; both have functioning dispute rows.
3. **Imposter GM double-tap "Next Speaker" skips speaker — P2** — GM double-click Next Speaker advances speakerIndex by 2, skipping a clue turn; server has no expected-index/debounce for GM (guest self-tap safe).
4. **Banter GM pause violated on participant disconnect — P2** — `maybeAutoAdvanceForPhase` ignores `state.paused`; disconnect while paused can advance phase/close writing.
5. **Banter clean-sweep +250 unreachable All-In — P2** — Engine sweep rule `voteCount === totalVotes` impossible in All-In since author cannot vote own caption (pass 3 F3 reclassified P2 once confirmed with full participation evidence).
6. **NPAT setup header hardcodes "Naija notebook race" — P3** — Header says Naija notebook race for Classic/custom editions.

### Pass 7
1. **Imposter GM double-click "Open Voting" skips voting — P2** — PlayerView clue-circle "Open Voting" and voting-phase "Reveal Votes" render at same coordinates; dblclick sends `gm_next clue_circle` + `gm_next voting` → reveal with 0 votes, imposter wins +4 (4p). Not reproduced 3p/5p or ModeratorView.
2. **Debate GM phase-advance double-tap skips phase — P2** — "Start Speeches" and "Done — Open Validity Vote" swap to next CTA at same coordinates; double-tap sends `gm_next stance` + `finish_speaking` or `gm_next judging` → skips speaking/judging (solo Playing GM and ModeratorView teams).
3. **Imposter ModeratorView double-click "Next Round" hits "Re-deal Word" — P3** — Over-tap sends `gm_next reveal` + `gm_skip_round`, silent re-deal of round 2 (dealVersion bumped, no scoring impact).
4. **Banter Finale intro rules copy unreachable — P3** — `isFinal` intro boxes in PlayerView/StageView/ModeratorView only render in `intro` phase, but round 1 is never finale and round 2+ skips intro; other finale surfaces carry correct copy.
5. **Trivia Moderating GM reveal rows hide `+pts`/`(streakBonus)` — P3** — Points/streak chips nested inside single-line nowrap ellipsis answer line; ~95px Mark wrong button leaves ~132px; "`+1200 pts (200)`" clipped behind ellipsis on phone.
6. **Trivia TV reveal clips unbroken long answer token — P3** — 89-char no-space option answer div scrollWidth 1460 vs clientWidth 1189, clipped by overflow hidden card; docs width stays 1280; needs overflowWrap:anywhere.

### Pass 8
1. **Trivia moderating GM phone reveal clips Team `+pts` badge — P2** — Team result detail line `nowrap/ellipsis` clientWidth 132 / scrollWidth 1011; `+1000 pts` range x=1041–1100 fully clipped past right edge; player phone/TV clean.
2. **Trivia moderating GM phone leaderboard overflows 44px — P2** — 28-char unbroken Room-Wide team name expands row/card to 398px wide (left 36 → right 434) at 390 viewport; row label lacks minWidth:0/grid minmax.
3. **Trivia moderating GM leaderboard "1 players" — P3** — One-member squad hardcodes plural "players" instead of "1 player".
4. **Debate raw-WS gm_next duplicate advance without expectedPhase — P3** — Raw WS two `gm_next` frames without expectedPhase advance two phases; shipped UI always sends expectedPhase + 350ms guard; server-side duplicate guard only enforces expectedPhase.
5. **Banter Grand Finale intro copy unreachable — P3** — Same dead `isFinal` intro branches (also reported Pass 7); finale entry goes directly to writing.
6. **Banter Duel writing has no clash indicator — P3** — Guest phone writing screen gives no clash number/rival hint; clash chip only on moderator live board and later voting header.

### Pass 9
1. **Trivia moderating-GM question view overflows 390 — P2** — Solo "Live submissions"/Teams "Teams locked in" card lacks minmax/min-width/overflow hidden; long locked answer (43–91 chars) expands page to 430–819px; open question without answer stays 390.
2. **Trivia moderating-GM podium highlight tiles overflow/clip — P2** — 28-char unbroken team name in highlight value doesn't wrap; ink spills/overlaps neighbor tile/clipped inside overflow hidden SectionCard; page scrollWidth stays 390.
3. **Charades Next Turn double-tap swaps scheduled actor (3-row recap) — P2** — Fresh ready screen renders Swap Actor chip under Next Turn coordinates; `gm_swap_actor` chips call raw `dispatch` (not guarded); double-tap 100ms swaps actor; phase stays ready.
4. **Trivia VictoryCeremony pedestal truncates 28-char team — P3** — PodiumPedestal `truncate` shows "Thunderst…" at phone 103px / TV 245px; full name in breakdown/leaderboard.
5. Note: raw-WS Imposter/Debate guards verified clean; no P1/P2/P3 on ID in pass 9 (P1=0 P2=0 P3=0).

### Pass 10
1. **Charades swap-actor guard dead code — P2** — Pass-9 guard added in `guardedDispatch` but Swap Actor chips still call raw `dispatch` in ModeratorView/PlayerView; double-tap Next Turn still swaps actor at 60ms.
2. **Trivia moderating GM "Live answer key" overflows 390 — P2** — Inner grid lacks minmax(0,1fr)/overflowWrap:anywhere; 90-char unbroken answer extends past card/viewport (right 396/400 vs 390; card clips glyphs).
3. **Trivia moderating GM reveal card clips "Correct: <answer>" — P2** — Reveal SectionCard lacks `gridTemplateColumns: minmax(0,1fr)`; card scrollWidth 400 vs clientWidth 354; 10px past viewport, 11px clipped at card border.
4. **NPAT pause does not hold review inputs — P2** — `handleFlagAnswer`/`handleVoteVeto` accept Challenge/vote while `paused=true`; canFlag/canVoteVeto computed without paused; UI Challenge button enabled while paused banner shown.
5. **Banter setup copy doesn't name "Clean Sweep" — P3** — Setup says "+250 when all votes cast land on one punchline" while finale/reveal/mod/TV call it Clean Sweep / Banter Knockout; minor vocabulary.
6. **Imposter raw-WS duplicate gm_skip_round — P3** — Two back-to-back raw `gm_skip_round` frames bump dealVersion twice (1→3); UI guard prevents.

### Pass 11
1. **Imposter raw-WS gm_skip_round no dedupe — P3** — Repeated (also 3 rapid frames dv 1→4; from clue_circle dv 4→7 abandons round to roles); no expectedDealVersion/cooldown.
2. **Charades swap-actor guard tolerance too narrow — P2** — Guard `hypot <= 1.5px && t < 400ms`; 2–8px thumb drift double-tap on Next Turn still hits Swap Actor chip and swaps scheduled actor (Q14TC80 dx2 / Q14TC79 dx8 / dx3). Widen ~12–16px or make swap inert.
3. **NPAT paused review static hint mismatch — P3** — Paused review hides controls correctly but static instruction still says "Spot a bogus answer? Challenge it, then vote Cap! or Valid." next to Timer paused.

### Pass 12
1. **Imposter raw-WS gm_skip_round no server double-tap guard — P2** — Back-to-back raw frames re-deal round twice (dv 1→3; 60ms dv 3→5; in clue_circle dv 7→9 and abandons to roles); deliberate 450ms works. Related note: Debate `gm_skip_topic` also lacks debounce (re-rolls topic twice, stays stance, cosmetic).
2. **Banter Global edition injects Naija packs/prompts — P2** — `loadDecks()` auto-completes missing standard/final round type from first built-in pack in array order, ignoring selected edition; Global Party Captions alone injects Naija Grand Finale; reverse injects Naija standard; `fallbackPrompt()` hardcodes Naija sentence.
3. **Banter TV 5-player All-In voting clips caption E — P2** — 1280×800 grid wraps 5th caption to row 2 bottom 889/1089 (below fold; scroller bottom 832); finale all 5 valid captions A–D bottom 805 (5px cut), E entirely offscreen. Stage grid minmax(250px) + StageShell `maxHeight calc(100dvh - 68px)` vs top offset.
4. **Banter TV round scores cards 12px below fold with 5 standings — P3** — Cards bottom 812 vs 800; last points row bottom 772; only padding/border clipped.
5. TC: 0 findings.

### Pass 13
1. **Debate Skip Topic no double-tap guard — P3** — UI dblclick dispatches 2 `gm_skip_topic` frames; skips 2 topics; raw-WS double skip same; stays stance.
2. **Imposter lastSkipRoundAt timestamp-only debounce — P3** — Legitimate skip in newly entered phase within 300ms of previous skip silently swallowed (raw-WS roles skip → next roles → clue_circle skip 50ms later no-op); UI shielded by 350ms phase lock.
3. **Banter TV cards below 1280×800 fold (Clubhouse/Riso residual) — P2** — 5p All-In finale voting cards A–E all bottom 810, scrollHeight 859 (text inside viewport; 10px card border/padding clipped); Round Scores cards bottom 803 (3px). Root `maxHeight calc(100dvh - 68px)` vs container top ~78px; StagePage in-game root min-h-dvh.
4. **NPAT TV review board 2nd row below fold scrollable — P3** — 3p×5-col cards bottoms 872 Riso / 843 Clubhouse inside scrollable `.npat-scroll` (overflowY auto), no page scroll/horizontal overflow.
5. **Trivia player question screen overflows with long unbroken prompt/option — P2** — 45-char word in prompt/option → scrollWidth 600 (210px over), 8 offenders at 390×844.
6. **Trivia Host Dashboard question view clips long prompt/options — P2** — long unbroken prompt/options clipped; correct-option check mark goes off-screen.
7. **Charades Referee Dashboard acting prompt overflows — P2** — 60-char unbroken prompt scrollWidth 1111 Riso / 1077 Clubhouse (prompt sw 1060 / cw 288).
8. **Charades actor phone acting prompt expands to 1008px — P2** — prompt div left −309 right 699, doc scrollWidth 699/682; guesser & TV clean.
9. **Charades Turn Recap header overflows 28-char team name — P2** — header middle flex:1 lacks minWidth:0; team name unwrapped; scrollWidth >390 on actor & guesser phones.
10. **Charades recap word rows overflow long unbroken prompt word — P2** — host recap 588/591, actor & guesser 587/591; word rows lack wrap.
11. **Playing-GM "Next Turn" double-tap at 2–16px starts turn and exposes secret prompt — P2** — playing GM next actor: 2nd tap lands on freshly rendered actor-ready/prompt interaction; guard based on 0 drift fails with normal 2–16px drift.
12. **Banter TV Round Scores still extends (from pass 13 report) — P2/P3?** — see items 3 above; final pass 13 result P2=1 P3=0 per NP report (actually NP P2=1 P3=0; TC P2=7 P3=0; ID P3=2; totals P2=8 P3=2).
   - (The NP P2 is TV-CLIP; ID P3 two items; TC P2-1..P2-7 = 7; total P2=8, P3=2.)

### Pass 14
1. **Banter TV Riso 5p All-In voting clips captions below 800 — P2** — Riso fonts make header 334px/cards ~409px; cards top 472 → bottom 882 (136-char caption bottom 934), text bottom 862; Clubhouse passes.
2. **Banter TV Riso Round Scores overflow 3–7px — P2** — Standard panels bottom 803, finale 807; shell overflow hidden cuts at 800; Clubhouse passes.
3. **NPAT TV review board second row below fold — P3** — 3p×5-col card bottoms 872 Riso / 843 Clubhouse inside scrollable .npat-scroll.
4. **Trivia player REVEAL overflows with 45-char unbroken word — P2** — both themes, solo & teams; overflow ~? on reveal.
5. **Trivia player LOCKED-IN state overflows 30px with 45-char unbroken word — P2**.
6. **Trivia team Leaderboard and Podium breakdown overflow 28-char team name — P2** — @390×844.
7. **Charades 1-prompt custom pack falls back to built-in "Naija Party" prompts after first word — P2** — should recycle custom prompt.
8. **Trivia reveal "How the table/squads answered" rows ellipsize long answer labels — P3** — intentional truncation, full answer in answer key above.
9. **Charades room header team pill ellipsizes 28-char team name — P3** — truncation; other surfaces wrap.
10. **Charades PlayerView ModeratorActingCard lacks prompt wrap styles — P3** — dead/fallback path (RoomPage routes mod GM to ModeratorView) still unfixed.
11. **Debate paused judging timer does not pause voting — P2** — `handleSubmitVerdict` never checks `state.paused`; `closeJudging` resets paused=false; round can resolve while paused.
12. **Imposter moderating GM still receives moderatorSecret at podium — P3** — GM-only, no leak to players/TV; full reveal already happened; other secret fields gated.
13. **Session leaderboard lists non-competing moderating GM with 0 pts/0 games — P3** — generic `buildSessionLeaderboard` behavior; no points/wins credited.

### Pass 15
1. **Imposter moderating GM gets moderatorSecret at podium — P3** — carried from pass 14.
2. **Non-competing moderating GM listed in session leaderboard — P3** — carried from pass 14.
3. **Trivia phone VictoryCeremony podium cards trim 28-char team label — P3** — `truncate` shows ~103px phone/245px TV; full name in Detailed Breakdown/leaderboard.
4. **Trivia secondary single-line labels ellipsize 45-char option/28-char squad — P3** — reveal per-player answer summary and "Your Squad" strip header; primary text wraps fully.
5. **Banter TV Round Scores bottom hint clipped — P2** — 5-player tables, both themes: bottom hint clipped.
6. **Banter TV 5-player All-In Reveal with 140-char captions — 5th caption card cut off — P2** — both themes.
7. **NPAT TV Cap! Review 5-col Naija 3p needs internal scroll — P3** — .npat-scroll 456px visible / 543px content; 5th card top 609/bottom 865; styled scrollbar visible, no hidden clip.
8. **Banter resume after paused writer/voter disconnect does not auto-advance — P3** — after disconnect/unpause stays writing/voting until timer/GM advances; hold itself works; not stuck.

### Pass 16
1. **Trivia VictoryCeremony podium truncates 28-char team — P3** — carried.
2. **Trivia secondary single-line ellipsis — P3** — carried.
3. **NPAT TV Cap!/Review internal scroll — P3** — carried.
4. **Banter resume after paused writer/voter disconnect — P3** — carried.
5. **Debate projected speaker queue label/highlight desync after speaker removed — P2** — phone UI, ModeratorView, TV stage.
6. **Imposter late joiner during clue circle gets no mid-round notice — P3** — carried/continues through pass 24.

### Pass 17
1. **Trivia VictoryCeremony podium truncates 28-char team — P3** — carried.
2. **Trivia secondary label ellipsis — P3** — carried.
3. **NPAT TV Cap!/Review internal scroll — P3** — carried.
4. **Resume after paused disconnect no auto-advance (NPAT too) — P3** — carried/new; NPAT stays writing paused=false allLockedIn=true; Banter stays writing/voting; GM advance/timers work.
5. **Banter rules bullet "Grand Finale doubles everything" conflicts with Clean Sweep +250 not doubled — P3** — 2×200 + 250 = 650 vs "doubles everything".
6. **Imposter clue-circle spotlight/turn desync when earlier speaker removed/kicked or last current speaker kicked — P2** — phone UI, ModeratorView, TV.
7. **Imposter late joiner clue_circle observer notice — P3** — carried.
8. **Debate projected currentSpeakerIndex points at pending entry when just-judged speaker kicked during verdict — P3** — raw/projected edge.

### Pass 18
1. **Imposter lobby utility buttons 0.4px under 40px floor — P3** — Share QR / Copy Link / Playing / Moderating h=39.6 at 390×844 (also seen passes 16/17 39.2–39.6); in-game controls ≥40.
2. **Imposter late joiner clue_circle no mid-round notice — P3** — carried.
3. **Shell P2-1: 60-char custom pack title/category breaks every SetupPanel — P2** — REST accepts unbounded title/category; all 10 SetupPanels overflow horizontally (trivia 304px, others 57–200px), edition pills 506–512px wide, Trivia fine-tune row 520px; doc overflow behind sheets.
4. **Shell P2-2: 28-char room-team name breaks lobby — P2** — Guest RoomTeamsCard .truncate span lacks min-w-0 → overflow 207px; host Trivia RoomTeamsPreview grid overflow 73px (within UI maxLength 28 / server max).
5. **Shell P2-3: long single-word room name breaks Join onboarding — P2** — 60-char room name renders h1 unbroken → scrollWidth 1994 overflow 1604px; 28-char Q×28 overflows 743px; Home/lobby/stage fit.
6. **Shell P2-4: Nawho SetupPanel sub-40px targets — P2** — count buttons 5/6/8 measure 36×45/37×45/36×45.
7. **Shell P2-5: Do or Drink "Deck summary" input 38px tall — P2** — 254×38.
8. **Shell P3-1: room:claim_gm does not demote offline GM — P3** — after rescue both are GMs; returning GM gets controls until manually removed.
9. **Shell P3-2: no room capacity / full-room state — P3** — 32 extra joins accepted; no ROOM_FULL path.
10. **Shell P3-3: NPAT end_game with zero answers awards wins to everyone — P3** — all-tied rank 1 gives all +1 win/+10 session points/streak.
11. **Nawho/Taboo Finding 1: Taboo sheet/card words do not wrap — P2** — long word on SecretCard / recap / TV recap overflows phone (+438px) and TV card; forbidden chips/SummaryRow/Referee/Recap/Stage recap lack overflowWrap.
12. **Nawho/Taboo Finding 2: Nawho 60-char prompt with 35-char unbroken token overflows — P2** — phone +456px/+267px, TV intro/voting prompt spills 894/426px.
13. **Nawho/Taboo Finding 3: Nawho podium breakdown overflows with 24-char nicknames — P2** — expanded breakdown doc scrollWidth 655 vs 390 (+265px), name span 591px; collapsed podium clean.
14. **Nawho/Taboo Finding 4: Taboo card-action guard 300ms allows 2 cards at 350/400ms — P2** — PlayerView & ModeratorView synthetic 250ms blocked, 350/400ms resolves 2 cards; real 20ms blocked, ~500ms intentional works; guard must be 450ms.
15. **Nawho/Taboo Finding 5: Nawho defend spotlight copy flips after disconnected winner reconnects — P3** — carried.
16. **DW P2 DD-1: Riso 390×844 solo spotlight hot-seat CTAs below fold — P2** — bottom 815–876 vs 844 (Clubhouse max 809).
17. **DW P2 DD-2: Doordrink SetupPanel "At The Table" chip overflows 24-char unbroken nickname — P2** — 12px Riso / 34px Clubhouse doc overflow.
18. **DW P2 DD-3: Doordrink solo result header nickname spills panel — P2** — cw 145 / sw 296, right 403 → 13px doc overflow Clubhouse.
19. **DW P2 WL-1: Wavelength Teams bet lists own team as rival chip — P2** — `opposingBetStatus` returns all non-active teams; BetPanel renders own team "thinking…".
20. **DW P2 WL-2: 58-char category breaks dial label row — P2** — 92–96px horizontal overflow on every phone clue/guess/bet/reveal/podium; right label squeezed to 25px.
21. **DW P2 WL-3: Wavelength TV Clubhouse clips bottom team scoreboard row — P2** — bottom 815 cut by overflow hidden shell with long spectrum labels; Riso fits.
22. **DW P2 WL-4: Wavelength Teams @390 CTAs on/below fold — P2** — Riso Broadcast Clue 858 (14px cut), Lock In 891 (47 cut), LEFT/RIGHT bet 875–979 entirely off-screen with 20s timer; Clubhouse long category bet 953–1057.
23. **DW P3 WL-P3-1: Wavelength Riso solo reveal "Next Round" CTA 199px below fold — P3** — host phone, scroll needed.
24. **NPAT/Banter: 0 P2 on final build; P3-1..4 listed below** (see pass 18 result: P1=0 P2=0 P3=4) — TV Cap!/Review scroll, resume after paused disconnect, Banter rules doubles everything, all-blank voting canVote.
25. **Trivia/Charades: P1=0 P2=0 P3=0** (single-line secondary badge ellipsis explicitly out of scope).

### Pass 19
1. **DW DD-R1 — P2** — Doordrink solo active non-spotlight phone "Waiting on <24-char>" spills page 59px Clubhouse / 12px Riso.
2. **DW DD-R2 — P2** — Doordrink TV 1280×800 solo active spotlight nickname block 2294px wide Riso / 1358px Clubhouse, clipped by doordrink-felt.
3. **DW DD-R3 — P2** — Doordrink Moderating GM phone solo active "Hot Seat: <24-char>" + moderator spotlight name overflow 43px Clubhouse / 20px Riso.
4. **DW WL-P3-1 — P3** — Wavelength solo Riso Next Round CTA 47px below fold (improved from 199px).
5. **DW WL-P3-2 — P3** — Wavelength dial nudge row 286px in 250px column.
6. **DW WL-P3-3 — P3** — Wavelength Riso teams opponent bet CTA bottom 837/844 with max-length content (859 once during pop animation).
7. **DW DD-P3-4 — P3** — Shared VictoryCeremony "CLUTCH CLIMBER" row clips a 24-char nickname.
8. **Nawho P3 — P3** — Nawho podium "Main Character of the Night" highlight clips 24-char nickname in expanded breakdown (value box w135, scrollWidth 218; mod w121/sw180; neighbor card overlap; doc overflow 0).
9. **Nawho TV P3 — P3** — TV VictoryCeremony award callout "ChukwuemekaObiNwankwoIII +6 pts this game" bleeds outside card (24px overflow; text reaches x518 vs card edge 506).
10. **Shell — P1=0 P2=0 P3=0** — all 8 pass-18 regressions verified fixed (733 checks).

### Pass 20
1. **Imposter SetupPanel option pills 39.5px tall in Clubhouse — P2** — 17 round/timer/difficulty controls h=39.5; Riso 2px border masks at 41.5; Debate SetupPanel Clubhouse passes 41.5.
2. **Imposter late joiner clue_circle in-play copy — P3** — Roles/Voting show mid-round notice; ClueCircle shows "Listen for <name>'s clue, then pass the spotlight" to non-speaker.
3. **NPAT/Banter in-pass P2s (all fixed & re-verified before close)** — NPAT Moderating GM Host Desk header overflow with 80-char unbroken pack title (textW 560 in 245px box → htmlScrollW 657); earlier interim: NPAT intro packTitle overflow (16-char unbroken), Banter "Packs in play"/ModeratorView packTitles/player top-bar overflow (59/80-char), Banter SetupPanel edition status line overflow (60-char/40-char).
4. **NPAT/Banter P3-1..4** — carried: TV Cap!/Review scroll, resume after paused disconnect, Banter rules "doubles everything" vs non-doubled +250, all-blank voting canVote:true.
5. **Trivia/Charades — P1=0 P2=0 P3=0**

### Pass 21
1. **NPAT/Banter in-pass P2-1** — NPAT round_scores StandingsBoard subtitle lacked wrap constraints with 80-char unbroken title: phone overflow 218px (59-char 51–56px), TV subtitle right edge 1354 clipped; fixed & verified 24/24 + 140/140 (final P2=0).
2. **P3 carried (4):** NPAT TV review scroll; resume after paused disconnect; Banter rules "doubles everything" vs +250; all-blank voting canVote:true.
3. **Imposter P3-1:** late joiner clue_circle in-play copy.
4. **Trivia/Charades:** agent failed before final report; logs under /tmp/qa-pass21/trivia-charades show 30 logs with `TOTAL: 0 P1: 0 P2: 0 P3: 0` (clean).

### Pass 22 (clean — P1=0 P2=0)
Carried P3s only (7 total): NPAT TV review internal scroll; resume after paused disconnect; Banter rules "doubles everything" vs +250; all-blank voting canVote:true; Imposter late joiner clue_circle copy; WL-P3-1 Next Round CTA 80px below fold Riso solo (bottom 924/844, reachable); WL-P3-3 teams Riso bet CTA 7px margin under max-length synthetic worst case. TC/NT/Shell P1=0 P2=0 P3=0.

### Pass 23 (clean — P1=0 P2=0)
Same 7 carried P3s re-confirmed; no new findings. TC 0/0/0; NP 0/0/4; ID 0/0/1; NT 0/0/0; DW 0/0/2; Shell 0/0/0.

### Pass 24 (clean — P1=0 P2=0)
Same 7 carried P3s re-confirmed; no new findings. TC 0/0/0; NP 0/0/4; ID 0/0/1; NT 0/0/0; DW 0/0/2; Shell 0/0/0.

---

## 3. Finding classes (for deterministic scanners)

These are the general bug classes distilled from all 24 passes. Deterministic scanners should detect the **class**, not replay exact fixtures.

### A. Layout & long-string containment
- **A1. Unbroken/long string page overflow @390×844 (P2):** pack titles/categories (up to 80/58–60 chars), room names (60), team names (28), nicknames (24), prompt/option/card words (35–90+ chars), category labels, chips, badges. Applies to SetupPanels (all 10), lobby/Join/Home, in-game phones, ModeratorView, TV Stage, leaderboard/podium/VictoryCeremony/LeaderboardSheet/StandingsBoard.
  - Detection: seed long-string fixtures; on every route/phase/theme measure `document.documentElement.scrollWidth - clientWidth <= 1`; find elements whose text ink or rect extends past viewport/card/overflow-hidden ancestor (`scrollWidth > clientWidth + 1` where clipped); assert no clipped text of primary content; allow intentional single-line secondary ellipsis only when box is in viewport.
- **A2. CTA below fold / blocked / overlapping (P2):** primary CTAs must be fully within viewport (bottom ≤ vh, not covered by toast/sheet/fixed bar), especially Riso solo/teams and long-content worst cases; modal sticky footer CTA visible.
  - Detection: for each interactive primary CTA compute bounding box and `elementFromPoint`, verify inside viewport and clickable; include fold margin metrics.
- **A3. Touch target <40px (P2/P3 depending):** all interactive controls ≥40×40 after animations settle, both themes (Clubhouse border differences can expose 39.5px; lobby utility controls; setup pills/chips/inputs; Nawho count buttons; Doordrink Deck summary).
  - Detection: sweep visible enabled buttons/links/inputs/selects on each screen after waiting for animations (>300ms), measure rect ≥40 both dims (icon-only/aria controls too).
- **A4. TV Stage 1280×800 fit (P2):** document scrollHeight ≤ ~805 unless intentionally inner-scroll container with clear affordance; no leaf text clipped; cards/headers/scoreboards/footer within board; StagePage root h-dvh; games must not use min-h-dvh overflow.
  - Detection: for every phase/theme, check scrollHeight, bounding boxes, leaf text rectangles vs 800px, overflow-hidden ancestors, horizontal doc overflow.
- **A5. Table/grid blowout:** CSS grid/flex children missing `min-width:0`/`minmax(0,1fr)`/`overflow-wrap:anywhere` cause card/grid columns to expand beyond viewport/page even when doc scrollWidth stays 1280 due to overflow hidden. Detection should inspect per-element overflow and clipped content, not just doc scrollWidth.

### B. Secrets & projection safety (P1 class, all passes clean after fixes)
- **B1. Secret leak to Playing GM, regular players, or TV Stage:** per-frame raw WS and DOM scan for game secrets: Trivia correct answer/answer key; Imposter word/imposter identity/reveal; Charades prompt; Taboo card/forbidden words; Nawho tally/target/votes; Debate unrevealed votes; Doordrink unrevealed table choices/spotlight outcomes; Wavelength targetPos/opponent needle/bets. Playing GM must receive same secret-stripped view as regular players; TV must never see private player cards/votes.
  - Detection: bot-run each game via raw WS, inspect every server→client frame and DOM text for forbidden secret keys/values for non-moderating viewers; verify moderating GM can see intended secrets; compare playing-GM projection to player projection.

### C. Action guards, timers, double-taps & reconnect (P2 class)
- **C1. Rapid double-tap / coordinate collision skips phases or resolves two cards:** GM advance/scoring controls swap under same coordinates; 2nd tap hits newly mounted CTA (Open Voting→Reveal Votes, Next Turn→Swap Actor, End Turn→Dispute row, Start Speeches→Open Vote, Next Round→Re-deal, Got It/TABOO/Pass). Guard should block same-gesture/drift (≥16px tolerance, ~400–450ms) without blocking deliberate taps; one gesture must produce one transition.
  - Detection: at each phase transition locate the primary/enabled GM CTA/relevant action row; simulate rapid second tap at same coords and with ±8–16px drift (and deliberate >450ms control); assert exactly one action/phase change and no state corruption. Also raw-WS duplicate action frames (next_speaker, gm_skip_round, gm_skip_topic) must be idempotent/debounced.
- **C2. Silent input swallow / dead control:** optimistic lock/dedupe key not released when send fails while socket not OPEN; first tap after reconnect or within phase-entry guard swallowed while button looks enabled. Detection: close WS, click CTA, wait auto-reconnect, click again; assert action reaches server/phase progresses, or button visibly disabled; no permanent dead state.
- **C3. Pause contract:** every server action handler and capability flag must reject/hide inputs while paused (player inputs and review inputs; timers frozen); disconnect during pause must not auto-advance; GM adjudication vs player contracts accounted. Detection: raw-WS send every relevant action while paused, assert rejection/no state change and capability false; UI controls hidden/disabled; resume works.
- **C4. Timer/turn/scoring invariants:** turns rotate fairly (swap preserves permutation, no duplicate slot), turn skipping/caps/penalties correct, scoring/tie/podium/session rank/streak/team average math, sweep bonuses reachable per copy, defend spotlight cleanup/rejoin copy, rematch reset.
  - Detection: deterministic raw-WS game-loop scripts per game with expected score/queue/phase assertions, especially swap, kick/leave/disconnect/GM role switch mid-round, late joiner, zero-vote/timeout/tie, clean sweep, pause/resume/expiry.

### D. Authority, room lifecycle, storage (P2 class)
- **D1. Non-GM authority:** every GM-only room action and game action rejected with no state change (error code can be NOT_GM/FORBIDDEN/ACTION_REJECTED; note inconsistency as P3).
- **D2. Destructive controls:** kick/end-game/close-room/forget-seat need 2-tap confirm; skip/redeal/skip-topic should confirm/undo or server debounce; no accidental progression.
- **D3. Join/closed/stale states:** JoinPage closed room must show Closed and not form/409-only; missing room with saved seat should show room closed not "seat expired"; Home preview/Join/RoomPage/stage consistent.
- **D4. Sole-GM rescue & role demotion:** 30s grace rescue works; after claim, offline GM should be demoted (seen P3); kick revokes token/socket (4003), rejoin new participant; reconnect restores drafts/seat/locked choice; room teams config stays in sync (`selectedGameConfig` mirrors roomTeams).
- **D5. Storage migration & themes:** `gaggle:v1:*` migrates to `raucous:v1:*`; theme persists; no legacy keys; both themes render intentionally; single h1, pinch-zoom allowed, aria labels/focus-visible/reduced-motion.

### E. Copy / content / edition correctness (P2/P3)
- **E1. Zero-Alcohol copy:** no alcohol/shot wording anywhere in UI/DOM/timer metadata/pack prompts in Zero-Alcohol mode (brand title exception noted P3); normal mode uses "shot", zero mode uses "pass penalty".
- **E2. Edition scoping:** Global edition must not display/inject Naija packs/prompts/copy; fallback completes missing round type from same edition; pack lists/labels accurate; Banter clue count/summary matches actual format; rules bullets match scoring math (Clean Sweep doubling); NPAT edition header accurate.
- **E3. Vocabulary/state copy:** consistent verdict vocabulary ("Not Buying It"), neutral zero-vote stamp, paused copy replaces actionable hints, correct clash count/pluralization, aborted-defend copy stays aborted after rejoin.
- **E4. All-blank/empty states:** no misleading `canVote:true` with disabled cards; empty filtered pack grid shows empty state; zero-answer end_game not awarding everyone (P3).

### F. TV / Stage sync & presentation
- **F1. TV leak/sync/clip:** TV receives no secrets, duplicates no room code/join URL inside game StageViews, stays within 1280×800 with all content, reacts to reactions/wheel/reveal/podium; stage error screens use Raucous mark; internal scroll panels flagged only as P3 when reachable and not clipped.

---

## 4. Environment / process notes captured during passes
- Pass 4: four of six agent runs failed before reporting (retried pass 4e for Trivia/Charades and NPAT/Banter); findings listed above are from the completed reports.
- Pass 21: Trivia/Charades agent failed after writing logs; logs show zero findings. 
- QA servers occasionally rate-limited (429/503) or were restarted mid-pass by other runs; room-code 409 collisions are test-harness artifacts, not product findings.
- Server-authoritative secret-safety rule: playing GMs receive secret-stripped view; only moderating GMs see host answers/spoilers; TV Stage never gets private cards/votes.
