import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertRematchMinPlayerGate } from "../lib/auditors.mjs";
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

  /**
   * P0D class regression (generic helper across games): when competing players fall below
   * manifest minPlayers at victory, victory actions must gate Rematch and offer a role-switch
   * recovery or clear disabled reason; the recovery must start cleanly.
   */
  async regressionRematchGate({ report, tracker, browser, bag, manifest }) {
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Rematch Gate Class Table",
      names: ["NpatGateHost", "NpatGateP2"],
      stage: false,
    });
    const { roomCode, seats, host } = table;
    const phone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-rematch-npat", bag });
    try {
      await phone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      host.send({
        type: "room:start_game",
        gameId: "npat",
        config: { packId: "builtin-npat-classic", roundCount: 3, writeSeconds: 30, reviewSeconds: 30, allowGroupVeto: true },
      });
      await host.waitPhase("intro", 5000);
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      await host.waitFor((c) => c.self?.gmMode === "moderating", 3000);
      await sleep(180);
      host.action({ type: "end_game" });
      await host.waitView((v) => v.phase === "final_podium", 5000);
      await phone.page.waitForSelector("text=Switch to Playing", { timeout: 5000 }).catch(() => {});
      await sleep(350);
      const competing = (host.room?.participants || []).filter((p) => !(p.isGm && p.gmMode === "moderating")).length;
      await assertRematchMinPlayerGate(phone.page, report, "Finished game with competing below minPlayers (class P0D)", {
        minPlayers: manifest.minPlayers,
        competingCount: competing,
      });
      const switchBtn = phone.page.locator('button:has-text("Switch to Playing")').first();
      const switchVisible = (await switchBtn.count()) > 0 && (await switchBtn.isEnabled().catch(() => false));
      report.check("P2", "P0D", "Role-switch recovery control shown when switching GM to Playing satisfies minPlayers (class P0D)", switchVisible, `competing=${competing} min=${manifest.minPlayers}`);
      if (switchVisible) {
        await switchBtn.click();
        const restarted = await host.waitFor(
          (c) => c.activeGame !== null && c.activeGame.isFinished === false && c.view && c.view.phase !== "final_podium",
          5000,
        );
        await sleep(250);
        const phoneText = await phone.page.evaluate(() => document.body.innerText).catch(() => "");
        const errorShown = /NOT_ENOUGH_PLAYERS|needs at least .* competing/i.test(phoneText);
        report.check("P2", "P0D", "Role-switch recovery starts a rematch without NOT_ENOUGH_PLAYERS (class P0D)", restarted && !errorShown, `restarted=${restarted} errorShown=${errorShown}`);
      }
    } finally {
      await phone.ctx.close().catch(() => {});
    }
  },

};
