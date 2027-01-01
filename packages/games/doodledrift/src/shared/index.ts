import {
  TEAM_PRESETS,
  type AvatarColorId,
  type AvatarIconId,
  type GameManifest,
} from "@raucous/shared";
import { z } from "zod";

export { DoodleDriftPromptItemSchema, type DoodleDriftPromptItem } from "@raucous/shared";

/* -------------------------------------------------------------------------- */
/* Manifest & constants                                                       */
/* -------------------------------------------------------------------------- */

export const DOODLEDRIFT_GAME_ID = "doodledrift" as const;
export const DOODLEDRIFT_STEP_TIMER_ID = "doodledrift_step" as const;
export const DOODLEDRIFT_PREMIERE_TIMER_ID = "doodledrift_premiere" as const;

export const DOODLEDRIFT_SCORING = {
  IDENTIFY_CORRECT: 2,
  UPSTREAM_SURVIVED: 1,
  FAVORITE_CHAIN_BONUS: 1,
} as const;

export const DOODLE_MAX_STROKES = 48;
export const DOODLE_MAX_POINTS_PER_STROKE = 120;
export const DOODLE_MAX_TOTAL_COORDS = 3200;

export interface DoodlePaletteColor {
  readonly id: number;
  readonly name: string;
  readonly hex: string;
  readonly isEraser: boolean;
}

export const DOODLE_PALETTE = [
  { id: 0, name: "Ink", hex: "#1A1715", isEraser: false },
  { id: 1, name: "Terracotta", hex: "#D94F2B", isEraser: false },
  { id: 2, name: "Cobalt", hex: "#1F5AE0", isEraser: false },
  { id: 3, name: "Jade", hex: "#1A936F", isEraser: false },
  { id: 4, name: "Marigold", hex: "#E8A317", isEraser: false },
  { id: 5, name: "Berry", hex: "#B8297B", isEraser: false },
  { id: 6, name: "Sienna", hex: "#8C5230", isEraser: false },
  { id: 7, name: "Eraser", hex: "#FFFDF7", isEraser: true },
] as const satisfies readonly DoodlePaletteColor[];

export const DOODLE_BRUSH_WIDTHS = [10, 22, 40] as const;

export const DOODLEDRIFT_MANIFEST: GameManifest = {
  id: DOODLEDRIFT_GAME_ID,
  name: "Doodle Drift",
  tagline: "Sketch it, pass it blind, and watch it go hilariously off the rails!",
  description:
    "Simultaneous drawing-and-guessing telephone relay for phones and Big Screen TV. Sketch secret prompts, describe mystery doodles, redraw someone else's caption, and crack up at the live animated Premiere.",
  icon: "paintbrush",
  accentColor: "#D94F2B",
  minPlayers: 3,
  maxPlayers: 12,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Sketch your secret prompt on your phone — no letters or words allowed!",
    "Pass sketches blind: caption a mystery doodle, redraw a caption, then spot the original prompt.",
    "Watch the live Premiere reveal every chain beat-by-beat — score +2 to spot the original and +1 if your chain survives!",
  ],
};

/* -------------------------------------------------------------------------- */
/* Vector drawing schemas & helpers                                           */
/* -------------------------------------------------------------------------- */

export const DoodleColorIndexSchema = z.number().int().min(0).max(7);
export type DoodleColorIndex = z.infer<typeof DoodleColorIndexSchema>;

export const DoodleBrushSizeSchema = z.number().int().min(0).max(2);
export type DoodleBrushSize = z.infer<typeof DoodleBrushSizeSchema>;

export const DoodleStrokeSchema = z.object({
  c: DoodleColorIndexSchema,
  w: DoodleBrushSizeSchema,
  p: z
    .array(z.number().int().min(0).max(1000))
    .min(2)
    .max(DOODLE_MAX_POINTS_PER_STROKE * 2)
    .refine((arr) => arr.length % 2 === 0, "Flat coordinate array must have even length"),
});
export type DoodleStroke = z.infer<typeof DoodleStrokeSchema>;

