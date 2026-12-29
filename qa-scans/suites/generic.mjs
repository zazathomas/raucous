/**
 * Suite: generic (Tier-1 automatic scan for every registered game + adapter coverage gate)
 *
 * Discovers games live from GET /api/games (no hardcoded game list/count):
 *   - Validates every manifest has id, name and >=3 rules (D0)
 *   - Checks every discovered game has a QA adapter in qa-scans/games/<id>.mjs that covers
 *     layout, secrets, guards and copy (COV) — missing adapters are P2 failures, never silent skips.
 *   - For EVERY discovered game (including brand-new ones with no adapter yet):
 *       1. Lobby SetupPanel card exists and loads in Riso + Clubhouse @390x844
 *          (horizontal overflow + touch targets >=40px, A1/A3)
 *       2. Starts with the server's default selectedGameConfig over the room WebSocket
 *       3. Live initial game phase on playing-GM phone, guest phone, and TV Stage 1280x800
 *          in both themes (overflow, touch targets, TV fit/clipping/room-code duplication, A1/A3/A4/F1)
 *   - Console/pageerror/5xx hygiene across all pages (H1)
 *
 * Game-specific deep checks (live phase walks, secret sentinels, action guards, copy) come from
 * Tier-2 adapter hooks in qa-scans/games/<id>.mjs executed by the layout/secrets/guards/copy suites.
 */
