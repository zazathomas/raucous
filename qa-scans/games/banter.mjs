import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "banter",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-bn-1", prompt: `Caption when ${TOKEN_50} shows up`, category: PACK_CAT_58, roundType: "standard" },
    { id: "ql-bn-2", prompt: `Grand finale caption for ${TOKEN_50}`, category: PACK_CAT_58, roundType: "final" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "banter",
      config: { packIds: [packs.banter.id], roundCount: 2, writeSeconds: 35, voteSeconds: 20, matchupMode: "all_in" },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("writing", 5000);
    for (const [i, c] of [host, guests[0], guests[2], guests[3]].entries()) {
      c.action({ type: "submit_caption", text: `Caption #${i + 1}: When your friend brings a full suitcase to a two-hour hangout and starts charging rent.` });
    }
    await host.waitPhase("voting", 5000);
    await sleep(450);
    await auditLiveScreens("Banter All-In voting", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    host.action({ type: "gm_next" });
    await host.waitPhase("matchup_reveal", 5000);
    await sleep(400);
    await auditLiveScreens("Banter matchup_reveal", { phones: [{ page: hostPhone.page, label: "host" }] });
    host.action({ type: "gm_next" });
    await host.waitPhase("round_scores", 5000);
    await sleep(400);
    await auditLiveScreens("Banter round_scores", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },
};
