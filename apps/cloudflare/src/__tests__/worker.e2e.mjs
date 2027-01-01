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
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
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

/** Count persisted Durable Object SQLite object files (excludes namespace metadata). */
function countDoSqliteFiles(dir) {
  let count = 0;
  const walk = (current) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (
        entry.isFile() &&
        entry.name.endsWith(".sqlite") &&
        entry.name !== "metadata.sqlite" &&
        full.replaceAll("\\", "/").includes("/do/")
      ) {
        count += 1;
      }
    }
  };
  walk(dir);
  return count;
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

function connectRoomClient(wsUrl) {
  const messages = [];
  let cursor = 0;
  const listeners = new Set();
  const ws = new WebSocket(wsUrl);
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener(
      "error",
      () => reject(new Error(`WebSocket connection failed: ${wsUrl}`)),
      { once: true },
    );
  });
  ws.addEventListener("message", (event) => {
    messages.push(JSON.parse(String(event.data)));
    for (const listener of [...listeners]) listener();
  });
  const waitFor = (predicate, timeoutMs = 10_000) =>
    new Promise((resolve, reject) => {
      let timer = null;
      const cleanup = () => {
        if (timer !== null) clearTimeout(timer);
        listeners.delete(check);
      };
      const check = () => {
        for (let i = cursor; i < messages.length; i += 1) {
          if (predicate(messages[i])) {
            cursor = i + 1;
            cleanup();
            resolve(messages[i]);
            return true;
          }
        }
        return false;
      };
      if (check()) return;
      timer = setTimeout(() => {
        cleanup();
        reject(new Error("Timed out waiting for room WebSocket message"));
      }, timeoutMs);
      listeners.add(check);
    });
  return { ws, opened, waitFor, send: (msg) => ws.send(JSON.stringify(msg)) };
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
    [
      "dev",
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--persist-to",
      persistDir,
      "--var",
      "RAUCOUS_SECRET:local-cf-e2e-test-secret-not-for-production",
    ],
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

    // Unmatched /api/* and /ws/* (plus the bare /api and /ws roots) return JSON 404
    // (never the SPA shell).
    for (const unknownPath of ["/api", "/api/does-not-exist", "/ws", "/ws/unknown"]) {
      const unknownRes = await fetch(`${baseUrl}${unknownPath}`);
      assert.equal(unknownRes.status, 404, `${unknownPath} must return 404`);
      const unknownBody = await unknownRes.json();
      assert.equal(unknownBody.code, "NOT_FOUND");
    }

    // Plain HTTP GET /ws/tv without Upgrade returns 426 JSON.
    const plainTvWs = await fetch(`${baseUrl}/ws/tv`);
    assert.equal(plainTvWs.status, 426);
    assert.equal((await plainTvWs.json()).code, "UPGRADE_REQUIRED");

    // A code that never existed is rejected from D1 before any RoomDO is instantiated.
    const missingRoomRes = await fetch(`${baseUrl}/api/rooms/NOPE99`);
    assert.equal(missingRoomRes.status, 404);
    assert.equal((await missingRoomRes.json()).code, "ROOM_NOT_FOUND");

    // Joining a code that never existed is also rejected from D1 before any RoomDO is instantiated.
    const missingJoinRes = await fetch(`${baseUrl}/api/rooms/NOPE99/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Nobody" }),
    });
    assert.equal(missingJoinRes.status, 404);
    assert.equal((await missingJoinRes.json()).code, "ROOM_NOT_FOUND");

    // A bogus room WebSocket upgrade is rejected from D1 with close 4004 ROOM_NOT_FOUND,
    // and never instantiates an empty RoomDO SQLite file.
    const doFilesBeforeBogusWs = countDoSqliteFiles(persistDir);
    assert.equal(
      doFilesBeforeBogusWs,
      0,
      "No RoomDO SQLite file should exist before the first room or TV is created",
    );
    const bogusWsResult = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/ws/rooms/ZZZZ?mode=stage`);
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for bogus room WebSocket to close")),
        10_000,
      );
      ws.addEventListener("close", (event) => {
        clearTimeout(timer);
        resolve({ code: event.code, reason: event.reason });
      });
      ws.addEventListener("error", () => {
        /* handshake errors always follow with close */
      });
    });
    assert.equal(bogusWsResult.code, 4004);
    assert.equal(bogusWsResult.reason, "ROOM_NOT_FOUND");
    assert.equal(
      countDoSqliteFiles(persistDir),
      doFilesBeforeBogusWs,
      "Bogus room WS probe must not create a RoomDO SQLite file",
    );

    // Room WS upgrades are rate limited per (IP, room): the 41st attempt is refused before D1/DO.
    const rateLimitWsUrl = `${baseUrl.replace(/^http/, "ws")}/ws/rooms/RATE1?mode=stage`;
    const connectRateLimitWs = () =>
      new Promise((resolve) => {
        const ws = new WebSocket(rateLimitWsUrl);
        let opened = false;
        const timer = setTimeout(() => resolve({ opened, code: -1 }), 10_000);
        ws.addEventListener("open", () => {
          opened = true;
        });
        ws.addEventListener("close", (event) => {
          clearTimeout(timer);
          resolve({ opened, code: event.code });
        });
        ws.addEventListener("error", () => {
          /* handshake rejection surfaces as error then close */
        });
      });
    for (let i = 0; i < 40; i += 1) {
      const result = await connectRateLimitWs();
      assert.equal(result.opened, true, `WS attempt ${i + 1} should reach the 4004 close`);
      assert.equal(result.code, 4004);
    }
    const rateLimitedWs = await connectRateLimitWs();
    assert.notEqual(
      rateLimitedWs.code,
      4004,
      "41st room WS upgrade must be rate-limited with 429 RATE_LIMITED",
    );
    assert.equal(
      countDoSqliteFiles(persistDir),
      doFilesBeforeBogusWs,
      "Rate-limited WS probes must not create any RoomDO SQLite file",
    );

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

    // D1 PIN lockout: 10 wrong attempts lock the handle globally (429 while locked).
    const lockReg = await fetch(`${baseUrl}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle: "cf_lock", displayName: "Lock CF", pin: "1357" }),
    });
    assert.equal(lockReg.status, 200);
    for (let i = 0; i < 10; i += 1) {
      const wrong = await fetch(`${baseUrl}/api/club/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle: "cf_lock", pin: "0000" }),
      });
      assert.equal(wrong.status, 401);
    }
    const lockedLogin = await fetch(`${baseUrl}/api/club/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle: "cf_lock", pin: "1357" }),
    });
    assert.equal(lockedLogin.status, 429);
    assert.equal((await lockedLogin.json()).code, "RATE_LIMITED");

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

    // 4b. Custom 1-card Taboo pack must recycle on mid-game RoomDO actions (CF-PACK-CTX-01)
    const tabooPackRes = await fetch(`${baseUrl}/api/packs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gameId: "taboo",
        title: "CF 1-Card Taboo",
        description: "Single-card cache regression fixture",
        category: "Custom",
        items: [
          {
            word: "Jollof",
            forbidden: ["Party", "Rice", "Stew"],
            category: "Food & Drink",
            difficulty: "easy",
          },
        ],
      }),
    });
    assert.equal(tabooPackRes.status, 200);
    const tabooPack = await tabooPackRes.json();

    const createTabooRoomRes = await fetch(`${baseUrl}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Taboo Cache Test",
        roomCode: "TB01",
        nickname: "TabooHost",
      }),
    });
    assert.equal(createTabooRoomRes.status, 200);
    const tabooHost = await createTabooRoomRes.json();
    const tabooGuests = [];
    for (const nickname of ["TabooG1", "TabooG2", "TabooG3"]) {
      const joinRes = await fetch(`${baseUrl}/api/rooms/TB01/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname }),
      });
      assert.equal(joinRes.status, 200);
      tabooGuests.push(await joinRes.json());
    }
    const wsBase = baseUrl.replace(/^http/, "ws");
    const tabooClients = [tabooHost, ...tabooGuests].map((p) =>
      connectRoomClient(`${wsBase}/ws/rooms/TB01?token=${encodeURIComponent(p.deviceToken)}`),
    );
    try {
      await Promise.all(tabooClients.map((c) => c.opened));
      await Promise.all(tabooClients.map((c) => c.waitFor((m) => m.type === "room:snapshot")));
      const [hostClient] = tabooClients;
      hostClient.send({
        type: "room:start_game",
        gameId: "taboo",
        config: {
          packIds: [tabooPack.id],
          useRoomTeams: false,
          teamCount: 2,
          teamNames: ["Host Squad", "Guest Squad"],
          teamAssignments: {
            [tabooHost.participantId]: "terracotta-foxes",
            [tabooGuests[0].participantId]: "terracotta-foxes",
            [tabooGuests[1].participantId]: "sage-owls",
            [tabooGuests[2].participantId]: "sage-owls",
          },
          turnSeconds: 60,
          roundsPerTeam: 1,
          tabooPenalty: 1,
          passLimit: 3,
        },
      });
      await hostClient.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame?.gameId === "taboo",
      );
      hostClient.send({ type: "game:action", action: { type: "start_game" } });
      await hostClient.waitFor(
        (m) => m.type === "game:update" && m.view?.phase === "handoff",
      );
      hostClient.send({ type: "game:action", action: { type: "start_turn" } });
      const openedTurn = await hostClient.waitFor(
        (m) => m.type === "game:update" && m.view?.phase === "turn",
      );
      assert.equal(openedTurn.view.currentCard?.word, "Jollof");
      assert.equal(openedTurn.view.isCurrentClueGiver, true);
      hostClient.send({ type: "game:action", action: { type: "got_it" } });
      const recycled = await hostClient.waitFor(
        (m) =>
          m.type === "game:update" &&
          m.view?.phase === "turn" &&
          m.view?.cardSequence > openedTurn.view.cardSequence,
      );
      assert.equal(
        recycled.view.currentCard?.word,
        "Jollof",
        "1-card custom Taboo pack must recycle its custom card on mid-game actions",
      );
      assert.equal(recycled.view.totalGotIt, 1);
    } finally {
      for (const c of tabooClients) c.ws.close();
    }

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
    // First, a bogus room code is rejected from D1 with 404 ROOM_NOT_FOUND and never
    // instantiates a new RoomDO SQLite file.
    const doFilesBeforeBogusPair = countDoSqliteFiles(persistDir);
    assert.ok(
      doFilesBeforeBogusPair >= 2,
      `Expected persisted RoomDO/TvPairingDO SQLite files, found ${doFilesBeforeBogusPair}`,
    );
    const missingPairRes = await fetch(`${baseUrl}/api/tv/${tvCode}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomCode: "ZZZZ" }),
    });
    assert.equal(missingPairRes.status, 404);
    assert.equal((await missingPairRes.json()).code, "ROOM_NOT_FOUND");
    assert.equal(
      countDoSqliteFiles(persistDir),
      doFilesBeforeBogusPair,
      "Bogus TV pairing probe must not create a RoomDO SQLite file",
    );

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
