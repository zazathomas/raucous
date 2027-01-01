import type {
  AvatarColorId,
  AvatarIconId,
  DoOrDrinkCard,
  DoOrDrinkCardType,
  DoOrDrinkSpice,
  GameManifest,
  GmMode,
} from "@raucous/shared";
import { DoOrDrinkCardSchema, DoOrDrinkSpiceSchema } from "@raucous/shared";
import { z } from "zod";

export type { DoOrDrinkCard, DoOrDrinkCardType, DoOrDrinkSpice };

/* -------------------------------------------------------------------------- */
/* Manifest                                                                   */
/* -------------------------------------------------------------------------- */

export const DOORDRINK_GAME_ID = "doordrink" as const;

export const DOORDRINK_MANIFEST: GameManifest = {
  id: "doordrink",
  name: "Do or Drink",
  tagline: "Do the dare, tell the truth, or take the shot!",
  description:
    "High-energy party deck mixing Solo Hot-Seat dares and Table-Wide Take-a-Shot-If cards. Includes Naija Edition by default plus Global Party and custom editions, with an optional Zero-Alcohol toggle.",
  icon: "glass",
  accentColor: "#C93B52",
  minPlayers: 2,
  maxPlayers: 24,
  supportsTeams: false,
  supportsBigScreen: true,
  supportsLeaderboard: true,
  supportsPlayingGm: true,
  rules: [
    "Draw a card: do the dare, tell the truth, or take the shot.",
    "Solo cards spotlight one player; table cards include everyone.",
    "Doing the dare earns points — the highest score takes the crown.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers, tuning constants & timers                       */
/* -------------------------------------------------------------------------- */

export const DOORDRINK_DEFAULT_PACK_IDS = [
  "builtin-doordrink-naija-chill",
  "builtin-doordrink-naija-chaos",
] as const;

export const DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL = "builtin-doordrink-naija-chill" as const;
export const DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS = "builtin-doordrink-naija-chaos" as const;
export const DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY = "builtin-doordrink-naija-spicy" as const;
export const DOORDRINK_BUILTIN_PACK_ID_GLOBAL = "builtin-doordrink-global" as const;

export const DOORDRINK_BUILTIN_PACK_IDS = [
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY,
  DOORDRINK_BUILTIN_PACK_ID_GLOBAL,
] as const;

/**
 * Number of Table-Wide cards in each built-in pack. SetupPanel only receives
 * pack metadata (`itemCount`) from the server, so this lets the deck summary
 * subtract table cards when `includeTableCards` is off without bundling the
 * full card text into the client.
 */
export const DOORDRINK_BUILTIN_TABLE_CARD_COUNTS: Readonly<Record<string, number>> = {
  [DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL]: 15,
  [DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS]: 17,
  [DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY]: 15,
  [DOORDRINK_BUILTIN_PACK_ID_GLOBAL]: 17,
};

/**
 * Cards from a pack that will actually enter the shuffle for a given config.
 * Custom packs have an unknown table-card split, so we conservatively count
 * all of their cards (the engine keeps table-only custom packs in the deck
 * rather than dropping them).
 */
export function doOrDrinkPackCardCount(
  packId: string,
  itemCount: number,
  includeTableCards: boolean,
): number {
  const total = Math.max(0, Math.round(itemCount));
  if (includeTableCards) return total;
  const knownTable = DOORDRINK_BUILTIN_TABLE_CARD_COUNTS[packId];
  if (knownTable === undefined) return total;
  return Math.max(0, total - Math.min(knownTable, total));
}

export const DOORDRINK_ROUND_COUNT_OPTIONS = [6, 8, 10, 12, 15, 20] as const;
export const DOORDRINK_ROUND_COUNT_MIN = 6;
export const DOORDRINK_ROUND_COUNT_MAX = 20;
export const DOORDRINK_ROUND_COUNT_DEFAULT = 10;

export const DOORDRINK_TURN_SECONDS_OPTIONS = [0, 30, 45, 60] as const;
export const DOORDRINK_TURN_SECONDS_DEFAULT = 45;

export const DOORDRINK_TURN_TIMER_ID = "turn" as const;

export const DOORDRINK_SOLO_DARE_POINTS = 100;
export const DOORDRINK_SOLO_MULTI_SHOT_POINTS = 150;
export const DOORDRINK_SOLO_MULTI_SHOT_THRESHOLD = 2;
export const DOORDRINK_TABLE_SAFE_POINTS = 50;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const DoOrDrinkTurnSecondsSchema = z.union([
  z.literal(0),
  z.literal(30),
  z.literal(45),
  z.literal(60),
]);

export const DoOrDrinkConfigSchema = z.object({
  packIds: z.array(z.string()).default([...DOORDRINK_DEFAULT_PACK_IDS]),
  roundCount: z
    .number()
    .int()
    .min(DOORDRINK_ROUND_COUNT_MIN)
    .max(DOORDRINK_ROUND_COUNT_MAX)
    .default(DOORDRINK_ROUND_COUNT_DEFAULT),
  turnSeconds: DoOrDrinkTurnSecondsSchema.default(DOORDRINK_TURN_SECONDS_DEFAULT),
  nonAlcoholMode: z.boolean().default(false),
  includeTableCards: z.boolean().default(true),
});
export type DoOrDrinkConfig = z.infer<typeof DoOrDrinkConfigSchema>;

export const DEFAULT_DOORDRINK_CONFIG: DoOrDrinkConfig = {
  packIds: [...DOORDRINK_DEFAULT_PACK_IDS],
  roundCount: DOORDRINK_ROUND_COUNT_DEFAULT,
  turnSeconds: DOORDRINK_TURN_SECONDS_DEFAULT,
  nonAlcoholMode: false,
  includeTableCards: true,
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const DoOrDrinkSoloChoiceSchema = z.enum(["did_it", "shot"]);
export type DoOrDrinkSoloChoice = z.infer<typeof DoOrDrinkSoloChoiceSchema>;

export const DoOrDrinkTableChoiceSchema = z.enum(["safe", "shot"]);
export type DoOrDrinkTableChoice = z.infer<typeof DoOrDrinkTableChoiceSchema>;

export const DoOrDrinkReactionSchema = z.enum(["respect", "shots", "no_cap"]);
export type DoOrDrinkReaction = z.infer<typeof DoOrDrinkReactionSchema>;

export const DoOrDrinkPhaseSchema = z.enum([
  "intro",
  "card_active",
  "card_result",
  "final_podium",
]);
export type DoOrDrinkPhase = z.infer<typeof DoOrDrinkPhaseSchema>;

export const DoOrDrinkActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("resolve_solo"), choice: DoOrDrinkSoloChoiceSchema }),
  z.object({ type: z.literal("respond_table"), choice: DoOrDrinkTableChoiceSchema }),
  z.object({ type: z.literal("react"), reaction: DoOrDrinkReactionSchema }),
  z.object({ type: z.literal("gm_next"), expectedPhase: DoOrDrinkPhaseSchema.optional() }),
  z.object({
    type: z.literal("gm_skip_card"),
    expectedCardId: z.string().optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
]);
export type DoOrDrinkAction = z.infer<typeof DoOrDrinkActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export interface DoOrDrinkCardPublic {
  id: string;
  type: DoOrDrinkCardType;
  prompt: string;
  shots: number;
  category: string;
  spice: DoOrDrinkSpice;
}

export interface DoOrDrinkPlayerPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  connected: boolean;
  /** False for a scored GM who switched to moderating (kept in standings, not in the lock-in tracker). */
  isCompeting: boolean;
  score: number;
  lastDelta: number;
  daresCompleted: number;
  shotsTaken: number;
}

