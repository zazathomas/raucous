/**
 * Suite: layout (Classes A1, A2, A3, A4, A5, F1)
 *
 * Worst-case long/unbroken string containment, CTA fold/overlap, touch targets (>=40px),
 * element/grid blowout, and TV Stage 1280x800 fit across BOTH themes (Riso + Clubhouse):
 *   - Discovers every game from GET /api/games and seeds worst-case fixture packs via REST for each
 *     game whose adapter provides stressItems (80-char pack title, 58-char category, 50-char tokens).
 *   - Uses a 60-char unbroken room name, 28-char unbroken room-wide team name, and 24-char unbroken nicknames.
 *   - Audits Home, Join onboarding, Lobby (Host + Guest), Sheets (Rules, Share QR, Controls,
 *     LeaderboardSheet Session Players & Teams), ALL registered SetupPanels (both themes), and live in-game
 *     phases + TV Stage 1280x800 across every registered game via qa-scans/games/<id>.mjs adapters.
 */
import { BASE_URL, THEMES, sleep } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { ROOM_NAME_60, TEAM_NAME_28, NICK_24_A, NICK_24_B, PACK_TITLE_80, PACK_CAT_58, TOKEN_50 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, setPageTheme, reportPageHygiene } from "../lib/browser.mjs";
import { assertNoOverflow, assertCtaAboveFold, assertTouchTargets, assertTvFits, assertFormActionControls } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "layout",
  description: "Worst-case long-string containment, CTA fold/overlap, touch targets & TV 1280x800 fit across registered games via adapters + shell in both themes (Class A, F1)",
  rules: ["A1", "A2", "A3", "A4", "A5", "F1", "H1"],
};

async function seedWorstCasePacks(tracker, manifests, adapters) {
  const created = {};
  for (const m of manifests) {
    const adapter = adapters.get(m.id);
    if (!adapter || !adapter.stressItems) continue;
    const items = typeof adapter.stressItems === "function" ? adapter.stressItems({ TOKEN_50, PACK_CAT_58 }) : adapter.stressItems;
    if (!Array.isArray(items) || items.length === 0) continue;
    created[m.id] = await tracker.createPack({
      gameId: m.id,
      title: PACK_TITLE_80,
      description: "Worst-case long unbroken string fixture pack",
      category: PACK_CAT_58,
      items,
    });
  }
  return created;
}

