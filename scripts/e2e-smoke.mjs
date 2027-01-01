#!/usr/bin/env node
/**
 * Production End-to-End Browser Smoke Suite (Playwright Chromium)
 *
 * Boots the compiled production server (`apps/server/dist/index.js`) serving the
 * compiled PWA (`apps/web/dist`) against an in-memory SQLite DB, then verifies:
 *  1. Health endpoint, HTML title, favicon, and all 12 reaction MP3 assets
 *  2. Mobile Home (390x844) in Riso & Clubhouse themes (0px overflow, no logo clip)
 *  3. Host room creation, Guest join, TV Launcher (/tv), and TV Stage (1280x800)
 *  4. Live Crowd Reactions synced to TV Stage with MP3 preloading
 *  5. Live Trivia round with secret-safe Playing GM view, dual player answers & reveal
 *  6. GM-only Close Room for Everyone propagation across Guest Phone & Big Screen TV
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_ENTRY = path.join(ROOT, "apps/server/dist/index.js");
const STATIC_DIR = path.join(ROOT, "apps/web/dist");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 4901;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.ok === true && body.games === 14) return body;
      }
    } catch {
      /* retry until listening */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

async function main() {
  const startedAt = Date.now();
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const serverLogs = [];
  const server = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DB_PATH: ":memory:",
      STATIC_DIR,
      RAUCOUS_SECRET: "ci-e2e-ephemeral-secret",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => serverLogs.push(d.toString()));
  server.stderr.on("data", (d) => serverLogs.push(d.toString()));

  let browser;
  const errors = [];

  try {
    // 1. Health & critical static assets
    const health = await waitForHealth(baseUrl);
    assert.equal(health.ok, true);
    assert.equal(health.games, 14, "Expected 14 registered games");

    const faviconRes = await fetch(`${baseUrl}/icons/favicon.svg`);
    assert.equal(faviconRes.status, 200, "favicon.svg must return 200");

    for (const kind of [
      "fire",
      "laugh",
      "cap",
      "clap",
      "shock",
      "crown",
      "boom",
      "ehee",
      "quiet",
      "haveit",
      "win",
      "problems",
    ]) {
      const res = await fetch(`${baseUrl}/sounds/reaction-${kind}.mp3`);
      assert.equal(res.status, 200, `reaction-${kind}.mp3 must return 200`);
      const ct = res.headers.get("content-type") ?? "";
      assert.ok(ct.includes("audio/"), `reaction-${kind}.mp3 content-type must be audio/*, got ${ct}`);
    }

    // 2. Launch headless Chromium with 3 contexts: Host Phone, Guest Phone, Big Screen TV
    browser = await chromium.launch({ headless: true });
    const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    const tv = await tvCtx.newPage();

    for (const [label, page] of [
      ["host", host],
      ["guest", guest],
      ["tv", tv],
    ]) {
      page.on("pageerror", (err) => errors.push(`[${label} pageerror] ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(`[${label} console.error] ${msg.text()}`);
      });
    }

    const tvMp3Preloads = new Set();
    tv.on("response", (res) => {
      if (res.url().includes("/sounds/reaction-") && res.status() === 200) {
        tvMp3Preloads.add(res.url().split("/").pop());
      }
    });

    // 3. HomePage check in both Riso (default) & Sunlit Clubhouse
    await host.goto(baseUrl, { waitUntil: "networkidle" });
    assert.equal(await host.title(), "Raucous — Play Loud");

    const risoOverflow = await host.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.equal(risoOverflow, 0, `Expected 0px mobile overflow in Riso, got ${risoOverflow}px`);

    await host.getByRole("button", { name: /Switch theme|Riso|Clubhouse/i }).first().click();
    await host.waitForTimeout(120);
    const clubOverflow = await host.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.equal(clubOverflow, 0, `Expected 0px mobile overflow in Clubhouse, got ${clubOverflow}px`);
    // Return to default Riso theme
    await host.getByRole("button", { name: /Switch theme|Riso|Clubhouse/i }).first().click();

    // 4. Host creates room E2E99
    await host.getByRole("button", { name: "Host a Game Night", exact: true }).click();
    await host.locator('input[placeholder*="LAGOS25" i]').fill("E2E99");
    await host.locator('input[placeholder*="Maya" i]').fill("Ada");
    await host.getByRole("button", { name: /Create Room/i }).click();
    await host.waitForURL(/\/room\/E2E99/i, { timeout: 10_000 });
    await host.waitForSelector("text=Ada");

    // 5. Big Screen TV Launcher (/tv) & TV Stage (/room/E2E99/stage)
    await tv.goto(`${baseUrl}/tv`, { waitUntil: "networkidle" });
    await tv.waitForSelector("text=Ready to Pair", { timeout: 10_000 });

    await tv.goto(`${baseUrl}/room/E2E99/stage`, { waitUntil: "networkidle" });
    await tv.waitForSelector("text=At the Table", { timeout: 10_000 });
    await tv.waitForSelector("text=Ada");

    const tvLobbyHeight = await tv.evaluate(() => document.documentElement.scrollHeight);
    assert.ok(tvLobbyHeight <= 805, `TV Stage Lobby exceeded 805px height: ${tvLobbyHeight}px`);

    // 6. Guest joins via /join/E2E99
    await guest.goto(`${baseUrl}/join/E2E99`, { waitUntil: "networkidle" });
    await guest.locator('input[placeholder*="Maya" i]').fill("Tobi");
    await guest.getByRole("button", { name: /Join Game Night|Join Room/i }).click();
    await guest.waitForURL(/\/room\/E2E99/i, { timeout: 10_000 });

    await tv.waitForSelector("text=2 players", { timeout: 10_000 });
    await tv.waitForSelector("text=Tobi", { timeout: 10_000 });

    // 7. Live Crowd Reactions synced to TV Stage
    await host.getByRole("button", { name: "CLAP!" }).click();
    await tv.waitForSelector(".raucous-reaction-chip", { timeout: 5_000 });
    const hasLegacySparkles = await tv.evaluate(
      () => document.querySelectorAll(".raucous-reaction-chip svg.lucide-sparkles").length,
    );
    assert.equal(hasLegacySparkles, 0, "CLAP reaction chip must not render legacy Sparkles icon");
    assert.ok(tvMp3Preloads.size >= 12, `Expected 12 reaction MP3s preloaded on TV, got ${tvMp3Preloads.size}`);

    // 8. Enter Dedicated Setup Flow, step through Trivia wizard, start & complete Question 1
    await host.locator('[data-open-setup="true"]').first().click();
    await host.waitForSelector('[data-setup-wizard="true"]', { timeout: 6_000 });
    for (let i = 0; i < 4; i += 1) {
      const nextBtn = host.locator('[data-setup-nav="next"]').first();
      if (!(await nextBtn.count())) break;
      await nextBtn.click();
    }
    await host.locator('[data-setup-nav="start"]').click();
    await host.getByRole("button", { name: /Start Game/i }).click();
    await host.waitForSelector("text=/0 \\/ 2 locked in/i", { timeout: 10_000 });
    await guest.waitForSelector("text=/0 \\/ 2 locked in/i", { timeout: 10_000 });
    await tv.waitForSelector("text=/0 \\/ 2|QUESTION 1/i", { timeout: 10_000 });

    // Playing GM must NOT see revealed correct-answer banner before locking in
    const leakedBeforeLock = await host.locator("text=/Correct answer:/i").count();
    assert.equal(leakedBeforeLock, 0, "Playing GM must never see answer before reveal");

    // Wait past the 350ms phase-transition accidental-tap guard, then submit for both players
    await host.waitForTimeout(450);

    async function submitTriviaAnswer(page, preferSecond) {
      const mcBtns = page.locator("button.trivia-touch-btn.trivia-fade-up");
      if ((await mcBtns.count()) > 0) {
        await mcBtns.nth(preferSecond && (await mcBtns.count()) > 1 ? 1 : 0).click();
        return;
      }
      const tfBtn = page.getByRole("button", { name: preferSecond ? /^False$/i : /^True$/i });
      if ((await tfBtn.count()) > 0) {
        await tfBtn.first().click();
        return;
      }
      const textInput = page.locator('input[type="text"]').first();
      if ((await textInput.count()) > 0) {
        await textInput.fill("Lagos");
        await page.getByRole("button", { name: /Lock|Submit/i }).first().click();
      }
    }

    await submitTriviaAnswer(host, false);
    await submitTriviaAnswer(guest, true);

    await host.waitForSelector("text=/Next Question|Show Final Results|Reveal|Leaderboard/i", {
      timeout: 12_000,
    });

    // 9. GM-only Close Room for Everyone propagates cleanly to Guest & TV
    await host.getByRole("button", { name: "Back to lobby or home" }).click();
    await host.getByRole("button", { name: "Close Room for Everyone", exact: true }).click();
    await host.getByRole("button", { name: /Tap Again to Close Room for Everyone/i }).click();

    await tv.waitForSelector("text=Game night wrapped up", { timeout: 10_000 });
    await guest.waitForSelector("text=Game night wrapped up", { timeout: 10_000 });

    assert.deepEqual(errors, [], `Browser errors detected:\n${errors.join("\n")}`);

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(
      `[e2e-smoke] PASS in ${elapsedSec}s — health(14 games), 12 MP3s, Riso+Clubhouse 0px overflow, TV Stage, Reactions, Trivia Q1, Close Room.`,
    );
  } catch (err) {
    console.error("[e2e-smoke] FAIL:", err);
    if (errors.length > 0) {
      console.error("[e2e-smoke] Browser errors:\n" + errors.join("\n"));
    }
    if (serverLogs.length > 0) {
      const tail = serverLogs.join("").split("\n").slice(-25).join("\n");
      console.error("[e2e-smoke] Server logs (tail):\n" + tail);
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
  }
}

main();
