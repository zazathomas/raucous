import type {
  AvatarColorId,
  AvatarIconId,
  GameManifest,
} from "@raucous/shared";
import { normalizeAnswer } from "@raucous/shared";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const NPAT_GAME_ID = "npat" as const;

export const NPAT_MANIFEST: GameManifest = {
  id: "npat",
  name: "Name · Place · Animal · Thing",
  tagline: "Beat the clock on every letter — Naija, Classic, or custom columns",
  description:
    "The beloved notebook letter race, live on phones and TV. Fill every column starting with the spun letter, score 10 for unique gems or 5 for duplicates, and call Cap! on bogus answers.",
  icon: "list",
  accentColor: "#2D7A5E",
  minPlayers: 2,
  maxPlayers: 24,
  supportsTeams: false,
  supportsLeaderboard: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Every column has to start with the spun letter.",
    "Unique answers score 10 pts; shared duplicates score 5.",
    "Shout Cap! on a bogus answer and the room votes whether to strike it.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers & tuning constants                               */
/* -------------------------------------------------------------------------- */

export const NPAT_DEFAULT_PACK_ID = "builtin-npat-naija";

export const NPAT_BUILTIN_PACK_IDS = [
  "builtin-npat-naija",
  "builtin-npat-classic",
  "builtin-npat-party",
  "builtin-npat-pop",
  "builtin-npat-diaspora",
] as const;

/**
 * Letters used for rounds. Q, V, X and Z are skipped because they rarely
 * produce fun Naija names, foods or places; I stays in for Ikeja, Ibadan,
 * Ijebu, Ikoyi, Iyan and Igwe.
 */
export const NPAT_LETTERS = "ABCDEFGHIJKLMNOPRSTUWY";

export const NPAT_LETTER_SPIN_MS = 3000;

export const NPAT_UNIQUE_POINTS = 10;
export const NPAT_DUPLICATE_POINTS = 5;

export const NPAT_ROUND_COUNT_MIN = 3;
export const NPAT_ROUND_COUNT_MAX = 10;
export const NPAT_WRITE_SECONDS_MIN = 30;
export const NPAT_WRITE_SECONDS_MAX = 90;
export const NPAT_REVIEW_SECONDS_MIN = 30;
export const NPAT_REVIEW_SECONDS_MAX = 90;

export const NPAT_ROUND_COUNT_OPTIONS = [3, 5, 7, 10] as const;
export const NPAT_WRITE_SECONDS_OPTIONS = [30, 45, 60, 75, 90] as const;
export const NPAT_REVIEW_SECONDS_OPTIONS = [30, 45, 60, 90] as const;

export const NPAT_ANSWER_MAX_LENGTH = 60;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const NpatConfigSchema = z.object({
  packId: z.string().min(1).default(NPAT_DEFAULT_PACK_ID),
  roundCount: z
    .number()
    .int()
    .min(NPAT_ROUND_COUNT_MIN)
    .max(NPAT_ROUND_COUNT_MAX)
    .default(5),
  writeSeconds: z
    .number()
    .int()
    .min(NPAT_WRITE_SECONDS_MIN)
    .max(NPAT_WRITE_SECONDS_MAX)
    .default(45),
  reviewSeconds: z
    .number()
    .int()
    .min(NPAT_REVIEW_SECONDS_MIN)
    .max(NPAT_REVIEW_SECONDS_MAX)
    .default(45),
  allowGroupVeto: z.boolean().default(true),
});
export type NpatConfig = z.infer<typeof NpatConfigSchema>;

export const DEFAULT_NPAT_CONFIG: NpatConfig = {
  packId: NPAT_DEFAULT_PACK_ID,
  roundCount: 5,
  writeSeconds: 45,
  reviewSeconds: 45,
  allowGroupVeto: true,
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const NpatVetoVoteSchema = z.enum(["strike", "keep"]);
export type NpatVetoVote = z.infer<typeof NpatVetoVoteSchema>;

export const NpatGmOverrideSchema = z.enum(["none", "strike", "keep"]);
export type NpatGmOverride = z.infer<typeof NpatGmOverrideSchema>;

export const NpatPhaseSchema = z.enum([
  "intro",
  "letter_spin",
  "writing",
  "review",
  "round_scores",
  "final_podium",
]);
export type NpatPhase = z.infer<typeof NpatPhaseSchema>;

export const NpatAnswerMapSchema = z.record(z.string(), z.string());

export const NpatActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("update_answers"), answers: NpatAnswerMapSchema }),
  z.object({ type: z.literal("submit_answers"), answers: NpatAnswerMapSchema }),
  z.object({ type: z.literal("lock_in"), answers: NpatAnswerMapSchema.optional() }),
  z.object({
    type: z.literal("flag_answer"),
    targetParticipantId: z.string().min(1),
    categoryId: z.string().min(1),
  }),
  z.object({
    type: z.literal("vote_veto"),
    targetParticipantId: z.string().min(1),
    categoryId: z.string().min(1),
    vote: NpatVetoVoteSchema,
  }),
  z.object({
    type: z.literal("gm_toggle_strike"),
    targetParticipantId: z.string().min(1),
    categoryId: z.string().min(1),
  }),
  z.object({ type: z.literal("advance_phase"), expectedPhase: NpatPhaseSchema.optional() }),
  z.object({ type: z.literal("pause_timer") }),
  z.object({ type: z.literal("resume_timer") }),
  z.object({ type: z.literal("end_game") }),
]);
export type NpatAction = z.infer<typeof NpatActionSchema>;

/* -------------------------------------------------------------------------- */
/* Phases                                                                     */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Projected view                                                             */
/* -------------------------------------------------------------------------- */

export interface NpatCategoryPublic {
  id: string;
  label: string;
  placeholder?: string;
  hint?: string;
}

