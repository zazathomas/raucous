import {
  TEAM_PRESETS,
  type AvatarColorId,
  type AvatarIconId,
  type Difficulty,
  type GameManifest,
} from "@raucous/shared";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const RIDDLES_GAME_ID = "riddles" as const;

export const RIDDLES_MANIFEST: GameManifest = {
  id: RIDDLES_GAME_ID,
  name: "Riddle Me This",
  tagline: "Crack the riddle, steal the turn, outwit the Joker!",
  description:
    "Witty brainteasers, classic tricksters, and Naija folktale riddles across four modes — Solo run, Turn-by-Turn, Group Steals, or Free-for-All speed race.",
  icon: "joker",
  accentColor: "#6B3FA0",
  minPlayers: 1,
  maxPlayers: 20,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Crack the riddle by typing your answer — smart matching accepts aliases, articles, and close typos.",
    "Stuck? Peek at the Hint for fewer points — or miss and risk a Steal in Turn-by-Turn and Group modes!",
    "Play Solo, Turn-by-Turn, Group Steals, or Free-for-All where the fastest correct answer takes the crown.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Modes & Config                                                             */
/* -------------------------------------------------------------------------- */

export const RiddlesModeSchema = z.enum([
  "solo",
  "turn_based",
  "teams",
  "free_for_all",
]);
export type RiddlesMode = z.infer<typeof RiddlesModeSchema>;

export const RiddlesDifficultyFilterSchema = z.enum([
  "all",
  "easy",
  "medium",
  "hard",
]);
export type RiddlesDifficultyFilter = z.infer<
  typeof RiddlesDifficultyFilterSchema
>;

export const RIDDLES_MODE_LABELS: Record<RiddlesMode, string> = {
  solo: "Solo",
  turn_based: "Turn-by-Turn",
  teams: "Groups",
  free_for_all: "Free-for-All",
};

export const RIDDLES_DEFAULT_TEAM_NAMES = TEAM_PRESETS.slice(0, 4).map(
  (preset) => preset.name,
);

export const RiddlesConfigSchema = z.object({
  mode: RiddlesModeSchema.default("free_for_all"),
  riddleCount: z.number().int().min(3).max(25).default(10),
  turnSeconds: z.number().int().min(10).max(90).default(35),
  stealSeconds: z.number().int().min(8).max(45).default(20),
  hintsEnabled: z.boolean().default(true),
  difficulty: RiddlesDifficultyFilterSchema.default("all"),
  packIds: z.array(z.string()).default([]),
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z
    .array(z.string().trim().min(1).max(32))
    .max(4)
    .default(RIDDLES_DEFAULT_TEAM_NAMES),
  teamAssignments: z
    .record(z.string(), z.union([z.string(), z.number().int().min(0).max(3)]))
    .default({}),
  autoAdvance: z.boolean().default(false),
});

export type RiddlesConfig = z.infer<typeof RiddlesConfigSchema>;

export const RIDDLES_DEFAULT_CONFIG: RiddlesConfig = RiddlesConfigSchema.parse({});

/* -------------------------------------------------------------------------- */
/* Phases & Actions                                                           */
/* -------------------------------------------------------------------------- */

export const RiddlesPhaseSchema = z.enum([
  "intro",
  "answering",
  "reveal",
  "finished",
]);
export type RiddlesPhase = z.infer<typeof RiddlesPhaseSchema>;

export type RiddlesOutcome = "solved" | "stolen" | "unsolved" | "skipped";

export const RiddlesActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("submit_answer"),
    guess: z.string().trim().min(1, "Type an answer first.").max(120),
  }),
  z.object({
    type: z.literal("pass_turn"),
  }),
  z.object({
    type: z.literal("use_hint"),
  }),
  z.object({
    type: z.literal("gm_start"),
    expectedPhase: RiddlesPhaseSchema.optional(),
  }),
  z.object({
    type: z.literal("gm_next"),
    expectedPhase: RiddlesPhaseSchema.optional(),
    expectedRiddleIndex: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal("gm_skip_riddle"),
    expectedPhase: RiddlesPhaseSchema.optional(),
    expectedRiddleIndex: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal("gm_override_accept"),
    attemptId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_pause_toggle"),
  }),
  z.object({
    type: z.literal("gm_end_game"),
  }),
]);

