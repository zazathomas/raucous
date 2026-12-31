import { z } from "zod";
import type { GameManifest } from "@raucous/shared";

/* -------------------------------------------------------------------------- */
/* Manifest & Constants                                                       */
/* -------------------------------------------------------------------------- */

export const WORDSHAKE_GAME_ID = "wordshake" as const;

export const WORDSHAKE_MANIFEST: GameManifest = {
  id: WORDSHAKE_GAME_ID,
  name: "Word Shake",
  tagline: "Swipe, tap, or type words on a shaken letter grid before time runs out.",
  description:
    "Race the clock on a shared shaken letter grid. Connect adjacent tiles in any direction to score letter values multiplied up to 5x for long words — with configurable Unique Only (duplicate cancel-out) or Keep All scoring, plus optional Theme Bonus Packs.",
  icon: "dice",
  accentColor: "#0F8B6D",
  minPlayers: 1,
  maxPlayers: 20,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Connect adjacent letters in any direction — swipe, tap, or type without reusing a tile.",
    "Score Scrabble letter values multiplied up to 5x for long words (5L = 2x, 6L = 3x, 7L = 4x, 8+ = 5x).",
    "Play Unique Only (shared words cancel out at reveal) or Keep All Words, with optional Theme Bonus Packs.",
  ],
};

export const WORDSHAKE_PACK_NAIJA_VIBES = "wordshake-naija-vibes" as const;
export const WORDSHAKE_PACK_FOOD_FEAST = "wordshake-food-feast" as const;
export const WORDSHAKE_PACK_POP_PARTY = "wordshake-pop-party" as const;
export const WORDSHAKE_PACK_WORLD_TRAVEL = "wordshake-world-travel" as const;

export const WORDSHAKE_ROUND_TIMER_ID = "wordshake-round" as const;

export const WORDSHAKE_THEME_BONUS = 25 as const;

export const WORDSHAKE_LETTER_VALUES: Readonly<Record<string, number>> = {
  a: 1,
  b: 3,
  c: 3,
  d: 2,
  e: 1,
  f: 4,
  g: 2,
  h: 4,
  i: 1,
  j: 8,
  k: 5,
  l: 1,
  m: 3,
  n: 1,
  o: 1,
  p: 3,
  q: 10,
  r: 1,
  s: 1,
  t: 1,
  u: 1,
  v: 4,
  w: 4,
  x: 8,
  y: 4,
  z: 10,
};

/* -------------------------------------------------------------------------- */
/* Config & Phases & Actions                                                  */
/* -------------------------------------------------------------------------- */

export const WordShakeGridSizeSchema = z.union([z.literal(3), z.literal(4)]);
export type WordShakeGridSize = z.infer<typeof WordShakeGridSizeSchema>;

export const WordShakeMinLengthSchema = z.union([z.literal(3), z.literal(4)]);
export type WordShakeMinLength = z.infer<typeof WordShakeMinLengthSchema>;

export const WordShakeScoringModeSchema = z.enum(["unique_only", "keep_all"]);
export type WordShakeScoringMode = z.infer<typeof WordShakeScoringModeSchema>;

export const WordShakePlayModeSchema = z.enum(["solo", "teams"]);
export type WordShakePlayMode = z.infer<typeof WordShakePlayModeSchema>;

export const WordShakeRoundSecondsSchema = z.union([
  z.literal(60),
  z.literal(90),
  z.literal(120),
  z.literal(180),
]);
export type WordShakeRoundSeconds = z.infer<typeof WordShakeRoundSecondsSchema>;

export const WordShakeConfigSchema = z.object({
  gridSize: WordShakeGridSizeSchema.default(4),
  minWordLength: WordShakeMinLengthSchema.default(3),
  scoringMode: WordShakeScoringModeSchema.default("unique_only"),
  roundCount: z.number().int().min(1).max(5).default(3),
  roundSeconds: WordShakeRoundSecondsSchema.default(90),
  /** Optional bonus theme packs. Empty [] = Classic pure shaken dice. */
  packIds: z.array(z.string().min(1)).max(10).default([]),
  /** "solo" is individual standings; "teams" pools words per squad and cancels cross-team duplicates. */
  mode: WordShakePlayModeSchema.default("solo"),
  /** Sync squads from room-wide teams when enabled in the lobby. */
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string().trim().min(1).max(28)).max(4).default([]),
  teamAssignments: z.record(z.string(), z.string()).default({}),
});
export type WordShakeConfig = z.infer<typeof WordShakeConfigSchema>;

