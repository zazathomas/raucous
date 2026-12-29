import { PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "npat",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-np-1", label: "Name", placeholder: "e.g. Ada" },
    { id: "ql-np-2", label: "Place", placeholder: "e.g. Lagos" },
    { id: "ql-np-3", label: "Animal", placeholder: "e.g. Antelope" },
    { id: "ql-np-4", label: "Thing", placeholder: "e.g. Anchor" },
  ],
  async layout(ctx) {
    const { host, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "npat",
      config: { packId: packs.npat.id, roundCount: 3, writeSeconds: 30, reviewSeconds: 30, allowGroupVeto: true },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "advance_phase" });
    await host.waitPhase("writing", 10000);
    const letter = host.view.roundLetter;
    const cat0 = host.view.categories[0].id;
    host.action({ type: "lock_in", answers: { [cat0]: `${letter}lpha` } });
    host.action({ type: "advance_phase" });
    await host.waitPhase("review", 5000);
    await sleep(400);
    await auditLiveScreens("NPAT review (80-char pack title)", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: modPhone.page, label: "mod-gm" },
      ],
      tvAllowScroll: true,
    });
    host.action({ type: "advance_phase" });
    await host.waitView((v) => v.phase === "round_scores" || v.phase === "podium", 5000);
    await sleep(400);
    await auditLiveScreens("NPAT round_scores (80-char pack title)", {
      phones: [{ page: hostPhone.page, label: "host", blowoutSeverity: "P3" }],
    });
    await returnToLobby(host, ctx.all);
  },
};
