import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "debate",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-db-1", motion: `Resolved that ${TOKEN_50} should always wrap cleanly`, category: PACK_CAT_58, difficulty: "easy" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "debate",
      config: { packIds: [packs.debate.id], mode: "teams", useRoomTeams: true, roundCount: 1, speakDurationSec: 30, judgeDurationSec: 20 },
    });
    await host.waitPhase("stance", 5000);
    await sleep(400);
    await auditLiveScreens("Debate teams stance", { phones: [{ page: hostPhone.page, label: "host" }] });
    for (const c of [host, guests[0], guests[2], guests[3]]) c.action({ type: "pick_stance", stance: "agree" });
    await host.waitPhase("speaking", 5000);
    host.action({ type: "gm_next", expectedPhase: "speaking" });
    await host.waitPhase("judging", 5000);
    host.action({ type: "gm_next", expectedPhase: "judging" });
    await host.waitPhase("verdict", 5000);
    await sleep(500);
    await auditLiveScreens("Debate verdict", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },
};
