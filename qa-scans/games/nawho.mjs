import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "nawho",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [{ id: "ql-nw-1", prompt: `Most likely to say ${TOKEN_50} at dinner?`, category: PACK_CAT_58, spice: "chaos" }],
  async layout(ctx) {
    const { host, guests, seats, packs, hostPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "nawho",
      config: { packIds: [packs.nawho.id], roundCount: 5, voteSeconds: 30, defendSeconds: 15, allowSelfVote: false },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("voting", 5000);
    await sleep(400);
    await auditLiveScreens("Nawho voting", { phones: [{ page: hostPhone.page, label: "host" }] });
    for (const c of [host, guests[0], guests[2], guests[3]]) {
      c.action({ type: "cast_vote", targetId: c === host ? seats[1].participantId : seats[0].participantId });
    }
    await host.waitPhase("reveal", 5000);
    host.action({ type: "gm_end_game" });
    await host.waitPhase("podium", 5000);
    await sleep(400);
    await auditLiveScreens("Nawho podium", { phones: [{ page: hostPhone.page, label: "host", blowoutSeverity: "P3" }] });
    await returnToLobby(host, ctx.all);
  },
};
