/**
 * Suite: regressions (historical P0-class invariant scans)
 *
 * Generic, class-level checks guarding the bug classes fixed from earlier P0 scans:
 *   - P0A Form submit controls: primary button inside a text-input <form> must be wired
 *     and submit on a real pointer tap (catches dead type="button" / keyboard-only Enter).
 *   - P0B Secret reveal gate: secret card shielded by default, Ready/ack locked until a
 *     fresh peek, and any server deal/version change automatically re-shields and re-locks.
 *   - P0C Alternate-mode copy lexicon: prohibited mode vocabulary absent from every surface
 *     (SetupPanel, Intro, active phone/TV/ModeratorView, WS metadata) in the alternate mode.
 *   - P0D Min-player victory actions: when competing players < manifest minPlayers, finished
 *     victory UI must not expose an enabled plain Rematch that errors; it must offer a
 *     role-switch recovery or clear disabled state, and the recovery must start cleanly.
 *
 * Registry-driven: discovers games from /api/games and invokes optional class-level adapter
 * hooks in qa-scans/games/<id>.mjs (regressionFormSubmit, regressionSecretReset,
 * regressionModeCopy, regressionRematchGate). Adapter hooks only supply fixtures/state
 * traversal; the assertions are generic class auditors in qa-scans/lib/auditors.mjs.
 */
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { launchBrowser, createPageErrorBag, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "regressions",
  description: "Historical P0-class invariant scans (pointer form submit, secret reveal re-shield, alternate-mode copy lexicon, min-player victory gate)",
  rules: ["P0A", "P0B", "P0C", "P0D", "H1"],
};

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    browser = await launchBrowser();
    const manifests = await discoverGames();
    const adapters = await loadAdapters();
    const hooks = [
      ["regressionFormSubmit", "P0A"],
      ["regressionSecretReset", "P0B"],
      ["regressionModeCopy", "P0C"],
      ["regressionRematchGate", "P0D"],
    ];
    let executed = 0;
    const hooked = [];
    for (const manifest of manifests) {
      const adapter = adapters.get(manifest.id);
      if (!adapter) continue; // generic suite reports missing adapter as P2 COV
      for (const [fnName, ruleId] of hooks) {
        const fn = adapter[fnName];
        if (typeof fn !== "function") continue;
        executed += 1;
        hooked.push(manifest.id + ":" + ruleId);
        await fn({ report, tracker, browser, bag, manifest });
      }
    }
    report.note("P0-class adapter hooks executed: " + executed + " across " + manifests.length + " registered games (" + (hooked.join(", ") || "none") + ")");
    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
