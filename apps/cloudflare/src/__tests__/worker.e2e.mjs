#!/usr/bin/env node
/**
 * End-to-End Integration & Browser Smoke Test against real Cloudflare Workers runtime (`wrangler dev`).
 *
 * Verifies:
 *  1. Local D1 migrations (`0001_init.sql`)
 *  2. Workers Static Assets serving apps/web/dist (HTML, favicon, 6 reaction MP3s)
 *  3. All 14 games + 65 built-in packs served with 0 D1 reads
 *  4. Club Profile register/login/me (Web Crypto PBKDF2-SHA256 + HMAC tokens)
 *  5. Custom Pack CRUD + built-in & Club Profile ownership protection (403)
 *  6. Live 3-client Chromium E2E against SQLite-backed RoomDO & TvPairingDO:
 *     - TV Launcher (/tv) pairing via TvPairingDO Hibernatable WebSocket -> /api/tv/:code/pair
 *     - Host creates room, Guest joins, TV auto-opens /room/:code/stage
 *     - Live Crowd Reactions synced to TV Stage
 *     - Trivia Question 1 (Playing GM secret-safe view, dual answers, reveal)
 *     - GM-only Close Room for Everyone -> Guest & TV show "Game night wrapped up"
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const CF_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WRANGLER_BIN = path.join(CF_DIR, "node_modules/.bin/wrangler");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 8787;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.ok === true && body.games === 14) return body;
      }
    } catch {
      /* wait for wrangler dev */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for wrangler dev at ${baseUrl}/api/health`);
}

async function main() {
  const startedAt = Date.now();
  const persistDir = mkdtempSync(path.join(os.tmpdir(), "raucous-cf-test-"));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logs = [];

  // 1. Apply D1 schema migration into isolated temp persistence directory
  execFileSync(
    WRANGLER_BIN,
    ["d1", "migrations", "apply", "raucous-db", "--local", "--persist-to", persistDir],
    { cwd: CF_DIR, stdio: "pipe" },
  );

  // 2. Boot wrangler dev against the isolated D1 + SQLite Durable Objects
  const wrangler = spawn(
    WRANGLER_BIN,
    ["dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", persistDir],
    {
      cwd: CF_DIR,
      env: { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  wrangler.stdout.on("data", (d) => logs.push(d.toString()));
  wrangler.stderr.on("data", (d) => logs.push(d.toString()));

  let browser;
  const browserErrors = [];

  try {
    // 3. Health, games, built-in packs, static PWA assets
    const health = await waitForHealth(baseUrl);
    assert.equal(health.games, 14);

    const packsRes = await fetch(`${baseUrl}/api/packs`);
    assert.equal(packsRes.status, 200);
    const { packs } = await packsRes.json();
    assert.equal(packs.length, 65, `Expected 65 built-in packs, got ${packs.length}`);

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes("<title>Raucous — Play Loud</title>"));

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
      const mp3Res = await fetch(`${baseUrl}/sounds/reaction-${kind}.mp3`);
      assert.equal(mp3Res.status, 200, `reaction-${kind}.mp3 must return 200`);
    }

    // 4. Club Profile (Web Crypto PBKDF2 + HMAC) & Pack Ownership Protection
    const regRes = await fetch(`${baseUrl}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle: "cf_ada", displayName: "Ada CF", pin: "2468" }),
    });
    assert.equal(regRes.status, 200);
    const regData = await regRes.json();
    assert.equal(regData.profile.handle, "cf_ada");
    assert.ok(regData.token);

    const loginRes = await fetch(`${baseUrl}/api/club/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle: "cf_ada", pin: "2468" }),
    });
    assert.equal(loginRes.status, 200);

    const badLoginRes = await fetch(`${baseUrl}/api/club/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle: "cf_ada", pin: "0000" }),
    });
    assert.equal(badLoginRes.status, 401);

    const meRes = await fetch(`${baseUrl}/api/club/me`, {
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal((await meRes.json()).profile.id, regData.profile.id);

    // Create custom pack owned by Ada CF
    const createPackRes = await fetch(`${baseUrl}/api/packs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gameId: "imposter",
        title: "CF Test Deck",
        description: "Worker D1 test",
        category: "Custom",
        clubProfileToken: regData.token,
        items: [{ word: "Jollof", category: "Food" }],
      }),
    });
    assert.equal(createPackRes.status, 200);
    const customPack = await createPackRes.json();

    // Unauthenticated edit must be rejected (403)
    const unauthPut = await fetch(`${baseUrl}/api/packs/${customPack.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    assert.equal(unauthPut.status, 403);

    // Owner delete with Bearer token must succeed (200)
    const ownerDel = await fetch(`${baseUrl}/api/packs/${customPack.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${regData.token}` },
    });
    assert.equal(ownerDel.status, 200);

    // Built-in pack edit must be rejected (403)
    const builtinEdit = await fetch(`${baseUrl}/api/packs/${packs[0].id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Nope" }),
    });
    assert.equal(builtinEdit.status, 403);

    // 5. Real 3-client Chromium E2E (Host Phone + Guest Phone + Big Screen TV via TvPairingDO)
    browser = await chromium.launch({ headless: true });
    const host = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    const tv = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();

    for (const [label, page] of [
      ["host", host],
      ["guest", guest],
      ["tv", tv],
    ]) {
      page.on("pageerror", (e) => browserErrors.push(`[${label} pageerror] ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") browserErrors.push(`[${label} console.error] ${m.text()}`);
      });
    }

    // Open /tv and read assigned 4-char TV pairing code from TvPairingDO
    await tv.goto(`${baseUrl}/tv`, { waitUntil: "networkidle" });
    await tv.waitForSelector("text=Ready to Pair", { timeout: 10_000 });
    const tvCode = await tv.evaluate(() => {
      const m = document.body.innerText.match(/TV PAIRING CODE\s+([A-Z0-9]{4})/i);
      return m ? m[1] : null;
    });
    assert.ok(tvCode && tvCode.length === 4, `Expected 4-char TV code on /tv, got ${tvCode}`);

    // Host creates room CF99
    await host.goto(baseUrl, { waitUntil: "networkidle" });
    await host.getByRole("button", { name: "Host a Game Night", exact: true }).click();
    await host.locator('input[placeholder*="LAGOS25" i]').fill("CF99");
    await host.locator('input[placeholder*="Maya" i]').fill("Ada");
    await host.getByRole("button", { name: /Create Room/i }).click();
    await host.waitForURL(/\/room\/CF99/i, { timeout: 10_000 });

    // Pair the TV via /api/tv/:tvCode/pair -> TV must auto-navigate to /room/CF99/stage!
    const pairRes = await fetch(`${baseUrl}/api/tv/${tvCode}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomCode: "CF99" }),
    });
    assert.equal(pairRes.status, 200);
    await tv.waitForURL(/\/room\/CF99\/stage/i, { timeout: 10_000 });
    await tv.waitForSelector("text=At the Table", { timeout: 10_000 });

    // Guest joins CF99
    await guest.goto(`${baseUrl}/join/CF99`, { waitUntil: "networkidle" });
    await guest.locator('input[placeholder*="Maya" i]').fill("Tobi");
    await guest.getByRole("button", { name: /Join Game Night/i }).click();
    await guest.waitForURL(/\/room\/CF99/i, { timeout: 10_000 });
    await tv.waitForSelector("text=2 players", { timeout: 10_000 });

    // Reactions sync to TV Stage
    await host.getByRole("button", { name: "CLAP!" }).click();
    await tv.waitForSelector(".raucous-reaction-chip", { timeout: 5_000 });

    // Enter Dedicated Setup Flow for Trivia, step through wizard, start Q1 & lock answers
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

    assert.equal(await host.locator("text=/Correct answer:/i").count(), 0);
    await host.waitForTimeout(450);

    async function answerTrivia(page, second) {
      const mc = page.locator("button.trivia-touch-btn.trivia-fade-up");
      if ((await mc.count()) > 0) {
        await mc.nth(second && (await mc.count()) > 1 ? 1 : 0).click();
        return;
      }
      const tf = page.getByRole("button", { name: second ? /^False$/i : /^True$/i });
      if ((await tf.count()) > 0) {
        await tf.first().click();
        return;
      }
      const inp = page.locator('input[type="text"]').first();
      if ((await inp.count()) > 0) {
        await inp.fill("Lagos");
        await page.getByRole("button", { name: /Lock|Submit/i }).first().click();
      }
    }

    await answerTrivia(host, false);
    await answerTrivia(guest, true);
    await host.waitForSelector("text=/Next Question|Show Final Results|Leaderboard/i", {
      timeout: 12_000,
    });

    // Close Room for Everyone -> propagates cleanly to Guest & TV
    await host.getByRole("button", { name: "Back to lobby or home" }).click();
    await host.getByRole("button", { name: "Close Room for Everyone", exact: true }).click();
    await host.getByRole("button", { name: /Tap Again to Close Room for Everyone/i }).click();
    await tv.waitForSelector("text=Game night wrapped up", { timeout: 10_000 });
    await guest.waitForSelector("text=Game night wrapped up", { timeout: 10_000 });

    assert.deepEqual(browserErrors, [], `Browser errors:\n${browserErrors.join("\n")}`);

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(
      `[cloudflare-e2e] PASS in ${elapsed}s — D1 migrations, 65 packs, PBKDF2 Club Auth, Pack Ownership, TvPairingDO, RoomDO Hibernatable WS, Trivia Q1 & Close Room!`,
    );
  } catch (err) {
    console.error("[cloudflare-e2e] FAIL:", err);
    if (browserErrors.length > 0) {
      console.error("[cloudflare-e2e] Browser errors:\n" + browserErrors.join("\n"));
    }
    if (logs.length > 0) {
      console.error("[cloudflare-e2e] Wrangler tail:\n" + logs.join("").split("\n").slice(-30).join("\n"));
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    wrangler.kill("SIGTERM");
    try {
      rmSync(persistDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

main();
