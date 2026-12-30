/**
 * Suite: copy (Classes E1, E2, E3, E4, E5)
 *
 * Pure registry-driven copy, edition scoping, vocabulary, UI hygiene, and
 * empty-state audit across every game discovered from GET /api/games.
 * All per-game copy drivers live in `qa-scans/games/<id>.mjs` (`copy(ctx)`).
 */
import { sleep } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "copy",
  description: "Registry-driven Zero-Alcohol copy, edition scoping, vocabulary/state copy, UI hygiene & all-blank states (Class E)",
  rules: ["E1", "E2", "E3", "E4", "E5", "H1"],
};

async function returnToLobby(host, all) {
  if (host.activeGame !== null) {
    host.send({ type: "room:end_game", returnToLobby: true });
    await Promise.all(
      all.filter((c) => !c.closed).map((c) => c.waitFor((x) => x.activeGame === null, 5000)),
    );
    await sleep(120);
  }
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    const manifests = await discoverGames();
    const adapters = await loadAdapters();
    browser = await launchBrowser();

    const table = await setupRoomTable(tracker, {
      tag: "C",
      roomName: "QA Scan Copy Table",
      names: ["CopyHost", "CopyP2", "CopyP3", "CopyP4", "CopyP5"],
      stage: true,
    });
    const { roomCode, seats, host, guests, stage, all } = table;

    const hostPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "copy-host",
      bag,
    });
    const guestPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[1],
      theme: "riso",
      label: "copy-guest",
      bag,
    });
    const tvPage = await openStage(browser, tracker, {
      roomCode,
      theme: "riso",
      label: "copy-stage",
      bag,
    });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await guestPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    for (const manifest of manifests) {
      const adapter = adapters.get(manifest.id);
      if (adapter && typeof adapter.copy === "function") {
        await adapter.copy({
          manifest,
          table,
          roomCode,
          seats,
          host,
          guests,
          stage,
          all,
          hostPhone,
          guestPhone,
          tvPage,
          browser,
          bag,
          tracker,
          report,
          returnToLobby: (h = host, a = all) => returnToLobby(h, a),
        });
        await returnToLobby(host, all);
        // Ensure hostPhone is cleanly back in the lobby for the next adapter
        const backLobby = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
        if (await backLobby.count()) {
          await backLobby.click().catch(() => {});
          await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 }).catch(() => {});
          await sleep(120);
        }
      } else {
        report.skip("E1", `Copy & edition audit for "${manifest.id}"`, "No copy(ctx) adapter hook.");
      }
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
