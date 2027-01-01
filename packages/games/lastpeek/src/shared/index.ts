import {
  TEAM_PRESETS,
  type AvatarColorId,
  type AvatarIconId,
  type GameManifest,
  type LastPeekArenaItem,
} from "@raucous/shared";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const LASTPEEK_GAME_ID = "lastpeek" as const;
export const LASTPEEK_AIM_TIMER_ID = "lastpeek_aim" as const;
export const LASTPEEK_REVEAL_TIMER_ID = "lastpeek_reveal" as const;

export const LASTPEEK_MANIFEST: GameManifest = {
  id: LASTPEEK_GAME_ID,
  name: "Last Peek",
  tagline: "Read the room, line up the shot, pull the trigger together!",
  description:
    "First-person tactical shootout for 1v1 duels, Free-for-All skirmishes, and multi-squad battles. Pick your cover window, aim down sights at a rival, and fire at the exact same instant.",
  icon: "crosshair",
  accentColor: "#D94F2B",
  minPlayers: 2,
  maxPlayers: 12,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Pick one of 3 windows for cover. Switch it up when your window overheats!",
    "Aim down your sights at the window where you think a rival will peek. Everyone fires at once!",
    "Hit +2, survive a Hot Window +1 or make a Clean Escape +2. Use Overcharge once per match for a +4 hit!",
  ],
};

/* -------------------------------------------------------------------------- */
/* Windows, modes & config                                                    */
/* -------------------------------------------------------------------------- */

export const WindowIndexSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type WindowIndex = z.infer<typeof WindowIndexSchema>;

export const LastPeekModeSchema = z.enum(["solo", "teams"]);
export type LastPeekMode = z.infer<typeof LastPeekModeSchema>;
export type LastPeekFormatLabel = "1v1 Duel" | "Free-for-All" | "Squad Battle";

export const LASTPEEK_DEFAULT_TEAM_NAMES = TEAM_PRESETS.slice(0, 4).map(
  (preset) => preset.name,
);

export const LastPeekConfigSchema = z.object({
  mode: LastPeekModeSchema.default("solo"),
  exchangeCount: z.number().int().min(4).max(20).default(10),
  aimSeconds: z.number().int().min(6).max(25).default(12),
  revealSeconds: z.number().int().min(3).max(12).default(5),
  hotWindowEnabled: z.boolean().default(true),
  overchargeEnabled: z.boolean().default(true),
  autoAdvance: z.boolean().default(true),
  packIds: z.array(z.string()).default([]),
  useRoomTeams: z.boolean().default(true),
  // Room Teams can supply 2–4 squads in Squad Battle.
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z
    .array(z.string().trim().min(1).max(32))
    .max(4)
    .default(LASTPEEK_DEFAULT_TEAM_NAMES),
  teamAssignments: z
    .record(z.string(), z.union([z.string(), z.number().int().min(0).max(3)]))
    .default({}),
});
export type LastPeekConfig = z.infer<typeof LastPeekConfigSchema>;

export const LASTPEEK_DEFAULT_CONFIG: LastPeekConfig = LastPeekConfigSchema.parse({});

/* -------------------------------------------------------------------------- */
/* Phases & actions                                                           */
/* -------------------------------------------------------------------------- */

export const LastPeekPhaseSchema = z.enum(["briefing", "aiming", "reveal", "podium"]);
export type LastPeekPhase = z.infer<typeof LastPeekPhaseSchema>;

export const LastPeekActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gm_start") }),
  z.object({
    type: z.literal("submit_shot"),
    peekWindow: WindowIndexSchema,
    targetId: z.string().min(1),
    aimWindow: WindowIndexSchema,
    overcharge: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("gm_force_fire"),
    expectedExchange: z.number().int().min(1).optional(),
  }),
  z.object({
    type: z.literal("gm_next_exchange"),
    expectedExchange: z.number().int().min(1).optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({ type: z.literal("gm_rematch") }),
  z.object({ type: z.literal("gm_end_match") }),
]);
export type LastPeekAction = z.infer<typeof LastPeekActionSchema>;

/* -------------------------------------------------------------------------- */
/* Scoring & window helpers                                                   */
/* -------------------------------------------------------------------------- */

export const WINDOW_LETTERS = ["L", "C", "R"] as const;
export const DEFAULT_WINDOW_LABELS = ["Left", "Center", "Right"] as const;
export const LASTPEEK_SCORING = {
  HIT: 2,
  OVERCHARGE_HIT: 4,
  HOT_SURVIVE: 1,
  CLEAN_ESCAPE: 2,
  STREAK_BONUS: 1,
  STREAK_THRESHOLD: 3,
} as const;

export function isWindowOverheated(
  windowIdx: WindowIndex,
  overheatedWindow: WindowIndex | null,
): boolean {
  return windowIdx === overheatedWindow;
}

