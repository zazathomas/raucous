import type {
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
  TransitionResult,
} from "@raucous/game-sdk";
import type { ContentPackFull, ContentPackMeta, TriviaQuestion } from "@raucous/shared";
import { TEAM_PRESETS, TriviaQuestionSchema } from "@raucous/shared";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_TRIVIA_CONFIG,
  TRIVIA_BUILTIN_SUBCATEGORIES,
  TRIVIA_MANIFEST,
  TriviaActionSchema,
  TriviaConfigSchema,
  computeTriviaBasePoints,
  computeTriviaStreakBonus,
  normalizeSubcategory,
  subcategoryKey,
  type TriviaAction,
  type TriviaConfig,
  type TriviaView,
} from "../shared";
import { QUESTION_TIMER_ID, triviaServerModule } from "../server/engine";
import { TRIVIA_BUILTIN_PACKS } from "../server/packs";
import type { TriviaState } from "../server/engine";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

function makeParticipant(overrides: Partial<GameParticipant> = {}): GameParticipant {
  return {
    id: "p1",
    nickname: "Ada",
    avatarColor: "terracotta",
    avatarIcon: "op_shade",
    isGm: false,
    gmMode: "playing",
    connected: true,
    clubProfileId: null,
    ...overrides,
  };
}

const questionMc: TriviaQuestion = {
  id: "q1",
  type: "multiple_choice",
  prompt: "What is 2 + 2?",
  options: ["3", "4", "5", "6"],
  correctIndex: 1,
  explanation: "Four, obviously.",
  category: "Maths",
  difficulty: "easy",
};

const questionTf: TriviaQuestion = {
  id: "q2",
  type: "true_false",
  prompt: "The sky is blue during a clear day.",
  correctBool: true,
  explanation: "Rayleigh scattering favours blue light.",
  difficulty: "medium",
};

const questionOpen: TriviaQuestion = {
  id: "q3",
  type: "open_text",
  prompt: "What is the capital of France?",
  acceptedAnswers: ["Paris"],
  explanation: "Paris has been the capital since 987.",
  difficulty: "medium",
};

const questionMc2: TriviaQuestion = {
  id: "q4",
  type: "multiple_choice",
  prompt: "Which planet is known as the Red Planet?",
  options: ["Mars", "Venus", "Jupiter", "Mercury"],
  correctIndex: 0,
  explanation: "Iron oxide dust gives Mars its colour.",
  difficulty: "easy",
  pointsMultiplier: 2,
};

function makePack(
  id: string,
  items: TriviaQuestion[],
  overrides: Partial<ContentPackFull<TriviaQuestion>> = {},
): ContentPackFull<TriviaQuestion> {
  return {
    id,
    gameId: "trivia",
    title: `Pack ${id}`,
    description: "Test pack",
    category: "Test",
    isBuiltin: false,
    itemCount: items.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 1,
    updatedAt: 1,
    items,
    ...overrides,
  };
}

const fixturePack = makePack("fixture", [questionMc, questionTf, questionOpen, questionMc2], {
  title: "Fixture Pack",
});

function metaOf(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  void _items;
  return { ...meta, itemCount: pack.items.length };
}

function makeContext(
  options: {
    participants?: GameParticipant[];
    packs?: ContentPackFull[];
    now?: number;
    random?: () => number;
  } = {},
): GameContext {
  const packs = options.packs ?? [fixturePack];
  return {
    roomId: "room-1",
    roomCode: "ABCD",
    now: options.now ?? 1_000,
    random: options.random ?? (() => 0.42),
    participants: options.participants ?? [makeParticipant()],
    packs: {
      getPack: (packId) => packs.find((pack) => pack.id === packId) ?? null,
      listPacks: (gameId) =>
        packs.filter((pack) => pack.gameId === gameId).map((pack) => metaOf(pack)),
    },
  };
}

function configWith(overrides: Partial<TriviaConfig> = {}): TriviaConfig {
  return {
    ...DEFAULT_TRIVIA_CONFIG,
    packIds: ["fixture"],
    subcategories: [],
    questionCount: 4,
    timePerQuestionSec: 20,
    scoringMode: "flat",
    streakBonus: true,
    autoAdvanceOnAllAnswered: false,
    shuffleQuestions: false,
    ...overrides,
  };
}

const modGm = makeParticipant({
  id: "gm",
  nickname: "Host",
  isGm: true,
  gmMode: "moderating",
  avatarColor: "plum",
  avatarIcon: "op_spark",
});
const playingGm = makeParticipant({
  id: "pgm",
  nickname: "Player Host",
  isGm: true,
  gmMode: "playing",
  avatarColor: "cobalt",
  avatarIcon: "op_nova",
});
const playerOne = makeParticipant({ id: "p1", nickname: "Ada", avatarColor: "terracotta", avatarIcon: "op_shade" });
const playerTwo = makeParticipant({ id: "p2", nickname: "Grace", avatarColor: "sage", avatarIcon: "op_scout" });

const gmActor: GameActor = { participantId: "gm", isGm: true, gmMode: "moderating" };
const playingGmActor: GameActor = { participantId: "pgm", isGm: true, gmMode: "playing" };
const p1Actor: GameActor = { participantId: "p1", isGm: false, gmMode: "playing" };
const p2Actor: GameActor = { participantId: "p2", isGm: false, gmMode: "playing" };

const playerViewer: StateViewer = {
  kind: "participant",
  participantId: "p1",
  isGm: false,
  gmMode: "playing",
};
const p2Viewer: StateViewer = {
  kind: "participant",
  participantId: "p2",
  isGm: false,
  gmMode: "playing",
};
const moderatingViewer: StateViewer = {
  kind: "participant",
  participantId: "gm",
  isGm: true,
  gmMode: "moderating",
};
const playingGmViewer: StateViewer = {
  kind: "participant",
  participantId: "pgm",
  isGm: true,
  gmMode: "playing",
};
const stageViewer: StateViewer = { kind: "stage" };

function act(
  ctx: GameContext,
  state: TriviaState,
  actor: GameActor,
  action: TriviaAction,
): TransitionResult<TriviaState> {
  return triviaServerModule.handleAction(ctx, state, actor, action);
}

function startGame(
  ctx: GameContext,
  config: TriviaConfig = configWith(),
): { state: TriviaState; ctx: GameContext } {
  const initial = triviaServerModule.createInitialState(ctx, config);
  expect(initial.error).toBeUndefined();
  const started = act(ctx, initial.state, gmActor, { type: "gm_next" });
  expect(started.error).toBeUndefined();
  expect(started.state.phase).toBe("question");
  return { state: started.state, ctx };
}

function seedRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/* Manifest, config & action schemas                                          */
/* -------------------------------------------------------------------------- */

describe("trivia manifest", () => {
  it("matches the Phase 2 manifest contract", () => {
    expect(TRIVIA_MANIFEST).toEqual({
      id: "trivia",
      name: "Trivia",
      tagline: "Fast wits, live reveals & streak bonuses",
      description:
        "Quiz your club with curated or custom packs across multiple choice, true/false, and open-text rounds.",
      icon: "brain",
      accentColor: "#E05A3A",
      minPlayers: 1,
      maxPlayers: 30,
      supportsLeaderboard: true,
      supportsTeams: true,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Answer fast — quick correct picks earn up to 1,000 pts.",
        "Get 2+ right in a row to stack streak bonuses up to +300.",
        "Host reveals the answer; highest total after the last question wins.",
      ],
    });
    expect(triviaServerModule.manifest).toBe(TRIVIA_MANIFEST);
  });
});

describe("TriviaConfigSchema", () => {
  it("fills in the documented defaults", () => {
    const parsed = TriviaConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: [],
      subcategories: [],
      questionCount: 10,
      timePerQuestionSec: 20,
      scoringMode: "speed",
      streakBonus: true,
      autoAdvanceOnAllAnswered: true,
      shuffleQuestions: true,
      mode: "solo",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: [],
      teamAssignments: {},
    });
    expect(DEFAULT_TRIVIA_CONFIG).toEqual({ ...parsed, subcategories: ["General Knowledge"] });
  });

  it("does not mix General Knowledge into a partial config that names packs", () => {
    const parsed = TriviaConfigSchema.parse({ packIds: ["custom"] });
    expect(parsed.packIds).toEqual(["custom"]);
    expect(parsed.subcategories).toEqual([]);
  });

  it("enforces bounds and enum values", () => {
    expect(TriviaConfigSchema.safeParse({ questionCount: 0 }).success).toBe(false);
    expect(TriviaConfigSchema.safeParse({ questionCount: 51 }).success).toBe(false);
    expect(TriviaConfigSchema.safeParse({ timePerQuestionSec: 4 }).success).toBe(false);
    expect(TriviaConfigSchema.safeParse({ timePerQuestionSec: 121 }).success).toBe(false);
    expect(TriviaConfigSchema.safeParse({ scoringMode: "chaos" }).success).toBe(false);
    expect(
      TriviaConfigSchema.safeParse({ questionCount: 50, timePerQuestionSec: 120 }).success,
    ).toBe(true);
  });
});

