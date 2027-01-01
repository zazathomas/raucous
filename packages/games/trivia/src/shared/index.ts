import type {
  AvatarColorId,
  AvatarIconId,
  Difficulty,
  GameManifest,
} from "@raucous/shared";
import { z } from "zod";

export const TRIVIA_GAME_ID = "trivia" as const;

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const TRIVIA_MANIFEST: GameManifest = {
  id: TRIVIA_GAME_ID,
  name: "Trivia",
  tagline: "Fast wits, live reveals & streak bonuses",
  description:
    "Quiz your club with curated or custom packs across multiple choice, true/false, and open-text rounds.",
  icon: "brain",
  accentColor: "#E05A3A",
  minPlayers: 1,
  maxPlayers: 30,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Answer fast — quick correct picks earn up to 1,000 pts.",
    "Get 2+ right in a row to stack streak bonuses up to +300.",
    "Host reveals the answer; highest total after the last question wins.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const TRIVIA_BUILTIN_SUBCATEGORIES = [
  "Nigerian Trivia",
  "Movies & TV",
  "Occupations & Careers",
  "General Knowledge",
  "Science & Tech",
  "World & Food",
  "Music & Sports",
] as const;

/** Trim and collapse whitespace; blank names fall back to General Knowledge. */
export function normalizeSubcategory(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  return cleaned.length > 0 ? cleaned : "General Knowledge";
}

/** Case-insensitive key for matching subcategory names. */
export function subcategoryKey(name: string): string {
  return normalizeSubcategory(name).toLowerCase();
}

export const TriviaScoringModeSchema = z.enum(["speed", "flat"]);
export type TriviaScoringMode = z.infer<typeof TriviaScoringModeSchema>;

export const TriviaPlayModeSchema = z.enum(["solo", "teams"]);
export type TriviaPlayMode = z.infer<typeof TriviaPlayModeSchema>;

export const TriviaConfigSchema = z.object({
  packIds: z.array(z.string()).default([]),
  subcategories: z.array(z.string()).default([]),
  questionCount: z.number().int().min(1).max(50).default(10),
  timePerQuestionSec: z.number().int().min(5).max(120).default(20),
  scoringMode: TriviaScoringModeSchema.default("speed"),
  streakBonus: z.boolean().default(true),
  autoAdvanceOnAllAnswered: z.boolean().default(true),
  shuffleQuestions: z.boolean().default(true),
  /** "solo" is standard individual trivia; "teams" shares one lock-in per squad. */
  mode: TriviaPlayModeSchema.default("solo"),
  /** Sync squads from room-wide teams instead of configuring teams per game. */
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string().trim().min(1).max(28)).max(4).default([]),
  teamAssignments: z.record(z.string(), z.string()).default({}),
});
export type TriviaConfig = z.infer<typeof TriviaConfigSchema>;

export const DEFAULT_TRIVIA_CONFIG: TriviaConfig = {
  ...TriviaConfigSchema.parse({}),
  subcategories: ["General Knowledge"],
};

/* -------------------------------------------------------------------------- */
/* Phases                                                                     */
/* -------------------------------------------------------------------------- */

export const TriviaPhaseSchema = z.enum(["intro", "question", "reveal", "leaderboard", "podium"]);
export type TriviaPhase = z.infer<typeof TriviaPhaseSchema>;

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const TriviaActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("submit_answer"),
    optionIndex: z.number().int().optional(),
    boolValue: z.boolean().optional(),
    textAnswer: z.string().optional(),
    /** Guards against a stale answer landing on the next question. */
    expectedQuestionIndex: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("gm_next"), expectedPhase: TriviaPhaseSchema.optional() }),
  z.object({
    type: z.literal("gm_show_leaderboard"),
    expectedPhase: TriviaPhaseSchema.optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({
    type: z.literal("gm_skip_question"),
    /** Guards against a stale double-tap skipping a second question. */
    expectedQuestionIndex: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal("gm_override_answer"),
    participantId: z.string().optional(),
    /** In teams mode the moderating GM can target a squad directly. */
    teamId: z.string().optional(),
    isCorrect: z.boolean(),
    /** Guards against overriding the wrong question after advancing. */
    expectedQuestionIndex: z.number().int().min(0).optional(),
  }),
]);
export type TriviaAction = z.infer<typeof TriviaActionSchema>;

/* -------------------------------------------------------------------------- */
/* Projected view                                                             */
/* -------------------------------------------------------------------------- */

export interface TriviaProjectedQuestion {
  id: string;
  type: "multiple_choice" | "true_false" | "open_text";
  prompt: string;
  options?: string[];
  /** The Trivia subcategory the question came from, e.g. "Nigerian Trivia". */
  subcategory?: string;
  /** Finer topic tag, e.g. "Nollywood" or "Afrobeats". */
  category?: string;
  difficulty: Difficulty;
  pointsMultiplier: number;
  /** Secret: only present outside the `question` phase or for a moderating GM. */
  correctIndex?: number;
  /** Secret: only present outside the `question` phase or for a moderating GM. */
  correctBool?: boolean;
  /** Secret: only present outside the `question` phase or for a moderating GM. */
  acceptedAnswers?: string[];
  /** Secret: only present outside the `question` phase or for a moderating GM. */
  explanation?: string;
}

