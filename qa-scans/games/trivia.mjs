import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { BASE_URL, sleep } from "../lib/config.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone, openStage } from "../lib/browser.mjs";
import { assertFormActionControls, probePrimaryFormSubmit, assertNoSecretLeak } from "../lib/auditors.mjs";

export default {
  id: "trivia",
  stressItems: [
    {
      id: "ql-tr-1",
      type: "multiple_choice",
      prompt: `What is ${TOKEN_50} in trivia?`,
      options: [TOKEN_50, "ShortOptionB", "AnotherLongUnbrokenOptionTokenFortyFiveCharsX", "ShortOptionD"],
      correctIndex: 0,
      explanation: `Explanation referencing ${TOKEN_50} for wrapping check.`,
      difficulty: "easy",
    },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "trivia",
      config: {
        packIds: [packs.trivia.id],
        subcategories: [],
        questionCount: 1,
        timePerQuestionSec: 30,
        mode: "teams",
        useRoomTeams: true,
        autoAdvanceOnAllAnswered: false,
      },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("question", 5000);
    await sleep(400);
    await auditLiveScreens("Trivia question", {
      phones: [
        { page: hostPhone.page, label: "playing-gm" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    host.action({ type: "submit_answer", optionIndex: 0 });
    guests[0].action({ type: "submit_answer", optionIndex: 1 });
    await sleep(250);
    host.action({ type: "gm_next", expectedPhase: "question" });
    await host.waitPhase("reveal", 5000);
    await sleep(400);
    await auditLiveScreens("Trivia teams reveal", {
      phones: [
        { page: hostPhone.page, label: "playing-gm", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });
    host.action({ type: "gm_next", expectedPhase: "reveal" });
    await host.waitView((v) => v.phase === "podium" || v.phase === "leaderboard", 5000);
    await sleep(450);
    await auditLiveScreens("Trivia podium", { phones: [{ page: hostPhone.page, label: "playing-gm", blowoutSeverity: "P3" }] });
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { roomCode, seats, host, modGm, alice, bola, stage, all, browser, bag, tracker, report, returnToLobby } = ctx;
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

    const ownsGmPhone = !ctx.gmPhone;
    const ownsTvPage = !ctx.tvPage;
    const gmPhone = ctx.gmPhone ?? await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "secrets-playing-gm",
      bag,
    });
    const tvPage = ctx.tvPage ?? await openStage(browser, tracker, {
      roomCode,
      theme: "riso",
      label: "secrets-stage",
      bag,
    });
    if (ownsGmPhone) await gmPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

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
    if (ownsGmPhone) await gmPhone.ctx.close().catch(() => {});
    if (ownsTvPage) await tvPage.ctx.close().catch(() => {});
  },

  async guards(ctx) {
    const { browser, tracker, report } = ctx;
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
  },

  async copy(ctx) {
    const { browser, tracker, report, bag } = ctx;
    // 3. Trivia moderating GM leaderboard pluralization ("1 player", not "1 players") (Pass 8 P3)
    const modRoom = await setupRoomTable(tracker, {
      tag: "M",
      roomName: "QA Scan Plural Table",
      names: ["ModHost", "Solo1", "Solo2"],
      stage: false,
    });
    modRoom.host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modRoom.host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
    const modPhone = await openPhone(browser, tracker, { path: `/room/${modRoom.roomCode}`, session: modRoom.seats[0], theme: "riso", label: "copy-mod-trivia", bag });
    await modPhone.page.waitForSelector("text=At the Table", { timeout: 8000 });
    modRoom.host.send({
      type: "room:start_game",
      gameId: "trivia",
      config: {
        packIds: ["builtin-trivia-general"],
        subcategories: [],
        questionCount: 1,
        timePerQuestionSec: 20,
        mode: "teams",
        useRoomTeams: false,
        teamCount: 2,
      },
    });
    await modRoom.host.waitPhase("intro", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitPhase("question", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitPhase("reveal", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitView((v) => v.phase === "leaderboard" || v.phase === "podium", 5000);
    await sleep(300);
    const modLbDom = await modPhone.page.evaluate(() => document.body.innerText);
    report.check("P2", "E3", "Trivia moderating GM 1-member squad does not render '1 players'", !/\b1 players\b/i.test(modLbDom));
    await modPhone.ctx.close();
  },

/**
   * P0A class regression: a live free-text answer form must submit on a real pointer tap
   * of its primary submit control (not only keyboard Enter), and must contain no inert
   * primary form buttons.
   */
  async regressionFormSubmit({ report, tracker, browser, bag }) {
    const pack = await tracker.createPack({
      gameId: "trivia",
      title: "QA Form Submit Class Probe",
      description: "Free-text form submit regression fixture",
      category: "QA Form",
      items: [
        {
          id: "qfr-1",
          type: "open_text",
          prompt: "Type the name of a city for the form-submit probe.",
          acceptedAnswers: ["Lagos"],
          explanation: "Any accepted city works.",
          difficulty: "easy",
        },
      ],
    });
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Form Class Table",
      names: ["FormHost", "FormP2"],
      stage: false,
    });
    const { roomCode, seats, host } = table;
    const phone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-form", bag });
    try {
      await phone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      host.send({
        type: "room:start_game",
        gameId: "trivia",
        config: {
          packIds: [pack.id],
          subcategories: [],
          questionCount: 1,
          timePerQuestionSec: 30,
          mode: "solo",
          useRoomTeams: false,
          shuffleQuestions: false,
          autoAdvanceOnAllAnswered: false,
        },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("question", 5000);
      await sleep(350);
      await assertFormActionControls(phone.page, report, "Live free-text answer form (class P0A)");
      await probePrimaryFormSubmit(phone.page, report, "Live free-text answer form (class P0A)", {
        fillText: "Lagos",
        buttonRegex: /lock in|submit|answer/i,
        afterClick: async () => ({
          ok: host.view?.mySubmission?.textAnswer === "Lagos",
          detail: `mySubmission=${JSON.stringify(host.view?.mySubmission)}`,
        }),
      });
    } finally {
      await phone.ctx.close().catch(() => {});
    }
  },
};
