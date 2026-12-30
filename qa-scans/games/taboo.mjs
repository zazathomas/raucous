import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import {
  assertRematchMinPlayerGate,
  assertNoSecretLeak,
  assertPauseRejects,
  assertDoubleTapAdvancesOnce,
  assertUiHygiene,
} from "../lib/auditors.mjs";

export default {
  id: "taboo",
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

  async secrets(ctx) {
    const { host, modGm, alice, bola, chidi, stage, all, tracker, report, tvPage, returnToLobby } = ctx;

    const tabooWord = "QASECRET_TABOO_WORD_7710";
    const tabooForb = ["QASECRET_FORB_A", "QASECRET_FORB_B", "QASECRET_FORB_C"];
    const tabooPack = await tracker.createPack({
      gameId: "taboo",
      title: "QAScan Secrets Taboo",
      description: "Sentinel taboo pack",
      category: "QA Secrets",
      items: [
        { id: "qs-tb-1", word: tabooWord, forbidden: tabooForb, category: "QA Secrets", difficulty: "easy" },
        { id: "qs-tb-2", word: "QASECRET_TABOO_WORD_7711", forbidden: ["QFORB1", "QFORB2", "QFORB3"], category: "QA Secrets", difficulty: "easy" },
      ],
    });

    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "taboo",
      config: {
        packIds: [tabooPack.id],
        useRoomTeams: false,
        teamCount: 2,
        roundsPerTeam: 1,
        turnSeconds: 45,
        passLimit: 2,
        tabooPenalty: 1,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "start_game", expectedPhase: "intro" });
    await Promise.all(all.map((c) => c.waitPhase("handoff", 6000)));

    // Nobody gets card in intro/handoff
    for (const viewer of [host, alice, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["intro", "handoff"],
          forbiddenKeys: ["currentCard"],
          forbiddenSubstrings: [tabooWord, ...tabooForb],
        },
        report,
        `Taboo intro/handoff [${viewer.label}]`,
      );
    }

    const turnMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.action({ type: "start_turn", expectedPhase: "handoff" });
    await Promise.all(all.map((c) => c.waitPhase("turn", 6000)));
    await sleep(200);

    const clueGiver = [host, alice, bola, chidi].find((c) => c.view?.viewerRole === "clue_giver");
    const guessers = [host, alice, bola, chidi].filter((c) => c.view?.viewerRole === "guesser");
    const buzzers = [host, alice, bola, chidi].filter((c) => c.view?.viewerRole === "buzzer_police");
    const activeCard = clueGiver?.view?.currentCard;

    report.check(
      "P2",
      "B1",
      "Taboo clue-giver, buzzer police, and moderating GM see active card",
      !!activeCard && buzzers.every((b) => b.view?.currentCard?.word === activeCard.word) && modGm.view?.currentCard?.word === activeCard.word,
      `word=${activeCard?.word}`,
    );

    for (const viewer of [...guessers, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: turnMarks[viewer.label],
          phases: ["turn"],
          forbiddenKeys: ["currentCard", "forbidden"],
          forbiddenSubstrings: [activeCard?.word, ...(activeCard?.forbidden || [])],
        },
        report,
        `Taboo turn guesser/stage secrecy [${viewer.label}:${viewer.view?.viewerRole}]`,
      );
    }

    const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
    report.check(
      "P1",
      "B1",
      "Taboo TV DOM never shows secret card word or forbidden words during turn",
      !tvDom.includes(activeCard?.word) && !(activeCard?.forbidden || []).some((f) => tvDom.includes(f)),
    );

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { host, p2, p3, p4, all, hostPhone, tracker, report, returnToLobby } = ctx;

    const tabooPack = await tracker.createPack({
      gameId: "taboo",
      title: "QAScan Guards Taboo",
      description: "6 cards for double-tap testing",
      category: "QA Guards",
      items: Array.from({ length: 6 }, (_, i) => ({
        id: `qg-tb-${i + 1}`,
        word: `GuardCard${i + 1}`,
        forbidden: [`ForbA${i}`, `ForbB${i}`, `ForbC${i}`],
        category: "QA Guards",
        difficulty: "easy",
      })),
    });

    host.send({
      type: "room:start_game",
      gameId: "taboo",
      config: {
        packIds: [tabooPack.id],
        useRoomTeams: false,
        teamCount: 2,
        roundsPerTeam: 1,
        turnSeconds: 60,
        passLimit: 2,
        tabooPenalty: 1,
      },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "start_game", expectedPhase: "intro" });
    await host.waitPhase("handoff", 5000);
    host.action({ type: "start_turn", expectedPhase: "handoff" });
    await host.waitPhase("turn", 5000);
    await sleep(500);

    // Pause contract on Taboo turn
    host.action({ type: "pause_timer" });
    await host.waitView((v) => v.paused === true, 4000);
    const clueGiver = [host, p2, p3, p4].find((c) => c.view?.viewerRole === "clue_giver");
    const buzzer = [host, p2, p3, p4].find((c) => c.view?.viewerRole === "buzzer_police");
    await assertPauseRejects(
      clueGiver,
      [
        { name: "Taboo got_it", action: { type: "got_it" } },
        { name: "Taboo pass", action: { type: "pass" } },
      ],
      () => ({ histLen: (host.view?.turnHistory || []).length, card: clueGiver.view?.currentCard?.id }),
      report,
      "Taboo turn paused",
    );
    await assertPauseRejects(
      buzzer,
      [{ name: "Taboo buzz_taboo", action: { type: "buzz_taboo" } }],
      () => ({ histLen: (host.view?.turnHistory || []).length, card: clueGiver.view?.currentCard?.id }),
      report,
      "Taboo turn paused (buzzer)",
    );
    host.action({ type: "resume_timer" });
    await host.waitView((v) => v.paused === false, 4000);
    await sleep(500);

    // UI double-tap on Taboo Got It +1 (host is first clue-giver)
    if (host.view?.viewerRole === "clue_giver") {
      const gotItBtn = hostPhone.page.locator('button:has-text("Got It")').first();
      await gotItBtn.waitFor({ timeout: 5000 });
      await assertDoubleTapAdvancesOnce(
        hostPhone.page,
        gotItBtn,
        {
          getSnapshot: () => ({ histLen: (host.view?.turnHistory || []).length, teamScore: host.view?.teams?.[0]?.score ?? 0 }),
          isSingleAdvance: (b, a) => a.histLen === b.histLen + 1 && a.teamScore === b.teamScore + 1,
          driftPx: 8,
          gapMs: 50,
          settleMs: 450,
        },
        report,
        "Taboo PlayerView Got It rapid double-tap resolves 1 card",
      );
      // Deliberate tap after >500ms MUST resolve the 2nd card
      await sleep(520);
      const beforeDelib = (host.view?.turnHistory || []).length;
      await gotItBtn.click();
      await sleep(300);
      report.check(
        "P2",
        "C1",
        "Taboo PlayerView deliberate Got It (>500ms) resolves next card",
        (host.view?.turnHistory || []).length === beforeDelib + 1,
        `before=${beforeDelib} after=${(host.view?.turnHistory || []).length}`,
      );
    }

    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { hostPhone, report } = ctx;

    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "Taboo" }).first().click();
    await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 8000 });
    await sleep(300);

    const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E2",
      "Taboo Dedicated Setup decks step labels 'Category / Edition' without 'Subcategory'",
      /Category \/ Edition/i.test(setupTxt) && !/subcategor(y|ies)/i.test(setupTxt),
      (setupTxt.match(/.{0,30}subcategor.{0,30}/i) || ["clean"])[0],
    );

    const editionPills = hostPhone.page.locator('[role="group"][aria-label="Category or edition"] button[aria-pressed]');
    const pillCount = await editionPills.count();
    const pillLabels = await editionPills.allInnerTexts();
    report.check(
      "P2",
      "E2",
      "Taboo setup edition filter pills render cleanly without 'Subcategory'",
      pillCount > 0 && pillLabels.every((label) => label.trim().length > 0 && !/subcategor/i.test(label)),
      `pills=${pillCount} sample=${JSON.stringify(pillLabels.slice(0, 3))}`,
    );

    await assertUiHygiene(hostPhone.page, report, "Taboo Copy Setup [decks]");

    const backBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await backBtn.count()) {
      await backBtn.click();
    }
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 });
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