describe("TriviaActionSchema", () => {
  it("accepts every action variant", () => {
    const actions = [
      { type: "submit_answer", optionIndex: 1 },
      { type: "submit_answer", boolValue: true },
      { type: "submit_answer", textAnswer: "Paris" },
      { type: "gm_next" },
      { type: "gm_next", expectedPhase: "reveal" },
      { type: "gm_show_leaderboard" },
      { type: "gm_show_leaderboard", expectedPhase: "reveal" },
      { type: "gm_pause_toggle" },
      { type: "gm_skip_question" },
      { type: "gm_skip_question", expectedQuestionIndex: 0 },
      { type: "gm_override_answer", participantId: "p1", isCorrect: true },
    ];
    for (const action of actions) {
      expect(TriviaActionSchema.safeParse(action).success).toBe(true);
    }
  });

  it("rejects malformed actions", () => {
    expect(TriviaActionSchema.safeParse({ type: "gm_dance" }).success).toBe(false);
    expect(TriviaActionSchema.safeParse({ type: "submit_answer", optionIndex: 1.5 }).success).toBe(
      false,
    );
    expect(TriviaActionSchema.safeParse({ type: "gm_override_answer", participantId: "p1" }).success).toBe(
      false,
    );
    expect(
      TriviaActionSchema.safeParse({ type: "gm_skip_question", expectedQuestionIndex: -1 }).success,
    ).toBe(false);
    expect(
      TriviaActionSchema.safeParse({ type: "gm_skip_question", expectedQuestionIndex: 1.5 }).success,
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Scoring helpers                                                            */
/* -------------------------------------------------------------------------- */

describe("trivia scoring helpers", () => {
  it("computes flat base points with multiplier", () => {
    expect(computeTriviaBasePoints("flat", 1, 0.2)).toEqual({ basePoints: 1000, speedBonus: 0 });
    expect(computeTriviaBasePoints("flat", 2, 0.9)).toEqual({ basePoints: 2000, speedBonus: 0 });
  });

  it("computes speed base points and the speed bonus portion", () => {
    expect(computeTriviaBasePoints("speed", 1, 1)).toEqual({ basePoints: 1000, speedBonus: 500 });
    expect(computeTriviaBasePoints("speed", 1, 0.5)).toEqual({ basePoints: 750, speedBonus: 250 });
    expect(computeTriviaBasePoints("speed", 1, 0)).toEqual({ basePoints: 500, speedBonus: 0 });
    expect(computeTriviaBasePoints("speed", 2, 0.5)).toEqual({ basePoints: 1500, speedBonus: 500 });
  });

  it("clamps ratios and guards invalid multipliers", () => {
    expect(computeTriviaBasePoints("speed", 1, 5)).toEqual({ basePoints: 1000, speedBonus: 500 });
    expect(computeTriviaBasePoints("speed", 1, -3)).toEqual({ basePoints: 500, speedBonus: 0 });
    expect(computeTriviaBasePoints("speed", 0, 0.5)).toEqual({ basePoints: 750, speedBonus: 250 });
  });

  it("computes streak bonuses with a 300 point cap", () => {
    expect(computeTriviaStreakBonus(0, true)).toBe(0);
    expect(computeTriviaStreakBonus(1, true)).toBe(0);
    expect(computeTriviaStreakBonus(2, true)).toBe(100);
    expect(computeTriviaStreakBonus(3, true)).toBe(200);
    expect(computeTriviaStreakBonus(4, true)).toBe(300);
    expect(computeTriviaStreakBonus(9, true)).toBe(300);
    expect(computeTriviaStreakBonus(5, false)).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Built-in packs                                                             */
/* -------------------------------------------------------------------------- */

describe("subcategory helpers", () => {
  it("exposes the seven built-in subcategories in display order", () => {
    expect(TRIVIA_BUILTIN_SUBCATEGORIES).toEqual([
      "Nigerian Trivia",
      "Movies & TV",
      "Occupations & Careers",
      "General Knowledge",
      "Science & Tech",
      "World & Food",
      "Music & Sports",
    ]);
  });

  it("normalizes whitespace and defaults blank names to General Knowledge", () => {
    expect(normalizeSubcategory("  Nigerian   Trivia ")).toBe("Nigerian Trivia");
    expect(normalizeSubcategory("\tMovies &\nTV")).toBe("Movies & TV");
    expect(normalizeSubcategory("   ")).toBe("General Knowledge");
    expect(normalizeSubcategory("")).toBe("General Knowledge");
  });

  it("builds case-insensitive keys", () => {
    expect(subcategoryKey(" Movies & TV ")).toBe("movies & tv");
    expect(subcategoryKey("NIGERIAN TRIVIA")).toBe("nigerian trivia");
    expect(subcategoryKey("   ")).toBe("general knowledge");
  });
});

describe("TRIVIA_BUILTIN_PACKS", () => {
  it("ships nine curated packs with the new subcategories first", () => {
    expect(TRIVIA_BUILTIN_PACKS).toHaveLength(9);
    expect(TRIVIA_BUILTIN_PACKS.map((pack) => pack.id)).toEqual([
      "builtin-trivia-nigeria",
      "builtin-trivia-naira-history",
      "builtin-trivia-naija-pop",
      "builtin-trivia-movies",
      "builtin-trivia-occupations",
      "builtin-trivia-general",
      "builtin-trivia-science",
      "builtin-trivia-world",
      "builtin-trivia-music-sports",
    ]);
    expect(TRIVIA_BUILTIN_PACKS.map((pack) => pack.title)).toEqual([
      "Naija & Beyond",
      "Naira, Leaders & Heritage",
      "Naija Pop, Afrobeats & Culture",
      "Silver Screen & Pop",
      "Tools of the Trade",
      "Clubhouse Classics",
      "Weird Science & Tech",
      "Atlas & Appetite",
      "Anthems & Arenas",
    ]);
    expect(TRIVIA_BUILTIN_PACKS.map((pack) => pack.category)).toEqual([
      "Nigerian Trivia",
      "Nigerian Trivia",
      "Nigerian Trivia",
      "Movies & TV",
      "Occupations & Careers",
      "General Knowledge",
      "Science & Tech",
      "World & Food",
      "Music & Sports",
    ]);
    expect(TRIVIA_BUILTIN_PACKS.map((pack) => pack.itemCount)).toEqual([
      35, 33, 35, 35, 33, 30, 30, 30, 30,
    ]);

    const allIds = new Set<string>();
    let total = 0;
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("trivia");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(pack.itemCount);
      expect(pack.description.length).toBeGreaterThan(0);
      expect(pack.category.length).toBeGreaterThan(0);

      const trueFalseCount = pack.items.filter((item) => item.type === "true_false").length;
      const openTextCount = pack.items.filter((item) => item.type === "open_text").length;
      expect(trueFalseCount).toBeGreaterThanOrEqual(3);
      expect(openTextCount).toBeGreaterThanOrEqual(3);

      for (const item of pack.items) {
        total += 1;
        expect(allIds.has(item.id)).toBe(false);
        allIds.add(item.id);
        expect(item.prompt.length).toBeGreaterThan(0);
        expect(item.explanation && item.explanation.length > 0).toBe(true);
        expect(["easy", "medium", "hard"]).toContain(item.difficulty);

        if (item.type === "multiple_choice") {
          expect(Array.isArray(item.options)).toBe(true);
          expect((item.options ?? []).length).toBeGreaterThanOrEqual(2);
          expect(Number.isInteger(item.correctIndex)).toBe(true);
          expect(item.correctIndex).toBeGreaterThanOrEqual(0);
          expect(item.correctIndex).toBeLessThan((item.options ?? []).length);
        } else if (item.type === "true_false") {
          expect(typeof item.correctBool).toBe("boolean");
        } else {
          expect(Array.isArray(item.acceptedAnswers)).toBe(true);
          expect((item.acceptedAnswers ?? []).length).toBeGreaterThan(0);
        }
      }
    }
    expect(total).toBe(291);
    expect(allIds.size).toBe(291);
  });

  it("grows the Nigerian, Movies and Occupations packs into deep decks", () => {
    const byId = new Map(TRIVIA_BUILTIN_PACKS.map((pack) => [pack.id, pack]));
    const nigeria = byId.get("builtin-trivia-nigeria");
    const movies = byId.get("builtin-trivia-movies");
    const occupations = byId.get("builtin-trivia-occupations");
    expect(nigeria?.items).toHaveLength(35);
    expect(movies?.items).toHaveLength(35);
    expect(occupations?.items).toHaveLength(33);
    expect(nigeria?.items.every((item) => item.id.startsWith("nigeria-"))).toBe(true);
    expect(occupations?.items.every((item) => item.id.startsWith("occupations-"))).toBe(true);
    expect(movies?.items.some((item) => item.category === "Nollywood")).toBe(true);
    expect(movies?.items.some((item) => item.category === "Anime")).toBe(true);
    expect(movies?.items.some((item) => item.category === "UK TV")).toBe(true);
    expect(movies?.items.some((item) => item.category === "Oscars")).toBe(true);
  });

  it("builds three Nigerian Trivia packs totalling 103 unique, duplicate-free questions", () => {
    const nigerianPacks = TRIVIA_BUILTIN_PACKS.filter(
      (pack) => pack.category === "Nigerian Trivia",
    );
    expect(nigerianPacks.map((pack) => pack.id)).toEqual([
      "builtin-trivia-nigeria",
      "builtin-trivia-naira-history",
      "builtin-trivia-naija-pop",
    ]);
    expect(nigerianPacks.map((pack) => pack.title)).toEqual([
      "Naija & Beyond",
      "Naira, Leaders & Heritage",
      "Naija Pop, Afrobeats & Culture",
    ]);
    expect(nigerianPacks.map((pack) => pack.items.length)).toEqual([35, 33, 35]);

    const allItems = nigerianPacks.flatMap((pack) => pack.items);
    expect(allItems).toHaveLength(103);
    expect(new Set(allItems.map((item) => item.id)).size).toBe(103);

    const normalize = (prompt: string) =>
      prompt
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    expect(new Set(allItems.map((item) => normalize(item.prompt))).size).toBe(103);

    // Every Nigerian pack keeps a healthy mix of question types.
    for (const pack of nigerianPacks) {
      const types = pack.items.map((item) => item.type);
      expect(types.filter((type) => type === "multiple_choice").length).toBeGreaterThanOrEqual(18);
      expect(types.filter((type) => type === "true_false").length).toBeGreaterThanOrEqual(6);
      expect(types.filter((type) => type === "open_text").length).toBeGreaterThanOrEqual(6);
    }
    const allTypes = allItems.map((item) => item.type);
    expect(allTypes.filter((type) => type === "multiple_choice").length).toBeGreaterThanOrEqual(55);
    expect(allTypes.filter((type) => type === "true_false").length).toBeGreaterThanOrEqual(18);
    expect(allTypes.filter((type) => type === "open_text").length).toBeGreaterThanOrEqual(18);

    const nairaPack = nigerianPacks.find((pack) => pack.id === "builtin-trivia-naira-history");
    expect(nairaPack?.items.every((item) => item.id.startsWith("naira-"))).toBe(true);
    expect(nairaPack?.items.some((item) => item.category === "Naira Banknotes")).toBe(true);
    expect(nairaPack?.items.some((item) => item.category === "UNESCO Heritage")).toBe(true);

    const popPack = nigerianPacks.find((pack) => pack.id === "builtin-trivia-naija-pop");
    expect(popPack?.items.every((item) => item.id.startsWith("naijapop-"))).toBe(true);
    expect(popPack?.items.some((item) => item.category === "Afrobeats")).toBe(true);
    expect(popPack?.items.some((item) => item.category === "Nollywood")).toBe(true);
    expect(popPack?.items.some((item) => item.category === "Naija Slang")).toBe(true);
    expect(popPack?.items.some((item) => item.category === "Nigerian Cuisine")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Cross-pack uniqueness & schema integrity                                   */
/* -------------------------------------------------------------------------- */

const EXPECTED_BUILTIN_PACK_SIZES: ReadonlyArray<[string, number]> = [
  ["builtin-trivia-nigeria", 35],
  ["builtin-trivia-naira-history", 33],
  ["builtin-trivia-naija-pop", 35],
  ["builtin-trivia-movies", 35],
  ["builtin-trivia-occupations", 33],
  ["builtin-trivia-general", 30],
  ["builtin-trivia-science", 30],
  ["builtin-trivia-world", 30],
  ["builtin-trivia-music-sports", 30],
];

function normalizePrompt(prompt: string): string {
  return prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

describe("built-in pack integrity", () => {
  it("matches the expected question count for every built-in pack", () => {
    expect(TRIVIA_BUILTIN_PACKS.map((pack) => [pack.id, pack.items.length])).toEqual(
      EXPECTED_BUILTIN_PACK_SIZES,
    );
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(30);
    }
    expect(TRIVIA_BUILTIN_PACKS.reduce((sum, pack) => sum + pack.items.length, 0)).toBe(291);
  });

  it("has unique question IDs across all nine packs", () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const owner = seen.get(item.id);
        if (owner) {
          duplicates.push(`${item.id} in ${owner} and ${pack.id}`);
        }
        seen.set(item.id, pack.id);
      }
    }
    expect(duplicates).toEqual([]);
    expect(seen.size).toBe(291);
  });

  it("has unique normalized prompts across all nine packs", () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const key = normalizePrompt(item.prompt);
        expect(key.length).toBeGreaterThan(0);
        const owner = seen.get(key);
        if (owner) {
          duplicates.push(`${item.id} duplicates ${owner}: “${item.prompt}”`);
        }
        seen.set(key, item.id);
      }
    }
    expect(duplicates).toEqual([]);
    expect(seen.size).toBe(291);
  });

  it("gives every built-in question valid schema shape, options, answers and explanations", () => {
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const parsed = TriviaQuestionSchema.safeParse(item);
        expect(parsed.success, `${item.id} fails TriviaQuestionSchema`).toBe(true);
        expect(item.prompt.trim().length).toBeGreaterThan(0);
        expect(item.explanation?.trim().length ?? 0).toBeGreaterThan(0);
        expect(item.category?.trim().length ?? 0).toBeGreaterThan(0);
        expect(["easy", "medium", "hard"]).toContain(item.difficulty);
        if (item.pointsMultiplier !== undefined) {
          expect(item.pointsMultiplier).toBeGreaterThan(0);
        }

        if (item.type === "multiple_choice") {
          const options = item.options ?? [];
          expect(options.length, `${item.id} must offer four options`).toBe(4);
          for (const option of options) {
            expect(option.trim().length).toBeGreaterThan(0);
          }
          const lowered = options.map((option) => option.trim().toLowerCase());
          expect(new Set(lowered).size, `${item.id} has duplicate options`).toBe(options.length);
          expect(Number.isInteger(item.correctIndex)).toBe(true);
          expect(item.correctIndex).toBeGreaterThanOrEqual(0);
          expect(item.correctIndex).toBeLessThan(options.length);
          expect(item.correctBool).toBeUndefined();
          expect(item.acceptedAnswers).toBeUndefined();
        } else if (item.type === "true_false") {
          expect(typeof item.correctBool).toBe("boolean");
          expect(item.options).toBeUndefined();
          expect(item.correctIndex).toBeUndefined();
          expect(item.acceptedAnswers).toBeUndefined();
        } else {
          const accepted = item.acceptedAnswers ?? [];
          expect(accepted.length, `${item.id} needs accepted answers`).toBeGreaterThan(0);
          for (const answer of accepted) {
            expect(answer.trim().length).toBeGreaterThan(0);
          }
          expect(item.options).toBeUndefined();
          expect(item.correctIndex).toBeUndefined();
          expect(item.correctBool).toBeUndefined();
        }
      }
    }
  });

  it("keeps every pack diverse in question type and difficulty", () => {
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      const types = pack.items.map((item) => item.type);
      const difficulties = pack.items.map((item) => item.difficulty);
      expect(types.filter((type) => type === "multiple_choice").length).toBeGreaterThanOrEqual(16);
      expect(types.filter((type) => type === "true_false").length).toBeGreaterThanOrEqual(5);
      expect(types.filter((type) => type === "open_text").length).toBeGreaterThanOrEqual(5);
      for (const difficulty of ["easy", "medium", "hard"] as const) {
        expect(
          difficulties.filter((value) => value === difficulty).length,
          `${pack.id} is missing ${difficulty} questions`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("prefixes every question ID with its pack's slug", () => {
    const expectedPrefixes: Record<string, string> = {
      "builtin-trivia-nigeria": "nigeria-",
      "builtin-trivia-naira-history": "naira-",
      "builtin-trivia-naija-pop": "naijapop-",
      "builtin-trivia-movies": "movies-",
      "builtin-trivia-occupations": "occupations-",
      "builtin-trivia-general": "general-",
      "builtin-trivia-science": "science-",
      "builtin-trivia-world": "world-",
      "builtin-trivia-music-sports": "sports-",
    };
    for (const pack of TRIVIA_BUILTIN_PACKS) {
      const prefix = expectedPrefixes[pack.id];
      expect(prefix, `no prefix mapping for ${pack.id}`).toBeDefined();
      for (const item of pack.items) {
        expect(item.id.startsWith(prefix ?? ""), `${item.id} breaks pack prefix`).toBe(true);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Initial state & question pool                                              */
/* -------------------------------------------------------------------------- */

describe("createInitialState", () => {
  it("starts in intro with the configured pack questions and competing players", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const result = triviaServerModule.createInitialState(ctx, configWith({ questionCount: 3 }));
    expect(result.error).toBeUndefined();
    expect(result.effects).toBeUndefined();
    const state = result.state;
    expect(state.phase).toBe("intro");
    expect(state.questionIndex).toBe(0);
    expect(state.questions).toHaveLength(3);
    expect(state.packTitles).toEqual(["Fixture Pack"]);
    expect(Object.keys(state.players).sort()).toEqual(["p1", "p2"]);
    expect(state.players["p1"]?.score).toBe(0);

    const view = triviaServerModule.projectState(state, playerViewer);
    expect(view.phase).toBe("intro");
    expect(view.totalQuestions).toBe(3);
    expect(view.totalCompeting).toBe(2);
    expect(view.currentQuestion).toBeNull();
    expect(view.canActAsGm).toBe(false);
    expect(view.isCompeting).toBe(true);
    expect(view.isModerating).toBe(false);
  });

  it("parses partial config objects through schema defaults", () => {
    const ctx = makeContext();
    const result = triviaServerModule.createInitialState(ctx, {
      ...configWith({ questionCount: 2 }),
      streakBonus: undefined as unknown as boolean,
    });
    expect(result.state.config.streakBonus).toBe(true);
    expect(result.state.config.questionCount).toBe(2);
  });

  it("falls back to the first built-in pack when no pack resolves", () => {
    const ctx = makeContext({ packs: [] });
    const result = triviaServerModule.createInitialState(ctx, configWith({ questionCount: 10 }));
    expect(result.state.questions).toHaveLength(10);
    expect(result.state.packTitles).toEqual(["Clubhouse Classics"]);
    expect(result.state.selectedSubcategories).toEqual(["General Knowledge"]);
    const generalPack = TRIVIA_BUILTIN_PACKS.find((pack) => pack.id === "builtin-trivia-general");
    expect(
      result.state.questions.every((q) => generalPack?.items.some((b) => b.id === q.id)),
    ).toBe(true);
  });

  it("falls back to the provider's first listed trivia pack when packIds miss", () => {
    const extraPack = makePack("listed-pack", [questionTf, questionOpen], {
      title: "Listed Pack",
    });
    const ctx = makeContext({ packs: [extraPack] });
    const result = triviaServerModule.createInitialState(
      ctx,
      configWith({ packIds: ["does-not-exist"], questionCount: 2 }),
    );
    expect(result.state.packTitles).toEqual(["Listed Pack"]);
    expect(result.state.questions.map((q) => q.id)).toEqual(["q2", "q3"]);
  });

  it("combines multiple selected packs", () => {
    const secondPack = makePack("second", [questionMc2], { title: "Second Pack" });
    const ctx = makeContext({ packs: [fixturePack, secondPack] });
    const result = triviaServerModule.createInitialState(
      ctx,
      configWith({ packIds: ["fixture", "second"], questionCount: 10 }),
    );
    expect(result.state.questions).toHaveLength(5);
    expect(result.state.packTitles).toEqual(["Fixture Pack", "Second Pack"]);
  });

  it("filters out unplayable questions from packs", () => {
    const brokenPack = makePack("broken", [
      questionMc,
      { id: "bad-mc", type: "multiple_choice", prompt: "No options", difficulty: "easy" },
      { id: "bad-index", type: "multiple_choice", prompt: "Bad index", options: ["a", "b"], correctIndex: 5, difficulty: "easy" },
      { id: "bad-tf", type: "true_false", prompt: "No bool", difficulty: "easy" },
      { id: "bad-open", type: "open_text", prompt: "No answers", difficulty: "easy" },
    ]);
    const ctx = makeContext({ packs: [brokenPack] });
    const result = triviaServerModule.createInitialState(ctx, configWith({ packIds: ["broken"], questionCount: 5 }));
    expect(result.state.questions.map((q) => q.id)).toEqual(["q1"]);
  });

  it("shuffles deterministically with ctx.random and slices to questionCount", () => {
    const ctxA = makeContext({ random: seedRandom(42) });
    const ctxB = makeContext({ random: seedRandom(42) });
    const config = configWith({ shuffleQuestions: true, questionCount: 2 });
    const stateA = triviaServerModule.createInitialState(ctxA, config).state;
    const stateB = triviaServerModule.createInitialState(ctxB, config).state;
    expect(stateA.questions.map((q) => q.id)).toEqual(stateB.questions.map((q) => q.id));
    expect(stateA.questions).toHaveLength(2);
    const originalIds = fixturePack.items.map((q) => q.id).slice(0, 2);
    expect(stateA.questions.map((q) => q.id)).not.toEqual(originalIds);
    const allIds = new Set(fixturePack.items.map((q) => q.id));
    for (const q of stateA.questions) {
      expect(allIds.has(q.id)).toBe(true);
    }
  });

  it("keeps order when shuffleQuestions is false", () => {
    const ctx = makeContext();
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({ shuffleQuestions: false, questionCount: 3 }),
    ).state;
    expect(state.questions.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Subcategory selection & balanced draws                                     */
/* -------------------------------------------------------------------------- */

function makeBucketPack(
  id: string,
  category: string,
  count: number,
): ContentPackFull<TriviaQuestion> {
  const items: TriviaQuestion[] = Array.from(
    { length: count },
    (_, index): TriviaQuestion => ({
      id: `${id}-${index + 1}`,
      type: "multiple_choice",
      prompt: `${category} question ${index + 1}?`,
      options: ["A", "B", "C", "D"],
      correctIndex: 0,
      explanation: `${category} explanation ${index + 1}.`,
      category: `${category} topic`,
      difficulty: "easy",
    }),
  );
  return makePack(id, items, { title: `${id} pack`, category });
}

describe("subcategory selection & balanced draws", () => {
  it("selects a single built-in subcategory and tags questions with it", () => {
    const ctx = makeContext({ packs: TRIVIA_BUILTIN_PACKS });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({ packIds: [], subcategories: ["Nigerian Trivia"], questionCount: 10 }),
    ).state;
    expect(state.packTitles).toEqual([
      "Naija & Beyond",
      "Naira, Leaders & Heritage",
      "Naija Pop, Afrobeats & Culture",
    ]);
    expect(state.selectedSubcategories).toEqual(["Nigerian Trivia"]);
    expect(state.questions).toHaveLength(10);
    expect(state.questions.every((q) => q.subcategory === "Nigerian Trivia")).toBe(true);
    expect(state.questions.every((q) => /^(nigeria|naira|naijapop)-/.test(q.id))).toBe(true);
  });

  it("starts fresh lobbies with General Knowledge selected", () => {
    const ctx = makeContext({ packs: TRIVIA_BUILTIN_PACKS });
    const config = { ...DEFAULT_TRIVIA_CONFIG, questionCount: 5 };
    const state = triviaServerModule.createInitialState(ctx, config).state;
    expect(state.config.subcategories).toEqual(["General Knowledge"]);
    expect(state.selectedSubcategories).toEqual(["General Knowledge"]);
    expect(state.packTitles).toEqual(["Clubhouse Classics"]);
    expect(state.questions.every((q) => q.subcategory === "General Knowledge")).toBe(true);
  });

  it("honours an explicit packIds config without mixing in General Knowledge", () => {
    const customPack = makePack("custom-only", [questionMc, questionTf], { title: "Custom Only" });
    const ctx = makeContext({ packs: [...TRIVIA_BUILTIN_PACKS, customPack] });
    const config = TriviaConfigSchema.parse({ packIds: ["custom-only"], questionCount: 2 });
    const state = triviaServerModule.createInitialState(ctx, config).state;
    expect(state.packTitles).toEqual(["Custom Only"]);
    expect(state.selectedSubcategories).toEqual(["Test"]);
    expect(state.questions.map((q) => q.id)).toEqual(["q1", "q2"]);
  });

  it("matches multiple subcategories case-insensitively and deals evenly across them", () => {
    const ctx = makeContext({ packs: TRIVIA_BUILTIN_PACKS });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({
        packIds: [],
        subcategories: ["  nigerian TRIVIA ", "movies & tv"],
        questionCount: 8,
        shuffleQuestions: false,
      }),
    ).state;
    expect(state.packTitles).toEqual([
      "Naija & Beyond",
      "Naira, Leaders & Heritage",
      "Naija Pop, Afrobeats & Culture",
      "Silver Screen & Pop",
    ]);
    expect(state.selectedSubcategories).toEqual(["Nigerian Trivia", "Movies & TV"]);
    expect(state.questions.map((q) => q.subcategory)).toEqual([
      "Nigerian Trivia",
      "Movies & TV",
      "Nigerian Trivia",
      "Movies & TV",
      "Nigerian Trivia",
      "Movies & TV",
      "Nigerian Trivia",
      "Movies & TV",
    ]);
  });

  it("resolves custom packs by their normalized subcategory", () => {
    const customPack = makeBucketPack("space-1", "  Space   Explorers ", 4);
    const ctx = makeContext({ packs: [...TRIVIA_BUILTIN_PACKS, customPack] });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({
        packIds: [],
        subcategories: ["space explorers"],
        questionCount: 3,
        shuffleQuestions: false,
      }),
    ).state;
    expect(state.packTitles).toEqual(["space-1 pack"]);
    expect(state.selectedSubcategories).toEqual(["Space Explorers"]);
    expect(state.questions).toHaveLength(3);
    expect(state.questions.every((q) => q.subcategory === "Space Explorers")).toBe(true);
    expect(state.questions.map((q) => q.id)).toEqual(["space-1-1", "space-1-2", "space-1-3"]);
  });

  it("combines subcategory matches with explicit packIds without duplicates", () => {
    const customPack = makeBucketPack("space-2", "Space Explorers", 3);
    const ctx = makeContext({ packs: [...TRIVIA_BUILTIN_PACKS, customPack] });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({
        subcategories: ["Nigerian Trivia"],
        packIds: ["builtin-trivia-nigeria", "space-2"],
        questionCount: 6,
        shuffleQuestions: false,
      }),
    ).state;
    expect(state.packTitles).toEqual([
      "Naija & Beyond",
      "Naira, Leaders & Heritage",
      "Naija Pop, Afrobeats & Culture",
      "space-2 pack",
    ]);
    expect(state.selectedSubcategories).toEqual(["Nigerian Trivia", "Space Explorers"]);
    const nigeriaCount = state.questions.filter((q) => q.subcategory === "Nigerian Trivia").length;
    const spaceCount = state.questions.filter((q) => q.subcategory === "Space Explorers").length;
    expect(nigeriaCount).toBe(3);
    expect(spaceCount).toBe(3);
  });

  it("deals round-robin across three subcategories so every one appears", () => {
    const alpha = makeBucketPack("alpha", "Alpha", 5);
    const beta = makeBucketPack("beta", "Beta", 5);
    const gamma = makeBucketPack("gamma", "Gamma", 5);
    const ctx = makeContext({ packs: [alpha, beta, gamma] });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({
        packIds: [],
        subcategories: ["Alpha", "Beta", "Gamma"],
        questionCount: 8,
        shuffleQuestions: false,
      }),
    ).state;
    expect(state.selectedSubcategories).toEqual(["Alpha", "Beta", "Gamma"]);
    const counts = state.questions.reduce<Record<string, number>>((acc, q) => {
      acc[q.subcategory] = (acc[q.subcategory] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({ Alpha: 3, Beta: 3, Gamma: 2 });
    expect(state.questions.map((q) => q.subcategory).slice(0, 3)).toEqual(["Alpha", "Beta", "Gamma"]);
  });

  it("keeps balanced representation and determinism when shuffling", () => {
    const alpha = makeBucketPack("alpha", "Alpha", 5);
    const beta = makeBucketPack("beta", "Beta", 5);
    const gamma = makeBucketPack("gamma", "Gamma", 5);
    const config = configWith({
      packIds: [],
      subcategories: ["Alpha", "Beta", "Gamma"],
      questionCount: 8,
      shuffleQuestions: true,
    });
    const stateA = triviaServerModule.createInitialState(
      makeContext({ packs: [alpha, beta, gamma], random: seedRandom(9) }),
      config,
    ).state;
    const stateB = triviaServerModule.createInitialState(
      makeContext({ packs: [alpha, beta, gamma], random: seedRandom(9) }),
      config,
    ).state;
    expect(stateA.questions.map((q) => q.id)).toEqual(stateB.questions.map((q) => q.id));
    const counts = Object.values(
      stateA.questions.reduce<Record<string, number>>((acc, q) => {
        acc[q.subcategory] = (acc[q.subcategory] ?? 0) + 1;
        return acc;
      }, {}),
    ).sort((a, b) => a - b);
    expect(counts).toEqual([2, 3, 3]);
    expect(new Set(stateA.questions.map((q) => q.subcategory)).size).toBe(3);
  });

  it("represents distinct subcategories when questionCount is smaller than the bucket count", () => {
    const alpha = makeBucketPack("alpha", "Alpha", 3);
    const beta = makeBucketPack("beta", "Beta", 3);
    const gamma = makeBucketPack("gamma", "Gamma", 3);
    const ctx = makeContext({ packs: [alpha, beta, gamma] });
    const state = triviaServerModule.createInitialState(
      ctx,
      configWith({
        packIds: [],
        subcategories: ["Alpha", "Beta", "Gamma"],
        questionCount: 2,
        shuffleQuestions: false,
      }),
    ).state;
    expect(new Set(state.questions.map((q) => q.subcategory)).size).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* Question flow & scoring                                                    */
/* -------------------------------------------------------------------------- */

describe("question transitions & scoring", () => {
  it("starts a question with a timer and turn_start cue", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith());
    const started = act(ctx, initial.state, gmActor, { type: "gm_next" });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("question");
    expect(started.state.questionStartedAt).toBe(1_000);
    expect(started.state.questionEndsAt).toBe(21_000);
    expect(started.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "schedule_timer",
          timerId: QUESTION_TIMER_ID,
          durationMs: 20_000,
        }),
        expect.objectContaining({ type: "cue_sound", cue: "turn_start" }),
      ]),
    );
  });

  it("scores flat mode at 1000 points and applies streak bonuses", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ scoringMode: "flat", streakBonus: true })).state;

    // Round 1: MC correct
    let res = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(res.error).toBeUndefined();
    state = res.state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("reveal");
    expect(state.players["p1"]?.score).toBe(1000);
    expect(state.players["p1"]?.streak).toBe(1);
    expect(state.roundResults?.[0]?.pointsAwarded).toBe(1000);
    expect(state.roundResults?.[0]?.streakBonus).toBe(0);

    // Round 2: TF correct => streak 2 => +100
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // question 2 directly
    expect(state.questionIndex).toBe(1);
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: true }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.roundResults?.[0]?.pointsAwarded).toBe(1100);
    expect(state.roundResults?.[0]?.streakBonus).toBe(100);
    expect(state.players["p1"]?.score).toBe(2100);
    expect(state.players["p1"]?.streak).toBe(2);

    // Round 3: open text correct => streak 3 => +200
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // question 3 directly
    state = act(ctx, state, p1Actor, { type: "submit_answer", textAnswer: "  paris " }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.roundResults?.[0]?.pointsAwarded).toBe(1200);
    expect(state.players["p1"]?.score).toBe(3300);
    expect(state.players["p1"]?.streak).toBe(3);

    // Round 4: double-point MC correct => 2000 + 300 cap
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // question 4 directly
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.roundResults?.[0]?.pointsAwarded).toBe(2300);
    expect(state.roundResults?.[0]?.streakBonus).toBe(300);
    expect(state.players["p1"]?.score).toBe(5600);
    expect(state.players["p1"]?.streak).toBe(4);
  });

  it("scores speed mode proportionally to remaining time", () => {
    const ctx = makeContext({ participants: [modGm, playerOne], now: 1_000 });
    let state = startGame(ctx, configWith({ scoringMode: "speed" })).state;
    // Question ends at 21_000. Submit at 11_000 => ratio 0.5 => 750.
    const ctxLate = { ...ctx, now: 11_000 };
    const res = act(ctxLate, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    state = res.state;
    state = act(ctxLate, state, gmActor, { type: "gm_next" }).state;
    const result = state.roundResults?.[0];
    expect(result?.isCorrect).toBe(true);
    expect(result?.basePoints).toBe(750);
    expect(result?.speedBonus).toBe(250);
    expect(result?.pointsAwarded).toBe(750);
    expect(state.players["p1"]?.score).toBe(750);
  });

  it("applies the question multiplier in speed mode and clamps late submissions", () => {
    const ctx = makeContext({ participants: [modGm, playerOne], now: 1_000 });
    let state = startGame(
      ctx,
      configWith({ scoringMode: "speed", questionCount: 4, streakBonus: false }),
    ).state;

    // Skip to question 4 (multiplier 2) via leaderboard-free skips from reveal flow:
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    expect(state.questionIndex).toBe(3);
    expect(state.questions[3]?.id).toBe("q4");

    // Submit exactly at question end => ratio 0 => base 500*2 = 1000
    const ctxEnd = { ...ctx, now: 21_000 };
    state = act(ctxEnd, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    state = act(ctxEnd, state, gmActor, { type: "gm_next" }).state;
    expect(state.roundResults?.[0]?.basePoints).toBe(1000);
    expect(state.roundResults?.[0]?.speedBonus).toBe(0);
    expect(state.players["p1"]?.score).toBe(1000);
  });

  it("awards zero and resets the streak on wrong or missing answers", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    // Round 1: p1 correct, p2 wrong
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 0 }).state;
    expect(state.phase).toBe("reveal");
    expect(state.players["p1"]?.streak).toBe(1);
    expect(state.players["p2"]?.streak).toBe(0);
    expect(state.players["p2"]?.score).toBe(0);

    // Round 2: p1 answers wrong => streak reset, p2 correct -> streak 1
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // q2 directly
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: false }).state;
    expect(state.phase).toBe("question");
    const res = act(ctx, state, p2Actor, { type: "submit_answer", boolValue: true });
    state = res.state;
    expect(state.phase).toBe("reveal");
    const p1Result = state.roundResults?.find((r) => r.participantId === "p1");
    const p2Result = state.roundResults?.find((r) => r.participantId === "p2");
    expect(p1Result?.isCorrect).toBe(false);
    expect(p1Result?.streak).toBe(0);
    expect(p1Result?.pointsAwarded).toBe(0);
    expect(p2Result?.isCorrect).toBe(true);
    expect(p2Result?.pointsAwarded).toBe(1000);
    expect(state.players["p1"]?.streak).toBe(0);
    expect(state.players["p2"]?.streak).toBe(1);
  });

  it("uses fuzzy answer matching for open text", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    // Skip rounds 1 & 2 to open-text question 3.
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    expect(state.questions[state.questionIndex]?.type).toBe("open_text");

    state = act(ctx, state, p1Actor, { type: "submit_answer", textAnswer: "pariss" }).state; // one typo
    const res = act(ctx, state, p2Actor, { type: "submit_answer", textAnswer: "London" });
    state = res.state;
    expect(state.phase).toBe("reveal");
    const p1Result = state.roundResults?.find((r) => r.participantId === "p1");
    const p2Result = state.roundResults?.find((r) => r.participantId === "p2");
    expect(p1Result?.isCorrect).toBe(true);
    expect(p2Result?.isCorrect).toBe(false);
  });

  it("rejects invalid submissions and non-competing players", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playingGm] });
    const { state } = startGame(ctx);

    // Moderating GM cannot answer.
    expect(
      act(ctx, state, gmActor, { type: "submit_answer", optionIndex: 1 }).error,
    ).toMatch(/competing/i);

    // Out-of-range option.
    expect(act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 9 }).error).toBeDefined();
    expect(act(ctx, state, p1Actor, { type: "submit_answer" }).error).toBeDefined();

    // Wrong answer type.
    expect(act(ctx, state, p1Actor, { type: "submit_answer", boolValue: true }).error).toBeDefined();

    // Valid, then duplicate rejected.
    const first = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(first.error).toBeUndefined();
    const duplicate = act(ctx, first.state, p1Actor, { type: "submit_answer", optionIndex: 0 });
    expect(duplicate.error).toMatch(/already/i);

    // Playing GM can answer.
    const gmSubmit = act(ctx, first.state, playingGmActor, { type: "submit_answer", optionIndex: 1 });
    expect(gmSubmit.error).toBeUndefined();
    expect(gmSubmit.state.submissions["pgm"]?.optionIndex).toBe(1);
  });

  it("rejects empty open text answers", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state;
    expect(state.questions[state.questionIndex]?.type).toBe("open_text");
    expect(act(ctx, state, p1Actor, { type: "submit_answer", textAnswer: "   " }).error).toBeDefined();
  });

  it("rejects submissions outside the question phase", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith());
    expect(
      act(ctx, initial.state, p1Actor, { type: "submit_answer", optionIndex: 1 }).error,
    ).toBeDefined();
  });

  it("auto-advances to reveal once every connected competing player answers", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;

    const first = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(first.state.phase).toBe("question");

    const second = act(ctx, first.state, p2Actor, { type: "submit_answer", optionIndex: 1 });
    expect(second.state.phase).toBe("reveal");
    expect(second.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_timer", timerId: QUESTION_TIMER_ID }),
        expect.objectContaining({ type: "cue_sound", cue: "correct" }),
      ]),
    );
    expect(second.state.players["p1"]?.score).toBe(1000);
    expect(second.state.players["p2"]?.score).toBe(1000);
  });

  it("does not auto-advance when the setting is off", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 1 }).state;
    expect(state.phase).toBe("question");
  });

  it("ignores disconnected players for auto-advance", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    const disconnected = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p2",
    });
    state = disconnected.state;
    const res = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(res.state.phase).toBe("reveal");
    expect(res.state.players["p2"]?.score).toBe(0);
  });

  it("reveals on timer expiry and cues buzz when nobody is correct", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    const expired = triviaServerModule.handleTimer(
      { ...ctx, now: 21_000 },
      state,
      QUESTION_TIMER_ID,
    );
    expect(expired.state.phase).toBe("reveal");
    expect(expired.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_timer", timerId: QUESTION_TIMER_ID }),
        expect.objectContaining({ type: "cue_sound", cue: "buzz" }),
      ]),
    );
    expect(expired.state.players["p1"]?.score).toBe(0);
  });

  it("clears the timer when revealing via gm_next", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    const res = act(ctx, state, gmActor, { type: "gm_next" });
    expect(res.state.phase).toBe("reveal");
    expect(res.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "clear_timer" })]),
    );
    // Timer expiry afterwards is a no-op.
    const late = triviaServerModule.handleTimer({ ...ctx, now: 30_000 }, res.state, QUESTION_TIMER_ID);
    expect(late.state).toBe(res.state);
    expect(late.effects).toBeUndefined();
  });

  it("only lets the GM call GM actions", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const { state } = startGame(ctx);
    for (const action of [
      { type: "gm_next" },
      { type: "gm_show_leaderboard" },
      { type: "gm_pause_toggle" },
      { type: "gm_skip_question" },
      { type: "gm_override_answer", participantId: "p1", isCorrect: true },
    ] as TriviaAction[]) {
      expect(act(ctx, state, p1Actor, action).error).toMatch(/game master/i);
    }
    // Playing GM is still a GM and can control the game.
    const res = act(ctx, state, playingGmActor, { type: "gm_next" });
    expect(res.error).toBeUndefined();
    expect(res.state.phase).toBe("reveal");
  });
});