export interface NpatStandingView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  score: number;
  lastDelta: number;
  rank: number;
  previousRank?: number;
  connected: boolean;
  submitted: boolean;
  lockedIn: boolean;
  /**
   * True when this participant is currently competing (playing GM or regular
   * player). Ex-players who switched to moderating GM keep their earned points
   * on the board but are excluded from the live lock-in progress tracker.
   */
  isCompeting: boolean;
}

export interface NpatVetoVotePublic {
  voterId: string;
  voterNickname: string;
  vote: NpatVetoVote;
}

export interface NpatAnswerView {
  participantId: string;
  /** True when this participant is currently competing (not a demoted snapshot GM). */
  isCompeting: boolean;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  raw: string;
  normalized: string;
  hasAnswer: boolean;
  /** Non-empty and its first alphanumeric character matches the round letter. */
  startsWithLetter: boolean;
  /** True once another player has raised a Cap! challenge on this answer. */
  flagged: boolean;
  flaggedBy: string[];
  flaggedByNames: string[];
  strikes: number;
  keeps: number;
  votes: NpatVetoVotePublic[];
  /** Strict majority of eligible non-target voters voted strike (ties keep). */
  vetoStruck: boolean;
  gmStruck: boolean;
  gmOverride: NpatGmOverride;
  /** Effective struck state (GM override beats group vote). */
  struck: boolean;
  /** Number of valid, non-struck answers sharing this normalized text (0 if not valid). */
  duplicateCount: number;
  unique: boolean;
  /** 10 for unique valid, 5 for shared duplicate, 0 for blank / wrong letter / struck. */
  points: number;
}

export interface NpatCategoryBoardView {
  categoryId: string;
  label: string;
  answers: NpatAnswerView[];
}

export interface NpatReviewBoardView {
  letter: string;
  categories: NpatCategoryBoardView[];
}

export interface NpatVetoCaseView {
  targetParticipantId: string;
  targetNickname: string;
  categoryId: string;
  categoryLabel: string;
  answer: string;
  flaggedBy: string[];
  flaggedByNames: string[];
  strikes: number;
  keeps: number;
  votes: NpatVetoVotePublic[];
  struck: boolean;
  vetoStruck: boolean;
  gmStruck: boolean;
  gmOverride: NpatGmOverride;
}

/** Moderating-GM only live view of drafts. Null for players, playing GMs and stage. */
export interface NpatModeratorAnswerRow {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  submitted: boolean;
  lockedIn: boolean;
  answers: Record<string, string>;
}

export interface NpatRoundScoreView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  roundPoints: number;
  totalScore: number;
  rank: number;
  previousRank?: number;
  delta: number;
  uniqueCount: number;
  duplicateCount: number;
  struckCount: number;
  missedCount: number;
}

export interface NpatPodiumEntry {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  score: number;
  rank: number;
}

export interface NpatPodiumHighlight {
  label: string;
  value: string;
}

export interface NpatPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: NpatPodiumHighlight[];
  entries: NpatPodiumEntry[];
}

export interface NpatView {
  phase: NpatPhase;
  config: NpatConfig;
  packId: string;
  packTitle: string;
  /** Edition / subcategory from the selected pack (e.g. "Naija Edition", "Classic"). */
  packCategory: string;
  categories: NpatCategoryPublic[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  paused: boolean;
  /** Null during intro and final podium. */
  roundLetter: string | null;

  isCompeting: boolean;
  isModerating: boolean;
  canActAsGm: boolean;
  myParticipantId: string | null;
  /** Only ever the viewer's own drafts — never another player's during writing. */
  myAnswers: Record<string, string> | null;
  myLockedIn: boolean;

  /** Public writing tracker: who has submitted a draft or locked in, never their words. */
  submittedIds: string[];
  lockedInIds: string[];
  submittedCount: number;
  lockedInCount: number;
  connectedCompetitorIds: string[];
  connectedCompetitorCount: number;
  allLockedIn: boolean;

  canWrite: boolean;
  canLockIn: boolean;
  canFlag: boolean;
  canVoteVeto: boolean;
  canToggleStrike: boolean;
  canAdvancePhase: boolean;
  canPauseTimer: boolean;
  canResumeTimer: boolean;
  canEndGame: boolean;
  answerMaxLength: number;

  /** Public during review and round_scores; null during writing/letter_spin/intro/final. */
  reviewBoard: NpatReviewBoardView | null;
  vetoCases: NpatVetoCaseView[];

  /** Only populated for moderating GMs (isGm && gmMode === "moderating"). */
  moderatorAnswers: NpatModeratorAnswerRow[] | null;

  standings: NpatStandingView[];
  roundScores: NpatRoundScoreView[];
  podium: NpatPodiumView | null;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/**
 * True when the normalized answer has at least two letters/digits and its
 * first alphanumeric character matches the round letter.
 */
export function npatAnswerStartsWithLetter(raw: string, letter: string): boolean {
  const normalized = normalizeAnswer(raw);
  const target = letter.trim().toLowerCase();
  if (normalized.length === 0 || target.length === 0) {
    return false;
  }
  const content = normalized.replace(/[^\p{L}\p{N}]/gu, "");
  if (content.length < 2) {
    return false;
  }
  return content.charAt(0) === target.charAt(0);
}

/** Convenience label for a phase, used by host desks and recaps. */
export function npatPhaseLabel(phase: NpatPhase): string {
  switch (phase) {
    case "intro":
      return "Getting Ready";
    case "letter_spin":
      return "Letter Reveal";
    case "writing":
      return "Writing Race";
    case "review":
      return "Cap! Review";
    case "round_scores":
      return "Round Scores";
    case "final_podium":
      return "Final Podium";
  }
}
