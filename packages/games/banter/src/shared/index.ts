import type {
  AvatarColorId,
  AvatarIconId,
  BanterRoundType,
  GameManifest,
} from "@raucous/shared";
import { z } from "zod";

export type { BanterRoundType };

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const BANTER_GAME_ID = "banter" as const;

export const BANTER_MANIFEST: GameManifest = {
  id: "banter",
  name: "Banter Battle",
  tagline: "Write the funniest punchline — room votes the winner",
  description:
    "Quick-fire caption and comeback clashes. Auto-scales from All-In tables (3–4 players) to 1v1 duels (5+ players), ending in a double-points Grand Finale. Includes Naija Banter and Global Banter editions.",
  icon: "zap",
  accentColor: "#8A3B6B",
  minPlayers: 3,
  maxPlayers: 24,
  supportsLeaderboard: true,
  supportsTeams: false,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Write the funniest punchline for your prompt before the timer runs out.",
    "Vote for the caption that cracked you up — you can't vote for your own.",
    "Every vote earns +100 points; the Grand Finale doubles vote points (bonuses stay fixed).",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers & tuning constants                               */
/* -------------------------------------------------------------------------- */

export const BANTER_DEFAULT_PACK_IDS = [
  "builtin-banter-lagos",
  "builtin-banter-home",
  "builtin-banter-dating",
  "builtin-banter-final",
] as const;

export const BANTER_ROUND_COUNT_OPTIONS = [2, 3, 4] as const;
export const BANTER_WRITE_SECONDS_OPTIONS = [35, 50, 65, 90] as const;
export const BANTER_VOTE_SECONDS_OPTIONS = [15, 20, 25, 30] as const;

export const BANTER_MAX_ANSWER_LENGTH = 140;
export const BANTER_POINTS_PER_VOTE = 100;
export const BANTER_FINAL_MULTIPLIER = 2;
export const BANTER_KNOCKOUT_BONUS = 250;
export const BANTER_MIN_KNOCKOUT_VOTES = 2;
export const BANTER_ALL_IN_MAX_PLAYERS = 4;
export const BANTER_DUELS_MIN_PLAYERS = 5;
export const BANTER_BLANK_ANSWER_PLACEHOLDER = "(No comeback submitted)";

/** Timer ids shared by the server engine and every client view. */
export const BANTER_WRITING_TIMER_ID = "writing";
export const BANTER_VOTING_TIMER_ID = "voting";

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const BanterMatchupModeSchema = z.enum(["auto", "duels", "all_in"]);
export type BanterMatchupMode = z.infer<typeof BanterMatchupModeSchema>;

export const BanterConfigSchema = z.object({
  packIds: z.array(z.string()).default([...BANTER_DEFAULT_PACK_IDS]),
  roundCount: z.number().int().min(2).max(4).default(3),
  writeSeconds: z.number().int().min(35).max(90).default(50),
  voteSeconds: z.number().int().min(15).max(30).default(20),
  matchupMode: BanterMatchupModeSchema.default("auto"),
});
export type BanterConfig = z.infer<typeof BanterConfigSchema>;

export const DEFAULT_BANTER_CONFIG: BanterConfig = {
  packIds: [...BANTER_DEFAULT_PACK_IDS],
  roundCount: 3,
  writeSeconds: 50,
  voteSeconds: 20,
  matchupMode: "auto",
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const BanterPhaseSchema = z.enum([
  "intro",
  "writing",
  "voting",
  "matchup_reveal",
  "round_scores",
  "final_podium",
]);
export type BanterPhase = z.infer<typeof BanterPhaseSchema>;

export const BanterActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("submit_caption"),
    text: z.string().max(BANTER_MAX_ANSWER_LENGTH),
  }),
  z.object({ type: z.literal("vote_caption"), captionId: z.string().min(1) }),
  z.object({
    type: z.literal("gm_next"),
    expectedPhase: BanterPhaseSchema.optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
]);
export type BanterAction = z.infer<typeof BanterActionSchema>;

/* -------------------------------------------------------------------------- */
/* Phases & shared view primitives                                            */
/* -------------------------------------------------------------------------- */

/** `all_in` = one prompt for every competing player; `duel` = 1v1 (or 3-way) clashes. */
export type BanterMatchupKind = "all_in" | "duel";

export interface BanterPromptPublic {
  id: string;
  prompt: string;
  category: string;
  roundType: BanterRoundType;
}