export interface DoOrDrinkReactionPublic {
  playerId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  reaction: DoOrDrinkReaction;
}

export interface DoOrDrinkTableEntryPublic {
  playerId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  choice: DoOrDrinkTableChoice | "none";
  pointsAwarded: number;
  shotsTaken: number;
}

export interface DoOrDrinkRoundResultPublic {
  roundNumber: number;
  card: DoOrDrinkCardPublic;
  type: DoOrDrinkCardType;
  spotlightPlayerId: string | null;
  spotlightNickname: string | null;
  soloChoice: DoOrDrinkSoloChoice | null;
  soloByGmOverride: boolean;
  timedOut: boolean;
  pointsAwarded: number;
  shotsTaken: number;
  daresCompleted: boolean;
  tableEntries: DoOrDrinkTableEntryPublic[];
  safeCount: number;
  shotCount: number;
  missedCount: number;
  /** Viewer-specific: the viewer's own choice (never another player's secret). */
  myChoice: DoOrDrinkSoloChoice | DoOrDrinkTableChoice | null;
  /** Viewer-specific points awarded to the viewer this round. */
  myPointsAwarded: number;
  iAmSpotlight: boolean;
}

export interface DoOrDrinkAward {
  playerIds: string[];
  names: string[];
  count: number;
}

export interface DoOrDrinkPodiumHighlight {
  label: string;
  value: string;
}

export interface DoOrDrinkPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: DoOrDrinkPodiumHighlight[];
  bravest: DoOrDrinkAward | null;
  shotChampion: DoOrDrinkAward | null;
  roundsPlayed: number;
  totalShotsTaken: number;
}

export interface DoOrDrinkView {
  phase: DoOrDrinkPhase;
  config: DoOrDrinkConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  paused: boolean;

  card: DoOrDrinkCardPublic | null;

  /** Competing players at the table (connected or not). */
  players: DoOrDrinkPlayerPublic[];

  /* Viewer identity & capabilities */
  isCompeting: boolean;
  isSpotlight: boolean;
  spotlightPlayerId: string | null;
  canResolveSolo: boolean;
  canRespondTable: boolean;
  /** Only ever the viewer's own table response, during `card_active`. */
  myTableChoice: DoOrDrinkTableChoice | null;

