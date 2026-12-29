import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "doordrink",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-dd-1", type: "solo", prompt: `Do a dare about ${TOKEN_50} right now`, shots: 1, category: PACK_CAT_58, spice: "chill" },
    { id: "ql-dd-2", type: "table", prompt: `Everyone who knows ${TOKEN_50} take a pass`, shots: 1, category: PACK_CAT_58, spice: "chill" },
  ],
  async layout(ctx) {
    const { host, seats, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [packs.doordrink.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: false },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("card_active", 5000);
    await sleep(400);
    const spotIsHost = host.view?.spotlightPlayerId === seats[0].participantId;
    await auditLiveScreens("Do or Drink active", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: guestPhone.page, label: "guest" },
        { page: modPhone.page, label: "mod-gm" },
      ],
      ctaChecks:
        host.view?.card?.type === "solo" && spotIsHost
          ? [{ page: hostPhone.page, label: "hot-seat primary CTA", regex: /Did It|Pass|Completed/i }]
          : [],
    });
    await returnToLobby(host, ctx.all);
  },
};