/** A player's own assigned prompt during the writing phase (never sent to others). */
export interface BanterMyPrompt {
  matchupId: string;
  matchupIndex: number;
  prompt: BanterPromptPublic;
  caption: string;
  submitted: boolean;
  maxLength: number;
}

export interface BanterWritingProgress {
  submittedCount: number;
  assignedCount: number;
  connectedCount: number;
  myAssigned: boolean;
  mySubmitted: boolean;
}

/** Strictly anonymous caption shown while voting. Never carries author info. */
export interface BanterAnonymousCaption {
  captionId: string;
  text: string;
  isBlank: boolean;
  isOwn: boolean;
}

export interface BanterCaptionResult {
  captionId: string;
  text: string;
  isBlank: boolean;
  authorId: string;
  authorName: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  voteCount: number;
  votePercent: number;
  votePoints: number;
  knockoutBonus: number;
  pointsAwarded: number;
  isWinner: boolean;
  isCleanSweep: boolean;
  isOwn: boolean;
}

export interface BanterMatchupResultPublic {
  matchupIndex: number;
  kind: BanterMatchupKind;
  prompt: BanterPromptPublic;
  /** 1 for standard rounds, 2 for the Grand Finale. */
  multiplier: number;
  perVotePoints: number;
  totalVotes: number;
  cleanSweep: boolean;
  winnerAuthorIds: string[];
  winnerNames: string[];
  entries: BanterCaptionResult[];
}

export interface BanterVotingView {
  matchupIndex: number;
  matchupCount: number;
  kind: BanterMatchupKind;
  prompt: BanterPromptPublic;
  captions: BanterAnonymousCaption[];
  /** Moderating-GM only; empty for players, playing GMs and the stage. */
  eligibleVoterIds: string[];
  eligibleVoterCount: number;
  /** Moderating-GM only; empty for players, playing GMs and the stage. */
  votedParticipantIds: string[];
  votedCount: number;
  canVote: boolean;
  myVoteCaptionId: string | null;
  /** Viewer wrote a caption in this matchup. */
  isAuthor: boolean;
  multiplier: number;
  perVotePoints: number;
}

export interface BanterModeratorCaptionVote {
  captionId: string;
  text: string;
  isBlank: boolean;
  authorId: string;
  authorName: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  voteCount: number;
  voters: Array<{ voterId: string; voterNickname: string }>;
}

export interface BanterModeratorVotingTally {
  matchupIndex: number;
  prompt: string;
  totalVotes: number;
  captions: BanterModeratorCaptionVote[];
}

export interface BanterModeratorAuthorView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  caption: string;
  isBlank: boolean;
}

export interface BanterModeratorMatchupView {
  matchupId: string;
  matchupIndex: number;
  kind: BanterMatchupKind;
  prompt: BanterPromptPublic;
  authors: BanterModeratorAuthorView[];
}

export interface BanterModeratorWritingEntry {
  participantId: string;
  nickname: string;
  matchupIndex: number;
  prompt: string;
  caption: string;
  submitted: boolean;
}

export interface BanterScoreRow {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  score: number;
  roundPoints: number;
  delta: number;
  rank: number;
  previousRank?: number;
  isMe: boolean;
}

export interface BanterRoundSummaryView {
  roundNumber: number;
  roundType: BanterRoundType;
  multiplier: number;
  matchups: BanterMatchupResultPublic[];
  standings: BanterScoreRow[];
  roundTopIds: string[];
  roundTopPoints: number;
}

export interface BanterPodiumHighlight {
  label: string;
  value: string;
}

export interface BanterPodiumView {
  winnerLabel: string;
  winnerNames: string[];
  summary: string;
  highlights: BanterPodiumHighlight[];
  standings: BanterScoreRow[];
}

export interface BanterView {
  phase: BanterPhase;
  config: BanterConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  roundType: BanterRoundType;
  roundMultiplier: number;
  matchupMode: BanterMatchupKind;
  matchupCount: number;
  currentMatchupIndex: number;
  paused: boolean;

  isCompeting: boolean;
  isModerating: boolean;
  canActAsGm: boolean;
  myParticipantId: string | null;
  myNickname: string | null;

  writingProgress: BanterWritingProgress | null;
  /** Only the viewer's own assigned prompt(s); empty for every other viewer. */
  myPrompts: BanterMyPrompt[];

  voting: BanterVotingView | null;
  /** Public only once the matchup has been revealed; null during voting. */
  matchupReveal: BanterMatchupResultPublic | null;