  /* Public lock-in tracker during table `card_active` — never reveals choices. */
  respondedIds: string[];
  respondedCount: number;
  eligibleResponderIds: string[];
  eligibleResponderCount: number;

  /* Live crowd reactions for the current card. */
  reactions: DoOrDrinkReactionPublic[];
  myReaction: DoOrDrinkReaction | null;
  canReact: boolean;

  /** Full card outcome — populated on `card_result` only. */
  result: DoOrDrinkRoundResultPublic | null;
  podium: DoOrDrinkPodiumView | null;

  canActAsGm: boolean;
  isModerating: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a spice tier. */
export function doOrDrinkSpiceLabel(spice: DoOrDrinkSpice): string {
  switch (spice) {
    case "chill":
      return "Chill";
    case "chaos":
      return "Chaos";
    case "spicy":
      return "Spicy";
  }
}

/** Parse a card's spice safely, falling back to `chaos`. */
export function doOrDrinkSpiceOf(value: unknown): DoOrDrinkSpice {
  const parsed = DoOrDrinkSpiceSchema.safeParse(value);
  return parsed.success ? parsed.data : "chaos";
}

/** Infer a built-in pack's spice tier from its id (null for custom packs). */
export function doOrDrinkSpiceForPackId(packId: string): DoOrDrinkSpice | null {
  if (packId === DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL) return "chill";
  if (packId === DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS) return "chaos";
  if (packId === DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY) return "spicy";
  if (packId === DOORDRINK_BUILTIN_PACK_ID_GLOBAL) return null;
  return null;
}

/**
 * Rewrite shot wording into clean Zero-Alcohol "pass penalty" wording.
 * The built-in packs always use SHOT language; this keeps the alternative
 * mode readable without duplicating all 190 cards.
 */
export function shotTextToPassText(text: string): string {
  return text
    .replace(/\b(\d+)\s+shots\b/gi, (_match, count: string) => `${count} pass penalties`)
    .replace(/\b(\d+)\s+shot\b/gi, (_match, count: string) => `${count} pass penalty`)
    .replace(/\bshots\b/gi, (match) => (match.charAt(0) === "S" ? "Passes" : "passes"))
    .replace(/\bshot\b/gi, (match) => (match.charAt(0) === "S" ? "Pass" : "pass"));
}

/** Display prompt for a card, honoring an explicit non-alcohol alternative. */
export function doOrDrinkCardPrompt(
  card: Pick<DoOrDrinkCard, "prompt" | "altNonAlcohol">,
  nonAlcoholMode: boolean,
): string {
  if (!nonAlcoholMode) return card.prompt;
  if (card.altNonAlcohol && card.altNonAlcohol.trim().length > 0) {
    return card.altNonAlcohol;
  }
  return shotTextToPassText(card.prompt);
}

/** Canonical card-language helpers (SHOTS by default, Passes in Zero-Alcohol). */
export function doOrDrinkTakeLabel(shots: number, nonAlcoholMode: boolean): string {
  if (nonAlcoholMode) {
    return `Take ${shots} Pass ${shots === 1 ? "Penalty" : "Penalties"}`;
  }
  return `Take ${shots} ${shots === 1 ? "Shot" : "Shots"}`;
}

export function doOrDrinkTookLabel(nonAlcoholMode: boolean): string {
  return nonAlcoholMode ? "Took a Pass" : "Took the Shot!";
}

export function doOrDrinkShotChampionLabel(nonAlcoholMode: boolean): string {
  return nonAlcoholMode ? "Most Passes Taken" : "Shot Champion";
}

export function doOrDrinkTotalCounterLabel(nonAlcoholMode: boolean): string {
  return nonAlcoholMode ? "Passes Taken" : "Shots Taken";
}

export function doOrDrinkUnitLabel(shots: number, nonAlcoholMode: boolean): string {
  if (nonAlcoholMode) return shots === 1 ? "pass" : "passes";
  return shots === 1 ? "shot" : "shots";
}

/** Viewer-specific projection input. */
export interface DoOrDrinkViewerIdentity {
  participantId: string | null;
  isCompeting: boolean;
  isAnyGm: boolean;
  isModerating: boolean;
}

/** Type-narrowing re-export helper for card items. */
export type DoOrDrinkCardItem = DoOrDrinkCard;

/** Viewer-specific podium summary chip text (avoids a fake #1 on 0-point games). */
export function doOrDrinkPodiumSelfLabel(
  entry: { rank: number; score: number },
  allZero: boolean,
): string {
  if (allZero) return "Pure Vibes — 0 pts on the board";
  return `You finished #${entry.rank} with ${entry.score} pts`;
}

/** Whether a Skip Card dispatch should fire for the given latched card id. */
export function doOrDrinkCanSkipCard(
  latchedCardId: string | null,
  currentCardId: string | undefined,
): boolean {
  if (latchedCardId === null) return true;
  return currentCardId !== undefined && latchedCardId !== currentCardId;
}

/** Validate raw pack items against the shared schema. */
export function parseDoOrDrinkCard(raw: unknown): DoOrDrinkCard | null {
  const parsed = DoOrDrinkCardSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
