import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "imposter",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-im-1", word: TOKEN_50, category: PACK_CAT_58, difficulty: "easy", hint: "UnbrokenHintTokenTwentyFiveChars" },
    { id: "ql-im-2", word: "SecondUnbrokenImposterWordFortyCharsLong", category: PACK_CAT_58, difficulty: "easy", hint: "HintTwo" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "imposter",
      config: { packIds: [packs.imposter.id], roundCount: 1, imposterCount: 1, discussionDurationSec: 45, voteDurationSec: 25 },
    });
    await host.waitPhase("roles", 5000);
    await sleep(400);
    await auditLiveScreens("Imposter roles", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    for (const c of [host, guests[0], guests[2], guests[3]]) c.action({ type: "ack_role" });
    await host.waitPhase("clue_circle", 5000);
    await sleep(400);
    await auditLiveScreens("Imposter clue_circle", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },
};
