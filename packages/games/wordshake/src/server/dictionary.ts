import {
  WORDSHAKE_THEME_BONUS,
  findWordPathOnBoard,
  normalizeWordShakeWord,
  wordshakeBasePoints,
} from "../shared/index.js";
import type { WordShakeGridSize, WordShakeMinLength } from "../shared/index.js";
import {
  WORDSHAKE_COMMON_DICTIONARY_FC,
  WORDSHAKE_FULL_DICTIONARY_FC,
} from "./dictionaryData.js";

/* -------------------------------------------------------------------------- */
/* 1992 Classic Boggle 16-Dice Faces (matches wordshake.com)                  */
/* -------------------------------------------------------------------------- */

export const WORDSHAKE_BOGGLE_DICE: readonly (readonly string[])[] = [
  ["a", "a", "e", "e", "g", "n"],
  ["e", "l", "r", "t", "t", "y"],
  ["a", "o", "o", "t", "t", "w"],
  ["a", "b", "b", "j", "o", "o"],
  ["e", "h", "r", "t", "v", "w"],
  ["c", "i", "m", "o", "t", "u"],
  ["d", "i", "s", "t", "t", "y"],
  ["e", "i", "o", "s", "s", "t"],
  ["d", "e", "l", "r", "v", "y"],
  ["a", "c", "h", "o", "p", "s"],
  ["h", "i", "m", "n", "qu", "u"],
  ["e", "e", "i", "n", "s", "u"],
  ["e", "e", "g", "h", "n", "w"],
  ["a", "f", "f", "k", "p", "s"],
  ["h", "l", "n", "n", "r", "z"],
  ["d", "e", "i", "l", "r", "x"],
];

/* -------------------------------------------------------------------------- */
/* Lazy Decoded Front-Coded Dictionaries                                      */
/* -------------------------------------------------------------------------- */

interface DecodedDict {
  sorted: string[];
  set: Set<string>;
}

let cachedFull: DecodedDict | null = null;
let cachedCommon: DecodedDict | null = null;

function decodeFrontCoded(encoded: string): DecodedDict {
  const sorted: string[] = [];
  const set = new Set<string>();
  let cur = "";
  let i = 0;
  const len = encoded.length;
  while (i < len) {
    const c = encoded.charCodeAt(i++);
    const pLen = c <= 57 ? c - 48 : c - 55;
    const start = i;
    while (i < len && encoded.charCodeAt(i) >= 97) i++;
    cur = cur.slice(0, pLen) + encoded.slice(start, i);
    sorted.push(cur);
    set.add(cur);
  }
  return { sorted, set };
}

function getFullDict(): DecodedDict {
  if (!cachedFull) cachedFull = decodeFrontCoded(WORDSHAKE_FULL_DICTIONARY_FC);
  return cachedFull;
}

function getCommonDict(): DecodedDict {
  if (!cachedCommon) cachedCommon = decodeFrontCoded(WORDSHAKE_COMMON_DICTIONARY_FC);
  return cachedCommon;
}

function sortedHasPrefix(sorted: readonly string[], prefix: string): boolean {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo < sorted.length && sorted[lo]!.startsWith(prefix);
}

export function isValidDictionaryWord(
  rawWord: string,
  extraWords?: ReadonlySet<string>,
): boolean {
  const word = normalizeWordShakeWord(rawWord);
  if (word.length < 3 || word.length > 16) return false;
  if (extraWords?.has(word)) return true;
  return getFullDict().set.has(word);
}

export function isCommonEnglishWord(rawWord: string): boolean {
  const word = normalizeWordShakeWord(rawWord);
  return getCommonDict().set.has(word);
}

/* -------------------------------------------------------------------------- */
/* Fast Board Solver                                                          */
/* -------------------------------------------------------------------------- */

export interface BoardSolveResult {
  /** Common English + active Pack words found on this board (for histograms & missed highlights). */
  commonWords: string[];
  /** Count per length bucket (3, 4, 5, 6, 7 for 7+). */
  bucketTotals: Record<number, number>;
  /** Top-scoring common/theme words sorted best-first (up to 40). */
  topWords: { word: string; points: number; isThemeBonus: boolean }[];
  totalCommonCount: number;
}

const NEIGHBORS_CACHE = new Map<number, number[][]>();

