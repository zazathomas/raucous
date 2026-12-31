/**
 * Suite: resilience (Systemic Cross-Game Invariant & Edge-Case Suite: R1–R7, H1)
 *
 * Designed to permanently catch systemic bug classes across ALL registered games
 * (auto-discovered via GET /api/games, including future games) without needing
 * repeated exploratory LLM scans:
 *
 *   - R1 Single-item custom pack isolation: pack-bearing games must never leak
 *        unselected `builtin-*` items or overwrite `packTitles` when a 1-item
 *        custom pack recycles across multiple rounds (or table-only filter).
 *   - R2 Scoreless / abandoned game integrity: finishing or early-committing a
 *        0-point game across EVERY discovered game must award 0 session points,
 *        0 wins/winStreak, and VictoryCeremony (Phone + TV) must never display
 *        "CO-WINNER" or "TIED AT THE TOP!" at 0 pts.
 *   - R3 Playing <-> Moderating GM mid-round churn & anti-peek: flipping GM mode
 *        mid-game across EVERY discovered game must never crash, soft-lock, or
 *        let a GM peek moderator secrets and flip back to score the same round.
 *   - R4 Ghost-team podium vs. session parity: across EVERY `supportsTeams: true`
 *        game, kicking all members of a team must never leave a 0-member squad
 *        crowned #1 / winner on leaderboard, podium, or session standings.
 *   - R5 Pause contract & post-resume recovery: kicking/dropping a participant
 *        while paused must never bypass `paused: true`, and resuming must never
 *        stall on a deleted ghost turn holder.
 *   - R6 Transient reload & active role removal resilience: reloading the last
 *        unlocked/un-voted phone must not instantly forfeit the round or lock an
 *        untouched phantom needle; removing active actors/clue-givers/imposters/
 *        duelists mid-turn must never soft-lock, promote a crewmate mid-vote, or
 *        render an empty reveal board.
 *   - R7 Double-tap & cross-card race idempotency: rapid double-taps on Skip /
 *        primary submit controls advance at most once with zero error toasts,
 *        and stale card-sequence races never burn the next card.
 */
import { sleep } from "../lib/config.mjs";
import { FixtureTracker, listPacks } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "resilience",
  description:
    "Registry-driven systemic resilience scans: 1-item custom pack isolation (R1), 0-score podium/session integrity (R2), GM mode churn & anti-peek (R3), ghost-team parity (R4), pause+churn recovery (R5), reload/role-removal resilience (R6), double-tap & cross-card races (R7), intro/Co-GM anti-peek & host re-deal collapse (R8), moderating Co-GM team exclusion & finalized-phase churn stability (R9), in-engine rematch session commit & degenerate round guards (R10)",
  rules: ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "H1"],
};

async function returnToLobby(host, all) {
  if (host.activeGame !== null) {
    host.send({ type: "room:end_game", returnToLobby: true, commitScores: false });
    await Promise.all(
      all.filter((c) => !c.closed).map((c) => c.waitFor((x) => x.activeGame === null, 5000).catch(() => {})),
    );
    await sleep(100);
  }
}

/**
 * Generic phase-advancer for pack-bearing games so R1 can walk Round 1 -> Round 2+
 * without per-game boilerplate where common GM advance actions apply.
 */
async function tryAdvanceOneRound(gameId, host, players) {
  const sendSafe = (client, action) => {
    try {
      if (!client.closed) client.action(action);
    } catch {
      // ignore
    }
  };
  for (let step = 0; step < 12; step += 1) {
    const view = host.view;
    if (!view || host.isFinished) return;
    const phase = view.phase;
    const roundOf = (v) =>
      v?.roundNumber ??
      v?.questionIndex ??
      v?.turnNumber ??
      v?.riddleNumber ??
      v?.exchangeNumber ??
      v?.currentStepIndex ??
      0;
    const prevRound = roundOf(view);

    if (gameId === "imposter") {
      if (phase === "roles") {
        for (const p of players) sendSafe(p, { type: "ack_role" });
      } else if (phase === "clue_circle" || phase === "voting" || phase === "reveal") {
        sendSafe(host, { type: "gm_next", expectedPhase: phase });
      }
    } else if (gameId === "debate") {
      if (phase === "stance") {
        for (const p of players) sendSafe(p, { type: "pick_stance", stance: "agree" });
      } else {
        sendSafe(host, { type: "gm_next", expectedPhase: phase });
      }
    } else if (gameId === "nawho") {
      sendSafe(host, { type: "gm_next", expectedPhase: phase });
    } else if (gameId === "doordrink") {
      if (phase === "card_active") {
        const spot = players.find((p) => p.self?.participantId === view.spotlightParticipantId) || host;
        sendSafe(spot, { type: "resolve_card", choice: "shot" });
        sendSafe(host, { type: "gm_resolve_card", choice: "shot" });
      } else {
        sendSafe(host, { type: "gm_next", expectedPhase: phase });
      }
    } else if (gameId === "banter") {
      sendSafe(host, { type: "gm_next", expectedPhase: phase });
    } else if (gameId === "wavelength") {
      if (phase === "clue") {
        sendSafe(host, { type: "gm_force_reveal" });
      } else if (phase === "reveal") {
        sendSafe(host, { type: "next_round", expectedPhase: "reveal" });
      } else {
        sendSafe(host, { type: "next_round" });
      }
    } else if (gameId === "charades") {
      if (phase === "ready") {
        sendSafe(host, { type: "actor_ready" });
      } else if (phase === "acting") {
        sendSafe(host, { type: "end_turn" });
      } else {
        sendSafe(host, { type: "gm_next", expectedPhase: phase });
      }
    } else if (gameId === "taboo") {
      if (phase === "intro") {
        sendSafe(host, { type: "start_game" });
      } else if (phase === "handoff") {
        sendSafe(host, { type: "start_turn" });
      } else if (phase === "turn") {
        sendSafe(host, { type: "end_turn" });
      } else {
        sendSafe(host, { type: "next_turn", expectedPhase: phase });
      }
    } else if (gameId === "trivia") {
      sendSafe(host, { type: "gm_next", expectedPhase: phase });
    } else if (gameId === "riddles") {
      if (phase === "intro") {
        sendSafe(host, { type: "gm_start" });
      } else if (phase === "answering") {
        sendSafe(host, { type: "gm_reveal" });
      } else if (phase === "reveal") {
        sendSafe(host, { type: "gm_next", expectedPhase: "reveal" });
      }
    } else if (gameId === "lastpeek") {
      if (phase === "briefing") {
        sendSafe(host, { type: "gm_start" });
      } else if (phase === "aiming") {
        sendSafe(host, { type: "gm_force_fire" });
      } else if (phase === "reveal") {
        sendSafe(host, { type: "gm_next_exchange" });
      }
    } else if (gameId === "doodledrift") {
      if (phase === "briefing") {
        sendSafe(host, { type: "gm_start" });
      } else if (
        phase === "draw" ||
        phase === "interpret" ||
        phase === "redraw" ||
        phase === "identify"
      ) {
        sendSafe(host, { type: "gm_advance_step" });
      } else {
        sendSafe(host, { type: "gm_skip_to_podium" });
      }
    } else {
      // Generic fallback for any future game
      sendSafe(host, { type: "gm_next", expectedPhase: phase });
    }

    await sleep(180);
    const nextView = host.view;
    const nextRound = roundOf(nextView);
    if (nextRound > prevRound) return;
  }
}

