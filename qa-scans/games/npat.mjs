import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertRematchMinPlayerGate, assertNoSecretLeak, assertPauseRejects } from "../lib/auditors.mjs";
export default {
  id: "npat",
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

  async secrets(ctx) {
    const { host, modGm, alice, bola, chidi, stage, all, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "npat",
      config: {
        packId: "builtin-npat-classic",
        roundCount: 3,
        writeSeconds: 45,
        reviewSeconds: 30,
        allowGroupVeto: true,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "advance_phase" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 10000)));
    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    const catId = alice.view.categories[0].id;
    const npatSecret = `${alice.view.roundLetter}QASECRET_NPAT_8821`;
    alice.action({ type: "update_answers", answers: { [catId]: npatSecret } });
    await modGm.waitView((v) => JSON.stringify(v.moderatorAnswers || "").includes(npatSecret), 4000);
    await sleep(150);

    for (const viewer of [host, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["writing"],
          forbiddenKeys: ["moderatorAnswers", "reviewBoard"],
          forbiddenSubstrings: [npatSecret],
        },
        report,
        `NPAT writing answer secrecy [${viewer.label}]`,
      );
    }
    report.check(
      "P2",
      "B1",
      "NPAT moderating GM sees moderatorAnswers during writing",
      JSON.stringify(modGm.view?.moderatorAnswers || "").includes(npatSecret),
    );

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { seats, host, p2, p3, p4, all, report, returnToLobby } = ctx;

    /* ================================================================== */
    /* C3 + C4: NPAT — pause holds writing + review, Cap! majority        */
    /*          stability on disconnect                                   */
    /* ================================================================== */
    host.send({
      type: "room:start_game",
      gameId: "npat",
      config: { packId: "builtin-npat-classic", roundCount: 3, writeSeconds: 45, reviewSeconds: 45, allowGroupVeto: true },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "advance_phase" });
    await host.waitPhase("writing", 10000);
    const letter = host.view.roundLetter;
    const cat0 = host.view.categories[0].id;

    // Pause during writing -> update_answers & lock_in rejected (Pass 4)
    host.action({ type: "pause_timer" });
    await p2.waitView((v) => v.paused === true, 4000);
    report.check("P2", "C3", "NPAT paused writing sets canWrite=false and canLockIn=false", p2.view?.canWrite === false && p2.view?.canLockIn === false);
    await assertPauseRejects(
      p2,
      [
        { name: "NPAT update_answers", action: { type: "update_answers", answers: { [cat0]: `${letter}lpha` } } },
        { name: "NPAT lock_in", action: { type: "lock_in", answers: { [cat0]: `${letter}lpha` } } },
      ],
      () => ({ phase: host.view?.phase, locked: host.view?.lockedInCount }),
      report,
      "NPAT writing paused",
    );
    host.action({ type: "resume_timer" });
    await p2.waitView((v) => v.paused === false, 4000);

    // All 4 lock in -> review
    host.action({ type: "lock_in", answers: { [cat0]: `${letter}lpha` } });
    p2.action({ type: "lock_in", answers: { [cat0]: `${letter}ravo` } });
    p3.action({ type: "lock_in", answers: { [cat0]: `${letter}harlie` } });
    p4.action({ type: "lock_in", answers: { [cat0]: `${letter}elta` } });
    await host.waitPhase("review", 5000);

    // Pause during review -> flag_answer & vote_veto rejected (Pass 10)
    host.action({ type: "pause_timer" });
    await p2.waitView((v) => v.paused === true, 4000);
    report.check("P2", "C3", "NPAT paused review sets canFlag=false", p2.view?.canFlag === false);
    await assertPauseRejects(
      p2,
      [{ name: "NPAT flag_answer", action: { type: "flag_answer", categoryId: cat0, targetParticipantId: seats[0].participantId } }],
      () => ({ cats: host.view?.reviewBoard?.categories?.[0]?.answers }),
      report,
      "NPAT review paused",
    );
    host.action({ type: "resume_timer" });
    await p2.waitView((v) => v.paused === false, 4000);

    // C4: Cap! majority must NOT silently shrink & flip answer when non-voting players disconnect (Pass 2)
    p2.action({ type: "flag_answer", categoryId: cat0, targetParticipantId: seats[0].participantId });
    await sleep(200);
    p3.action({ type: "vote_veto", categoryId: cat0, targetParticipantId: seats[0].participantId, vote: "keep" });
    await sleep(200);
    const ansBeforeDc = host.view?.reviewBoard?.categories?.find((c) => c.categoryId === cat0)?.answers?.find((a) => a.participantId === seats[0].participantId);
    // Disconnect p3 & p4 (not leaving) -> 1 strike vs 1 keep must NOT flip to struck!
    p4.close();
    await sleep(350);
    const ansAfterDc = host.view?.reviewBoard?.categories?.find((c) => c.categoryId === cat0)?.answers?.find((a) => a.participantId === seats[0].participantId);
    report.check(
      "P2",
      "C4",
      "NPAT Cap! review disconnect does not shrink denominator to flip Valid answer to Struck",
      ansBeforeDc?.status !== "struck" && ansAfterDc?.status !== "struck",
      `before=${ansBeforeDc?.status} after=${ansAfterDc?.status}`,
    );
    // Reconnect p4 on the same client so the shared hook table stays live for later adapters
    const p4FrameMark = p4.frames.length;
    p4.closed = false;
    await p4.connect();
    await p4.waitFor((c) => c.frames.length > p4FrameMark, 4000);
    await sleep(120);
    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { host, guestPhone, hostPhone, all, report, returnToLobby } = ctx;

    // NPAT Classic edition setup header must not hardcode "Naija notebook race" (Pass 6)
    await hostPhone.page.locator('button[aria-pressed]').filter({ hasText: "Name · Place" }).first().click();
    await hostPhone.page.waitForSelector("text=GM editable", { timeout: 8000 });
    await sleep(400);
    const classicPill = hostPhone.page.locator("button").filter({ hasText: /^Classic/i }).first();
    if (await classicPill.count()) {
      await classicPill.click();
      await sleep(300);
      const step1Txt = await hostPhone.page.evaluate(() => document.body.innerText);
      const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
      if (await nextBtn.count()) {
        await nextBtn.click();
        await sleep(250);
      }
      const step2Txt = await hostPhone.page.evaluate(() => document.body.innerText);
      const npatSetupTxt = `${step1Txt}\n${step2Txt}`;
      report.check("P2", "E2", "NPAT Classic edition setup header does not hardcode 'Naija notebook race'", !/naija notebook race/i.test(npatSetupTxt));
    }
    const npatBackBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await npatBackBtn.count()) {
      await npatBackBtn.click();
      await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 }).catch(() => {});
    }

    // 2. NPAT paused review static hint (Pass 11 P3)
    host.send({
      type: "room:start_game",
      gameId: "npat",
      config: { packId: "builtin-npat-classic", roundCount: 3, writeSeconds: 30, reviewSeconds: 30, allowGroupVeto: true },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "advance_phase" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 10000)));
    const npatLetter = host.view.roundLetter;
    const npatCat0 = host.view.categories[0].id;
    host.action({ type: "lock_in", answers: { [npatCat0]: `${npatLetter}lpha` } });
    host.action({ type: "advance_phase" });
    await Promise.all(all.map((c) => c.waitPhase("review", 6000)));
    host.action({ type: "pause_timer" });
    await host.waitView((v) => v.paused === true, 4000);
    await sleep(250);
    const npatPausedDom = await guestPhone.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E3",
      "NPAT paused review displays paused indicator and hides/disables Challenge button",
      /paused/i.test(npatPausedDom) && (await guestPhone.page.locator('button:has-text("Challenge")').count()) === 0,
    );
    await returnToLobby(host, all);
  },

};
