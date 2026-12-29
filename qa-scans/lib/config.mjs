/**
 * Shared configuration and deterministic utility helpers for Raucous QA scans.
 */

export const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:3001").replace(/\/+$/, "");
export const WS_BASE = BASE_URL.replace(/^http/, "ws");
export const HEADED = process.env.HEADED === "1" || process.argv.includes("--headed");

let roomSeq = 0;

/**
 * Generates a unique room code matching Raucous's 4-10 uppercase alphanumeric rule.
 * Always prefixed with `QASCAN` (6 chars) + 1-char suite tag + 3-char unique suffix = 10 chars.
 */
export function makeRoomCode(suiteTag = "X") {
  roomSeq += 1;
  const tag = String(suiteTag || "X").replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "X";
  const timePart = Date.now().toString(36).slice(-2).toUpperCase();
  const seqPart = ((roomSeq * 7 + Math.floor(Math.random() * 36)) % 36).toString(36).toUpperCase();
  return `QASCAN${tag}${timePart}${seqPart}`.slice(0, 10);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitUntil(pred, timeoutMs = 8000, intervalMs = 40, label = "condition") {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const val = await pred();
      if (val) return val;
    } catch {
      /* keep polling */
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
}

export const THEMES = ["riso", "clubhouse"];
export const PHONE_VIEWPORT = { width: 390, height: 844 };
export const TV_VIEWPORT = { width: 1280, height: 800 };

export const ALL_GAME_IDS = [
  "trivia",
  "charades",
  "imposter",
  "debate",
  "npat",
  "taboo",
  "nawho",
  "banter",
  "doordrink",
  "wavelength",
];
