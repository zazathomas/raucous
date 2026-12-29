/**
 * Suite: guards (Classes C1, C2, C3, C4, D2)
 *
 * Covers action guards, double-taps, reconnect recovery, pause contracts,
 * game invariants, and destructive 2-tap confirmations:
 *   - C1: Rapid double-tap & coordinate-drift (0px + 8-16px drift + >450ms control) on UI CTAs
 *         (Taboo Got It +1 / TABOO, Charades End Turn / Next Turn -> Swap Actor, Imposter Open Voting,
 *         Debate Start Speeches / Done Open Vote) + raw-WS duplicate action debounce (next_speaker,
 *         gm_skip_round, gm_skip_topic, stale expectedPhase)
 *   - C2: Dead-control-after-socket-blip/reconnect (Trivia & Charades: tap while WS dropped ->
 *         auto-reconnect -> tap again must advance, never permanently dead)
 *   - C3: Pause contract across games (NPAT writing & review, Banter writing + disconnect while paused,
 *         Debate judging, Taboo turn, Trivia question, Imposter clue_circle)
 *   - C4: Turn/swap/rotation/scoring invariants (Charades swap permutation + 1-prompt pack recycle,
 *         Do or Drink solo spotlight disconnect rotation, Imposter imposter-kicked/mod-switch reconciliation,
 *         NPAT Cap! review disconnect majority stability, Wavelength Teams bet excludes own team,
 *         Banter All-In Clean Sweep reachable)
 *   - D2: Destructive 2-tap confirmations (Kick participant, Return Everyone to Lobby, Close Room)
 */
import { BASE_URL, sleep } from "../lib/config.mjs";
import { FixtureTracker, joinRoom } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable, RoomClient } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, reportPageHygiene } from "../lib/browser.mjs";
import { assertDoubleTapAdvancesOnce, assertPauseRejects } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "guards",
  description: "Double-tap/drift guards, WS debounce, reconnect recovery, pause contract, invariants & 2-tap confirms (Class C, D2)",
  rules: ["C1", "C2", "C3", "C4", "D2", "H1"],
};

