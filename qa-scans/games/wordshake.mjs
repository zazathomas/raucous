import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PACK_CAT_58, TOKEN_50 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertPauseRejects, assertUiHygiene } from "../lib/auditors.mjs";

/* -------------------------------------------------------------------------- */
/* Offline board word finder (mirrors the game's shipped common dictionary)    */
/* -------------------------------------------------------------------------- */

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DICTIONARY_SOURCE = path.join(
  REPO_ROOT,
  "packages",
  "games",
  "wordshake",
  "src",
  "server",
  "dictionaryData.ts",
);

let commonDictCache;

function loadCommonDictionary() {
  if (commonDictCache !== undefined) return commonDictCache;
  try {
    const source = fs.readFileSync(DICTIONARY_SOURCE, "utf8");
    const match = source.match(/WORDSHAKE_COMMON_DICTIONARY_FC\s*=\s*"([^"]+)"/);
    if (!match) {
      commonDictCache = null;
      return null;
    }
    const encoded = match[1];
    const sorted = [];
    const set = new Set();
    let current = "";
    let i = 0;
    while (i < encoded.length) {
      const code = encoded.charCodeAt(i++);
      const prefixLen = code <= 57 ? code - 48 : code - 55;
      const start = i;
      while (i < encoded.length && encoded.charCodeAt(i) >= 97) i += 1;
      current = current.slice(0, prefixLen) + encoded.slice(start, i);
      sorted.push(current);
      set.add(current);
    }
    commonDictCache = { sorted, set };
  } catch {
    commonDictCache = null;
  }
  return commonDictCache;
}

const NEIGHBOR_CACHE = new Map();

function neighborsOf(index, gridSize) {
  const cacheKey = gridSize;
  let table = NEIGHBOR_CACHE.get(cacheKey);
  if (!table) {
    const max = gridSize * gridSize;
    table = Array.from({ length: max }, (_, idx) => {
      const row = Math.floor(idx / gridSize);
      const col = idx % gridSize;
      const list = [];
      for (let dr = -1; dr <= 1; dr += 1) {
        const nr = row + dr;
        if (nr < 0 || nr >= gridSize) continue;
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const nc = col + dc;
          if (nc < 0 || nc >= gridSize) continue;
          list.push(nr * gridSize + nc);
        }
      }
      return list;
    });
    NEIGHBOR_CACHE.set(cacheKey, table);
  }
  return table[index];
}

function sortedHasPrefix(sorted, prefix) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo < sorted.length && sorted[lo].startsWith(prefix);
}

function solveBoardWords(board, gridSize, minLen, dict) {
  const max = gridSize * gridSize;
  if (!Array.isArray(board) || board.length !== max) return [];
  const lower = board.map((tile) => String(tile).toLowerCase());
  const visited = new Uint8Array(max);
  const found = new Set();

  const dfs = (idx, acc) => {
    const next = acc + lower[idx];
    if (!sortedHasPrefix(dict.sorted, next)) return;
    visited[idx] = 1;
    if (next.length >= minLen && dict.set.has(next)) found.add(next);
    for (const nextIdx of neighborsOf(idx, gridSize)) {
      if (!visited[nextIdx]) dfs(nextIdx, next);
    }
    visited[idx] = 0;
  };

  for (let i = 0; i < max; i += 1) dfs(i, "");
  return [...found];
}

/** Find an exact 8-way non-repeating board tile path spelling `word` (supports "qu" tiles). */
function findWordPath(board, gridSize, word) {
  const target = String(word || "").toLowerCase();
  const max = gridSize * gridSize;
  if (!target || !Array.isArray(board) || board.length !== max) return null;
  const lower = board.map((tile) => String(tile).toLowerCase());
  const visited = new Uint8Array(max);
  const path = [];

  const dfs = (idx, offset) => {
    const tile = lower[idx];
    if (!target.startsWith(tile, offset)) return false;
    visited[idx] = 1;
    path.push(idx);
    const nextOffset = offset + tile.length;
    if (nextOffset === target.length) return true;
    for (const nextIdx of neighborsOf(idx, gridSize)) {
      if (!visited[nextIdx] && dfs(nextIdx, nextOffset)) return true;
    }
    path.pop();
    visited[idx] = 0;
    return false;
  };

  for (let i = 0; i < max; i += 1) {
    if (dfs(i, 0)) return [...path];
  }
  return null;
}

