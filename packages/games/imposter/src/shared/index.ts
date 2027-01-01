import type {
  AvatarColorId,
  AvatarIconId,
  Difficulty,
  GameManifest,
} from "@raucous/shared";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const IMPOSTER_GAME_ID = "imposter" as const;

export const IMPOSTER_MANIFEST: GameManifest = {
  id: "imposter",
  name: "Imposter",
  tagline: "One secret word, one smooth liar",
  description:
    "Everyone gets the secret word except the Imposter. Give clues around the room, spot the bluff, and vote them out.",
  icon: "mask",
  accentColor: "#8A3B6B",
  minPlayers: 3,
  maxPlayers: 20,
  supportsLeaderboard: true,
  supportsTeams: false,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Everyone shares the secret word — except the Imposter, who has to bluff.",
    "Go round the room with one clue each, then vote out your suspect.",
    "Catch the Imposter and the crew scores; survive the vote and the Imposter steals the round.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in deck identifiers & tuning constants                               */
/* -------------------------------------------------------------------------- */

export const IMPOSTER_BUILTIN_PACK_IDS = [
  "builtin-imposter-nigeria",
  "builtin-imposter-everyday",
  "builtin-imposter-occupations",
  "builtin-imposter-tricky",
] as const;

export const IMPOSTER_DEFAULT_PACK_IDS: readonly string[] = [
  "builtin-imposter-nigeria",
  "builtin-imposter-everyday",
];

export const IMPOSTER_DISCUSSION_TIMER_ID = "discussion";
export const IMPOSTER_VOTING_TIMER_ID = "voting";

export const IMPOSTER_ROUND_COUNT_OPTIONS = [3, 5, 7, 10] as const;
export const IMPOSTER_DISCUSSION_OPTIONS = [0, 60, 90, 120, 180] as const;
export const IMPOSTER_VOTE_DURATION_OPTIONS = [30, 45, 60, 90] as const;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const ImposterDifficultyFilterSchema = z.enum(["all", "easy", "medium", "hard"]);
export type ImposterDifficultyFilter = z.infer<typeof ImposterDifficultyFilterSchema>;

export const ImposterConfigSchema = z.object({
  packIds: z
    .array(z.string())
    .default(["builtin-imposter-nigeria", "builtin-imposter-everyday"]),
  roundCount: z.number().int().min(1).max(15).default(5),
  imposterCount: z.number().int().min(1).max(3).default(1),
  showImposterCategoryHint: z.boolean().default(true),
  impostersKnowEachOther: z.boolean().default(true),
  discussionDurationSec: z.number().int().min(0).max(300).default(120),
  voteDurationSec: z.number().int().min(15).max(120).default(45),
  autoRevealOnAllVoted: z.boolean().default(true),
  difficultyFilter: ImposterDifficultyFilterSchema.default("all"),
});
export type ImposterConfig = z.infer<typeof ImposterConfigSchema>;

export const DEFAULT_IMPOSTER_CONFIG: ImposterConfig = {
  packIds: [...IMPOSTER_DEFAULT_PACK_IDS],
  roundCount: 5,
  imposterCount: 1,
  showImposterCategoryHint: true,
  impostersKnowEachOther: true,
  discussionDurationSec: 120,
  voteDurationSec: 45,
  autoRevealOnAllVoted: true,
  difficultyFilter: "all",
};

/* -------------------------------------------------------------------------- */
/* Phases                                                                     */
/* -------------------------------------------------------------------------- */

export const ImposterPhaseSchema = z.enum([
  "roles",
  "clue_circle",
  "voting",
  "reveal",
  "leaderboard",
  "podium",
]);
export type ImposterPhase = z.infer<typeof ImposterPhaseSchema>;

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const ImposterActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ack_role") }),
  z.object({
    type: z.literal("next_speaker"),
    expectedSpeakerIndex: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("submit_vote"), targetParticipantId: z.string().min(1) }),
  z.object({ type: z.literal("gm_next"), expectedPhase: ImposterPhaseSchema.optional() }),
  z.object({
    type: z.literal("gm_show_leaderboard"),
    expectedPhase: ImposterPhaseSchema.optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({ type: z.literal("gm_skip_round") }),
]);
export type ImposterAction = z.infer<typeof ImposterActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export type ImposterRole = "crewmate" | "imposter" | "moderator";

export type ImposterRoundOutcomeKind = "crew_wins" | "imposter_wins";

export interface ImposterActorPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
}