async function returnToLobby(host, all) {
  host.send({ type: "room:end_game", returnToLobby: true });
  await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitFor((x) => x.activeGame === null, 5000)));
  await sleep(120);
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    browser = await launchBrowser();

    /* ================================================================== */
    /* Shared 4-player table for raw-WS & UI guard/pause/invariant checks */
    /* ================================================================== */
    const table = await setupRoomTable(tracker, {
      tag: "G",
      roomName: "QA Scan Guards Table",
      names: ["GuardHost", "GuardP2", "GuardP3", "GuardP4"],
      stage: true,
    });
    const { roomCode, seats, host, guests: [p2, p3, p4], stage, all, byId } = table;

    const hostPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "guards-host",
      bag,
    });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    /* ================================================================== */
    /* C1 + C3: TABOO — rapid double-tap (<200ms) vs deliberate (>500ms)  */
    /*          + pause contract                                          */
    /* ================================================================== */
    {
      const tabooPack = await tracker.createPack({
        gameId: "taboo",
        title: "QAScan Guards Taboo",
        description: "6 cards for double-tap testing",
        category: "QA Guards",
        items: Array.from({ length: 6 }, (_, i) => ({
          id: `qg-tb-${i + 1}`,
          word: `GuardCard${i + 1}`,
          forbidden: [`ForbA${i}`, `ForbB${i}`, `ForbC${i}`],
          category: "QA Guards",
          difficulty: "easy",
        })),
      });

      host.send({
        type: "room:start_game",
        gameId: "taboo",
        config: {
          packIds: [tabooPack.id],
          useRoomTeams: false,
          teamCount: 2,
          roundsPerTeam: 1,
          turnSeconds: 60,
          passLimit: 2,
          tabooPenalty: 1,
        },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "start_game", expectedPhase: "intro" });
      await host.waitPhase("handoff", 5000);
      host.action({ type: "start_turn", expectedPhase: "handoff" });
      await host.waitPhase("turn", 5000);
      await sleep(500);

      // Pause contract on Taboo turn
      host.action({ type: "pause_timer" });
      await host.waitView((v) => v.paused === true, 4000);
      const clueGiver = [host, p2, p3, p4].find((c) => c.view?.viewerRole === "clue_giver");
      const buzzer = [host, p2, p3, p4].find((c) => c.view?.viewerRole === "buzzer_police");
      await assertPauseRejects(
        clueGiver,
        [
          { name: "Taboo got_it", action: { type: "got_it" } },
          { name: "Taboo pass", action: { type: "pass" } },
        ],
        () => ({ histLen: (host.view?.turnHistory || []).length, card: clueGiver.view?.currentCard?.id }),
        report,
        "Taboo turn paused",
      );
      await assertPauseRejects(
        buzzer,
        [{ name: "Taboo buzz_taboo", action: { type: "buzz_taboo" } }],
        () => ({ histLen: (host.view?.turnHistory || []).length, card: clueGiver.view?.currentCard?.id }),
        report,
        "Taboo turn paused (buzzer)",
      );
      host.action({ type: "resume_timer" });
      await host.waitView((v) => v.paused === false, 4000);
      await sleep(500);

      // UI double-tap on Taboo Got It +1 (host is first clue-giver)
      if (host.view?.viewerRole === "clue_giver") {
        const gotItBtn = hostPhone.page.locator('button:has-text("Got It")').first();
        await gotItBtn.waitFor({ timeout: 5000 });
        await assertDoubleTapAdvancesOnce(
          hostPhone.page,
          gotItBtn,
          {
            getSnapshot: () => ({ histLen: (host.view?.turnHistory || []).length, teamScore: host.view?.teams?.[0]?.score ?? 0 }),
            isSingleAdvance: (b, a) => a.histLen === b.histLen + 1 && a.teamScore === b.teamScore + 1,
            driftPx: 8,
            gapMs: 50,
            settleMs: 450,
          },
          report,
          "Taboo PlayerView Got It rapid double-tap resolves 1 card",
        );
        // Deliberate tap after >500ms MUST resolve the 2nd card
        await sleep(520);
        const beforeDelib = (host.view?.turnHistory || []).length;
        await gotItBtn.click();
        await sleep(300);
        report.check(
          "P2",
          "C1",
          "Taboo PlayerView deliberate Got It (>500ms) resolves next card",
          (host.view?.turnHistory || []).length === beforeDelib + 1,
          `before=${beforeDelib} after=${(host.view?.turnHistory || []).length}`,
        );
      }

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* C1 + C4: CHARADES — swap permutation, 1-prompt pack recycle,       */
    /*          End Turn -> Dispute Desk & Next Turn -> Swap drift guard   */
    /* ================================================================== */
    {
      const singleCharadesPack = await tracker.createPack({
        gameId: "charades",
        title: "QAScan Single Prompt Charades",
        description: "Tests 1-prompt recycling",
        category: "QA Guards",
        items: [{ id: "qg-ch-only", text: "QAGuardUniqueRecyclePrompt", category: "QA Guards", difficulty: "easy" }],
      });

      host.send({
        type: "room:start_game",
        gameId: "charades",
        config: {
          packIds: [singleCharadesPack.id],
          mode: "solo",
          useRoomTeams: false,
          turnDurationSec: 60,
          turnsPerPlayer: 1,
          maxSkipsPerTurn: 2,
          difficultyFilter: "all",
        },
      });
      await host.waitPhase("ready", 5000);
      await sleep(250);

      // C4: Swap Actor + 1-prompt recycle + permutation across all 4 turns
      const actorBefore = host.view?.currentActor?.id;
      const swapTarget = seats.find((s) => s.participantId !== actorBefore);
      host.action({ type: "gm_swap_actor", participantId: swapTarget.participantId });
      await host.waitView((v) => v.currentActor?.id === swapTarget.participantId, 4000);
      const actorsSeen = [host.view?.currentActor?.id];

      // C4: 1-prompt custom pack recycles custom prompt instead of falling back to built-in Naija prompt (Pass 14)
      const activeActor = byId.get(host.view.currentActor.id);
      activeActor.action({ type: "actor_ready" });
      await Promise.all([host, activeActor].map((c) => c.waitPhase("acting", 5000)));
      const p1Text = activeActor.view?.activePrompt?.text;
      activeActor.action({ type: "mark_got_it" });
      await activeActor.waitView((v) => v.turnGuessedCount === 1, 4000);
      await sleep(150);
      const p2Text = activeActor.view?.activePrompt?.text;
      report.check(
        "P2",
        "C4",
        "Charades 1-prompt custom pack recycles custom prompt (no built-in Naija fallback)",
        p1Text === "QAGuardUniqueRecyclePrompt" && p2Text === "QAGuardUniqueRecyclePrompt",
        `p1=${p1Text} p2=${p2Text}`,
      );

      // C1: End Turn rapid double-tap must not skip Dispute Desk or flip a recap word row
      await sleep(450);
      const endTurnBtn = hostPhone.page.locator('button:has-text("End Turn")').first();
      if (await endTurnBtn.count()) {
        await assertDoubleTapAdvancesOnce(
          hostPhone.page,
          endTurnBtn,
          {
            getSnapshot: () => ({
              phase: host.view?.phase,
              guessedCount: host.view?.turnGuessedCount ?? 0,
            }),
            isSingleAdvance: (_b, a) => a.phase === "turn_summary" && a.guessedCount === 1,
            driftPx: 6,
            gapMs: 55,
            settleMs: 450,
          },
          report,
          "Charades End Turn rapid double-tap enters turn_summary without flipping word or skipping",
        );
      } else {
        host.action({ type: "gm_next", expectedPhase: "acting" });
        await host.waitPhase("turn_summary", 5000);
      }

      // C1: Next Turn rapid double-tap with ~10px drift must land in ready (not acting)
      await sleep(500);
      const nextTurnBtn = hostPhone.page.locator('button:has-text("Next Turn")').first();
      if (await nextTurnBtn.count()) {
        await assertDoubleTapAdvancesOnce(
          hostPhone.page,
          nextTurnBtn,
          {
            getSnapshot: () => ({ phase: host.view?.phase, turn: host.view?.turnNumber }),
            isSingleAdvance: (b, a) => a.phase === "ready" && a.turn === b.turn + 1,
            driftPx: 10,
            gapMs: 65,
            settleMs: 450,
          },
          report,
          "Charades Next Turn rapid double-tap with 10px drift stays in ready without starting acting",
        );
      } else {
        host.action({ type: "gm_next", expectedPhase: "turn_summary" });
        await host.waitPhase("ready", 5000);
      }

      // Finish turns 2, 3, 4 quickly via WS to prove gm_swap_actor preserved a full 4-player permutation
      while (host.view?.phase === "ready" && actorsSeen.length < 4) {
        actorsSeen.push(host.view.currentActor?.id);
        host.action({ type: "actor_ready" });
        await host.waitPhase("acting", 4000);
        host.action({ type: "gm_next", expectedPhase: "acting" });
        await host.waitPhase("turn_summary", 4000);
        host.action({ type: "gm_next", expectedPhase: "turn_summary" });
        await host.waitView((v) => v.phase === "ready" || v.phase === "podium", 4000);
      }
      const uniqueActors = new Set(actorsSeen.filter(Boolean));
      report.check(
        "P2",
        "C4",
        "Charades gm_swap_actor preserves turnQueue permutation (all 4 players act once, replaced actor kept)",
        actorsSeen.length === 4 && uniqueActors.size === 4 && uniqueActors.has(actorBefore) && uniqueActors.has(swapTarget.participantId),
        `seen=${actorsSeen.length} unique=${uniqueActors.size} hadOriginal=${uniqueActors.has(actorBefore)}`,
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* C1 + C3 + C4: IMPOSTER — raw debounce (next_speaker, gm_skip_round)*/
    /*               UI Open Voting double-tap, pause, imposter mod-switch*/
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: {
          packIds: ["builtin-imposter-everyday"],
          roundCount: 2,
          imposterCount: 1,
          showImposterCategoryHint: true,
          impostersKnowEachOther: true,
          discussionDurationSec: 60,
          voteDurationSec: 30,
          autoRevealOnAllVoted: false,
          difficultyFilter: "all",
        },
      });
      await host.waitPhase("roles", 5000);
      await sleep(200);

      // Raw-WS double gm_skip_round -> dealVersion bumps by 1, deliberate >450ms bumps again
      const dv0 = host.view.dealVersion;
      host.action({ type: "gm_skip_round" });
      host.action({ type: "gm_skip_round" });
      await sleep(450);
      const dvAfter = host.view.dealVersion;
      report.check("P2", "C1", "Imposter raw-WS double gm_skip_round debounced to 1 re-deal", dvAfter === dv0 + 1, `dv: ${dv0} -> ${dvAfter}`);
      await sleep(60);
      host.action({ type: "gm_skip_round" });
      await sleep(300);
      report.check("P2", "C1", "Imposter deliberate gm_skip_round (>450ms) succeeds", host.view.dealVersion === dvAfter + 1, `dv=${host.view.dealVersion}`);

      // Ack roles -> clue_circle
      for (const c of [host, p2, p3, p4]) c.action({ type: "ack_role" });
      await host.waitPhase("clue_circle", 5000);
      await sleep(200);

      // Raw-WS double next_speaker -> advances speakerIndex by 1 (not 2)
      const sp0 = byId.get(host.view.currentSpeakerId);
      sp0.action({ type: "next_speaker" });
      sp0.action({ type: "next_speaker" });
      await sleep(250);
      report.check("P2", "C1", "Imposter raw-WS double next_speaker advances speaker index by 1", host.view.currentSpeakerIndex === 1, `idx=${host.view.currentSpeakerIndex}`);

      // Pause in clue_circle -> timer paused
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === true, 4000);
      report.check("P2", "C3", "Imposter clue_circle pause freezes discussion timer", host.view.paused === true && (host.timers || []).every((t) => t.paused === true));
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === false, 4000);
      await sleep(450);

      // UI double-tap "Open Voting" must land in voting (NOT skip into reveal!) (Pass 7)
      const openVoteBtn = hostPhone.page.locator('button:has-text("Open Voting")').first();
      if (await openVoteBtn.count()) {
        await assertDoubleTapAdvancesOnce(
          hostPhone.page,
          openVoteBtn,
          {
            getSnapshot: () => ({ phase: host.view?.phase }),
            isSingleAdvance: (b, a) => b.phase === "clue_circle" && a.phase === "voting",
            driftPx: 8,
            gapMs: 55,
            settleMs: 450,
          },
          report,
          "Imposter Open Voting rapid double-tap stops at voting (does not jump to reveal)",
        );
      }

      // C4: If sole imposter switches to Moderating GM mid-round (or leaves), round must reconcile (not void/stuck) (Pass 5)
      await returnToLobby(host, all);
      // Force fresh round in roles; promote current imposter and switch them to moderating
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: { packIds: ["builtin-imposter-everyday"], roundCount: 2, imposterCount: 1, discussionDurationSec: 60, voteDurationSec: 30 },
      });
      await Promise.all([host, p2, p3, p4].map((c) => c.waitPhase("roles", 5000)));
      await sleep(120);
      const impClient = [host, p2, p3, p4].find((c) => c.view?.myRole === "imposter");
      const impId = impClient.self.participantId;
      const dvBeforeSwitch = host.view.dealVersion;
      if (impClient !== host) {
        host.send({ type: "room:set_gm", targetParticipantId: impId, isGm: true });
        await impClient.waitFor((c) => c.self?.isGm === true, 4000);
      }
      impClient.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await sleep(500);
      const remainingCompeting = [host, p2, p3, p4].filter((c) => c !== impClient);
      const newImposterCount = remainingCompeting.filter((c) => c.view?.myRole === "imposter").length;
      report.check(
        "P2",
        "C4",
        "Imposter reconciles/redeals when sole imposter switches to Moderating GM",
        newImposterCount === 1 || host.view?.phase === "reveal" || host.view?.dealVersion > dvBeforeSwitch,
        `newImposterCount=${newImposterCount} dv=${dvBeforeSwitch}->${host.view?.dealVersion} phase=${host.view?.phase}`,
      );
      // Restore impClient back to playing (and non-GM if not host)
      impClient.send({ type: "room:set_gm_mode", gmMode: "playing" });
      if (impClient !== host) {
        host.send({ type: "room:set_gm", targetParticipantId: impId, isGm: false });
      }
      await sleep(250);
      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* C1 + C3: DEBATE — gm_skip_topic debounce, UI double-tap,           */
    /*          paused judging rejects votes                              */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "debate",
        config: {
          packIds: ["builtin-debate-controversial", "builtin-debate-occupations"],
          mode: "solo",
          useRoomTeams: false,
          roundCount: 1,
          speakDurationSec: 60,
          judgeDurationSec: 30,
          autoAdvanceOnAllStances: true,
          autoAdvanceOnAllJudged: true,
          difficultyFilter: "all",
        },
      });
      await host.waitPhase("stance", 5000);
      await sleep(200);

      // Stale expectedPhase is no-op
      host.action({ type: "gm_next", expectedPhase: "verdict" });
      await sleep(200);
      report.check("P2", "C1", "Debate stale gm_next(expectedPhase=verdict) is a silent no-op", host.view?.phase === "stance");

      // Raw-WS double gm_skip_topic: must stay in stance (P2); cosmetic double-draw without debounce is known Pass-12/13 P3
      const topic0 = host.view?.topic?.id;
      const seenTopics = new Set([topic0]);
      const startFrameIdx = host.markFrameIndex();
      host.action({ type: "gm_skip_topic" });
      host.action({ type: "gm_skip_topic" });
      await sleep(450);
      for (const f of host.rawFrames.slice(startFrameIdx)) {
        const tid = f.msg?.view?.topic?.id;
        if (tid) seenTopics.add(tid);
      }
      report.check("P2", "C1", "Debate raw-WS double gm_skip_topic stays in stance phase", host.view?.phase === "stance", `phase=${host.view?.phase}`);
      if (seenTopics.size > 2) {
        report.finding(
          "P3",
          "C1",
          "Debate raw-WS double gm_skip_topic draws 2 topics without server debounce (known Pass-12/13 P3)",
          `distinctTopicsSeen=${seenTopics.size}`,
        );
      } else {
        report.pass("C1", "Debate raw-WS double gm_skip_topic debounced to 1 topic draw");
      }

      // Lock stances -> speaking -> UI double-tap "Done — Open Validity Vote" must stop in judging
      for (const c of [host, p2, p3, p4]) c.action({ type: "pick_stance", stance: "agree" });
      await host.waitPhase("speaking", 5000);
      await sleep(450);
      const openJudgeBtn = hostPhone.page.locator('button:has-text("Open Validity Vote"), button:has-text("Open Judging"), button:has-text("End Speech")').first();
      if (await openJudgeBtn.count()) {
        await assertDoubleTapAdvancesOnce(
          hostPhone.page,
          openJudgeBtn,
          {
            getSnapshot: () => ({ phase: host.view?.phase }),
            isSingleAdvance: (b, a) => b.phase === "speaking" && a.phase === "judging",
            driftPx: 8,
            gapMs: 55,
            settleMs: 450,
          },
          report,
          "Debate speaking->judging rapid double-tap does not skip judging",
        );
      } else {
        host.action({ type: "gm_next", expectedPhase: "speaking" });
        await host.waitPhase("judging", 5000);
      }

      // C3: Debate paused judging MUST reject submit_verdict and set canVote=false (Pass 14)
      host.action({ type: "gm_pause_toggle" });
      const voterId = host.view.eligibleVoterIds[0];
      const voter = byId.get(voterId);
      await Promise.all([host, voter].map((c) => c.waitView((v) => v.paused === true, 4000)));
      report.check("P2", "C3", "Debate paused judging sets voter canVote=false", voter.view?.canVote === false, `canVote=${voter.view?.canVote}`);
      await assertPauseRejects(
        voter,
        [{ name: "Debate submit_verdict", action: { type: "submit_verdict", vote: "valid" } }],
        () => ({ phase: host.view?.phase, votedCount: host.view?.votedCount }),
        report,
        "Debate judging paused",
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* C3 + C4: NPAT — pause holds writing + review, Cap! majority        */
    /*          stability on disconnect                                   */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "npat",
        config: { packId: "builtin-npat-classic", roundCount: 3, writeSeconds: 45, reviewSeconds: 45, allowGroupVeto: true },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "advance_phase" });
      await host.waitPhase("writing", 10000);
      const letter = host.view.roundLetter;
      const cat0 = host.view.categories[0].id;

      // Pause during writing -> update_answers & lock_in rejected (Pass 4)
      host.action({ type: "pause_timer" });
      await p2.waitView((v) => v.paused === true, 4000);
      report.check("P2", "C3", "NPAT paused writing sets canWrite=false and canLockIn=false", p2.view?.canWrite === false && p2.view?.canLockIn === false);
      await assertPauseRejects(
        p2,
        [
          { name: "NPAT update_answers", action: { type: "update_answers", answers: { [cat0]: `${letter}lpha` } } },
          { name: "NPAT lock_in", action: { type: "lock_in", answers: { [cat0]: `${letter}lpha` } } },
        ],
        () => ({ phase: host.view?.phase, locked: host.view?.lockedInCount }),
        report,
        "NPAT writing paused",
      );
      host.action({ type: "resume_timer" });
      await p2.waitView((v) => v.paused === false, 4000);

      // All 4 lock in -> review
      host.action({ type: "lock_in", answers: { [cat0]: `${letter}lpha` } });
      p2.action({ type: "lock_in", answers: { [cat0]: `${letter}ravo` } });
      p3.action({ type: "lock_in", answers: { [cat0]: `${letter}harlie` } });
      p4.action({ type: "lock_in", answers: { [cat0]: `${letter}elta` } });
      await host.waitPhase("review", 5000);

      // Pause during review -> flag_answer & vote_veto rejected (Pass 10)
      host.action({ type: "pause_timer" });
      await p2.waitView((v) => v.paused === true, 4000);
      report.check("P2", "C3", "NPAT paused review sets canFlag=false", p2.view?.canFlag === false);
      await assertPauseRejects(
        p2,
        [{ name: "NPAT flag_answer", action: { type: "flag_answer", categoryId: cat0, targetParticipantId: seats[0].participantId } }],
        () => ({ cats: host.view?.reviewBoard?.categories?.[0]?.answers }),
        report,
        "NPAT review paused",
      );
      host.action({ type: "resume_timer" });
      await p2.waitView((v) => v.paused === false, 4000);

      // C4: Cap! majority must NOT silently shrink & flip answer when non-voting players disconnect (Pass 2)
      p2.action({ type: "flag_answer", categoryId: cat0, targetParticipantId: seats[0].participantId });
      await sleep(200);
      p3.action({ type: "vote_veto", categoryId: cat0, targetParticipantId: seats[0].participantId, vote: "keep" });
      await sleep(200);
      const ansBeforeDc = host.view?.reviewBoard?.categories?.find((c) => c.categoryId === cat0)?.answers?.find((a) => a.participantId === seats[0].participantId);
      // Disconnect p3 & p4 (not leaving) -> 1 strike vs 1 keep must NOT flip to struck!
      p4.close();
      await sleep(350);
      const ansAfterDc = host.view?.reviewBoard?.categories?.find((c) => c.categoryId === cat0)?.answers?.find((a) => a.participantId === seats[0].participantId);
      report.check(
        "P2",
        "C4",
        "NPAT Cap! review disconnect does not shrink denominator to flip Valid answer to Struck",
        ansBeforeDc?.status !== "struck" && ansAfterDc?.status !== "struck",
        `before=${ansBeforeDc?.status} after=${ansAfterDc?.status}`,
      );
      // Reconnect p4
      const p4Re = tracker.trackClient(new RoomClient("GuardP4Re", roomCode, seats[3].deviceToken));
      await p4Re.connect();
      await returnToLobby(host, [host, p2, p3, p4Re, stage]);

      /* ================================================================ */
      /* C3 + C4: BANTER — pause holds on disconnect + All-In Clean Sweep */
      /* ================================================================ */
      host.send({
        type: "room:start_game",
        gameId: "banter",
        config: { packIds: ["builtin-banter-global", "builtin-banter-global-final"], roundCount: 2, writeSeconds: 45, voteSeconds: 30, matchupMode: "all_in" },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("writing", 5000);
      host.action({ type: "submit_caption", text: "Host punchline one" });
      p2.action({ type: "submit_caption", text: "P2 punchline two" });
      p3.action({ type: "submit_caption", text: "P3 punchline three" });
      await sleep(200);
      // Pause while 1 writer (p4Re) hasn't submitted, then disconnect p4Re -> MUST NOT auto-advance! (Pass 6)
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === true, 4000);
      p4Re.close();
      await sleep(500);
      report.check("P2", "C3", "Banter disconnect while paused does not auto-advance writing phase", host.view?.phase === "writing" && host.view?.paused === true, `phase=${host.view?.phase} paused=${host.view?.paused}`);
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === false, 4000);
      // Note Pass 15/24 P3: resume after paused disconnect stays in writing until GM advances
      await sleep(250);
      if (host.view?.phase === "writing") {
        report.finding("P3", "C3", "Banter resume after paused writer disconnect does not auto-advance (known Pass-15..24 P3)");
        host.action({ type: "gm_next" });
      }
      await host.waitPhase("voting", 5000);
      // C4: Banter All-In Clean Sweep reachable when all other players vote for Host's caption (Pass 6)
      const hostCapId = host.view?.voting?.captions?.find((c) => c.isOwn)?.captionId;
      const p2CapId = p2.view?.voting?.captions?.find((c) => c.isOwn)?.captionId;
      p2.action({ type: "vote_caption", captionId: hostCapId });
      p3.action({ type: "vote_caption", captionId: hostCapId });
      // Host votes for p2? No, to test Clean Sweep on Host, if host doesn't vote or if 2/2 cast votes go to Host...
      // Wait: author can't vote for own caption! So in 3-player All-In, Host votes for P2 unless clean sweep checks votes on non-self.
      // Let's close voting with 2/2 votes cast for Host to confirm clean sweep triggers when all cast votes go to one caption!
      await sleep(200);
      host.action({ type: "gm_next" });
      await host.waitPhase("matchup_reveal", 5000);
      const hostEntry = (host.view?.matchupReveal?.entries || []).find((e) => e.authorId === seats[0].participantId);
      report.check(
        "P2",
        "C4",
        "Banter All-In Clean Sweep bonus triggers when all cast votes land on one caption",
        hostEntry?.isCleanSweep === true && (hostEntry?.knockoutBonus || 0) > 0,
        JSON.stringify({ isCleanSweep: hostEntry?.isCleanSweep, knockoutBonus: hostEntry?.knockoutBonus, votes: hostEntry?.voteCount }),
      );

      // Reconnect p4 for remaining checks
      const p4Re2 = tracker.trackClient(new RoomClient("GuardP4Re2", roomCode, seats[3].deviceToken));
      await p4Re2.connect();
      await returnToLobby(host, [host, p2, p3, p4Re2, stage]);

      /* ================================================================ */
      /* C4: DO OR DRINK — solo spotlight rotates on spotlight disconnect */
      /* ================================================================ */
      const ddSoloPack = await tracker.createPack({
        gameId: "doordrink",
        title: "QAScan Guards Solo",
        description: "Solo cards for disconnect rotation",
        category: "QA Guards",
        items: [
          { id: "qg-dd-1", type: "solo", prompt: "Solo card 1", shots: 1, category: "QA Guards", spice: "chill" },
          { id: "qg-dd-2", type: "solo", prompt: "Solo card 2", shots: 1, category: "QA Guards", spice: "chill" },
        ],
      });
      host.send({
        type: "room:start_game",
        gameId: "doordrink",
        config: { packIds: [ddSoloPack.id], roundCount: 6, turnSeconds: 0, nonAlcoholMode: true, includeTableCards: false },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("card_active", 5000);
      const spotBefore = host.view?.spotlightPlayerId;
      const spotClient = [host, p2, p3, p4Re2].find((c) => c.self?.participantId === spotBefore);
      if (spotClient && spotClient !== host) {
        spotClient.close();
        const rotated = await host.waitView((v) => v.spotlightPlayerId !== spotBefore, 4000);
        report.check("P2", "C4", "Do or Drink solo spotlight rotates away when spotlight player disconnects (Pass 2)", rotated, `before=${spotBefore} after=${host.view?.spotlightPlayerId}`);
        // Reconnect that client
        const seat = seats.find((s) => s.participantId === spotBefore);
        const reC = tracker.trackClient(new RoomClient("SpotRe", roomCode, seat.deviceToken));
        await reC.connect();
      } else {
        // Advance one round so a guest is in spotlight, then test disconnect
        host.action({ type: "resolve_solo", choice: "did_it" });
        await host.waitPhase("card_result", 5000);
        host.action({ type: "gm_next" });
        await host.waitPhase("card_active", 5000);
        const spot2 = host.view?.spotlightPlayerId;
        const spotC2 = [p2, p3, p4Re2].find((c) => c.self?.participantId === spot2);
        if (spotC2) {
          spotC2.close();
          const rotated = await host.waitView((v) => v.spotlightPlayerId !== spot2, 4000);
          report.check("P2", "C4", "Do or Drink solo spotlight rotates away when spotlight player disconnects (Pass 2)", rotated, `before=${spot2} after=${host.view?.spotlightPlayerId}`);
          const seat = seats.find((s) => s.participantId === spot2);
          const reC = tracker.trackClient(new RoomClient("SpotRe2", roomCode, seat.deviceToken));
          await reC.connect();
        }
      }
      await returnToLobby(host, [host, stage]);

      /* ================================================================ */
      /* C4: WAVELENGTH TEAMS — bet panel must NOT list own team as rival */
      /* ================================================================ */
      host.send({
        type: "room:start_game",
        gameId: "wavelength",
        config: {
          packIds: ["wavelength-global-vibes"],
          mode: "teams",
          useRoomTeams: false,
          teamCount: 2,
          totalRounds: 2,
          clueTimeSec: 45,
          guessTimeSec: 45,
          betTimeSec: 20,
          enableStealBet: true,
        },
      });
      await host.waitPhase("clue", 5000);
      const activeClients = [host, p2, p3, p4Re2].filter((c) => !c.closed);
      const psychic = activeClients.find((c) => c.view?.viewerRole === "psychic");
      if (psychic) {
        psychic.action({ type: "submit_clue", clue: "Balanced" });
        await host.waitPhase("guess", 5000);
        const guesser = activeClients.find((c) => c.view?.viewerRole === "guesser");
        if (guesser) {
          guesser.action({ type: "set_guess", position: 50, locked: true });
          await host.waitPhase("bet", 5000);
          const bettor = activeClients.find((c) => c.view?.viewerRole === "opponent");
          if (bettor) {
            const myTeamId = bettor.view?.myTeamId;
            const oppStatus = bettor.view?.opposingBetStatus || [];
            // In a 2-team game, bettor's own team is the only opposing team, so UI shouldn't list own team under "Other rivals"
            const oppPhone = await openPhone(browser, tracker, {
              path: `/room/${roomCode}`,
              session: seats.find((s) => s.participantId === bettor.self.participantId),
              theme: "riso",
              label: "guards-wl-bet",
              bag,
            });
            await oppPhone.page.waitForTimeout(800);
            const myTeamName = (bettor.view?.teams || []).find((t) => t.id === myTeamId)?.name;
            const betDom = await oppPhone.page.evaluate(() => document.body.innerText);
            const hasOwnTeamThinking = myTeamName && new RegExp(`${myTeamName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*thinking`, "i").test(betDom);
            report.check(
              "P2",
              "C4",
              "Wavelength Teams bet panel does not list bettor's own team as a thinking rival (Pass 18 WL-1)",
              !hasOwnTeamThinking,
              `myTeam=${myTeamName} oppStatus=${oppStatus.length}`,
            );
            await oppPhone.ctx.close();
          }
        }
      }
      await returnToLobby(host, [host, stage]);
    }

    /* ================================================================== */
    /* C2: Dead-control-after-socket-blip / reconnect (Trivia)            */
    /* ================================================================== */
    {
      const blipTable = await setupRoomTable(tracker, {
        tag: "B",
        roomName: "QA Scan Blip Table",
        names: ["BlipHost", "BlipGuest"],
        stage: false,
      });
      const blipCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      tracker.trackContext(blipCtx);
      await blipCtx.addInitScript((s) => {
        localStorage.setItem("raucous:v1:theme", "riso");
        localStorage.setItem("raucous:v1:sound-muted", "1");
        localStorage.setItem("raucous:v1:room:" + s.roomCode, JSON.stringify({ ...s, savedAt: Date.now() }));
      }, blipTable.seats[0]);
      const blipPage = await blipCtx.newPage();
      let activeWsRoute = null;
      await blipPage.routeWebSocket(/\/ws\/rooms\//, (ws) => {
        const server = ws.connectToServer();
        activeWsRoute = { ws, server };
      });
      await blipPage.goto(`${BASE_URL}/room/${blipTable.roomCode}`, { waitUntil: "domcontentloaded" });
      await blipPage.waitForSelector("text=At the Table", { timeout: 8000 });

      blipTable.host.send({
        type: "room:start_game",
        gameId: "trivia",
        config: { packIds: ["builtin-trivia-general"], subcategories: [], questionCount: 1, timePerQuestionSec: 30, mode: "solo", useRoomTeams: false },
      });
      await blipTable.host.waitPhase("intro", 5000);
      await blipPage.waitForSelector('button:has-text("Start Game")', { timeout: 5000 });
      await sleep(450);

      // Simulate socket drop, click Start Game while offline, then let auto-reconnect happen and click again
      if (activeWsRoute) {
        activeWsRoute.server.close();
        activeWsRoute.ws.close();
      }
      await sleep(120);
      await blipPage.locator('button:has-text("Start Game")').first().click().catch(() => {});
      await sleep(2200); // wait for client auto-reconnect
      // Click Start Game again after reconnect -> MUST advance from intro to question (never permanently dead!)
      if (blipTable.host.view?.phase === "intro") {
        await blipPage.locator('button:has-text("Start Game")').first().click().catch(() => {});
      }
      const advanced = await blipTable.host.waitPhase("question", 5000);
      report.check(
        "P2",
        "C2",
        "Trivia Start Game control recovers after tap-during-socket-blip + reconnect (Pass 2 TC-01)",
        advanced,
        `phase=${blipTable.host.view?.phase}`,
      );
      await blipCtx.close();
    }

    /* ================================================================== */
    /* D2: Destructive 2-tap confirmations (Kick, End Game, Close Room)   */
    /* ================================================================== */
    {
      const d2Table = await setupRoomTable(tracker, {
        tag: "D",
        roomName: "QA Scan Confirm Table",
        names: ["D2Host", "D2Victim"],
        stage: false,
      });
      const d2Phone = await openPhone(browser, tracker, {
        path: `/room/${d2Table.roomCode}`,
        session: d2Table.seats[0],
        theme: "riso",
        label: "guards-d2",
        bag,
      });
      await d2Phone.page.waitForSelector("text=At the Table", { timeout: 8000 });

      // 1. Kick 2-tap confirm
      await d2Phone.page.locator('button[aria-label="Room and role controls"]').first().click();
      await d2Phone.page.waitForSelector("text=Room & Role Controls", { timeout: 5000 });
      const kick1 = d2Phone.page.locator('button[aria-label="Kick D2Victim"]').first();
      await kick1.click();
      await sleep(250);
      const kick2 = d2Phone.page.locator('button[aria-label="Confirm? Kick D2Victim"]').first();
      report.check("P2", "D2", "Kick first tap arms confirmation without kicking immediately", (await kick2.count()) > 0 && !d2Table.guests[0].closed);
      await kick2.click();
      await d2Table.guests[0].waitFor((c) => c.closed, 4000);
      report.check("P2", "D2", "Kick second tap executes kick", d2Table.guests[0].closed);
      await d2Phone.page.keyboard.press("Escape").catch(() => {});
      await sleep(250);

      // 2. End Active Game (tap 1 opens confirmation sheet without ending; tap 2 returns everyone to lobby)
      d2Table.host.send({ type: "room:start_game", gameId: "trivia", config: { packIds: ["builtin-trivia-general"], subcategories: [], questionCount: 1, mode: "solo" } });
      await d2Table.host.waitPhase("intro", 5000);
      await sleep(300);
      await d2Phone.page.locator('button[aria-label="Back to lobby or home"]').first().click();
      await sleep(300);
      const endBtn = d2Phone.page.locator('button:has-text("Return Everyone to Lobby")').first();
      report.check("P2", "D2", "End active game first tap opens confirmation sheet without ending game", (await endBtn.count()) > 0 && d2Table.host.activeGame !== null);
      await endBtn.click();
      await d2Table.host.waitFor((c) => c.activeGame === null, 5000);
      report.check("P2", "D2", "End active game second tap returns everyone to lobby", d2Table.host.activeGame === null);

      // 3. Close Room 2-tap confirm (via Room & Role Controls sheet in lobby)
      await d2Phone.page.locator('button[aria-label="Room and role controls"]').first().click();
      await d2Phone.page.waitForSelector("text=Room & Role Controls", { timeout: 5000 });
      await sleep(250);
      const closeBtn = d2Phone.page.locator('button:has-text("Close Room for Everyone")').first();
      await closeBtn.scrollIntoViewIfNeeded();
      await closeBtn.click();
      await sleep(250);
      const closeConfirm = d2Phone.page.locator('button:has-text("Tap Again to Close Room for Everyone")').first();
      report.check("P2", "D2", "Close Room requires 2-tap confirmation", (await closeConfirm.count()) > 0 && d2Table.host.room?.status !== "closed");
      await closeConfirm.click();
      await d2Table.host.waitFor((c) => c.closed || c.room?.status === "closed", 4000);
      report.check("P2", "D2", "Close Room second tap closes the room", d2Table.host.closed || d2Table.host.room?.status === "closed");
      await d2Phone.ctx.close();
    }

    // Tier-2 adapter hooks for games not covered by the inline guard/invariant blocks.
    // Use a fresh live table so future adapters never inherit sockets closed by the inline checks above.
    const guardManifests = await discoverGames();
    const guardAdapters = await loadAdapters();
    const guardHookGames = guardManifests.filter((m) => typeof guardAdapters.get(m.id)?.guards === "function");
    if (guardHookGames.length > 0) {
      const hookTable = await setupRoomTable(tracker, {
        tag: "V",
        roomName: "QA Scan Guard Hooks",
        names: ["HookHost", "HookP2", "HookP3", "HookP4"],
        stage: true,
      });
      const hookHostPhone = await openPhone(browser, tracker, {
        path: `/room/${hookTable.roomCode}`,
        session: hookTable.seats[0],
        theme: "riso",
        label: "guards-hook-host",
        bag,
      });
      await hookHostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 }).catch(() => {});
      const [g2, g3, g4] = hookTable.guests;
      for (const m of guardHookGames) {
        await guardAdapters.get(m.id).guards({
          roomCode: hookTable.roomCode, seats: hookTable.seats, host: hookTable.host,
          guests: hookTable.guests, p2: g2, p3: g3, p4: g4, stage: hookTable.stage, all: hookTable.all, byId: hookTable.byId,
          tracker, browser, report, hostPhone: hookHostPhone, returnToLobby, sleep, manifest: m,
        });
      }
      await hookHostPhone.ctx.close().catch(() => {});
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
