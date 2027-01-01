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

export const CHARADES_GAME_ID = "charades" as const;

export const CHARADES_MANIFEST: GameManifest = {
  id: "charades",
  name: "Charades",
  tagline: "Act it out — no words, all chaos",
  description:
    "High-energy team or free-for-all charades with private actor prompts, live timers, and instant turn recaps.",
  icon: "drama",
  accentColor: "#2D7A5E",
  minPlayers: 2,
  maxPlayers: 30,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Act it out — no words, no spelling, no mouthing the prompt.",
    "Guessers shout the answer; every guess scores and skips burn your passes.",
    "Team with the most points when the turns run out wins.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in deck identifiers                                                  */
/* -------------------------------------------------------------------------- */

export const CHARADES_BUILTIN_PACK_IDS = [
  "builtin-charades-naija",
  "builtin-charades-movies",
  "builtin-charades-actions",
  "builtin-charades-animals",
  "builtin-charades-icons",
  "builtin-charades-party",
] as const;

export const CHARADES_DEFAULT_PACK_IDS: readonly string[] = [
  "builtin-charades-naija",
  "builtin-charades-movies",
  "builtin-charades-actions",
];

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const CharadesModeSchema = z.enum(["teams", "solo"]);
export type CharadesMode = z.infer<typeof CharadesModeSchema>;

export const CharadesDifficultyFilterSchema = z.enum(["all", "easy", "medium", "hard"]);
export type CharadesDifficultyFilter = z.infer<typeof CharadesDifficultyFilterSchema>;

export const CharadesConfigSchema = z.object({
  packIds: z.array(z.string()).default([
    "builtin-charades-naija",
    "builtin-charades-movies",
    "builtin-charades-actions",
  ]),
  mode: CharadesModeSchema.default("teams"),
  /** Sync teams from room-wide teams instead of configuring per-game teams. */
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string().min(1).max(28)).optional(),
  teamAssignments: z.record(z.string(), z.string()).optional(),
  turnDurationSec: z.number().int().min(20).max(180).default(60),
  turnsPerPlayer: z.number().int().min(1).max(5).default(2),
  maxSkipsPerTurn: z.number().int().min(0).max(10).default(3),
  difficultyFilter: CharadesDifficultyFilterSchema.default("all"),
});
export type CharadesConfig = z.infer<typeof CharadesConfigSchema>;

export const DEFAULT_CHARADES_CONFIG: CharadesConfig = {
  packIds: [...CHARADES_DEFAULT_PACK_IDS],
  mode: "teams",
  useRoomTeams: true,
  teamCount: 2,
  turnDurationSec: 60,
  turnsPerPlayer: 2,
  maxSkipsPerTurn: 3,
  difficultyFilter: "all",
};

export const CHARADES_TURN_DURATION_OPTIONS = [30, 60, 90] as const;

/* -------------------------------------------------------------------------- */
/* Phases                                                                     */
/* -------------------------------------------------------------------------- */

export const CharadesPhaseSchema = z.enum([
  "ready",
  "acting",
  "turn_summary",
  "leaderboard",
  "podium",
]);
export type CharadesPhase = z.infer<typeof CharadesPhaseSchema>;

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const CharadesActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("actor_ready") }),
  z.object({
    type: z.literal("mark_got_it"),
    guesserId: z.string().optional(),
    expectedCardSequence: z.number().int().min(0).optional(),
    expectedPromptId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("mark_skip"),
    expectedCardSequence: z.number().int().min(0).optional(),
    expectedPromptId: z.string().min(1).optional(),
  }),
  z.object({ type: z.literal("gm_pause_toggle") }),
  z.object({ type: z.literal("gm_toggle_word_result"), wordIndex: z.number().int().min(0) }),
  z.object({ type: z.literal("gm_next"), expectedPhase: CharadesPhaseSchema.optional() }),
  z.object({
    type: z.literal("gm_show_leaderboard"),
    expectedPhase: CharadesPhaseSchema.optional(),
  }),
  z.object({ type: z.literal("gm_swap_actor"), participantId: z.string().min(1) }),
]);
export type CharadesAction = z.infer<typeof CharadesActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export interface CharadesTeamPublic {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastTurnDelta: number;
}

export interface TurnWordRecord {
  promptId: string;
  text: string;
  category: string;
  difficulty: Difficulty;
  status: "guessed" | "skipped";
  guesserId?: string;
  guesserName?: string;
}

export interface CharadesActorPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

export interface CharadesActivePromptPublic {
  id: string;
  text: string;
  category: string;
  difficulty: Difficulty;
  hint?: string;
}

export interface CharadesActivePromptMeta {
  category: string;
  difficulty: Difficulty;
}

export interface CharadesSoloGuesserOption {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
}

export interface CharadesPodiumHighlight {
  label: string;
  value: string;
}

export interface CharadesPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: CharadesPodiumHighlight[];
}

export interface CharadesView {
  phase: CharadesPhase;
  config: CharadesConfig;
  packTitles: string[];
  /** 1-indexed turn currently being played (or recapped). */
  turnNumber: number;
  totalTurns: number;
  /** Competing participants the GM can legally swap in as actor right now. */
  swapCandidateIds: string[];
  paused: boolean;
  teams: CharadesTeamPublic[];
  currentActor: CharadesActorPublic | null;
  isCurrentActor: boolean;
  /**
   * STRICTLY null unless phase === "acting" and the viewer is the current
   * actor or a moderating GM. Never leaks to guessers or the Big Screen.
   */
  activePrompt: CharadesActivePromptPublic | null;
  /** Safe non-secret metadata shown to guessers and the Big Screen while acting. */
  activePromptMeta: CharadesActivePromptMeta | null;
  /**
   * Monotonically increasing non-secret counter bumped every time a prompt is
   * drawn or cleared, so stale in-flight taps are ignored idempotently.
   */
  cardSequence: number;
  turnGuessedCount: number;
  turnSkippedCount: number;
  skipsRemaining: number;
  turnHistory: TurnWordRecord[];
  soloGuesserOptions: CharadesSoloGuesserOption[];
  podium: CharadesPodiumView | null;
  canActAsGm: boolean;
  isModerating: boolean;
  isCompeting: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a difficulty level. */
export function charadesDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case "easy":
      return "Easy";
    case "medium":
      return "Medium";
    case "hard":
      return "Hard";
  }
}

/** Truncate a turn's prompt list into a score breakdown for highlights. */
export function summarizeTurnHistory(history: readonly TurnWordRecord[]): {
  guessed: number;
  skipped: number;
} {
  let guessed = 0;
  let skipped = 0;
  for (const record of history) {
    if (record.status === "guessed") guessed += 1;
    else skipped += 1;
  }
  return { guessed, skipped };
}