export const DEFAULT_WORDSHAKE_CONFIG: WordShakeConfig = WordShakeConfigSchema.parse({});

export const WordShakePhaseSchema = z.enum(["ready", "playing", "round_reveal", "final_podium"]);
export type WordShakePhase = z.infer<typeof WordShakePhaseSchema>;

export const WordShakeActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("submit_word"),
    word: z.string().trim().min(1).max(32),
    path: z.array(z.number().int().min(0).max(15)).min(1).max(16).optional(),
  }),
  z.object({
    type: z.literal("gm_start_round"),
    expectedPhase: z.enum(["ready", "round_reveal"]).optional(),
  }),
  z.object({
    type: z.literal("gm_pause_toggle"),
  }),
  z.object({
    type: z.literal("gm_end_round"),
    expectedPhase: z.literal("playing").optional(),
  }),
  z.object({
    type: z.literal("gm_next"),
    expectedPhase: WordShakePhaseSchema.optional(),
  }),
  z.object({
    type: z.literal("gm_rematch"),
  }),
  z.object({
    type: z.literal("end_game"),
  }),
]);
export type WordShakeAction = z.infer<typeof WordShakeActionSchema>;

/* -------------------------------------------------------------------------- */
/* Pure Scoring, Tile & Path Helpers                                          */
/* -------------------------------------------------------------------------- */

export function normalizeWordShakeWord(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z]/g, "");
}

export function wordshakeTileValue(tile: string): number {
  const clean = tile.toLowerCase();
  if (clean === "qu") return 10; // Display Scrabble die face value for Qu tile; word points count Q(10)+U(1)=11
  return WORDSHAKE_LETTER_VALUES[clean] ?? 1;
}

export function wordshakeLengthMultiplier(length: number): number {
  if (length <= 4) return 1;
  if (length === 5) return 2;
  if (length === 6) return 3;
  if (length === 7) return 4;
  return 5;
}

/**
 * Wordshake.com official scoring:
 * Sum of Scrabble letter values (Q=10, U=1, etc.) × length multiplier
 * (3–4L = 1×, 5L = 2×, 6L = 3×, 7L = 4×, 8+L = 5×).
 */
export function wordshakeBasePoints(word: string): number {
  const clean = normalizeWordShakeWord(word);
  if (clean.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < clean.length; i++) {
    sum += WORDSHAKE_LETTER_VALUES[clean[i]!] ?? 0;
  }
  return sum * wordshakeLengthMultiplier(clean.length);
}

export function wordshakePraiseForWord(word: string, isThemeBonus = false): string {
  if (isThemeBonus) return "THEME BONUS!";
  const len = normalizeWordShakeWord(word).length;
  if (len <= 4) return "GOOD!";
  if (len === 5) return "GREAT!";
  if (len === 6) return "IMPRESSIVE!";
  if (len === 7) return "AMAZING!";
  if (len === 8) return "BRILLIANT!";
  return "INCREDIBLE!";
}

export function formatWordShakeTile(tile: string): string {
  const clean = tile.toLowerCase();
  return clean === "qu" ? "Qu" : clean.toUpperCase();
}

export function areTilesAdjacent(a: number, b: number, gridSize: number): boolean {
  if (a === b) return false;
  const max = gridSize * gridSize;
  if (a < 0 || a >= max || b < 0 || b >= max) return false;
  const rA = Math.floor(a / gridSize);
  const cA = a % gridSize;
  const rB = Math.floor(b / gridSize);
  const cB = b % gridSize;
  return Math.abs(rA - rB) <= 1 && Math.abs(cA - cB) <= 1;
}

export function spellWordFromPath(board: readonly string[], path: readonly number[]): string {
  let out = "";
  for (const idx of path) {
    out += (board[idx] ?? "").toLowerCase();
  }
  return out;
}

