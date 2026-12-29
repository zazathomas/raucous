import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "taboo",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    {
      id: "ql-tb-1",
      word: TOKEN_50,
      forbidden: ["UnbrokenForbiddenWordOneThirtyChars", "UnbrokenForbiddenWordTwoThirtyChars", "ForbiddenThree"],
      category: PACK_CAT_58,
      difficulty: "easy",
    },
    {
      id: "ql-tb-2",
      word: "SecondTabooCardWordThirtyFiveCharsX",
      forbidden: ["ForbOne", "ForbTwo", "ForbThree"],
      category: PACK_CAT_58,
      difficulty: "easy",
    },
  ],
  async layout(ctx) {
    const { host, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "taboo",
      config: { packIds: [packs.taboo.id], useRoomTeams: true, roundsPerTeam: 1, turnSeconds: 60, passLimit: 2 },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "start_game", expectedPhase: "intro" });
    await host.waitPhase("handoff", 5000);
    host.action({ type: "start_turn", expectedPhase: "handoff" });
    await host.waitPhase("turn", 5000);
    await sleep(400);
    await auditLiveScreens("Taboo turn", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    host.action({ type: "end_turn" });
    await host.waitPhase("summary", 5000);
    await sleep(350);
    await auditLiveScreens("Taboo summary", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },
};