export const DoodleDrawingSchema = z
  .object({
    strokes: z.array(DoodleStrokeSchema).max(DOODLE_MAX_STROKES),
  })
  .refine(
    (drawing) =>
      drawing.strokes.reduce((total, stroke) => total + stroke.p.length, 0) <=
      DOODLE_MAX_TOTAL_COORDS,
    "Drawing exceeds the maximum total coordinate budget.",
  );
export type DoodleDrawing = z.infer<typeof DoodleDrawingSchema>;

export const EMPTY_DOODLE_DRAWING: DoodleDrawing = { strokes: [] };

function formatCoord(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/**
 * Convert a flat [x0, y0, x1, y1, ...] coordinate array into a smooth SVG path
 * using quadratic midpoint Bezier curves. Single-point strokes emit a tiny
 * segment so `stroke-linecap="round"` renders a crisp dot.
 */
export function doodleStrokeToSvgPath(p: readonly number[]): string {
  const pointCount = Math.floor(p.length / 2);
  if (pointCount <= 0) {
    return "";
  }

  const x0 = p[0] ?? 0;
  const y0 = p[1] ?? 0;

  if (pointCount === 1) {
    return `M ${formatCoord(x0)} ${formatCoord(y0)} L ${formatCoord(x0 + 0.1)} ${formatCoord(y0)}`;
  }

  const lastIndex = (pointCount - 1) * 2;
  const xLast = p[lastIndex] ?? 0;
  const yLast = p[lastIndex + 1] ?? 0;

  if (pointCount === 2) {
    return `M ${formatCoord(x0)} ${formatCoord(y0)} L ${formatCoord(xLast)} ${formatCoord(yLast)}`;
  }

  const segments: string[] = [`M ${formatCoord(x0)} ${formatCoord(y0)}`];
  for (let i = 1; i < pointCount - 1; i += 1) {
    const cx = p[i * 2] ?? 0;
    const cy = p[i * 2 + 1] ?? 0;
    const nextX = p[(i + 1) * 2] ?? 0;
    const nextY = p[(i + 1) * 2 + 1] ?? 0;
    const midX = (cx + nextX) / 2;
    const midY = (cy + nextY) / 2;
    segments.push(
      `Q ${formatCoord(cx)} ${formatCoord(cy)} ${formatCoord(midX)} ${formatCoord(midY)}`,
    );
  }
  segments.push(`L ${formatCoord(xLast)} ${formatCoord(yLast)}`);
  return segments.join(" ");
}

/** Sum of all flat coordinate array lengths across every stroke. */
export function countDrawingCoords(drawing: DoodleDrawing): number {
  let total = 0;
  for (const stroke of drawing.strokes) {
    total += stroke.p.length;
  }
  return total;
}

/* -------------------------------------------------------------------------- */
/* Modes, config & phases                                                     */
/* -------------------------------------------------------------------------- */

export const DoodleDriftModeSchema = z.enum(["solo", "teams"]);
export type DoodleDriftMode = z.infer<typeof DoodleDriftModeSchema>;

export const DoodleDriftStepKindSchema = z.enum(["draw", "interpret", "redraw", "identify"]);
export type DoodleDriftStepKind = z.infer<typeof DoodleDriftStepKindSchema>;

export const DoodleDriftPhaseSchema = z.enum([
  "briefing",
  "draw",
  "interpret",
  "redraw",
  "identify",
  "premiere",
  "podium",
]);
export type DoodleDriftPhase = z.infer<typeof DoodleDriftPhaseSchema>;

export const DOODLEDRIFT_DEFAULT_TEAM_NAMES = TEAM_PRESETS.slice(0, 2).map(
  (preset) => preset.name,
);

export const DoodleDriftConfigSchema = z.object({
  mode: DoodleDriftModeSchema.default("solo"),
  drawSeconds: z.number().int().min(12).max(60).default(25),
  interpretSeconds: z.number().int().min(8).max(30).default(14),
  identifySeconds: z.number().int().min(6).max(25).default(12),
  premiereBeatSeconds: z.number().int().min(3).max(10).default(5),
  autoAdvancePremiere: z.boolean().default(true),
  packIds: z.array(z.string()).default([]),
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z
    .array(z.string().trim().min(1).max(32))
    .max(4)
    .default(DOODLEDRIFT_DEFAULT_TEAM_NAMES),
  teamAssignments: z
    .record(z.string(), z.union([z.string(), z.number().int().min(0).max(3)]))
    .default({}),
});
export type DoodleDriftConfig = z.infer<typeof DoodleDriftConfigSchema>;

export const DOODLEDRIFT_DEFAULT_CONFIG: DoodleDriftConfig = DoodleDriftConfigSchema.parse({});

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const DoodleDriftActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("gm_start") }),
  z.object({
    type: z.literal("submit_drawing"),
    drawing: DoodleDrawingSchema,
  }),
  z.object({
    type: z.literal("submit_caption"),
    caption: z.string().trim().min(1).max(100),
  }),
  z.object({
    type: z.literal("submit_guess"),
    choiceIndex: z.number().int().min(0).max(2),
  }),
  z.object({
    type: z.literal("vote_favorite"),
    chainId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_hide_entry"),
    chainId: z.string().min(1),
    entryIndex: z.number().int().min(0).max(5),
    hidden: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("gm_advance_step"),
    expectedStepIndex: z.number().int().min(0).max(5).optional(),
  }),
  z.object({
    type: z.literal("gm_next_beat"),
    expectedChainIndex: z.number().int().min(0).optional(),
    expectedBeat: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal("gm_next_chain"),
    expectedChainIndex: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("gm_skip_to_podium") }),
  z.object({ type: z.literal("gm_toggle_pause") }),
  z.object({ type: z.literal("gm_end_match") }),
  z.object({ type: z.literal("gm_rematch") }),
]);
export type DoodleDriftAction = z.infer<typeof DoodleDriftActionSchema>;

