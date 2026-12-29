/**
 * Suite: secrets (Class B1)
 *
 * Raw-WS per-frame + live DOM secret-projection audit across all 10 games.
 * Every game is run in a table with:
 *   - Playing GM (must receive the exact same secret-stripped view as regular players)
 *   - Moderating Co-GM (must receive intended host spoilers/live tallies)
 *   - Regular Players (must never see unrevealed secrets)
 *   - Big Screen TV Stage (must never see private player cards, answers, or unrevealed votes)
 */
import { sleep, makeRoomCode } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable, RoomClient } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { assertNoSecretLeak } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "secrets",
  description: "Raw-WS per-frame & DOM secret-projection safety audit across registered games (inline 10 + adapter hooks) (Class B1)",
  rules: ["B1", "F1", "H1"],
};

async function returnToLobby(host, all) {
  host.send({ type: "room:end_game", returnToLobby: true });
  await Promise.all(all.map((c) => c.waitFor((x) => x.activeGame === null, 5000)));
  await sleep(120);
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    // 5 players: Host (Playing GM), ModGM (promoted Co-GM in Moderating mode), P2, P3, P4 + Stage
    const table = await setupRoomTable(tracker, {
      tag: "S",
      roomName: "QA Scan Secrets Table",
      names: ["PlayGM", "ModGM", "Alice", "Bola", "Chidi"],
      stage: true,
    });
    const { roomCode, seats, host, stage, all, byId, byName } = table;
    const modGm = byName.get("ModGM");
    const alice = byName.get("Alice");
    const bola = byName.get("Bola");
    const chidi = byName.get("Chidi");
    const modSeat = seats.find((s) => s.nickname === "ModGM");

    // Promote ModGM and switch ModGM to moderating mode
    host.send({ type: "room:set_gm", targetParticipantId: modSeat.participantId, isGm: true });
    await modGm.waitFor((c) => c.self?.isGm === true, 4000);
    modGm.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modGm.waitFor((c) => c.self?.gmMode === "moderating", 4000);
    await sleep(120);

    // Seed deterministic custom packs with unique sentinel strings so we can prove raw-frame absence
    const triviaSentinel = "QASECRET_TRIVIA_ANS_9871";
    const triviaExpl = "QASECRET_TRIVIA_EXPL_9872";
    const triviaPack = await tracker.createPack({
      gameId: "trivia",
      title: "QAScan Secrets Trivia",
      description: "Sentinel trivia pack",
      category: "QA Secrets",
      items: [
        {
          id: "qs-tr-1",
          type: "multiple_choice",
          prompt: "Sentinel trivia prompt?",
          options: ["OptionAlpha", triviaSentinel, "OptionGamma", "OptionDelta"],
          correctIndex: 1,
          explanation: triviaExpl,
          difficulty: "easy",
        },
        {
          id: "qs-tr-2",
          type: "open_text",
          prompt: "Sentinel open text prompt?",
          acceptedAnswers: ["QASECRET_OPENTEXT_4431"],
          explanation: "QASECRET_OPEN_EXPL_4432",
          difficulty: "easy",
        },
      ],
    });

    const charadesSentinel = "QASECRET_CHARADES_PROMPT_5510";
    const charadesPack = await tracker.createPack({
      gameId: "charades",
      title: "QAScan Secrets Charades",
      description: "Sentinel charades pack",
      category: "QA Secrets",
      items: [
        { id: "qs-ch-1", text: charadesSentinel, category: "QA Secrets", difficulty: "easy" },
        { id: "qs-ch-2", text: "QASECRET_CHARADES_PROMPT_5511", category: "QA Secrets", difficulty: "easy" },
      ],
    });

    const imposterSentinel = "QASECRET_IMPOSTER_WORD_6610";
    const imposterPack = await tracker.createPack({
      gameId: "imposter",
      title: "QAScan Secrets Imposter",
      description: "Sentinel imposter pack",
      category: "QA Secrets",
      items: [
        { id: "qs-im-1", word: imposterSentinel, category: "QA Secrets", difficulty: "easy", hint: "SentinelHint" },
        { id: "qs-im-2", word: "QASECRET_IMPOSTER_WORD_6611", category: "QA Secrets", difficulty: "easy", hint: "SentinelHint2" },
      ],
    });

    const tabooWord = "QASECRET_TABOO_WORD_7710";
    const tabooForb = ["QASECRET_FORB_A", "QASECRET_FORB_B", "QASECRET_FORB_C"];
    const tabooPack = await tracker.createPack({
      gameId: "taboo",
      title: "QAScan Secrets Taboo",
      description: "Sentinel taboo pack",
      category: "QA Secrets",
      items: [
        { id: "qs-tb-1", word: tabooWord, forbidden: tabooForb, category: "QA Secrets", difficulty: "easy" },
        { id: "qs-tb-2", word: "QASECRET_TABOO_WORD_7711", forbidden: ["QFORB1", "QFORB2", "QFORB3"], category: "QA Secrets", difficulty: "easy" },
      ],
    });

    const ddTablePack = await tracker.createPack({
      gameId: "doordrink",
      title: "QAScan Secrets DoOrDrink",
      description: "Sentinel table card pack",
      category: "QA Secrets",
      items: [
        { id: "qs-dd-1", type: "table", prompt: "Sentinel table prompt one for secrecy check", shots: 1, category: "QA Secrets", spice: "chill" },
        { id: "qs-dd-2", type: "table", prompt: "Sentinel table prompt two for secrecy check", shots: 1, category: "QA Secrets", spice: "chill" },
      ],
    });

    // Launch browser for live DOM checks on Playing GM phone & TV stage
    browser = await launchBrowser();
    const gmPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "secrets-playing-gm",
      bag,
    });
    const tvPage = await openStage(browser, tracker, {
      roomCode,
      theme: "riso",
      label: "secrets-stage",
      bag,
    });
    await gmPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    /* ================================================================== */
    /* 1. TRIVIA                                                          */
    /* ================================================================== */
    {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.send({
        type: "room:start_game",
        gameId: "trivia",
        config: {
          packIds: [triviaPack.id],
          subcategories: [],
          questionCount: 2,
          timePerQuestionSec: 30,
          mode: "solo",
          useRoomTeams: false,
          shuffleQuestions: false,
          autoAdvanceOnAllAnswered: false,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      host.action({ type: "gm_next" });
      await Promise.all(all.map((c) => c.waitPhase("question", 6000)));
      alice.action({ type: "submit_answer", optionIndex: 0 });
      await modGm.waitView((v) => Object.keys(v.moderatorSubmissions || {}).length >= 1, 4000);
      await sleep(250);

      for (const viewer of [host, alice, bola, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["intro", "question"],
            forbiddenKeys: ["correctIndex", "correctBool", "acceptedAnswers", "explanation", "moderatorSubmissions"],
            forbiddenSubstrings: [triviaExpl],
            customCheck: (v) => (v.reveal?.playerResults ? "reveal.playerResults leaked pre-reveal" : null),
          },
          report,
          `Trivia pre-reveal [${viewer.label}]`,
        );
      }
      // Moderating GM MUST receive answer key & live submissions
      report.check(
        "P2",
        "B1",
        "Trivia moderating GM receives answer key & live submissions",
        modGm.view?.currentQuestion?.correctIndex === 1 && !!modGm.view?.moderatorSubmissions,
        `correctIndex=${modGm.view?.currentQuestion?.correctIndex} subs=${Object.keys(modGm.view?.moderatorSubmissions || {}).length}`,
      );
      // DOM check on Playing GM phone & TV Stage
      const gmDom = await gmPhone.page.evaluate(() => document.body.innerText);
      const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
      report.check(
        "P1",
        "B1",
        "Trivia Playing GM & TV DOM do not leak explanation/answer key pre-reveal",
        !gmDom.includes(triviaExpl) && !tvDom.includes(triviaExpl) && !/Correct answer:/i.test(gmDom),
        `gmHasExpl=${gmDom.includes(triviaExpl)} tvHasExpl=${tvDom.includes(triviaExpl)}`,
      );

      // Advance to open_text question 2 (reveal Q1 -> Q2) to verify acceptedAnswers never leak
      host.action({ type: "gm_next", expectedPhase: "question" });
      await host.waitPhase("reveal", 5000);
      const markQ2 = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.action({ type: "gm_next", expectedPhase: "reveal" });
      await Promise.all(all.map((c) => c.waitView((v) => v.phase === "question" && v.questionIndex === 1, 5000)));
      await sleep(150);
      for (const viewer of [host, alice, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: markQ2[viewer.label],
            phases: ["question"],
            forbiddenKeys: ["acceptedAnswers", "explanation", "moderatorSubmissions"],
            forbiddenSubstrings: ["QASECRET_OPENTEXT_4431", "QASECRET_OPEN_EXPL_4432"],
          },
          report,
          `Trivia open_text Q2 [${viewer.label}]`,
        );
      }
      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 2. CHARADES                                                        */
    /* ================================================================== */
    {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.send({
        type: "room:start_game",
        gameId: "charades",
        config: {
          packIds: [charadesPack.id],
          mode: "solo",
          useRoomTeams: false,
          turnDurationSec: 60,
          turnsPerPlayer: 1,
          maxSkipsPerTurn: 2,
          difficultyFilter: "all",
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));
      await sleep(150);
      // Nobody (not even actor) should see activePrompt during ready
      for (const viewer of [host, alice, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["ready"],
            forbiddenKeys: ["activePrompt"],
            forbiddenSubstrings: [charadesSentinel, "QASECRET_CHARADES_PROMPT_5511"],
          },
          report,
          `Charades ready phase [${viewer.label}]`,
        );
      }

      // Ensure actor is NOT PlayGM so we also verify Playing GM gets stripped prompt when guessing
      const actorId = host.view.currentActor?.id;
      if (actorId === seats[0].participantId) {
        const otherSeat = seats.find((s) => s.nickname === "Alice");
        host.action({ type: "gm_swap_actor", participantId: otherSeat.participantId });
        await host.waitView((v) => v.currentActor?.id === otherSeat.participantId, 4000);
      }
      const activeActorId = host.view.currentActor?.id;
      const actorClient = byId.get(activeActorId);
      const actMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      actorClient.action({ type: "actor_ready" });
      await Promise.all(all.map((c) => c.waitPhase("acting", 6000)));
      await sleep(250);

      const livePromptText = actorClient.view?.activePrompt?.text;
      report.check(
        "P2",
        "B1",
        "Charades actor & moderating GM receive activePrompt during acting",
        !!livePromptText && modGm.view?.activePrompt?.text === livePromptText,
        `actorPrompt=${livePromptText} modPrompt=${modGm.view?.activePrompt?.text}`,
      );

      for (const viewer of [host, alice, bola, chidi, stage]) {
        if (viewer === actorClient) continue;
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: actMarks[viewer.label],
            phases: ["acting"],
            forbiddenKeys: ["activePrompt"],
            forbiddenSubstrings: [livePromptText, charadesSentinel],
          },
          report,
          `Charades acting non-actor [${viewer.label}]`,
        );
      }
      const gmDom = await gmPhone.page.evaluate(() => document.body.innerText);
      const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
      report.check(
        "P1",
        "B1",
        "Charades Playing GM (non-actor) & TV DOM never show secret prompt",
        !gmDom.includes(livePromptText) && !tvDom.includes(livePromptText),
        `prompt=${livePromptText}`,
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 3. IMPOSTER                                                        */
    /* ================================================================== */
    {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: {
          packIds: [imposterPack.id],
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
      await Promise.all(all.map((c) => c.waitPhase("roles", 6000)));
      await sleep(150);

      const competing = [host, alice, bola, chidi];
      const imposterClient = competing.find((c) => c.view?.myRole === "imposter");
      const crewClients = competing.filter((c) => c.view?.myRole === "crewmate");
      const crewWord = crewClients[0]?.view?.mySecretWord;

      report.check(
        "P2",
        "B1",
        "Imposter moderating GM sees moderatorSecret (word + imposters)",
        modGm.view?.moderatorSecret?.word === crewWord && (modGm.view?.moderatorSecret?.imposters?.length || 0) === 1,
        `modWord=${modGm.view?.moderatorSecret?.word}`,
      );

      // Imposter & Stage must never see secretWord
      for (const viewer of [imposterClient, stage].filter(Boolean)) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["roles"],
            forbiddenKeys: ["mySecretWord", "moderatorSecret", "fellowImposters", "imposterIds"],
            forbiddenSubstrings: [crewWord],
          },
          report,
          `Imposter roles word secrecy [${viewer.label}]`,
        );
      }
      // Crewmates & Playing GM must never see moderatorSecret or imposterIds
      for (const viewer of [host, ...crewClients]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["roles"],
            forbiddenKeys: ["moderatorSecret", "moderatorVoteProgress", "imposterIds"],
          },
          report,
          `Imposter roles identity secrecy [${viewer.label}]`,
        );
      }

      // Advance to voting & cast 1 vote -> verify unrevealed votes stay hidden from Playing GM/players/Stage
      for (const c of competing) c.action({ type: "ack_role" });
      await Promise.all(all.map((c) => c.waitPhase("clue_circle", 6000)));
      host.action({ type: "gm_next", expectedPhase: "clue_circle" });
      await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
      const voteMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      const targetId = seats.find((s) => s.nickname === "Chidi").participantId;
      alice.action({ type: "submit_vote", targetParticipantId: targetId });
      await modGm.waitView((v) => Array.isArray(v.moderatorVoteProgress) && v.moderatorVoteProgress.some((x) => x.targetId !== null), 4000);
      await sleep(150);

      for (const viewer of [host, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: voteMarks[viewer.label],
            phases: ["voting"],
            forbiddenKeys: ["moderatorSecret", "moderatorVoteProgress", "reveal"],
          },
          report,
          `Imposter voting secrecy [${viewer.label}]`,
        );
      }
      report.check(
        "P2",
        "B1",
        "Imposter moderating GM sees moderatorVoteProgress",
        Array.isArray(modGm.view?.moderatorVoteProgress) && modGm.view.moderatorVoteProgress.some((x) => x.targetId === targetId),
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 4. TABOO                                                           */
    /* ================================================================== */
    {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.send({
        type: "room:start_game",
        gameId: "taboo",
        config: {
          packIds: [tabooPack.id],
          useRoomTeams: false,
          teamCount: 2,
          roundsPerTeam: 1,
          turnSeconds: 45,
          passLimit: 2,
          tabooPenalty: 1,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      host.action({ type: "start_game", expectedPhase: "intro" });
      await Promise.all(all.map((c) => c.waitPhase("handoff", 6000)));

      // Nobody gets card in intro/handoff
      for (const viewer of [host, alice, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["intro", "handoff"],
            forbiddenKeys: ["currentCard"],
            forbiddenSubstrings: [tabooWord, ...tabooForb],
          },
          report,
          `Taboo intro/handoff [${viewer.label}]`,
        );
      }

      const turnMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.action({ type: "start_turn", expectedPhase: "handoff" });
      await Promise.all(all.map((c) => c.waitPhase("turn", 6000)));
      await sleep(200);

      const clueGiver = [host, alice, bola, chidi].find((c) => c.view?.viewerRole === "clue_giver");
      const guessers = [host, alice, bola, chidi].filter((c) => c.view?.viewerRole === "guesser");
      const buzzers = [host, alice, bola, chidi].filter((c) => c.view?.viewerRole === "buzzer_police");
      const activeCard = clueGiver?.view?.currentCard;

      report.check(
        "P2",
        "B1",
        "Taboo clue-giver, buzzer police, and moderating GM see active card",
        !!activeCard && buzzers.every((b) => b.view?.currentCard?.word === activeCard.word) && modGm.view?.currentCard?.word === activeCard.word,
        `word=${activeCard?.word}`,
      );

      for (const viewer of [...guessers, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: turnMarks[viewer.label],
            phases: ["turn"],
            forbiddenKeys: ["currentCard", "forbidden"],
            forbiddenSubstrings: [activeCard?.word, ...(activeCard?.forbidden || [])],
          },
          report,
          `Taboo turn guesser/stage secrecy [${viewer.label}:${viewer.view?.viewerRole}]`,
        );
      }

      const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
      report.check(
        "P1",
        "B1",
        "Taboo TV DOM never shows secret card word or forbidden words during turn",
        !tvDom.includes(activeCard?.word) && !(activeCard?.forbidden || []).some((f) => tvDom.includes(f)),
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 5. NAWHO (Most Likely To…)                                         */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "nawho",
        config: {
          packIds: ["builtin-nawho-global"],
          roundCount: 5,
          voteSeconds: 30,
          defendSeconds: 15,
          allowSelfVote: false,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.action({ type: "gm_next" });
      await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
      const chidiId = seats.find((s) => s.nickname === "Chidi").participantId;
      alice.action({ type: "cast_vote", targetId: chidiId });
      await modGm.waitView((v) => (v.moderatorTally?.totalVotes || 0) >= 1, 4000);
      await sleep(150);

      for (const viewer of [host, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["voting"],
            forbiddenKeys: ["moderatorTally", "reveal"],
            customCheck: (v) => (v.myVoteTargetId !== null ? `unexpected myVoteTargetId=${v.myVoteTargetId}` : null),
          },
          report,
          `Nawho voting secrecy [${viewer.label}]`,
        );
      }
      report.check(
        "P2",
        "B1",
        "Nawho moderating GM sees live moderatorTally",
        modGm.view?.moderatorTally?.totalVotes === 1 && modGm.view?.moderatorTally?.votes?.[0]?.targetId === chidiId,
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 6. DEBATE                                                          */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "debate",
        config: {
          packIds: ["builtin-debate-controversial"],
          mode: "solo",
          useRoomTeams: false,
          roundCount: 1,
          speakDurationSec: 60,
          judgeDurationSec: 30,
          autoAdvanceOnAllStances: true,
          autoAdvanceOnAllJudged: false,
          difficultyFilter: "all",
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("stance", 6000)));
      const stanceMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      alice.action({ type: "pick_stance", stance: "agree" });
      await modGm.waitView((v) => v.lockedCount >= 1, 4000);
      await sleep(120);

      for (const viewer of [host, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: stanceMarks[viewer.label],
            phases: ["stance"],
            forbiddenKeys: ["moderatorStances", "moderatorTally"],
            customCheck: (v) => {
              const leaked = (v.entities || []).filter((e) => e.stance !== null && e.entityId !== viewer.self?.participantId);
              return leaked.length > 0 ? `other entity stance leaked: ${JSON.stringify(leaked)}` : null;
            },
          },
          report,
          `Debate hidden stances [${viewer.label}]`,
        );
      }

      // Lock remaining stances -> speaking -> judging
      host.action({ type: "pick_stance", stance: "disagree" });
      bola.action({ type: "pick_stance", stance: "agree" });
      chidi.action({ type: "pick_stance", stance: "disagree" });
      await Promise.all(all.map((c) => c.waitPhase("speaking", 6000)));

      const curSpeakerId = host.view.currentSpeaker?.speakerParticipantId;
      const curSpeaker = byId.get(curSpeakerId);
      curSpeaker.action({ type: "finish_speaking" });
      await Promise.all(all.map((c) => c.waitPhase("judging", 6000)));

      const judgeMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      const voterId = host.view.eligibleVoterIds.find((id) => id !== seats[0].participantId);
      const voterClient = byId.get(voterId);
      voterClient.action({ type: "submit_verdict", vote: "valid" });
      await modGm.waitView((v) => v.votedCount >= 1, 4000);
      await sleep(120);

      for (const viewer of [host, curSpeaker, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: judgeMarks[viewer.label],
            phases: ["judging"],
            forbiddenKeys: ["moderatorTally", "verdict"],
          },
          report,
          `Debate judging unrevealed votes [${viewer.label}]`,
        );
      }
      report.check(
        "P2",
        "B1",
        "Debate moderating GM sees live moderatorTally during judging",
        modGm.view?.moderatorTally !== null && modGm.view?.moderatorTally?.validCount === 1,
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 7. DO OR DRINK (table card hidden choices)                         */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "doordrink",
        config: {
          packIds: [ddTablePack.id],
          roundCount: 6,
          turnSeconds: 30,
          nonAlcoholMode: true,
          includeTableCards: true,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      host.action({ type: "gm_next" });
      await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));

      // If first card happened to be solo, advance to table card
      if (host.view?.card?.type !== "table") {
        host.action({ type: "gm_next" });
        await host.waitPhase("card_result", 5000);
        host.action({ type: "gm_next" });
        await host.waitPhase("card_active", 5000);
      }
      if (host.view?.card?.type === "table") {
        const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
        alice.action({ type: "respond_table", choice: "safe" });
        await host.waitView((v) => (v.respondedCount || 0) >= 1, 4000);
        await sleep(120);
        for (const viewer of [host, bola, stage]) {
          assertNoSecretLeak(
            viewer,
            {
              fromIndex: marks[viewer.label],
              phases: ["card_active"],
              forbiddenKeys: ["result"],
              customCheck: (v) => {
                if (v.myTableChoice !== null) return `unexpected myTableChoice=${v.myTableChoice}`;
                return null;
              },
            },
            report,
            `Do or Drink table card unrevealed choices [${viewer.label}]`,
          );
        }
      } else {
        report.skip("B1", "Do or Drink table card secrecy", "Deck did not draw a table card in 2 rounds");
      }

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 8. WAVELENGTH (targetPos + opposing bets)                          */
    /* ================================================================== */
    {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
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
      await Promise.all(all.map((c) => c.waitPhase("clue", 6000)));
      await sleep(150);

      const competing = [host, alice, bola, chidi];
      const psychic = competing.find((c) => c.view?.viewerRole === "psychic");
      const targetPos = psychic?.view?.targetPos;
      report.check(
        "P2",
        "B1",
        "Wavelength psychic & moderating GM see targetPos in clue phase",
        typeof targetPos === "number" && modGm.view?.targetPos === targetPos,
        `psychicTarget=${targetPos} modTarget=${modGm.view?.targetPos}`,
      );

      // Submit clue -> guess -> lock guess -> bet
      psychic.action({ type: "submit_clue", clue: "Lukewarm" });
      await Promise.all(all.map((c) => c.waitPhase("guess", 6000)));
      const guesser = competing.find((c) => c.view?.viewerRole === "guesser");
      guesser.action({ type: "set_guess", position: 42, locked: true });
      await Promise.all(all.map((c) => c.waitPhase("bet", 6000)));
      await sleep(150);

      for (const viewer of [...competing, stage]) {
        if (viewer === psychic) continue;
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["clue", "guess", "bet"],
            forbiddenKeys: ["targetPos"],
            customCheck: (v) => (v.roundResult?.targetPos !== undefined ? "roundResult.targetPos leaked" : null),
          },
          report,
          `Wavelength targetPos secrecy [${viewer.label}:${viewer.view?.viewerRole}]`,
        );
      }

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 9. NPAT (writing phase answers)                                    */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "npat",
        config: {
          packId: "builtin-npat-classic",
          roundCount: 3,
          writeSeconds: 45,
          reviewSeconds: 30,
          allowGroupVeto: true,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      host.action({ type: "advance_phase" });
      await Promise.all(all.map((c) => c.waitPhase("writing", 10000)));
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      const catId = alice.view.categories[0].id;
      const npatSecret = `${alice.view.roundLetter}QASECRET_NPAT_8821`;
      alice.action({ type: "update_answers", answers: { [catId]: npatSecret } });
      await modGm.waitView((v) => JSON.stringify(v.moderatorAnswers || "").includes(npatSecret), 4000);
      await sleep(150);

      for (const viewer of [host, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["writing"],
            forbiddenKeys: ["moderatorAnswers", "reviewBoard"],
            forbiddenSubstrings: [npatSecret],
          },
          report,
          `NPAT writing answer secrecy [${viewer.label}]`,
        );
      }
      report.check(
        "P2",
        "B1",
        "NPAT moderating GM sees moderatorAnswers during writing",
        JSON.stringify(modGm.view?.moderatorAnswers || "").includes(npatSecret),
      );

      await returnToLobby(host, all);
    }

    /* ================================================================== */
    /* 10. BANTER BATTLE (writing captions + anonymous voting)            */
    /* ================================================================== */
    {
      host.send({
        type: "room:start_game",
        gameId: "banter",
        config: {
          packIds: ["builtin-banter-global", "builtin-banter-global-final"],
          roundCount: 2,
          writeSeconds: 45,
          voteSeconds: 30,
          matchupMode: "all_in",
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
      host.action({ type: "gm_next" });
      await Promise.all(all.map((c) => c.waitPhase("writing", 6000)));

      const writeMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      const banterSecret = "QASECRET_BANTER_CAPTION_9911";
      alice.action({ type: "submit_caption", text: banterSecret });
      await sleep(250);

      for (const viewer of [host, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: writeMarks[viewer.label],
            phases: ["writing"],
            forbiddenSubstrings: [banterSecret],
          },
          report,
          `Banter writing caption secrecy [${viewer.label}]`,
        );
      }

      // Submit remaining captions -> voting; verify anonymous captions (no authorId/authorName)
      const voteMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      host.action({ type: "submit_caption", text: "Host witty punchline" });
      bola.action({ type: "submit_caption", text: "Bola witty punchline" });
      chidi.action({ type: "submit_caption", text: "Chidi witty punchline" });
      await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
      await sleep(150);

      for (const viewer of [host, alice, bola, chidi, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: voteMarks[viewer.label],
            phases: ["voting"],
            customCheck: (v) => {
              const caps = v.voting?.captions || [];
              for (const cap of caps) {
                if ("authorId" in cap || "authorName" in cap || "participantId" in cap) {
                  return `voting caption leaked author metadata: ${Object.keys(cap).join(",")}`;
                }
              }
              return null;
            },
          },
          report,
          `Banter voting caption anonymity [${viewer.label}]`,
        );
      }

      await returnToLobby(host, all);
    }

    // Tier-2 adapter hooks for games not covered by the inline 10 blocks.
    const secretManifests = await discoverGames();
    const secretAdapters = await loadAdapters();
    for (const m of secretManifests) {
      const adapter = secretAdapters.get(m.id);
      if (typeof adapter?.secrets === "function") {
        await adapter.secrets({
          roomCode, seats, host, guests: table.guests, stage, all, byId, byName, modGm, alice, bola, chidi,
          tracker, browser, report, gmPhone, tvPage, returnToLobby, sleep, manifest: m,
        });
      }
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
