import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { openPhone, openStage } from "../lib/browser.mjs";
import { assertNoSecretLeak, assertDoubleTapAdvancesOnce, assertUiHygiene } from "../lib/auditors.mjs";

export default {
  id: "charades",
  stressItems: [
    { id: "ql-ch-1", text: `ActingOut${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
    { id: "ql-ch-2", text: `SecondAct${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
  ],
  async layout(ctx) {
    const { host, byId, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "charades",
      config: { packIds: [packs.charades.id], mode: "teams", useRoomTeams: true, turnDurationSec: 60, turnsPerPlayer: 1 },
    });
    await host.waitPhase("ready", 5000);
    const actorC = byId.get(host.view.currentActor.id);
    actorC.action({ type: "actor_ready" });
    await Promise.all([host, actorC].map((c) => c.waitPhase("acting", 5000)));
    actorC.action({ type: "mark_got_it" });
    await sleep(400);
    await auditLiveScreens("Charades acting", {
      phones: [
        { page: hostPhone.page, label: "playing-gm" },
        { page: modPhone.page, label: "mod-gm" },
      ],
    });
    host.action({ type: "gm_next", expectedPhase: "acting" });
    await host.waitPhase("turn_summary", 5000);
    await sleep(400);
    await auditLiveScreens("Charades turn recap", {
      phones: [
        { page: hostPhone.page, label: "playing-gm" },
        { page: guestPhone.page, label: "guest" },
      ],
    });
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { roomCode, seats, host, modGm, alice, bola, chidi, stage, all, byId, browser, bag, tracker, report, returnToLobby } = ctx;
    const charadesSentinel = "QASECRET_CHARADES_PROMPT_5510";
    const charadesPack = await tracker.createPack({
      gameId: "charades",
      title: "QAScan Secrets Charades",
      description: "Sentinel charades pack",
      category: "QA Secrets",
      items: [
        { id: "qs-ch-1", text: charadesSentinel, category: "QA Secrets", difficulty: "easy" },
        { id: "qs-ch-2", text: "QASECRET_CHARADES_PROMPT_5511", category: "QA Secrets", difficulty: "easy" },
      ],
    });

    const ownsGmPhone = !ctx.gmPhone;
    const ownsTvPage = !ctx.tvPage;
    const gmPhone = ctx.gmPhone ?? await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "secrets-playing-gm",
      bag,
    });
    const tvPage = ctx.tvPage ?? await openStage(browser, tracker, {
      roomCode,
      theme: "riso",
      label: "secrets-stage",
      bag,
    });
    if (ownsGmPhone) await gmPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "charades",
      config: {
        packIds: [charadesPack.id],
        mode: "solo",
        useRoomTeams: false,
        turnDurationSec: 60,
        turnsPerPlayer: 1,
        maxSkipsPerTurn: 2,
        difficultyFilter: "all",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));
    await sleep(150);
    // Nobody (not even actor) should see activePrompt during ready
    for (const viewer of [host, alice, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["ready"],
          forbiddenKeys: ["activePrompt"],
          forbiddenSubstrings: [charadesSentinel, "QASECRET_CHARADES_PROMPT_5511"],
        },
        report,
        `Charades ready phase [${viewer.label}]`,
      );
    }

    // Ensure actor is NOT PlayGM so we also verify Playing GM gets stripped prompt when guessing
    const actorId = host.view.currentActor?.id;
    if (actorId === seats[0].participantId) {
      const otherSeat = seats.find((s) => s.nickname === "Alice");
      host.action({ type: "gm_swap_actor", participantId: otherSeat.participantId });
      await host.waitView((v) => v.currentActor?.id === otherSeat.participantId, 4000);
    }
    const activeActorId = host.view.currentActor?.id;
    const actorClient = byId.get(activeActorId);
    const actMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    actorClient.action({ type: "actor_ready" });
    await Promise.all(all.map((c) => c.waitPhase("acting", 6000)));
    await sleep(250);

    const livePromptText = actorClient.view?.activePrompt?.text;
    report.check(
      "P2",
      "B1",
      "Charades actor & moderating GM receive activePrompt during acting",
      !!livePromptText && modGm.view?.activePrompt?.text === livePromptText,
      `actorPrompt=${livePromptText} modPrompt=${modGm.view?.activePrompt?.text}`,
    );

    for (const viewer of [host, alice, bola, chidi, stage]) {
      if (viewer === actorClient) continue;
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: actMarks[viewer.label],
          phases: ["acting"],
          forbiddenKeys: ["activePrompt"],
          forbiddenSubstrings: [livePromptText, charadesSentinel],
        },
        report,
        `Charades acting non-actor [${viewer.label}]`,
      );
    }
    const gmDom = await gmPhone.page.evaluate(() => document.body.innerText);
    const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
    report.check(
      "P1",
      "B1",
      "Charades Playing GM (non-actor) & TV DOM never show secret prompt",
      !gmDom.includes(livePromptText) && !tvDom.includes(livePromptText),
      `prompt=${livePromptText}`,
    );

    await returnToLobby(host, all);
    if (ownsGmPhone) await gmPhone.ctx.close().catch(() => {});
    if (ownsTvPage) await tvPage.ctx.close().catch(() => {});
  },

  async guards(ctx) {
    const { seats, host, all, byId, hostPhone, tracker, report, returnToLobby } = ctx;
    const singleCharadesPack = await tracker.createPack({
      gameId: "charades",
      title: "QAScan Single Prompt Charades",
      description: "Tests 1-prompt recycling",
      category: "QA Guards",
      items: [{ id: "qg-ch-only", text: "QAGuardUniqueRecyclePrompt", category: "QA Guards", difficulty: "easy" }],
    });

    host.send({
      type: "room:start_game",
      gameId: "charades",
      config: {
        packIds: [singleCharadesPack.id],
        mode: "solo",
        useRoomTeams: false,
        turnDurationSec: 60,
        turnsPerPlayer: 1,
        maxSkipsPerTurn: 2,
        difficultyFilter: "all",
      },
    });
    await host.waitPhase("ready", 5000);
    await sleep(250);

    // C4: Swap Actor + 1-prompt recycle + permutation across all 4 turns
    const actorBefore = host.view?.currentActor?.id;
    const swapTarget = seats.find((s) => s.participantId !== actorBefore);
    host.action({ type: "gm_swap_actor", participantId: swapTarget.participantId });
    await host.waitView((v) => v.currentActor?.id === swapTarget.participantId, 4000);
    const actorsSeen = [host.view?.currentActor?.id];

    // C4: 1-prompt custom pack recycles custom prompt instead of falling back to built-in Naija prompt (Pass 14)
    const activeActor = byId.get(host.view.currentActor.id);
    activeActor.action({ type: "actor_ready" });
    await Promise.all([host, activeActor].map((c) => c.waitPhase("acting", 5000)));
    const p1Text = activeActor.view?.activePrompt?.text;
    activeActor.action({ type: "mark_got_it" });
    await activeActor.waitView((v) => v.turnGuessedCount === 1, 4000);
    await sleep(150);
    const p2Text = activeActor.view?.activePrompt?.text;
    report.check(
      "P2",
      "C4",
      "Charades 1-prompt custom pack recycles custom prompt (no built-in Naija fallback)",
      p1Text === "QAGuardUniqueRecyclePrompt" && p2Text === "QAGuardUniqueRecyclePrompt",
      `p1=${p1Text} p2=${p2Text}`,
    );

    // C1: End Turn rapid double-tap must not skip Dispute Desk or flip a recap word row
    await sleep(450);
    const endTurnBtn = hostPhone.page.locator('button:has-text("End Turn")').first();
    if (await endTurnBtn.count()) {
      await assertDoubleTapAdvancesOnce(
        hostPhone.page,
        endTurnBtn,
        {
          getSnapshot: () => ({
            phase: host.view?.phase,
            guessedCount: host.view?.turnGuessedCount ?? 0,
          }),
          isSingleAdvance: (_b, a) => a.phase === "turn_summary" && a.guessedCount === 1,
          driftPx: 6,
          gapMs: 55,
          settleMs: 450,
        },
        report,
        "Charades End Turn rapid double-tap enters turn_summary without flipping word or skipping",
      );
    } else {
      host.action({ type: "gm_next", expectedPhase: "acting" });
      await host.waitPhase("turn_summary", 5000);
    }

    // C1: Next Turn rapid double-tap with ~10px drift must land in ready (not acting)
    await sleep(500);
    const nextTurnBtn = hostPhone.page.locator('button:has-text("Next Turn")').first();
    if (await nextTurnBtn.count()) {
      await assertDoubleTapAdvancesOnce(
        hostPhone.page,
        nextTurnBtn,
        {
          getSnapshot: () => ({ phase: host.view?.phase, turn: host.view?.turnNumber }),
          isSingleAdvance: (b, a) => a.phase === "ready" && a.turn === b.turn + 1,
          driftPx: 10,
          gapMs: 65,
          settleMs: 450,
        },
        report,
        "Charades Next Turn rapid double-tap with 10px drift stays in ready without starting acting",
      );
    } else {
      host.action({ type: "gm_next", expectedPhase: "turn_summary" });
      await host.waitPhase("ready", 5000);
    }

    // Finish turns 2, 3, 4 quickly via WS to prove gm_swap_actor preserved a full 4-player permutation
    while (host.view?.phase === "ready" && actorsSeen.length < 4) {
      actorsSeen.push(host.view.currentActor?.id);
      host.action({ type: "actor_ready" });
      await host.waitPhase("acting", 4000);
      host.action({ type: "gm_next", expectedPhase: "acting" });
      await host.waitPhase("turn_summary", 4000);
      host.action({ type: "gm_next", expectedPhase: "turn_summary" });
      await host.waitView((v) => v.phase === "ready" || v.phase === "podium", 4000);
    }
    const uniqueActors = new Set(actorsSeen.filter(Boolean));
    report.check(
      "P2",
      "C4",
      "Charades gm_swap_actor preserves turnQueue permutation (all 4 players act once, replaced actor kept)",
      actorsSeen.length === 4 && uniqueActors.size === 4 && uniqueActors.has(actorBefore) && uniqueActors.has(swapTarget.participantId),
      `seen=${actorsSeen.length} unique=${uniqueActors.size} hadOriginal=${uniqueActors.has(actorBefore)}`,
    );

    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { manifest, hostPhone, report } = ctx;
    const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: manifest?.name || "Charades" }).first();
    if (!(await card.count())) {
      report.finding("P2", "E2", "Charades Copy Setup: lobby game picker card missing", `No button[aria-pressed] matches "${manifest?.name || "Charades"}"`);
      return;
    }
    await card.click();
    await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 6000 }).catch(() => {});
    await sleep(300);

    // Ensure step 0 (Word Decks & Editions)
    const step0Btn = hostPhone.page.locator('[data-setup-step-index="0"]').first();
    if (await step0Btn.count()) {
      await step0Btn.click();
      await sleep(160);
    }

    const wizardMounted = (await hostPhone.page.locator('[data-setup-wizard="true"]').count()) > 0;
    report.check("P2", "E2", "Charades Copy Setup mounts Dedicated Setup Flow wizard", wizardMounted);
    const currentStep = await hostPhone.page.locator('[data-setup-wizard="true"]').first().getAttribute("data-setup-step-current").catch(() => null);
    report.check("P2", "E2", "Charades Copy Setup opens on edition decks step", currentStep === "decks", `step=${currentStep}`);

    // Edition filter pills ("All Editions" + edition categories) must exist
    const editionPillInfo = await hostPhone.page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[data-setup-wizard="true"] button[aria-pressed]'));
      const allEditions = btns.find((b) => /all editions/i.test((b.textContent || "").trim()));
      if (!allEditions) return { count: 0, labels: btns.map((b) => (b.textContent || "").trim()).slice(0, 12) };
      const container = allEditions.parentElement;
      const pills = container ? Array.from(container.querySelectorAll("button[aria-pressed]")) : [allEditions];
      return { count: pills.length, labels: pills.map((b) => (b.textContent || "").trim()) };
    });
    report.check(
      "P2",
      "E2",
      "Charades Copy Setup edition filter pills exist (All Editions + edition categories)",
      editionPillInfo.count >= 2 && editionPillInfo.labels.some((l) => /all editions/i.test(l)),
      `pills=${JSON.stringify(editionPillInfo.labels.slice(0, 8))}`,
    );

    await assertUiHygiene(hostPhone.page, report, "Charades Copy Setup [step 0]");

    const backLobbyBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await backLobbyBtn.count()) {
      await backLobbyBtn.click();
    } else {
      report.finding("P2", "E2", "Charades Copy Setup: missing Back to Lobby control", "no [data-setup-back-lobby='true']");
    }
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 6000 }).catch(() => {});
    report.check("P2", "E2", "Charades Copy Setup returns hostPhone to Lobby", (await hostPhone.page.locator("text=At the Table").count()) > 0);
  },
};
