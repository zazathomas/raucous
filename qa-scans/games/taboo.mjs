import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertRematchMinPlayerGate } from "../lib/auditors.mjs";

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

/**
   * P0D class regression: when competing players fall below the manifest minPlayers at
   * victory (e.g. a competing GM switches to moderating mid-game), victory actions must
   * not offer a plain enabled Rematch that errors NOT_ENOUGH_PLAYERS; they must offer a
   * role-switch recovery or disabled state with a clear inline reason.
   */
  async regressionRematchGate({ report, tracker, browser, bag, manifest }) {
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Rematch Gate Class Table",
      names: ["RematchHost", "RematchP2", "RematchP3", "RematchP4"],
      stage: false,
    });
    const { roomCode, seats, host } = table;
    const phone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-rematch", bag });
    try {
      await phone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      host.send({
        type: "room:start_game",
        gameId: "taboo",
        config: {
          packIds: ["builtin-taboo-lagos"],
          useRoomTeams: true,
          teamCount: 2,
          roundsPerTeam: 1,
          turnSeconds: 45,
          passLimit: 1,
        },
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
