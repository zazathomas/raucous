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

export const WAVELENGTH_GAME_ID = "wavelength" as const;

export const WAVELENGTH_MANIFEST: GameManifest = {
  id: "wavelength",
  name: "On The Dial",
  tagline: "Give one clue. Read the room. Hit the bullseye.",
  description:
    "One psychic sees the secret spot on an outrageous spectrum and gives a single clue. Everyone else slides their dial to match their mind — then the shutter sweeps open for bullseye glory.",
  icon: "gauge",
  accentColor: "#E05A47",
  minPlayers: 2,
  maxPlayers: 16,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Each round, the Psychic sees the hidden target on a spectrum and gives one clue.",
    "Players (or squads) drag their dial needle where the clue lands — in Team mode, rivals can bet Left or Right to steal a point.",
    "The shutter sweeps open: hit Bullseye (+4), Close (+3), or Near (+2) to climb the board!",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers & tuning options                                 */
/* -------------------------------------------------------------------------- */

export const WAVELENGTH_PACK_NAIJA_CULTURE = "wavelength-naija-culture" as const;
export const WAVELENGTH_PACK_GLOBAL_VIBES = "wavelength-global-vibes" as const;
export const WAVELENGTH_PACK_DATING_RADAR = "wavelength-dating-radar" as const;
export const WAVELENGTH_PACK_FOOD_POP = "wavelength-food-pop" as const;
export const WAVELENGTH_PACK_AFTER_DARK = "wavelength-after-dark" as const;

export const WAVELENGTH_BUILTIN_PACK_IDS = [
  WAVELENGTH_PACK_NAIJA_CULTURE,
  WAVELENGTH_PACK_GLOBAL_VIBES,
  WAVELENGTH_PACK_DATING_RADAR,
  WAVELENGTH_PACK_FOOD_POP,
  WAVELENGTH_PACK_AFTER_DARK,
] as const;

/** Nigerian editions + Global packs are pre-selected by default. */
export const WAVELENGTH_DEFAULT_PACK_IDS: readonly string[] = [
  WAVELENGTH_PACK_NAIJA_CULTURE,
  WAVELENGTH_PACK_GLOBAL_VIBES,
  WAVELENGTH_PACK_DATING_RADAR,
  WAVELENGTH_PACK_FOOD_POP,
];

export const WAVELENGTH_ROUND_OPTIONS = [2, 4, 6, 8, 10] as const;
export const WAVELENGTH_TEAM_COUNT_OPTIONS = [2, 3, 4] as const;

/* -------------------------------------------------------------------------- */
/* Scoring zones                                                              */
/* -------------------------------------------------------------------------- */

export type WavelengthTier = "bullseye" | "close" | "near" | "miss";

export const WAVELENGTH_BULLSEYE_RADIUS = 4.5;
export const WAVELENGTH_CLOSE_RADIUS = 11.5;
export const WAVELENGTH_NEAR_RADIUS = 19.5;
export const WAVELENGTH_TARGET_MIN = 12;
export const WAVELENGTH_TARGET_MAX = 88;

export const WAVELENGTH_TIER_POINTS: Record<WavelengthTier, number> = {
  bullseye: 4,
  close: 3,
  near: 2,
  miss: 0,
};

export function wavelengthTierForDistance(distance: number): WavelengthTier {
  const d = Math.abs(distance);
  if (d <= WAVELENGTH_BULLSEYE_RADIUS) return "bullseye";
  if (d <= WAVELENGTH_CLOSE_RADIUS) return "close";
  if (d <= WAVELENGTH_NEAR_RADIUS) return "near";
  return "miss";
}

export function wavelengthPointsForTier(tier: WavelengthTier): number {
  return WAVELENGTH_TIER_POINTS[tier];
}

export function wavelengthTierLabel(tier: WavelengthTier): string {
  switch (tier) {
    case "bullseye":
      return "Bullseye";
    case "close":
      return "Close";
    case "near":
      return "Near";
    case "miss":
      return "Miss";
  }
}

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const WavelengthConfigSchema = z.object({
  mode: z.enum(["solo", "teams"]).default("solo"),
  /** Sync teams from room-wide teams instead of configuring per-game teams. */
  useRoomTeams: z.boolean().default(true),
  totalRounds: z.number().int().min(2).max(16).default(6),
  clueTimeSec: z.number().int().min(15).max(90).default(45),
  guessTimeSec: z.number().int().min(15).max(90).default(35),
  betTimeSec: z.number().int().min(10).max(45).default(20),
  enableStealBet: z.boolean().default(true),
  packIds: z.array(z.string()).default([]),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string()).optional(),
  teamAssignments: z.record(z.string(), z.string()).optional(),
});
export type WavelengthConfig = z.infer<typeof WavelengthConfigSchema>;