export type RiddlesAction = z.infer<typeof RiddlesActionSchema>;

/* -------------------------------------------------------------------------- */
/* Smart Answer Matching & Hint Helpers                                       */
/* -------------------------------------------------------------------------- */

const NUMBER_WORD_MAP: Record<string, string> = {
  "0": "zero",
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "11": "eleven",
  "12": "twelve",
  "13": "thirteen",
  "14": "fourteen",
  "15": "fifteen",
  "16": "sixteen",
  "17": "seventeen",
  "18": "eighteen",
  "19": "nineteen",
  "20": "twenty",
  "28": "twenty eight",
  "30": "thirty",
  "52": "fifty two",
  "100": "one hundred",
};

const FILLER_PREFIXES = [
  "the answer is ",
  "answer is ",
  "it is ",
  "its ",
  "this is ",
  "that is ",
  "there is ",
  "they are ",
  "theyre ",
  "all of them ",
  "a ",
  "an ",
  "the ",
  "my ",
  "your ",
  "our ",
  "some ",
];

/**
 * Normalizes a riddle answer or player guess into a clean canonical comparison string.
 */
export function normalizeRiddleText(raw: string): string {
  let s = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip common conversational prefixes (up to 2 passes: "it's a shadow" -> "shadow").
  for (let pass = 0; pass < 2; pass += 1) {
    let stripped = false;
    for (const prefix of FILLER_PREFIXES) {
      if (s.startsWith(prefix) && s.length > prefix.length) {
        s = s.slice(prefix.length).trim();
        stripped = true;
        break;
      }
    }
    if (!stripped) break;
  }

  // Canonicalize standalone small digits to number words so "12" matches "twelve".
  if (s.length > 0) {
    s = s
      .split(" ")
      .map((tok) => NUMBER_WORD_MAP[tok] ?? tok)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }

  return s;
}