async function returnToLobby(host, all) {
  host.send({ type: "room:end_game", returnToLobby: true });
  await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitFor((x) => x.activeGame === null, 5000)));
  await sleep(150);
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    const manifests = await discoverGames();
    const adapters = await loadAdapters();
    const packs = await seedWorstCasePacks(tracker, manifests, adapters);

    // 5-player stress room (60-char room name, 24-char unbroken nicknames, 28-char Room-Wide Team name)
    const table = await setupRoomTable(tracker, {
      tag: "L",
      roomName: ROOM_NAME_60,
      names: [NICK_24_A, NICK_24_B, "ModLongHost", "PlayerFour", "PlayerFive"],
      stage: true,
    });
    const { roomCode, seats, host, guests, stage, all, byId } = table;
    const modClient = guests[1];
    const modSeat = seats[2];

    // Promote 3rd seat as Moderating Co-GM so we can also audit Moderating GM views
    host.send({ type: "room:set_gm", targetParticipantId: modSeat.participantId, isGm: true });
    await modClient.waitFor((c) => c.self?.isGm === true, 4000);
    modClient.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modClient.waitFor((c) => c.self?.gmMode === "moderating", 4000);

    // Enable Room-Wide Teams with 28-char unbroken team name
    host.send({
      type: "room:update_teams",
      enabled: true,
      teamCount: 2,
      teamNames: [TEAM_NAME_28, "SecondSquadNormal"],
    });
    await host.waitFor((c) => c.room?.roomTeams?.enabled === true && c.room?.roomTeams?.teams?.[0]?.name === TEAM_NAME_28, 4000);

    browser = await launchBrowser();

    /* ================================================================== */
    /* PART 1: Shell Routes (Home + Join + Lobby + Sheets) in both themes */
    /* ================================================================== */
    const hostPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "layout-host",
      bag,
    });
    const guestPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[1],
      theme: "riso",
      label: "layout-guest",
      bag,
    });
    const modPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: modSeat,
      theme: "riso",
      label: "layout-mod",
      bag,
    });
    const tvPage = await openStage(browser, tracker, { roomCode, theme: "riso", label: "layout-stage", bag });

    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await guestPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await tvPage.page.waitForSelector("header", { timeout: 10000 });
    await sleep(400);

    // Home (with 60-char saved room resume card) & Join onboarding (60-char room name) in both themes
    const shellPhone = await openPhone(browser, tracker, {
      path: "/",
      session: seats[0],
      theme: "riso",
      label: "layout-shell",
      bag,
    });
    for (const theme of THEMES) {
      await setPageTheme(shellPhone.page, theme);
      await shellPhone.page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await shellPhone.page.waitForTimeout(400);
      await assertNoOverflow(shellPhone.page, report, `[${theme}] HomePage (60-char resume card)`);
      await assertCtaAboveFold(shellPhone.page, report, `[${theme}] HomePage`, { ctaRegex: /Join|Host a Game Night/i });
      await assertTouchTargets(shellPhone.page, report, `[${theme}] HomePage`);
      await assertFormActionControls(shellPhone.page, report, `[${theme}] HomePage`);

      await shellPhone.page.goto(`${BASE_URL}/join/${roomCode}`, { waitUntil: "networkidle" });
      await shellPhone.page.waitForTimeout(450);
      // Note: saved seat might auto-redirect into room if present, so test Join in a fresh unseated context
    }
    await shellPhone.ctx.close();

    const joinPhone = await openPhone(browser, tracker, { path: `/join/${roomCode}`, theme: "riso", label: "layout-join", bag });
    await joinPhone.page.waitForTimeout(600);
    for (const theme of THEMES) {
      await setPageTheme(joinPhone.page, theme);
      await assertNoOverflow(joinPhone.page, report, `[${theme}] JoinPage onboarding (60-char room name)`);
      await assertTouchTargets(joinPhone.page, report, `[${theme}] JoinPage onboarding`);
      await assertFormActionControls(joinPhone.page, report, `[${theme}] JoinPage onboarding`);
    }
    await joinPhone.ctx.close();

    // Lobby (Host + Guest + TV Stage + Sheets) in both themes
    for (const theme of THEMES) {
      await setPageTheme(hostPhone.page, theme);
      await setPageTheme(guestPhone.page, theme);
      await setPageTheme(tvPage.page, theme);
      await sleep(300);

      await assertNoOverflow(hostPhone.page, report, `[${theme}] Host Lobby (28-char team, 24-char nick)`);
      await assertCtaAboveFold(hostPhone.page, report, `[${theme}] Host Lobby`, { ctaRegex: /^Set Up /i });
      await assertNoOverflow(guestPhone.page, report, `[${theme}] Guest Lobby (28-char team, 24-char nick)`);
      await assertTouchTargets(guestPhone.page, report, `[${theme}] Guest Lobby`);
      await assertTvFits(tvPage.page, report, `[${theme}] TV Stage Lobby (60-char room, 28-char team)`, { maxDocHeight: 805 });

      // Sheets: Rules, Share QR, Controls, LeaderboardSheet (Session Players & Teams)
      const sheetButtons = [
        { name: "Share QR", sel: 'button[aria-label="Share room QR code"]' },
        { name: "Controls", sel: 'button[aria-label="Room and role controls"]' },
        { name: "Leaderboard", sel: 'button[aria-label="Open leaderboard"]' },
      ];
      for (const s of sheetButtons) {
        const btn = hostPhone.page.locator(s.sel).first();
        if (!(await btn.count())) continue;
        await btn.click();
        await hostPhone.page.waitForSelector('div[role="dialog"]', { timeout: 4000 }).catch(() => {});
        await sleep(300);
        if (s.name === "Leaderboard") {
          const tab = hostPhone.page.locator('button[role="tab"]:has-text("Tonight\'s Session")').first();
          if (await tab.count()) {
            await tab.click();
            await sleep(250);
          }
        }
        await assertNoOverflow(hostPhone.page, report, `[${theme}] Sheet ${s.name}`, { blowoutSeverity: "P3" });
        await assertTouchTargets(hostPhone.page, report, `[${theme}] Sheet ${s.name}`, { rootSel: 'div[role="dialog"]', waitMs: 200 });
        await hostPhone.page.keyboard.press("Escape").catch(() => {});
        await sleep(200);
      }
    }

    /* ================================================================== */
    /* PART 2: ALL registered SetupPanels (both themes; stress fixtures)   */
    /*         in BOTH themes (A1, A3, A5)                                */
    /* ================================================================== */
    // Reload host page once so the newly created worst-case packs are loaded in SetupPanel pack lists
    await hostPhone.page.reload({ waitUntil: "networkidle" });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    for (const theme of THEMES) {
      await setPageTheme(hostPhone.page, theme);
      for (const m of manifests) {
        const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: m.name }).first();
        if (!(await card.count())) {
          report.finding("P2", "A1", `[${theme}] SetupPanel card missing for ${m.id}`);
          continue;
        }
        await card.click();
        await host.waitFor((c) => c.room?.selectedGameId === m.id, 4000);
        await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 6000 }).catch(() => {});
        await sleep(350);

        const wizard = hostPhone.page.locator('[data-setup-wizard="true"]').first();
        const stepCount = Math.max(1, Number((await wizard.getAttribute("data-setup-step-count").catch(() => "1")) || 1));

        for (let stepIdx = 0; stepIdx < stepCount; stepIdx += 1) {
          const stepId = (await wizard.getAttribute("data-setup-step-current").catch(() => null)) || `step-${stepIdx}`;
          // Expand "Fine-tune individual packs" on step 0 if present so 80-char pack titles render too
          if (stepIdx === 0) {
            const ftBtn = hostPhone.page.locator('button:has-text("Fine-tune individual packs")').first();
            if (await ftBtn.count()) {
              await ftBtn.click().catch(() => {});
              await sleep(200);
            }
          }

          await assertNoOverflow(hostPhone.page, report, `[${theme}] SetupPanel ${m.id} [${stepId}] (80-char title / 58-char cat)`, { blowoutSeverity: "P3" });
          await assertTouchTargets(hostPhone.page, report, `[${theme}] SetupPanel ${m.id} [${stepId}]`, { waitMs: 150 });

          if (stepIdx < stepCount - 1) {
            const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
            if (await nextBtn.count()) {
              await nextBtn.click();
              await sleep(180);
            }
          }
        }

        const backLobbyBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
        if (await backLobbyBtn.count()) {
          await backLobbyBtn.click();
          await hostPhone.page.waitForSelector("text=At the Table", { timeout: 6000 }).catch(() => {});
          await sleep(180);
        }
      }
    }

    /* ================================================================== */
    /* PART 3: Live In-Game & TV Stage (1280x800) across high-risk phases */
    /*         for every registered game via adapters in both themes      */
    /* ================================================================== */
    const auditLiveScreens = async (gameLabel, { phones = [], tv = true, ctaChecks = [], tvAllowScroll = false } = {}) => {
      for (const p of phones) {
        await assertFormActionControls(p.page, report, `${gameLabel} (${p.label})`);
      }
      for (const theme of THEMES) {
        for (const p of phones) await setPageTheme(p.page, theme);
        if (tv) await setPageTheme(tvPage.page, theme);
        await sleep(300);

        for (const p of phones) {
          await assertNoOverflow(p.page, report, `[${theme}] ${gameLabel} (${p.label})`, { blowoutSeverity: p.blowoutSeverity || "P2" });
          if (p.checkTouch !== false) {
            await assertTouchTargets(p.page, report, `[${theme}] ${gameLabel} (${p.label})`, { waitMs: 150 });
          }
        }
        for (const c of ctaChecks) {
          await assertCtaAboveFold(c.page, report, `[${theme}] ${gameLabel} CTA (${c.label})`, {
            ctaRegex: c.regex,
            foldSeverity: c.foldSeverity || "P2",
          });
        }
        if (tv) {
          await assertTvFits(tvPage.page, report, `[${theme}] ${gameLabel} TV`, {
            roomCode,
            allowInnerScroll: tvAllowScroll,
            maxDocHeight: 805,
          });
        }
      }
    };

    const layoutOrder = ["trivia", "charades", "taboo", "nawho", "doordrink", "wavelength", "npat", "banter", "imposter", "debate"];
    const orderedGames = [...manifests].sort((a, b) => {
      const ai = layoutOrder.indexOf(a.id);
      const bi = layoutOrder.indexOf(b.id);
      return (ai === -1 ? Number.MAX_SAFE_INTEGER : ai) - (bi === -1 ? Number.MAX_SAFE_INTEGER : bi);
    });
    const ctxBase = {
      roomCode, seats, host, guests, stage, all, byId, packs,
      hostPhone, guestPhone, modPhone, tvPage,
      auditLiveScreens, returnToLobby, sleep, report,
    };
    for (const m of orderedGames) {
      const adapter = adapters.get(m.id);
      if (adapter && typeof adapter.layout === "function") {
        await adapter.layout(ctxBase);
      } else if (adapter && Array.isArray(adapter.inlineCoverage) && adapter.inlineCoverage.includes("layout")) {
        // Legacy adapter declaring inline layout coverage is not supported; fail coverage loudly instead of skipping silently.
        report.finding("P2", "COV", `Game "${m.id}" declares inline layout coverage but provides no layout(ctx) hook`, "Implement layout(ctx) in qa-scans/games/<gameId>.mjs");
      } else {
        report.skip("A1", `Deep layout driver for game "${m.id}"`, "No layout(ctx) adapter hook; Tier-1 generic suite still covers baseline setup/live/TV.");
      }
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
