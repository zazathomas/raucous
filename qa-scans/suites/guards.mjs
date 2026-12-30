/**
 * Suite: guards (Classes C1, C2, C3, C4, D2)
 *
 * Pure registry-driven runner for action guards, double-taps, reconnect recovery,
 * pause contracts, game invariants, and room-shell destructive 2-tap confirmations.
 * All per-game guard/pause/invariant drivers live in `qa-scans/games/<id>.mjs`
 * (`guards(ctx)`).
 */
import { sleep } from "../lib/config.mjs";
import { FixtureTracker } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "guards",
  description: "Registry-driven double-tap/drift guards, WS debounce, reconnect recovery, pause contract, invariants & 2-tap confirms (Class C, D2)",
  rules: ["C1", "C2", "C3", "C4", "D2", "H1"],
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
      tag: "G",
      roomName: "QA Scan Guards Table",
      names: ["GuardHost", "GuardP2", "GuardP3", "GuardP4"],
      stage: true,
    });
    const { roomCode, seats, host, guests: [p2, p3, p4], stage, all, byId } = table;

    const hostPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "guards-host",
      bag,
    });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    for (const manifest of manifests) {
      const adapter = adapters.get(manifest.id);
      if (adapter && typeof adapter.guards === "function") {
        await adapter.guards({
          manifest,
          table,
          roomCode,
          seats,
          host,
          p2,
          p3,
          p4,
          stage,
          all,
          byId,
          hostPhone,
          browser,
          bag,
          tracker,
          report,
          returnToLobby: (h = host, a = all) => returnToLobby(h, a),
        });
        await returnToLobby(host, all);
      } else {
        report.skip("C1", `Action guard & invariant checks for "${manifest.id}"`, "No guards(ctx) adapter hook.");
      }
    }

    await hostPhone.ctx.close().catch(() => {});

    /* ================================================================== */
    /* D2: Room-shell destructive 2-tap confirmations (game-agnostic)     */
    /* ================================================================== */
    {
      const soloManifest = manifests.find((m) => (m.minPlayers ?? 1) <= 1) || manifests[0];
      const d2Table = await setupRoomTable(tracker, {
        tag: "D",
        roomName: "QA Scan Confirm Table",
        names: ["D2Host", "D2Victim"],
        stage: false,
      });
      const d2Phone = await openPhone(browser, tracker, {
        path: `/room/${d2Table.roomCode}`,
        session: d2Table.seats[0],
        theme: "riso",
        label: "guards-d2",
        bag,
      });
      await d2Phone.page.waitForSelector("text=At the Table", { timeout: 8000 });

      // 1. Kick 2-tap confirm
      await d2Phone.page.locator('button[aria-label="Room and role controls"]').first().click();
      await d2Phone.page.waitForSelector("text=Room & Role Controls", { timeout: 5000 });
      const kick1 = d2Phone.page.locator('button[aria-label="Kick D2Victim"]').first();
      await kick1.click();
      await sleep(250);
      const kick2 = d2Phone.page.locator('button[aria-label="Confirm? Kick D2Victim"]').first();
      report.check(
        "P2",
        "D2",
        "Kick first tap arms confirmation without kicking immediately",
        (await kick2.count()) > 0 && !d2Table.guests[0].closed,
      );
      await kick2.click();
      await d2Table.guests[0].waitFor((c) => c.closed, 4000);
      report.check("P2", "D2", "Kick second tap executes kick", d2Table.guests[0].closed);
      await d2Phone.page.keyboard.press("Escape").catch(() => {});
      await sleep(250);

      // 2. End Active Game (tap 1 opens confirmation sheet without ending; tap 2 returns everyone to lobby)
      d2Table.host.send({ type: "room:start_game", gameId: soloManifest.id, config: {} });
      await d2Table.host.waitFor((c) => c.activeGame !== null, 5000);
      await sleep(300);
      await d2Phone.page.locator('button[aria-label="Back to lobby or home"]').first().click();
      await sleep(300);
      const endBtn = d2Phone.page.locator('button:has-text("Return Everyone to Lobby")').first();
      report.check(
        "P2",
        "D2",
        "End active game first tap opens confirmation sheet without ending game",
        (await endBtn.count()) > 0 && d2Table.host.activeGame !== null,
      );
      await endBtn.click();
      await d2Table.host.waitFor((c) => c.activeGame === null, 5000);
      report.check("P2", "D2", "End active game second tap returns everyone to lobby", d2Table.host.activeGame === null);

      // 3. Close Room 2-tap confirm (via Room & Role Controls sheet in lobby)
      await d2Phone.page.locator('button[aria-label="Room and role controls"]').first().click();
      await d2Phone.page.waitForSelector("text=Room & Role Controls", { timeout: 5000 });
      await sleep(250);
      const closeBtn = d2Phone.page.locator('button:has-text("Close Room for Everyone")').first();
      await closeBtn.scrollIntoViewIfNeeded();
      await closeBtn.click();
      await sleep(250);
      const closeConfirm = d2Phone.page.locator('button:has-text("Tap Again to Close Room for Everyone")').first();
      report.check(
        "P2",
        "D2",
        "Close Room requires 2-tap confirmation",
        (await closeConfirm.count()) > 0 && d2Table.host.room?.status !== "closed",
      );
      await closeConfirm.click();
      await d2Table.host.waitFor((c) => c.closed || c.room?.status === "closed", 4000);
      report.check(
        "P2",
        "D2",
        "Close Room second tap closes the room",
        d2Table.host.closed || d2Table.host.room?.status === "closed",
      );
      await d2Phone.ctx.close();
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