export function formatWindowShort(windowIdx: WindowIndex, arena?: ArenaPublic): string {
  return arena?.windowLabels[windowIdx] ?? DEFAULT_WINDOW_LABELS[windowIdx];
}

/* -------------------------------------------------------------------------- */
/* Projected view contracts                                                   */
/* -------------------------------------------------------------------------- */

export type ArenaPublic = LastPeekArenaItem;

/** Shared by all viewers. Never include a pending shot or its Overcharge status. */
export interface LastPeekPlayerPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  score: number;
  hits: number;
  misses: number;
  dodges: number;
  hotSurvivals: number;
  overchargeUsed: boolean;
  overchargeHits: number;
  hitStreak: number;
  bestStreak: number;
  /** Last completed exchange only. */
  lastPeekWindow: WindowIndex | null;
  overheatedWindow: WindowIndex | null;
  hotWindow: WindowIndex | null;
  /** Completed exchanges only. */
  recentPeeks: WindowIndex[];
  hasLocked: boolean;
}

export type LastPeekSideIndex = 0 | 1 | 2 | 3;

export interface LastPeekTeamStanding {
  teamId: string;
  name: string;
  color: string;
  score: number;
  rawPoints: number;
  hits: number;
  dodges: number;
  memberIds: string[];
  rank: number;
}

export interface LastPeekShotOutcome {
  attackerId: string;
  attackerName: string;
  targetId: string;
  targetName: string;
  attackerPeekWindow: WindowIndex;
  aimWindow: WindowIndex;
  targetActualWindow: WindowIndex;
  hit: boolean;
  overcharged: boolean;
  pointsAwarded: number;
  streakBonus: number;
  mutualCrossfire: boolean;
}

export interface LastPeekEscapeOutcome {
  participantId: string;
  nickname: string;
  peekWindow: WindowIndex;
  hotWindow: boolean;
  incomingShots: number;
  cleanEscape: boolean;
  bonusPoints: number;
}

export interface LastPeekHighlight {
  kind:
    | "overcharge_hit"
    | "clean_escape"
    | "crossfire"
    | "streak"
    | "multi_hit"
    | "whiff"
    | "standoff";
  headline: string;
  subline: string;
  focusParticipantId: string | null;
  involvedIds: string[];
}

export interface LastPeekExchangeResolution {
  exchangeNumber: number;
  shots: LastPeekShotOutcome[];
  escapes: LastPeekEscapeOutcome[];
  highlight: LastPeekHighlight;
  scoreDeltas: Record<string, number>;
  teamScoreDeltas: Record<string, number>;
}

export interface LastPeekAward {
  id: string;
  title: string;
  subtitle: string;
  participantId: string;
  nickname: string;
  stat: string;
}

export interface LastPeekMyChoice {
  peekWindow: WindowIndex;
  targetId: string;
  aimWindow: WindowIndex;
  overcharge: boolean;
  lockedAt: number;
}

export interface LastPeekModeratorIntel {
  lockedNames: string[];
  waitingNames: string[];
  exchangeSightlines: Array<{ shooterName: string; targetNames: string[] }>;
}

export interface LastPeekView {
  gameId: typeof LASTPEEK_GAME_ID;
  phase: LastPeekPhase;
  formatLabel: LastPeekFormatLabel;
  mode: LastPeekMode;
  /** Zero in briefing, one-based during play. */
  exchangeNumber: number;
  totalExchanges: number;
  paused: boolean;
  arena: ArenaPublic;
  config: LastPeekConfig;
  /** Stable roster order until the podium, then rank order. */
  players: LastPeekPlayerPublic[];
  standings: Array<LastPeekPlayerPublic & { rank: number }>;
  /** Two to four squads in Squad Battle, empty in solo mode. */
  teamStandings: LastPeekTeamStanding[];
  lockedCount: number;
  activeCount: number;
  /** This player's 1–3 eligible rivals. Empty for the stage and moderators. */
  sightlineTargetIds: string[];
  myId: string | null;
  /** Only the viewer's own locked shot during aiming. Always null on stage. */
  myChoice: LastPeekMyChoice | null;
  myOverheatedWindow: WindowIndex | null;
  myHotWindow: WindowIndex | null;
  myOverchargeAvailable: boolean;
  /** Aiming, unpaused, connected, competing and not peek-blocked. */
  canSubmit: boolean;
  /** A GM who viewed moderator intel this exchange cannot submit a shot. */
  peekBlocked: boolean;
  isCompeting: boolean;
  canActAsGm: boolean;
  isModerating: boolean;
  /** Reveal and podium only. Always null while aiming. */
  lastResolution: LastPeekExchangeResolution | null;
  /** Optional recap during aiming, without replaying the previous reveal. */
  previousHighlight?: LastPeekHighlight | null;
  /** Empty until the podium. */
  awards: LastPeekAward[];
  /** Only for a participant who is a GM in moderating mode. */
  moderatorIntel: LastPeekModeratorIntel | null;
}
