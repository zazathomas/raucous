/**
 * Playwright browser/context/page helpers for Raucous mobile (390x844) & TV Stage (1280x800).
 */
import { chromium } from "playwright";
import { BASE_URL, HEADED, PHONE_VIEWPORT, TV_VIEWPORT } from "./config.mjs";

export async function launchBrowser(opts = {}) {
  return chromium.launch({
    headless: opts.headed !== undefined ? !opts.headed : !HEADED,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
}

export function createPageErrorBag() {
  return {
    consoleErrors: [],
    pageErrors: [],
    http5xx: [],
    http4xx: [],
  };
}

export function attachPageWatchers(page, label, bag) {
  page.on("pageerror", (err) => {
    bag.pageErrors.push({ label, message: err.message });
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Ignore benign missing-icon/font browser noise if any
      if (/Failed to load resource/i.test(text) && /favicon|fonts\.googleapis|manifest/i.test(text)) {
        return;
      }
      bag.consoleErrors.push({ label, text });
    }
  });
  page.on("response", (res) => {
    const url = res.url();
    if (!url.startsWith(BASE_URL)) return;
    const status = res.status();
    if (status >= 500) {
      bag.http5xx.push({ label, url: url.replace(BASE_URL, ""), status });
    } else if (status >= 400 && /\/api\//.test(url)) {
      bag.http4xx.push({ label, url: url.replace(BASE_URL, ""), status });
    }
  });
  return bag;
}

/**
 * Seeds a saved participant seat and theme in localStorage before initial page load.
 */
export async function seedLocalStorage(ctx, { session = null, theme = "riso", muteSound = true, onceKey = null } = {}) {
  await ctx.addInitScript(
    (d) => {
      try {
        if (d.onceKey) {
          if (sessionStorage.getItem(d.onceKey)) return;
          sessionStorage.setItem(d.onceKey, "1");
        }
        if (d.theme) localStorage.setItem("raucous:v1:theme", d.theme);
        if (d.muteSound) localStorage.setItem("raucous:v1:sound-muted", "1");
        if (d.session) {
          localStorage.setItem(
            "raucous:v1:room:" + d.session.roomCode.toUpperCase(),
            JSON.stringify({
              roomCode: d.session.roomCode,
              roomId: d.session.roomId,
              participantId: d.session.participantId,
              deviceToken: d.session.deviceToken,
              savedAt: Date.now(),
            }),
          );
        }
      } catch {
        /* ignore */
      }
    },
    { session, theme, muteSound, onceKey },
  );
}

/**
 * Switches theme cleanly on an already-open page without recreating the browser context.
 */
export async function setPageTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem("raucous:v1:theme", t);
    document.documentElement.dataset.theme = t;
  }, theme);
  await page.waitForTimeout(150);
}

export async function openPhone(browser, tracker, { path = "/", session = null, theme = "riso", label = "phone", bag = null, reducedMotion = false, onceKey = null } = {}) {
  const ctx = await browser.newContext({
    viewport: PHONE_VIEWPORT,
    reducedMotion: reducedMotion ? "reduce" : "no-preference",
  });
  if (tracker) tracker.trackContext(ctx);
  await seedLocalStorage(ctx, { session, theme, onceKey });
  const page = await ctx.newPage();
  if (bag) attachPageWatchers(page, label, bag);
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
  return { ctx, page, label };
}

export async function openStage(browser, tracker, { roomCode, theme = "riso", label = "stage", bag = null } = {}) {
  const ctx = await browser.newContext({ viewport: TV_VIEWPORT });
  if (tracker) tracker.trackContext(ctx);
  await seedLocalStorage(ctx, { session: null, theme });
  const page = await ctx.newPage();
  if (bag) attachPageWatchers(page, label, bag);
  await page.goto(`${BASE_URL}/room/${encodeURIComponent(roomCode)}/stage`, { waitUntil: "domcontentloaded" });
  return { ctx, page, label };
}

export function reportPageHygiene(bag, report, ruleId = "H1", { allowExpected4xx = true } = {}) {
  const realConsoleErrors = bag.consoleErrors.filter(
    (e) => !(allowExpected4xx && /status of 40[01349]/.test(e.text)),
  );
  report.check(
    "P2",
    ruleId,
    "Zero uncaught pageerrors",
    bag.pageErrors.length === 0,
    bag.pageErrors.map((e) => `${e.label}: ${e.message}`).join(" | "),
    bag.pageErrors.slice(0, 5),
  );
  report.check(
    "P2",
    ruleId,
    "Zero unexpected console.error logs",
    realConsoleErrors.length === 0,
    realConsoleErrors.map((e) => `${e.label}: ${e.text}`).join(" | "),
    realConsoleErrors.slice(0, 5),
  );
  report.check(
    "P1",
    ruleId,
    "Zero HTTP 5xx responses",
    bag.http5xx.length === 0,
    bag.http5xx.map((e) => `${e.label}: ${e.status} ${e.url}`).join(" | "),
    bag.http5xx.slice(0, 5),
  );
}