/* -------------------------------------------------------------------------- */
/* Pause & skip                                                               */
/* -------------------------------------------------------------------------- */

describe("pause & skip", () => {
  it("pauses the timer, blocks answers while paused, and preserves speed ratios on resume", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo], now: 1_000 });
    let state = startGame(ctx, configWith({ scoringMode: "speed" })).state;

    // p1 answers at t=6_000 => remaining 15_000 / 20_000 = 0.75 => 875
    state = act({ ...ctx, now: 6_000 }, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;

    // Pause at t=8_000
    const paused = act({ ...ctx, now: 8_000 }, state, gmActor, { type: "gm_pause_toggle" });
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "pause_timer", timerId: QUESTION_TIMER_ID })]),
    );

    // Timer expiry while paused does nothing.
    const whilePaused = triviaServerModule.handleTimer({ ...ctx, now: 30_000 }, paused.state, QUESTION_TIMER_ID);
    expect(whilePaused.state.phase).toBe("question");
    expect(whilePaused.state.paused).toBe(true);

    // p2 cannot submit while paused.
    expect(
      act({ ...ctx, now: 9_000 }, paused.state, p2Actor, { type: "submit_answer", optionIndex: 1 }).error,
    ).toMatch(/paused/i);

    // Resume at t=12_000 (paused for 4s)
    const resumed = act({ ...ctx, now: 12_000 }, paused.state, gmActor, { type: "gm_pause_toggle" });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "resume_timer", timerId: QUESTION_TIMER_ID })]),
    );
    expect(resumed.state.questionEndsAt).toBe(25_000);
    expect(resumed.state.submissions["p1"]?.submittedAt).toBe(10_000);

    // p2 submits at t=15_000 => remaining 10_000 / 20_000 = 0.5 => 750
    let next = act({ ...ctx, now: 15_000 }, resumed.state, p2Actor, { type: "submit_answer", optionIndex: 1 }).state;
    next = act({ ...ctx, now: 15_000 }, next, gmActor, { type: "gm_next" }).state;
    const p1Result = next.roundResults?.find((r) => r.participantId === "p1");
    const p2Result = next.roundResults?.find((r) => r.participantId === "p2");
    expect(p1Result?.basePoints).toBe(875);
    expect(p2Result?.basePoints).toBe(750);
  });

  it("rejects pause outside a question", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith());
    expect(act(ctx, initial.state, gmActor, { type: "gm_pause_toggle" }).error).toBeDefined();
    const { state } = startGame(ctx);
    const revealed = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(act(ctx, revealed, gmActor, { type: "gm_pause_toggle" }).error).toBeDefined();
  });

  it("ignores a stale gm_skip_question carrying an outdated expectedQuestionIndex", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const state = startGame(ctx, configWith({ questionCount: 4 })).state;
    expect(state.questionIndex).toBe(0);

    const first = act(ctx, state, gmActor, {
      type: "gm_skip_question",
      expectedQuestionIndex: 0,
    });
    expect(first.error).toBeUndefined();
    expect(first.state.questionIndex).toBe(1);

    // Stale double-tap from the previous question is ignored cleanly.
    const stale = act(ctx, first.state, gmActor, {
      type: "gm_skip_question",
      expectedQuestionIndex: 0,
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(first.state);
    expect(stale.state.questionIndex).toBe(1);
    expect(stale.effects).toBeUndefined();

    const next = act(ctx, first.state, gmActor, {
      type: "gm_skip_question",
      expectedQuestionIndex: 1,
    });
    expect(next.state.questionIndex).toBe(2);
  });

  it("skips a question without awarding points and moves on", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    const skipped = act(ctx, state, gmActor, { type: "gm_skip_question" });
    expect(skipped.state.phase).toBe("question");
    expect(skipped.state.questionIndex).toBe(1);
    expect(skipped.state.submissions).toEqual({});
    expect(skipped.state.players["p1"]?.score).toBe(0);
    expect(skipped.state.players["p1"]?.streak).toBe(0);
    expect(skipped.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_timer" }),
        expect.objectContaining({ type: "cue_sound", cue: "skip" }),
        expect.objectContaining({ type: "schedule_timer", timerId: QUESTION_TIMER_ID }),
      ]),
    );
  });

  it("skipping the final question enters the podium", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ questionCount: 2 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // reveal q1
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // question 2 directly
    expect(state.questionIndex).toBe(1);
    const skipped = act(ctx, state, gmActor, { type: "gm_skip_question" });
    expect(skipped.state.phase).toBe("podium");
    expect(skipped.state.players["p1"]?.score).toBe(1000);
    expect(skipped.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_all_timers" }),
        expect.objectContaining({ type: "cue_sound", cue: "fanfare" }),
        expect.objectContaining({ type: "commit_result" }),
      ]),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Reveal overrides                                                           */
/* -------------------------------------------------------------------------- */