export function validatePathOnBoard(
  board: readonly string[],
  gridSize: number,
  path: readonly number[],
  expectedWord?: string,
): boolean {
  const max = gridSize * gridSize;
  if (board.length !== max || path.length === 0 || path.length > max) return false;
  const seen = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    const idx = path[i]!;
    if (!Number.isInteger(idx) || idx < 0 || idx >= max) return false;
    if (seen.has(idx)) return false;
    if (i > 0 && !areTilesAdjacent(path[i - 1]!, idx, gridSize)) return false;
    seen.add(idx);
  }
  if (expectedWord !== undefined) {
    return spellWordFromPath(board, path) === normalizeWordShakeWord(expectedWord);
  }
  return true;
}

/**
 * Find any valid 8-way non-repeating tile path on `board` that spells `word`
 * (or a valid prefix when `allowPrefix` is true, useful for live keyboard highlighting).
 */
export function findWordPathOnBoard(
  board: readonly string[],
  gridSize: number,
  rawWord: string,
  allowPrefix = false,
): number[] | null {
  const target = normalizeWordShakeWord(rawWord);
  const max = gridSize * gridSize;
  if (!target || board.length !== max) return null;

  const lowerBoard = board.map((t) => t.toLowerCase());
  const visited = new Uint8Array(max);
  const path: number[] = [];

  const dfs = (idx: number, offset: number): boolean => {
    const tile = lowerBoard[idx]!;
    const remaining = target.slice(offset);
    if (allowPrefix && remaining.length < tile.length) {
      if (!tile.startsWith(remaining)) return false;
      path.push(idx);
      return true;
    }
    if (!target.startsWith(tile, offset)) return false;

    visited[idx] = 1;
    path.push(idx);
    const nextOffset = offset + tile.length;
    if (nextOffset === target.length) return true;

    const r = Math.floor(idx / gridSize);
    const c = idx % gridSize;
    for (let dr = -1; dr <= 1; dr++) {
      const nr = r + dr;
      if (nr < 0 || nr >= gridSize) continue;
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nc = c + dc;
        if (nc < 0 || nc >= gridSize) continue;
        const nextIdx = nr * gridSize + nc;
        if (!visited[nextIdx] && dfs(nextIdx, nextOffset)) return true;
      }
    }

    path.pop();
    visited[idx] = 0;
    return false;
  };

  for (let i = 0; i < max; i++) {
    if (dfs(i, 0)) return [...path];
  }
  return null;
}

/**
 * Map visual grid position (after `rotationSteps` × 90° clockwise) to canonical board index.
 */
export function visualIndexToBoardIndex(
  visualIndex: number,
  gridSize: number,
  rotationSteps: number,
): number {
  const rot = ((rotationSteps % 4) + 4) % 4;
  let r = Math.floor(visualIndex / gridSize);
  let c = visualIndex % gridSize;
  // Invert CW rotation by rotating CCW `rot` times
  for (let k = 0; k < rot; k++) {
    const prevR = gridSize - 1 - c;
    const prevC = r;
    r = prevR;
    c = prevC;
  }
  return r * gridSize + c;
}

export function boardIndexToVisualIndex(
  boardIndex: number,
  gridSize: number,
  rotationSteps: number,
): number {
  const rot = ((rotationSteps % 4) + 4) % 4;
  let r = Math.floor(boardIndex / gridSize);
  let c = boardIndex % gridSize;
  for (let k = 0; k < rot; k++) {
    const nextR = c;
    const nextC = gridSize - 1 - r;
    r = nextR;
    c = nextC;
  }
  return r * gridSize + c;
}

/* -------------------------------------------------------------------------- */
/* Projected Public Views                                                     */
/* -------------------------------------------------------------------------- */

export interface WordShakeSubmittedWordView {
  word: string;
  basePoints: number;
  bonusPoints: number;
  points: number;
  isThemeBonus: boolean;
  isRareWord: boolean;
  praise: string;
  cancelled?: boolean;
  duplicateOwners?: string[];
  submittedAt: number;
}

export interface WordShakeLengthBucket {
  length: number; // 3, 4, 5, 6, 7 (7 represents 7+)
  label: string; // "3L", "4L", "5L", "6L", "7+"
  totalPossible: number;
  myFound: number;
}