function getNeighbors(gridSize: number): number[][] {
  const existing = NEIGHBORS_CACHE.get(gridSize);
  if (existing) return existing;
  const max = gridSize * gridSize;
  const out: number[][] = [];
  for (let i = 0; i < max; i++) {
    const r = Math.floor(i / gridSize);
    const c = i % gridSize;
    const list: number[] = [];
    for (let dr = -1; dr <= 1; dr++) {
      const nr = r + dr;
      if (nr < 0 || nr >= gridSize) continue;
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nc = c + dc;
        if (nc < 0 || nc >= gridSize) continue;
        list.push(nr * gridSize + nc);
      }
    }
    out.push(list);
  }
  NEIGHBORS_CACHE.set(gridSize, out);
  return out;
}

/**
 * Exhaustively solves all common English words (+ any extra theme pack words)
 * reachable on `board` via 8-way non-repeating paths. Runs in ~1–2 ms.
 */
export function solveWordShakeBoard(
  board: readonly string[],
  gridSize: WordShakeGridSize,
  minWordLength: WordShakeMinLength,
  extraThemeWords?: ReadonlySet<string>,
): BoardSolveResult {
  const common = getCommonDict();
  const extraSorted =
    extraThemeWords && extraThemeWords.size > 0
      ? [...extraThemeWords].sort()
      : null;

  const max = gridSize * gridSize;
  const lowerBoard = board.map((t) => t.toLowerCase());
  const neighbors = getNeighbors(gridSize);
  const visited = new Uint8Array(max);
  const found = new Set<string>();

  const hasAnyPrefix = (prefix: string): boolean => {
    if (sortedHasPrefix(common.sorted, prefix)) return true;
    if (extraSorted && sortedHasPrefix(extraSorted, prefix)) return true;
    return false;
  };

  const dfs = (idx: number, acc: string): void => {
    const next = acc + lowerBoard[idx]!;
    if (!hasAnyPrefix(next)) return;
    visited[idx] = 1;
    if (
      next.length >= minWordLength &&
      (common.set.has(next) || (extraThemeWords?.has(next) ?? false))
    ) {
      found.add(next);
    }
    const adj = neighbors[idx]!;
    for (let k = 0; k < adj.length; k++) {
      const nIdx = adj[k]!;
      if (!visited[nIdx]) dfs(nIdx, next);
    }
    visited[idx] = 0;
  };

  for (let i = 0; i < max; i++) {
    dfs(i, "");
  }

  const bucketTotals: Record<number, number> = { 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
  const commonWords = [...found];
  for (const w of commonWords) {
    const bucket = w.length >= 7 ? 7 : w.length;
    if (bucketTotals[bucket] !== undefined) {
      bucketTotals[bucket]! += 1;
    }
  }

  const scored = commonWords.map((word) => {
    const isThemeBonus = extraThemeWords?.has(word) ?? false;
    const points = wordshakeBasePoints(word) + (isThemeBonus ? WORDSHAKE_THEME_BONUS : 0);
    return { word, points, isThemeBonus };
  });
  scored.sort(
    (a, b) =>
      b.points - a.points ||
      b.word.length - a.word.length ||
      a.word.localeCompare(b.word),
  );

  return {
    commonWords,
    bucketTotals,
    topWords: scored.slice(0, 40),
    totalCommonCount: commonWords.length,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Board Generator (with Optional Theme Word Snaking)           */
/* -------------------------------------------------------------------------- */

export interface ThemeWordCandidate {
  word: string;
  hint?: string;
}

export interface GeneratedBoardResult {
  board: string[];
  seededThemeWords: ThemeWordCandidate[];
  solved: BoardSolveResult;
}

function splitIntoTiles(word: string): string[] {
  const clean = normalizeWordShakeWord(word);
  const tiles: string[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === "q" && clean[i + 1] === "u") {
      tiles.push("qu");
      i += 1;
    } else {
      tiles.push(clean[i]!);
    }
  }
  return tiles;
}

function shuffleWith<T>(items: readonly T[], random: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Attempts to place `tiles` along a random valid 8-way non-overlapping path on
 * `cells`, reusing cells that already hold the same letter if needed.
 */
function trySnakeWord(
  cells: (string | null)[],
  gridSize: WordShakeGridSize,
  tiles: readonly string[],
  random: () => number,
): boolean {
  const max = gridSize * gridSize;
  if (tiles.length === 0 || tiles.length > max) return false;
  const neighbors = getNeighbors(gridSize);
  const starts = shuffleWith(
    Array.from({ length: max }, (_, i) => i),
    random,
  );

  for (let attempt = 0; attempt < Math.min(starts.length, 10); attempt++) {
    const startIdx = starts[attempt]!;
    if (cells[startIdx] !== null && cells[startIdx] !== tiles[0]) continue;

    const used = new Uint8Array(max);
    const chosenPath: number[] = [];

    const backtrack = (idx: number, depth: number): boolean => {
      if (cells[idx] !== null && cells[idx] !== tiles[depth]) return false;
      used[idx] = 1;
      chosenPath.push(idx);
      if (depth === tiles.length - 1) return true;

      const nextCandidates = shuffleWith(neighbors[idx]!, random);
      for (const nIdx of nextCandidates) {
        if (!used[nIdx] && backtrack(nIdx, depth + 1)) return true;
      }
      chosenPath.pop();
      used[idx] = 0;
      return false;
    };

    if (backtrack(startIdx, 0)) {
      for (let i = 0; i < chosenPath.length; i++) {
        cells[chosenPath[i]!] = tiles[i]!;
      }
      return true;
    }
  }
  return false;
}

export function generateWordShakeBoard(options: {
  gridSize: WordShakeGridSize;
  minWordLength: WordShakeMinLength;
  random: () => number;
  themeCandidates?: readonly ThemeWordCandidate[];
  extraThemeWords?: ReadonlySet<string>;
  usedThemeWords?: ReadonlySet<string>;
}): GeneratedBoardResult {
  const {
    gridSize,
    minWordLength,
    random,
    themeCandidates = [],
    extraThemeWords,
    usedThemeWords,
  } = options;
  const cellCount = gridSize * gridSize;
  const minDesiredWords = gridSize === 4 ? (minWordLength === 4 ? 12 : 20) : (minWordLength === 4 ? 4 : 8);
  const maxThemeSeeds = gridSize === 4 ? 2 : 1;

  const eligibleThemes = themeCandidates.filter((cand) => {
    const clean = normalizeWordShakeWord(cand.word);
    if (clean.length < minWordLength) return false;
    const tiles = splitIntoTiles(clean);
    return tiles.length >= 3 && tiles.length <= Math.min(cellCount - 2, 10);
  });

  // Prefer theme words not already seeded in an earlier round of this match
  const freshThemes = eligibleThemes.filter(
    (c) => !usedThemeWords?.has(normalizeWordShakeWord(c.word)),
  );
  const pool = freshThemes.length >= maxThemeSeeds ? freshThemes : eligibleThemes;

  let best: GeneratedBoardResult | null = null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const cells: (string | null)[] = Array(cellCount).fill(null);
    const seeded: ThemeWordCandidate[] = [];

    if (pool.length > 0) {
      const pickedOrder = shuffleWith(pool, random);
      for (const cand of pickedOrder) {
        if (seeded.length >= maxThemeSeeds) break;
        const tiles = splitIntoTiles(cand.word);
        if (trySnakeWord(cells, gridSize, tiles, random)) {
          seeded.push({
            word: normalizeWordShakeWord(cand.word),
            hint: cand.hint,
          });
        }
      }
    }

    const diceOrder = shuffleWith(WORDSHAKE_BOGGLE_DICE, random);
    let diceCursor = 0;
    for (let i = 0; i < cellCount; i++) {
      if (cells[i] === null) {
        const die = diceOrder[diceCursor % diceOrder.length]!;
        diceCursor += 1;
        cells[i] = die[Math.floor(random() * die.length)]!;
      }
    }

    const board = cells as string[];

    // Confirm seeded theme words are actually reachable on the final board
    const verifiedSeeded = seeded.filter(
      (s) => findWordPathOnBoard(board, gridSize, s.word) !== null,
    );

    const solved = solveWordShakeBoard(board, gridSize, minWordLength, extraThemeWords);
    const candidateResult: GeneratedBoardResult = {
      board,
      seededThemeWords: verifiedSeeded,
      solved,
    };

    if (
      !best ||
      candidateResult.solved.totalCommonCount > best.solved.totalCommonCount
    ) {
      best = candidateResult;
    }

    if (candidateResult.solved.totalCommonCount >= minDesiredWords) {
      return candidateResult;
    }
  }

  return best!;
}