describe("gm_override_answer", () => {
  it("flips a wrong answer to correct and recalculates score, streak and rank", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ scoringMode: "flat" })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state; // wrong
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 1 }).state; // right
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("reveal");
    expect(state.players["p1"]?.score).toBe(0);
    expect(state.players["p2"]?.score).toBe(1000);

    const override = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    });
    expect(override.error).toBeUndefined();
    state = override.state;
    expect(state.players["p1"]?.score).toBe(1000);
    expect(state.players["p1"]?.streak).toBe(1);
    expect(state.players["p1"]?.correctCount).toBe(1);
    const p1Result = state.roundResults?.find((r) => r.participantId === "p1");
    expect(p1Result?.isCorrect).toBe(true);
    expect(p1Result?.overridden).toBe(true);
    expect(p1Result?.pointsAwarded).toBe(1000);

    const p1View = triviaServerModule.projectState(state, playerViewer);
    expect(p1View.myRoundResult?.isCorrect).toBe(true);
    expect(p1View.myRoundResult?.pointsAwarded).toBe(1000);
    expect(p1View.myRoundResult?.totalScore).toBe(1000);
    expect(p1View.reveal?.playerResults.find((r) => r.participantId === "p1")?.overridden).toBe(true);

    // Flip p2 to wrong => loses points and streak.
    const flipped = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p2",
      isCorrect: false,
    });
    state = flipped.state;
    expect(state.players["p2"]?.score).toBe(0);
    expect(state.players["p2"]?.streak).toBe(0);
    expect(state.players["p2"]?.correctCount).toBe(0);
    const p2View = triviaServerModule.projectState(state, p2Viewer);
    expect(p2View.myRoundResult?.isCorrect).toBe(false);
    expect(p2View.myRoundResult?.pointsAwarded).toBe(0);
    expect(p2View.myRoundResult?.rank).toBe(2);
  });

  it("restores streak bonuses accurately when overriding back to correct", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ scoringMode: "flat", streakBonus: true })).state;

    // Round 1 correct: 1000, streak 1
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // q2 directly
    // Round 2 correct: 1000 + 100 = 1100, streak 2
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: true }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.players["p1"]?.score).toBe(2100);
    expect(state.players["p1"]?.streak).toBe(2);

    // Flip round 2 to wrong: lose the 1100 and reset streak.
    state = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: false,
    }).state;
    expect(state.players["p1"]?.score).toBe(1000);
    expect(state.players["p1"]?.streak).toBe(0);
    expect(state.roundResults?.[0]?.streakBonus).toBe(0);

    // Flip it back: streakBefore was 1, so streak 2 and 1100 points restored.
    state = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    }).state;
    expect(state.players["p1"]?.score).toBe(2100);
    expect(state.players["p1"]?.streak).toBe(2);
    expect(state.players["p1"]?.correctCount).toBe(2);
    expect(state.roundResults?.[0]?.pointsAwarded).toBe(1100);
    expect(state.roundResults?.[0]?.streakBonus).toBe(100);
  });

  it("recomputes speed points from the original submission time", () => {
    const ctx = makeContext({ participants: [modGm, playerOne], now: 1_000 });
    let state = startGame(ctx, configWith({ scoringMode: "speed" })).state;
    // Submit wrong at t=11_000 (ratio 0.5)
    state = act({ ...ctx, now: 11_000 }, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    state = act({ ...ctx, now: 11_000 }, state, gmActor, { type: "gm_next" }).state;
    expect(state.players["p1"]?.score).toBe(0);
    const overridden = act({ ...ctx, now: 20_000 }, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    });
    expect(overridden.state.players["p1"]?.score).toBe(750);
    expect(overridden.state.roundResults?.[0]?.basePoints).toBe(750);
    expect(overridden.state.roundResults?.[0]?.speedBonus).toBe(250);
  });

  it("allows a playing GM to override and rejects invalid overrides", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playingGm] });
    let state = startGame(ctx).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    // Cannot override during question.
    expect(
      act(ctx, state, gmActor, { type: "gm_override_answer", participantId: "p1", isCorrect: true }).error,
    ).toBeDefined();
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("reveal");
    const byPlayingGm = act(ctx, state, playingGmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    });
    expect(byPlayingGm.error).toBeUndefined();
    expect(byPlayingGm.state.players["p1"]?.score).toBe(1000);
    // Unknown participant.
    expect(
      act(ctx, state, gmActor, { type: "gm_override_answer", participantId: "ghost", isCorrect: true }).error,
    ).toBeDefined();
    // Same value is a no-op.
    const noop = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: false,
    });
    expect(noop.state).toBe(state);
  });

  it("rolls back bestStreak when an override removes the streak that set it (R6-05)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ scoringMode: "flat", streakBonus: true })).state;

    // Q1 correct: streak 1, bestStreak 1.
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    // Q2 correct: streak 2, bestStreak 2.
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: true }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.players["p1"]?.streak).toBe(2);
    expect(state.players["p1"]?.bestStreak).toBe(2);

    // Overriding Q2 wrong must roll bestStreak back to the pre-round value.
    const wrong = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: false,
    }).state;
    expect(wrong.players["p1"]?.streak).toBe(0);
    expect(wrong.players["p1"]?.bestStreak).toBe(1);

    const restored = act(ctx, wrong, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    }).state;
    expect(restored.players["p1"]?.streak).toBe(2);
    expect(restored.players["p1"]?.bestStreak).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* Phase progression & podium                                                 */
/* -------------------------------------------------------------------------- */

describe("phase progression", () => {
  it("moves reveal -> question directly, with an optional leaderboard detour, then podium", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ questionCount: 2, autoAdvanceOnAllAnswered: true })).state;

    // Round 1
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 0 }).state;
    expect(state.phase).toBe("reveal");

    // Stale expectedPhase is a safe no-op and never skips a phase.
    const stale = act(ctx, state, gmActor, { type: "gm_next", expectedPhase: "question" });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(state);
    expect(stale.effects).toBeUndefined();

    // gm_next from reveal goes DIRECTLY to the next question.
    const toNextQuestion = act(ctx, state, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
    });
    expect(toNextQuestion.state.phase).toBe("question");
    expect(toNextQuestion.state.questionIndex).toBe(1);
    expect(toNextQuestion.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "schedule_timer" })]),
    );

    // Round 2 (last)
    state = act(ctx, toNextQuestion.state, p1Actor, { type: "submit_answer", boolValue: true }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", boolValue: true }).state;
    expect(state.phase).toBe("reveal");

    const toPodium = act(ctx, state, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    expect(toPodium.state.phase).toBe("podium");
    expect(triviaServerModule.isFinished(toPodium.state)).toBe(true);
    expect(triviaServerModule.isFinished(state)).toBe(false);
    expect(toPodium.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_all_timers" }),
        expect.objectContaining({ type: "cue_sound", cue: "fanfare" }),
        expect.objectContaining({ type: "commit_result" }),
      ]),
    );

    const commit = toPodium.effects?.find((effect) => effect.type === "commit_result");
    expect(commit && commit.type === "commit_result" ? commit.result.gameId : undefined).toBe("trivia");
    const result = commit && commit.type === "commit_result" ? commit.result : undefined;
    expect(result?.standings).toEqual([
      { participantId: "p1", rawScore: 2100, rank: 1 },
      { participantId: "p2", rawScore: 1000, rank: 2 },
    ]);
    expect(result?.summary).toContain("Ada");
    expect((result?.highlights ?? []).length).toBeGreaterThan(0);

    // Game is finished; gm_next errors.
    expect(act(ctx, toPodium.state, gmActor, { type: "gm_next" }).error).toBeDefined();
    expect(triviaServerModule.getLeaderboard(toPodium.state)?.subtitle).toBe("Final results");
  });

  it("supports an explicit gm_show_leaderboard detour and guards stale expectedPhase", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ questionCount: 2 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next", expectedPhase: "question" }).state;
    expect(state.phase).toBe("reveal");

    // Double-tapped reveal gm_next with stale question phase does nothing.
    const staleReveal = act(ctx, state, gmActor, {
      type: "gm_next",
      expectedPhase: "question",
    });
    expect(staleReveal.state).toBe(state);

    const toLeaderboard = act(ctx, state, gmActor, {
      type: "gm_show_leaderboard",
      expectedPhase: "reveal",
    });
    expect(toLeaderboard.error).toBeUndefined();
    expect(toLeaderboard.state.phase).toBe("leaderboard");
    const leaderboardView = triviaServerModule.projectState(toLeaderboard.state, playerViewer);
    expect(leaderboardView.reveal).toBeNull();
    expect(leaderboardView.myRoundResult).toBeNull();

    // Non-GM cannot request the leaderboard.
    expect(
      act(ctx, state, p1Actor, { type: "gm_show_leaderboard", expectedPhase: "reveal" }).error,
    ).toMatch(/game master/i);

    // Stale expectedPhase on leaderboard is a safe no-op.
    const staleLeaderboard = act(ctx, toLeaderboard.state, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
    });
    expect(staleLeaderboard.state).toBe(toLeaderboard.state);

    const nextQuestion = act(ctx, toLeaderboard.state, gmActor, {
      type: "gm_next",
      expectedPhase: "leaderboard",
    });
    expect(nextQuestion.state.phase).toBe("question");
    expect(nextQuestion.state.questionIndex).toBe(1);
  });

  it("handles a single-question game straight into podium", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // reveal
    const podium = act(ctx, state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.effects?.some((effect) => effect.type === "commit_result")).toBe(true);
  });

  it("does not add players or teams for late joins while on the podium (R6-06)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("podium");

    const late = makeParticipant({ id: "late", nickname: "Late" });
    const joined = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "joined",
      participant: late,
    }).state;
    expect(joined.roster["late"]).toBeDefined();
    expect(joined.players["late"]).toBeUndefined();
    expect(triviaServerModule.getLeaderboard(joined)?.entries.map((e) => e.id)).not.toContain(
      "late",
    );

    const updated = triviaServerModule.handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: makeParticipant({ id: "late2", nickname: "Late Two" }),
    }).state;
    expect(updated.roster["late2"]).toBeDefined();
    expect(updated.players["late2"]).toBeUndefined();

    const gmPlaying = triviaServerModule.handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster["gm"]?.gmMode).toBe("playing");
    expect(gmPlaying.players["gm"]).toBeUndefined();
  });

  it("refreshes stored podium fields when the champion leaves on podium (R6-11)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("podium");
    expect(state.podium?.summary).toContain("Ada");

    const left = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p1",
    });
    expect((left.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(left.state.players["p1"]).toBeUndefined();
    const view = triviaServerModule.projectState(left.state, p2Viewer);
    expect(view.podium?.summary).not.toContain("Ada");
    expect(view.podium?.highlights.some((h) => h.value.includes("Ada"))).toBe(false);
    expect(view.podium?.summary).toBe("No points were scored this trivia night.");
  });

  it("does not crown a 0-point solo champion when nobody scores", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    const skipped = act(ctx, state, gmActor, { type: "gm_skip_question" });
    expect(skipped.state.phase).toBe("podium");
    expect(skipped.state.podium?.summary).toBe("No points were scored this trivia night.");
    const labels = (skipped.state.podium?.highlights ?? []).map((h) => h.label);
    expect(labels).not.toContain("Champion");
    expect(labels).not.toContain("Joint champions");
    expect(labels.some((label) => /champion/i.test(label))).toBe(false);
    const commit = (skipped.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit && commit.type === "commit_result").toBe(true);
    if (!commit || commit.type !== "commit_result") return;
    expect(commit.result.summary).toBe("No points were scored this trivia night.");
    expect(commit.result.summary).not.toContain("0 points");
    expect((commit.result.highlights ?? []).some((h) => /champion/i.test(h.label))).toBe(false);
  });

  it("podium handles a room with no competing players", () => {
    const ctx = makeContext({ participants: [modGm] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // reveal
    const podium = act(ctx, state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.summary).toContain("Trivia night complete");
    expect(triviaServerModule.getLeaderboard(podium.state)?.entries).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Projection & security invariants                                           */
/* -------------------------------------------------------------------------- */

describe("projectState", () => {
  function setup() {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo, playingGm] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    return { ctx, state };
  }

  it("never leaks question secrets to players, playing GMs or the stage during a question", () => {
    const { state } = setup();
    const viewers: StateViewer[] = [playerViewer, p2Viewer, playingGmViewer, stageViewer];
    for (const viewer of viewers) {
      const view = triviaServerModule.projectState(state, viewer);
      expect(view.phase).toBe("question");
      expect(view.currentQuestion).not.toBeNull();
      expect(view.currentQuestion?.prompt).toBe(questionMc.prompt);
      expect(view.currentQuestion?.options).toEqual(questionMc.options);
      expect(view.currentQuestion?.correctIndex).toBeUndefined();
      expect(view.currentQuestion?.correctBool).toBeUndefined();
      expect(view.currentQuestion?.acceptedAnswers).toBeUndefined();
      expect(view.currentQuestion?.explanation).toBeUndefined();
      expect("correctIndex" in (view.currentQuestion ?? {})).toBe(false);
      expect("explanation" in (view.currentQuestion ?? {})).toBe(false);
      expect(view.moderatorSubmissions).toBeUndefined();
    }
  });

  it("exposes secrets and live submissions to a moderating GM during a question", () => {
    const { state } = setup();
    const view = triviaServerModule.projectState(state, moderatingViewer);
    expect(view.phase).toBe("question");
    expect(view.currentQuestion?.correctIndex).toBe(1);
    expect(view.currentQuestion?.explanation).toBe("Four, obviously.");
    expect(view.isModerating).toBe(true);
    expect(view.canActAsGm).toBe(true);
    expect(view.isCompeting).toBe(false);
    expect(view.moderatorSubmissions).toHaveLength(1);
    expect(view.moderatorSubmissions?.[0]).toMatchObject({
      participantId: "p1",
      nickname: "Ada",
      answerDisplay: "4",
      isCorrect: true,
    });
  });

  it("exposes tf and open-text answer keys to moderating GMs", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state; // q2 true_false
    const tfView = triviaServerModule.projectState(state, moderatingViewer);
    expect(tfView.currentQuestion?.correctBool).toBe(true);
    expect(tfView.currentQuestion?.correctIndex).toBeUndefined();
    state = act(ctx, state, gmActor, { type: "gm_skip_question" }).state; // q3 open_text
    const openView = triviaServerModule.projectState(state, moderatingViewer);
    expect(openView.currentQuestion?.acceptedAnswers).toEqual(["Paris"]);
    expect(triviaServerModule.projectState(state, playerViewer).currentQuestion?.acceptedAnswers).toBeUndefined();
  });

  it("tracks submissions, answered counts and viewer flags", () => {
    const { state } = setup();
    const view = triviaServerModule.projectState(state, playerViewer);
    expect(view.answeredCount).toBe(1);
    expect(view.totalCompeting).toBe(3); // p1, p2, playing GM
    expect(view.answeredParticipantIds).toEqual(["p1"]);
    expect(view.mySubmission).toMatchObject({ optionIndex: 1 });
    expect(view.isCompeting).toBe(true);
    expect(view.canActAsGm).toBe(false);
    expect(view.isModerating).toBe(false);
    expect(view.reveal).toBeNull();
    expect(view.myRoundResult).toBeNull();

    const p2View = triviaServerModule.projectState(state, p2Viewer);
    expect(p2View.mySubmission).toBeNull();

    const playingView = triviaServerModule.projectState(state, playingGmViewer);
    expect(playingView.isCompeting).toBe(true);
    expect(playingView.canActAsGm).toBe(true);
    expect(playingView.isModerating).toBe(false);

    const stage = triviaServerModule.projectState(state, stageViewer);
    expect(stage.canActAsGm).toBe(false);
    expect(stage.isCompeting).toBe(false);
    expect(stage.isModerating).toBe(false);
    expect(stage.mySubmission).toBeNull();
  });

  it("reveals answers, distributions and per-round results during reveal", () => {
    const { ctx, state: questionState } = setup();
    let state = act(ctx, questionState, p2Actor, { type: "submit_answer", optionIndex: 2 }).state;
    // The playing GM is still competing, so answer for them to trigger auto-reveal.
    state = act(ctx, state, playingGmActor, { type: "submit_answer", optionIndex: 0 }).state;
    expect(state.phase).toBe("reveal");

    const view = triviaServerModule.projectState(state, playerViewer);
    expect(view.currentQuestion?.correctIndex).toBe(1);
    expect(view.currentQuestion?.explanation).toBe("Four, obviously.");
    expect(view.moderatorSubmissions).toBeUndefined();
    expect(view.reveal?.optionCounts).toEqual([1, 1, 1, 0]);
    expect(view.reveal?.trueCount).toBeUndefined();
    expect(view.reveal?.playerResults).toHaveLength(3);
    const p2Result = view.reveal?.playerResults.find((r) => r.participantId === "p2");
    expect(p2Result).toMatchObject({
      nickname: "Grace",
      answered: true,
      answerDisplay: "5",
      isCorrect: false,
      pointsAwarded: 0,
    });
    expect(view.myRoundResult).toEqual({
      answered: true,
      isCorrect: true,
      pointsAwarded: 1000,
      streak: 1,
      totalScore: 1000,
      rank: 1,
    });

    // Stage also sees the correct answer during reveal.
    const stageView = triviaServerModule.projectState(state, stageViewer);
    expect(stageView.currentQuestion?.correctIndex).toBe(1);
    expect(stageView.reveal?.optionCounts).toEqual([1, 1, 1, 0]);

    // p2 sees their own wrong result (tied for 2nd with playingGm at 0 pts).
    const p2View = triviaServerModule.projectState(state, p2Viewer);
    expect(p2View.myRoundResult?.isCorrect).toBe(false);
    expect(p2View.myRoundResult?.rank).toBe(2);
  });

  it("computes true/false distributions", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // q2 tf directly
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: true }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", boolValue: false }).state;
    expect(state.phase).toBe("reveal");
    const view = triviaServerModule.projectState(state, playerViewer);
    expect(view.reveal?.trueCount).toBe(1);
    expect(view.reveal?.falseCount).toBe(1);
    expect(view.reveal?.optionCounts).toBeUndefined();
    expect(view.myRoundResult?.streak).toBe(2);
    expect(view.myRoundResult?.pointsAwarded).toBe(1100);
  });

  it("shows podium data only in the podium phase", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(triviaServerModule.projectState(state, playerViewer).podium).toBeNull();
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    const view = triviaServerModule.projectState(state, playerViewer);
    expect(view.phase).toBe("podium");
    expect(view.podium?.summary).toContain("Ada");
    expect(view.podium?.highlights.length).toBeGreaterThan(0);
    expect(view.currentQuestion).toBeNull();
    expect(view.myRoundResult).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Subcategory projection                                                     */
/* -------------------------------------------------------------------------- */

describe("subcategory projection", () => {
  it("exposes selectedSubcategories and question subcategory without leaking secrets", () => {
    const ctx = makeContext({ packs: TRIVIA_BUILTIN_PACKS, participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      configWith({
        packIds: [],
        subcategories: ["Nigerian Trivia", "Movies & TV"],
        questionCount: 4,
        shuffleQuestions: false,
      }),
    ).state;
    const introView = triviaServerModule.projectState(initial, playerViewer);
    expect(introView.selectedSubcategories).toEqual(["Nigerian Trivia", "Movies & TV"]);
    expect(introView.currentQuestion).toBeNull();

    const started = act(ctx, initial, gmActor, { type: "gm_next" }).state;
    for (const viewer of [playerViewer, playingGmViewer, stageViewer]) {
      const view = triviaServerModule.projectState(started, viewer);
      expect(view.phase).toBe("question");
      expect(view.selectedSubcategories).toEqual(["Nigerian Trivia", "Movies & TV"]);
      expect(view.currentQuestion?.subcategory).toBe("Nigerian Trivia");
      expect(view.currentQuestion?.category).toBe("Capitals");
      expect(view.currentQuestion?.correctIndex).toBeUndefined();
      expect(view.currentQuestion?.correctBool).toBeUndefined();
      expect(view.currentQuestion?.acceptedAnswers).toBeUndefined();
      expect(view.currentQuestion?.explanation).toBeUndefined();
      expect("explanation" in (view.currentQuestion ?? {})).toBe(false);
    }

    const modView = triviaServerModule.projectState(started, moderatingViewer);
    expect(modView.currentQuestion?.subcategory).toBe("Nigerian Trivia");
    expect(modView.currentQuestion?.correctIndex).toBe(1);
    expect(modView.currentQuestion?.explanation).toContain("Abuja");

    const revealed = act(ctx, started, gmActor, { type: "gm_next" }).state;
    const revealView = triviaServerModule.projectState(revealed, playerViewer);
    expect(revealView.phase).toBe("reveal");
    expect(revealView.currentQuestion?.subcategory).toBe("Nigerian Trivia");
    expect(revealView.currentQuestion?.correctIndex).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* Participant changes                                                        */
/* -------------------------------------------------------------------------- */

describe("handleParticipantChange", () => {
  it("adds late joiners with a zero score slot and lets them answer", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const { state } = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false }));
    const joined = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "joined",
      participant: playerTwo,
    });
    expect(joined.error).toBeUndefined();
    expect(joined.state.players["p2"]).toMatchObject({ score: 0, streak: 0 });
    const view = triviaServerModule.projectState(joined.state, playerTwoViewer("p2"));
    expect(view.totalCompeting).toBe(2);
    expect(view.isCompeting).toBe(true);

    const answered = act(ctx, joined.state, p2Actor, { type: "submit_answer", optionIndex: 1 });
    expect(answered.error).toBeUndefined();
    expect(answered.state.submissions["p2"]?.optionIndex).toBe(1);
  });

  it("does not add a score slot for a moderating GM joining", () => {
    const ctx = makeContext({ participants: [playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith());
    const joined = triviaServerModule.handleParticipantChange(ctx, initial.state, {
      type: "joined",
      participant: modGm,
    });
    expect(joined.state.players["gm"]).toBeUndefined();
    expect(joined.state.roster["gm"]).toBeDefined();
  });

  it("updates nicknames and avatars on profile_updated", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    const updated = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...playerOne, nickname: "Ada L.", avatarColor: "cobalt", avatarIcon: "op_gizmo" },
    });
    const view = triviaServerModule.projectState(updated.state, playerViewer);
    const result = view.reveal?.playerResults.find((r) => r.participantId === "p1");
    expect(result?.nickname).toBe("Ada L.");
    expect(result?.avatarColor).toBe("cobalt");
    expect(result?.avatarIcon).toBe("op_gizmo");
    expect(triviaServerModule.getLeaderboard(updated.state)?.entries[0]?.label).toBe("Ada L.");
  });

  it("auto-advances when a pending player disconnects during a question", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const { state } = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true }));
    const p1Answered = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    const disconnected = triviaServerModule.handleParticipantChange(ctx, p1Answered, {
      type: "disconnected",
      participantId: "p2",
    });
    expect(disconnected.state.phase).toBe("reveal");
    expect(disconnected.effects).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "clear_timer" })]),
    );
  });

  it("handles gm_changed by adding or removing a competitor", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx).state;
    expect(state.players["p1"]).toBeDefined();
    const demoted = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "p1",
      isGm: true,
      gmMode: "moderating",
    });
    expect(demoted.state.players["p1"]).toBeUndefined();
    expect(triviaServerModule.projectState(demoted.state, playerViewer).isCompeting).toBe(false);

    const promoted = triviaServerModule.handleParticipantChange(ctx, demoted.state, {
      type: "gm_changed",
      participantId: "p1",
      isGm: true,
      gmMode: "playing",
    });
    expect(promoted.state.players["p1"]).toEqual({
      participantId: "p1",
      score: 0,
      streak: 0,
      correctCount: 0,
      bestStreak: 0,
    });
    expect(triviaServerModule.projectState(promoted.state, playerViewer).isCompeting).toBe(true);
  });

  it("removes departed players from the roster, scores and leaderboard", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 0 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(triviaServerModule.getLeaderboard(state)?.entries).toHaveLength(2);

    const left = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p2",
    });
    expect(left.state.players["p2"]).toBeUndefined();
    expect(left.state.roster["p2"]).toBeUndefined();
    const entries = triviaServerModule.getLeaderboard(left.state)?.entries ?? [];
    expect(entries.map((entry) => entry.id)).toEqual(["p1"]);
    const view = triviaServerModule.projectState(left.state, playerViewer);
    expect(view.reveal?.playerResults.map((r) => r.participantId)).toEqual(["p1"]);
  });

  it("marks reconnecting participants as connected again", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const { state } = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false }));
    const disconnected = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p2",
    });
    expect(disconnected.state.roster["p2"]?.connected).toBe(false);
    const reconnected = triviaServerModule.handleParticipantChange(ctx, disconnected.state, {
      type: "reconnected",
      participantId: "p2",
    });
    expect(reconnected.state.roster["p2"]?.connected).toBe(true);
  });
});