/* -------------------------------------------------------------------------- */
/* Projected view contracts                                                   */
/* -------------------------------------------------------------------------- */

export interface DoodleDriftPlayerSummary {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  isEliminated?: false;
  departed?: boolean;
  teamIndex: number | null;
  score: number;
  survivedCount: number;
  correctGuesses: number;
  favoriteVotesReceived: number;
  submittedCurrentStep: boolean;
}

export interface DoodleDriftTeamStanding {
  teamIndex: number;
  name: string;
  colorHex: string;
  memberIds: string[];
  rawPoints: number;
  score: number;
  chainsRecovered: number;
  chainsTotal: number;
}

export interface DoodleDriftDrawTask {
  kind: "draw";
  chainId: string;
  prompt: string;
  tag?: string;
  stepNumber: number;
  totalSteps: number;
  submitted: boolean;
  submittedDrawing: DoodleDrawing | null;
}

export interface DoodleDriftInterpretTask {
  kind: "interpret";
  chainId: string;
  drawing: DoodleDrawing;
  timedOutBlank: boolean;
  hiddenByMod: boolean;
  stepNumber: number;
  totalSteps: number;
  submitted: boolean;
  submittedCaption: string | null;
}

export interface DoodleDriftRedrawTask {
  kind: "redraw";
  chainId: string;
  caption: string;
  timedOutBlank: boolean;
  hiddenByMod: boolean;
  stepNumber: number;
  totalSteps: number;
  submitted: boolean;
  submittedDrawing: DoodleDrawing | null;
}

