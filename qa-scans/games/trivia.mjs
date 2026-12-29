import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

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
};