  roundSummary: BanterRoundSummaryView | null;
  podium: BanterPodiumView | null;

  /** Moderating-GM only: full overview of every matchup in the current round. */
  moderatorMatchups: BanterModeratorMatchupView[] | null;
  /** Moderating-GM only: live vote tally during `voting`. */
  moderatorVoting: BanterModeratorVotingTally | null;
}

/* -------------------------------------------------------------------------- */
/* Pure shared helpers                                                        */
/* -------------------------------------------------------------------------- */

/** The last round of the match is always the double-points Grand Finale. */
export function banterRoundTypeFor(roundIndex: number, totalRounds: number): BanterRoundType {
  return roundIndex >= totalRounds - 1 ? "final" : "standard";
}

/** 2× points in the Grand Finale, 1× everywhere else. */
export function banterMultiplierFor(roundType: BanterRoundType): number {
  return roundType === "final" ? BANTER_FINAL_MULTIPLIER : 1;
}

/** +100 per vote received (doubled to +200 in the Final Round). */
export function banterPerVotePoints(roundType: BanterRoundType): number {
  return BANTER_POINTS_PER_VOTE * banterMultiplierFor(roundType);
}

/**
 * Decide whether a round runs as a single All-In prompt or as duels.
 * `auto` → All-In for 3–4 players, duels for 5+; the Final Round is always All-In.
 * Duels need at least one outside voter per clash, so fewer than 4 players fall back to All-In.
 */
export function banterResolveMatchupKind(
  mode: BanterMatchupMode,
  competingCount: number,
  roundType: BanterRoundType,
): BanterMatchupKind {
  if (roundType === "final") return "all_in";
  if (mode === "all_in") return "all_in";
  if (competingCount < 4) return "all_in";
  if (mode === "duels") return "duel";
  return competingCount >= BANTER_DUELS_MIN_PLAYERS ? "duel" : "all_in";
}

export function banterMatchupKindLabel(kind: BanterMatchupKind, captionCount?: number): string {
  if (kind === "all_in") return "All-In Clash";
  if (captionCount !== undefined && captionCount >= 3) {
    return `${captionCount}-Way Clash`;
  }
  return "1v1 Duel";
}

export function banterRoundTypeLabel(roundType: BanterRoundType): string {
  return roundType === "final" ? "Grand Finale · 2× Points" : "Standard Round";
}

export function banterMatchupModeLabel(mode: BanterMatchupMode): string {
  switch (mode) {
    case "auto":
      return "Auto (All-In ≤4 · Duels 5+)";
    case "duels":
      return "Duels";
    case "all_in":
      return "All-In";
  }
}

/** Trim and normalize a caption before it is stored. */
export function sanitizeBanterCaption(input: string): string {
  return input.replace(/\s+/g, " ").trim().slice(0, BANTER_MAX_ANSWER_LENGTH);
}

/**
 * Which note the phone voting screen should show above the caption cards.
 * `author_waiting` covers duel authors as well as an All-In lone author with
 * nothing legal to vote for; `sitting_out` covers competing players who are
 * not part of this clash (e.g. a mid-round joiner or demoted co-host).
 */
export type BanterVotingNotice =
  | "can_vote"
  | "vote_locked"
  | "author_waiting"
  | "sitting_out"
  | "spectator";

export function banterVotingNotice(
  view: Pick<BanterView, "isCompeting" | "isModerating" | "paused">,
  voting: Pick<BanterVotingView, "canVote" | "myVoteCaptionId" | "isAuthor" | "kind"> & {
    captions?: readonly Pick<BanterAnonymousCaption, "isBlank">[];
  },
): BanterVotingNotice | null {
  // An all-blank board has nothing to vote on — don't promise a vote or tell
  // players they're sitting out while the clash auto-finalizes.
  if (voting.captions && voting.captions.every((caption) => caption.isBlank)) {
    return null;
  }
  if (voting.canVote) return "can_vote";
  if (voting.myVoteCaptionId !== null) return "vote_locked";
  if (view.isCompeting && voting.isAuthor) {
    // Duel authors always watch from the rail; an All-In author only waits when
    // their own punchline is the lone caption on the board (never just paused).
    if (voting.kind === "duel" || !view.paused) return "author_waiting";
    return null;
  }
  if (view.isCompeting && !view.isModerating && !view.paused) return "sitting_out";
  if (!view.isCompeting) return "spectator";
  return null;
}
