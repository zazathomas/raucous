/**
 * Suite: shell (Classes D1, D3, D4, D5)
 *
 * Covers app-shell invariants:
 *   - D1: Non-GM raw-WS authority matrix (12 GM room mutations + in-game gm_next + stage read-only
 *         + oversized >64KB frame + malformed payloads + REST validation + builtin pack immutability)
 *   - D3: Closed-room JoinPage shows Closed (not open form), invalid saved seat, missing-room saved seat
 *   - D4: Sole-GM disconnect 30s grace & claim rescue, GM return resets grace, kick token revocation (4003),
 *         Room-Wide Teams config sync including Co-GM promotion
 *   - D5: Legacy gaggle:v1:* -> raucous:v1:* storage migration, theme persistence across reload,
 *         a11y basics (single h1, lang, pinch-zoom allowed, accessible names, no dup IDs, focus ring, reduced motion)
 */
import { BASE_URL, makeRoomCode, sleep } from "../lib/config.mjs";
import { FixtureTracker, req, joinRoom, listGames, listPacks } from "../lib/api.mjs";
import { RoomClient, setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { assertNoOverflow, assertTouchTargets } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "shell",
  description: "Authority matrix, closed/stale rooms, sole-GM rescue, kick revocation, teams sync, storage migration & a11y (Class D)",
  rules: ["A6", "D1", "D3", "D4", "D5", "H1"],
};

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    browser = await launchBrowser();

    /* ================================================================== */
    /* PART 1 (D1): Non-GM authority matrix + resilience + REST checks    */
    /* ================================================================== */
    const authTable = await setupRoomTable(tracker, {
      tag: "H",
      roomName: "QA Scan Authority Table",
      names: ["AuthHost", "AuthGuest1", "AuthGuest2"],
      stage: true,
    });
    const { roomCode: authCode, seats: authSeats, host: authHost, guests: [g1, g2], stage: authStage } = authTable;

    const baseline = JSON.stringify({
      name: authHost.room?.name,
      sel: authHost.room?.selectedGameId,
      status: authHost.room?.status,
      teams: authHost.room?.roomTeams?.enabled,
      n: authHost.room?.participants?.length,
    });

    const gmOnlyMutations = [
      ["room:update_settings", { type: "room:update_settings", name: "HIJACKED" }],
      ["room:update_teams", { type: "room:update_teams", enabled: true, teamCount: 2 }],
      ["room:set_gm (self-promote)", { type: "room:set_gm", targetParticipantId: authSeats[1].participantId, isGm: true }],
      ["room:set_gm (demote host)", { type: "room:set_gm", targetParticipantId: authSeats[0].participantId, isGm: false }],
      ["room:set_gm_mode", { type: "room:set_gm_mode", gmMode: "moderating" }],
      ["room:kick_participant", { type: "room:kick_participant", targetParticipantId: authSeats[2].participantId }],
      ["room:select_game", { type: "room:select_game", gameId: "trivia" }],
      ["room:update_game_config", { type: "room:update_game_config", config: {} }],
      ["room:start_game", { type: "room:start_game", gameId: "trivia" }],
      ["room:end_game", { type: "room:end_game", returnToLobby: true }],
      ["room:close_room", { type: "room:close_room" }],
      ["room:spin_wheel", { type: "room:spin_wheel", gameIds: ["trivia", "charades"] }],
    ];

    const rejectionCodes = new Set();
    for (const [label, msg] of gmOnlyMutations) {
      const err = await g1.sendExpectError(msg, 3000);
      if (err?.code) rejectionCodes.add(err.code);
      report.check(
        "P1",
        "D1",
        `Non-GM ${label} rejected`,
        err !== null && (err.code === "NOT_GM" || err.code === "FORBIDDEN"),
        err ? `${err.code}: ${err.message}` : "no error returned",
      );
    }
    if (rejectionCodes.size > 1) {
      report.finding("P3", "D1", "Inconsistent non-GM error codes across room mutations", `codes=${[...rejectionCodes].join(",")}`);
    }

    await sleep(300);
    const afterBarrage = JSON.stringify({
      name: authHost.room?.name,
      sel: authHost.room?.selectedGameId,
      status: authHost.room?.status,
      teams: authHost.room?.roomTeams?.enabled,
      n: authHost.room?.participants?.length,
    });
    report.check("P1", "D1", "Room state unchanged after non-GM mutation barrage", baseline === afterBarrage, `${baseline} -> ${afterBarrage}`);

    // Promoted Co-GM cannot demote or kick the original host (WS + live UI)
    authHost.send({ type: "room:set_gm", targetParticipantId: authSeats[1].participantId, isGm: true });
    await g1.waitFor((c) => c.self?.isGm === true, 4000);
    const coGmDemoteHostErr = await g1.sendExpectError(
      { type: "room:set_gm", targetParticipantId: authSeats[0].participantId, isGm: false },
      3000,
    );
    report.check(
      "P1",
      "D1",
      "Promoted Co-GM cannot remove original host from GM",
      coGmDemoteHostErr?.code === "CANNOT_DEMOTE_HOST" && authHost.self?.isGm === true,
      coGmDemoteHostErr ? `${coGmDemoteHostErr.code}: ${coGmDemoteHostErr.message}` : "no error returned",
    );
    const coGmKickHostErr = await g1.sendExpectError(
      { type: "room:kick_participant", targetParticipantId: authSeats[0].participantId },
      3000,
    );
    report.check(
      "P1",
      "D1",
      "Promoted Co-GM cannot kick original host from the room",
      coGmKickHostErr?.code === "CANNOT_KICK_HOST" && authHost.room?.participants?.some((p) => p.id === authSeats[0].participantId),
      coGmKickHostErr ? `${coGmKickHostErr.code}: ${coGmKickHostErr.message}` : "no error returned",
    );

    const coGmPhone = await openPhone(browser, tracker, {
      path: `/room/${authCode}`,
      session: authSeats[1],
      theme: "clubhouse",
      label: "co-gm-host-guard",
    });
    await coGmPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await sleep(250);
    const hostRowHasRemoveGm = await coGmPhone.page
      .locator("li", { hasText: "AuthHost" })
      .locator("button", { hasText: /Remove GM|Kick/i })
      .count();
    report.check(
      "P1",
      "D1",
      "Co-GM lobby UI hides Remove GM / Kick controls on original host row",
      hostRowHasRemoveGm === 0,
      `hostRowControls=${hostRowHasRemoveGm}`,
    );
    await coGmPhone.ctx.close();

    // Restore g1 back to regular non-GM before subsequent non-GM checks
    authHost.send({ type: "room:set_gm", targetParticipantId: authSeats[1].participantId, isGm: false });
    await g1.waitFor((c) => c.self?.isGm === false, 4000);

    // Stage socket cannot mutate room
    try {
      authStage.send({ type: "room:update_settings", name: "STAGE_HIJACK" });
    } catch {
      /* server may close */
    }
    await sleep(400);
    report.check("P1", "D1", "Stage socket mutation attempt leaves room unchanged", authHost.room?.name === "QA Scan Authority Table");

    // Malformed payload & oversized WS frame (>64KB)
    const badTypeErr = await g1.sendExpectError({ type: "room:unknown_type_xyz" }, 3000);
    report.check("P2", "D1", "Unknown WS message yields error frame without dropping socket", badTypeErr !== null && g1.ws?.readyState === 1);
    const badSchemaErr = await g1.sendExpectError({ type: "room:update_teams", teamCount: 99 }, 3000);
    report.check("P2", "D1", "Invalid WS payload rejected by schema validation", badSchemaErr !== null);

    const bigClient = tracker.trackClient(new RoomClient("oversized", authCode, authSeats[2].deviceToken));
    await bigClient.connect();
    let bigClosed = false;
    try {
      bigClient.send({ type: "room:react", reaction: "fire", pad: "x".repeat(80 * 1024) });
    } catch {
      bigClosed = true;
    }
    await bigClient.waitFor((c) => c.closed, 2500);
    report.check("P2", "D1", "Oversized WS frame (>64KB) closed by server", bigClosed || bigClient.closed, `code=${bigClient.closeCode}`);
    bigClient.close();

    // In-game non-GM gm_next & room:end_game rejected
    authHost.send({ type: "room:start_game", gameId: "trivia", config: { questionCount: 1, subcategories: ["General Knowledge"], packIds: [], mode: "solo", timePerQuestionSec: 30 } });
    await authHost.waitPhase("intro", 5000);
    const gmNextErr = await g1.actExpectError({ type: "gm_next" }, 3000);
    report.check("P1", "D1", "In-game non-GM gm_next rejected & stays in intro", gmNextErr !== null && authHost.view?.phase === "intro");
    authHost.send({ type: "room:end_game", returnToLobby: true });
    await authHost.waitFor((c) => c.activeGame === null, 5000);

    // REST validation + builtin pack immutability + preview field safety
    const preview = await req(`/api/rooms/${authCode}`);
    const previewStr = JSON.stringify(preview.json);
    report.check(
      "P1",
      "D1",
      "Room preview omits device tokens & participant IDs",
      preview.ok && !/deviceToken|tokenHash|participants/i.test(previewStr),
      previewStr.slice(0, 160),
    );
    const games = await listGames();
    report.check(
      "P2",
      "D1",
      "GET /api/games returns registered manifests with >=3 rules each",
      Array.isArray(games) && games.length >= 1 && games.every((g) => g && typeof g.id === "string" && Array.isArray(g.rules) && g.rules.length >= 3),
      `count=${games.length}`,
    );
    const packs = await listPacks();
    const builtinPack = packs.find((p) => p.isBuiltin);
    if (builtinPack) {
      const putBuiltin = await req(`/api/packs/${builtinPack.id}`, { method: "PUT", body: { title: "Mutated" } });
      const delBuiltin = await req(`/api/packs/${builtinPack.id}`, { method: "DELETE" });
      report.check("P1", "D1", "Built-in pack PUT & DELETE rejected with 403", putBuiltin.status === 403 && delBuiltin.status === 403, `PUT=${putBuiltin.status} DEL=${delBuiltin.status}`);
    }
    const invalidRoomCases = [
      ["code too short", "/api/rooms", { roomCode: "AB", nickname: "X" }, 400],
      ["code too long", "/api/rooms", { roomCode: "ABCDEFGHIJK", nickname: "X" }, 400],
      ["61-char roomName", "/api/rooms", { roomCode: makeRoomCode("H"), nickname: "X", roomName: "Z".repeat(61) }, 400],
      ["empty nickname", `/api/rooms/${authCode}/join`, { nickname: "" }, 400],
      ["nonexistent room join", "/api/rooms/NOPE9999/join", { nickname: "X" }, 404],
    ];
    for (const [label, path, body, expected] of invalidRoomCases) {
      const r = await req(path, { method: "POST", body });
      report.check("P2", "D1", `REST validation: ${label} -> ${expected}`, r.status === expected, `got=${r.status}`);
    }

    /* ================================================================== */
    /* PART 2 (D4): Kick token revocation + Room-Wide Teams config sync   */
    /* ================================================================== */
    // Kick g2 -> verify 4003 KICKED, token cannot reconnect, REST rejoin gets new participantId
    authHost.send({ type: "room:kick_participant", targetParticipantId: authSeats[2].participantId });
    await g2.waitFor((c) => c.closed, 4000);
    report.check("P1", "D4", "Kicked participant socket closed with 4003 KICKED", g2.closed && g2.closeCode === 4003 && g2.closeReason === "KICKED", `code=${g2.closeCode} reason=${g2.closeReason}`);

    const retryKicked = tracker.trackClient(new RoomClient("retryKicked", authCode, authSeats[2].deviceToken));
    await retryKicked.connect(2500);
    report.check("P1", "D4", "Kicked device token cannot reconnect via WS", retryKicked.self === null && retryKicked.closed, `code=${retryKicked.closeCode}`);
    retryKicked.close();

    const rejoinRest = await req(`/api/rooms/${authCode}/join`, {
      method: "POST",
      body: { nickname: "AuthGuest2", deviceToken: authSeats[2].deviceToken },
    });
    report.check(
      "P2",
      "D4",
      "Kicked device rejoining via REST receives a fresh non-GM participantId",
      rejoinRest.ok && rejoinRest.json?.participantId !== authSeats[2].participantId,
      `old=${authSeats[2].participantId} new=${rejoinRest.json?.participantId}`,
    );

    // Room-Wide Teams config sync including promoted Co-GM (Pass 5 regression)
    authHost.send({ type: "room:set_gm", targetParticipantId: authSeats[1].participantId, isGm: true });
    await g1.waitFor((c) => c.self?.isGm === true, 4000);
    g1.send({ type: "room:update_teams", enabled: true, teamCount: 2, teamNames: ["AlphaSquad", "BetaSquad"] });
    await authHost.waitFor((c) => c.room?.roomTeams?.enabled === true, 4000);
    g1.send({ type: "room:select_game", gameId: "trivia" });
    await authHost.waitFor((c) => c.room?.selectedGameId === "trivia", 4000);
    await sleep(200);
    const syncedCfg = authHost.room?.selectedGameConfig;
    if (syncedCfg?.teamNames?.[0] !== "AlphaSquad") {
      report.finding("P3", "D4", "room.selectedGameConfig omits room teamNames until start_game injection (known Pass-2 P3-3)", JSON.stringify({ mode: syncedCfg?.mode, teamNames: syncedCfg?.teamNames }));
    } else {
      report.pass("D4", "room.selectedGameConfig mirrors Room-Wide teamNames in lobby");
    }
    // Start trivia with untouched config -> server smart-default must start in teams mode with Room-Wide team names
    g1.send({ type: "room:start_game", gameId: "trivia", config: {} });
    await authHost.waitPhase("intro", 5000);
    const triviaTeams = (authHost.view?.teams || []).map((t) => t.name);
    report.check(
      "P2",
      "D4",
      "Trivia started by promoted Co-GM with Room-Wide Teams ON uses teams mode & room team names",
      authHost.view?.config?.mode === "teams" && triviaTeams.includes("AlphaSquad") && triviaTeams.includes("BetaSquad"),
      `mode=${authHost.view?.config?.mode} teams=${triviaTeams.join(",")}`,
    );
    authHost.send({ type: "room:end_game", returnToLobby: true });
    await authHost.waitFor((c) => c.activeGame === null, 5000);

    /* ================================================================== */
    /* PART 3 (D4): Sole-GM disconnect 30s grace & claim rescue           */
    /* ================================================================== */
    // Start rescue timer early and test other D3/D5 checks in parallel during the 30s wait!
    const rescueTable = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Scan Rescue Table",
      names: ["SoloHost", "RescueGuest1", "RescueGuest2"],
      stage: false,
    });
    const { roomCode: rescueCode, seats: rescueSeats, host: rescueHost, guests: [rg1, rg2] } = rescueTable;

    // Claim while GM online -> rejected
    const claimOnlineErr = await rg2.sendExpectError({ type: "room:claim_gm" }, 3000);
    report.check("P2", "D4", "room:claim_gm rejected while GM is connected", claimOnlineErr?.code === "GM_CLAIM_NOT_READY", JSON.stringify(claimOnlineErr));

    // Disconnect sole GM -> starts 30s grace clock
    const disconnectAt = Date.now();
    rescueHost.close();
    await sleep(600);

    // Claim before grace -> rejected with remaining seconds
    const claimEarlyErr = await rg2.sendExpectError({ type: "room:claim_gm" }, 3000);
    const remSec = Number((claimEarlyErr?.message || "").match(/in (\d+)s/)?.[1] || 0);
    report.check("P2", "D4", "room:claim_gm rejected during grace period with remaining countdown", claimEarlyErr?.code === "GM_CLAIM_NOT_READY" && remSec >= 20, JSON.stringify(claimEarlyErr));

    /* ---------- While waiting out the ~30s rescue grace, run D3 & D5 browser checks ---------- */

    // D3: Closed room -> JoinPage must show Closed, not open form
    const closedCode = makeRoomCode("C");
    const closedHost = await tracker.createRoom(closedCode, "CloseHost", { roomName: "QA Scan Closed Room" });
    const closerWs = tracker.trackClient(new RoomClient("closer", closedCode, closedHost.deviceToken));
    await closerWs.connect();
    closerWs.send({ type: "room:close_room" });
    await sleep(350);
    closerWs.close();

    const closedJoinRes = await req(`/api/rooms/${closedCode}/join`, { method: "POST", body: { nickname: "LatePlayer" } });
    report.check("P2", "D3", "REST join to closed room returns 409 ROOM_CLOSED", closedJoinRes.status === 409 && closedJoinRes.json?.code === "ROOM_CLOSED");

    const closedPage = await openPhone(browser, tracker, { path: `/join/${closedCode}`, theme: "riso", label: "join-closed", bag });
    await closedPage.page.waitForTimeout(900);
    const closedTxt = await closedPage.page.evaluate(() => document.body.innerText);
    const closedFormCount = await closedPage.page.locator("#join-nickname").count();
    report.check(
      "P2",
      "D3",
      "JoinPage for closed room shows Closed state and hides join form",
      /\bClosed\b|Room closed/i.test(closedTxt) && closedFormCount === 0,
      `formCount=${closedFormCount} snippet=${closedTxt.replace(/\s+/g, " ").slice(0, 120)}`,
    );
    await assertNoOverflow(closedPage.page, report, "JoinPage closed room");
    await closedPage.ctx.close();

    // D4: Dedicated Setup Flow "Skip Setup" resets custom edits to defaults while preserving Room-Wide Teams
    authHost.send({ type: "room:select_game", gameId: "trivia" });
    await authHost.waitFor((c) => c.room?.selectedGameId === "trivia", 4000);
    authHost.send({
      type: "room:update_game_config",
      config: { mode: "solo", questionCount: 30, timePerQuestionSec: 45, useRoomTeams: false },
    });
    await authHost.waitFor((c) => c.room?.selectedGameConfig?.questionCount === 30, 4000);
    const skipPhone = await openPhone(browser, tracker, {
      path: `/room/${authCode}`,
      session: authSeats[0],
      theme: "clubhouse",
      label: "skip-setup-host",
      bag,
    });
    await skipPhone.page.waitForSelector("text=At the Table", { timeout: 8000 });
    await skipPhone.page.locator("button[aria-pressed]").filter({ hasText: "Trivia" }).first().click();
    await skipPhone.page.waitForSelector('[data-setup-skip="true"]', { timeout: 6000 });
    await skipPhone.page.locator('[data-setup-skip="true"]').first().click();
    const skippedStarted = await authHost.waitPhase("intro", 6000);
    const skippedTeams = (authHost.view?.teams || []).map((t) => t.name);
    report.check(
      "P2",
      "D4",
      "Skip Setup launches immediately with default settings while keeping Room-Wide Teams",
      skippedStarted &&
        authHost.room?.selectedGameConfig?.questionCount === 10 &&
        authHost.room?.selectedGameConfig?.timePerQuestionSec === 20 &&
        authHost.view?.config?.mode === "teams" &&
        skippedTeams.includes("AlphaSquad") &&
        skippedTeams.includes("BetaSquad"),
      `started=${skippedStarted} q=${authHost.room?.selectedGameConfig?.questionCount} t=${authHost.room?.selectedGameConfig?.timePerQuestionSec} mode=${authHost.view?.config?.mode} teams=${skippedTeams.join(",")}`,
    );
    authHost.send({ type: "room:end_game", returnToLobby: true });
    await authHost.waitFor((c) => c.activeGame === null, 5000);
    await skipPhone.page.waitForSelector('[data-lobby-quick-start="true"]', { timeout: 6000 });
    authHost.send({
      type: "room:update_game_config",
      config: { mode: "solo", questionCount: 30, timePerQuestionSec: 45, useRoomTeams: false },
    });
    await authHost.waitFor((c) => c.room?.selectedGameConfig?.questionCount === 30, 4000);
    await skipPhone.page.locator('[data-lobby-quick-start="true"]').first().click();
    const quickStarted = await authHost.waitPhase("intro", 6000);
    const quickTeams = (authHost.view?.teams || []).map((t) => t.name);
    report.check(
      "P2",
      "D4",
      "Lobby Quick Start (Defaults) launches immediately with default settings while keeping Room-Wide Teams",
      quickStarted &&
        authHost.room?.selectedGameConfig?.questionCount === 10 &&
        authHost.room?.selectedGameConfig?.timePerQuestionSec === 20 &&
        authHost.view?.config?.mode === "teams" &&
        quickTeams.includes("AlphaSquad") &&
        quickTeams.includes("BetaSquad"),
      `started=${quickStarted} q=${authHost.room?.selectedGameConfig?.questionCount} t=${authHost.room?.selectedGameConfig?.timePerQuestionSec} mode=${authHost.view?.config?.mode} teams=${quickTeams.join(",")}`,
    );
    authHost.send({ type: "room:end_game", returnToLobby: true });
    await authHost.waitFor((c) => c.activeGame === null, 5000);

    // D4: Mid-game Back to Lobby in NPAT review phase prompts Save Scores vs Discard and commits to Tonight's Session
    const historyBefore = authHost.room?.gameHistoryCount ?? 0;
    authHost.send({ type: "room:start_game", gameId: "npat", config: { roundCount: 4, writeSeconds: 45, reviewSeconds: 45 } });
    await authHost.waitPhase("intro", 5000);
    authHost.action({ type: "advance_phase", expectedPhase: "intro" });
    await authHost.waitPhase("letter_spin", 5000);
    authHost.action({ type: "advance_phase", expectedPhase: "letter_spin" });
    await authHost.waitPhase("writing", 5000);
    const npatLetter = authHost.view?.roundLetter || "A";
    const npatCats = authHost.view?.categories || [];
    authHost.action({
      type: "lock_in",
      answers: npatCats.length >= 2 ? { [npatCats[0].id]: `${npatLetter}lpha`, [npatCats[1].id]: `${npatLetter}buja` } : {},
    });
    g1.action({ type: "lock_in", answers: {} });
    await authHost.waitPhase("review", 5000);
    await skipPhone.page.waitForSelector('[data-open-end-game-sheet="true"]', { timeout: 6000 });
    await skipPhone.page.locator('[data-open-end-game-sheet="true"]').first().click();
    await skipPhone.page.waitForSelector('[data-end-game-action="commit"]', { timeout: 5000 });
    const hasDiscardBtn = (await skipPhone.page.locator('[data-end-game-action="discard"]').count()) > 0;
    await skipPhone.page.locator('[data-end-game-action="commit"]').first().click();
    await authHost.waitFor((c) => c.activeGame === null && (c.room?.gameHistoryCount ?? 0) === historyBefore + 1, 6000);
    const hostStanding = (authHost.snapshot?.sessionLeaderboard || []).find((e) => e.participantId === authSeats[0].participantId);
    report.check(
      "P2",
      "D4",
      "Mid-game Leave prompt offers Save Scores vs Discard and commits NPAT review round to Tonight's Session",
      hasDiscardBtn &&
        (authHost.room?.gameHistoryCount ?? 0) === historyBefore + 1 &&
        (hostStanding?.sessionPoints ?? 0) >= 10 &&
        (hostStanding?.wins ?? 0) >= 1,
      `discardBtn=${hasDiscardBtn} history=${authHost.room?.gameHistoryCount} hostPts=${hostStanding?.sessionPoints} wins=${hostStanding?.wins}`,
    );
    await skipPhone.ctx.close();

    // D3: Invalid saved seat on live room -> shows expired seat screen with rejoin CTA
    const badSeat = await openPhone(browser, tracker, {
      path: `/room/${authCode}`,
      session: { roomCode: authCode, roomId: "bogus", participantId: "bogus", deviceToken: "invalid-token" },
      theme: "riso",
      label: "expired-seat",
      bag,
    });
    await badSeat.page.waitForTimeout(1200);
    const badSeatTxt = await badSeat.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "D3",
      "Invalid saved seat shows expired-seat screen with Clear & rejoin CTA",
      /Your saved seat expired/i.test(badSeatTxt) && /Clear saved seat/i.test(badSeatTxt),
      badSeatTxt.replace(/\s+/g, " ").slice(0, 140),
    );
    await badSeat.ctx.close();

    // D3: Missing room with saved seat -> must show error screen (not stuck/open); note P3 if "seat expired" instead of "room closed"
    const missingCode = "QASCANMISS";
    const missingSeat = await openPhone(browser, tracker, {
      path: `/room/${missingCode}`,
      session: { roomCode: missingCode, roomId: "gone", participantId: "gone", deviceToken: "stale-tok" },
      theme: "riso",
      label: "missing-room-seat",
      bag,
    });
    await missingSeat.page.waitForTimeout(1200);
    const missingTxt = await missingSeat.page.evaluate(() => document.body.innerText);
    const showsClosed = /This room has closed|not found/i.test(missingTxt);
    const showsExpired = /Your saved seat expired/i.test(missingTxt);
    if (showsClosed) {
      report.pass("D3", "Missing-room saved seat shows room-closed screen");
    } else if (showsExpired) {
      report.finding("P3", "D3", "Missing-room saved seat shows 'Your saved seat expired' instead of 'This room has closed' (QA3-CS-01)", missingTxt.replace(/\s+/g, " ").slice(0, 140));
    } else {
      report.finding("P2", "D3", "Missing-room saved seat failed to render recovery error screen", missingTxt.replace(/\s+/g, " ").slice(0, 140));
    }
    await missingSeat.ctx.close();

    // D5: Legacy gaggle:v1:* -> raucous:v1:* storage migration + theme persistence + a11y basics
    const migCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    tracker.trackContext(migCtx);
    await migCtx.addInitScript(
      (d) => {
        if (sessionStorage.getItem("qascanMigSeeded")) return;
        sessionStorage.setItem("qascanMigSeeded", "1");
        localStorage.setItem("gaggle:v1:theme", "clubhouse");
        localStorage.setItem("gaggle:v1:identity", JSON.stringify({ nickname: "LegacyPlayer", avatarColor: "sage", avatarIcon: "op_spark" }));
        localStorage.setItem("gaggle:v1:last-tv-room", d.code);
        localStorage.setItem(
          "gaggle:v1:room:" + d.code,
          JSON.stringify({
            roomCode: d.code,
            roomId: d.roomId,
            participantId: d.participantId,
            deviceToken: d.deviceToken,
            savedAt: Date.now(),
          }),
        );
      },
      { code: authCode, roomId: authSeats[0].roomId, participantId: authSeats[0].participantId, deviceToken: authSeats[0].deviceToken },
    );
    const migPage = await migCtx.newPage();
    await migPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await migPage.waitForTimeout(700);
    const migState = await migPage.evaluate(() => {
      const ls = {};
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        ls[k] = localStorage.getItem(k);
      }
      return {
        keys: Object.keys(ls),
        ls,
        theme: document.documentElement.dataset.theme,
        lang: document.documentElement.lang,
        viewportMeta: document.querySelector('meta[name="viewport"]')?.getAttribute("content") || "",
        h1Count: document.querySelectorAll("h1").length,
        hasGaggleText: /\bgaggle\b/i.test(document.body.innerText),
      };
    });
    report.check("P2", "D5", "Storage migration removes all legacy gaggle:v1:* keys", !migState.keys.some((k) => k.startsWith("gaggle:v1:")), JSON.stringify(migState.keys));
    report.check("P2", "D5", "Storage migration preserves theme, identity, last-tv-room, and room seat", migState.ls["raucous:v1:theme"] === "clubhouse" && migState.theme === "clubhouse" && JSON.parse(migState.ls["raucous:v1:identity"] || "{}").nickname === "LegacyPlayer" && migState.ls["raucous:v1:last-tv-room"] === authCode && !!migState.ls["raucous:v1:room:" + authCode]);
    report.check("P2", "D5", "HomePage has no legacy 'gaggle' copy", !migState.hasGaggleText);
    report.check("P2", "D5", "HTML document declares lang and allows pinch-to-zoom", !!migState.lang && !/maximum-scale\s*=\s*1(\.0)?\b|user-scalable\s*=\s*no/i.test(migState.viewportMeta), `lang=${migState.lang} viewport=${migState.viewportMeta}`);
    report.check("P2", "D5", "HomePage renders a single <h1>", migState.h1Count === 1, `h1Count=${migState.h1Count}`);

    // Theme toggle persistence across reload
    const toggleBtn = migPage.locator('button[aria-label^="Switch theme to"]').first();
    await toggleBtn.click();
    await migPage.waitForTimeout(250);
    const flipped = await migPage.evaluate(() => document.documentElement.dataset.theme);
    await migPage.reload({ waitUntil: "networkidle" });
    await migPage.waitForTimeout(400);
    const afterReload = await migPage.evaluate(() => document.documentElement.dataset.theme);
    report.check("P2", "D5", "Theme toggle persists across full page reload", flipped === "riso" && afterReload === "riso", `flipped=${flipped} afterReload=${afterReload}`);
    await migCtx.close();

    // D5: A11y scan on lobby + stage + prefers-reduced-motion
    for (const theme of ["riso", "clubhouse"]) {
      const lobby = await openPhone(browser, tracker, {
        path: `/room/${authCode}`,
        session: authSeats[0],
        theme,
        label: `a11y-lobby-${theme}`,
        bag,
        reducedMotion: theme === "clubhouse",
      });
      await lobby.page.waitForSelector("text=At the Table", { timeout: 8000 });
      await lobby.page.waitForTimeout(500);
      const a11y = await lobby.page.evaluate(() => {
        const isVis = (el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0" && !el.closest('[aria-hidden="true"]');
        };
        const unnamed = [];
        for (const el of document.querySelectorAll("button, a[href], [role=button], input:not([type=hidden]), select, textarea")) {
          if (!isVis(el)) continue;
          const name = (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.innerText || el.getAttribute("title") || el.getAttribute("placeholder") || "").trim();
          const hasLabel = el.id && document.querySelector(`label[for="${el.id}"]`);
          if (!name && !hasLabel) unnamed.push({ tag: el.tagName, cls: String(el.className || "").slice(0, 50) });
        }
        const idCounts = {};
        for (const el of document.querySelectorAll("[id]")) idCounts[el.id] = (idCounts[el.id] || 0) + 1;
        const dupIds = Object.entries(idCounts).filter(([, n]) => n > 1).map(([k, n]) => `${k}x${n}`);
        return { unnamed: unnamed.slice(0, 8), dupIds };
      });
      report.check("P2", "D5", `[${theme}] Host lobby: all visible controls have accessible names`, a11y.unnamed.length === 0, JSON.stringify(a11y.unnamed));
      report.check("P2", "D5", `[${theme}] Host lobby: zero duplicate element IDs`, a11y.dupIds.length === 0, JSON.stringify(a11y.dupIds));

      await lobby.page.keyboard.press("Tab");
      const focusRing = await lobby.page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return { focused: false };
        const cs = getComputedStyle(el);
        return {
          focused: true,
          hasIndicator: (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none",
        };
      });
      report.check("P2", "D5", `[${theme}] Host lobby: keyboard Tab produces visible focus indicator`, focusRing.focused && focusRing.hasIndicator, JSON.stringify(focusRing));
      await assertTouchTargets(lobby.page, report, `[${theme}] Host lobby`);
      await lobby.ctx.close();
    }

    // D5: Stage error screen for nonexistent room must not show legacy "G" mark
    const stageErrPage = await openStage(browser, tracker, { roomCode: "QASCANNONE", theme: "riso", label: "stage-404", bag });
    await stageErrPage.page.waitForTimeout(1000);
    const stageErrInfo = await stageErrPage.page.evaluate(() => ({
      text: document.body.innerText.replace(/\s+/g, " ").slice(0, 160),
      hasLegacyG: [...document.querySelectorAll("div, span")].some((el) => el.children.length === 0 && (el.innerText || "").trim() === "G"),
    }));
    report.check("P2", "D5", "Stage error screen shows room-not-found cleanly without legacy 'G' glyph", /not found|closed|check the code/i.test(stageErrInfo.text) && !stageErrInfo.hasLegacyG, JSON.stringify(stageErrInfo));
    await stageErrPage.ctx.close();

    /* ---------- Now complete Sole-GM rescue claim once 30s grace has elapsed ---------- */
    const elapsed = Date.now() - disconnectAt;
    const waitRemain = Math.max(0, 31_000 - elapsed);
    if (waitRemain > 0) {
      await sleep(waitRemain);
    }
    const rescueClaimOk = await (async () => {
      rg1.send({ type: "room:claim_gm" });
      return rg1.waitFor((c) => c.self?.isGm === true, 5000);
    })();
    report.check("P2", "D4", "Sole-GM rescue claim succeeds after 30s grace", rescueClaimOk, `elapsed=${((Date.now() - disconnectAt) / 1000).toFixed(1)}s`);
    await sleep(250);
    const oldGmRecord = rg2.room?.participants?.find((p) => p.id === rescueSeats[0].participantId);
    if (oldGmRecord?.isGm === true) {
      report.finding("P3", "D4", "room:claim_gm retains isGm=true on offline original GM (known Pass-18 Shell P3-1)", JSON.stringify({ oldGm: oldGmRecord.nickname, isGm: oldGmRecord.isGm }));
    } else {
      report.pass("D4", "room:claim_gm demotes offline original GM");
    }

    // Verify GM return before grace resets the timer
    const resetTable = await setupRoomTable(tracker, {
      tag: "T",
      roomName: "QA Scan Grace Reset",
      names: ["ResetHost", "ResetGuest"],
      stage: false,
    });
    resetTable.host.close();
    await sleep(2500);
    const hostBack = tracker.trackClient(new RoomClient("resetHostBack", resetTable.roomCode, resetTable.seats[0].deviceToken));
    await hostBack.connect();
    await sleep(300);
    const errBack = await resetTable.guests[0].sendExpectError({ type: "room:claim_gm" }, 3000);
    report.check("P2", "D4", "Returning GM before grace cancels rescue eligibility", errBack?.code === "GM_CLAIM_NOT_READY" && /connected/i.test(errBack.message || ""), JSON.stringify(errBack));
    hostBack.close();
    await sleep(1000);
    const errReset = await resetTable.guests[0].sendExpectError({ type: "room:claim_gm" }, 3000);
    const remAfterReset = Number((errReset?.message || "").match(/in (\d+)s/)?.[1] || 0);
    report.check("P2", "D4", "Grace timer restarts near 30s after GM leaves again", remAfterReset >= 27, JSON.stringify(errReset));

    /* ---------- Hype the Table consistency: all 12 reactions visible in lobby AND in-game (GM + guest) ---------- */
    {
      const hypeTable = await setupRoomTable(tracker, {
        tag: "HY",
        roomName: "QA Scan Hype Parity",
        names: ["HypeHost", "HypeGuest"],
        stage: false,
      });
      const hypeHostPhone = await openPhone(browser, tracker, {
        path: `/room/${hypeTable.roomCode}`,
        session: hypeTable.seats[0],
        theme: "clubhouse",
        label: "shell-hype-host",
        bag,
      });
      const hypeGuestPhone = await openPhone(browser, tracker, {
        path: `/room/${hypeTable.roomCode}`,
        session: hypeTable.seats[1],
        theme: "riso",
        label: "shell-hype-guest",
        bag,
      });
      await hypeHostPhone.page.waitForSelector('[aria-label="Send a reaction"]', { timeout: 8000 });
      await hypeGuestPhone.page.waitForSelector('[aria-label="Send a reaction"]', { timeout: 8000 });

      const measureReactions = (page) =>
        page.evaluate(() => {
          const group = document.querySelector('[aria-label="Send a reaction"]');
          if (!group) return { count: 0, visibleInViewportX: 0, overflowX: false };
          const vw = window.innerWidth;
          const btns = [...group.querySelectorAll("button")];
          const visibleInViewportX = btns.filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width >= 36 && r.height >= 40 && r.left >= -1 && r.right <= vw + 1;
          }).length;
          return {
            count: btns.length,
            visibleInViewportX,
            overflowX: group.scrollWidth > group.clientWidth + 2,
          };
        });

      const lobbyHost = await measureReactions(hypeHostPhone.page);
      const lobbyGuest = await measureReactions(hypeGuestPhone.page);
      report.check(
        "P2",
        "D5",
        "Lobby Hype bar renders all 12 reaction buttons without horizontal clipping (GM + guest)",
        lobbyHost.count === 12 &&
          lobbyHost.visibleInViewportX === 12 &&
          !lobbyHost.overflowX &&
          lobbyGuest.count === 12 &&
          lobbyGuest.visibleInViewportX === 12 &&
          !lobbyGuest.overflowX,
        JSON.stringify({ lobbyHost, lobbyGuest }),
      );

      // Verify GM-only Hype Sound output toggle & live TV-connection audio routing
      const gmToggleCount = await hypeHostPhone.page.locator('[aria-label="Hype sound output mode"]').count();
      const guestToggleCount = await hypeGuestPhone.page.locator('[aria-label="Hype sound output mode"]').count();
      report.check(
        "P2",
        "D1",
        "Hype sound output toggle (TV Only / TV + Phones) is visible to GM and hidden from non-GM guests",
        gmToggleCount === 1 && guestToggleCount === 0,
        JSON.stringify({ gmToggleCount, guestToggleCount }),
      );

      // Without TV connected -> reaction broadcasts audioTarget: "all"
      const rxBeforeTv = hypeTable.guests[0].reactions.length;
      hypeTable.host.send({ type: "room:react", reaction: "boom" });
      await hypeTable.guests[0].waitFor((c) => c.reactions.length > rxBeforeTv, 3000);
      const reactNoTv = hypeTable.guests[0].reactions[hypeTable.guests[0].reactions.length - 1];

      // Connect TV Stage -> default tv_only routes audioTarget: "stage"; GM toggling TV + Phones routes "all"
      const hypeStage = await openStage(browser, tracker, {
        roomCode: hypeTable.roomCode,
        theme: "riso",
        label: "shell-hype-stage",
        bag,
      });
      await hypeTable.host.waitFor((c) => c.room?.stageConnected === true, 5000);
      await sleep(250);
      const rxTvOnly = hypeTable.guests[0].reactions.length;
      hypeTable.host.send({ type: "room:react", reaction: "ehee" });
      await hypeTable.guests[0].waitFor((c) => c.reactions.length > rxTvOnly, 3000);
      const reactTvOnly = hypeTable.guests[0].reactions[hypeTable.guests[0].reactions.length - 1];

      await hypeHostPhone.page.getByRole("button", { name: "TV + Phones" }).click();
      await hypeTable.host.waitFor((c) => c.room?.reactionAudioMode === "all_devices", 4000);
      const rxAllDev = hypeTable.guests[0].reactions.length;
      hypeTable.host.send({ type: "room:react", reaction: "win" });
      await hypeTable.guests[0].waitFor((c) => c.reactions.length > rxAllDev, 3000);
      const reactAllDev = hypeTable.guests[0].reactions[hypeTable.guests[0].reactions.length - 1];

      report.check(
        "P2",
        "D5",
        "Reaction audioTarget routes all (no TV) -> stage (TV connected, TV Only) -> all (GM toggles TV + Phones)",
        reactNoTv?.audioTarget === "all" &&
          reactTvOnly?.audioTarget === "stage" &&
          reactAllDev?.audioTarget === "all",
        JSON.stringify({
          noTv: reactNoTv?.audioTarget,
          tvOnly: reactTvOnly?.audioTarget,
          allDev: reactAllDev?.audioTarget,
        }),
      );
      await hypeStage.ctx.close();

      hypeTable.host.send({ type: "room:start_game", gameId: "trivia", config: { questionCount: 1 } });
      await hypeTable.host.waitPhase("intro", 5000);
      await sleep(400);
      const inGameHost = await measureReactions(hypeHostPhone.page);
      const inGameGuest = await measureReactions(hypeGuestPhone.page);
      report.check(
        "P2",
        "D5",
        "In-game Hype bar renders all 12 reaction buttons consistently without hidden horizontal overflow (GM + guest)",
        inGameHost.count === 12 &&
          inGameHost.visibleInViewportX === 12 &&
          !inGameHost.overflowX &&
          inGameGuest.count === 12 &&
          inGameGuest.visibleInViewportX === 12 &&
          !inGameGuest.overflowX,
        JSON.stringify({ inGameHost, inGameGuest }),
      );

      await hypeHostPhone.ctx.close();
      await hypeGuestPhone.ctx.close();
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
