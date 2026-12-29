import { PACK_CAT_58 } from "../lib/stress.mjs";

export default {
  id: "wavelength",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    {
      id: "ql-wl-1",
      leftLabel: "SupercalifragilisticLeftLabelEnd",
      rightLabel: "AntidisestablishmentRightLabelEnd",
      category: PACK_CAT_58,
      difficulty: "medium",
    },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, guestPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "wavelength",
      config: {
        packIds: [packs.wavelength.id],
        mode: "teams",
        useRoomTeams: true,
        totalRounds: 2,
        clueTimeSec: 45,
        guessTimeSec: 45,
        betTimeSec: 20,
        enableStealBet: true,
      },
    });
    await host.waitPhase("clue", 5000);
    await sleep(400);
    await auditLiveScreens("Wavelength clue (58-char cat)", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
      ],
    });
    const psychic = [host, guests[0], guests[2], guests[3]].find((c) => c.view?.viewerRole === "psychic");
    if (psychic) {
      psychic.action({ type: "submit_clue", clue: "Right in the middle" });
      await host.waitPhase("guess", 5000);
      const guesser = [host, guests[0], guests[2], guests[3]].find((c) => c.view?.viewerRole === "guesser");
      if (guesser) {
        guesser.action({ type: "set_guess", position: 50, locked: true });
        await host.waitPhase("bet", 5000);
        await sleep(400);
        const oppPhone = host.view?.viewerRole === "opponent" ? hostPhone.page : guestPhone.page;
        await auditLiveScreens("Wavelength teams bet", {
          phones: [{ page: oppPhone, label: "opponent", blowoutSeverity: "P3" }],
          ctaChecks: [{ page: oppPhone, label: "LEFT/RIGHT bet CTA", regex: /LEFT|RIGHT/i, foldSeverity: "P3" }],
        });
      }
    }
    await returnToLobby(host, ctx.all);
  },
};
