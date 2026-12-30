import { PACK_CAT_58, TOKEN_50 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertPauseRejects, assertUiHygiene } from "../lib/auditors.mjs";

/**
 * Shared suite tables reuse WS clients across adapters; re-open any dropped
 * socket cleanly before driving actions.
 */
async function ensureConnected(client) {
  if (!client) return;
  if (!client.closed && client.ws && client.ws.readyState === 1) return;
  const frameMark = client.frames.length;
  client.closed = false;
  await client.connect();
  await client.waitFor((c) => c.frames.length > frameMark, 5000);
}

const QA_PACK_ITEMS = [
  {
    id: "qa-rdl-1",
    riddle: "I follow you all day in bright sun, yet vanish the instant night falls. What am I?",
    answer: "A shadow",
    aliases: ["shadow", "shadows", "my shadow"],
    hint: "Look down at the ground behind you at noon.",
    explanation: "Light casts your silhouette wherever you stand.",
    category: "Classic",
    difficulty: "easy",
  },
  {
    id: "qa-rdl-2",
    riddle: "I speak without a mouth and hear without ears, coming alive in the wind. What am I?",
    answer: "An echo",
    aliases: ["echo", "echoes"],
    hint: "Shout inside a canyon and wait a second.",
    explanation: "Sound waves bounce right back to you.",
    category: "Classic",
    difficulty: "medium",
  },
  {
    id: "qa-rdl-3",
    riddle: "The more of me you take, the more you leave behind. What am I?",
    answer: "Footsteps",
    aliases: ["footstep", "steps", "tracks"],
    hint: "Look back along a sandy beach after walking.",
    explanation: "Every stride plants another print behind you.",
    category: "Classic",
    difficulty: "hard",
  },
];

const ANSWER_BY_ID = Object.fromEntries(QA_PACK_ITEMS.map((item) => [item.id, item.answer]));

function findClientByParticipantId(clients, participantId) {
  return clients.find((c) => c.self?.participantId === participantId) || null;
}