function playerTwoViewer(participantId: string): StateViewer {
  return { kind: "participant", participantId, isGm: false, gmMode: "playing" };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

describe("getLeaderboard", () => {
  it("returns a ranked individual points snapshot with deltas and streaks", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    const emptyBoard = triviaServerModule.getLeaderboard(state);
    expect(emptyBoard?.mode).toBe("individual");
    expect(emptyBoard?.unit).toBe("pts");
    expect(emptyBoard?.title).toBe("Trivia Standings");
    expect(emptyBoard?.entries.map((e) => e.id).sort()).toEqual(["p1", "p2"]);
    expect(emptyBoard?.entries.every((e) => e.score === 0 && e.rank === 1)).toBe(true);

    // Round 1: p1 correct, p2 wrong
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 0 }).state;
    let board = triviaServerModule.getLeaderboard(state);
    expect(board?.entries.map((e) => [e.id, e.score, e.rank, e.delta, e.streak])).toEqual([
      ["p1", 1000, 1, 1000, 1],
      ["p2", 0, 2, 0, undefined],
    ]);

    // Round 2: p1 wrong, p2 correct => both 1000, tie at rank 1
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // q2 directly
    state = act(ctx, state, p1Actor, { type: "submit_answer", boolValue: false }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", boolValue: true }).state;
    board = triviaServerModule.getLeaderboard(state);
    expect(board?.entries.map((e) => [e.id, e.score, e.rank])).toEqual([
      ["p1", 1000, 1],
      ["p2", 1000, 1],
    ]);
    expect(board?.entries.find((e) => e.id === "p2")?.previousRank).toBe(2);
    expect(board?.entries.find((e) => e.id === "p1")?.streak).toBeUndefined();

    // Round 3: p2 correct again => streak 2 and badge, p1 also correct but resets to a
    // fresh streak, so p2 pulls ahead with the streak bonus.
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", textAnswer: "Paris" }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", textAnswer: "Paris" }).state;
    board = triviaServerModule.getLeaderboard(state);
    expect(board?.entries.map((e) => [e.id, e.score, e.rank])).toEqual([
      ["p2", 2100, 1],
      ["p1", 2000, 2],
    ]);
    expect(board?.entries[0]?.streak).toBe(2);
    expect(board?.entries[0]?.badge).toBe("On Fire");
    expect(board?.entries[0]?.meta).toMatchObject({ correct: 2, streak: 2 });
  });

  it("reflects GM overrides in the leaderboard immediately", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 0 }).state;
    state = act(ctx, state, p2Actor, { type: "submit_answer", optionIndex: 1 }).state;
    expect(triviaServerModule.getLeaderboard(state)?.entries.map((e) => e.id)).toEqual(["p2", "p1"]);
    state = act(ctx, state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    }).state;
    const board = triviaServerModule.getLeaderboard(state);
    expect(board?.entries.map((e) => [e.id, e.score])).toEqual([
      ["p1", 1000],
      ["p2", 1000],
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* View shape sanity                                                          */
/* -------------------------------------------------------------------------- */

describe("TriviaView shape", () => {
  it("includes all required keys across phases", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith({ questionCount: 1 }));
    const introView: TriviaView = triviaServerModule.projectState(initial.state, playerViewer);
    const requiredKeys: Array<keyof TriviaView> = [
      "phase",
      "config",
      "packTitles",
      "selectedSubcategories",
      "questionIndex",
      "totalQuestions",
      "paused",
      "currentQuestion",
      "answeredCount",
      "totalCompeting",
      "answeredParticipantIds",
      "mySubmission",
      "reveal",
      "myRoundResult",
      "podium",
      "canActAsGm",
      "isModerating",
      "isCompeting",
    ];
    for (const key of requiredKeys) {
      expect(introView).toHaveProperty(key);
    }
    // Views must be JSON-serialisable (no hidden state objects/functions).
    expect(() => JSON.stringify(introView)).not.toThrow();
  });

  it("shuffles multiple-choice options when shuffleQuestions is true while preserving the correct answer text", () => {
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 0x100000000;
      return seed / 0x100000000;
    };
    const ctx = makeContext({
      participants: [modGm, playerOne],
      packs: TRIVIA_BUILTIN_PACKS,
      random: rng,
    });
    const res = triviaServerModule.createInitialState(ctx, {
      ...DEFAULT_TRIVIA_CONFIG,
      subcategories: ["Nigerian Trivia"],
      packIds: [],
      questionCount: 40,
      shuffleQuestions: true,
    });
    const byId = new Map(
      TRIVIA_BUILTIN_PACKS.flatMap((p) => p.items).map((q) => [q.id, q]),
    );
    const mcQuestions = res.state.questions.filter((q) => q.type === "multiple_choice");
    expect(mcQuestions.length).toBeGreaterThan(10);
    const distinctCorrectIndices = new Set<number>();
    for (const q of mcQuestions) {
      const original = byId.get(q.id)!;
      expect(q.options?.[q.correctIndex!]).toBe(original.options?.[original.correctIndex!]);
      distinctCorrectIndices.add(q.correctIndex!);
    }
    expect(distinctCorrectIndices.size).toBeGreaterThanOrEqual(3);
  });
});

/* -------------------------------------------------------------------------- */
/* Playtest regression fixes                                                  */
/* -------------------------------------------------------------------------- */

describe("mid-game GM switch score preservation", () => {
  it("keeps earned points when a playing GM switches to moderating", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    let state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false })).state;
    state = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 }).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state;
    expect(state.phase).toBe("reveal");
    expect(state.players["p1"]?.score).toBe(1000);

    const demoted = triviaServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "p1",
      isGm: true,
      gmMode: "moderating",
    });
    expect(demoted.state.players["p1"]?.score).toBe(1000);
    const entries = triviaServerModule.getLeaderboard(demoted.state)?.entries ?? [];
    expect(entries.find((entry) => entry.id === "p1")?.score).toBe(1000);
    expect(triviaServerModule.projectState(demoted.state, playerViewer).isCompeting).toBe(false);

    // Next question must not add a new score slot or let the demoted GM compete again.
    const next = act(ctx, demoted.state, gmActor, { type: "gm_next" });
    expect(next.state.phase).toBe("question");
    expect(next.state.players["p1"]?.score).toBe(1000);
    const view = triviaServerModule.projectState(next.state, playerViewer);
    expect(view.totalCompeting).toBe(0);
    expect(view.isCompeting).toBe(false);
  });
});

describe("reveal endedByTimeout flag", () => {
  it("marks reveal as timed out when the timer expires", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false })).state;
    const expired = triviaServerModule.handleTimer(
      { ...ctx, now: 21_000 },
      state,
      QUESTION_TIMER_ID,
    );
    expect(expired.state.phase).toBe("reveal");
    expect(expired.state.endedByTimeout).toBe(true);
    const view = triviaServerModule.projectState(expired.state, playerViewer);
    expect(view.reveal?.endedByTimeout).toBe(true);
  });

  it("marks reveal as not timed out when the GM reveals early", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: false })).state;
    const revealed = act(ctx, state, gmActor, { type: "gm_next" });
    expect(revealed.state.phase).toBe("reveal");
    expect(revealed.state.endedByTimeout).toBe(false);
    const view = triviaServerModule.projectState(revealed.state, playerViewer);
    expect(view.reveal?.endedByTimeout).toBe(false);
  });

  it("marks reveal as not timed out when everyone answers", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const state = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true })).state;
    const answered = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(answered.state.phase).toBe("reveal");
    expect(answered.state.endedByTimeout).toBe(false);
    expect(triviaServerModule.projectState(answered.state, playerViewer).reveal?.endedByTimeout).toBe(false);
  });
});


/* -------------------------------------------------------------------------- */
/* Groups / Teams mode (shared squad lock-in)                                 */
/* -------------------------------------------------------------------------- */

