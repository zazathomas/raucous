import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "charades",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-ch-1", text: `ActingOut${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
    { id: "ql-ch-2", text: `SecondAct${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
  ],
  async layout(ctx) {
    const { host, byId, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "charades",
      config: { packIds: [packs.charades.id], mode: "teams", useRoomTeams: true, turnDurationSec: 60, turnsPerPlayer: 1 },
    });
    await host.waitPhase("ready", 5000);
    const actorC = byId.get(host.view.currentActor.id);
    actorC.action({ type: "actor_ready" });
    await Promise.all([host, actorC].map((c) => c.waitPhase("acting", 5000)));
    actorC.action({ type: "mark_got_it" });
    await sleep(400);
    await auditLiveScreens("Charades acting", {
      phones: [
        { page: hostPhone.page, label: "playing-gm" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    host.action({ type: "gm_next", expectedPhase: "acting" });
    await host.waitPhase("turn_summary", 5000);
    await sleep(400);
    await auditLiveScreens("Charades turn recap", {
      phones: [
        { page: hostPhone.page, label: "playing-gm" },
        { page: guestPhone.page, label: "guest" },
      ],
    });
    await returnToLobby(host, ctx.all);
  },
};