function singularizeToken(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (
    word.endsWith("ches") ||
    word.endsWith("shes") ||
    word.endsWith("xes") ||
    word.endsWith("sses") ||
    word.endsWith("zzes") ||
    (word.endsWith("oes") &&
      !/(?:shoes|canoes|toes|hoes|foes|woes|does|goes|oboes|floes|aloes)$/.test(word))
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

function singularizePhrase(normalized: string): string {
  return normalized
    .split(" ")
    .filter(Boolean)
    .map(singularizeToken)
    .join(" ");
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n]!;
}

export interface RiddleMatchResult {
  matched: boolean;
  matchKind: "exact" | "plural" | "fuzzy" | "none";
}

/**
 * Smart deterministic riddle matcher accepting canonical answer, aliases,
 * filler prefixes ("it's a..."), singular/plural forms, 2-word reordering,
 * and tight typo tolerance on longer words (never fuzzy on <=4 letter answers).
 */
export function matchRiddleAnswer(
  guess: string,
  answer: string,
  aliases: readonly string[] = [],
): RiddleMatchResult {
  const normGuess = normalizeRiddleText(guess);
  if (!normGuess) return { matched: false, matchKind: "none" };
  const singGuess = singularizePhrase(normGuess);
  const guessTokens = singGuess.split(" ").filter(Boolean);

  const rawCandidates = [answer, ...aliases];
  const candidates = rawCandidates
    .map((c) => normalizeRiddleText(c))
    .filter((c) => c.length > 0);

  // Pass 1: exact normalized match.
  for (const cand of candidates) {
    if (normGuess === cand) {
      return { matched: true, matchKind: "exact" };
    }
  }

  // Pass 2: singular/plural or 2-word token reorder match.
  for (const cand of candidates) {
    const singCand = singularizePhrase(cand);
    if (singGuess === singCand) {
      return { matched: true, matchKind: "plural" };
    }
    const candTokens = singCand.split(" ").filter(Boolean);
    if (
      candTokens.length >= 2 &&
      candTokens.length === guessTokens.length &&
      [...candTokens].sort().join(" ") === [...guessTokens].sort().join(" ")
    ) {
      return { matched: true, matchKind: "plural" };
    }
  }

  // Pass 3: conservative typo tolerance (5–8 chars => dist <= 1; 9+ => dist <= 2).
  for (const cand of candidates) {
    const singCand = singularizePhrase(cand);
    const maxLen = Math.max(singGuess.length, singCand.length);
    const minLen = Math.min(singGuess.length, singCand.length);
    if (minLen < 5) continue;
    const allowed = maxLen >= 9 ? 2 : 1;
    if (Math.abs(singGuess.length - singCand.length) > allowed) continue;
    if (levenshtein(singGuess, singCand) <= allowed) {
      return { matched: true, matchKind: "fuzzy" };
    }
  }

  return { matched: false, matchKind: "none" };
}

/**
 * Produces a helpful riddle hint: uses the author's custom hint if provided,
 * otherwise synthesizes a safe letter-pattern clue from the canonical answer.
 */
export function synthesizeRiddleHint(
  answer: string,
  customHint?: string | null,
): string {
  const trimmed = customHint?.trim();
  if (trimmed && trimmed.length > 0) return trimmed;

  const core = normalizeRiddleText(answer) || answer.trim().toLowerCase();
  const words = core.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Think laterally — look closely at the wording!";
  const firstWord = words[0]!;
  const firstLetter = firstWord[0]!.toUpperCase();
  if (words.length === 1) {
    return `Starts with "${firstLetter}" · ${firstWord.length} letter${firstWord.length === 1 ? "" : "s"}`;
  }
  const lengths = words.map((w) => w.length).join(" + ");
  return `${words.length} words (${lengths} letters) · starts with "${firstLetter}"`;
}

/** Effective number of riddles a setup can actually deal from the available pool. */
export function resolveDealtRiddleCount(requested: number, available: number): number {
  return available > 0 ? Math.min(requested, available) : requested;
}

export function isRiddlePoolLimited(requested: number, available: number): boolean {
  return available > 0 && available < requested;
}

/** Two-tap confirmation state transition for the GM Accept Anyway override. */
export function resolveOverrideConfirmTap(
  armedAttemptId: string | null,
  attemptId: string,
): { armedAttemptId: string | null; confirmed: boolean } {
  if (armedAttemptId === attemptId) {
    return { armedAttemptId: null, confirmed: true };
  }
  return { armedAttemptId: attemptId, confirmed: false };
}

/* -------------------------------------------------------------------------- */
/* Scoring Helpers                                                            */
/* -------------------------------------------------------------------------- */

export interface ComputeRiddlePointsInput {
  difficulty: Difficulty;
  mode: RiddlesMode;
  isSteal: boolean;
  hintUsed: boolean;
  streakAfterSolve: number;
  /** Fraction of turn clock remaining [0..1] (used for Free-for-All speed bonus). */
  remainingFraction?: number;
}

export interface RiddlePointsBreakdown {
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  hintPenalty: number;
  totalPoints: number;
}

export function computeRiddlePoints(
  input: ComputeRiddlePointsInput,
): RiddlePointsBreakdown {
  const baseTable: Record<Difficulty, number> = input.isSteal
    ? { easy: 75, medium: 100, hard: 125 }
    : { easy: 100, medium: 125, hard: 150 };

  const basePoints = baseTable[input.difficulty] ?? 100;
  const clampedFrac = Math.max(0, Math.min(1, input.remainingFraction ?? 0));
  const speedBonus =
    input.mode === "free_for_all" ? Math.round(clampedFrac * 50) : 0;
  const streakBonus = input.streakAfterSolve >= 2 ? 25 : 0;
  const hintPenalty = input.hintUsed ? 30 : 0;

  const raw = basePoints + speedBonus + streakBonus - hintPenalty;
  const totalPoints = Math.max(40, raw);

  return {
    basePoints,
    speedBonus,
    streakBonus,
    hintPenalty,
    totalPoints,
  };
}

/* -------------------------------------------------------------------------- */
/* Projected View Contracts                                                   */
/* -------------------------------------------------------------------------- */

export interface RiddlesParticipantSummary {
  participantId: string;
  name: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  teamIndex: number | null;
  score: number;
  solves: number;
  steals: number;
  streak: number;
  bestStreak: number;
}

export interface RiddlesTeamView {
  index: number;
  id: string;
  name: string;
  color: string;
  score: number;
  solves: number;
  steals: number;
  streak: number;
  memberIds: string[];
  memberNames: string[];
  connectedCount: number;
}

export interface RiddlesAttemptView {
  id: string;
  participantId: string;
  participantName: string;
  teamIndex: number | null;
  teamName: string | null;
  /** Redacted for non-submitters during Free-for-All answering so guesses stay private until reveal; visible in Turn/Groups steals so stealers know what failed! */
  guess: string | null;
  kind: "wrong" | "pass" | "timeout" | "correct" | "override";
  isSteal: boolean;
  submittedAt: number;
}

export interface RiddlesCardView {
  id: string;
  riddle: string;
  category: string;
  difficulty: Difficulty;
  /** Only populated once `hintRevealed` is true (or for a Moderating GM via `moderatorSecret`). */
  hint: string | null;
}

export interface RiddlesModeratorSecret {
  answer: string;
  aliases: string[];
  hint: string;
  explanation: string | null;
}

export interface RiddlesRevealView {
  outcome: RiddlesOutcome;
  answer: string;
  aliases: string[];
  explanation: string | null;
  winnerParticipantId: string | null;
  winnerName: string | null;
  winnerTeamIndex: number | null;
  winnerTeamName: string | null;
  winningGuess: string | null;
  pointsAwarded: number;
  breakdown: RiddlePointsBreakdown | null;
  isSteal: boolean;
  hintUsed: boolean;
  overriddenByGm: boolean;
}

export interface RiddlesAwardView {
  id: string;
  title: string;
  winnerName: string;
  detail: string;
}

export interface RiddlesTurnHolderView {
  kind: "player" | "team" | "all";
  participantId: string | null;
  participantName: string | null;
  teamIndex: number | null;
  teamName: string | null;
  teamColor: string | null;
  isSteal: boolean;
  stealStep: number;
  /** Ordered remaining steal targets (names) after current holder. */
  upNextNames: string[];
}

export interface RiddlesPlayerView {
  phase: RiddlesPhase;
  mode: RiddlesMode;
  modeLabel: string;
  riddleIndex: number;
  riddleNumber: number;
  totalRiddles: number;
  paused: boolean;
  timerEndsAt: number | null;
  timerTotalSeconds: number | null;
  remainingMsWhenPaused: number | null;
  hintsEnabled: boolean;
  hintRevealed: boolean;
  currentRiddle: RiddlesCardView | null;
  turnHolder: RiddlesTurnHolderView | null;
  attempts: RiddlesAttemptView[];
  reveal: RiddlesRevealView | null;
  /** Viewer-specific flags. */
  viewerId: string;
  viewerTeamIndex: number | null;
  isGm: boolean;
  isModerating: boolean;
  canActAsGm: boolean;
  canAnswerNow: boolean;
  canRequestHint: boolean;
  canPassNow: boolean;
  /** In Free-for-All, viewer's own wrong guesses on this riddle. */
  myWrongGuesses: string[];
  /** Only populated when `isModerating === true` (never for Playing GM or regular players!). */
  moderatorSecret: RiddlesModeratorSecret | null;
  players: RiddlesParticipantSummary[];
  teams: RiddlesTeamView[];
  awards: RiddlesAwardView[];
  summaryText: string | null;
}

export interface RiddlesStageView {
  phase: RiddlesPhase;
  mode: RiddlesMode;
  modeLabel: string;
  riddleIndex: number;
  riddleNumber: number;
  totalRiddles: number;
  paused: boolean;
  timerEndsAt: number | null;
  timerTotalSeconds: number | null;
  remainingMsWhenPaused: number | null;
  hintsEnabled: boolean;
  hintRevealed: boolean;
  currentRiddle: RiddlesCardView | null;
  turnHolder: RiddlesTurnHolderView | null;
  attempts: RiddlesAttemptView[];
  reveal: RiddlesRevealView | null;
  players: RiddlesParticipantSummary[];
  teams: RiddlesTeamView[];
  awards: RiddlesAwardView[];
  summaryText: string | null;
}