describe("Trivia Groups / Teams Mode (shared squad lock-in)", () => {
  const playerThree = makeParticipant({
    id: "p3",
    nickname: "Kemi",
    avatarColor: "cobalt",
    avatarIcon: "op_nova",
  });
  const playerFour = makeParticipant({
    id: "p4",
    nickname: "Femi",
    avatarColor: "ochre",
    avatarIcon: "op_pip",
  });
  const p3Actor: GameActor = { participantId: "p3", isGm: false, gmMode: "playing" };
  const p4Actor: GameActor = { participantId: "p4", isGm: false, gmMode: "playing" };
  const p3Viewer: StateViewer = {
    kind: "participant",
    participantId: "p3",
    isGm: false,
    gmMode: "playing",
  };
  const p4Viewer: StateViewer = {
    kind: "participant",
    participantId: "p4",
    isGm: false,
    gmMode: "playing",
  };

  const terraId = "terracotta-foxes";
  const sageId = "sage-owls";

  function teamsConfig(overrides: Partial<TriviaConfig> = {}): TriviaConfig {
    return configWith({
      mode: "teams",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: [],
      teamAssignments: {},
      ...overrides,
    });
  }

  function fourPlayerTeams(overrides: Partial<TriviaConfig> = {}): {
    ctx: GameContext;
    state: TriviaState;
  } {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const config = teamsConfig({
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: {
        p1: terraId,
        p2: terraId,
        p3: sageId,
        p4: sageId,
      },
      ...overrides,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    expect(initial.error).toBeUndefined();
    const started = act(ctx, initial.state, gmActor, { type: "gm_next" });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("question");
    return { ctx, state: started.state };
  }

  it("parses teams mode config fields with sensible defaults", () => {
    const parsed = TriviaConfigSchema.parse({
      mode: "teams",
      teamNames: [" Red Rockets ", "Blue Comets"],
      teamCount: 3,
      teamAssignments: { p1: terraId },
    });
    expect(parsed.mode).toBe("teams");
    expect(parsed.useRoomTeams).toBe(true);
    expect(parsed.teamCount).toBe(3);
    expect(parsed.teamNames).toEqual(["Red Rockets", "Blue Comets"]);
    expect(parsed.teamAssignments).toEqual({ p1: terraId });
    expect(TriviaConfigSchema.safeParse({ mode: "chaos" }).success).toBe(false);
    expect(TriviaConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);
    expect(
      TriviaConfigSchema.safeParse({ teamNames: ["x".repeat(29)] }).success,
    ).toBe(false);
  });

  it("auto-balances players across squads and honours custom names and assignments", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const auto = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({ teamCount: 2, teamNames: ["Red Rockets", "Blue Comets"] }),
    );
    expect(auto.state.teams.map((t) => t.name)).toEqual(["Red Rockets", "Blue Comets"]);
    expect(auto.state.teams[0]?.memberIds.slice().sort()).toEqual(["p1", "p3"]);
    expect(auto.state.teams[1]?.memberIds.slice().sort()).toEqual(["p2", "p4"]);

    const assigned = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        teamCount: 2,
        teamAssignments: { p1: sageId, p2: terraId, p3: sageId, p4: sageId },
      }),
    );
    expect(assigned.state.teams.find((t) => t.id === sageId)?.memberIds).toEqual([
      "p1",
      "p3",
      "p4",
    ]);
    expect(assigned.state.teams.find((t) => t.id === terraId)?.memberIds).toEqual(["p2"]);

    const threeTeams = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({ teamCount: 3 }),
    );
    expect(threeTeams.state.teams).toHaveLength(3);
    expect(threeTeams.state.teams.map((t) => t.memberIds.length)).toEqual([2, 1, 1]);
  });

  it("locks one shared answer per squad and hides it from rivals, playing GMs and the stage", () => {
    const rivalPlayingGm = makeParticipant({
      id: "pgm",
      nickname: "Player Host",
      isGm: true,
      gmMode: "playing",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour, rivalPlayingGm],
    });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        autoAdvanceOnAllAnswered: false,
        teamAssignments: {
          p1: terraId,
          p2: terraId,
          p3: sageId,
          p4: sageId,
          pgm: sageId,
        },
      }),
    );
    const started = act(ctx, initial.state, gmActor, { type: "gm_next" });
    const live = started.state;
    expect(live.phase).toBe("question");

    // Teammate A locks in the correct option (index 1 -> "4").
    const afterAda = act(ctx, live, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(afterAda.error).toBeUndefined();
    expect(afterAda.state.phase).toBe("question");

    // Teammate B on the same squad immediately sees the shared lock-in + who did it.
    const graceView = triviaServerModule.projectState(afterAda.state, p2Viewer);
    expect(graceView.mySubmission).not.toBeNull();
    expect(graceView.mySubmission?.optionIndex).toBe(1);
    expect(graceView.mySubmission?.submittedByNickname).toBe("Ada");
    expect(graceView.mySubmission?.submittedByParticipantId).toBe("p1");
    expect(graceView.mySubmission?.teamId).toBe(terraId);
    expect(graceView.answeredTeamIds).toEqual([terraId]);
    expect(graceView.answeredCount).toBe(1);
    expect(graceView.totalCompeting).toBe(2);
    expect(graceView.currentQuestion?.correctIndex).toBeUndefined();

    // Teammate B trying to submit again is cleanly ignored (no overwrite).
    const graceRetry = act(ctx, afterAda.state, p2Actor, {
      type: "submit_answer",
      optionIndex: 0,
    });
    expect(graceRetry.error).toBeTruthy();
    expect(graceRetry.state.submissions[terraId]?.optionIndex).toBe(1);
    expect(graceRetry.state.submissions[terraId]?.participantId).toBe("p1");

    // Rival team sees only that team A locked in — never the choice or submitter.
    const rivalView = triviaServerModule.projectState(afterAda.state, p3Viewer);
    expect(rivalView.mySubmission).toBeNull();
    expect(rivalView.answeredTeamIds).toEqual([terraId]);
    expect(rivalView.reveal).toBeNull();
    expect(rivalView.moderatorSubmissions).toBeUndefined();
    expect(rivalView.currentQuestion?.correctIndex).toBeUndefined();
    expect(rivalView.teams.find((t) => t.id === terraId)?.lockedIn).toBe(true);
    expect(rivalView.teams.find((t) => t.id === sageId)?.lockedIn).toBe(false);
    expect(JSON.stringify(rivalView)).not.toContain("submittedByNickname");

    // Playing GM on the rival squad gets the same stripped view as any player.
    const playingGmView = triviaServerModule.projectState(afterAda.state, playingGmViewer);
    expect(playingGmView.mySubmission).toBeNull();
    expect(playingGmView.currentQuestion?.correctIndex).toBeUndefined();
    expect(playingGmView.answeredTeamIds).toEqual([terraId]);
    expect(playingGmView.moderatorSubmissions).toBeUndefined();

    // Big Screen TV only sees which squad locked in.
    const stage = triviaServerModule.projectState(afterAda.state, stageViewer);
    expect(stage.mySubmission).toBeNull();
    expect(stage.myTeamId).toBeNull();
    expect(stage.answeredTeamIds).toEqual([terraId]);
    expect(stage.reveal).toBeNull();
    expect(stage.moderatorSubmissions).toBeUndefined();
    expect(stage.currentQuestion?.correctIndex).toBeUndefined();

    // Moderating GM sees the live submission with team context.
    const modView = triviaServerModule.projectState(afterAda.state, moderatingViewer);
    expect(modView.moderatorSubmissions).toHaveLength(1);
    const liveSub = modView.moderatorSubmissions?.[0];
    expect(liveSub?.teamId).toBe(terraId);
    expect(liveSub?.teamName).toBe("Terracotta Foxes");
    expect(liveSub?.teamColor).toBe("#E05A3A");
    expect(liveSub?.nickname).toBe("Ada");
    expect(liveSub?.answerDisplay).toBe("4");
    expect(liveSub?.isCorrect).toBe(true);
  });

  it("auto-advances as soon as every active squad has locked in", () => {
    const { ctx, state } = fourPlayerTeams({ autoAdvanceOnAllAnswered: true });
    const afterTeamA = act(ctx, state, p1Actor, { type: "submit_answer", optionIndex: 1 });
    expect(afterTeamA.state.phase).toBe("question");
    // A teammate cannot re-lock and trigger anything extra.
    const dup = act(ctx, afterTeamA.state, p2Actor, { type: "submit_answer", optionIndex: 0 });
    expect(dup.error).toBeTruthy();
    expect(dup.state.phase).toBe("question");

    const afterTeamB = act(ctx, afterTeamA.state, p3Actor, {
      type: "submit_answer",
      optionIndex: 0,
    });
    expect(afterTeamB.state.phase).toBe("reveal");
    const revealView = triviaServerModule.projectState(afterTeamB.state, playerViewer);
    expect(revealView.reveal?.optionCounts).toEqual([1, 1, 0, 0]);
    expect(revealView.reveal?.teamResults).toHaveLength(2);
  });

  it("awards team scores, speed bonuses, streaks and On Fire badges", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const config = teamsConfig({
      scoringMode: "speed",
      streakBonus: true,
      autoAdvanceOnAllAnswered: false,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: { p1: terraId, p2: terraId, p3: sageId, p4: sageId },
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    expect(q1.state.phase).toBe("question");

    // Team A locks in correct option at the exact start -> full speed (1000).
    const q1a = act({ ...ctx, now: 1_000 }, q1.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const q1b = act({ ...ctx, now: 1_000 }, q1a.state, p3Actor, {
      type: "submit_answer",
      optionIndex: 0,
    });
    const reveal1 = act({ ...ctx, now: 2_000 }, q1b.state, gmActor, { type: "gm_next" });
    expect(reveal1.state.phase).toBe("reveal");
    const teamA = reveal1.state.teams.find((t) => t.id === terraId);
    const teamB = reveal1.state.teams.find((t) => t.id === sageId);
    expect(teamA?.score).toBe(1000);
    expect(teamA?.streak).toBe(1);
    expect(teamA?.correctCount).toBe(1);
    expect(teamB?.score).toBe(0);
    expect(teamB?.streak).toBe(0);
    const q1TeamA = reveal1.state.teamRoundResults?.find((r) => r.teamId === terraId);
    expect(q1TeamA?.speedBonus).toBe(500);
    expect(q1TeamA?.pointsAwarded).toBe(1000);
    expect(q1TeamA?.submitterNickname).toBe("Ada");

    const graceReveal = triviaServerModule.projectState(reveal1.state, p2Viewer);
    expect(graceReveal.myRoundResult).toMatchObject({
      answered: true,
      isCorrect: true,
      pointsAwarded: 1000,
      streak: 1,
      totalScore: 1000,
      rank: 1,
    });

    // Question 2 (True/False) — Team A correct again -> streak 2 (+100 bonus).
    const q2 = act({ ...ctx, now: 23_000 }, reveal1.state, gmActor, { type: "gm_next" });
    expect(q2.state.phase).toBe("question");
    const q2a = act({ ...ctx, now: 23_000 }, q2.state, p1Actor, {
      type: "submit_answer",
      boolValue: true,
    });
    const q2b = act({ ...ctx, now: 23_000 }, q2a.state, p3Actor, {
      type: "submit_answer",
      boolValue: false,
    });
    const reveal2 = act({ ...ctx, now: 24_000 }, q2b.state, gmActor, { type: "gm_next" });
    expect(reveal2.state.phase).toBe("reveal");
    const teamAAfter = reveal2.state.teams.find((t) => t.id === terraId);
    expect(teamAAfter?.score).toBe(2100);
    expect(teamAAfter?.streak).toBe(2);
    expect(teamAAfter?.bestStreak).toBe(2);
    expect(teamAAfter?.correctCount).toBe(2);

    const board = triviaServerModule.getLeaderboard(reveal2.state);
    expect(board?.mode).toBe("team");
    expect((board as unknown as { isTeamBased?: boolean })?.isTeamBased).toBe(true);
    expect(board?.title).toBe("Team Standings");
    const top = board?.entries[0];
    expect(top?.id).toBe(terraId);
    expect(top?.label).toBe("Terracotta Foxes");
    expect(top?.score).toBe(2100);
    expect(top?.rank).toBe(1);
    expect(top?.delta).toBe(1100);
    expect(top?.streak).toBe(2);
    expect(top?.badge).toBe("On Fire");
    expect(top?.teamColor).toBe("#E05A3A");
    expect(top?.memberIds).toEqual(["p1", "p2"]);
    expect((top as unknown as { accentColor?: string })?.accentColor).toBe("#E05A3A");
    expect((top as unknown as { memberCount?: number })?.memberCount).toBe(2);

    // Teammate view of the leaderboard resolves their squad entry.
    const p2BoardView = triviaServerModule.projectState(reveal2.state, p2Viewer);
    expect(p2BoardView.myTeamId).toBe(terraId);
    expect(p2BoardView.teams.find((t) => t.id === terraId)?.score).toBe(2100);
  });

  it("lets the moderating GM override a squad verdict by teamId or teammate participantId", () => {
    const { ctx, state } = fourPlayerTeams({ scoringMode: "flat" });
    const a = act({ ...ctx, now: 1_000 }, state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const b = act({ ...ctx, now: 1_000 }, a.state, p3Actor, {
      type: "submit_answer",
      optionIndex: 0,
    });
    const revealed = act({ ...ctx, now: 2_000 }, b.state, gmActor, { type: "gm_next" });
    expect(revealed.state.phase).toBe("reveal");
    expect(revealed.state.teams.find((t) => t.id === sageId)?.score).toBe(0);

    // Flip Team B to correct using teamId explicitly.
    const flipped = act({ ...ctx, now: 3_000 }, revealed.state, gmActor, {
      type: "gm_override_answer",
      teamId: sageId,
      isCorrect: true,
    });
    expect(flipped.error).toBeUndefined();
    const teamB = flipped.state.teams.find((t) => t.id === sageId);
    expect(teamB?.score).toBe(1000);
    expect(teamB?.streak).toBe(1);
    expect(teamB?.correctCount).toBe(1);
    expect(flipped.state.lastRoundDeltas[sageId]).toBe(1000);
    expect(flipped.state.teamRoundResults?.find((r) => r.teamId === sageId)?.overridden).toBe(
      true,
    );
    const revView = triviaServerModule.projectState(flipped.state, p3Viewer);
    expect(revView.reveal?.teamResults?.find((r) => r.teamId === sageId)?.isCorrect).toBe(true);

    // Flip it back to wrong by passing any teammate participantId.
    const reverted = act({ ...ctx, now: 4_000 }, flipped.state, gmActor, {
      type: "gm_override_answer",
      participantId: "p4",
      isCorrect: false,
    });
    expect(reverted.error).toBeUndefined();
    const teamBAfter = reverted.state.teams.find((t) => t.id === sageId);
    expect(teamBAfter?.score).toBe(0);
    expect(teamBAfter?.streak).toBe(0);
    expect(teamBAfter?.correctCount).toBe(0);

    // Flipping Team A wrong then back correct recomputes score and streak cleanly.
    const aWrong = act({ ...ctx, now: 5_000 }, revealed.state, gmActor, {
      type: "gm_override_answer",
      teamId: terraId,
      isCorrect: false,
    });
    expect(aWrong.state.teams.find((t) => t.id === terraId)?.score).toBe(0);
    const aRight = act({ ...ctx, now: 6_000 }, aWrong.state, gmActor, {
      type: "gm_override_answer",
      teamId: terraId,
      isCorrect: true,
    });
    expect(aRight.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);
    expect(aRight.state.teams.find((t) => t.id === terraId)?.streak).toBe(1);
  });

  it("rolls back team bestStreak when an override removes the streak that set it (R6-05)", () => {
    const { ctx, state } = fourPlayerTeams({
      scoringMode: "flat",
      streakBonus: true,
      autoAdvanceOnAllAnswered: false,
    });
    let current = state;
    // Q1: Team A answers correctly -> streak 1, bestStreak 1.
    current = act({ ...ctx, now: 1_100 }, current, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    current = act({ ...ctx, now: 1_500 }, current, gmActor, { type: "gm_next" }).state;
    expect(current.phase).toBe("reveal");
    current = act({ ...ctx, now: 2_000 }, current, gmActor, { type: "gm_next" }).state;
    expect(current.phase).toBe("question");
    // Q2: Team A answers correctly -> streak 2, bestStreak 2.
    current = act({ ...ctx, now: 2_500 }, current, p1Actor, {
      type: "submit_answer",
      boolValue: true,
    }).state;
    current = act({ ...ctx, now: 3_000 }, current, gmActor, { type: "gm_next" }).state;
    expect(current.phase).toBe("reveal");
    expect(current.teams.find((t) => t.id === terraId)?.streak).toBe(2);
    expect(current.teams.find((t) => t.id === terraId)?.bestStreak).toBe(2);

    const wrong = act({ ...ctx, now: 3_500 }, current, gmActor, {
      type: "gm_override_answer",
      teamId: terraId,
      isCorrect: false,
    }).state;
    const rolled = wrong.teams.find((t) => t.id === terraId);
    expect(rolled?.streak).toBe(0);
    expect(rolled?.bestStreak).toBe(1);

    const restored = act({ ...ctx, now: 4_000 }, wrong, gmActor, {
      type: "gm_override_answer",
      teamId: terraId,
      isCorrect: true,
    }).state;
    expect(restored.teams.find((t) => t.id === terraId)?.bestStreak).toBe(2);
  });

  it("does not add late-joining squads while on the podium (R6-06)", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        questionCount: 1,
        scoringMode: "flat",
        teamAssignments: { p1: terraId, p2: terraId, p3: sageId, p4: sageId },
      }),
    );
    const q = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const reveal = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    const podium = act({ ...ctx, now: 2_000 }, reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const teamsBefore = podium.state.teams.map((team) => ({ id: team.id, memberIds: team.memberIds }));

    const late = makeParticipant({ id: "late", nickname: "Late" });
    const joined = triviaServerModule.handleParticipantChange(ctx, podium.state, {
      type: "joined",
      participant: late,
    }).state;
    expect(joined.roster["late"]).toBeDefined();
    expect(joined.teams.map((team) => team.memberIds.flat())).not.toContain("late");
    expect(joined.teams.map((team) => ({ id: team.id, memberIds: team.memberIds }))).toEqual(
      teamsBefore,
    );

    const updated = triviaServerModule.handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: makeParticipant({ id: "late2", nickname: "Late Two" }),
    }).state;
    expect(updated.teams.map((team) => team.memberIds.flat())).not.toContain("late2");

    const gmPlaying = triviaServerModule.handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster["gm"]?.gmMode).toBe("playing");
    expect(gmPlaying.teams.map((team) => team.memberIds.flat())).not.toContain("gm");
  });

  it("refreshes stored team podium fields when champions leave on podium (R6-11)", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        questionCount: 1,
        scoringMode: "flat",
        teamAssignments: { p1: terraId, p2: terraId, p3: sageId, p4: sageId },
      }),
    );
    const q = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const reveal = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    const podium = act({ ...ctx, now: 2_000 }, reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.summary).toContain("Terracotta Foxes");

    const leftOne = triviaServerModule.handleParticipantChange(ctx, podium.state, {
      type: "left",
      participantId: "p1",
    });
    expect((leftOne.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const leftTwo = triviaServerModule.handleParticipantChange(ctx, leftOne.state, {
      type: "left",
      participantId: "p2",
    });
    expect((leftTwo.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(leftTwo.state.teams.some((t) => t.id === terraId)).toBe(false);
    const view = triviaServerModule.projectState(leftTwo.state, p3Viewer);
    expect(view.podium?.summary).not.toContain("Terracotta Foxes");
    expect(view.podium?.summary).toBe("No points were scored this trivia night.");
  });

  it("commits a podium result awarding team rank and rawScore to every squad member", () => {
    const { ctx, state } = fourPlayerTeams({
      scoringMode: "flat",
      streakBonus: true,
      autoAdvanceOnAllAnswered: false,
    });
    // Play all 4 fixture questions: Team A all correct, Team B only Q2 correct.
    let current = state;
    let now = 1_000;
    const teamAActions: TriviaAction[] = [
      { type: "submit_answer", optionIndex: 1 },
      { type: "submit_answer", boolValue: true },
      { type: "submit_answer", textAnswer: "Paris" },
      { type: "submit_answer", optionIndex: 0 },
    ];
    const teamBActions: TriviaAction[] = [
      { type: "submit_answer", optionIndex: 0 },
      { type: "submit_answer", boolValue: true },
      { type: "submit_answer", textAnswer: "London" },
      { type: "submit_answer", optionIndex: 1 },
    ];
    for (let i = 0; i < 4; i += 1) {
      if (i > 0) {
        const next = act({ ...ctx, now }, current, gmActor, { type: "gm_next" });
        expect(next.state.phase).toBe("question");
        current = next.state;
      }
      const aAction = teamAActions[i];
      const bAction = teamBActions[i];
      if (!aAction || !bAction) throw new Error("fixture action missing");
      const lockedA = act({ ...ctx, now: now + 100 }, current, p1Actor, aAction);
      const lockedB = act({ ...ctx, now: now + 100 }, lockedA.state, p4Actor, bAction);
      const revealed = act({ ...ctx, now: now + 200 }, lockedB.state, gmActor, {
        type: "gm_next",
      });
      expect(revealed.state.phase).toBe("reveal");
      current = revealed.state;
      now += 5_000;
    }

    const finished = act({ ...ctx, now }, current, gmActor, { type: "gm_next" });
    expect(finished.state.phase).toBe("podium");

    const teamA = finished.state.teams.find((t) => t.id === terraId);
    const teamB = finished.state.teams.find((t) => t.id === sageId);
    // Q1 1000, Q2 1000+100, Q3 1000+200, Q4 2000+300 = 5600
    expect(teamA?.score).toBe(5600);
    // Q2 only: 1000 (streak 1, no bonus)
    expect(teamB?.score).toBe(1000);

    const commit = (finished.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.gameId).toBe("trivia");
    expect(commit.result.standings).toHaveLength(4);
    const byParticipant = new Map(
      commit.result.standings.map((standing) => [standing.participantId, standing]),
    );
    for (const id of ["p1", "p2"]) {
      expect(byParticipant.get(id)).toMatchObject({
        rawScore: 5600,
        rank: 1,
        teamId: terraId,
        teamName: "Terracotta Foxes",
      });
    }
    for (const id of ["p3", "p4"]) {
      expect(byParticipant.get(id)).toMatchObject({
        rawScore: 1000,
        rank: 2,
        teamId: sageId,
        teamName: "Sage Owls",
      });
    }
    const highlightLabels = (commit.result.highlights ?? []).map((h) => h.label);
    expect(highlightLabels).toEqual(
      expect.arrayContaining([
        "Winning team",
        "Sharpest squad",
        "Hottest streak",
        "Questions played",
      ]),
    );
    expect(commit.result.summary).toContain("Terracotta Foxes");

    const podiumView = triviaServerModule.projectState(finished.state, playerViewer);
    expect(podiumView.phase).toBe("podium");
    expect(podiumView.podium?.highlights.length).toBeGreaterThan(0);
    const board = triviaServerModule.getLeaderboard(finished.state);
    expect(board?.entries[0]?.id).toBe(terraId);
    expect(board?.entries[0]?.score).toBe(5600);
    expect(board?.entries[0]?.badge).toBe("On Fire");
    expect(triviaServerModule.isFinished(finished.state)).toBe(true);
  });

  it("declares joint team champions when squads tie on a positive score", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        questionCount: 1,
        scoringMode: "flat",
        teamAssignments: { p1: terraId, p2: terraId, p3: sageId, p4: sageId },
      }),
    );
    const q = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const lockedA = act({ ...ctx, now: 1_100 }, q.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const lockedB = act({ ...ctx, now: 1_100 }, lockedA.state, p3Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const reveal = act({ ...ctx, now: 1_500 }, lockedB.state, gmActor, { type: "gm_next" });
    expect(reveal.state.phase).toBe("reveal");
    const podium = act({ ...ctx, now: 2_000 }, reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit && commit.type === "commit_result").toBe(true);
    if (!commit || commit.type !== "commit_result") return;
    expect(commit.result.standings).toHaveLength(4);
    expect(commit.result.standings.every((s) => s.rank === 1 && s.rawScore === 1000)).toBe(true);
    expect(commit.result.summary).toContain("share");
    expect((commit.result.highlights ?? []).map((h) => h.label)).toContain(
      "Joint team champions",
    );
  });

  it("does not crown a 0-point squad champion when no squad scores", () => {
    const ctx = makeContext({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
    });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        questionCount: 1,
        scoringMode: "flat",
        teamAssignments: { p1: terraId, p2: terraId, p3: sageId, p4: sageId },
      }),
    );
    const q = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const reveal = act({ ...ctx, now: 1_500 }, q.state, gmActor, { type: "gm_next" });
    expect(reveal.state.phase).toBe("reveal");
    const podium = act({ ...ctx, now: 2_000 }, reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.summary).toBe("No points were scored this trivia night.");
    const labels = (podium.state.podium?.highlights ?? []).map((h) => h.label);
    expect(labels).not.toContain("Joint team champions");
    expect(labels).not.toContain("Winning team");
    expect(labels.some((label) => /champion/i.test(label))).toBe(false);
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit && commit.type === "commit_result").toBe(true);
    if (!commit || commit.type !== "commit_result") return;
    expect(commit.result.summary).toBe("No points were scored this trivia night.");
    expect(commit.result.summary).not.toContain("0 points");
    expect((commit.result.highlights ?? []).some((h) => /champion/i.test(h.label))).toBe(false);
  });

  it("handles late joiners, disconnects, leaves and Playing -> Moderating without deadlock", () => {
    // Late joiner auto-assigned to smallest squad.
    const joinCtx = makeContext({ participants: [modGm, playerOne] });
    const joinState = triviaServerModule.createInitialState(
      joinCtx,
      teamsConfig({ autoAdvanceOnAllAnswered: false }),
    );
    expect(joinState.state.teams[0]?.memberIds).toEqual(["p1"]);
    expect(joinState.state.teams[1]?.memberIds).toEqual([]);
    const afterJoin = triviaServerModule.handleParticipantChange(joinCtx, joinState.state, {
      type: "joined",
      participant: playerTwo,
    });
    expect(afterJoin.state.teams.find((t) => t.id === sageId)?.memberIds).toEqual(["p2"]);

    // Disconnect: a squad whose only connected member drops stops blocking auto-advance.
    const dcCtx = makeContext({ participants: [modGm, playerOne, playerTwo, playerThree] });
    const dcInitial = triviaServerModule.createInitialState(
      dcCtx,
      teamsConfig({
        autoAdvanceOnAllAnswered: true,
        teamAssignments: { p1: terraId, p2: sageId, p3: sageId },
      }),
    );
    const dcStart = act({ ...dcCtx, now: 1_000 }, dcInitial.state, gmActor, {
      type: "gm_next",
    });
    const dcState = triviaServerModule.handleParticipantChange(dcCtx, dcStart.state, {
      type: "disconnected",
      participantId: "p1",
    }).state;
    expect(dcState.teams.find((t) => t.id === terraId)?.memberIds).toEqual(["p1"]);
    const lockedB = act({ ...dcCtx, now: 1_500 }, dcState, p2Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    expect(lockedB.state.phase).toBe("reveal");

    // Leave: departing player is removed from their squad and doesn't block play.
    const leaveCtx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const leaveInitial = triviaServerModule.createInitialState(
      leaveCtx,
      teamsConfig({
        autoAdvanceOnAllAnswered: true,
        teamAssignments: { p1: terraId, p2: sageId },
      }),
    );
    const leaveStart = act({ ...leaveCtx, now: 1_000 }, leaveInitial.state, gmActor, {
      type: "gm_next",
    });
    const leftState = triviaServerModule.handleParticipantChange(leaveCtx, leaveStart.state, {
      type: "left",
      participantId: "p1",
    }).state;
    // The empty squad is dropped so a late joiner cannot inherit it (R2-09).
    expect(leftState.teams.some((t) => t.id === terraId)).toBe(false);
    const p2Locks = act({ ...leaveCtx, now: 1_200 }, leftState, p2Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    expect(p2Locks.state.phase).toBe("reveal");

    // Playing GM -> Moderating keeps their squad seat, earned points, and doesn't deadlock
    // when they were the only member of their squad.
    const gmCtx = makeContext({
      participants: [modGm, playingGm, playerOne, playerTwo],
    });
    const gmInitial = triviaServerModule.createInitialState(
      gmCtx,
      teamsConfig({
        autoAdvanceOnAllAnswered: false,
        teamAssignments: { pgm: terraId, p1: sageId, p2: sageId },
      }),
    );
    const gmQ1 = act({ ...gmCtx, now: 1_000 }, gmInitial.state, gmActor, {
      type: "gm_next",
    });
    const pgmLock = act({ ...gmCtx, now: 1_100 }, gmQ1.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const gmReveal = act({ ...gmCtx, now: 1_500 }, pgmLock.state, gmActor, {
      type: "gm_next",
    });
    expect(gmReveal.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);

    const promoted = triviaServerModule.handleParticipantChange(gmCtx, gmReveal.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const promotedTeam = promoted.teams.find((t) => t.id === terraId);
    expect(promotedTeam?.memberIds).toEqual(["pgm"]);
    expect(promotedTeam?.score).toBe(1000);
    // The scored squad stays alive because its member already earned points
    // before switching to moderating, and is still in the room.
    const promotedEntries = triviaServerModule.getLeaderboard(promoted)?.entries ?? [];
    expect(promotedEntries.map((entry) => entry.id)).toEqual([terraId, sageId]);
    expect(promotedEntries.find((entry) => entry.id === terraId)).toMatchObject({
      score: 1000,
      rank: 1,
    });

    // Next question: pgm's squad has no competing members left, so sage-owls locking in
    // finalizes the question immediately even with auto-advance on.
    const nextConfig = { ...promoted.config, autoAdvanceOnAllAnswered: true };
    const nextState: TriviaState = { ...promoted, config: nextConfig };
    const q2 = act({ ...gmCtx, now: 20_000 }, nextState, gmActor, { type: "gm_next" });
    expect(q2.state.phase).toBe("question");
    const p1Lock = act({ ...gmCtx, now: 20_100 }, q2.state, p1Actor, {
      type: "submit_answer",
      boolValue: true,
    });
    expect(p1Lock.state.phase).toBe("reveal");
  });

  it("excludes emptied squads from podium rankings, highlights, standings and leaderboard", () => {
    const { ctx, state } = fourPlayerTeams({
      questionCount: 1,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const locked = act({ ...ctx, now: 1_500 }, state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const lockedSage = act({ ...ctx, now: 1_500 }, locked.state, p3Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const reveal = act({ ...ctx, now: 2_000 }, lockedSage.state, gmActor, { type: "gm_next" });
    expect(reveal.state.phase).toBe("reveal");
    expect(reveal.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);
    expect(reveal.state.teams.find((t) => t.id === sageId)?.score).toBe(1000);

    // Every member of the leading squad leaves before the podium.
    let afterLeave = triviaServerModule.handleParticipantChange(ctx, reveal.state, {
      type: "left",
      participantId: "p1",
    }).state;
    afterLeave = triviaServerModule.handleParticipantChange(ctx, afterLeave, {
      type: "left",
      participantId: "p2",
    }).state;
    expect(afterLeave.teams.some((t) => t.id === terraId)).toBe(false);

    const podium = act({ ...ctx, now: 3_000 }, afterLeave, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");

    const commit = (podium.effects ?? []).find((effect) => effect.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.summary).toContain("Sage Owls");
    expect(commit.result.summary).not.toContain("Terracotta Foxes");
    expect(commit.result.standings.map((standing) => standing.participantId).sort()).toEqual([
      "p3",
      "p4",
    ]);
    expect(commit.result.standings.every((standing) => standing.rank === 1)).toBe(true);
    for (const highlight of commit.result.highlights ?? []) {
      expect(highlight.value).not.toContain("Terracotta Foxes");
    }
    const podiumHighlights = podium.state.podium?.highlights ?? [];
    for (const highlight of podiumHighlights) {
      expect(highlight.value).not.toContain("Terracotta Foxes");
    }
    const board = triviaServerModule.getLeaderboard(podium.state);
    expect(board?.entries.map((entry) => entry.id)).toEqual([sageId]);
  });

  it("shows a clean No winner summary when all squads are emptied before the podium", () => {
    const { ctx, state } = fourPlayerTeams({
      questionCount: 1,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const locked = act({ ...ctx, now: 1_500 }, state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const reveal = act({ ...ctx, now: 2_000 }, locked.state, gmActor, { type: "gm_next" });
    let afterLeave = reveal.state;
    for (const participantId of ["p1", "p2", "p3", "p4"]) {
      afterLeave = triviaServerModule.handleParticipantChange(ctx, afterLeave, {
        type: "left",
        participantId,
      }).state;
    }
    expect(triviaServerModule.getLeaderboard(afterLeave)?.entries).toEqual([]);

    const podium = act({ ...ctx, now: 3_000 }, afterLeave, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const summary = podium.state.podium?.summary ?? "";
    expect(summary).toContain("No winner");
    expect(summary).not.toContain("Terracotta Foxes");
    expect(summary).not.toContain("Sage Owls");
    const labels = (podium.state.podium?.highlights ?? []).map((h) => h.label);
    expect(labels).not.toContain("Winning team");
    expect(labels).not.toContain("Joint team champions");
    expect(labels).not.toContain("Sharpest squad");

    const commit = (podium.effects ?? []).find((effect) => effect.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings).toEqual([]);
    expect(commit.result.summary).toContain("No winner");
  });
});


/* -------------------------------------------------------------------------- */
/* Round 2 live-verified regression fixes                                     */
/* -------------------------------------------------------------------------- */

describe("Round 2 regressions", () => {
  it("keeps locked-in submissions and speed bonus when a player switches to moderating during reveal", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const started = startGame(
      ctx,
      configWith({ scoringMode: "speed", autoAdvanceOnAllAnswered: false }),
    );
    const answered = act({ ...ctx, now: 11_000 }, started.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 0,
    });
    expect(answered.error).toBeUndefined();
    const revealed = act({ ...ctx, now: 12_000 }, answered.state, gmActor, { type: "gm_next" });
    expect(revealed.state.phase).toBe("reveal");
    expect(revealed.state.roundResults?.find((r) => r.participantId === "p1")?.speedBonus).toBe(0);

    const switched = triviaServerModule.handleParticipantChange(ctx, revealed.state, {
      type: "gm_changed",
      participantId: "p1",
      isGm: true,
      gmMode: "moderating",
    });
    expect(switched.state.submissions["p1"]).toBeDefined();
    expect(switched.state.submissions["p1"]?.submittedAt).toBe(11_000);
    const revealView = triviaServerModule.projectState(switched.state, p2Viewer);
    expect(revealView.reveal?.optionCounts).toEqual([1, 0, 0, 0]);

    const overridden = act({ ...ctx, now: 13_000 }, switched.state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: true,
    });
    expect(overridden.error).toBeUndefined();
    const result = overridden.state.roundResults?.find((r) => r.participantId === "p1");
    expect(result?.speedBonus).toBe(250);
    expect(result?.pointsAwarded).toBe(750);
  });

  it("excludes teams with zero competing members from scoring, leaderboard and podium commits", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const config = configWith({
      mode: "teams",
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: {
        pgm: "terracotta-foxes",
        p1: "sage-owls",
        p2: "sage-owls",
      },
      questionCount: 1,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const started = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, started.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    expect(locked.error).toBeUndefined();
    const switched = triviaServerModule.handleParticipantChange(ctx, locked.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const revealed = act({ ...ctx, now: 2_000 }, switched, gmActor, { type: "gm_next" });
    expect(revealed.state.phase).toBe("reveal");
    expect(
      revealed.state.teamRoundResults?.find((r) => r.teamId === "terracotta-foxes"),
    ).toBeUndefined();
    expect(revealed.state.teams.find((t) => t.id === "terracotta-foxes")?.score).toBe(0);
    expect(revealed.state.lastRoundDeltas["terracotta-foxes"]).toBeUndefined();
    expect(triviaServerModule.getLeaderboard(revealed.state)?.entries.map((e) => e.id)).toEqual([
      "sage-owls",
    ]);

    const podium = act({ ...ctx, now: 3_000 }, revealed.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.map((s) => s.participantId).sort()).toEqual(["p1", "p2"]);
    expect(commit.result.standings.every((s) => s.teamId === "sage-owls")).toBe(true);
    expect(commit.result.summary).not.toContain("Terracotta Foxes");
    expect(
      (podium.state.podium?.highlights ?? []).every((h) => !h.value.includes("Terracotta Foxes")),
    ).toBe(true);
  });

  it("keeps a scored squad alive and credits its moderating former member on the podium", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const config = configWith({
      mode: "teams",
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: {
        pgm: "terracotta-foxes",
        p1: "sage-owls",
        p2: "sage-owls",
      },
      questionCount: 2,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const q1Lock = act({ ...ctx, now: 1_100 }, q1.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const q1Reveal = act({ ...ctx, now: 1_500 }, q1Lock.state, gmActor, { type: "gm_next" });
    expect(q1Reveal.state.teams.find((t) => t.id === "terracotta-foxes")?.score).toBe(1000);

    const switched = triviaServerModule.handleParticipantChange(ctx, q1Reveal.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const q2 = act({ ...ctx, now: 25_000 }, switched, gmActor, { type: "gm_next" });
    expect(q2.state.phase).toBe("question");
    const q2Reveal = act({ ...ctx, now: 26_000 }, q2.state, gmActor, { type: "gm_next" });
    expect(q2Reveal.state.phase).toBe("reveal");
    expect(q2Reveal.state.teamRoundResults?.find((r) => r.teamId === "terracotta-foxes")).toBeUndefined();

    const podium = act({ ...ctx, now: 27_000 }, q2Reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.summary).toContain("Terracotta Foxes");
    expect(podium.state.podium?.summary).not.toContain("Sage Owls");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.map((s) => s.participantId).sort()).toEqual([
      "p1",
      "p2",
      "pgm",
    ]);
    expect(commit.result.standings.find((s) => s.participantId === "pgm")).toMatchObject({
      rawScore: 1000,
      rank: 1,
      teamId: "terracotta-foxes",
    });
    expect(commit.result.standings.find((s) => s.participantId === "p1")).toMatchObject({
      rawScore: 0,
      rank: 2,
      teamId: "sage-owls",
    });
  });

  it("blocks a GM who moderated the active question from answering after flipping back to playing", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne] });
    const started = startGame(
      ctx,
      configWith({ questionCount: 2, autoAdvanceOnAllAnswered: false }),
    );
    expect(started.state.questionModeratedByIds).toContain("gm");
    const modded = triviaServerModule.handleParticipantChange(ctx, started.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(modded.questionModeratedByIds).toContain("pgm");
    const flipped = triviaServerModule.handleParticipantChange(ctx, modded, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(flipped.questionModeratedByIds).toContain("pgm");

    const pgmActor: GameActor = { participantId: "pgm", isGm: true, gmMode: "playing" };
    const rejected = act(ctx, flipped, pgmActor, { type: "submit_answer", optionIndex: 1 });
    expect(rejected.error).toBe(
      "You moderated this question — you'll rejoin on the next question.",
    );
    expect(triviaServerModule.projectState(flipped, playingGmViewer).canAnswer).toBe(false);

    const revealed = act(ctx, flipped, gmActor, { type: "gm_next" }).state;
    const next = act(ctx, revealed, gmActor, { type: "gm_next" }).state;
    expect(next.phase).toBe("question");
    expect(next.questionIndex).toBe(1);
    expect(next.questionModeratedByIds).not.toContain("pgm");
    expect(triviaServerModule.projectState(next, playingGmViewer).canAnswer).toBe(true);
    const allowed = act(ctx, next, pgmActor, { type: "submit_answer", boolValue: true });
    expect(allowed.error).toBeUndefined();
    expect(allowed.state.submissions["pgm"]).toBeDefined();
  });

  it("never exposes moderatorSecret or question secrets during intro", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne] });
    const initial = triviaServerModule.createInitialState(ctx, configWith());
    for (const viewer of [playerViewer, moderatingViewer, playingGmViewer, stageViewer]) {
      const view = triviaServerModule.projectState(initial.state, viewer);
      expect(view.phase).toBe("intro");
      expect(view.currentQuestion).toBeNull();
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain("moderatorSecret");
      expect(serialized).not.toContain("correctIndex");
      expect(serialized).not.toContain("correctBool");
      expect(serialized).not.toContain("acceptedAnswers");
    }
  });
});


/* -------------------------------------------------------------------------- */
/* Round 3 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Round 3 regressions", () => {
  it("keeps a 1-member scored squad ranked after its member switches to moderating", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const config = configWith({
      mode: "teams",
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: { pgm: "terracotta-foxes", p1: "sage-owls", p2: "sage-owls" },
      questionCount: 2,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q1.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const revealed = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    expect(revealed.state.teams.find((t) => t.id === "terracotta-foxes")?.score).toBe(1000);

    const switched = triviaServerModule.handleParticipantChange(ctx, revealed.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const board = triviaServerModule.getLeaderboard(switched)?.entries ?? [];
    expect(board.map((entry) => entry.id)).toEqual(["terracotta-foxes", "sage-owls"]);
    expect(board.find((entry) => entry.id === "terracotta-foxes")).toMatchObject({
      score: 1000,
      rank: 1,
    });
    const view = triviaServerModule.projectState(switched, p2Viewer);
    expect(view.teams.some((team) => team.id === "terracotta-foxes")).toBe(true);

    const q2 = act({ ...ctx, now: 25_000 }, switched, gmActor, { type: "gm_next" });
    const q2Reveal = act({ ...ctx, now: 26_000 }, q2.state, gmActor, { type: "gm_next" });
    const podium = act({ ...ctx, now: 27_000 }, q2Reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "pgm")).toMatchObject({
      rawScore: 1000,
      rank: 1,
      teamId: "terracotta-foxes",
    });
  });

  it("drops a scored squad when all of its members leave (R4)", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const config = configWith({
      mode: "teams",
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: { pgm: "terracotta-foxes", p1: "sage-owls", p2: "sage-owls" },
      questionCount: 1,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q1.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const revealed = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    expect(revealed.state.teams.find((t) => t.id === "terracotta-foxes")?.score).toBe(1000);

    const left = triviaServerModule.handleParticipantChange(ctx, revealed.state, {
      type: "left",
      participantId: "pgm",
    }).state;
    expect(triviaServerModule.getLeaderboard(left)?.entries.map((entry) => entry.id)).toEqual([
      "sage-owls",
    ]);
    const podium = act({ ...ctx, now: 2_500 }, left, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "pgm")).toBe(false);
    expect(commit.result.summary).not.toContain("Terracotta Foxes");
  });

  it("ignores stale submit_answer and gm_override_answer with mismatched expectedQuestionIndex", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const started = startGame(
      ctx,
      configWith({ questionCount: 2, autoAdvanceOnAllAnswered: false }),
    );
    const staleSubmit = act(ctx, started.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
      expectedQuestionIndex: 1,
    });
    expect(staleSubmit.error).toBeUndefined();
    expect(staleSubmit.state.submissions["p1"]).toBeUndefined();

    const freshSubmit = act(ctx, started.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
      expectedQuestionIndex: 0,
    });
    expect(freshSubmit.error).toBeUndefined();
    expect(freshSubmit.state.submissions["p1"]?.optionIndex).toBe(1);

    const revealed = act(ctx, freshSubmit.state, gmActor, { type: "gm_next" });
    const staleOverride = act(ctx, revealed.state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: false,
      expectedQuestionIndex: 1,
    });
    expect(staleOverride.error).toBeUndefined();
    expect(staleOverride.state.players["p1"]?.score).toBe(1000);

    const freshOverride = act(ctx, revealed.state, gmActor, {
      type: "gm_override_answer",
      participantId: "p1",
      isCorrect: false,
      expectedQuestionIndex: 0,
    });
    expect(freshOverride.error).toBeUndefined();
    expect(freshOverride.state.players["p1"]?.score).toBe(0);
  });

  it("does not count a departed squad's lock-in in team reveal distributions or answered ids", () => {
    const playerThree = makeParticipant({
      id: "p3",
      nickname: "Kemi",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo, playerThree] });
    const config = configWith({
      mode: "teams",
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: { p1: "terracotta-foxes", p2: "sage-owls", p3: "sage-owls" },
      questionCount: 1,
      scoringMode: "flat",
      autoAdvanceOnAllAnswered: false,
    });
    const initial = triviaServerModule.createInitialState(ctx, config);
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q1.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const left = triviaServerModule.handleParticipantChange(ctx, locked.state, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(left.submissions["terracotta-foxes"]).toBeUndefined();

    const revealed = act({ ...ctx, now: 2_000 }, left, gmActor, { type: "gm_next" });
    expect(revealed.state.phase).toBe("reveal");
    const view = triviaServerModule.projectState(revealed.state, p2Viewer);
    expect(view.answeredTeamIds).toEqual([]);
    expect(view.answeredCount).toBe(0);
    expect(view.reveal?.optionCounts).toEqual([0, 0, 0, 0]);
    expect(view.reveal?.teamResults?.map((result) => result.teamId)).toEqual(["sage-owls"]);
    expect(
      revealed.state.teamRoundResults?.find((r) => r.teamId === "terracotta-foxes"),
    ).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Round 4 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Round 4 regressions", () => {
  const terraId = "terracotta-foxes";
  const sageId = "sage-owls";

  function teamsConfig(overrides: Partial<TriviaConfig> = {}): TriviaConfig {
    return configWith({
      mode: "teams",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: {},
      ...overrides,
    });
  }

  it("credits a GM override with no submission to a competing squad member (R2-02)", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        teamAssignments: { pgm: terraId, p1: sageId, p2: sageId },
        questionCount: 2,
        scoringMode: "flat",
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    expect(q1.state.phase).toBe("question");
    // Nobody answers; the reveal has no submission to attribute.
    const q1Reveal = act({ ...ctx, now: 2_000 }, q1.state, gmActor, { type: "gm_next" });
    expect(q1Reveal.state.phase).toBe("reveal");
    expect(q1Reveal.state.submissions[terraId]).toBeUndefined();

    const overridden = act({ ...ctx, now: 2_100 }, q1Reveal.state, gmActor, {
      type: "gm_override_answer",
      teamId: terraId,
      isCorrect: true,
    });
    expect(overridden.error).toBeUndefined();
    expect(overridden.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);
    expect(overridden.state.teamMemberPoints?.["pgm"]).toBe(1000);

    // The credited member can switch to moderating without dropping the squad.
    const switched = triviaServerModule.handleParticipantChange(ctx, overridden.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const board = triviaServerModule.getLeaderboard(switched)?.entries ?? [];
    expect(board.find((entry) => entry.id === terraId)).toMatchObject({
      score: 1000,
      rank: 1,
    });

    const q2 = act({ ...ctx, now: 25_000 }, switched, gmActor, { type: "gm_next" });
    const q2Reveal = act({ ...ctx, now: 26_000 }, q2.state, gmActor, { type: "gm_next" });
    const podium = act({ ...ctx, now: 27_000 }, q2Reveal.state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "pgm")).toMatchObject({
      rawScore: 1000,
      teamId: terraId,
    });
  });

  it("keeps the live locked-in denominator to squads that can still lock in (R2-08)", () => {
    const ctx = makeContext({ participants: [modGm, playingGm, playerOne, playerTwo] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        teamAssignments: { pgm: terraId, p1: sageId, p2: sageId },
        questionCount: 2,
        scoringMode: "flat",
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q1.state, playingGmActor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const q1Reveal = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    expect(q1Reveal.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);

    const switched = triviaServerModule.handleParticipantChange(ctx, q1Reveal.state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;

    const q2 = act({ ...ctx, now: 25_000 }, switched, gmActor, { type: "gm_next" });
    expect(q2.state.phase).toBe("question");
    const liveView = triviaServerModule.projectState(q2.state, p2Viewer);
    // Only Sage Owls can lock in, while retired Terracotta Foxes stay in standings.
    expect(liveView.totalCompeting).toBe(1);
    expect(liveView.totalTeams).toBe(2);
    expect(liveView.teams.map((team) => team.id)).toEqual([terraId, sageId]);

    const sageLock = act({ ...ctx, now: 25_500 }, q2.state, p2Actor, {
      type: "submit_answer",
      boolValue: true,
    });
    expect(sageLock.error).toBeUndefined();
    expect(sageLock.state.phase).toBe("question");
    const duringLock = triviaServerModule.projectState(sageLock.state, p2Viewer);
    expect(duringLock.answeredCount).toBe(1);
    expect(duringLock.totalCompeting).toBe(1);
  });

  it("drops an emptied squad so a late joiner cannot inherit its points (R2-09)", () => {
    const playerThree = makeParticipant({
      id: "p3",
      nickname: "Kemi",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const lateJoiner = makeParticipant({
      id: "p4",
      nickname: "Tunde",
      avatarColor: "ochre",
      avatarIcon: "op_rico",
    });
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo, playerThree] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      teamsConfig({
        teamAssignments: { p1: terraId, p2: sageId, p3: sageId },
        questionCount: 2,
        scoringMode: "flat",
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const q1 = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" });
    const locked = act({ ...ctx, now: 1_100 }, q1.state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    });
    const revealed = act({ ...ctx, now: 1_500 }, locked.state, gmActor, { type: "gm_next" });
    expect(revealed.state.teams.find((t) => t.id === terraId)?.score).toBe(1000);

    const left = triviaServerModule.handleParticipantChange(ctx, revealed.state, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(left.teams.some((t) => t.id === terraId)).toBe(false);

    const joined = triviaServerModule.handleParticipantChange(ctx, left, {
      type: "joined",
      participant: lateJoiner,
    }).state;
    expect(joined.teams.some((t) => t.id === terraId)).toBe(false);
    expect(joined.teams.find((t) => t.id === sageId)?.memberIds).toEqual([
      "p2",
      "p3",
      "p4",
    ]);
    const board = triviaServerModule.getLeaderboard(joined)?.entries ?? [];
    expect(board.map((entry) => entry.id)).toEqual([sageId]);
    expect(board[0]?.score).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  const r5Terra = "terracotta-foxes";
  const r5Sage = "sage-owls";
  const r5TeamsConfig = (overrides: Partial<TriviaConfig> = {}): TriviaConfig =>
    configWith({
      mode: "teams",
      useRoomTeams: true,
      teamCount: 2,
      teamNames: ["Terracotta Foxes", "Sage Owls"],
      teamAssignments: {},
      ...overrides,
    });

  it("auto-reveals on resume when every remaining connected competitor has answered (R5-02)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const { state } = startGame(ctx, configWith({ autoAdvanceOnAllAnswered: true }));
    const answered = act({ ...ctx, now: 1_500 }, state, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    expect(answered.phase).toBe("question");

    const paused = act({ ...ctx, now: 2_000 }, answered, gmActor, { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect((paused.effects ?? []).some((effect) => effect.type === "pause_timer")).toBe(true);

    // The only holdout drops while paused — everyone still connected has answered.
    const withoutP2 = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_200 },
      paused.state,
      { type: "disconnected", participantId: "p2" },
    ).state;
    expect(withoutP2.phase).toBe("question");
    expect(withoutP2.paused).toBe(true);

    const resumed = act({ ...ctx, now: 3_000 }, withoutP2, gmActor, { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.phase).toBe("reveal");
    expect(resumed.state.paused).toBe(false);
    expect((resumed.effects ?? []).some((effect) => effect.type === "resume_timer")).toBe(false);
  });

  it("never slots a late joiner onto a retained score-only squad (R5-05)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      r5TeamsConfig({
        teamAssignments: { p1: r5Terra, p2: r5Sage },
        questionCount: 2,
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const question = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" }).state;
    const locked = act({ ...ctx, now: 1_100 }, question, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    const revealed = act({ ...ctx, now: 1_500 }, locked, gmActor, { type: "gm_next" }).state;
    expect(revealed.teams.find((t) => t.id === r5Terra)?.score).toBeGreaterThan(0);

    // p1 becomes a moderating GM, keeping their seat + points on Terracotta.
    const moderated = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_000 },
      revealed,
      { type: "gm_changed", participantId: "p1", isGm: true, gmMode: "moderating" },
    ).state;
    expect(moderated.teams.find((t) => t.id === r5Terra)?.memberIds).toEqual(["p1"]);

    const lateJoiner = makeParticipant({
      id: "p3",
      nickname: "Late",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const joined = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_100 },
      moderated,
      { type: "joined", participant: lateJoiner },
    ).state;
    expect(joined.teams.find((t) => t.id === r5Terra)?.memberIds).toEqual(["p1"]);
    expect(joined.teams.find((t) => t.id === r5Sage)?.memberIds).toEqual(["p2", "p3"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 8 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Round 8 regressions", () => {
  it("restores a real 0-score solo competitor through Playing -> Moderating -> Playing at the podium (R8-03)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    let state = startGame(ctx, configWith({ questionCount: 1 })).state;
    state = act(ctx, state, gmActor, { type: "gm_next" }).state; // reveal
    const podium = act(ctx, state, gmActor, { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.players["p2"]?.score).toBe(0);

    const moderating = triviaServerModule.handleParticipantChange(ctx, podium.state, {
      type: "gm_changed",
      participantId: "p2",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderating.players["p2"]).toBeUndefined();

    const restored = triviaServerModule.handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: "p2",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(restored.players["p2"]).toEqual({
      participantId: "p2",
      score: 0,
      streak: 0,
      correctCount: 0,
      bestStreak: 0,
    });
    expect(
      triviaServerModule.getLeaderboard(restored)?.entries.map((entry) => entry.id),
    ).toEqual(["p1", "p2"]);

    // Never-competing moderators and brand-new post-podium joiners stay blocked.
    const late = makeParticipant({ id: "late", nickname: "Late" });
    const joined = triviaServerModule.handleParticipantChange(ctx, restored, {
      type: "joined",
      participant: late,
    }).state;
    const afterGm = triviaServerModule.handleParticipantChange(ctx, joined, {
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(afterGm.players["gm"]).toBeUndefined();
    expect(afterGm.players["late"]).toBeUndefined();
  });

  it("rebuilds retired squads for a late joiner and gates canAnswer on a squad seat (R8-05)", () => {
    const ctx = makeContext({ participants: [modGm, playerOne] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      configWith({
        mode: "teams",
        teamCount: 2,
        teamNames: ["Terracotta Foxes", "Sage Owls"],
        teamAssignments: { p1: "terracotta-foxes" },
        questionCount: 2,
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const question = act({ ...ctx, now: 1_000 }, initial.state, gmActor, {
      type: "gm_next",
    }).state;
    const emptied = triviaServerModule.handleParticipantChange(ctx, question, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(emptied.teams).toHaveLength(0);

    const late = makeParticipant({
      id: "late",
      nickname: "Late",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const joined = triviaServerModule.handleParticipantChange(ctx, emptied, {
      type: "joined",
      participant: late,
    }).state;
    expect(joined.teams.length).toBeGreaterThan(0);
    const seatedTeam = joined.teams.find((team) => team.memberIds.includes("late"));
    expect(seatedTeam).toBeDefined();
    const lateViewer: StateViewer = {
      kind: "participant",
      participantId: "late",
      isGm: false,
      gmMode: "playing",
    };
    const view = triviaServerModule.projectState(joined, lateViewer);
    expect(view.myTeamId).toBe(seatedTeam?.id ?? null);
    expect(view.canAnswer).toBe(true);

    const seatlessView = triviaServerModule.projectState({ ...joined, teams: [] }, lateViewer);
    expect(seatlessView.myTeamId).toBeNull();
    expect(seatlessView.canAnswer).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 9 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 9 regressions", () => {
  it("R9-01: late joiner never inherits a retained score-only squad when the other squad left", () => {
    const terra = "terracotta-foxes";
    const sage = "sage-owls";
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      configWith({
        mode: "teams",
        useRoomTeams: true,
        teamCount: 2,
        teamNames: ["Terracotta Foxes", "Sage Owls"],
        teamAssignments: { p1: terra, p2: sage },
        questionCount: 2,
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const question = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" }).state;
    const locked = act({ ...ctx, now: 1_100 }, question, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    const revealed = act({ ...ctx, now: 1_500 }, locked, gmActor, { type: "gm_next" }).state;
    expect(revealed.teams.find((team) => team.id === terra)?.score).toBeGreaterThan(0);

    // Team B (Terracotta) scores then p1 moderates, leaving a score-only squad.
    const moderated = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_000 },
      revealed,
      { type: "gm_changed", participantId: "p1", isGm: true, gmMode: "moderating" },
    ).state;
    expect(moderated.teams.find((team) => team.id === terra)?.score).toBeGreaterThan(0);

    // Team A (Sage, 0 pts) leaves -> its squad is retired.
    const afterLeave = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_100 },
      moderated,
      { type: "left", participantId: "p2" },
    ).state;
    expect(afterLeave.teams.map((team) => team.id)).toEqual([terra]);

    // Late joiner gets a fresh 0-score squad instead of inheriting Terracotta's points.
    const lateJoiner = makeParticipant({
      id: "p3",
      nickname: "Late",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const joined = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_200 },
      afterLeave,
      { type: "joined", participant: lateJoiner },
    ).state;
    const lateTeam = joined.teams.find((team) => team.memberIds.includes("p3"));
    expect(lateTeam).toBeDefined();
    expect(lateTeam?.id).toBe(sage);
    expect(lateTeam?.score).toBe(0);
    expect(joined.teams.find((team) => team.id === terra)).toMatchObject({
      memberIds: ["p1"],
    });
    expect(joined.teams.find((team) => team.id === terra)?.score).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 10 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 10 regressions", () => {
  it("R10-01: fresh squad reusing a retired preset id clears stale delta and rank history", () => {
    const terra = TEAM_PRESETS[0].id;
    const sage = TEAM_PRESETS[1].id;
    const cobalt = TEAM_PRESETS[2].id;
    const playerThree = makeParticipant({
      id: "p3",
      nickname: "Cy",
      avatarColor: "cobalt",
      avatarIcon: "op_nova",
    });
    const p3Actor: GameActor = { participantId: "p3", isGm: false, gmMode: "playing" };
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo, playerThree] });
    const initial = triviaServerModule.createInitialState(
      ctx,
      configWith({
        mode: "teams",
        useRoomTeams: true,
        teamCount: 3,
        teamAssignments: { p1: terra, p2: sage, p3: cobalt },
        questionCount: 2,
        autoAdvanceOnAllAnswered: false,
      }),
    );
    const question = act({ ...ctx, now: 1_000 }, initial.state, gmActor, { type: "gm_next" }).state;
    let locked = act({ ...ctx, now: 1_100 }, question, p1Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    locked = act({ ...ctx, now: 1_150 }, locked, p2Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    locked = act({ ...ctx, now: 1_200 }, locked, p3Actor, {
      type: "submit_answer",
      optionIndex: 1,
    }).state;
    const revealed = act({ ...ctx, now: 1_500 }, locked, gmActor, { type: "gm_next" }).state;
    expect(revealed.lastRoundDeltas[cobalt]).toBeGreaterThan(0);
    expect(revealed.previousRanks[cobalt]).toBeDefined();
    expect(revealed.teams.find((team) => team.id === cobalt)?.score).toBeGreaterThan(0);

    // A and B moderate -> retained score-only squads. C is kicked -> retired.
    let next = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_000 },
      revealed,
      { type: "gm_changed", participantId: "p1", isGm: true, gmMode: "moderating" },
    ).state;
    next = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_050 },
      next,
      { type: "gm_changed", participantId: "p2", isGm: true, gmMode: "moderating" },
    ).state;
    next = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_100 },
      next,
      { type: "left", participantId: "p3" },
    ).state;
    expect(next.teams.map((team) => team.id)).toEqual([terra, sage]);

    // Newcomer gets a fresh Team C (reusing the retired preset id) with zero stale history.
    const lateJoiner = makeParticipant({
      id: "p4",
      nickname: "Late",
      avatarColor: "ochre",
      avatarIcon: "op_rico",
    });
    const joined = triviaServerModule.handleParticipantChange(
      { ...ctx, now: 2_200 },
      next,
      { type: "joined", participant: lateJoiner },
    ).state;
    const freshTeam = joined.teams.find((team) => team.memberIds.includes("p4"));
    expect(freshTeam).toBeDefined();
    expect(freshTeam?.id).toBe(cobalt);
    expect(freshTeam?.score).toBe(0);

    const board = triviaServerModule.getLeaderboard(joined);
    const freshEntry = board?.entries.find((entry) => entry.id === cobalt);
    expect(freshEntry).toBeDefined();
    expect(freshEntry?.delta).toBe(0);
    expect(freshEntry?.previousRank).toBeUndefined();

    // Fresh squad must NOT inherit the departed squad's reveal result or allow GM override.
    expect(joined.teamRoundResults?.some((r) => r.teamId === cobalt)).toBe(false);
    const p4View = triviaServerModule.projectState(joined, {
      kind: "participant",
      participantId: "p4",
      isGm: false,
      gmMode: "playing",
    });
    expect(p4View.myRoundResult).toBeNull();
    expect(p4View.reveal?.teamResults?.some((r) => r.teamId === cobalt)).toBe(false);
    const overrideRes = act({ ...ctx, now: 2_300 }, joined, gmActor, {
      type: "gm_override_answer",
      teamId: cobalt,
      isCorrect: true,
    });
    expect(overrideRes.error).toBeTruthy();
  });
});