import { THEMES, sleep } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters, computeCoverage } from "../lib/registry.mjs";
import { ROOM_NAME_60, TEAM_NAME_28, NICK_24_A, NICK_24_B } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, setPageTheme, reportPageHygiene } from "../lib/browser.mjs";
import { assertNoOverflow, assertTouchTargets, assertTvFits, assertFormActionControls, assertCtaAboveFold } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "generic",
  description: "Registry-driven Tier-1 baseline scan for every game from /api/games (SetupPanel, default start, live/TV layout, hygiene) + adapter coverage gate",
  rules: ["COV", "D0", "A1", "A3", "A4", "F1", "H1"],
};

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    const manifests = await discoverGames();
    const adapters = await loadAdapters();
    const coverage = computeCoverage(manifests, adapters);
    report.meta.coverage = coverage;

    for (const row of coverage) {
      if (!row.adapter) {
        report.finding(
          "P2",
          "COV",
          `Deep QA adapter missing for discovered game "${row.id}"`,
          `No qa-scans/games/${row.id}.mjs found. Tier-1 generic baseline still ran, but layout/secrets/guards/copy deep coverage is missing. Add an adapter for this game.`,
        );
      } else {
        const missing = Object.entries(row.suites)
          .filter(([, ok]) => !ok)
          .map(([suite]) => suite);
        report.check(
          "P2",
          "COV",
          `QA adapter for "${row.id}" covers all deep suites (layout, secrets, guards, copy)`,
          missing.length === 0,
          missing.length ? `Missing adapter coverage: ${missing.join(", ")}` : "all deep suites covered",
        );
      }
    }
    report.check(
      "P2",
      "D0",
      "Every discovered game manifest has id, name and >=3 rules",
      manifests.every((m) => typeof m.id === "string" && m.id && typeof m.name === "string" && m.name && Array.isArray(m.rules) && m.rules.length >= 3),
      `games=${manifests.length} invalid=${manifests.filter((m) => !(m.id && m.name && Array.isArray(m.rules) && m.rules.length >= 3)).map((m) => m.id).join(",") || "none"}`,
    );

    // Size the generic room dynamically: at least 5 seats, or the largest minPlayers in the registry.
    const requiredSeats = Math.max(5, ...manifests.map((m) => Number(m.minPlayers) || 2));
    const seatNames = [NICK_24_A, NICK_24_B, "GenericModHost", "GenericP4", "GenericP5"];
    for (let i = 6; i <= requiredSeats; i += 1) seatNames.push(`GenericP${i}`);
    const table = await setupRoomTable(tracker, {
      tag: "N",
      roomName: ROOM_NAME_60,
      names: seatNames.slice(0, requiredSeats),
      stage: true,
    });
    const { roomCode, seats, host, guests, stage, all } = table;

    // Enable Room-Wide Teams with a 28-char team name so team-capable game SetupPanels see worst-case team labels.
    host.send({ type: "room:update_teams", enabled: true, teamCount: 2, teamNames: [TEAM_NAME_28, "SecondSquadNormal"] });
    await host.waitFor((c) => c.room?.roomTeams?.enabled === true && c.room?.roomTeams?.teams?.[0]?.name === TEAM_NAME_28, 4000).catch(() => {});

    browser = await launchBrowser();
    const hostPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "generic-host", bag });
    const guestPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[1], theme: "riso", label: "generic-guest", bag });
    const tvPage = await openStage(browser, tracker, { roomCode, theme: "riso", label: "generic-stage", bag });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await guestPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await sleep(350);

    for (const m of manifests) {
      // 1) Dedicated Setup Flow loads + forward-navigates every step at 390x844 in both themes
      const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: m.name }).first();
      if (!(await card.count())) {
        report.finding("P2", "D0", `SetupPanel card missing for registered game "${m.id}"`, `No lobby game picker button matches manifest name "${m.name}"`);
        continue;
      }
      await card.click();
      const selected = await host.waitFor((c) => c.room?.selectedGameId === m.id, 5000).catch(() => false);
      report.check("P2", "D0", `Selecting "${m.id}" updates room.selectedGameId`, selected, `selectedGameId=${host.room?.selectedGameId}`);
      if (!selected) continue;
      await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 6000 }).catch(() => {});
      await sleep(350);

      const wizard = hostPhone.page.locator('[data-setup-wizard="true"]').first();
      const stepCount = Number((await wizard.getAttribute("data-setup-step-count").catch(() => "0")) || 0);
      report.check(
        "P2",
        "D0",
        `Dedicated Setup Flow wizard mounted for "${m.id}" with forward steps`,
        stepCount >= 2,
        `stepCount=${stepCount}`,
      );
      const skipBtnCount = await hostPhone.page.locator('[data-setup-skip="true"]').count();
      report.check(
        "P2",
        "D0",
        `Dedicated Setup Flow offers Skip Setup action for "${m.id}"`,
        skipBtnCount > 0,
        `skipButtons=${skipBtnCount}`,
      );

      for (const theme of THEMES) {
        await setPageTheme(hostPhone.page, theme);
        // Reset to step 0 via first step pill if needed
        const firstStepBtn = hostPhone.page.locator('[data-setup-step-index="0"]').first();
        if (await firstStepBtn.count()) {
          await firstStepBtn.click();
          await sleep(180);
        }
        const totalSteps = Math.max(1, stepCount);
        for (let stepIdx = 0; stepIdx < totalSteps; stepIdx += 1) {
          const stepId = (await wizard.getAttribute("data-setup-step-current").catch(() => null)) || `step-${stepIdx}`;
          await assertNoOverflow(hostPhone.page, report, `[${theme}] Generic Setup ${m.id} [${stepId}]`, { blowoutSeverity: "P3" });
          await assertTouchTargets(hostPhone.page, report, `[${theme}] Generic Setup ${m.id} [${stepId}]`, { waitMs: 150 });
          await assertFormActionControls(hostPhone.page, report, `[${theme}] Generic Setup ${m.id} [${stepId}]`);
          await assertCtaAboveFold(hostPhone.page, report, `[${theme}] Generic Setup ${m.id} [${stepId}]`, {
            ctaRegex: stepIdx < totalSteps - 1 ? /^Next:/i : /^Start /i,
          });
          if (stepIdx < totalSteps - 1) {
            const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
            const hasNext = (await nextBtn.count()) > 0;
            report.check("P2", "D0", `[${theme}] Setup ${m.id} [${stepId}] has forward Next control`, hasNext);
            if (hasNext) {
              await nextBtn.click();
              await sleep(180);
            }
          }
        }
      }

      // Return to lobby cleanly before starting / moving to next game
      const backLobbyBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
      if (await backLobbyBtn.count()) {
        await backLobbyBtn.click();
        await hostPhone.page.waitForSelector("text=At the Table", { timeout: 6000 }).catch(() => {});
        await sleep(200);
      }

      // 2) Start with the server-generated default config for this game (no game-specific knowledge needed)
      if (host.room?.selectedGameId !== m.id) {
        host.send({ type: "room:select_game", gameId: m.id });
        await host.waitFor((c) => c.room?.selectedGameId === m.id, 4000).catch(() => {});
      }
      const defaultConfig = host.room?.selectedGameConfig ? JSON.parse(JSON.stringify(host.room.selectedGameConfig)) : {};
      host.send({ type: "room:start_game", gameId: m.id, config: defaultConfig });
      const started = await host.waitFor((c) => c.activeGame !== null, 9000).catch(() => false);
      report.check("P2", "D0", `Game "${m.id}" starts with default selectedGameConfig`, started, started ? `phase=${host.view?.phase}` : `activeGame=${JSON.stringify(host.activeGame)} view=${host.view?.phase}`);
      if (started) {
        await host.waitFor((c) => c.view && typeof c.view.phase === "string", 6000).catch(() => {});
        await sleep(500);

        for (const theme of THEMES) {
          await setPageTheme(hostPhone.page, theme);
          await setPageTheme(guestPhone.page, theme);
          await setPageTheme(tvPage.page, theme);
          await sleep(260);
          const phase = host.view?.phase || "unknown";
          await assertNoOverflow(hostPhone.page, report, `[${theme}] Generic ${m.id} live [${phase}] (host)`, { blowoutSeverity: "P2" });
          await assertTouchTargets(hostPhone.page, report, `[${theme}] Generic ${m.id} live [${phase}] (host)`, { waitMs: 150 });
          await assertFormActionControls(hostPhone.page, report, `[${theme}] Generic ${m.id} live [${phase}] (host)`);
          await assertNoOverflow(guestPhone.page, report, `[${theme}] Generic ${m.id} live [${phase}] (guest)`, { blowoutSeverity: "P2" });
          await assertTvFits(tvPage.page, report, `[${theme}] Generic ${m.id} live [${phase}] TV`, { roomCode, allowInnerScroll: true, maxDocHeight: 805 });
        }

        host.send({ type: "room:end_game", returnToLobby: true });
        await host.waitFor((c) => c.activeGame === null, 5000).catch(() => {});
        await sleep(180);
      }
    }

    report.note(`Discovered ${manifests.length} games from /api/games: ${manifests.map((m) => m.id).join(", ")}`);
    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
