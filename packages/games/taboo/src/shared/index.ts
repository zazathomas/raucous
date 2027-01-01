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

export const TABOO_GAME_ID = "taboo" as const;

export const TABOO_MANIFEST: GameManifest = {
  id: "taboo",
  name: "Taboo",
  tagline: "Describe the word — don't slip on the forbidden list!",
  description:
    "Fast-paced team Taboo with live opposing-team Buzzer Police phones. Features the No Talk Am! (Naija) edition by default, plus Global Party and custom regional packs.",
  icon: "ban",
  accentColor: "#E05A3A",
  minPlayers: 4,
  maxPlayers: 24,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
  rules: [
    "Describe the word without saying any forbidden word on the card.",
    "Got It scores +1, a Taboo buzz costs −1, and passes stay within your limit.",
    "Most points after every team takes its turns wins the crown.",
  ],
};

/* -------------------------------------------------------------------------- */
/* Built-in pack identifiers & tuning options                                 */
/* -------------------------------------------------------------------------- */

export const TABOO_BUILTIN_PACK_IDS = [
  "builtin-taboo-lagos",
  "builtin-taboo-food",
  "builtin-taboo-culture",
  "builtin-taboo-global",
] as const;

export const TABOO_DEFAULT_PACK_IDS: readonly string[] = [
  "builtin-taboo-lagos",
  "builtin-taboo-food",
  "builtin-taboo-culture",
];

export const TABOO_TEAM_COUNT_OPTIONS = [2, 3, 4] as const;
export const TABOO_TURN_SECONDS_OPTIONS = [45, 60, 75, 90] as const;
export const TABOO_ROUNDS_PER_TEAM_OPTIONS = [1, 2, 3, 4] as const;
export const TABOO_PENALTY_OPTIONS = [0, 1] as const;

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

export const TabooConfigSchema = z.object({
  packIds: z.array(z.string()).default([...TABOO_DEFAULT_PACK_IDS]),
  /** Sync teams from room-wide teams instead of configuring per-game teams. */
  useRoomTeams: z.boolean().default(true),
  teamCount: z.number().int().min(2).max(4).default(2),
  teamNames: z.array(z.string().min(1).max(28)).optional(),
  teamAssignments: z.record(z.string(), z.string()).optional(),
  turnSeconds: z.number().int().min(45).max(90).default(60),
  roundsPerTeam: z.number().int().min(1).max(4).default(2),
  tabooPenalty: z.union([z.literal(0), z.literal(1)]).default(1),
  /** 0–5 passes allowed per turn, or -1 for unlimited. */
  passLimit: z.number().int().min(-1).max(5).default(3),
});
export type TabooConfig = z.infer<typeof TabooConfigSchema>;

export const DEFAULT_TABOO_CONFIG: TabooConfig = {
  packIds: [...TABOO_DEFAULT_PACK_IDS],
  useRoomTeams: true,
  teamCount: 2,
  turnSeconds: 60,
  roundsPerTeam: 2,
  tabooPenalty: 1,
  passLimit: 3,
};

/* -------------------------------------------------------------------------- */
/* Actions                                                                    */
/* -------------------------------------------------------------------------- */

export const TabooPhaseSchema = z.enum([
  "intro",
  "handoff",
  "turn",
  "turn_summary",
  "final_podium",
]);
export type TabooPhase = z.infer<typeof TabooPhaseSchema>;

export const TabooActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start_game"), expectedPhase: TabooPhaseSchema.optional() }),
  z.object({ type: z.literal("start_turn"), expectedPhase: TabooPhaseSchema.optional() }),
  z.object({
    type: z.literal("got_it"),
    expectedCardSequence: z.number().int().min(0).optional(),
    expectedCardId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("buzz_taboo"),
    expectedCardSequence: z.number().int().min(0).optional(),
    expectedCardId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal("pass"),
    expectedCardSequence: z.number().int().min(0).optional(),
    expectedCardId: z.string().min(1).optional(),
  }),
  z.object({ type: z.literal("pause_timer") }),
  z.object({ type: z.literal("resume_timer") }),
  z.object({ type: z.literal("end_turn"), expectedPhase: TabooPhaseSchema.optional() }),
  z.object({
    type: z.literal("next_turn"),
    expectedPhase: TabooPhaseSchema.optional(),
    expectedTurnIndex: z.number().int().min(0).optional(),
  }),
  z.object({ type: z.literal("end_game") }),
  z.object({ type: z.literal("gm_shuffle_teams") }),
  z.object({
    type: z.literal("gm_assign_team"),
    participantId: z.string().min(1),
    teamId: z.string().min(1),
  }),
]);
export type TabooAction = z.infer<typeof TabooActionSchema>;

