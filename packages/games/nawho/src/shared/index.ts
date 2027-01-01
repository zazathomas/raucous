import type {
  AvatarColorId,
  AvatarIconId,
  GameManifest,
  GmMode,
  NaWhoPrompt,
  NaWhoSpice,
} from "@raucous/shared";
import { NaWhoSpiceSchema } from "@raucous/shared";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const NAWHO_GAME_ID = "nawho" as const;

export const NAWHO_MANIFEST: GameManifest = {
  id: "nawho",
  name: "Most Likely To…",
  tagline: "Secretly point at someone at the table — watch the room erupt",
  description:
    "Read the prompt, secretly vote for who fits best, and match the majority for points while the winner gets 15 seconds to defend themselves. Includes Na Who? (Naija) and Global Party editions.",
  icon: "flame",
  accentColor: "#D99B26",
  minPlayers: 3,
  maxPlayers: 24,
  supportsLeaderboard: true,
  supportsTeams: false,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Read the prompt, then secretly point at whoever fits it best.",
    "Match the majority vote to score points — the most-voted player is crowned.",
    "Crowned players get 15 seconds to defend themselves before the next round.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers, tuning constants & timers                       */
/* -------------------------------------------------------------------------- */

export const NAWHO_DEFAULT_PACK_IDS = ["builtin-nawho-chill", "builtin-nawho-naija"] as const;

export const NAWHO_BUILTIN_PACK_ID_CHILL = "builtin-nawho-chill" as const;
export const NAWHO_BUILTIN_PACK_ID_NAIJA = "builtin-nawho-naija" as const;
export const NAWHO_BUILTIN_PACK_ID_SPICY = "builtin-nawho-spicy" as const;
export const NAWHO_BUILTIN_PACK_ID_GLOBAL = "builtin-nawho-global" as const;

export const NAWHO_ROUND_COUNT_OPTIONS = [5, 6, 8, 10, 12, 15] as const;
export const NAWHO_ROUND_COUNT_MIN = 5;
export const NAWHO_ROUND_COUNT_MAX = 15;
export const NAWHO_ROUND_COUNT_DEFAULT = 8;

export const NAWHO_VOTE_SECONDS_OPTIONS = [15, 20, 25, 30, 45] as const;
export const NAWHO_VOTE_SECONDS_MIN = 15;
export const NAWHO_VOTE_SECONDS_MAX = 45;
export const NAWHO_VOTE_SECONDS_DEFAULT = 25;

export const NAWHO_DEFEND_SECONDS_OPTIONS = [0, 15, 20] as const;
export const NAWHO_DEFEND_SECONDS_DEFAULT = 15;

export const NAWHO_MATCH_POINTS = 100;
export const NAWHO_LANDSLIDE_BONUS_POINTS = 50;

export const NAWHO_VOTING_TIMER_ID = "voting" as const;
export const NAWHO_DEFEND_TIMER_ID = "defend" as const;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const NaWhoDefendSecondsSchema = z.union([z.literal(0), z.literal(15), z.literal(20)]);

export const NaWhoConfigSchema = z.object({
  packIds: z.array(z.string()).default([...NAWHO_DEFAULT_PACK_IDS]),
  roundCount: z
    .number()
    .int()
    .min(NAWHO_ROUND_COUNT_MIN)
    .max(NAWHO_ROUND_COUNT_MAX)
    .default(NAWHO_ROUND_COUNT_DEFAULT),
  voteSeconds: z
    .number()
    .int()
    .min(NAWHO_VOTE_SECONDS_MIN)
    .max(NAWHO_VOTE_SECONDS_MAX)
    .default(NAWHO_VOTE_SECONDS_DEFAULT),
  defendSeconds: NaWhoDefendSecondsSchema.default(NAWHO_DEFEND_SECONDS_DEFAULT),
  allowSelfVote: z.boolean().default(true),
});
export type NaWhoConfig = z.infer<typeof NaWhoConfigSchema>;

export const DEFAULT_NAWHO_CONFIG: NaWhoConfig = {
  packIds: [...NAWHO_DEFAULT_PACK_IDS],
  roundCount: NAWHO_ROUND_COUNT_DEFAULT,
  voteSeconds: NAWHO_VOTE_SECONDS_DEFAULT,
  defendSeconds: NAWHO_DEFEND_SECONDS_DEFAULT,
  allowSelfVote: true,
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const NaWhoPhaseSchema = z.enum(["intro", "voting", "reveal", "final_podium"]);
export type NaWhoPhase = z.infer<typeof NaWhoPhaseSchema>;

export const NaWhoActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cast_vote"), targetId: z.string().min(1) }),
  z.object({ type: z.literal("gm_next"), expectedPhase: NaWhoPhaseSchema.optional() }),
  z.object({
    type: z.literal("gm_skip_prompt"),
    expectedPhase: NaWhoPhaseSchema.optional(),
    expectedPromptId: z.string().optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({ type: z.literal("gm_end_defend") }),
]);
export type NaWhoAction = z.infer<typeof NaWhoActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export interface NaWhoPromptPublic {
  id: string;
  prompt: string;
  category: string;
  spice: NaWhoSpice;
}

export interface NaWhoPlayerPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  /** False for a scored former player who is now a moderating GM. */
  isCompeting: boolean;
  connected: boolean;
  score: number;
  lastDelta: number;
  timesCrowned: number;
}

export interface NaWhoVoterChip {
  voterId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  pointsAwarded: number;
}

export interface NaWhoTargetTally {
  targetId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  voteCount: number;
  percent: number;
  isWinner: boolean;
  voters: NaWhoVoterChip[];
  voterIds: string[];
  voterNames: string[];
}

export interface NaWhoWinnerSummary {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  voteCount: number;
  percent: number;
}

export interface NaWhoRevealPublic {
  roundNumber: number;
  prompt: NaWhoPromptPublic;
  totalVotes: number;
  maxVotes: number;
  winnerIds: string[];
  winners: NaWhoWinnerSummary[];
  landslide: boolean;
  pointsPerMatchingVoter: number;
  /** Sorted by vote count descending, ties in table order. */
  tallies: NaWhoTargetTally[];
  matchingVoterIds: string[];
  /** Viewer-specific scoring feedback (0 for stage and moderating GMs). */
  myPointsAwarded: number;
  iMatchedWinner: boolean;
  iAmWinner: boolean;
}

/** Why the defend spotlight was cut short before the countdown finished. */
export type NaWhoDefendEndedReason = "left" | "moderating" | "host";

export interface NaWhoDefendPublic {
  active: boolean;
  /** True when the countdown ended because every crowned winner left/disconnected (not completion). */
  endedByDisconnect: boolean;
  /** Set when the spotlight ended early: `left` (kicked/disconnected), `moderating` (host switched to moderating), or `host` (GM ended it early). */
  endedReason?: NaWhoDefendEndedReason;
  /** Defending winners still at the table (connected + competing). */
  winnerIds: string[];
  winnerNames: string[];
  seconds: number;
  iAmDefending: boolean;
}

export interface NaWhoModeratorVoteEntry {
  voterId: string;
  voterNickname: string;
  targetId: string;
  targetNickname: string;
}

export interface NaWhoModeratorTargetCount {
  targetId: string;
  targetNickname: string;
  count: number;
}

/** Live secret tally available ONLY to moderating GMs during `voting`. */
export interface NaWhoModeratorTally {
  totalVotes: number;
  votes: NaWhoModeratorVoteEntry[];
  counts: NaWhoModeratorTargetCount[];
}

export interface NaWhoPodiumHighlight {
  label: string;
  value: string;
}

export interface NaWhoMainCharacter {
  playerIds: string[];
  names: string[];
  timesCrowned: number;
}

export interface NaWhoPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: NaWhoPodiumHighlight[];
  mainCharacter: NaWhoMainCharacter | null;
  roundsPlayed: number;
}