export interface DoodleDriftIdentifyTask {
  kind: "identify";
  chainId: string;
  drawing: DoodleDrawing;
  timedOutBlank: boolean;
  hiddenByMod: boolean;
  options: [string, string, string];
  stepNumber: number;
  totalSteps: number;
  submitted: boolean;
  selectedChoiceIndex: number | null;
}

export type DoodleDriftTask =
  | DoodleDriftDrawTask
  | DoodleDriftInterpretTask
  | DoodleDriftRedrawTask
  | DoodleDriftIdentifyTask;

export interface DoodleDriftChainEntryView {
  entryIndex: number;
  kind: "draw" | "interpret" | "redraw" | "identify";
  authorId: string;
  authorName: string;
  authorAvatarColor: AvatarColorId;
  authorAvatarIcon: AvatarIconId;
  drawing?: DoodleDrawing;
  caption?: string;
  guessText?: string;
  guessCorrect?: boolean;
  timedOut: boolean;
  hiddenByMod: boolean;
  durationMs?: number;
}

export interface DoodleDriftPremiereChain {
  chainId: string;
  chainNumber: number;
  totalChains: number;
  teamIndex: number | null;
  teamName: string | null;
  originalPrompt: string;
  tag?: string;
  ownerId: string;
  ownerName: string;
  options: [string, string, string];
  /** Only beats revealed so far (unrevealed entries are stripped in projectState). */
  entries: DoodleDriftChainEntryView[];
  /** Zero-based: 0 = original prompt, 1..entries.length = each entry in order. */
  revealedBeat: number;
  totalBeats: number;
  survived: boolean;
  identifyHidden?: boolean;
  identifierId: string | null;
  identifierName: string | null;
  finalGuessText: string | null;
  favoriteVoteCount: number;
  pointsAwarded: Record<string, number>;
}

/** Moderating GMs only: never populated for playing GMs, players, or stage. */
export interface DoodleDriftModEntryPreview {
  chainId: string;
  entryIndex: number;
  kind: "draw" | "interpret" | "redraw" | "identify";
  authorName: string;
  drawing?: DoodleDrawing;
  caption?: string;
  hiddenByMod: boolean;
}

export interface DoodleDriftAward {
  key: "mind_reader" | "chaos_agent" | "speed_sketcher" | "crowd_favorite";
  title: string;
  subtitle: string;
  winnerId: string;
  winnerName: string;
  stat: string;
}

export interface DoodleDriftPodiumChainRecap {
  chainId: string;
  chainNumber: number;
  teamIndex: number | null;
  originalPrompt: string;
  firstCaption: string | null;
  finalGuessText: string | null;
  survived: boolean;
  favoriteVoteCount: number;
  contributorNames: string[];
}

export interface DoodleDriftView {
  phase: DoodleDriftPhase;
  paused: boolean;
  mode: DoodleDriftMode;
  relaySteps: DoodleDriftStepKind[];
  /** Zero-based during active relay steps, -1 in briefing. */
  currentStepIndex: number;
  totalSteps: number;
  config: DoodleDriftConfig;
  players: DoodleDriftPlayerSummary[];
  teams: DoodleDriftTeamStanding[];
  submittedCount: number;
  expectedCount: number;
  activeTimerId: string | null;
  myPlayerId: string | null;
  isSpectator: boolean;
  /** Active player's current task during relay steps only; always null on stage & for moderating GMs. */
  myTask: DoodleDriftTask | null;
  /** Premiere phase only: one chain at a time. */
  premiere: DoodleDriftPremiereChain | null;
  myFavoriteChainId: string | null;
  /** Moderating GMs only; null for everyone else. */
  modPreviews: DoodleDriftModEntryPreview[] | null;
  podiumRecaps: DoodleDriftPodiumChainRecap[];
  featuredChain: DoodleDriftPremiereChain | null;
  awards: DoodleDriftAward[];
  winnerIds: string[];
  winningTeamIndex: number | null;
  rematchNumber: number;
  /** True when enough connected competing players are present to start a rematch. */
  canRematch: boolean;
}
