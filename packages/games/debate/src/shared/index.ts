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

export const DEBATE_GAME_ID = "debate" as const;

export const DEBATE_MANIFEST: GameManifest = {
  id: "debate",
  name: "Debate",
  tagline: "Pick a side, defend your hot take, win the room",
  description:
    "Face off over spicy hot takes, conspiracy theories, career myths, and Naija debates. Defend your stance out loud while the room votes Valid or Not Buying It.",
  icon: "scale",
  accentColor: "#2F5DA8",
  minPlayers: 2,
  maxPlayers: 30,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Pick Agree or Disagree on the hot take, then make your case out loud.",
    "The room votes Valid or Not Buying It — the majority carries the points.",
    "Top speaker or team on the leaderboard after the final round takes it.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in deck identifiers & tuning constants                               */
/* -------------------------------------------------------------------------- */

export const DEBATE_DEFAULT_PACK_IDS = [
  "builtin-debate-controversial",
  "builtin-debate-conspiracy",
  "builtin-debate-occupations",
  "builtin-debate-naija-pop",
] as const;

export const DEBATE_ROUND_COUNT_OPTIONS = [2, 3, 4, 6, 8] as const;
export const DEBATE_SPEAK_DURATION_OPTIONS = [0, 30, 45, 60, 90] as const;
export const DEBATE_JUDGE_DURATION_OPTIONS = [15, 20, 30] as const;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const DebateModeSchema = z.enum(["solo", "teams"]);
export type DebateMode = z.infer<typeof DebateModeSchema>;

export const DebateDifficultyFilterSchema = z.enum(["all", "easy", "medium", "hard"]);
export type DebateDifficultyFilter = z.infer<typeof DebateDifficultyFilterSchema>;

export const DebateConfigSchema = z.object({
  packIds: z.array(z.string()).default([...DEBATE_DEFAULT_PACK_IDS]),
  mode: DebateModeSchema.default("solo"),
  /** Sync teams from room-wide teams instead of configuring per-game teams. */
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string().min(1).max(28)).optional(),
  teamAssignments: z.record(z.string(), z.string()).optional(),
  roundCount: z.number().int().min(1).max(12).default(4),
  speakDurationSec: z.number().int().min(0).max(180).default(45),
  judgeDurationSec: z.number().int().min(10).max(90).default(20),
  autoAdvanceOnAllStances: z.boolean().default(true),
  autoAdvanceOnAllJudged: z.boolean().default(true),
  difficultyFilter: DebateDifficultyFilterSchema.default("all"),
});
export type DebateConfig = z.infer<typeof DebateConfigSchema>;

export const DEFAULT_DEBATE_CONFIG: DebateConfig = {
  packIds: [...DEBATE_DEFAULT_PACK_IDS],
  mode: "solo",
  useRoomTeams: true,
  teamCount: 2,
  roundCount: 4,
  speakDurationSec: 45,
  judgeDurationSec: 20,
  autoAdvanceOnAllStances: true,
  autoAdvanceOnAllJudged: true,
  difficultyFilter: "all",
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const DebateStanceSchema = z.enum(["agree", "disagree"]);
export type DebateStance = z.infer<typeof DebateStanceSchema>;

export const DebatePhaseSchema = z.enum([
  "stance",
  "speaking",
  "judging",
  "verdict",
  "round_summary",
  "podium",
]);
export type DebatePhase = z.infer<typeof DebatePhaseSchema>;

export const DebateVerdictVoteSchema = z.enum(["valid", "invalid"]);
export type DebateVerdictVote = z.infer<typeof DebateVerdictVoteSchema>;

export const DebateActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pick_stance"), stance: DebateStanceSchema }),
  z.object({ type: z.literal("finish_speaking") }),
  z.object({ type: z.literal("submit_verdict"), vote: DebateVerdictVoteSchema }),
  z.object({ type: z.literal("gm_flip_stance"), targetId: z.string().min(1) }),
  z.object({ type: z.literal("gm_next"), expectedPhase: DebatePhaseSchema.optional() }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({ type: z.literal("gm_skip_topic") }),
]);
export type DebateAction = z.infer<typeof DebateActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export interface DebateTopicPublic {
  id: string;
  motion: string;
  category: string;
  difficulty: Difficulty;
  context?: string;
}