/* -------------------------------------------------------------------------- */
/* View types                                                                 */
/* -------------------------------------------------------------------------- */

export type TabooViewerRole =
  | "clue_giver"
  | "buzzer_police"
  | "guesser"
  | "moderator"
  | "stage";

export type TabooCardOutcome = "got_it" | "taboo" | "passed";

export interface TabooCardView {
  id: string;
  word: string;
  forbidden: string[];
  category: string;
  difficulty: Difficulty;
}

export interface TabooTeamPublic {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastTurnDelta: number;
}

export interface TabooPlayerPublic {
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

export interface TabooClueGiverPublic {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

export interface TabooTurnCardRecordPublic {
  cardId: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  outcome: TabooCardOutcome;
  buzzedByParticipantId?: string;
  buzzedByName?: string;
  pointsDelta: number;
}

export interface TabooLastBuzzPublic {
  buzzerId: string;
  buzzerName: string;
  at: number;
}

export interface TabooPodiumHighlight {
  label: string;
  value: string;
}

export interface TabooPodiumView {
  winnerLabel: string;
  summary: string;
  highlights: TabooPodiumHighlight[];
}

export interface TabooView {
  phase: TabooPhase;
  viewerRole: TabooViewerRole;
  config: TabooConfig;
  packTitles: string[];
  /** 1-indexed round currently being played (or recapped). */
  roundNumber: number;
  totalRounds: number;
  /** Zero-based index into the scheduled turn queue (used to guard stale advances). */
  turnIndex: number;
  /** 1-indexed turn currently being played (or recapped). */
  turnNumber: number;
  totalTurns: number;
  /** True when at least one upcoming scheduled turn still has a competing team. */
  hasNextPlayableTurn: boolean;
  paused: boolean;

  teams: TabooTeamPublic[];
  players: TabooPlayerPublic[];
  currentTeamId: string | null;
  currentTeamName: string | null;
  currentTeamColor: string | null;
  activeClueGiver: TabooClueGiverPublic | null;
  isCurrentClueGiver: boolean;

  /**
   * STRICTLY null unless phase === "turn" and the viewer is the clue-giver,
   * an opposing-team buzzer police player, or a moderating GM.
   * Never leaks to the clue-giver's own teammates or the Big Screen.
   */
  currentCard: TabooCardView | null;

  /**
   * Monotonically increasing non-secret counter, bumped every time a card is
   * drawn or resolved so stale in-flight actions can be rejected safely.
   */
  cardSequence: number;

  turnGotItCount: number;
  turnTabooCount: number;
  turnPassedCount: number;
  passesUsed: number;
  /** null means unlimited passes. */
  passesRemaining: number | null;
  canPass: boolean;
  canBuzzTaboo: boolean;
  canAwardGotIt: boolean;
  canStartTurn: boolean;

  /**
   * Full card recap: public during `turn_summary`; only clue-giver and
   * moderating GM during `turn`; always empty otherwise.
   */
  turnHistory: TabooTurnCardRecordPublic[];
  lastBuzz: TabooLastBuzzPublic | null;

  myTeamId: string | null;
  myTeamName: string | null;
  myTeamColor: string | null;
  isCompeting: boolean;
  isModerating: boolean;
  canActAsGm: boolean;

  podium: TabooPodiumView | null;
  totalGotIt: number;
  totalTaboo: number;
  totalPassed: number;
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

/** Human label for a difficulty level. */
export function tabooDifficultyLabel(difficulty: Difficulty): string {
  switch (difficulty) {
    case "easy":
      return "Easy";
    case "medium":
      return "Medium";
    case "hard":
      return "Hard";
  }
}

/** Count the turn's resolved cards by outcome. */
export function summarizeTurnCards(
  history: readonly Pick<TabooTurnCardRecordPublic, "outcome">[],
): { gotIt: number; taboo: number; passed: number } {
  let gotIt = 0;
  let taboo = 0;
  let passed = 0;
  for (const record of history) {
    if (record.outcome === "got_it") gotIt += 1;
    else if (record.outcome === "taboo") taboo += 1;
    else passed += 1;
  }
  return { gotIt, taboo, passed };
}

/** Human label for a card outcome. */
export function tabooOutcomeLabel(outcome: TabooCardOutcome): string {
  switch (outcome) {
    case "got_it":
      return "Got It";
    case "taboo":
      return "Taboo Buzzed";
    case "passed":
      return "Passed";
  }
}