export const DEFAULT_WAVELENGTH_CONFIG: WavelengthConfig = {
  mode: "solo",
  useRoomTeams: true,
  totalRounds: 6,
  clueTimeSec: 45,
  guessTimeSec: 35,
  betTimeSec: 20,
  enableStealBet: true,
  packIds: [...WAVELENGTH_DEFAULT_PACK_IDS],
  teamCount: 2,
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const WavelengthPhaseSchema = z.enum(["clue", "guess", "bet", "reveal", "podium"]);
export type WavelengthPhase = z.infer<typeof WavelengthPhaseSchema>;

export const WavelengthActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("submit_clue"), clue: z.string().trim().min(1).max(100) }),
  z.object({
    type: z.literal("set_guess"),
    position: z.number().min(0).max(100),
    locked: z.boolean().optional(),
  }),
  z.object({ type: z.literal("submit_bet"), side: z.enum(["left", "right"]) }),
  z.object({ type: z.literal("next_round"), expectedPhase: WavelengthPhaseSchema.optional() }),
  z.object({ type: z.literal("skip_psychic"), expectedPhase: WavelengthPhaseSchema.optional() }),
  z.object({ type: z.literal("force_reveal"), expectedPhase: WavelengthPhaseSchema.optional() }),
]);
export type WavelengthAction = z.infer<typeof WavelengthActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export type WavelengthMode = "solo" | "teams";
export type WavelengthBetSide = "left" | "right";

export type WavelengthViewerRole =
  | "psychic"
  | "guesser"
  | "opponent"
  | "moderator"
  | "stage"
  | "spectator";

export interface WavelengthSpectrumPublic {
  id: string;
  leftLabel: string;
  rightLabel: string;
  category: string;
  difficulty: Difficulty;
  hint?: string;
}

export interface WavelengthTeamPublic {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastRoundDelta: number;
}

export interface WavelengthPlayerPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  isCompeting: boolean;
  isGm: boolean;
  isModerating: boolean;
  connected: boolean;
}

export interface WavelengthPsychicPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

/** Lock-status row shown while guesses are still secret. */
export interface WavelengthGuessDraftView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  locked: boolean;
}

/** A revealed needle pin with its scored tier. */
export interface WavelengthGuessView {
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  position: number;
  distance: number;
  tier: WavelengthTier;
  points: number;
}

export interface WavelengthStealResult {
  teamId: string;
  teamName: string;
  teamColor: string;
  side: WavelengthBetSide;
  /** True when the side matched where the hidden target sat relative to the needle. */
  correct: boolean;
  /** True when the guessing team hit Bullseye, blocking every steal bonus. */
  blocked: boolean;
  points: number;
}

export interface WavelengthOpposingBetStatus {
  teamId: string;
  teamName: string;
  teamColor: string;
  hasBet: boolean;
}

export interface WavelengthRoundResult {
  roundNumber: number;
  spectrum: WavelengthSpectrumPublic | null;
  clue: string | null;
  targetPos: number | null;
  teamGuessPosition: number | null;
  activeTeamId: string | null;
  activeTeamName: string | null;
  activeTeamColor: string | null;
  /** Best tier achieved this round (or the active team's tier in team mode). */
  tier: WavelengthTier;
  /** Points awarded to the guessing side from the needle itself. */
  guessPoints: number;
  /** Solo Psychic synergy bonus (+1..+3). */
  synergyPoints: number;
  guesses: WavelengthGuessView[];
  stealResults: WavelengthStealResult[];
  fallbackGuess: boolean;
  skipped: boolean;
  summary: string;
}

