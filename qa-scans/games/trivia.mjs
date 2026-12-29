import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertFormActionControls, probePrimaryFormSubmit } from "../lib/auditors.mjs";

export default {
  id: "trivia",
  inlineCoverage: ["secrets", "guards", "copy"],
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