export interface DebateTeamPublic {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastDelta: number;
  spokespersonId: string | null;
  spokespersonName: string | null;
}

export interface DebateEntitySummary {
  entityId: string;
  kind: "player" | "team";
  label: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  memberIds?: string[];
  spokespersonId: string | null;
  spokespersonName: string | null;
  score: number;
  lastDelta: number;
  /** Public once speaking begins; only the viewer's own pick (or GM preview) during stance. */
  stance: DebateStance | null;
  /** In teams mode, the teammate who locked the shared side's stance (when visible). */
  stanceLockedById: string | null;
  stanceLockedByName: string | null;
}

export interface DebateQueueEntry {
  entityId: string;
  kind: "player" | "team";
  label: string;
  stance: DebateStance;
  speakerParticipantId: string;
  speakerNickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  status: "pending" | "speaking" | "judged";
}

export interface DebateVoterRecord {
  voterId: string;
  voterNickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  vote: DebateVerdictVote;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

export interface DebateVerdictPublic {
  entityId: string;
  kind: "player" | "team";
  label: string;
  speakerParticipantId: string;
  speakerNickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  stance: DebateStance;
  validCount: number;
  invalidCount: number;
  totalVotes: number;
  eligibleVoterCount: number;
  validPercent: number;
  passed: boolean;
  unanimous: boolean;
  pointsAwarded: number;
  voters: DebateVoterRecord[];
}

export interface DebateStancePickPublic {
  entityId: string;
  label: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  stance: DebateStance | null;
}

export interface DebateModeratorVoteEntry {
  voterId: string;
  voterNickname: string;
  vote: DebateVerdictVote;
  teamId?: string;
  teamName?: string;
}

export interface DebateModeratorTally {
  validCount: number;
  invalidCount: number;
  totalVotes: number;
  votes: DebateModeratorVoteEntry[];
}

export interface DebateRoomSplit {
  agreeCount: number;
  disagreeCount: number;
  total: number;
  agreePercent: number;
}

export interface DebateRoundMvp {
  entityId: string;
  label: string;
  speakerNickname: string;
  points: number;
}

export interface DebatePodiumHighlight {
  label: string;
  value: string;
}

export interface DebatePodiumView {
  winnerLabel: string;
  summary: string;
  highlights: DebatePodiumHighlight[];
}

export interface DebateView {
  phase: DebatePhase;
  config: DebateConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  paused: boolean;

  topic: DebateTopicPublic | null;

  entities: DebateEntitySummary[];
  teams: DebateTeamPublic[];

  myEntityId: string | null;
  myStance: DebateStance | null;
  isCompeting: boolean;
  isOnActiveSide: boolean;
  isCurrentSpeaker: boolean;
  canFinishSpeaking: boolean;
  canVote: boolean;
  myVote: DebateVerdictVote | null;

  /** Public lock-in tracker during `stance` — never reveals other picks. */
  lockedEntityIds: string[];
  lockedCount: number;
  totalEntities: number;
  allStancesLocked: boolean;

  /** Moderating-GM live stance preview; null for every other viewer. */
  moderatorStances: DebateStancePickPublic[] | null;

  /** True when `gm_next` from `verdict` will actually seat another speaker. */
  hasNextSpeaker: boolean;

  /** Interleaved agree/disagree speaking order for the current round. */
  speakerQueue: DebateQueueEntry[];
  currentSpeakerIndex: number;
  currentSpeaker: DebateQueueEntry | null;

  /** Judging lock-in tracker — shows WHO voted, never WHAT they chose. */
  eligibleVoterIds: string[];
  eligibleVoterCount: number;
  votedParticipantIds: string[];
  votedCount: number;
  /** Moderating-GM live vote tally during `judging`; null for everyone else. */
  moderatorTally: DebateModeratorTally | null;

  verdict: DebateVerdictPublic | null;
  roundResults: DebateVerdictPublic[];
  roomSplit: DebateRoomSplit | null;
  roundMvp: DebateRoundMvp | null;

  podium: DebatePodiumView | null;

  canActAsGm: boolean;
  isModerating: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a difficulty level. */
export function debateDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case "easy":
      return "Easy";
    case "medium":
      return "Medium";
    case "hard":
      return "Hard";
  }
}
