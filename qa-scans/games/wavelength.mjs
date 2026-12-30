import { PACK_CAT_58 } from "../lib/stress.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertUiHygiene } from "../lib/auditors.mjs";

export default {
  id: "wavelength",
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

  /**
   * B1: Wavelength targetPos and opposing bets must not leak to non-psychic players,
   * the playing GM, or the Big Screen stage.
   */
  async secrets(ctx) {
    const { host, alice, bola, chidi, modGm, stage, all, report, returnToLobby } = ctx;
    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "wavelength",
      config: {
        packIds: ["wavelength-global-vibes"],
        mode: "teams",
        useRoomTeams: false,
        teamCount: 2,
        totalRounds: 2,
        clueTimeSec: 45,
        guessTimeSec: 45,
        betTimeSec: 20,
        enableStealBet: true,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("clue", 6000)));
    await sleep(150);

    const competing = [host, alice, bola, chidi];
    const psychic = competing.find((c) => c.view?.viewerRole === "psychic");
    const targetPos = psychic?.view?.targetPos;
    report.check(
      "P2",
      "B1",
      "Wavelength psychic & moderating GM see targetPos in clue phase",
      typeof targetPos === "number" && modGm.view?.targetPos === targetPos,
      `psychicTarget=${targetPos} modTarget=${modGm.view?.targetPos}`,
    );

    // Submit clue -> guess -> lock guess -> bet
    psychic.action({ type: "submit_clue", clue: "Lukewarm" });
    await Promise.all(all.map((c) => c.waitPhase("guess", 6000)));
    const guesser = competing.find((c) => c.view?.viewerRole === "guesser");
    guesser.action({ type: "set_guess", position: 42, locked: true });
    await Promise.all(all.map((c) => c.waitPhase("bet", 6000)));
    await sleep(150);

    for (const viewer of [...competing, stage]) {
      if (viewer === psychic) continue;
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["clue", "guess", "bet"],
          forbiddenKeys: ["targetPos"],
          customCheck: (v) => (v.roundResult?.targetPos !== undefined ? "roundResult.targetPos leaked" : null),
        },
        report,
        `Wavelength targetPos secrecy [${viewer.label}:${viewer.view?.viewerRole}]`,
      );
    }

    await returnToLobby(host, all);
  },

  /**
   * C4: Wavelength Teams bet panel must NOT list the bettor's own team as a rival.
   */
  async guards(ctx) {
    const { roomCode, seats, host, p2, p3, p4, all, browser, bag, tracker, report, returnToLobby } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "wavelength",
      config: {
        packIds: ["wavelength-global-vibes"],
        mode: "teams",
        useRoomTeams: false,
        teamCount: 2,
        totalRounds: 2,
        clueTimeSec: 45,
        guessTimeSec: 45,
        betTimeSec: 20,
        enableStealBet: true,
      },
    });
    await host.waitPhase("clue", 5000);
    const activeClients = [host, p2, p3, p4].filter((c) => !c.closed);
    const psychic = activeClients.find((c) => c.view?.viewerRole === "psychic");
    if (psychic) {
      psychic.action({ type: "submit_clue", clue: "Balanced" });
      await host.waitPhase("guess", 5000);
      const guesser = activeClients.find((c) => c.view?.viewerRole === "guesser");
      if (guesser) {
        guesser.action({ type: "set_guess", position: 50, locked: true });
        await host.waitPhase("bet", 5000);
        const bettor = activeClients.find((c) => c.view?.viewerRole === "opponent");
        if (bettor) {
          const myTeamId = bettor.view?.myTeamId;
          const oppStatus = bettor.view?.opposingBetStatus || [];
          // In a 2-team game, bettor's own team is the only opposing team, so UI shouldn't list own team under "Other rivals"
          const oppPhone = await openPhone(browser, tracker, {
            path: `/room/${roomCode}`,
            session: seats.find((s) => s.participantId === bettor.self.participantId),
            theme: "riso",
            label: "guards-wl-bet",
            bag,
          });
          await oppPhone.page.waitForTimeout(800);
          const myTeamName = (bettor.view?.teams || []).find((t) => t.id === myTeamId)?.name;
          const betDom = await oppPhone.page.evaluate(() => document.body.innerText);
          const hasOwnTeamThinking = myTeamName && new RegExp(`${myTeamName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*thinking`, "i").test(betDom);
          report.check(
            "P2",
            "C4",
            "Wavelength Teams bet panel does not list bettor's own team as a thinking rival (Pass 18 WL-1)",
            !hasOwnTeamThinking,
            `myTeam=${myTeamName} oppStatus=${oppStatus.length}`,
          );
          await oppPhone.ctx.close();
        }
      }
    }
    await returnToLobby(host, all);
  },

  /**
   * E2/E5: On The Dial Dedicated Setup Flow copy hygiene: pack selector must be
   * labelled "Category / Edition" (no stale "Subcategory") and the screen must pass
   * UI hygiene (no broken interpolation, raw emoji icons, uppercase timers).
   */
  async copy(ctx) {
    const { hostPhone, report } = ctx;
    await hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "On The Dial" }).first().click();
    await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 10000 });
    await sleep(300);
    const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E2",
      "On The Dial setup panel labels the pack selector 'Category / Edition' (no stale 'Subcategory')",
      /Category\s*\/\s*Edition/i.test(setupTxt) && !/\bsubcategor/i.test(setupTxt),
      (setupTxt.match(/.{0,30}(Category\s*\/\s*Edition|subcategor\w*).{0,30}/i) || ["not found"])[0].replace(/\s+/g, " "),
    );
    await assertUiHygiene(hostPhone.page, report, "Wavelength Copy Setup [packs]");
    const backBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await backBtn.count()) {
      await backBtn.click();
      await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 }).catch(() => {});
    }
  },
};