export interface WavelengthPodiumHighlight {
  label: string;
  value: string;
}

export interface WavelengthPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: WavelengthPodiumHighlight[];
}

export interface WavelengthView {
  phase: WavelengthPhase;
  viewerRole: WavelengthViewerRole;
  config: WavelengthConfig;
  packTitles: string[];
  mode: WavelengthMode;
  roundNumber: number;
  totalRounds: number;

  teams: WavelengthTeamPublic[];
  players: WavelengthPlayerPublic[];
  activeTeamId: string | null;
  activeTeamName: string | null;
  activeTeamColor: string | null;
  activePsychic: WavelengthPsychicPublic | null;
  isPsychic: boolean;

  spectrum: WavelengthSpectrumPublic | null;
  clue: string | null;
  /**
   * SECRET TARGET: strictly null during clue/guess/bet unless the viewer is
   * the active Psychic or a moderating GM. Never leaks to the stage or to any
   * other participant (including Playing GMs). Public during reveal/podium.
   */
  targetPos: number | null;

  /** Shared team needle position (teams mode); null in solo mode. */
  teamGuessPosition: number | null;
  activeTeamHasTeammates: boolean;
  fallbackGuess: boolean;

  /** The viewer's own needle (solo or team fallback guessing). */
  myGuessPosition: number | null;
  myGuessLocked: boolean;
  /** The viewer's own team's steal bet (teams bet phase). */
  myTeamBet: WavelengthBetSide | null;

  guessesLockedCount: number;
  guessersTotal: number;
  /** Lock status only — positions stay hidden until reveal. */
  guessers: WavelengthGuessDraftView[];
  opposingBetStatus: WavelengthOpposingBetStatus[];

  canSubmitClue: boolean;
  canSetGuess: boolean;
  canSubmitBet: boolean;
  /**
   * True when the viewer viewed this round's target as Moderator and is now
   * playing again — they sit out the rest of the round (dial & steal bet
   * locked) and rejoin on the next round.
   */
  satOutThisRound?: boolean;
  canNextRound: boolean;
  canForceReveal: boolean;
  canSkipPsychic: boolean;

  myTeamId: string | null;
  myTeamName: string | null;
  myTeamColor: string | null;
  isCompeting: boolean;
  isModerating: boolean;
  canActAsGm: boolean;
  isMyTeamActive: boolean;

  /** Full reveal data during `reveal` and `podium`; null otherwise. */
  roundResult: WavelengthRoundResult | null;
  podium: WavelengthPodiumView | null;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

export function wavelengthDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case "easy":
      return "Easy";
    case "medium":
      return "Medium";
    case "hard":
      return "Hard";
  }
}

export function wavelengthSideLabel(side: WavelengthBetSide): string {
  return side === "left" ? "Left" : "Right";
}

/** Display label for the viewer's role chip (fallback guessers are the room). */
export function wavelengthRoleLabel(
  role: WavelengthViewerRole,
  fallbackGuess: boolean,
): string {
  if (role === "guesser" && fallbackGuess) return "Room Guesser";
  switch (role) {
    case "psychic":
      return "Psychic";
    case "guesser":
      return "Guesser";
    case "opponent":
      return "Rival";
    case "moderator":
      return "Host";
    case "stage":
      return "Stage";
    case "spectator":
      return "Spectator";
  }
}

/** Team-strip badge for whichever side is currently dialing. */
export function wavelengthActiveTeamChipLabel(fallbackGuess: boolean): string {
  return fallbackGuess ? "ROOM ON DIAL" : "ON DIAL";
}

/** Stable latch key for one-shot clue/needle dispatches within a phase. */
export function wavelengthActionLatchKey(
  phase: WavelengthPhase,
  roundNumber: number,
  psychicId: string | null,
): string {
  return `${phase}:${roundNumber}:${psychicId ?? "none"}`;
}

/** True when a latched one-shot action key allows another dispatch. */
export function wavelengthCanFireLatch(
  latchedKey: string | null,
  currentKey: string,
): boolean {
  return latchedKey !== currentKey;
}