export default {
  id: "riddles",
  stressItems: [
    {
      id: "ql-rdl-1",
      riddle: `In the echoing hall of ${TOKEN_50}, what grows wetter the more it dries?`,
      answer: "A towel",
      aliases: ["towel", "bath towel"],
      hint: `Check the bathroom hook near ${TOKEN_50}.`,
      explanation: `Every wipe transfers water onto the cloth (${TOKEN_50}).`,
      category: PACK_CAT_58,
      difficulty: "easy",
    },
    {
      id: "ql-rdl-2",
      riddle: "I have cities with no houses, mountains with no trees, and water with no fish. What am I?",
      answer: "A map",
      aliases: ["map", "atlas"],
      hint: "Fold me up in your glovebox.",
      explanation: "Cartography shows every feature flat on paper.",
      category: PACK_CAT_58,
      difficulty: "medium",
    },
    {
      id: "ql-rdl-3",
      riddle: "What has keys that open no locks, space but no room, and lets you enter without going inside?",
      answer: "A keyboard",
      aliases: ["keyboard"],
      hint: "Your fingers tap it every single day.",
      explanation: "Spacebar, Enter key, and zero metal tumblers.",
      category: PACK_CAT_58,
      difficulty: "hard",
    },
  ],

  /**
   * A1/A2/A3/A4/A5: intro -> answering (original turn + steal turn!) ->
   * reveal -> finished across host phone, guest phone, moderating GM phone & TV stage.
   */
  async layout(ctx) {
    const { host, guests, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby } = ctx;
    await ensureConnected(guests[0]);

    const allPlayers = [host, ...guests];
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "teams",
        riddleCount: 3,
        turnSeconds: 45,
        stealSeconds: 30,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [packs.riddles.id],
        useRoomTeams: false,
        teamCount: 2,
      },
    });
    await host.waitPhase("intro", 6000);
    await sleep(350);
    await auditLiveScreens("Riddle Me This intro", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Deal First Riddle CTA", regex: /Deal First Riddle|Start/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_start", expectedPhase: "intro" });
    await host.waitPhase("answering", 6000);
    await sleep(300);

    // Reveal hint & trigger a steal so layout audits the full steal + hint + missed-guess UI!
    const activeTeam = host.view?.turnHolder?.teamIndex ?? 0;
    const teamMember = allPlayers.find((c) => {
      const p = (host.view?.players || []).find((x) => x.participantId === c.self?.participantId);
      return p && p.teamIndex === activeTeam;
    }) || host;

    teamMember.action({ type: "use_hint" });
    await host.waitView((v) => v.phase === "answering" && v.hintRevealed === true, 4000);
    teamMember.action({ type: "submit_answer", guess: "definitely wrong guess" });
    await host.waitView((v) => v.phase === "answering" && v.turnHolder?.isSteal === true, 4000);
    await sleep(300);

    await auditLiveScreens("Riddle Me This answering (steal + hint)", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    // Skip to reveal to audit reveal card (with answer, explanation & GM override button)
    host.action({ type: "gm_next", expectedPhase: "answering", expectedRiddleIndex: 0 });
    await host.waitPhase("reveal", 6000);
    await sleep(350);
    await auditLiveScreens("Riddle Me This reveal", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Next Riddle CTA", regex: /Next Riddle|Final Podium/i, foldSeverity: "P3" },
      ],
    });

    // End cleanly to audit podium
    host.action({ type: "gm_end_game" });
    await host.waitPhase("finished", 6000);
    await sleep(400);
    await auditLiveScreens("Riddle Me This finished", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Play Again CTA", regex: /Rematch|Play Again/i, foldSeverity: "P3" },
      ],
    });

    await returnToLobby(host, ctx.all);
  },

  /**
   * B1: Canonical answer, aliases, explanation, unrevealed hint, and Free-for-All
   * private wrong guesses must NEVER leak to Playing GM, regular players, or TV Stage —
   * while Moderating GM DOES receive `moderatorSecret`.
   */
  async secrets(ctx) {
    const { host, modGm, alice, bola, stage, tvPage, all, tracker, report, returnToLobby } = ctx;

    const SECRET_ANSWER = "Kryptonite";
    const SECRET_ALIAS = "Quasarstone";
    const SECRET_HINT = "Glowing emerald meteorite";
    const SECRET_EXPLANATION = "Superheroes lose their powers near it";

    const secretPack = await tracker.createPack({
      gameId: "riddles",
      title: "QAScan Riddles Secrets Pack",
      description: "Unique secret tokens for projection verification",
      category: "QA Secrets",
      items: [
        {
          id: "qs-rdl-1",
          riddle: "What green space rock weakens the strongest hero on Earth?",
          answer: SECRET_ANSWER,
          aliases: [SECRET_ALIAS],
          hint: SECRET_HINT,
          explanation: SECRET_EXPLANATION,
          category: "QA Secrets",
          difficulty: "medium",
        },
        {
          id: "qs-rdl-2",
          riddle: "What falls every winter without ever getting bruised?",
          answer: "Snowflake",
          aliases: ["Snow"],
          hint: "Six-sided ice crystal",
          explanation: "Soft frost drifts gently to the ground.",
          category: "QA Secrets",
          difficulty: "easy",
        },
        {
          id: "qs-rdl-3",
          riddle: "What has hands yet cannot clap?",
          answer: "Clockwork",
          aliases: ["Wall clock"],
          hint: "Ticks all day on the wall",
          explanation: "Hour and minute pointers sweep the dial.",
          category: "QA Secrets",
          difficulty: "easy",
        },
      ],
    });

    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "free_for_all",
        riddleCount: 3,
        turnSeconds: 60,
        stealSeconds: 20,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [secretPack.id],
        useRoomTeams: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));

    host.action({ type: "gm_start", expectedPhase: "intro" });
    await Promise.all(all.map((c) => c.waitPhase("answering", 6000)));
    await sleep(200);

    // Find which riddle was dealt first so we know its exact secret strings
    const dealtId = host.view?.currentRiddle?.id;
    const activeSecretItem =
      dealtId === "qs-rdl-1"
        ? { answer: SECRET_ANSWER, alias: SECRET_ALIAS, hint: SECRET_HINT, exp: SECRET_EXPLANATION }
        : dealtId === "qs-rdl-2"
          ? { answer: "Snowflake", alias: "Snow", hint: "Six-sided ice crystal", exp: "Soft frost drifts gently" }
          : { answer: "Clockwork", alias: "Wall clock", hint: "Ticks all day on the wall", exp: "Hour and minute pointers" };

    // Moderating GM MUST receive full moderatorSecret
    report.check(
      "P1",
      "B1",
      "Riddle Me This Moderating GM receives moderatorSecret during answering",
      modGm.view?.isModerating === true &&
        modGm.view?.moderatorSecret?.answer === activeSecretItem.answer &&
        Boolean(modGm.view?.moderatorSecret?.hint),
      JSON.stringify(modGm.view?.moderatorSecret),
    );

    // Alice submits a private wrong guess in Free-for-All
    const PRIVATE_GUESS = "BananaRocket77";
    alice.action({ type: "submit_answer", guess: PRIVATE_GUESS });
    await alice.waitView((v) => (v.myWrongGuesses || []).includes(PRIVATE_GUESS), 4000);
    await sleep(200);

    // Non-moderating viewers (Playing GM, Bola, TV Stage) must NEVER see answer, alias, explanation, unrevealed hint, or Alice's private FFA guess!
    for (const viewer of [host, bola, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["intro", "answering"],
          forbiddenSubstrings: [
            activeSecretItem.answer,
            activeSecretItem.alias,
            activeSecretItem.hint,
            activeSecretItem.exp,
            PRIVATE_GUESS,
          ],
          customCheck: (v) => {
            if (v.moderatorSecret) return "moderatorSecret leaked to non-moderating viewer";
            if (v.currentRiddle?.hint) return "unrevealed hint leaked before use_hint";
            return null;
          },
        },
        report,
        `Riddle Me This [${viewer.label}]`,
      );
    }

    // TV stage rendered DOM must also NOT show any secret or private FFA guess
    if (tvPage?.page) {
      const stageText = await tvPage.page.evaluate(() => document.body.innerText);
      const leakedOnTv = [
        activeSecretItem.answer,
        activeSecretItem.alias,
        activeSecretItem.hint,
        PRIVATE_GUESS,
      ].find((tok) => stageText.toLowerCase().includes(tok.toLowerCase()));
      report.check(
        "P1",
        "B1",
        "Riddle Me This TV Stage DOM shows no answer, hint, or private FFA guess before reveal",
        !leakedOnTv,
        leakedOnTv ? `leaked="${leakedOnTv}"` : "clean",
      );
    }

    // After GM reveals hint, hint becomes visible while answer & explanation stay hidden
    const postHintMarks = Object.fromEntries([host, bola, stage].map((c) => [c.label, c.markFrameIndex()]));
    host.action({ type: "use_hint" });
    await Promise.all([host, bola, stage].map((c) => c.waitView((v) => v.hintRevealed === true, 4000)));
    await sleep(150);

    for (const viewer of [host, bola, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: postHintMarks[viewer.label],
          phases: ["answering"],
          forbiddenSubstrings: [activeSecretItem.answer, activeSecretItem.alias, activeSecretItem.exp],
          customCheck: (v) => {
            if (v.moderatorSecret) return "moderatorSecret leaked after hint";
            return null;
          },
        },
        report,
        `Riddle Me This post-hint [${viewer.label}]`,
      );
    }

    await returnToLobby(host, all);
  },

  /**
   * C3 pause contract + C2 stale expectedPhase double-tap guards + C4 steals
   * in Turn-by-Turn & Teams + GM override + Solo + C1 live Playwright UI typing & hint!
   */
  async guards(ctx) {
    const { seats, host, p2, p3, p4, all, hostPhone, tracker, report, returnToLobby } = ctx;

    await ensureConnected(p2);
    await ensureConnected(p3);
    await ensureConnected(p4);

    const qaPack = await tracker.createPack({
      gameId: "riddles",
      title: "QAScan Riddles Deterministic Pack",
      description: "Three classic riddles for deterministic guard & UI testing",
      category: "QA Guards",
      items: QA_PACK_ITEMS,
    });

    const playersList = [host, p2, p3, p4].filter(Boolean);

    /* ================================================================ */
    /* 1) Turn-by-Turn: C2 stale gm_start, C3 pause, Hint + Steal,      */
    /*    GM Override on unsolved reveal, C2 stale gm_next              */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "turn_based",
        riddleCount: 3,
        turnSeconds: 45,
        stealSeconds: 25,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [qaPack.id],
        useRoomTeams: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));

    // C2: duplicate gm_start(expectedPhase=intro) starts cleanly once
    host.action({ type: "gm_start", expectedPhase: "intro" });
    host.action({ type: "gm_start", expectedPhase: "intro" });
    await host.waitPhase("answering", 6000);
    await sleep(250);
    report.check(
      "P2",
      "C2",
      "Riddle Me This duplicate gm_start(expectedPhase=intro) starts only riddle 1",
      host.view?.phase === "answering" && host.view?.riddleIndex === 0,
      `phase=${host.view?.phase} idx=${host.view?.riddleIndex}`,
    );

    const active1Id = host.view?.turnHolder?.participantId;
    const active1 = findClientByParticipantId(playersList, active1Id) || host;

    // C3: pause contract blocks submit_answer, pass_turn, use_hint, gm_skip_riddle
    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === true, 4000);

    const getRiddleSnapshot = () => ({
      phase: host.view?.phase,
      riddleIndex: host.view?.riddleIndex,
      hintRevealed: host.view?.hintRevealed,
      attempts: host.view?.attempts?.length,
      stealStep: host.view?.turnHolder?.stealStep,
    });

    await assertPauseRejects(
      active1,
      [
        { name: "submit_answer", action: { type: "submit_answer", guess: "shadow" } },
        { name: "use_hint", action: { type: "use_hint" } },
        { name: "pass_turn", action: { type: "pass_turn" } },
      ],
      getRiddleSnapshot,
      report,
      "Riddle Me This active player",
    );
    await assertPauseRejects(
      host,
      [
        {
          name: "gm_skip_riddle",
          action: { type: "gm_skip_riddle", expectedPhase: "answering", expectedRiddleIndex: 0 },
        },
        {
          name: "gm_next",
          action: { type: "gm_next", expectedPhase: "answering", expectedRiddleIndex: 0 },
        },
      ],
      getRiddleSnapshot,
      report,
      "Riddle Me This host",
    );

    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === false, 4000);

    // Non-active player trying to answer in turn_based must be rejected
    const nonActive = playersList.find((c) => c !== active1) || p2;
    const errBefore = nonActive.errors.length;
    nonActive.action({ type: "submit_answer", guess: "shadow" });
    await sleep(200);
    report.check(
      "P1",
      "C4",
      "Riddle Me This turn_based rejects submission from non-active player",
      nonActive.errors.length > errBefore && host.view?.phase === "answering",
      `errors=${nonActive.errors.length - errBefore}`,
    );

    // Active player reveals hint, misses -> steal passes to next player -> stealer solves!
    active1.action({ type: "use_hint" });
    await host.waitView((v) => v.hintRevealed === true, 4000);
    active1.action({ type: "submit_answer", guess: "totally wrong" });
    await host.waitView(
      (v) =>
        v.phase === "answering" &&
        v.turnHolder?.isSteal === true &&
        v.turnHolder?.participantId !== active1Id,
      4000,
    );

    const stealerId = host.view?.turnHolder?.participantId;
    const stealer = findClientByParticipantId(playersList, stealerId) || p2;
    const riddle1Answer = ANSWER_BY_ID[host.view?.currentRiddle?.id] || "shadow";

    report.check(
      "P1",
      "C4",
      "Riddle Me This turn_based passes missed riddle to next player as a steal with hint preserved",
      host.view?.turnHolder?.isSteal === true &&
        host.view?.hintRevealed === true &&
        (host.view?.attempts || []).some((a) => a.guess === "totally wrong"),
      `stealer=${stealerId} attempts=${host.view?.attempts?.length}`,
    );

    stealer.action({ type: "submit_answer", guess: riddle1Answer });
    await host.waitPhase("reveal", 5000);
    report.check(
      "P1",
      "C4",
      "Riddle Me This stealer wins steal points with hint penalty applied",
      host.view?.reveal?.outcome === "stolen" &&
        host.view?.reveal?.winnerParticipantId === stealerId &&
        host.view?.reveal?.hintUsed === true &&
        (host.view?.reveal?.breakdown?.hintPenalty ?? 0) === 30,
      JSON.stringify(host.view?.reveal),
    );

    // C2: duplicate gm_next(expectedPhase=reveal, expectedRiddleIndex=0) advances exactly once
    host.action({ type: "gm_next", expectedPhase: "reveal", expectedRiddleIndex: 0 });
    host.action({ type: "gm_next", expectedPhase: "reveal", expectedRiddleIndex: 0 });
    await host.waitPhase("answering", 5000);
    await sleep(250);
    report.check(
      "P2",
      "C2",
      "Riddle Me This duplicate gm_next(expectedPhase=reveal) advances only once",
      host.view?.phase === "answering" && host.view?.riddleIndex === 1,
      `phase=${host.view?.phase} idx=${host.view?.riddleIndex}`,
    );

    // Riddle 2: every connected player misses -> unsolved -> GM Override Accept credits the guesser!
    let safety = 0;
    while (host.view?.phase === "answering" && safety < 6) {
      safety += 1;
      const curId = host.view?.turnHolder?.participantId;
      const curClient = findClientByParticipantId(playersList, curId) || host;
      const prevLen = host.view?.attempts?.length || 0;
      curClient.action({ type: "submit_answer", guess: `close synonym ${safety}` });
      await host.waitView(
        (v) => v.phase === "reveal" || (v.attempts?.length || 0) > prevLen,
        4000,
      );
    }
    const firstAttempt = (host.view?.attempts || []).find((a) => Boolean(a.guess));
    report.check(
      "P1",
      "C4",
      "Riddle Me This reveals unsolved after all players miss",
      host.view?.phase === "reveal" && host.view?.reveal?.outcome === "unsolved" && Boolean(firstAttempt),
      `phase=${host.view?.phase} outcome=${host.view?.reveal?.outcome}`,
    );

    if (firstAttempt) {
      host.action({ type: "gm_override_accept", attemptId: firstAttempt.id });
      await host.waitView((v) => v.reveal?.overriddenByGm === true, 4000);
      report.check(
        "P1",
        "C4",
        "Riddle Me This GM Accept Anyway override awards points and flips reveal outcome",
        host.view?.reveal?.overriddenByGm === true &&
          host.view?.reveal?.winnerParticipantId === firstAttempt.participantId &&
          (host.view?.reveal?.pointsAwarded ?? 0) > 0,
        JSON.stringify(host.view?.reveal),
      );
    }

    await returnToLobby(host, all);

    /* ================================================================ */
    /* 2) Groups / Teams: active team misses -> steals to next group    */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "teams",
        riddleCount: 3,
        turnSeconds: 45,
        stealSeconds: 25,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [qaPack.id],
        useRoomTeams: false,
        teamCount: 2,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_start", expectedPhase: "intro" });
    await host.waitPhase("answering", 5000);

    const teamAIdx = host.view?.turnHolder?.teamIndex ?? 0;
    const teamAClient = playersList.find((c) => {
      const p = (host.view?.players || []).find((x) => x.participantId === c.self?.participantId);
      return p && p.teamIndex === teamAIdx;
    }) || host;
    const teamBClient = playersList.find((c) => {
      const p = (host.view?.players || []).find((x) => x.participantId === c.self?.participantId);
      return p && p.teamIndex !== teamAIdx;
    }) || p2;

    teamAClient.action({ type: "submit_answer", guess: "wrong group answer" });
    await host.waitView(
      (v) =>
        v.phase === "answering" &&
        v.turnHolder?.isSteal === true &&
        v.turnHolder?.teamIndex !== teamAIdx,
      4000,
    );
    const teamStealTeamIdx = host.view?.turnHolder?.teamIndex;
    const teamRiddleAns = ANSWER_BY_ID[host.view?.currentRiddle?.id] || "shadow";

    teamBClient.action({ type: "submit_answer", guess: teamRiddleAns });
    await host.waitPhase("reveal", 5000);
    const winningTeam = (host.view?.teams || []).find((t) => t.index === teamStealTeamIdx);
    report.check(
      "P1",
      "C4",
      "Riddle Me This Groups mode passes missed riddle to next team and awards steal points",
      host.view?.reveal?.outcome === "stolen" &&
        host.view?.reveal?.winnerTeamIndex === teamStealTeamIdx &&
        (winningTeam?.score ?? 0) > 0,
      JSON.stringify({ reveal: host.view?.reveal, teamScore: winningTeam?.score }),
    );

    await returnToLobby(host, all);

    /* ================================================================ */
    /* 3) Free-for-All + Real Playwright Mobile Browser Input + Enter   */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "free_for_all",
        riddleCount: 3,
        turnSeconds: 45,
        stealSeconds: 20,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [qaPack.id],
        useRoomTeams: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_start", expectedPhase: "intro" });
    await host.waitPhase("answering", 5000);

    if (hostPhone?.page) {
      const page = hostPhone.page;
      const input = page.locator('input[type="text"]').first();
      await input.waitFor({ state: "visible", timeout: 8000 });
      await sleep(200);

      // First submit a wrong guess via real UI typing + Enter -> stays in answering and records wrong guess
      await input.fill("not the right answer");
      await input.press("Enter");
      const wrongRecorded = await host
        .waitView((v) => v.phase === "answering" && (v.myWrongGuesses || []).length >= 1, 4000)
        .catch(() => false);
      report.check(
        "P1",
        "C1",
        "Riddle Me This Playwright FFA wrong guess keeps player racing and records private guess",
        wrongRecorded,
        `wrongGuesses=${JSON.stringify(host.view?.myWrongGuesses)}`,
      );

      // Now type the real canonical answer (with casual filler prefix!) + press Enter -> wins FFA immediately!
      const ffaAnswer = ANSWER_BY_ID[host.view?.currentRiddle?.id] || "shadow";
      await input.fill(`it's ${ffaAnswer}`);
      await input.press("Enter");
      const wonFfa = await host
        .waitView(
          (v) =>
            v.phase === "reveal" &&
            v.reveal?.outcome === "solved" &&
            v.reveal?.winnerParticipantId === seats[0].participantId,
          5000,
        )
        .catch(() => false);
      report.check(
        "P1",
        "C1",
        "Riddle Me This Playwright FFA smart-matched typed answer + Enter wins riddle immediately",
        wonFfa,
        `phase=${host.view?.phase} winner=${host.view?.reveal?.winnerParticipantId}`,
      );
    }

    await returnToLobby(host, all);

    /* ================================================================ */
    /* 4) Solo mode quick run: hint + solve -> reveal -> finish         */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "solo",
        riddleCount: 3,
        turnSeconds: 45,
        stealSeconds: 20,
        hintsEnabled: true,
        difficulty: "all",
        packIds: [qaPack.id],
        useRoomTeams: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_start", expectedPhase: "intro" });
    await host.waitPhase("answering", 5000);

    const soloAns = ANSWER_BY_ID[host.view?.currentRiddle?.id] || "shadow";
    host.action({ type: "submit_answer", guess: soloAns });
    await host.waitPhase("reveal", 5000);
    report.check(
      "P1",
      "C4",
      "Riddle Me This Solo mode scores and reveals cleanly",
      host.view?.mode === "solo" && host.view?.reveal?.outcome === "solved",
      `mode=${host.view?.mode} outcome=${host.view?.reveal?.outcome}`,
    );

    await returnToLobby(host, all);
  },

  /**
   * E5 + E2: UI hygiene across intro / answering / reveal on host phone,
   * guest phone and TV stage, plus accurate mode copy (Turn-by-Turn vs Free-for-All).
   */
  async copy(ctx) {
    const { host, all, hostPhone, guestPhone, tvPage, report, returnToLobby } = ctx;

    const runMode = async (mode, expectedRegex, forbiddenRegex, label) => {
      host.send({
        type: "room:start_game",
        gameId: "riddles",
        config: {
          mode,
          riddleCount: 3,
          turnSeconds: 45,
          stealSeconds: 20,
          hintsEnabled: true,
          difficulty: "all",
          packIds: [],
          useRoomTeams: false,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));

      const surfaces = [];
      const capturePhase = async (phaseLabel) => {
        await sleep(350);
        for (const [pageLabel, page] of [
          ["host phone", hostPhone.page],
          ["guest phone", guestPhone.page],
          ["TV stage", tvPage.page],
        ]) {
          await assertUiHygiene(page, report, `Riddle Me This Copy [${mode} ${phaseLabel}] ${pageLabel}`);
          const text = await page.evaluate(() => document.body.innerText);
          surfaces.push({ name: `${phaseLabel} — ${pageLabel}`, text });
        }
      };

      await capturePhase("intro");

      host.action({ type: "gm_start", expectedPhase: "intro" });
      await Promise.all(all.map((c) => c.waitPhase("answering", 6000)));
      await capturePhase("answering");

      host.action({ type: "gm_next", expectedPhase: "answering", expectedRiddleIndex: 0 });
      await Promise.all(all.map((c) => c.waitPhase("reveal", 6000)));
      await capturePhase("reveal");

      const combined = surfaces.map((s) => s.text).join("\n");
      report.check(
        "P2",
        "E2",
        `Riddle Me This ${label} displays accurate mode copy`,
        expectedRegex.test(combined) && !forbiddenRegex.test(combined),
        `expected=${expectedRegex.test(combined)} forbidden=${forbiddenRegex.test(combined)}`,
      );

      await returnToLobby(host, all);
    };

    await runMode("turn_based", /Turn-by-Turn/i, /Free-for-All/i, "Turn-by-Turn");
    await runMode("free_for_all", /Free-for-All/i, /Turn-by-Turn/i, "Free-for-All");
  },
};