/** Words that could plausibly appear as ordinary UI chrome copy on a TV stage. */
const CHROME_WORDS = new Set([
  "word",
  "words",
  "shake",
  "play",
  "find",
  "type",
  "tap",
  "swipe",
  "board",
  "grid",
  "round",
  "score",
  "time",
  "ready",
  "start",
  "next",
  "hint",
  "letters",
  "letter",
  "team",
  "teams",
  "solo",
  "game",
  "timer",
  "pause",
  "resume",
  "tile",
  "tiles",
  "bonus",
  "theme",
  "unique",
  "keep",
  "all",
  "stage",
  "join",
  "room",
  "points",
  "point",
  "podium",
  "reveal",
  "finish",
]);

/** Best-first playable dictionary words for a live Word Shake board. */
function pickBoardWords(board, gridSize, minLen) {
  const dict = loadCommonDictionary();
  if (!dict) return [];
  const words = solveBoardWords(board, gridSize, minLen, dict);
  words.sort((a, b) => b.length - a.length || a.localeCompare(b));
  const clean = words.filter((word) => !CHROME_WORDS.has(word));
  return clean.length > 0 ? clean : words;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Shared suite tables reuse WS clients across adapters; an earlier adapter may
 * have dropped a seat's socket while probing disconnect behaviour. Re-open it
 * (same device token) and wait for its fresh snapshot before driving actions.
 */
async function ensureConnected(client) {
  if (!client) return;
  if (!client.closed && client.ws && client.ws.readyState === 1) return;
  const frameMark = client.frames.length;
  client.closed = false;
  await client.connect();
  await client.waitFor((c) => c.frames.length > frameMark, 5000);
}

export default {
  id: "wordshake",
  stressItems: [
    { id: "ql-ws-1", word: "QUARTZ", category: PACK_CAT_58, hint: TOKEN_50 },
    { id: "ql-ws-2", word: "JOLLOF", category: PACK_CAT_58, hint: TOKEN_50 },
    { id: "ql-ws-3", word: "SHAKER", category: PACK_CAT_58, hint: TOKEN_50 },
    { id: "ql-ws-4", word: "PARTY", category: PACK_CAT_58, hint: TOKEN_50 },
    { id: "ql-ws-5", word: "VIBE", category: PACK_CAT_58, hint: TOKEN_50 },
    { id: "ql-ws-6", word: "BANGER", category: PACK_CAT_58, hint: TOKEN_50 },
  ],

  /**
   * A1/A2/A3/A4/A5: ready -> playing (real word submitted) -> round_reveal ->
   * final_podium on host phone, guest phone, moderating GM phone and TV stage.
   */
  async layout(ctx) {
    const { host, guests, packs, hostPhone, guestPhone, modPhone, auditLiveScreens, returnToLobby } = ctx;
    await ensureConnected(guests[0]);
    host.send({
      type: "room:start_game",
      gameId: "wordshake",
      config: {
        gridSize: 4,
        minWordLength: 3,
        scoringMode: "unique_only",
        roundCount: 1,
        roundSeconds: 90,
        packIds: [packs.wordshake.id],
        mode: "solo",
        useRoomTeams: false,
      },
    });
    await host.waitPhase("ready", 6000);
    await sleep(350);
    await auditLiveScreens("Word Shake ready", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Start Round CTA", regex: /Start Round|Start Game/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_start_round", expectedPhase: "ready" });
    await host.waitPhase("playing", 6000);
    await sleep(300);

    const board = host.view?.board || [];
    const gridSize = host.view?.gridSize || 4;
    const minLen = host.view?.config?.minWordLength || 3;
    const words = pickBoardWords(board, gridSize, minLen);
    if (words[0]) {
      host.action({ type: "submit_word", word: words[0] });
      await host.waitView((v) => v.phase === "playing" && (v.myWords?.length || 0) >= 1, 4000);
    }
    if (words[1]) {
      guests[0].action({ type: "submit_word", word: words[1] });
      await host.waitView(
        (v) =>
          v.phase === "playing" &&
          (v.players || []).some(
            (p) => p.participantId === guests[0].self.participantId && p.roundWordCount >= 1,
          ),
        4000,
      );
    }
    await sleep(300);
    await auditLiveScreens("Word Shake playing", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "End Round / Submit CTA", regex: /End Round|Submit|Lock In/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_end_round", expectedPhase: "playing" });
    await host.waitPhase("round_reveal", 6000);
    await sleep(350);
    await auditLiveScreens("Word Shake round_reveal", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Final Results CTA", regex: /Final Results|Finish|Next/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_next", expectedPhase: "round_reveal" });
    await host.waitPhase("final_podium", 6000);
    await sleep(400);
    await auditLiveScreens("Word Shake final_podium", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Play Again CTA", regex: /Rematch|Play Again/i, foldSeverity: "P3" },
      ],
    });
    await returnToLobby(host, ctx.all);
  },

  /**
   * B1: Alice's submitted word, the moderating feed and live unique_only scores
   * must never reach the playing GM, other players or the Big Screen TV stage.
   */
  async secrets(ctx) {
    const { host, modGm, alice, bola, stage, tvPage, all, tracker, report, returnToLobby } = ctx;

    const bonusPack = await tracker.createPack({
      gameId: "wordshake",
      title: "QAScan Word Shake Bonus Pack",
      description: "Theme bonus words for secrecy projection checks",
      category: "QA Secrets",
      items: [
        { id: "qs-ws-1", word: "PARTY", category: "QA Secrets", hint: "Celebration time" },
        { id: "qs-ws-2", word: "VIBE", category: "QA Secrets", hint: "Whole mood" },
      ],
    });

    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.send({
      type: "room:start_game",
      gameId: "wordshake",
      config: {
        gridSize: 4,
        minWordLength: 3,
        scoringMode: "unique_only",
        roundCount: 1,
        roundSeconds: 90,
        packIds: [bonusPack.id],
        mode: "solo",
        useRoomTeams: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));
    await sleep(150);

    // Ready phase: every viewer receives an empty board (no round generated yet).
    const readyBoards = [host, modGm, alice, bola, stage].map((c) => c.view?.board);
    report.check(
      "P1",
      "B1",
      "Word Shake ready phase exposes an empty board to every viewer",
      readyBoards.every((b) => Array.isArray(b) && b.length === 0),
      JSON.stringify(readyBoards.map((b) => (Array.isArray(b) ? b.length : b))),
    );

    host.action({ type: "gm_start_round", expectedPhase: "ready" });
    await Promise.all(all.map((c) => c.waitPhase("playing", 6000)));
    await sleep(150);

    const board = host.view?.board || [];
    const gridSize = host.view?.gridSize || 4;
    const minLen = host.view?.config?.minWordLength || 3;
    report.check(
      "P1",
      "B1",
      "Word Shake playing phase exposes a full 16-tile shared board",
      board.length === gridSize * gridSize,
      `board=${board.length} grid=${gridSize}`,
    );

    const candidates = pickBoardWords(board, gridSize, minLen);
    const aliceWord = candidates.find((word) => word.length >= 4) ?? candidates[0];
    if (!aliceWord) {
      report.finding(
        "P1",
        "B1",
        "Word Shake board yielded no playable dictionary word for the secrecy probe",
        `board=${JSON.stringify(board)}`,
      );
      await returnToLobby(host, all);
      return;
    }

    alice.action({ type: "submit_word", word: aliceWord });
    await modGm.waitView(
      (v) => (v.moderatorSpoiler?.feed || []).some((entry) => entry.word === aliceWord),
      5000,
    );
    await sleep(200);

    const quotedWord = JSON.stringify(aliceWord);
    for (const viewer of [bola, host, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["ready", "playing"],
          forbiddenKeys: ["reveal", "awards"],
          customCheck: (v, raw) => {
            if (v.moderatorSpoiler !== null) return "moderatorSpoiler leaked to non-moderating viewer";
            if (typeof raw === "string" && raw.includes(quotedWord)) {
              return `submitted word "${aliceWord}" leaked in WS frame`;
            }
            if (v.phase === "playing") {
              if ((v.players || []).some((p) => p.roundScore !== null)) {
                return "roundScore leaked during unique_only playing";
              }
              if ((v.players || []).some((p) => Array.isArray(p.words) && p.words.length > 0)) {
                return "player words list leaked during playing";
              }
              if ((v.myWords || []).some((w) => w.word === aliceWord)) {
                return "another player's word leaked into myWords";
              }
            }
            return null;
          },
        },
        report,
        `Word Shake playing secrecy [${viewer.label}]`,
      );
    }

    report.check(
      "P2",
      "B1",
      "Word Shake submitter still sees her own word in unique_only playing view",
      (alice.view?.myWords || []).some((entry) => entry.word === aliceWord),
      JSON.stringify((alice.view?.myWords || []).map((w) => w.word)),
    );

    const spoiler = modGm.view?.moderatorSpoiler ?? null;
    report.check(
      "P1",
      "B1",
      "Word Shake moderating GM receives moderatorSpoiler containing Alice's submitted word",
      Boolean(spoiler) &&
        (spoiler.feed || []).some(
          (entry) => entry.word === aliceWord && entry.ownerId === alice.self?.participantId,
        ),
      JSON.stringify({
        feed: (spoiler?.feed || []).map((entry) => `${entry.word}:${entry.ownerName}`),
      }),
    );
    report.check(
      "P2",
      "B1",
      "Word Shake moderating GM receives seeded theme words in moderatorSpoiler",
      Boolean(spoiler) &&
        Array.isArray(spoiler.seededThemeWords) &&
        spoiler.seededThemeWords.length > 0 &&
        spoiler.seededThemeWords.length === (modGm.view?.themeWordCountOnBoard ?? -1),
      JSON.stringify({
        seeded: (spoiler?.seededThemeWords || []).map((entry) => entry.word),
        onBoard: modGm.view?.themeWordCountOnBoard,
      }),
    );

    // TV Stage DOM must not render a player's submitted word while the round is live.
    await sleep(250);
    const tvDom = await tvPage.page.evaluate(() => document.body.innerText);
    const tvLeak = new RegExp(`\\b${escapeRegExp(aliceWord)}\\b`, "i").test(tvDom);
    report.check(
      "P1",
      "B1",
      "Word Shake TV Stage DOM does not leak Alice's submitted word during playing",
      !tvLeak,
      tvLeak
        ? `found "${aliceWord}" in TV DOM (${(tvDom.match(new RegExp(`.{0,30}${escapeRegExp(aliceWord)}.{0,30}`, "i")) || [""])[0].replace(/\s+/g, " ")})`
        : `aliceWord=${aliceWord}`,
    );

    await returnToLobby(host, all);
  },

  /**
   * C3 pause contract + C2 stale expectedPhase double-tap guards + C4
   * unique_only duplicate cancellation vs keep_all full marks.
   */
  async guards(ctx) {
    const { seats, host, p2, p3, all, hostPhone, report, returnToLobby } = ctx;

    await ensureConnected(p2);
    await ensureConnected(p3);

    const hostId = seats[0].participantId;
    const p2Id = seats[1].participantId;
    const p3Id = seats[2].participantId;

    const baseConfig = {
      gridSize: 4,
      minWordLength: 3,
      scoringMode: "unique_only",
      roundCount: 2,
      roundSeconds: 120,
      packIds: [],
      mode: "solo",
      useRoomTeams: false,
    };

    /* ================================================================ */
    /* unique_only game: C3 pause, C4 duplicate cancel-out, C2 double    */
    /* ================================================================ */
    host.send({ type: "room:start_game", gameId: "wordshake", config: baseConfig });
    await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));
    host.action({ type: "gm_start_round", expectedPhase: "ready" });
    await host.waitPhase("playing", 6000);
    await sleep(120);

    const board1 = host.view?.board || [];
    const gridSize1 = host.view?.gridSize || 4;
    const firstWords = pickBoardWords(board1, gridSize1, 3);
    const sharedWord = firstWords[0];
    const uniqueWord = firstWords[1];
    if (!sharedWord) {
      report.finding("P2", "C3", "Word Shake board yielded no playable word for guards checks", JSON.stringify(board1));
      await returnToLobby(host, all);
      return;
    }

    // C3: pause the live round -> submit_word rejected with state unchanged -> resume succeeds.
    host.action({ type: "gm_pause_toggle" });
    await p2.waitView((v) => v.paused === true, 4000);
    report.check(
      "P2",
      "C3",
      "Word Shake paused round sets canSubmit=false on phones",
      p2.view?.canSubmit === false && host.view?.paused === true,
      `canSubmit=${p2.view?.canSubmit} paused=${host.view?.paused}`,
    );
    await assertPauseRejects(
      p2,
      [{ name: "Word Shake submit_word", action: { type: "submit_word", word: sharedWord } }],
      () => ({
        phase: host.view?.phase,
        paused: host.view?.paused,
        counts: (host.view?.players || [])
          .map((p) => `${p.participantId}:${p.roundWordCount}`)
          .join(","),
      }),
      report,
      "Word Shake playing paused",
    );
    host.action({ type: "gm_pause_toggle" });
    await p2.waitView((v) => v.paused === false, 4000);
    host.action({ type: "submit_word", word: sharedWord });
    const resumedSubmitOk = await host.waitView(
      (v) => v.phase === "playing" && (v.myWords || []).some((entry) => entry.word === sharedWord),
      4000,
    );
    report.check(
      "P2",
      "C3",
      "Word Shake submit_word succeeds after resuming the paused round",
      resumedSubmitOk,
      `myWords=${JSON.stringify((host.view?.myWords || []).map((w) => w.word))}`,
    );

    // Duplicate submission of the same board word by a second player (allowed live).
    p2.action({ type: "submit_word", word: sharedWord });
    await host.waitView(
      (v) =>
        v.phase === "playing" &&
        (v.players || []).find((p) => p.participantId === p2Id)?.roundWordCount === 1,
      4000,
    );
    if (uniqueWord) {
      p3.action({ type: "submit_word", word: uniqueWord });
      await host.waitView(
        (v) =>
          v.phase === "playing" &&
          (v.players || []).find((p) => p.participantId === p3Id)?.roundWordCount === 1,
        4000,
      );
    }

    // C4 (unique_only): shared word cancels to 0 pts, unique word keeps full marks.
    host.action({ type: "gm_end_round", expectedPhase: "playing" });
    await host.waitPhase("round_reveal", 6000);
    await sleep(150);
    const cancelled = host.view?.reveal?.cancelledDuplicates || [];
    const hostStanding = (host.view?.reveal?.standings || []).find((s) => s.participantId === hostId);
    const p2Standing = (host.view?.reveal?.standings || []).find((s) => s.participantId === p2Id);
    const p3Standing = (host.view?.reveal?.standings || []).find((s) => s.participantId === p3Id);
    report.check(
      "P2",
      "C4",
      "Word Shake unique_only cancels a shared word to 0 pts for everyone who found it",
      cancelled.some((group) => group.word === sharedWord && (group.foundBy || []).length === 2) &&
        hostStanding?.roundScore === 0 &&
        p2Standing?.roundScore === 0,
      JSON.stringify({
        cancelled: cancelled.map((group) => `${group.word}:${(group.foundBy || []).join("+")}`),
        hostScore: hostStanding?.roundScore,
        p2Score: p2Standing?.roundScore,
      }),
    );
    if (uniqueWord) {
      report.check(
        "P2",
        "C4",
        "Word Shake unique_only still awards full marks to a non-duplicated word",
        (p3Standing?.roundScore || 0) > 0,
        `p3Score=${p3Standing?.roundScore} word=${uniqueWord}`,
      );
    }

    // C2: a stale duplicate gm_next(expectedPhase=round_reveal) advances exactly one round.
    host.action({ type: "gm_next", expectedPhase: "round_reveal" });
    host.action({ type: "gm_next", expectedPhase: "round_reveal" });
    await host.waitPhase("playing", 6000);
    await sleep(300);
    report.check(
      "P2",
      "C2",
      "Word Shake duplicate gm_next(expectedPhase=round_reveal) advances only once",
      host.view?.phase === "playing" && host.view?.roundNumber === 2 && host.view?.roundVersion === 2,
      `phase=${host.view?.phase} round=${host.view?.roundNumber} version=${host.view?.roundVersion}`,
    );

    /* ================================================================ */
    /* Real Playwright Browser Gestures on 390x844 phone (Round 2):     */
    /*   1. Pointer swipe/drag + backtrack undo                         */
    /*   2. Tap-to-build + Submit button                                */
    /*   3. Keyboard typing + Backspace undo + Enter                    */
    /*   4. 90° board rotation + post-rotation swipe/tap submission     */
    /* ================================================================ */
    if (hostPhone?.page) {
      const page = hostPhone.page;
      await page.waitForSelector('[role="grid"] [data-wsh-tile]', { timeout: 8000 });
      await sleep(250);

      const boardR2 = host.view?.board || [];
      const gridSizeR2 = host.view?.gridSize || 4;
      const r2Candidates = pickBoardWords(boardR2, gridSizeR2, 3)
        .map((word) => ({ word, path: findWordPath(boardR2, gridSizeR2, word) }))
        .filter((item) => Array.isArray(item.path) && item.path.length >= 2);
      // Prefer a word with >=3 tiles for swipe-backtrack testing
      const swipeCand =
        r2Candidates.find((c) => c.path.length >= 3) || r2Candidates[0] || null;
      const tapCand =
        r2Candidates.find((c) => c.word !== swipeCand?.word) || null;
      const typeCand =
        r2Candidates.find(
          (c) => c.word !== swipeCand?.word && c.word !== tapCand?.word,
        ) || null;
      const rotCand =
        r2Candidates.find(
          (c) =>
            c.word !== swipeCand?.word &&
            c.word !== tapCand?.word &&
            c.word !== typeCand?.word,
        ) || null;

      const tileCenter = async (boardIdx) => {
        const loc = page.locator(`[data-wsh-tile="${boardIdx}"]`).first();
        await loc.scrollIntoViewIfNeeded();
        const box = await loc.boundingBox();
        if (!box) throw new Error(`Missing boundingBox for tile ${boardIdx}`);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };

      // 1) Pointer swipe / drag across tiles (with drag-back undo on step 1 -> 0 -> 1!)
      if (swipeCand) {
        const pts = [];
        for (const idx of swipeCand.path) pts.push(await tileCenter(idx));
        await page.mouse.move(pts[0].x, pts[0].y);
        await page.mouse.down();
        await page.mouse.move(pts[1].x, pts[1].y, { steps: 5 });
        // Backtrack to tile 0, then forward again to prove drag-back undo works cleanly
        await page.mouse.move(pts[0].x, pts[0].y, { steps: 5 });
        await page.mouse.move(pts[1].x, pts[1].y, { steps: 5 });
        for (let k = 2; k < pts.length; k += 1) {
          await page.mouse.move(pts[k].x, pts[k].y, { steps: 5 });
        }
        await page.mouse.up();
        const swipeOk = await host
          .waitView(
            (v) =>
              v.phase === "playing" &&
              (v.myWords || []).some((entry) => entry.word === swipeCand.word),
            4000,
          )
          .catch(() => false);
        report.check(
          "P1",
          "C1",
          "Word Shake Playwright pointer swipe/drag + backtrack undo submits word",
          swipeOk,
          `word=${swipeCand.word} path=${JSON.stringify(swipeCand.path)} myWords=${JSON.stringify((host.view?.myWords || []).map((w) => w.word))}`,
        );
      }

      // 2) Tap-to-build + Submit button
      if (tapCand) {
        for (const idx of tapCand.path) {
          const pt = await tileCenter(idx);
          await page.mouse.click(pt.x, pt.y);
          await sleep(40);
        }
        const tappedCount = await page
          .locator('[data-wsh-tile][aria-pressed="true"]')
          .count();
        const submitBtn = page.locator("button", { hasText: /^\s*Submit\s*$/i }).first();
        const submitEnabled = await submitBtn.isEnabled({ timeout: 3000 }).catch(() => false);
        if (submitEnabled) await submitBtn.click();
        const tapOk = await host
          .waitView(
            (v) =>
              v.phase === "playing" &&
              (v.myWords || []).some((entry) => entry.word === tapCand.word),
            4000,
          )
          .catch(() => false);
        report.check(
          "P1",
          "C1",
          "Word Shake Playwright tap-to-build + Submit button submits word",
          tappedCount === tapCand.path.length && submitEnabled && tapOk,
          `word=${tapCand.word} tapped=${tappedCount}/${tapCand.path.length} submitEnabled=${submitEnabled} myWords=${JSON.stringify((host.view?.myWords || []).map((w) => w.word))}`,
        );
      }

      // 3) Keyboard typing + Backspace undo + live board highlight + Enter
      if (typeCand) {
        await page.evaluate(() => {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        await sleep(60);
        // Type full word, press Backspace to remove last char, retype last char, verify highlight, press Enter
        await page.keyboard.type(typeCand.word, { delay: 25 });
        await page.keyboard.press("Backspace");
        await page.keyboard.type(typeCand.word.slice(-1), { delay: 25 });
        await sleep(80);
        const highlightedCount = await page
          .locator('[data-wsh-tile][aria-pressed="true"]')
          .count();
        await page.keyboard.press("Enter");
        const typeOk = await host
          .waitView(
            (v) =>
              v.phase === "playing" &&
              (v.myWords || []).some((entry) => entry.word === typeCand.word),
            4000,
          )
          .catch(() => false);
        report.check(
          "P1",
          "C1",
          "Word Shake Playwright keyboard typing + Backspace + Enter highlights board and submits word",
          highlightedCount >= 2 && typeOk,
          `word=${typeCand.word} highlighted=${highlightedCount} myWords=${JSON.stringify((host.view?.myWords || []).map((w) => w.word))}`,
        );
      }

      // 4) Local 90° board rotation + post-rotation swipe submission
      if (rotCand) {
        const orderBefore = await page.evaluate(() =>
          [...document.querySelectorAll("[data-wsh-tile]")].map((el) =>
            Number(el.getAttribute("data-wsh-tile")),
          ),
        );
        const rotateBtn = page.locator('button[aria-label="Rotate board 90 degrees"]').first();
        await rotateBtn.click();
        await sleep(120);
        const orderAfter = await page.evaluate(() =>
          [...document.querySelectorAll("[data-wsh-tile]")].map((el) =>
            Number(el.getAttribute("data-wsh-tile")),
          ),
        );
        const rotated =
          orderBefore.length === gridSizeR2 * gridSizeR2 &&
          orderAfter.length === orderBefore.length &&
          orderBefore.some((val, idx) => orderAfter[idx] !== val);

        // Swipe across the word's canonical board tiles at their NEW rotated screen positions!
        const rotPts = [];
        for (const idx of rotCand.path) rotPts.push(await tileCenter(idx));
        await page.mouse.move(rotPts[0].x, rotPts[0].y);
        await page.mouse.down();
        for (let k = 1; k < rotPts.length; k += 1) {
          await page.mouse.move(rotPts[k].x, rotPts[k].y, { steps: 5 });
        }
        await page.mouse.up();
        const rotOk = await host
          .waitView(
            (v) =>
              v.phase === "playing" &&
              (v.myWords || []).some((entry) => entry.word === rotCand.word),
            4000,
          )
          .catch(() => false);
        report.check(
          "P1",
          "C1",
          "Word Shake Playwright 90° rotation reorders grid and post-rotation swipe submits word",
          rotated && rotOk,
          `word=${rotCand.word} rotated=${rotated} before=${orderBefore.slice(0, 4).join(",")} after=${orderAfter.slice(0, 4).join(",")} myWords=${JSON.stringify((host.view?.myWords || []).map((w) => w.word))}`,
        );
      }
    }

    await returnToLobby(host, all);

    /* ================================================================ */
    /* keep_all game: C2 stale gm_start_round + C4 full marks for both   */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "wordshake",
      config: { ...baseConfig, scoringMode: "keep_all", roundCount: 1 },
    });
    await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));

    host.action({ type: "gm_start_round", expectedPhase: "ready" });
    host.action({ type: "gm_start_round", expectedPhase: "ready" });
    await host.waitPhase("playing", 6000);
    await sleep(300);
    report.check(
      "P2",
      "C2",
      "Word Shake duplicate gm_start_round(expectedPhase=ready) starts only one round",
      host.view?.phase === "playing" && host.view?.roundNumber === 1 && host.view?.roundVersion === 1,
      `phase=${host.view?.phase} round=${host.view?.roundNumber} version=${host.view?.roundVersion}`,
    );

    const board2 = host.view?.board || [];
    const gridSize2 = host.view?.gridSize || 4;
    const keepWords = pickBoardWords(board2, gridSize2, 3);
    const keepWord = keepWords[0];
    if (!keepWord) {
      report.finding("P2", "C4", "Word Shake board yielded no playable word for keep_all check", JSON.stringify(board2));
      await returnToLobby(host, all);
      return;
    }

    host.action({ type: "submit_word", word: keepWord });
    await host.waitView(
      (v) => v.phase === "playing" && (v.myWords || []).some((entry) => entry.word === keepWord),
      4000,
    );
    const keepPoints = host.view?.myWords?.[0]?.points || 0;
    const hostLiveScore = (host.view?.players || []).find((p) => p.participantId === hostId)?.roundScore;
    report.check(
      "P2",
      "C4",
      "Word Shake keep_all exposes live roundScore during playing",
      keepPoints > 0 && hostLiveScore === keepPoints,
      `points=${keepPoints} live=${hostLiveScore}`,
    );

    p2.action({ type: "submit_word", word: keepWord });
    await host.waitView(
      (v) =>
        v.phase === "playing" &&
        (v.players || []).find((p) => p.participantId === p2Id)?.roundWordCount === 1,
      4000,
    );
    host.action({ type: "gm_end_round", expectedPhase: "playing" });
    await host.waitPhase("round_reveal", 6000);
    await sleep(150);

    const keepCancelled = host.view?.reveal?.cancelledDuplicates || [];
    const keepHostStanding = (host.view?.reveal?.standings || []).find((s) => s.participantId === hostId);
    const keepP2Standing = (host.view?.reveal?.standings || []).find((s) => s.participantId === p2Id);
    report.check(
      "P2",
      "C4",
      "Word Shake keep_all awards full marks to both players who found the same word",
      keepCancelled.length === 0 &&
        keepPoints > 0 &&
        keepHostStanding?.roundScore === keepPoints &&
        keepP2Standing?.roundScore === keepPoints,
      JSON.stringify({
        cancelled: keepCancelled.length,
        hostScore: keepHostStanding?.roundScore,
        p2Score: keepP2Standing?.roundScore,
        expected: keepPoints,
      }),
    );

    await returnToLobby(host, all);
  },

  /**
   * E5 + E2: UI hygiene across ready / playing / round_reveal on host phone,
   * guest phone and TV stage, plus accurate Unique Only vs Keep All copy.
   */
  async copy(ctx) {
    const { host, all, hostPhone, guestPhone, tvPage, report, returnToLobby } = ctx;

    const UNIQUE_RE = /unique\s+only|unique\s+words\s+only/i;
    const KEEP_ALL_RE = /keep\s+all(\s+words)?/i;

    const runMode = async (scoringMode) => {
      host.send({
        type: "room:start_game",
        gameId: "wordshake",
        config: {
          gridSize: 4,
          minWordLength: 3,
          scoringMode,
          roundCount: 1,
          roundSeconds: 90,
          packIds: [],
          mode: "solo",
          useRoomTeams: false,
        },
      });
      await Promise.all(all.map((c) => c.waitPhase("ready", 6000)));

      const surfaces = [];
      const capturePhase = async (phaseLabel) => {
        await sleep(350);
        for (const [pageLabel, page] of [
          ["host phone", hostPhone.page],
          ["guest phone", guestPhone.page],
          ["TV stage", tvPage.page],
        ]) {
          await assertUiHygiene(page, report, `Word Shake Copy [${scoringMode} ${phaseLabel}] ${pageLabel}`);
          const text = await page.evaluate(() => document.body.innerText);
          surfaces.push({ name: `${phaseLabel} — ${pageLabel}`, text });
        }
      };

      await capturePhase("ready");

      host.action({ type: "gm_start_round", expectedPhase: "ready" });
      await Promise.all(all.map((c) => c.waitPhase("playing", 6000)));
      await capturePhase("playing");

      host.action({ type: "gm_end_round", expectedPhase: "playing" });
      await Promise.all(all.map((c) => c.waitPhase("round_reveal", 6000)));
      await capturePhase("round_reveal");

      const combined = surfaces.map((s) => s.text).join("\n");
      if (scoringMode === "unique_only") {
        report.check(
          "P2",
          "E2",
          "Word Shake Unique Only copy is shown and 'Keep All' never appears",
          UNIQUE_RE.test(combined) && !KEEP_ALL_RE.test(combined),
          `uniqueOnly=${UNIQUE_RE.test(combined)} keepAll=${KEEP_ALL_RE.test(combined)}`,
        );
      } else {
        report.check(
          "P2",
          "E2",
          "Word Shake Keep All copy is shown and 'Unique Only' never appears",
          KEEP_ALL_RE.test(combined) && !UNIQUE_RE.test(combined),
          `keepAll=${KEEP_ALL_RE.test(combined)} uniqueOnly=${UNIQUE_RE.test(combined)}`,
        );
      }

      await returnToLobby(host, all);
    };

    await runMode("unique_only");
    await runMode("keep_all");
  },
};
