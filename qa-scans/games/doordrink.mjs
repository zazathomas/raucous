import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { listPacks, getPack } from "../lib/api.mjs";
import { setupRoomTable, RoomClient } from "../lib/ws.mjs";
import { openPhone, openStage } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertModeCopyLexiconClean, assertNoSecretLeak } from "../lib/auditors.mjs";

export default {
  id: "doordrink",
  stressItems: [
    { id: "ql-dd-1", type: "solo", prompt: `Do a dare about ${TOKEN_50} right now`, shots: 1, category: PACK_CAT_58, spice: "chill" },
    { id: "ql-dd-2", type: "table", prompt: `Everyone who knows ${TOKEN_50} take a pass`, shots: 1, category: PACK_CAT_58, spice: "chill" },
  ],
  async layout(ctx) {
    const { host, seats, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [packs.doordrink.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: false },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("card_active", 5000);
    await sleep(400);
    const spotIsHost = host.view?.spotlightPlayerId === seats[0].participantId;
    await auditLiveScreens("Do or Drink active", {
      phones: [
        { page: hostPhone.page, label: "host" },
        { page: guestPhone.page, label: "guest" },
        { page: modPhone.page, label: "mod-gm" },
      ],
      ctaChecks:
        host.view?.card?.type === "solo" && spotIsHost
          ? [{ page: hostPhone.page, label: "hot-seat primary CTA", regex: /Did It|Pass|Completed/i }]
          : [],
    });
    await returnToLobby(host, ctx.all);
  },

  /**
   * B1: Do or Drink table card unrevealed choices must never leak to the playing GM,
   * regular players, or the Big Screen stage.
   */
  async secrets(ctx) {
    const { seats, host, alice, bola, stage, all, tracker, report, returnToLobby } = ctx;
    const ddTablePack = await tracker.createPack({
      gameId: "doordrink",
      title: "QAScan Secrets DoOrDrink",
      description: "Sentinel table card pack",
      category: "QA Secrets",
      items: [
        { id: "qs-dd-1", type: "table", prompt: "Sentinel table prompt one for secrecy check", shots: 1, category: "QA Secrets", spice: "chill" },
        { id: "qs-dd-2", type: "table", prompt: "Sentinel table prompt two for secrecy check", shots: 1, category: "QA Secrets", spice: "chill" },
      ],
    });

    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: {
        packIds: [ddTablePack.id],
        roundCount: 6,
        turnSeconds: 30,
        nonAlcoholMode: true,
        includeTableCards: true,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));

    // If first card happened to be solo, advance to table card
    if (host.view?.card?.type !== "table") {
      host.action({ type: "gm_next" });
      await host.waitPhase("card_result", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("card_active", 5000);
    }
    if (host.view?.card?.type === "table") {
      const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
      alice.action({ type: "respond_table", choice: "safe" });
      await host.waitView((v) => (v.respondedCount || 0) >= 1, 4000);
      await sleep(120);
      for (const viewer of [host, bola, stage]) {
        assertNoSecretLeak(
          viewer,
          {
            fromIndex: marks[viewer.label],
            phases: ["card_active"],
            forbiddenKeys: ["result"],
            customCheck: (v) => {
              if (v.myTableChoice !== null) return `unexpected myTableChoice=${v.myTableChoice}`;
              return null;
            },
          },
          report,
          `Do or Drink table card unrevealed choices [${viewer.label}]`,
        );
      }
    } else {
      report.skip("B1", "Do or Drink table card secrecy", "Deck did not draw a table card in 2 rounds");
    }

    await returnToLobby(host, all);
  },

  /**
   * C4: Do or Drink solo spotlight rotates away when the spotlight player disconnects.
   */
  async guards(ctx) {
    const { roomCode, seats, host, p2, p3, p4, all, tracker, report, returnToLobby } = ctx;
    const ddSoloPack = await tracker.createPack({
      gameId: "doordrink",
      title: "QAScan Guards Solo",
      description: "Solo cards for disconnect rotation",
      category: "QA Guards",
      items: [
        { id: "qg-dd-1", type: "solo", prompt: "Solo card 1", shots: 1, category: "QA Guards", spice: "chill" },
        { id: "qg-dd-2", type: "solo", prompt: "Solo card 2", shots: 1, category: "QA Guards", spice: "chill" },
      ],
    });
    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [ddSoloPack.id], roundCount: 6, turnSeconds: 0, nonAlcoholMode: true, includeTableCards: false },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("card_active", 5000);
    const spotBefore = host.view?.spotlightPlayerId;
    const spotClient = [host, p2, p3, p4].find((c) => c.self?.participantId === spotBefore);
    if (spotClient && spotClient !== host) {
      spotClient.close();
      const rotated = await host.waitView((v) => v.spotlightPlayerId !== spotBefore, 4000);
      report.check("P2", "C4", "Do or Drink solo spotlight rotates away when spotlight player disconnects (Pass 2)", rotated, `before=${spotBefore} after=${host.view?.spotlightPlayerId}`);
      // Reconnect that client
      const seat = seats.find((s) => s.participantId === spotBefore);
      const reC = tracker.trackClient(new RoomClient("SpotRe", roomCode, seat.deviceToken));
      await reC.connect();
    } else {
      // Advance one round so a guest is in spotlight, then test disconnect
      host.action({ type: "resolve_solo", choice: "did_it" });
      await host.waitPhase("card_result", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("card_active", 5000);
      const spot2 = host.view?.spotlightPlayerId;
      const spotC2 = [p2, p3, p4].find((c) => c.self?.participantId === spot2);
      if (spotC2) {
        spotC2.close();
        const rotated = await host.waitView((v) => v.spotlightPlayerId !== spot2, 4000);
        report.check("P2", "C4", "Do or Drink solo spotlight rotates away when spotlight player disconnects (Pass 2)", rotated, `before=${spot2} after=${host.view?.spotlightPlayerId}`);
        const seat = seats.find((s) => s.participantId === spot2);
        const reC = tracker.trackClient(new RoomClient("SpotRe2", roomCode, seat.deviceToken));
        await reC.connect();
      }
    }
    await returnToLobby(host, all);
  },

  /**
   * E1: Do or Drink Zero-Alcohol copy audit (built-in packs static check, live WS view +
   * timer metadata + UI DOM in nonAlcoholic=true mode, and normal mode uses shot wording).
   */
  async copy(ctx) {
    const { seats, host, all, hostPhone, guestPhone, tvPage, tracker, report, returnToLobby } = ctx;
    const ALCOHOL_RE = /\b(shots?|alcohol|beer|wine|vodka|tequila|whiskey|whisky|liquor|booze|drinking|sips?|chug|drunk|tipsy)\b/i;
    const collectStrings = (node, out = []) => {
      if (node === null || node === undefined) return out;
      if (typeof node === "string") { out.push(node); return out; }
      if (Array.isArray(node)) { for (const v of node) collectStrings(v, out); return out; }
      if (typeof node === "object") {
        for (const [k, v] of Object.entries(node)) {
          if (["id", "packId", "gameId", "icon", "avatarIcon"].includes(k)) continue;
          collectStrings(v, out);
        }
      }
      return out;
    };

    const ddPacks = (await listPacks("doordrink")).filter((p) => p.isBuiltin);
    const unrewritable = [];
    for (const meta of ddPacks) {
      const full = await getPack(meta.id);
      for (const item of full.items || []) {
        const m = String(item.prompt || "").match(/\b(beer|wine|vodka|tequila|whiskey|whisky|liquor|booze|drinks?|drinking|sips?|chug|drunk|tipsy)\b/i);
        if (m && !item.altNonAlcohol) {
          unrewritable.push({ pack: meta.id, id: item.id, term: m[0] });
        }
      }
    }
    report.check("P2", "E1", "Do or Drink built-in prompts contain no unrewritable alcohol words", unrewritable.length === 0, JSON.stringify(unrewritable.slice(0, 4)));

    const ddZeroPack = await tracker.createPack({
      gameId: "doordrink",
      title: "QAScan Pass Penalty Deck",
      description: "Verifies zero-alcohol rewrite",
      category: "QA Copy",
      items: [
        { id: "qc-dd-1", type: "solo", prompt: "Take 1 shot if you ever missed a flight", altNonAlcohol: "Take 1 pass penalty if you ever missed a flight", shots: 1, category: "QA Copy", spice: "chill" },
        { id: "qc-dd-2", type: "table", prompt: "Take 2 shots if you check your phone first thing", shots: 2, category: "QA Copy", spice: "chaos" },
      ],
    });

    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [ddZeroPack.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: true },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));
    await sleep(300);

    // Check timer metadata label (Pass 1 QA-DOD-01)
    const timerLabels = (host.timers || []).map((t) => t.label || "");
    const timerAlcoholHits = timerLabels.filter((lbl) => ALCOHOL_RE.test(lbl));
    report.check("P2", "E1", "Do or Drink Zero-Alcohol timer metadata has no alcohol/shot wording", timerAlcoholHits.length === 0, JSON.stringify(timerLabels));

    // Check WS view strings
    const viewHits = collectStrings(host.view).filter((s) => ALCOHOL_RE.test(s));
    report.check("P2", "E1", "Do or Drink Zero-Alcohol WS view contains no alcohol/shot wording", viewHits.length === 0, JSON.stringify(viewHits.slice(0, 4)));

    // Check Phone + TV DOM (allow documented brand title "Do or Drink" and intentional "Zero-Alcohol" mode badge)
    const stripAllowedChrome = (txt) =>
      txt
        .replace(/do\s+or\s+drink(\s+standings)?/gi, "")
        .replace(/zero[-\s]alcohol(\s+mode)?/gi, "")
        .replace(/non[-\s]alcoholic/gi, "");
    for (const [label, pg] of [["host phone", hostPhone.page], ["guest phone", guestPhone.page], ["TV stage", tvPage.page]]) {
      const domTxt = await pg.evaluate(() => document.body.innerText);
      const cleaned = stripAllowedChrome(domTxt);
      const m = cleaned.match(ALCOHOL_RE);
      report.check("P2", "E1", `Do or Drink Zero-Alcohol ${label} DOM has no alcohol/shot copy`, !m, m ? `matched "${m[0]}"` : "clean");
      if (/do\s+or\s+drink/i.test(domTxt)) {
        // Documented brand chrome (Pass 1 QA-DOD-02) - informational only
        report.note(`Zero-Alcohol ${label} preserves game brand title "Do or Drink" (documented QA-DOD-02)`);
      }
    }

    // Normal mode (nonAlcoholMode: false) waiting copy should reference shot, not "take the penalty" (Pass 2 P3-1)
    await returnToLobby(host, all);
    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [ddZeroPack.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: false, includeTableCards: false },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));
    await sleep(250);
    const nonSpotPage = host.view?.spotlightPlayerId === seats[0].participantId ? guestPhone.page : hostPhone.page;
    const normalDom = await nonSpotPage.evaluate(() => document.body.innerText);
    report.check("P2", "E1", "Do or Drink normal mode does not use Zero-Alcohol 'take the penalty' waiting copy", !/take the penalty/i.test(normalDom), normalDom.slice(0, 140));
    await returnToLobby(host, all);
  },

  /**
   * P0C class regression: alternate-mode prohibited lexicon must be absent from every UI
   * surface (SetupPanel, Intro phone/TV, active phone/TV, moderating GM view, WS timer/view)
   * after stripping documented brand chrome.
   */
  async regressionModeCopy({ report, tracker, browser, bag }) {
    const ALCOHOL_RE = /\b(shots?|drinks?|alcohol|beer|wine|vodka|tequila|whiskey|whisky|liquor|booze|drinking|sips?|chug|drunk|tipsy)\b/i;
    const strip = (txt) =>
      String(txt || "")
        .replace(/do\s+or\s+drink(\s+standings)?/gi, "")
        .replace(/zero[-\s]alcohol(\s+mode)?/gi, "")
        .replace(/non[-\s]alcoholic/gi, "");
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Mode Copy Class Table",
      names: ["CopyHost", "CopyP2", "CopyP3", "CopyP4", "CopyP5"],
      stage: true,
    });
    const { roomCode, seats, host, guests } = table;
    const modClient = guests[1];
    const modSeat = seats[2];
    host.send({ type: "room:set_gm", targetParticipantId: modSeat.participantId, isGm: true });
    await modClient.waitFor((c) => c.self?.isGm === true, 4000);
    modClient.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modClient.waitFor((c) => c.self?.gmMode === "moderating", 4000);
    const hostPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-copy-host", bag });
    const guestPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[1], theme: "riso", label: "regression-copy-guest", bag });
    const modPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: modSeat, theme: "riso", label: "regression-copy-mod", bag });
    const tvPage = await openStage(browser, tracker, { roomCode, theme: "riso", label: "regression-copy-stage", bag });
    try {
      await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      const pack = await tracker.createPack({
        gameId: "doordrink",
        title: "QA Pass Penalty Class Deck",
        description: "Alternate-mode copy lexicon fixture",
        category: "QA Copy",
        items: [
          { id: "qmc-dd-1", type: "solo", prompt: "Take 1 shot if you ever missed a flight", altNonAlcohol: "Take 1 pass penalty if you ever missed a flight", shots: 1, category: "QA Copy", spice: "chill" },
          { id: "qmc-dd-2", type: "table", prompt: "Take 2 shots if you check your phone first thing", shots: 2, category: "QA Copy", spice: "chaos" },
        ],
      });
      const config = { packIds: [pack.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: false };
      host.send({ type: "room:select_game", gameId: "doordrink", config });
      await host.waitFor((c) => c.room?.selectedGameId === "doordrink" && c.room?.selectedGameConfig?.nonAlcoholMode === true, 4000);
      const openSetupBtn = hostPhone.page.locator('[data-open-setup="true"]').first();
      if (await openSetupBtn.count()) {
        await openSetupBtn.click();
      } else {
        await hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "Do or Drink" }).first().click().catch(() => {});
      }
      await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 5000 }).catch(() => {});
      await sleep(300);
      const surfaces = [];
      const wizard = hostPhone.page.locator('[data-setup-wizard="true"]').first();
      const ddSteps = Math.max(1, Number((await wizard.getAttribute("data-setup-step-count").catch(() => "1")) || 1));
      for (let i = 0; i < ddSteps; i += 1) {
        const stepId = (await wizard.getAttribute("data-setup-step-current").catch(() => null)) || `step-${i}`;
        surfaces.push({ name: `SetupPanel host phone [${stepId}]`, text: await hostPhone.page.evaluate(() => document.body.innerText) });
        if (i < ddSteps - 1) {
          const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
          if (await nextBtn.count()) {
            await nextBtn.click();
            await sleep(200);
          }
        }
      }
      host.send({ type: "room:start_game", gameId: "doordrink", config });
      await host.waitPhase("intro", 6000);
      await sleep(300);
      surfaces.push({ name: "Intro host phone", text: await hostPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Intro guest phone", text: await guestPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Intro moderating GM phone", text: await modPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Intro TV stage", text: await tvPage.page.evaluate(() => document.body.innerText) });
      host.action({ type: "gm_next" });
      await host.waitPhase("card_active", 6000);
      await sleep(350);
      surfaces.push({ name: "Active host phone", text: await hostPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Active guest phone", text: await guestPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Active moderating GM phone", text: await modPhone.page.evaluate(() => document.body.innerText) });
      surfaces.push({ name: "Active TV stage", text: await tvPage.page.evaluate(() => document.body.innerText) });
      const collectStrings = (node, out = []) => {
        if (node === null || node === undefined) return out;
        if (typeof node === "string") { out.push(node); return out; }
        if (Array.isArray(node)) { for (const v of node) collectStrings(v, out); return out; }
        if (typeof node === "object") {
          for (const [k, v] of Object.entries(node)) {
            if (["id", "packId", "gameId", "icon", "avatarIcon"].includes(k)) continue;
            collectStrings(v, out);
          }
        }
        return out;
      };
      // Capture active-phase timer/view metadata BEFORE resolving the card: the active-card
      // timer and its label are cleared on transition to card_result.
      surfaces.push({ name: "Active WS timer metadata", text: (host.timers || []).map((t) => t.label || "").join(" · ") });
      surfaces.push({ name: "Active WS view strings", text: collectStrings(host.view || {}).join(" · ") });
      const spotlightId = host.view?.spotlightPlayerId;
      const clientById = new Map([
        [seats[0].participantId, host],
        [seats[1].participantId, guests[0]],
        [seats[2].participantId, guests[1]],
        [seats[3].participantId, guests[2]],
        [seats[4].participantId, guests[3]],
      ]);
      const resolver = clientById.get(spotlightId) || host;
      resolver.action({ type: "resolve_solo", choice: "did_it" });
      const reachedResult = await host.waitPhase("card_result", 5000);
      if (reachedResult) {
        await sleep(300);
        surfaces.push({ name: "Result host phone", text: await hostPhone.page.evaluate(() => document.body.innerText) });
        surfaces.push({ name: "Result guest phone", text: await guestPhone.page.evaluate(() => document.body.innerText) });
        surfaces.push({ name: "Result moderating GM phone", text: await modPhone.page.evaluate(() => document.body.innerText) });
        surfaces.push({ name: "Result TV stage", text: await tvPage.page.evaluate(() => document.body.innerText) });
        surfaces.push({ name: "Result WS view strings", text: collectStrings(host.view || {}).join(" · ") });
      }
      assertModeCopyLexiconClean(surfaces, {
        regex: ALCOHOL_RE,
        strip,
        report,
        ruleId: "P0C",
        label: "Alternate-mode prohibited copy lexicon",
      });
    } finally {
      await hostPhone.ctx.close().catch(() => {});
      await guestPhone.ctx.close().catch(() => {});
      await modPhone.ctx.close().catch(() => {});
      await tvPage.ctx.close().catch(() => {});
    }
  },
};
