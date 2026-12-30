/**
 * Suite: secrets (Class B1)
 *
 * Pure registry-driven secret-projection safety audit across every game
 * discovered from GET /api/games. All per-game state traversal lives in
 * `qa-scans/games/<id>.mjs` (`secrets(ctx)`); all assertions use the generic
 * `assertNoSecretLeak` auditor in `qa-scans/lib/auditors.mjs`.
 *
 * Every game is exercised in a shared table with:
 *   - Playing GM (must receive the exact same secret-stripped view as regular players)
 *   - Moderating Co-GM (must receive intended host spoilers/live tallies)
 *   - Regular Players (must never see unrevealed secrets)
 *   - Big Screen TV Stage (must never see private player cards, answers, or unrevealed votes)
 */
import { sleep } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "secrets",
  description: "Registry-driven raw-WS per-frame & DOM secret-projection safety audit across all registered games (Class B1)",
  rules: ["B1", "F1", "H1"],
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
      tag: "S",
      roomName: "QA Scan Secrets Table",
      names: ["PlayGM", "ModGM", "Alice", "Bola", "Chidi"],
      stage: true,
    });
    const { roomCode, seats, host, stage, all, byId, byName } = table;
    const modGm = byName.get("ModGM");
    const alice = byName.get("Alice");
    const bola = byName.get("Bola");
    const chidi = byName.get("Chidi");
    const modSeat = seats.find((s) => s.nickname === "ModGM");

    // Promote ModGM and switch ModGM to moderating mode
    host.send({ type: "room:set_gm", targetParticipantId: modSeat.participantId, isGm: true });
    await modGm.waitFor((c) => c.self?.isGm === true, 4000);
    modGm.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modGm.waitFor((c) => c.self?.gmMode === "moderating", 4000);
    await sleep(120);

    const tvPage = await openStage(browser, tracker, {
      roomCode,
      theme: "riso",
      label: "secrets-stage",
      bag,
    });

    for (const manifest of manifests) {
      const adapter = adapters.get(manifest.id);
      if (adapter && typeof adapter.secrets === "function") {
        await adapter.secrets({
          manifest,
          table,
          roomCode,
          seats,
          host,
          modGm,
          alice,
          bola,
          chidi,
          stage,
          tvPage,
          all,
          byId,
          byName,
          modSeat,
          browser,
          bag,
          tracker,
          report,
          returnToLobby: (h = host, a = all) => returnToLobby(h, a),
        });
        await returnToLobby(host, all);
      } else {
        report.skip("B1", `Secret projection audit for "${manifest.id}"`, "No secrets(ctx) adapter hook.");
      }
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