function collectBuiltinIdLeaks(view, gameId) {
  const json = JSON.stringify(view || {});
  const re = new RegExp(`builtin-${gameId}-[a-z0-9_-]+`, "gi");
  return [...new Set(json.match(re) || [])];
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    const manifests = await discoverGames();
    const adapters = await loadAdapters();
    const allPacks = await listPacks();
    const packGameIds = new Set(allPacks.map((p) => p.gameId));
    browser = await launchBrowser();

    /* ================================================================== */
    /* R1: Single-item Custom Pack Isolation (Registry-Driven)            */
    /* ================================================================== */
    {
      const r1Table = await setupRoomTable(tracker, {
        tag: "R1",
        roomName: "QA Resilience R1 Pack Table",
        names: ["R1Host", "R1P2", "R1P3", "R1P4"],
        stage: false,
      });
      const { host, all } = r1Table;

      for (const m of manifests) {
        if (!packGameIds.has(m.id)) continue;
        // NPAT packs define category columns (minimum 3-4), not a 1-item prompt deck.
        if (m.id === "npat") continue;
        const adapter = adapters.get(m.id);
        const rawItems = typeof adapter?.stressItems === "function" ? adapter.stressItems({}) : adapter?.stressItems;
        if (!Array.isArray(rawItems) || rawItems.length === 0) continue;

        const itemsToUse =
          m.id === "banter" && rawItems.length >= 2
            ? [structuredClone(rawItems[0]), structuredClone(rawItems[1])]
            : [structuredClone(rawItems[0])];
        itemsToUse.forEach((item, idx) => {
          item.id = `r1-only-${m.id}-${idx + 1}`;
        });
        const customTitle = `R1 Single ${m.id}`;
        const customPack = await tracker.createPack({
          gameId: m.id,
          title: customTitle,
          description: "Single-item custom pack isolation test fixture",
          category: "R1 Isolation",
          items: itemsToUse,
        });

        const cfg = { packIds: [customPack.id] };
        if (["debate", "imposter", "banter"].includes(m.id)) cfg.roundCount = 3;
        if (m.id === "nawho") cfg.roundCount = 5;
        if (m.id === "doordrink") {
          cfg.roundCount = 6;
          cfg.turnSeconds = 0;
          cfg.includeTableCards = false;
        }
        if (m.id === "wavelength") cfg.totalRounds = 3;
        if (m.id === "trivia") {
          cfg.questionCount = 3;
          cfg.subcategories = [];
        }
        if (m.id === "riddles") cfg.riddleCount = 3;
        if (m.id === "charades") cfg.turnsPerPlayer = 1;
        if (m.id === "taboo") cfg.roundsPerTeam = 1;
        if (m.id === "lastpeek") {
          cfg.exchangeCount = 4;
          cfg.useRoomTeams = false;
        }
        if (m.id === "doodledrift") {
          cfg.useRoomTeams = false;
          cfg.autoAdvancePremiere = false;
        }

        host.send({ type: "room:start_game", gameId: m.id, config: cfg });
        const started = await host.waitFor((c) => c.activeGame?.gameId === m.id, 5000).catch(() => false);
        report.check("P2", "R1", `[${m.id}] 1-item custom pack starts cleanly`, started);
        if (!started) continue;

        const r1Leaks = collectBuiltinIdLeaks(host.view, m.id);
        await tryAdvanceOneRound(m.id, host, all);
        await sleep(160);
        const r2Leaks = collectBuiltinIdLeaks(host.view, m.id);
        const leaks = [...new Set([...r1Leaks, ...r2Leaks])];
        const titles = host.view?.packTitles;
        const titlesOk = !Array.isArray(titles) || titles.every((t) => t === customTitle);

        report.check(
          "P2",
          "R1",
          `[${m.id}] 1-item custom pack never leaks unselected built-in items across rounds`,
          leaks.length === 0 && titlesOk,
          `leaks=${JSON.stringify(leaks)} packTitles=${JSON.stringify(titles)} phase=${host.view?.phase}`,
        );

        await returnToLobby(host, all);
      }

      // Extra R1 check: table-only custom pack in doordrink with includeTableCards=false
      if (packGameIds.has("doordrink")) {
        const tblPack = await tracker.createPack({
          gameId: "doordrink",
          title: "R1 Table Only DD",
          description: "Table-only custom pack filter resilience fixture",
          category: "R1 Isolation",
          items: [
            { id: "r1-dd-tbl-1", type: "table", prompt: "R1 table-only sentinel prompt", shots: 1, category: "R1", spice: "chill" },
          ],
        });
        host.send({
          type: "room:start_game",
          gameId: "doordrink",
          config: { packIds: [tblPack.id], roundCount: 6, turnSeconds: 0, includeTableCards: false },
        });
        await host.waitFor((c) => c.activeGame?.gameId === "doordrink", 5000);
        host.action({ type: "gm_next", expectedPhase: "intro" });
        await sleep(200);
        const leaks = collectBuiltinIdLeaks(host.view, "doordrink");
        report.check(
          "P2",
          "R1",
          "[doordrink] table-only custom pack with includeTableCards=false retains custom pack instead of leaking built-in",
          leaks.length === 0 && Array.isArray(host.view?.packTitles) && host.view.packTitles.includes("R1 Table Only DD"),
          `leaks=${JSON.stringify(leaks)} packTitles=${JSON.stringify(host.view?.packTitles)}`,
        );
        await returnToLobby(host, all);
      }
    }

    /* ================================================================== */
    /* R2: Scoreless / Abandoned Game Integrity (All Games + Browser TV)  */
    /* ================================================================== */
    {
      const r2Table = await setupRoomTable(tracker, {
        tag: "R2",
        roomName: "QA Resilience R2 ZeroScore",
        names: ["R2Host", "R2P2", "R2P3"],
        stage: true,
      });
      const { roomCode, seats, host, all } = r2Table;

      for (const m of manifests) {
        const beforePts = Object.fromEntries((host.sessionLeaderboard || []).map((e) => [e.participantId, e.sessionPoints]));
        const beforeWins = Object.fromEntries((host.sessionLeaderboard || []).map((e) => [e.participantId, e.wins]));
        host.send({ type: "room:start_game", gameId: m.id, config: {} });
        const started = await host.waitFor((c) => c.activeGame?.gameId === m.id, 5000).catch(() => false);
        if (!started) continue;
        host.send({ type: "room:end_game", returnToLobby: true, commitScores: true });
        await host.waitFor((c) => c.activeGame === null && c.room?.status === "lobby", 5000);
        await sleep(100);

        const anyFreePts = (host.sessionLeaderboard || []).some((e) => e.sessionPoints > (beforePts[e.participantId] ?? 0));
        const anyFreeWin = (host.sessionLeaderboard || []).some(
          (e) => e.wins > (beforeWins[e.participantId] ?? 0) || (e.winStreak ?? 0) > 0,
        );
        report.check(
          "P2",
          "R2",
          `[${m.id}] scoreless early commitScores=true awards 0 session points and 0 wins/winStreak`,
          !anyFreePts && !anyFreeWin,
          `anyFreePts=${anyFreePts} anyFreeWin=${anyFreeWin}`,
        );
      }

      // Live Playwright VictoryCeremony on Phone + TV for an all-zero finished game (Word Shake end_game from ready + Do or Drink 0-pt)
      const r2Phone = await openPhone(browser, tracker, {
        path: `/room/${roomCode}`,
        session: seats[0],
        theme: "riso",
        label: "resilience-r2-phone",
        bag,
      });
      const r2Tv = await openStage(browser, tracker, {
        roomCode,
        theme: "clubhouse",
        label: "resilience-r2-tv",
        bag,
      });
      await r2Phone.page.waitForSelector("text=At the Table", { timeout: 10000 });

      host.send({ type: "room:start_game", gameId: "wordshake", config: { roundCount: 1 } });
      await host.waitFor((c) => c.activeGame?.gameId === "wordshake", 5000);
      host.action({ type: "end_game" });
      await host.waitFor((c) => c.isFinished === true, 5000);
      await sleep(450);

      const phoneText = await r2Phone.page.evaluate(() => document.body.innerText);
      const tvText = await r2Tv.page.evaluate(() => document.body.innerText);
      const badCeremony = /TIED AT THE TOP|CO-WINNER|\bWINNER\b/i;
      const phoneNoScore = /NO POINTS SCORED/i.test(phoneText) && !badCeremony.test(phoneText);
      const tvNoScore = /NO POINTS SCORED/i.test(tvText) && !badCeremony.test(tvText);
      const wsZeroSession = (host.sessionLeaderboard || []).every((e) => e.sessionPoints === 0 && e.wins === 0);

      report.check(
        "P2",
        "R2",
        "Scoreless VictoryCeremony renders NO POINTS SCORED (never TIED AT THE TOP / CO-WINNER) on Phone + TV with 0 session pts",
        phoneNoScore && tvNoScore && wsZeroSession,
        `phoneNoScore=${phoneNoScore} tvNoScore=${tvNoScore} wsZeroSession=${wsZeroSession}`,
      );

      await returnToLobby(host, all);
      await r2Phone.ctx.close().catch(() => {});
      await r2Tv.ctx.close().catch(() => {});
    }

    /* ================================================================== */
    /* R3: Playing <-> Moderating GM Mid-Round Churn & Anti-Peek          */
    /* ================================================================== */
    {
      const r3Table = await setupRoomTable(tracker, {
        tag: "R3",
        roomName: "QA Resilience R3 GM Churn",
        names: ["R3Host", "R3P2", "R3P3", "R3P4"],
        stage: true,
      });
      const { roomCode, seats, host, all } = r3Table;
      const r3Phone = await openPhone(browser, tracker, {
        path: `/room/${roomCode}`,
        session: seats[0],
        theme: "clubhouse",
        label: "resilience-r3-phone",
        bag,
      });
      const r3Tv = await openStage(browser, tracker, {
        roomCode,
        theme: "riso",
        label: "resilience-r3-tv",
        bag,
      });
      await r3Phone.page.waitForSelector("text=At the Table", { timeout: 10000 });

      for (const m of manifests) {
        host.send({
          type: "room:start_game",
          gameId: m.id,
          config:
            m.id === "lastpeek"
              ? { exchangeCount: 4, aimSeconds: 20 }
              : m.id === "doodledrift"
                ? { drawSeconds: 60, autoAdvancePremiere: false }
                : {},
        });
        const started = await host.waitFor((c) => c.activeGame?.gameId === m.id, 5000).catch(() => false);
        if (!started) continue;
        // Advance out of intro if needed
        if (
          host.view?.phase === "intro" ||
          ((m.id === "lastpeek" || m.id === "doodledrift") && host.view?.phase === "briefing")
        ) {
          host.action({
            type:
              m.id === "riddles" || m.id === "lastpeek" || m.id === "doodledrift"
                ? "gm_start"
                : m.id === "taboo"
                  ? "start_game"
                  : "gm_next",
          });
          await sleep(180);
        }
        const errMark = host.errors.length;
        host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
        await host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
        await sleep(120);
        host.send({ type: "room:set_gm_mode", gmMode: "playing" });
        await host.waitFor((c) => c.self?.gmMode === "playing", 4000);
        await sleep(120);

        const newErrors = host.errors.slice(errMark);
        const brokenReady =
          (host.view?.phase === "ready" && (host.view?.currentActor === null || host.view?.currentActorId === null)) ||
          (host.view?.phase === "handoff" && host.view?.activeClueGiver === null);

        report.check(
          "P2",
          "R3",
          `[${m.id}] Playing -> Moderating -> Playing mid-game stays healthy with zero errors or null-actor dead-ends`,
          newErrors.length === 0 && !brokenReady && host.activeGame !== null,
          `errors=${JSON.stringify(newErrors)} phase=${host.view?.phase} brokenReady=${brokenReady}`,
        );
        await returnToLobby(host, all);
      }

      // Specific R3 anti-peek check: Riddles FFA GM peeks answer as Moderating -> switches back -> cannot win that riddle
      host.send({
        type: "room:start_game",
        gameId: "riddles",
        config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 45 },
      });
      await host.waitFor((c) => c.activeGame?.gameId === "riddles", 5000);
      host.action({ type: "gm_start" });
      await host.waitPhase("answering", 4000);
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await host.waitFor((c) => c.self?.gmMode === "moderating" && Boolean(c.view?.moderatorSecret?.answer), 4000);
      const peekedAnswer = host.view.moderatorSecret.answer;
      host.send({ type: "room:set_gm_mode", gmMode: "playing" });
      await host.waitFor((c) => c.self?.gmMode === "playing", 4000);
      const errBefore = host.errors.length;
      host.action({ type: "submit_answer", text: peekedAnswer });
      await sleep(250);
      report.check(
        "P2",
        "R3",
        "[riddles] FFA GM who peeked answer via Moderating is blocked from answering the same riddle after flipping back to Playing",
        host.view?.phase === "answering" && host.view?.canAnswerNow === false && host.errors.length > errBefore,
        `phase=${host.view?.phase} canAnswerNow=${host.view?.canAnswerNow} errs=${JSON.stringify(host.errors.slice(errBefore))}`,
      );
      await returnToLobby(host, all);

      // Specific R3 anti-peek + non-ghost check: Word Shake solo GM switches playing->moderating->playing mid-round
      host.send({ type: "room:start_game", gameId: "wordshake", config: { mode: "solo", roundCount: 2, roundSeconds: 60 } });
      await host.waitFor((c) => c.activeGame?.gameId === "wordshake", 5000);
      host.action({ type: "gm_start_round" });
      await host.waitPhase("playing", 4000);
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      host.send({ type: "room:set_gm_mode", gmMode: "playing" });
      await host.waitFor((c) => c.self?.gmMode === "playing", 4000);
      report.check(
        "P2",
        "R3",
        "[wordshake] GM who viewed live moderatorSpoiler in a round cannot submit words in that same round after flipping back",
        host.view?.canSubmit === false,
        `canSubmit=${host.view?.canSubmit}`,
      );
      await returnToLobby(host, all);

      await r3Phone.ctx.close().catch(() => {});
      await r3Tv.ctx.close().catch(() => {});
    }

    /* ================================================================== */
    /* R4: Ghost-Team Podium vs. Session Parity (All supportsTeams games) */
    /* ================================================================== */
    {
      const teamManifests = manifests.filter((m) => m.supportsTeams === true);
      for (const m of teamManifests) {
        const r4Table = await setupRoomTable(tracker, {
          tag: `T${m.id.slice(0, 2).toUpperCase()}`,
          roomName: `QA R4 Teams ${m.id}`,
          names: ["T4Host", "T4P2", "T4P3", "T4P4"],
          stage: false,
        });
        const { host, guests: [p2, p3, p4] } = r4Table;
        // Enable Room Teams first to discover canonical team IDs, then put Host+P2 on Alpha and P3+P4 on Beta Ghost
        host.send({
          type: "room:update_teams",
          enabled: true,
          teamCount: 2,
          teamNames: ["Alpha Squad", "Beta Ghost"],
        });
        await host.waitFor((c) => c.room?.roomTeams?.enabled === true && c.room?.roomTeams?.teams?.length === 2, 4000);
        const [teamAlpha, teamBeta] = host.room.roomTeams.teams;
        host.send({
          type: "room:update_teams",
          enabled: true,
          teamCount: 2,
          teamNames: ["Alpha Squad", "Beta Ghost"],
          assignments: {
            [host.self.participantId]: teamAlpha.id,
            [p2.self.participantId]: teamAlpha.id,
            [p3.self.participantId]: teamBeta.id,
            [p4.self.participantId]: teamBeta.id,
          },
        });
        await host.waitFor(
          (c) =>
            c.room?.roomTeams?.teams?.[1]?.memberIds?.includes(p3.self.participantId) &&
            c.room?.roomTeams?.teams?.[1]?.memberIds?.includes(p4.self.participantId) &&
            c.room?.roomTeams?.teams?.[1]?.memberIds?.length === 2,
          4000,
        );

        const cfg = { mode: "teams", useRoomTeams: true };
        if (m.id === "trivia") cfg.questionCount = 2;
        if (m.id === "wavelength") cfg.totalRounds = 2;
        if (m.id === "wordshake") cfg.roundCount = 2;
        if (m.id === "riddles") cfg.riddleCount = 3;
        if (m.id === "debate") cfg.roundCount = 1;
        if (m.id === "charades") cfg.turnsPerPlayer = 1;
        if (m.id === "taboo") cfg.roundsPerTeam = 1;
        if (m.id === "lastpeek") {
          cfg.exchangeCount = 4;
          cfg.aimSeconds = 10;
        }
        if (m.id === "doodledrift") {
          cfg.drawSeconds = 12;
          cfg.interpretSeconds = 8;
          cfg.identifySeconds = 6;
          cfg.autoAdvancePremiere = false;
        }

        host.send({ type: "room:start_game", gameId: m.id, config: cfg });
        const started = await host.waitFor((c) => c.activeGame?.gameId === m.id, 5000).catch(() => false);
        if (!started) continue;

        // If trivia, score Beta Ghost on Q1 so it would historically become a ghost champion after both members are kicked
        if (m.id === "trivia") {
          host.action({ type: "gm_next", expectedPhase: "intro" });
          await host.waitPhase("question", 4000);
          host.action({ type: "gm_next", expectedPhase: "question" });
          await host.waitPhase("reveal", 4000);
          const beta = (host.view?.teams || []).find((t) => /Beta Ghost/i.test(t.name));
          if (beta) host.action({ type: "gm_override_answer", teamId: beta.id, isCorrect: true });
          await sleep(180);
        }

        // Kick ALL members of Beta Ghost
        host.send({ type: "room:kick_participant", targetParticipantId: p3.self.participantId });
        host.send({ type: "room:kick_participant", targetParticipantId: p4.self.participantId });
        await p3.waitFor((c) => c.closed, 4000);
        await p4.waitFor((c) => c.closed, 4000);
        await sleep(220);

        const lbEntries = host.leaderboard?.entries || [];
        const ghostRankedFirst = lbEntries.some(
          (e) => /Beta Ghost/i.test(e.teamName || e.label || "") && e.rank === 1,
        );
        report.check(
          "P2",
          "R4",
          `[${m.id}] kicking all members of a squad never leaves that 0-member ghost team ranked #1`,
          !ghostRankedFirst,
          `entries=${JSON.stringify(lbEntries.map((e) => ({ label: e.teamName || e.label, rank: e.rank, score: e.score })))}`,
        );
      }
    }

    /* ================================================================== */
    /* R5: Pause Contract & Post-Resume Recovery Under Participant Churn  */
    /* ================================================================== */
    {
      // R5a: Na Who paused voting + kick last un-voted player must stay paused
      const nwTable = await setupRoomTable(tracker, {
        tag: "R5N",
        roomName: "QA R5 NaWho Pause",
        names: ["R5NH", "R5N2", "R5N3", "R5N4"],
        stage: false,
      });
      const { host: nh, guests: [n2, n3, n4] } = nwTable;
      nh.send({
        type: "room:start_game",
        gameId: "nawho",
        config: { roundCount: 5, voteSeconds: 45, defendSeconds: 0 },
      });
      await nh.waitFor((c) => c.activeGame?.gameId === "nawho", 5000);
      if (nh.view?.phase === "intro") nh.action({ type: "gm_next", expectedPhase: "intro" });
      await nh.waitPhase("voting", 4000);
      nh.action({ type: "cast_vote", targetId: n2.self.participantId });
      n2.action({ type: "cast_vote", targetId: n3.self.participantId });
      n3.action({ type: "cast_vote", targetId: n2.self.participantId });
      await sleep(200);
      nh.action({ type: "gm_pause_toggle" });
      await nh.waitFor((c) => c.view?.paused === true, 4000);
      nh.send({ type: "room:kick_participant", targetParticipantId: n4.self.participantId });
      await n4.waitFor((c) => c.closed, 4000);
      await sleep(300);
      const stayedPaused = nh.view?.phase === "voting" && nh.view?.paused === true;
      nh.action({ type: "gm_pause_toggle" });
      const closedOnResume = await nh.waitPhase("reveal", 4000).then(() => true).catch(() => false);
      report.check(
        "P2",
        "R5",
        "[nawho] paused voting does not force-close on kick of last un-voted player, and closes cleanly on resume",
        stayedPaused && closedOnResume,
        `stayedPaused=${stayedPaused} closedOnResume=${closedOnResume} phase=${nh.view?.phase}`,
      );

      // R5b: Riddles paused turn_based + kick active turn holder + resume must not stall on ghost holder
      const rdTable = await setupRoomTable(tracker, {
        tag: "R5R",
        roomName: "QA R5 Riddles Pause",
        names: ["R5RH", "R5R2", "R5R3"],
        stage: false,
      });
      const { host: rh, guests: [r2, r3] } = rdTable;
      rh.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await rh.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      rh.send({
        type: "room:start_game",
        gameId: "riddles",
        config: { mode: "turn_based", riddleCount: 3, turnSeconds: 45, stealSeconds: 15 },
      });
      await rh.waitFor((c) => c.activeGame?.gameId === "riddles", 5000);
      rh.action({ type: "gm_start" });
      await rh.waitPhase("answering", 4000);
      const holderId = rh.view?.turnHolder?.participantId;
      const survivor = holderId === r2.self.participantId ? r3 : r2;
      rh.action({ type: "gm_pause_toggle" });
      await rh.waitFor((c) => c.view?.paused === true, 4000);
      rh.send({ type: "room:kick_participant", targetParticipantId: holderId });
      await sleep(300);
      rh.action({ type: "gm_pause_toggle" });
      await rh.waitFor((c) => c.view?.paused === false, 4000);
      await sleep(250);
      const recoveredHolder = rh.view?.turnHolder?.participantId !== holderId && (survivor.view?.canAnswerNow === true || rh.view?.phase === "reveal");
      report.check(
        "P2",
        "R5",
        "[riddles] pause -> kick active turn holder -> resume immediately hands off to survivor instead of stalling on ghost holder",
        recoveredHolder,
        `oldHolder=${holderId} newHolder=${rh.view?.turnHolder?.participantId} survivorCanAnswer=${survivor.view?.canAnswerNow} phase=${rh.view?.phase}`,
      );
    }

    /* ================================================================== */
    /* R6: Transient Reload & Active Role Removal Resilience              */
    /* ================================================================== */
    {
      // R6a: NPAT reload of last unlocked writer does NOT end writing early
      const npTable = await setupRoomTable(tracker, {
        tag: "R6N",
        roomName: "QA R6 NPAT Reload",
        names: ["R6NH", "R6N2"],
        stage: false,
      });
      const { roomCode, seats, host: nph, guests: [np2] } = npTable;
      const np2Phone = await openPhone(browser, tracker, {
        path: `/room/${roomCode}`,
        session: seats[1],
        theme: "clubhouse",
        label: "resilience-r6-npat",
        bag,
      });
      nph.send({ type: "room:start_game", gameId: "npat", config: { roundCount: 3, writeSeconds: 60 } });
      await nph.waitFor((c) => c.activeGame?.gameId === "npat", 5000);
      nph.action({ type: "advance_phase", expectedPhase: "intro" });
      await nph.waitPhase("letter_spin", 4000);
      nph.action({ type: "advance_phase", expectedPhase: "letter_spin" });
      await nph.waitPhase("writing", 6000);
      const catId = nph.view.categories[0].id;
      const letter = nph.view.roundLetter;
      nph.action({ type: "lock_in", answers: { [catId]: `${letter}lpha` } });
      await sleep(200);
      // Close np2's extra WS handle so page.reload truly drops np2 momentarily
      np2.close();
      await sleep(150);
      await np2Phone.page.reload({ waitUntil: "domcontentloaded" });
      await sleep(700);
      report.check(
        "P2",
        "R6",
        "[npat] transient reload of the last unlocked writer does NOT instantly forfeit writing phase",
        nph.view?.phase === "writing",
        `phase=${nph.view?.phase}`,
      );
      await np2Phone.ctx.close().catch(() => {});

      // R6b: Charades last-turn ready actor removal never leaves phase=ready with currentActorId=null
      const chTable = await setupRoomTable(tracker, {
        tag: "R6C",
        roomName: "QA R6 Charades Ready",
        names: ["R6CH", "R6C2"],
        stage: false,
      });
      const { host: chh, guests: [ch2] } = chTable;
      chh.send({ type: "room:start_game", gameId: "charades", config: { mode: "solo", turnsPerPlayer: 1, turnDurationSec: 30 } });
      await chh.waitPhase("ready", 5000);
      const firstActor = chh.view?.currentActor?.id === ch2.self.participantId ? ch2 : chh;
      firstActor.action({ type: "actor_ready" });
      await chh.waitPhase("acting", 4000);
      chh.action({ type: "gm_next", expectedPhase: "acting" });
      await chh.waitPhase("turn_summary", 4000);
      chh.action({ type: "gm_next", expectedPhase: "turn_summary" });
      await chh.waitPhase("ready", 4000);
      const lastActorId = chh.view?.currentActor?.id;
      if (lastActorId === ch2.self.participantId) {
        chh.send({ type: "room:kick_participant", targetParticipantId: ch2.self.participantId });
        await ch2.waitFor((c) => c.closed, 4000);
      } else {
        chh.send({ type: "room:set_gm_mode", gmMode: "moderating" });
        await chh.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      }
      await sleep(250);
      report.check(
        "P2",
        "R6",
        "[charades] removing last-turn scheduled actor in ready never leaves currentActor=null soft-lock",
        chh.isFinished === true || (chh.view?.phase === "ready" && Boolean(chh.view?.currentActor?.id)),
        `phase=${chh.view?.phase} currentActor=${JSON.stringify(chh.view?.currentActor)} isFinished=${chh.isFinished}`,
      );

      // R6c: Banter kicking both duelists mid-voting skips voided clash (never empty reveal board)
      const bnTable = await setupRoomTable(tracker, {
        tag: "R6B",
        roomName: "QA R6 Banter Void",
        names: ["R6BH", "R6B2", "R6B3", "R6B4", "R6B5"],
        stage: false,
      });
      const { host: bnh, guests: [bn2, bn3, bn4, bn5] } = bnTable;
      bnh.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await bnh.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      bnh.send({
        type: "room:start_game",
        gameId: "banter",
        config: { matchupMode: "duels", roundCount: 2, writeSeconds: 35, voteSeconds: 20 },
      });
      await bnh.waitFor((c) => c.activeGame?.gameId === "banter", 5000);
      if (bnh.view?.phase === "intro") bnh.action({ type: "gm_next", expectedPhase: "intro" });
      await bnh.waitPhase("writing", 5000);
      for (const p of [bn2, bn3, bn4, bn5]) {
        const promptId = p.view?.writing?.prompts?.[0]?.id;
        if (promptId) p.action({ type: "submit_caption", promptId, text: `Caption by ${p.label}` });
      }
      await bnh.waitPhase("voting", 5000);
      const clashAuthors = bnh.view?.voting?.authorIds || [];
      for (const aid of clashAuthors) {
        bnh.send({ type: "room:kick_participant", targetParticipantId: aid });
      }
      await sleep(350);
      const emptyReveal =
        bnh.view?.phase === "matchup_reveal" &&
        (!Array.isArray(bnh.view?.matchupReveal?.entries) || bnh.view.matchupReveal.entries.length === 0);
      report.check(
        "P2",
        "R6",
        "[banter] kicking both contestants of a duel mid-voting skips voided clash instead of showing empty reveal board",
        !emptyReveal,
        `phase=${bnh.view?.phase} revealEntries=${bnh.view?.matchupReveal?.entries?.length ?? "n/a"}`,
      );

      // R6b: Taboo last-turn solo clue-giver removed during handoff must finish cleanly (never P1 soft-lock)
      const tbTable = await setupRoomTable(tracker, {
        tag: "R6T",
        roomName: "QA R6 Taboo Handoff",
        names: ["R6TH", "R6T2", "R6T3", "R6T4"],
        stage: false,
      });
      const { host: tbh, guests: [tb2, tb3, tb4] } = tbTable;
      tbh.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Squad One", "Squad Solo"],
      });
      await tbh.waitFor((c) => c.room?.roomTeams?.enabled === true && c.room?.roomTeams?.teams?.length === 2, 4000);
      const [tbTeam1, tbTeam2] = tbh.room.roomTeams.teams;
      tbh.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Squad One", "Squad Solo"],
        assignments: {
          [tbh.self.participantId]: tbTeam1.id,
          [tb2.self.participantId]: tbTeam1.id,
          [tb3.self.participantId]: tbTeam1.id,
          [tb4.self.participantId]: tbTeam2.id,
        },
      });
      await tbh.waitFor((c) => c.room?.roomTeams?.teams?.[1]?.memberIds?.length === 1, 4000);
      tbh.send({ type: "room:start_game", gameId: "taboo", config: { useRoomTeams: true, roundsPerTeam: 1 } });
      await tbh.waitFor((c) => c.activeGame?.gameId === "taboo", 5000);
      tbh.action({ type: "start_game" });
      await tbh.waitPhase("handoff", 4000);
      // Finish turn 1 to reach handoff for Squad Solo (tb4)
      tbh.action({ type: "start_turn" });
      await tbh.waitPhase("turn", 4000);
      tbh.action({ type: "end_turn" });
      await tbh.waitPhase("turn_summary", 4000);
      tbh.action({ type: "next_turn", expectedPhase: "turn_summary" });
      await tbh.waitPhase("handoff", 4000);
      // Kick sole member tb4 during handoff
      tbh.send({ type: "room:kick_participant", targetParticipantId: tb4.self.participantId });
      await tb4.waitFor((c) => c.closed, 4000);
      await sleep(300);
      const tabooRecovered = tbh.isFinished === true || (tbh.view?.phase === "handoff" && tbh.view?.activeClueGiver !== null);
      report.check(
        "P1",
        "R6",
        "[taboo] kicking last-scheduled team's sole clue-giver in handoff finishes cleanly instead of soft-locking",
        tabooRecovered,
        `phase=${tbh.view?.phase} isFinished=${tbh.isFinished} activeClueGiver=${JSON.stringify(tbh.view?.activeClueGiver)}`,
      );

      // R6c: Imposter mid-vote kick of sole imposter never promotes a crewmate mid-vote
      const imTable = await setupRoomTable(tracker, {
        tag: "R6I",
        roomName: "QA R6 Imposter Kick",
        names: ["R6IH", "R6I2", "R6I3", "R6I4"],
        stage: false,
      });
      const { host: ih, all: imAll } = imTable;
      ih.send({
        type: "room:start_game",
        gameId: "imposter",
        config: { roundCount: 2, imposterCount: 1, discussionDurationSec: 45, voteDurationSec: 45, autoRevealOnAllVoted: false },
      });
      await ih.waitPhase("roles", 5000);
      for (let i = 0; i < 12; i += 1) {
        if (ih.view?.myRole !== "imposter") break;
        ih.action({ type: "gm_skip_round" });
        await sleep(350);
      }
      const realImp = imAll.find((c) => c.view?.myRole === "imposter");
      if (realImp && realImp !== ih) {
        const crewmates = imAll.filter((c) => c !== realImp);
        for (const c of imAll) c.action({ type: "ack_role" });
        await ih.waitPhase("clue_circle", 4000);
        ih.action({ type: "gm_next", expectedPhase: "clue_circle" });
        await ih.waitPhase("voting", 4000);
        crewmates[0].action({ type: "submit_vote", targetParticipantId: realImp.self.participantId });
        crewmates[1].action({ type: "submit_vote", targetParticipantId: realImp.self.participantId });
        await sleep(200);
        ih.send({ type: "room:kick_participant", targetParticipantId: realImp.self.participantId });
        await realImp.waitFor((c) => c.closed, 4000);
        await sleep(300);
        const promotedCrewmate = crewmates.some((c) => c.view?.myRole === "imposter");
        report.check(
          "P2",
          "R6",
          "[imposter] kicking sole Imposter mid-vote never silently promotes a crewmate to Imposter",
          !promotedCrewmate && ih.view?.phase === "reveal",
          `promotedCrewmate=${promotedCrewmate} phase=${ih.view?.phase} outcome=${ih.view?.reveal?.outcome}`,
        );
      }
    }

    /* ================================================================== */
    /* R7: Double-Tap & Cross-Card Race Idempotency                       */
    /* ================================================================== */
    {
      const r7Table = await setupRoomTable(tracker, {
        tag: "R7",
        roomName: "QA R7 DoubleTap",
        names: ["R7Host", "R7P2", "R7P3", "R7P4"],
        stage: false,
      });
      const { roomCode, seats, host, all } = r7Table;
      const r7Phone = await openPhone(browser, tracker, {
        path: `/room/${roomCode}`,
        session: seats[0],
        theme: "riso",
        label: "resilience-r7-phone",
        bag,
      });
      await r7Phone.page.waitForSelector("text=At the Table", { timeout: 10000 });

      // R7a: Trivia Skip real pointer double-tap skips at most 1 question
      host.send({ type: "room:start_game", gameId: "trivia", config: { questionCount: 5, autoAdvanceOnAllAnswered: false } });
      await host.waitFor((c) => c.activeGame?.gameId === "trivia", 5000);
      host.action({ type: "gm_next", expectedPhase: "intro" });
      await host.waitPhase("question", 4000);
      await sleep(500);
      const skipBtn = r7Phone.page.getByRole("button", { name: /^Skip$/i }).first();
      if (await skipBtn.count()) {
        await skipBtn.click();
        await skipBtn.click({ force: true }).catch(() => {});
        await sleep(350);
        report.check(
          "P2",
          "R7",
          "[trivia] rapid double-tap on Skip advances at most 1 question (0 -> 1, never 2)",
          host.view?.questionIndex === 1,
          `questionIndex=${host.view?.questionIndex} phase=${host.view?.phase}`,
        );
      }
      await returnToLobby(host, all);

      // R7b: Taboo same-sequence got_it + buzz_taboo race never burns the next card
      host.send({ type: "room:start_game", gameId: "taboo", config: { useRoomTeams: false, teamCount: 2, roundsPerTeam: 1 } });
      await host.waitFor((c) => c.activeGame?.gameId === "taboo", 5000);
      host.action({ type: "start_game" });
      await host.waitPhase("handoff", 4000);
      host.action({ type: "start_turn" });
      await host.waitPhase("turn", 4000);
      const clueGiver = all.find((c) => c.view?.role === "clue_giver");
      const buzzer = all.find((c) => c.view?.role === "buzzer_police");
      if (clueGiver && buzzer) {
        const seq = clueGiver.view?.cardSequence;
        clueGiver.action({ type: "got_it", expectedCardSequence: seq });
        buzzer.action({ type: "buzz_taboo", expectedCardSequence: seq });
        await sleep(300);
        const history = host.view?.turnHistory || [];
        report.check(
          "P2",
          "R7",
          "[taboo] same-sequence got_it + buzz_taboo race resolves only 1 card (never penalizes next unseen card)",
          history.length === 1,
          `turnHistory=${JSON.stringify(history)} seq=${seq}`,
        );
      }
      await returnToLobby(host, all);

      await r7Phone.ctx.close().catch(() => {});
    }

    /* ================================================================== */
    /* R8: Intro & Co-GM Demote Anti-Peek + Host Re-deal Collapse         */
    /* ================================================================== */
    {
      const r8Table = await setupRoomTable(tracker, {
        tag: "R8",
        roomName: "QA R8 AntiPeek",
        names: ["R8Host", "R8P2", "R8P3", "R8P4"],
        stage: false,
      });
      const { roomCode, seats, host, guests: [p2, p3], all } = r8Table;

      // R8a: Generic intro-phase secret check across ALL discovered games (moderating GM must not receive undealt secrets during intro)
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      for (const m of manifests) {
        host.send({ type: "room:start_game", gameId: m.id, config: {} });
        const started = await host.waitFor((c) => c.activeGame?.gameId === m.id, 5000).catch(() => false);
        if (!started) continue;
        if (host.view?.phase === "intro") {
          const introSecretLeak = Boolean(
            host.view?.moderatorSecret ||
              host.view?.moderatorSpoiler?.answer ||
              typeof host.view?.targetPos === "number",
          );
          report.check(
            "P2",
            "R8",
            `[${m.id}] intro phase never exposes undealt moderatorSecret/targetPos before round 1 starts`,
            !introSecretLeak,
            `phase=${host.view?.phase} hasModSecret=${Boolean(host.view?.moderatorSecret)} targetPos=${host.view?.targetPos}`,
          );
        }
        await returnToLobby(host, all);
      }

      // R8b: Wavelength moderating GM flip-to-Playing AND demoted Co-GM mid-guess both blocked from locking memorized target
      host.send({ type: "room:start_game", gameId: "wavelength", config: { mode: "solo", totalRounds: 2 } });
      await host.waitFor((c) => c.activeGame?.gameId === "wavelength", 5000);
      const wlTarget = host.view?.targetPos;
      const wlPsychic = all.find((c) => c.view?.viewerRole === "psychic");
      if (wlPsychic && typeof wlTarget === "number") {
        wlPsychic.action({ type: "submit_clue", clue: "R8Clue" });
        await host.waitPhase("guess", 4000);
        // Flip moderating Host to Playing mid-guess -> must be blocked from locking memorized target
        host.send({ type: "room:set_gm_mode", gmMode: "playing" });
        await host.waitFor((c) => c.self?.gmMode === "playing", 4000);
        const errBefore = host.errors.length;
        host.action({ type: "set_guess", position: wlTarget, locked: true });
        await sleep(250);
        report.check(
          "P1",
          "R8",
          "[wavelength] moderating GM switching to Playing mid-guess is blocked from locking memorized target",
          host.view?.canSetGuess === false && host.errors.length > errBefore,
          `canSetGuess=${host.view?.canSetGuess} errs=${JSON.stringify(host.errors.slice(errBefore))}`,
        );
      }
      await returnToLobby(host, all);

      // R8c: Trivia Co-GM moderating during question -> demoted mid-question blocked from answering that same question
      host.send({ type: "room:set_gm_mode", gmMode: "playing" });
      await host.waitFor((c) => c.self?.gmMode === "playing", 4000);
      host.send({ type: "room:start_game", gameId: "trivia", config: { questionCount: 2, autoAdvanceOnAllAnswered: false } });
      await host.waitFor((c) => c.activeGame?.gameId === "trivia", 5000);
      host.action({ type: "gm_next", expectedPhase: "intro" });
      await host.waitPhase("question", 4000);
      host.send({ type: "room:set_gm", targetParticipantId: p2.self.participantId, isGm: true });
      await p2.waitFor((c) => c.self?.isGm === true, 4000);
      p2.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await p2.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      host.send({ type: "room:set_gm", targetParticipantId: p2.self.participantId, isGm: false });
      await p2.waitFor((c) => c.self?.isGm === false, 4000);
      const p2ErrBefore = p2.errors.length;
      p2.action({ type: "submit_answer", optionIndex: 0, boolValue: true, textAnswer: "test" });
      await sleep(250);
      report.check(
        "P2",
        "R8",
        "[trivia] demoted moderating Co-GM is blocked from answering the same question they moderated",
        p2.view?.canAnswer === false && p2.errors.length > p2ErrBefore,
        `canAnswer=${p2.view?.canAnswer} errs=${JSON.stringify(p2.errors.slice(p2ErrBefore))}`,
      );
      await returnToLobby(host, all);

      // R8d: Imposter Host Secret Card collapses on Re-deal Word (dealVersion bump without roundNumber change)
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      const r8ModPhone = await openPhone(browser, tracker, {
        path: `/room/${roomCode}`,
        session: seats[0],
        theme: "riso",
        label: "resilience-r8-imposter-mod",
        bag,
      });
      host.send({ type: "room:start_game", gameId: "imposter", config: { roundCount: 2, imposterCount: 1 } });
      await host.waitPhase("roles", 5000);
      await sleep(350);
      const showBtn = r8ModPhone.page.getByRole("button", { name: /Show Host Secrets/i }).first();
      if (await showBtn.count()) {
        await showBtn.click();
        await sleep(200);
        const beforeExpanded = await r8ModPhone.page.getByRole("button", { name: /Hide Host Secrets/i }).count();
        host.action({ type: "gm_skip_round" });
        await sleep(450);
        const collapsedAfterRedeal = await r8ModPhone.page.getByRole("button", { name: /Show Host Secrets/i }).count();
        report.check(
          "P2",
          "R8",
          "[imposter] Host Secret Card auto-collapses across Re-deal Word (dealVersion bump)",
          beforeExpanded > 0 && collapsedAfterRedeal > 0,
          `beforeExpanded=${beforeExpanded} collapsedAfterRedeal=${collapsedAfterRedeal}`,
        );
      }
      await r8ModPhone.ctx.close().catch(() => {});
      await returnToLobby(host, all);
      void p3;
    }

    /* ================================================================== */
    /* R9: Moderating Co-GM Team Exclusion & Finalized-Phase Churn        */
    /* ================================================================== */
    {
      // R9a: Debate kicking just-finished speaker during verdict preserves verdict & GM advance button on live phone (no P1 soft-lock)
      const dbTable = await setupRoomTable(tracker, {
        tag: "R9D",
        roomName: "QA R9 Debate Verdict",
        names: ["R9DH", "R9D2", "R9D3"],
        stage: false,
      });
      const { roomCode: dbCode, seats: dbSeats, host: dbh, guests: [db2, db3], all: dbAll } = dbTable;
      const dbPhone = await openPhone(browser, tracker, {
        path: `/room/${dbCode}`,
        session: dbSeats[0],
        theme: "clubhouse",
        label: "resilience-r9-debate",
        bag,
      });
      await dbPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      dbh.send({
        type: "room:start_game",
        gameId: "debate",
        config: { mode: "solo", roundCount: 1, speakDurationSec: 0, judgeDurationSec: 20, autoAdvanceOnAllStances: true, autoAdvanceOnAllJudged: true },
      });
      await dbh.waitPhase("stance", 5000);
      for (const c of dbAll) c.action({ type: "pick_stance", stance: "agree" });
      await dbh.waitPhase("speaking", 4000);
      const spkId = dbh.view?.currentSpeaker?.speakerParticipantId;
      const spkClient = dbAll.find((c) => c.self?.participantId === spkId) || dbh;
      spkClient.action({ type: "finish_speaking" });
      await dbh.waitPhase("judging", 4000);
      for (const c of dbAll.filter((x) => x !== spkClient)) {
        c.action({ type: "submit_verdict", vote: "valid" });
      }
      await dbh.waitPhase("verdict", 4000);
      // Kick speaker if not host; else kick db2 and ensure verdict & advance button survive
      const victim = spkClient !== dbh ? spkClient : db2;
      dbh.send({ type: "room:kick_participant", targetParticipantId: victim.self.participantId });
      await victim.waitFor((c) => c.closed, 4000);
      await sleep(400);
      const hasAdvanceBtn =
        (await dbPhone.page.getByRole("button", { name: /Next Speaker|Round Recap|See Final Podium/i }).count()) > 0;
      report.check(
        "P1",
        "R9",
        "[debate] kicking speaker during verdict keeps verdict card intact and renders GM advance button (no UI soft-lock)",
        dbh.view?.verdict !== null && hasAdvanceBtn,
        `verdictNull=${dbh.view?.verdict === null} hasAdvanceBtn=${hasAdvanceBtn}`,
      );
      await dbPhone.ctx.close().catch(() => {});

      // R9b: Trivia switching scored player to moderating during reveal preserves option pick counts
      const trTable = await setupRoomTable(tracker, {
        tag: "R9T",
        roomName: "QA R9 Trivia Reveal",
        names: ["R9TH", "R9T2"],
        stage: false,
      });
      const { host: trh, guests: [tr2] } = trTable;
      const mcPack = await tracker.createPack({
        gameId: "trivia",
        title: "R9 Trivia MC",
        description: "R9 reveal mutation test",
        category: "R9",
        items: [
          { id: "r9-tr-1", type: "multiple_choice", prompt: "R9 MC?", options: ["Zero", "One", "Two", "Three"], correctIndex: 0, difficulty: "easy" },
        ],
      });
      trh.send({
        type: "room:start_game",
        gameId: "trivia",
        config: { packIds: [mcPack.id], subcategories: [], questionCount: 1, mode: "solo", autoAdvanceOnAllAnswered: false },
      });
      await trh.waitPhase("intro", 5000);
      trh.action({ type: "gm_next", expectedPhase: "intro" });
      await trh.waitPhase("question", 4000);
      tr2.action({ type: "submit_answer", optionIndex: 0 });
      trh.action({ type: "submit_answer", optionIndex: 1 });
      await sleep(150);
      trh.action({ type: "gm_next", expectedPhase: "question" });
      await trh.waitPhase("reveal", 4000);
      const countsBefore = [...(trh.view?.reveal?.optionCounts || [])];
      trh.send({ type: "room:set_gm", targetParticipantId: tr2.self.participantId, isGm: true });
      await tr2.waitFor((c) => c.self?.isGm === true, 4000);
      tr2.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await tr2.waitFor((c) => c.self?.gmMode === "moderating", 4000);
      await sleep(200);
      const countsAfter = [...(trh.view?.reveal?.optionCounts || [])];
      report.check(
        "P2",
        "R9",
        "[trivia] switching scored player to moderating during reveal preserves option distribution counts",
        JSON.stringify(countsBefore) === JSON.stringify(countsAfter) && countsAfter[0] === 1,
        `before=${JSON.stringify(countsBefore)} after=${JSON.stringify(countsAfter)}`,
      );

      // R9c: NPAT bare single-letter answer rejected + Cap!-struck answer stays 0 on voter socket drop
      const npTable = await setupRoomTable(tracker, {
        tag: "R9N",
        roomName: "QA R9 NPAT Review",
        names: ["R9NH", "R9N2", "R9N3"],
        stage: false,
      });
      const { host: nph, guests: [np2, np3] } = npTable;
      nph.send({ type: "room:start_game", gameId: "npat", config: { roundCount: 3, writeSeconds: 45, reviewSeconds: 45, allowGroupVeto: true } });
      await nph.waitPhase("intro", 5000);
      nph.action({ type: "advance_phase", expectedPhase: "intro" });
      await nph.waitPhase("letter_spin", 4000);
      nph.action({ type: "advance_phase", expectedPhase: "letter_spin" });
      await nph.waitPhase("writing", 6000);
      const cat0 = nph.view.categories[0].id;
      const cat1 = nph.view.categories[1].id;
      const L = nph.view.roundLetter;
      nph.action({ type: "lock_in", answers: { [cat0]: `${L}alpha`, [cat1]: L } });
      np2.action({ type: "lock_in", answers: { [cat0]: `${L}beta`, [cat1]: `${L}!!` } });
      np3.action({ type: "lock_in", answers: { [cat0]: `${L}gamma` } });
      await nph.waitPhase("review", 5000);
      const cat1Board = (nph.view?.reviewBoard?.categories || []).find((c) => c.categoryId === cat1);
      const singleLetterPts = (cat1Board?.answers || []).reduce((s, r) => s + (r.points || 0), 0);
      report.check(
        "P2",
        "R9",
        "[npat] bare single-letter and letter+punctuation answers score 0 pts",
        (cat1Board?.answers?.length ?? 0) >= 2 && singleLetterPts === 0,
        `answers=${cat1Board?.answers?.length ?? 0} singleLetterPts=${singleLetterPts}`,
      );
      // Flag & strike host's cat0 answer (2/2 strikes -> 0 pts), then drop np3's socket -> must stay struck (0 pts)
      np2.action({ type: "flag_answer", targetParticipantId: nph.self.participantId, categoryId: cat0 });
      await sleep(150);
      np3.action({ type: "vote_veto", targetParticipantId: nph.self.participantId, categoryId: cat0, vote: "strike" });
      await sleep(200);
      np3.close();
      await sleep(300);
      const cat0BoardAfter = (nph.view?.reviewBoard?.categories || []).find((c) => c.categoryId === cat0);
      const hostCat0Row = (cat0BoardAfter?.answers || []).find((r) => r.participantId === nph.self.participantId);
      report.check(
        "P2",
        "R9",
        "[npat] Cap!-struck answer stays struck (0 pts) when a supporting voter's socket drops during review",
        hostCat0Row?.struck === true && hostCat0Row?.points === 0,
        `row=${JSON.stringify(hostCat0Row)}`,
      );
    }

    /* ================================================================== */
    /* R10: In-Engine gm_rematch Session Commit & Degenerate Round Guards */
    /* ================================================================== */
    {
      // R10a: Banter All-In with 1 caption auto-reveals without stalling on lone author; zero-caption duel skips voting
      const bnTable = await setupRoomTable(tracker, {
        tag: "R10B",
        roomName: "QA R10 Banter",
        names: ["R10BH", "R10B2", "R10B3", "R10B4"],
        stage: false,
      });
      const { host: bnh, guests: [bn2, bn3, bn4] } = bnTable;
      bnh.send({ type: "room:start_game", gameId: "banter", config: { matchupMode: "all_in", roundCount: 2, writeSeconds: 35, voteSeconds: 20 } });
      await bnh.waitFor((c) => c.activeGame?.gameId === "banter", 5000);
      if (bnh.view?.phase === "intro") bnh.action({ type: "gm_next", expectedPhase: "intro" });
      await bnh.waitPhase("writing", 5000);
      const pId = bn2.view?.writing?.prompts?.[0]?.id;
      if (pId) bn2.action({ type: "submit_caption", promptId: pId, text: "Solo caption R10" });
      await sleep(150);
      bnh.action({ type: "gm_next", expectedPhase: "writing" });
      await bnh.waitPhase("voting", 4000);
      const capId = bnh.view?.voting?.captions?.find((c) => !c.isBlank)?.captionId;
      for (const voter of [bnh, bn3, bn4]) {
        if (capId) voter.action({ type: "vote_caption", captionId: capId });
      }
      const autoRevealed = await bnh.waitPhase("matchup_reveal", 3500).then(() => true).catch(() => false);
      report.check(
        "P2",
        "R10",
        "[banter] All-In with 1 submitted caption auto-reveals once other voters vote (does not stall on lone author)",
        autoRevealed && bn2.view?.canVote !== true,
        `autoRevealed=${autoRevealed} phase=${bnh.view?.phase}`,
      );
      await returnToLobby(bnh, [bnh, bn2, bn3, bn4]);

      // Zero-caption duel skips dead voting phase
      bnh.send({ type: "room:start_game", gameId: "banter", config: { matchupMode: "duels", roundCount: 2, writeSeconds: 35, voteSeconds: 20 } });
      await bnh.waitFor((c) => c.activeGame?.gameId === "banter", 5000);
      if (bnh.view?.phase === "intro") bnh.action({ type: "gm_next", expectedPhase: "intro" });
      await bnh.waitPhase("writing", 5000);
      bnh.action({ type: "gm_next", expectedPhase: "writing" });
      await sleep(300);
      report.check(
        "P2",
        "R10",
        "[banter] all-blank duel round skips dead voting timer straight to round_scores",
        bnh.view?.phase === "round_scores",
        `phase=${bnh.view?.phase}`,
      );
      await returnToLobby(bnh, [bnh, bn2, bn3, bn4]);

      // R10b: Word Shake in-engine gm_rematch resets RoomManager.resultCommitted so Game #2 commits to sessionLeaderboard!
      const wsTable = await setupRoomTable(tracker, {
        tag: "R10W",
        roomName: "QA R10 Rematch",
        names: ["R10WH", "R10W2"],
        stage: false,
      });
      const { host: wsh, guests: [ws2] } = wsTable;
      // Score Game #1 and Game #2 via Word Shake board words using the wordshake adapter's board solver or a 3-letter word scan
      const wsMod = adapters.get("wordshake");
      void wsMod;
      const findOneWord = (board) => {
        if (!Array.isArray(board) || board.length < 16) return null;
        const n = Math.round(Math.sqrt(board.length));
        const common = ["the", "and", "are", "for", "not", "but", "all", "can", "had", "her", "was", "one", "our", "out", "day", "get", "has", "him", "his", "how", "man", "new", "now", "old", "see", "two", "way", "who", "boy", "did", "its", "let", "put", "say", "she", "too", "use", "art", "ate", "bad", "bag", "bar", "bat", "bed", "bet", "big", "bit", "box", "bus", "car", "cat", "cup", "cut", "dad", "dog", "dot", "dry", "ear", "eat", "egg", "end", "eye", "far", "fat", "fed", "few", "fit", "fix", "fly", "fun", "gas", "god", "got", "gun", "hat", "hit", "hot", "ice", "ill", "job", "joy", "key", "kid", "lab", "lap", "law", "lay", "led", "leg", "lie", "lip", "log", "lot", "low", "mad", "map", "mat", "may", "men", "met", "mix", "mom", "mud", "net", "nod", "nor", "nut", "oak", "odd", "off", "oil", "ore", "owe", "owl", "own", "pad", "pan", "pat", "paw", "pay", "pea", "pen", "pet", "pie", "pig", "pin", "pit", "pod", "pop", "pot", "pro", "pub", "pun", "rag", "ram", "ran", "rap", "rat", "raw", "ray", "red", "rib", "rid", "rig", "rim", "rip", "rob", "rod", "rot", "row", "rub", "rug", "run", "rut", "sad", "sat", "saw", "sea", "set", "sew", "shy", "sin", "sip", "sir", "sit", "six", "ski", "sky", "sly", "sob", "sod", "son", "sop", "sot", "sow", "soy", "spa", "spy", "sty", "sub", "sue", "sum", "sun", "sup", "tab", "tad", "tag", "tan", "tap", "tar", "tat", "tax", "tea", "ten", "tin", "tip", "toe", "tog", "ton", "top", "tot", "tow", "toy", "try", "tub", "tug", "tun", "van", "vat", "vet", "vex", "via", "vie", "vow", "wad", "wag", "wan", "war", "was", "wax", "web", "wed", "wee", "wet", "who", "why", "wig", "win", "wit", "woe", "wok", "won", "woo", "wow", "yak", "yam", "yap", "yaw", "yea", "yen", "yep", "yes", "yet", "yew", "yin", "yip", "yok", "you", "yow", "zap", "zed", "zee", "zen", "zig", "zip", "zit", "zoo"];
        const set = new Set(common);
        const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
        let found = null;
        const dfs = (r, c, path, str) => {
          if (found) return;
          if (str.length === 3) {
            if (set.has(str)) found = { word: str, path: [...path] };
            return;
          }
          for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
            const idx = nr * n + nc;
            if (path.includes(idx)) continue;
            const tile = String(board[idx] || "").toLowerCase();
            if (str.length + tile.length <= 3) dfs(nr, nc, [...path, idx], str + tile);
          }
        };
        for (let r = 0; r < n && !found; r += 1) {
          for (let c = 0; c < n && !found; c += 1) {
            const idx = r * n + c;
            const tile = String(board[idx] || "").toLowerCase();
            if (tile.length <= 3) dfs(r, c, [idx], tile);
          }
        }
        return found;
      };
      wsh.send({ type: "room:start_game", gameId: "wordshake", config: { mode: "solo", roundCount: 1, roundSeconds: 60 } });
      await wsh.waitPhase("ready", 5000);
      wsh.action({ type: "gm_start_round" });
      await wsh.waitPhase("playing", 4000);
      const w1 = findOneWord(wsh.view?.board);
      if (w1) wsh.action({ type: "submit_word", word: w1.word, path: w1.path });
      await sleep(150);
      wsh.action({ type: "gm_end_round" });
      await wsh.waitPhase("round_reveal", 4000);
      wsh.action({ type: "gm_next", expectedPhase: "round_reveal" });
      await wsh.waitFor((c) => c.isFinished === true, 5000);
      await sleep(200);
      const g1Games = (wsh.sessionLeaderboard || []).find((e) => e.participantId === wsh.self.participantId)?.gamesPlayed ?? 0;
      // Trigger in-engine gm_rematch (Play Again)
      wsh.action({ type: "gm_rematch" });
      await wsh.waitPhase("ready", 5000);
      wsh.action({ type: "gm_start_round" });
      await wsh.waitPhase("playing", 4000);
      const w2 = findOneWord(wsh.view?.board);
      if (w2) ws2.action({ type: "submit_word", word: w2.word, path: w2.path });
      await sleep(150);
      wsh.action({ type: "gm_end_round" });
      await wsh.waitPhase("round_reveal", 4000);
      wsh.action({ type: "gm_next", expectedPhase: "round_reveal" });
      await wsh.waitFor((c) => c.isFinished === true, 5000);
      await sleep(250);
      const g2Host = (wsh.sessionLeaderboard || []).find((e) => e.participantId === wsh.self.participantId);
      const g2Guest = (wsh.sessionLeaderboard || []).find((e) => e.participantId === ws2.self.participantId);
      report.check(
        "P2",
        "R10",
        "[wordshake] in-engine gm_rematch ('Play Again') commits Game #2 to sessionLeaderboard (gamesPlayed=2, new winner streak=1)",
        g1Games === 1 && g2Host?.gamesPlayed === 2 && (w2 ? g2Guest?.winStreak === 1 : true),
        `g1Games=${g1Games} g2Host=${JSON.stringify(g2Host)} g2Guest=${JSON.stringify(g2Guest)} w1=${w1?.word} w2=${w2?.word}`,
      );
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
