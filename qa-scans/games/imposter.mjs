import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import {
  assertSecretGateLocked,
  assertNoSecretLeak,
  assertDoubleTapAdvancesOnce,
  assertUiHygiene,
} from "../lib/auditors.mjs";

export default {
  id: "imposter",
  stressItems: [
    { id: "ql-im-1", word: TOKEN_50, category: PACK_CAT_58, difficulty: "easy", hint: "UnbrokenHintTokenTwentyFiveChars" },
    { id: "ql-im-2", word: "SecondUnbrokenImposterWordFortyCharsLong", category: PACK_CAT_58, difficulty: "easy", hint: "HintTwo" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "imposter",
      config: { packIds: [packs.imposter.id], roundCount: 1, imposterCount: 1, discussionDurationSec: 45, voteDurationSec: 25 },
    });
    await host.waitPhase("roles", 5000);
    await sleep(400);
    await auditLiveScreens("Imposter roles", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    for (const c of [host, guests[0], guests[2], guests[3]]) c.action({ type: "ack_role" });
    await host.waitPhase("clue_circle", 5000);
    await sleep(400);
    await auditLiveScreens("Imposter clue_circle", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { seats, host, modGm, alice, bola, chidi, stage, all, tracker, report, returnToLobby } = ctx;

    const imposterSentinel = "QASECRET_IMPOSTER_WORD_6610";
    const imposterPack = await tracker.createPack({
      gameId: "imposter",
      title: "QAScan Secrets Imposter",
      description: "Sentinel imposter pack",
      category: "QA Secrets",
      items: [
        { id: "qs-im-1", word: imposterSentinel, category: "QA Secrets", difficulty: "easy", hint: "SentinelHint" },
        { id: "qs-im-2", word: "QASECRET_IMPOSTER_WORD_6611", category: "QA Secrets", difficulty: "easy", hint: "SentinelHint2" },
      ],
    });

    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "imposter",
      config: {
        packIds: [imposterPack.id],
        roundCount: 2,
        imposterCount: 1,
        showImposterCategoryHint: true,
        impostersKnowEachOther: true,
        discussionDurationSec: 60,
        voteDurationSec: 30,
        autoRevealOnAllVoted: false,
        difficultyFilter: "all",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("roles", 6000)));
    await sleep(150);

    const competing = [host, alice, bola, chidi];
    const imposterClient = competing.find((c) => c.view?.myRole === "imposter");
    const crewClients = competing.filter((c) => c.view?.myRole === "crewmate");
    const crewWord = crewClients[0]?.view?.mySecretWord;

    report.check(
      "P2",
      "B1",
      "Imposter moderating GM sees moderatorSecret (word + imposters)",
      modGm.view?.moderatorSecret?.word === crewWord && (modGm.view?.moderatorSecret?.imposters?.length || 0) === 1,
      `modWord=${modGm.view?.moderatorSecret?.word}`,
    );

    // Imposter & Stage must never see secretWord
    for (const viewer of [imposterClient, stage].filter(Boolean)) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["roles"],
          forbiddenKeys: ["mySecretWord", "moderatorSecret", "fellowImposters", "imposterIds"],
          forbiddenSubstrings: [crewWord],
        },
        report,
        `Imposter roles word secrecy [${viewer.label}]`,
      );
    }
    // Crewmates & Playing GM must never see moderatorSecret or imposterIds
    for (const viewer of [host, ...crewClients]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["roles"],
          forbiddenKeys: ["moderatorSecret", "moderatorVoteProgress", "imposterIds"],
        },
        report,
        `Imposter roles identity secrecy [${viewer.label}]`,
      );
    }

    // Advance to voting & cast 1 vote -> verify unrevealed votes stay hidden from Playing GM/players/Stage
    for (const c of competing) c.action({ type: "ack_role" });
    await Promise.all(all.map((c) => c.waitPhase("clue_circle", 6000)));
    host.action({ type: "gm_next", expectedPhase: "clue_circle" });
    await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
    const voteMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    const targetId = seats.find((s) => s.nickname === "Chidi").participantId;
    alice.action({ type: "submit_vote", targetParticipantId: targetId });
    await modGm.waitView((v) => Array.isArray(v.moderatorVoteProgress) && v.moderatorVoteProgress.some((x) => x.targetId !== null), 4000);
    await sleep(150);

    for (const viewer of [host, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: voteMarks[viewer.label],
          phases: ["voting"],
          forbiddenKeys: ["moderatorSecret", "moderatorVoteProgress", "reveal"],
        },
        report,
        `Imposter voting secrecy [${viewer.label}]`,
      );
    }
    report.check(
      "P2",
      "B1",
      "Imposter moderating GM sees moderatorVoteProgress",
      Array.isArray(modGm.view?.moderatorVoteProgress) && modGm.view.moderatorVoteProgress.some((x) => x.targetId === targetId),
    );

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { host, p2, p3, p4, byId, all, hostPhone, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "imposter",
      config: {
        packIds: ["builtin-imposter-everyday"],
        roundCount: 2,
        imposterCount: 1,
        showImposterCategoryHint: true,
        impostersKnowEachOther: true,
        discussionDurationSec: 60,
        voteDurationSec: 30,
        autoRevealOnAllVoted: false,
        difficultyFilter: "all",
      },
    });
    await host.waitPhase("roles", 5000);
    await sleep(200);

    // Raw-WS double gm_skip_round -> dealVersion bumps by 1, deliberate >450ms bumps again
    const dv0 = host.view.dealVersion;
    host.action({ type: "gm_skip_round" });
    host.action({ type: "gm_skip_round" });
    await sleep(450);
    const dvAfter = host.view.dealVersion;
    report.check("P2", "C1", "Imposter raw-WS double gm_skip_round debounced to 1 re-deal", dvAfter === dv0 + 1, `dv: ${dv0} -> ${dvAfter}`);
    await sleep(60);
    host.action({ type: "gm_skip_round" });
    await sleep(300);
    report.check("P2", "C1", "Imposter deliberate gm_skip_round (>450ms) succeeds", host.view.dealVersion === dvAfter + 1, `dv=${host.view.dealVersion}`);

    // Ack roles -> clue_circle
    for (const c of [host, p2, p3, p4]) c.action({ type: "ack_role" });
    await host.waitPhase("clue_circle", 5000);
    await sleep(200);

    // Raw-WS double next_speaker -> advances speakerIndex by 1 (not 2)
    const sp0 = byId.get(host.view.currentSpeakerId);
    sp0.action({ type: "next_speaker" });
    sp0.action({ type: "next_speaker" });
    await sleep(250);
    report.check("P2", "C1", "Imposter raw-WS double next_speaker advances speaker index by 1", host.view.currentSpeakerIndex === 1, `idx=${host.view.currentSpeakerIndex}`);

    // Pause in clue_circle -> timer paused
    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === true, 4000);
    report.check("P2", "C3", "Imposter clue_circle pause freezes discussion timer", host.view.paused === true && (host.timers || []).every((t) => t.paused === true));
    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === false, 4000);
    await sleep(450);

    // UI double-tap "Open Voting" must land in voting (NOT skip into reveal!) (Pass 7)
    const openVoteBtn = hostPhone.page.locator('button:has-text("Open Voting")').first();
    if (await openVoteBtn.count()) {
      await assertDoubleTapAdvancesOnce(
        hostPhone.page,
        openVoteBtn,
        {
          getSnapshot: () => ({ phase: host.view?.phase }),
          isSingleAdvance: (b, a) => b.phase === "clue_circle" && a.phase === "voting",
          driftPx: 8,
          gapMs: 55,
          settleMs: 450,
        },
        report,
        "Imposter Open Voting rapid double-tap stops at voting (does not jump to reveal)",
      );
    }

    // C4: If sole imposter switches to Moderating GM mid-round (or leaves), round must reconcile (not void/stuck) (Pass 5)
    await returnToLobby(host, all);
    // Force fresh round in roles; promote current imposter and switch them to moderating
    host.send({
      type: "room:start_game",
      gameId: "imposter",
      config: { packIds: ["builtin-imposter-everyday"], roundCount: 2, imposterCount: 1, discussionDurationSec: 60, voteDurationSec: 30 },
    });
    await Promise.all([host, p2, p3, p4].map((c) => c.waitPhase("roles", 5000)));
    await sleep(120);
    const impClient = [host, p2, p3, p4].find((c) => c.view?.myRole === "imposter");
    const impId = impClient.self.participantId;
    const dvBeforeSwitch = host.view.dealVersion;
    if (impClient !== host) {
      host.send({ type: "room:set_gm", targetParticipantId: impId, isGm: true });
      await impClient.waitFor((c) => c.self?.isGm === true, 4000);
    }
    impClient.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await sleep(500);
    const remainingCompeting = [host, p2, p3, p4].filter((c) => c !== impClient);
    const newImposterCount = remainingCompeting.filter((c) => c.view?.myRole === "imposter").length;
    report.check(
      "P2",
      "C4",
      "Imposter reconciles/redeals when sole imposter switches to Moderating GM",
      newImposterCount === 1 || host.view?.phase === "reveal" || host.view?.dealVersion > dvBeforeSwitch,
      `newImposterCount=${newImposterCount} dv=${dvBeforeSwitch}->${host.view?.dealVersion} phase=${host.view?.phase}`,
    );
    // Restore impClient back to playing (and non-GM if not host)
    impClient.send({ type: "room:set_gm_mode", gmMode: "playing" });
    if (impClient !== host) {
      host.send({ type: "room:set_gm", targetParticipantId: impId, isGm: false });
    }
    await sleep(250);
    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { hostPhone, report } = ctx;

    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "Imposter" }).first().click();
    await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 8000 });
    await sleep(300);

    const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E2",
      "Imposter Dedicated Setup decks step renders 'Word Decks & Editions' without 'Subcategory'",
      /Word Decks & Editions/i.test(setupTxt) && !/subcategor(y|ies)/i.test(setupTxt),
      (setupTxt.match(/.{0,30}subcategor.{0,30}/i) || ["clean"])[0],
    );

    const deckPills = hostPhone.page.locator('[data-setup-wizard="true"] button[aria-pressed]');
    const deckCount = await deckPills.count();
    const deckLabels = await deckPills.allInnerTexts();
    report.check(
      "P2",
      "E2",
      "Imposter setup edition/deck pills render cleanly without 'Subcategory'",
      deckCount > 0 && deckLabels.every((label) => label.trim().length > 0 && !/subcategor/i.test(label)),
      `pills=${deckCount} sample=${JSON.stringify(deckLabels.slice(0, 2))}`,
    );

    await assertUiHygiene(hostPhone.page, report, "Imposter Copy Setup [decks]");

    const backBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await backBtn.count()) {
      await backBtn.click();
    }
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 });
  },

  /**
   * P0B class regression: a secret reveal card must be shielded by default, Ready/ack must be
   * locked until a fresh peek, and a server deal-version change must automatically re-shield
   * and re-lock the gate (never flash the new secret or bypass peek-to-ready).
   */
  async regressionSecretReset({ report, tracker, browser, bag }) {
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Secret Gate Class Table",
      names: ["ShieldHost", "ShieldP2", "ShieldP3", "ShieldP4"],
      stage: false,
    });
    const { roomCode, seats, host } = table;
    const phone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-secret", bag });
    try {
      await phone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: {
          packIds: ["builtin-imposter-everyday"],
          roundCount: 2,
          imposterCount: 1,
          showImposterCategoryHint: true,
          impostersKnowEachOther: true,
          discussionDurationSec: 60,
          voteDurationSec: 30,
          autoRevealOnAllVoted: false,
          difficultyFilter: "all",
        },
      });
      await host.waitPhase("roles", 5000);
      await sleep(400);
      const markersFor = (view) => {
        const m = [];
        if (view?.mySecretWord) m.push(view.mySecretWord);
        if (view?.myRole === "imposter") {
          m.push("YOU ARE THE IMPOSTER");
          m.push("Blend in. Listen close. Survive the vote.");
        }
        return m;
      };
      const firstMarkers = markersFor(host.view);
      const revealRe = /reveal|peek/i;
      const readyRe = /ready/i;
      await assertSecretGateLocked(phone.page, report, "Secret reveal gate before first peek (class P0B)", {
        secretMarkers: firstMarkers,
        revealRegex: revealRe,
        readyRegex: readyRe,
      });
      const revealBtn = phone.page.locator("button").filter({ hasText: /Tap to Reveal Your Secret Role|Reveal My Card|Peek My Secret Card/i }).first();
      await revealBtn.click();
      await sleep(200);
      const readyBtn = phone.page.locator("button").filter({ hasText: /I've Seen My Role|Ready/i }).first();
      const enabledAfterPeek = (await readyBtn.count()) > 0 && (await readyBtn.isEnabled().catch(() => false));
      report.check("P1", "P0B", "Secret reveal gate unlocks Ready after a fresh peek (class P0B)", enabledAfterPeek, `readyEnabled=${enabledAfterPeek}`);

      const dvBefore = host.view?.dealVersion;
      host.action({ type: "gm_skip_round" });
      const redealt = await host.waitView((v) => typeof v?.dealVersion === "number" && v.dealVersion > dvBefore, 4000);
      await sleep(400);
      const combinedMarkers = [...new Set([...firstMarkers, ...markersFor(host.view)])];
      await assertSecretGateLocked(phone.page, report, "Secret reveal gate after deal-version change (class P0B)", {
        secretMarkers: combinedMarkers,
        revealRegex: revealRe,
        readyRegex: readyRe,
      });
      const revealBtn2 = phone.page.locator("button").filter({ hasText: /Tap to Reveal Your Secret Role|Reveal My Card|Peek My Secret Card/i }).first();
      await revealBtn2.click();
      await sleep(200);
      const readyBtn2 = phone.page.locator("button").filter({ hasText: /I've Seen My Role/i }).first();
      const readyEnabled2 = (await readyBtn2.count()) > 0 && (await readyBtn2.isEnabled().catch(() => false));
      report.check("P1", "P0B", "Secret reveal gate reopens cleanly after fresh peek post-redeal (class P0B)", redealt && readyEnabled2, `redealt=${redealt} readyEnabled=${readyEnabled2}`);
      if (readyEnabled2) await readyBtn2.click();
      await host.waitFor((c) => (c.view?.readyParticipantIds || []).includes(seats[0].participantId), 2500).catch(() => {});
      report.check("P1", "P0B", "Fresh peek allows ready/ack after deal-version change (class P0B)", (host.view?.readyParticipantIds || []).includes(seats[0].participantId), `ready=${JSON.stringify(host.view?.readyParticipantIds || [])}`);
    } finally {
      await phone.ctx.close().catch(() => {});
    }
  },
};