export interface ImposterModeratorSecret {
  word: string;
  category: string;
  difficulty: Difficulty;
  hint: string | null;
  imposters: ImposterActorPublic[];
}

export interface ImposterVoteTally {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  votes: number;
  voters: ImposterActorPublic[];
  isImposter: boolean;
  isAccused: boolean;
}

export interface ImposterVoterBreakdown {
  voterId: string;
  voterNickname: string;
  voterAvatarColor: AvatarColorId;
  voterAvatarIcon: AvatarIconId;
  targetId: string | null;
  targetNickname: string | null;
  targetWasImposter: boolean;
}

export interface ImposterReveal {
  secretWord: string;
  secretCategory: string;
  secretDifficulty: Difficulty;
  outcome: ImposterRoundOutcomeKind;
  isTie: boolean;
  accusedParticipantId: string | null;
  accusedNickname: string | null;
  imposterIds: string[];
  imposters: ImposterActorPublic[];
  voteTallies: ImposterVoteTally[];
  voterBreakdown: ImposterVoterBreakdown[];
  roundPoints: Record<string, number>;
}

export interface ImposterPodiumHighlight {
  label: string;
  value: string;
}

export interface ImposterPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: ImposterPodiumHighlight[];
}

export interface ImposterView {
  phase: ImposterPhase;
  config: ImposterConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  effectiveImposterCount: number;
  /** Increments on every deal (including mid-round Re-deal Word). */
  dealVersion: number;
  paused: boolean;

  /**
   * STRICTLY projected role secrets:
   * - Stage viewers get `null` for every secret field.
   * - Crewmates get their secret word + category; never imposter identities.
   * - Imposters get an optional category hint + fellow imposters; never the word.
   * - Moderating GMs get `moderatorSecret`; playing GMs follow their role.
   */
  myRole: ImposterRole | null;
  mySecretWord: string | null;
  secretCategory: string | null;
  imposterHint: string | null;
  fellowImposters?: ImposterActorPublic[];
  moderatorSecret?: ImposterModeratorSecret;
  /** Live vote targets visible only to a moderating GM during `voting`. */
  moderatorVoteProgress: ImposterVoterBreakdown[] | null;

  speakerOrder: ImposterActorPublic[];
  currentSpeakerIndex: number;
  currentSpeakerId: string | null;
  isCurrentSpeaker: boolean;

  readyParticipantIds: string[];
  readyCount: number;
  hasAckedRole: boolean;

  /** Public lock-in tracker: who has voted, never who they voted for. */
  votedParticipantIds: string[];
  votedCount: number;
  myVoteTargetId: string | null;

  totalPlayers: number;
  isInRound: boolean;
  isCompeting: boolean;
  isModerating: boolean;
  /** True when the viewer moderated this round and is sitting out until the next deal. */
  moderatedThisRound: boolean;
  canActAsGm: boolean;

  /** Populated ONLY while `phase === "reveal"`; null in every other phase. */
  reveal: ImposterReveal | null;
  podium: ImposterPodiumView | null;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a round difficulty. */
export function imposterDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case "easy":
      return "Easy";
    case "medium":
      return "Medium";
    case "hard":
      return "Hard";
  }
}

/** Round points earned for a caught imposter vs. a clean getaway. */
export const IMPOSTER_SCORING = {
  crewmateCorrectVote: 3,
  crewmateDefault: 1,
  uncaughtPartnerImposter: 1,
  imposterEscape: 4,
  detectiveConsolation: 1,
} as const;