export interface WordShakePlayerStanding {
  participantId: string;
  nickname: string;
  avatarColor: string;
  avatarIcon: string;
  connected: boolean;
  isGm: boolean;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  totalScore: number;
  roundWordCount: number;
  /** Null during playing in unique_only mode (secret until reveal); live number in keep_all & reveal. */
  roundScore: number | null;
  uniqueWordCount?: number;
  cancelledWordCount?: number;
  bestWord?: { word: string; points: number } | null;
  /** Populated ONLY in round_reveal (never during playing for players/stage!). */
  words?: WordShakeSubmittedWordView[];
}

export interface WordShakeTeamStanding {
  teamId: string;
  teamName: string;
  color: string;
  memberIds: string[];
  memberNames: string[];
  totalScore: number;
  roundWordCount: number;
  roundScore: number | null;
  uniqueWordCount?: number;
  cancelledWordCount?: number;
  bestWord?: { word: string; points: number } | null;
  /** Populated ONLY in round_reveal (never during playing for players/stage!). */
  words?: WordShakeSubmittedWordView[];
}

export interface WordShakeDuplicateGroup {
  word: string;
  basePoints: number;
  isThemeBonus: boolean;
  foundBy: string[];
}

export interface WordShakeMissedWord {
  word: string;
  points: number;
  isThemeBonus: boolean;
  hint?: string;
}

export interface WordShakeThemeWordReveal {
  word: string;
  hint?: string;
  foundBy: string[];
}

export interface WordShakeRoundRevealView {
  roundNumber: number;
  scoringMode: WordShakeScoringMode;
  totalBoardWords: number;
  longestWordFound: { word: string; points: number; ownerName: string } | null;
  highestScoringWord: { word: string; points: number; ownerName: string } | null;
  themeWordsOnBoard: WordShakeThemeWordReveal[];
  cancelledDuplicates: WordShakeDuplicateGroup[];
  missedTopWords: WordShakeMissedWord[];
  standings: WordShakePlayerStanding[];
  teamStandings: WordShakeTeamStanding[];
}

export interface WordShakeMatchAwards {
  winnerLabel: string;
  summary: string;
  longestWord: { word: string; points: number; ownerName: string } | null;
  bestWord: { word: string; points: number; ownerName: string } | null;
  mostUniqueWords: { count: number; ownerName: string } | null;
  mostCancelledWords: { count: number; ownerName: string } | null;
}

export interface WordShakeModeratorFeedEntry {
  word: string;
  points: number;
  isThemeBonus: boolean;
  ownerId: string;
  ownerName: string;
  teamName?: string;
  submittedAt: number;
}

export interface WordShakeModeratorSpoiler {
  feed: WordShakeModeratorFeedEntry[];
  seededThemeWords: { word: string; hint?: string }[];
  topBoardWords: { word: string; points: number }[];
}

export interface WordShakeView {
  phase: WordShakePhase;
  config: WordShakeConfig;
  packTitles: string[];
  roundNumber: number;
  totalRounds: number;
  roundVersion: number;
  paused: boolean;
  /** Empty [] during "ready" before round starts; populated during playing / round_reveal / final_podium. */
  board: string[];
  gridSize: WordShakeGridSize;
  lengthBuckets: WordShakeLengthBucket[];
  /** Number of seeded theme pack words hidden on this round's board (0 in pure Classic mode). */
  themeWordCountOnBoard: number;
  /** Viewer's own found words this round (empty for Stage & Moderating GM). */
  myWords: WordShakeSubmittedWordView[];
  /** Sum of viewer's own words this round ("Potential" in unique_only, "Confirmed" in keep_all). */
  myTentativePoints: number;
  myTeamId: string | null;
  myTeamName: string | null;
  isCompeting: boolean;
  canSubmit: boolean;
  /** Roster standings — NO other players' word strings during playing! */
  players: WordShakePlayerStanding[];
  teams: WordShakeTeamStanding[];
  /** Populated ONLY in round_reveal. */
  reveal: WordShakeRoundRevealView | null;
  /** Populated ONLY in final_podium. */
  awards: WordShakeMatchAwards | null;
  /** Populated ONLY for Moderating GM (strictly null for Stage, Players, and Playing GM). */
  moderatorSpoiler: WordShakeModeratorSpoiler | null;
  canActAsGm: boolean;
  isModerating: boolean;
}