export interface TriviaPlayerResult {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  answered: boolean;
  answerDisplay: string;
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: number;
  streakBonus: number;
  streak: number;
  overridden?: boolean;
}

export interface TriviaTeamResult {
  teamId: string;
  teamName: string;
  colorId: AvatarColorId;
  colorHex: string;
  memberIds: string[];
  answered: boolean;
  submitterParticipantId?: string;
  submitterNickname?: string;
  answerDisplay: string;
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: number;
  streakBonus: number;
  streak: number;
  overridden?: boolean;
}

export interface TriviaTeamView {
  id: string;
  name: string;
  colorId: AvatarColorId;
  colorHex: string;
  memberIds: string[];
  memberCount: number;
  score: number;
  delta: number;
  rank: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  /** True once any teammate has locked in the shared answer. */
  lockedIn: boolean;
}

export interface TriviaRevealView {
  optionCounts?: number[];
  trueCount?: number;
  falseCount?: number;
  playerResults: TriviaPlayerResult[];
  /** Populated in teams mode: one row per squad (counts are per team). */
  teamResults?: TriviaTeamResult[];
  /** True when the question ended because the clock ran out. */
  endedByTimeout: boolean;
}

export interface TriviaMySubmissionView {
  optionIndex?: number;
  boolValue?: boolean;
  textAnswer?: string;
  submittedAt: number;
  /** Teams mode: which team locked this in. */
  teamId?: string;
  /** Teams mode: the teammate who tapped lock-in for the squad. */
  submittedByParticipantId?: string;
  submittedByNickname?: string;
}

export interface TriviaMyRoundResultView {
  answered: boolean;
  isCorrect: boolean;
  pointsAwarded: number;
  streak: number;
  totalScore: number;
  rank: number;
}

export interface TriviaModeratorSubmissionView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  answerDisplay: string;
  submittedAt: number;
  isCorrect: boolean;
  /** Teams mode: the squad this live submission belongs to. */
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

export interface TriviaHighlight {
  label: string;
  value: string;
}

export interface TriviaPodiumView {
  highlights: TriviaHighlight[];
  summary: string;
}

export interface TriviaView {
  phase: TriviaPhase;
  config: TriviaConfig;
  packTitles: string[];
  /** Resolved subcategory names active in this game. */
  selectedSubcategories: string[];
  questionIndex: number;
  totalQuestions: number;
  paused: boolean;
  currentQuestion: TriviaProjectedQuestion | null;
  answeredCount: number;
  totalCompeting: number;
  answeredParticipantIds: string[];
  /** Public squad status (never includes locked-in answers). */
  teams: TriviaTeamView[];
  myTeamId: string | null;
  answeredTeamIds: string[];
  totalTeams: number;
  mySubmission: TriviaMySubmissionView | null;
  reveal: TriviaRevealView | null;
  myRoundResult: TriviaMyRoundResultView | null;
  /** Only populated for a moderating GM while a question is live. */
  moderatorSubmissions?: TriviaModeratorSubmissionView[];
  podium: TriviaPodiumView | null;
  canActAsGm: boolean;
  isModerating: boolean;
  isCompeting: boolean;
  /** True when this viewer can lock in an answer for the active question. */
  canAnswer: boolean;
}

/* -------------------------------------------------------------------------- */
/* Scoring helpers                                                            */
/* -------------------------------------------------------------------------- */

export const TRIVIA_FLAT_BASE_POINTS = 1000;
export const TRIVIA_SPEED_FLOOR_POINTS = 500;
export const TRIVIA_SPEED_BONUS_POINTS = 500;
export const TRIVIA_STREAK_STEP_POINTS = 100;
export const TRIVIA_STREAK_CAP_POINTS = 300;

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/**
 * Base score for a correct answer.
 *
 * Flat mode awards a clean 1000 (times the question multiplier). Speed mode
 * awards 500 guaranteed plus up to 500 for answering quickly; `speedBonus` is
 * the speed-dependent portion already contained in `basePoints`.
 */
export function computeTriviaBasePoints(
  scoringMode: TriviaScoringMode,
  pointsMultiplier: number,
  remainingRatio: number,
): { basePoints: number; speedBonus: number } {
  const multiplier =
    Number.isFinite(pointsMultiplier) && pointsMultiplier > 0 ? pointsMultiplier : 1;
  if (scoringMode === "flat") {
    return { basePoints: Math.round(TRIVIA_FLAT_BASE_POINTS * multiplier), speedBonus: 0 };
  }
  const ratio = clampUnit(remainingRatio);
  const basePoints = Math.round(
    (TRIVIA_SPEED_FLOOR_POINTS + TRIVIA_SPEED_BONUS_POINTS * ratio) * multiplier,
  );
  const floorPoints = Math.round(TRIVIA_SPEED_FLOOR_POINTS * multiplier);
  return { basePoints, speedBonus: Math.max(0, basePoints - floorPoints) };
}

/** Streak bonus for a player who has just reached `streak` consecutive hits. */
export function computeTriviaStreakBonus(streak: number, enabled: boolean): number {
  if (!enabled || streak < 2) {
    return 0;
  }
  return Math.min((streak - 1) * TRIVIA_STREAK_STEP_POINTS, TRIVIA_STREAK_CAP_POINTS);
}