export interface NaWhoView {
  phase: NaWhoPhase;
  config: NaWhoConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  paused: boolean;

  prompt: NaWhoPromptPublic | null;

  /** Competing players at the table (connected or not). */
  players: NaWhoPlayerPublic[];

  /* Viewer identity & capabilities */
  isCompeting: boolean;
  hasVoted: boolean;
  /** Only ever the viewer's own pick, and only during `voting`. */
  myVoteTargetId: string | null;
  canVote: boolean;

  /* Public lock-in tracker during `voting` — never reveals who picked whom. */
  votedIds: string[];
  votedCount: number;
  eligibleVoterIds: string[];
  eligibleVoterCount: number;

  /** Moderating-GM live secret tally during `voting`; null for everyone else. */
  moderatorTally: NaWhoModeratorTally | null;

  /** Full vote breakdown — populated on `reveal` only. */
  reveal: NaWhoRevealPublic | null;
  /** "Defend Yourself!" spotlight countdown — present on `reveal` when enabled. */
  defend: NaWhoDefendPublic | null;

  podium: NaWhoPodiumView | null;

  canActAsGm: boolean;
  isModerating: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a spice tier. */
export function naWhoSpiceLabel(spice: NaWhoSpice): string {
  switch (spice) {
    case "chill":
      return "Chill";
    case "chaos":
      return "Chaos";
    case "spicy":
      return "Spicy";
  }
}

/** Parse a prompt's spice safely, falling back to `chaos`. */
export function naWhoSpiceOf(value: unknown): NaWhoSpice {
  const parsed = NaWhoSpiceSchema.safeParse(value);
  return parsed.success ? parsed.data : "chaos";
}

/** Infer a built-in pack's spice tier from its id (null for custom packs). */
export function naWhoSpiceForPackId(packId: string): NaWhoSpice | null {
  if (packId === NAWHO_BUILTIN_PACK_ID_CHILL) return "chill";
  if (packId === NAWHO_BUILTIN_PACK_ID_NAIJA) return "chaos";
  if (packId === NAWHO_BUILTIN_PACK_ID_SPICY) return "spicy";
  if (packId === NAWHO_BUILTIN_PACK_ID_GLOBAL) return "chaos";
  return null;
}

/** Defend spotlight outcome shared by the phone and Big Screen views. */
export type NaWhoDefendOutcome = "active" | "timer" | "left" | "moderating" | "host";

export function naWhoDefendOutcome(
  defend: Pick<NaWhoDefendPublic, "active" | "endedByDisconnect" | "endedReason">,
): NaWhoDefendOutcome {
  if (defend.active) return "active";
  if (defend.endedReason === "moderating") return "moderating";
  if (defend.endedReason === "host") return "host";
  if (defend.endedByDisconnect) return "left";
  return "timer";
}

/** Phone banner copy shown once the defend spotlight has ended. */
export function naWhoDefendEndedPhoneCopy(
  defend: Pick<NaWhoDefendPublic, "active" | "endedByDisconnect" | "endedReason" | "winnerNames">,
): string {
  const outcome = naWhoDefendOutcome(defend);
  if (outcome === "moderating") return "Spotlight ended — host switched to moderating.";
  if (outcome === "host") return "Spotlight ended by host.";
  if (outcome === "left") return "Spotlight ended — the crowned player left the table.";
  const names = defend.winnerNames.join(" & ") || "The crowned player";
  return `Time's up! ${names} survived the defence.`;
}

/** Stage detail line shown once the defend spotlight has ended. */
export function naWhoDefendEndedStageCopy(
  defend: Pick<NaWhoDefendPublic, "active" | "endedByDisconnect" | "endedReason" | "winnerNames">,
): string {
  const outcome = naWhoDefendOutcome(defend);
  if (outcome === "moderating") return "Host switched to moderating";
  if (outcome === "host") return "Spotlight ended by host";
  if (outcome === "left") return "The crowned player left the table";
  return `${defend.winnerNames.join(" & ")} survived the roast`;
}

/** Personal reveal callout for the crowned player — only asks them to defend while the timer runs. */
export function naWhoWinnerCalloutCopy(defendActive: boolean): string {
  return defendActive
    ? "That's YOU! The table has spoken — time to defend yourself."
    : "That's YOU! The table has spoken — own the crown!";
}

/** Type-narrowing re-export helper for prompt items. */
export type NaWhoPromptItem = NaWhoPrompt;
