import type {
  GameActor,
  GameContext,
  GameParticipant,
} from "@raucous/game-sdk";
import {
  RiddleItemSchema,
  type ContentPackFull,
  type ContentPackMeta,
  type RiddleItem,
} from "@raucous/shared";
import { describe, expect, it } from "vitest";

import {
  RIDDLES_DEFAULT_CONFIG,
  RIDDLES_MANIFEST,
  computeRiddlePoints,
  isRiddlePoolLimited,
  matchRiddleAnswer,
  normalizeRiddleText,
  resolveDealtRiddleCount,
  resolveOverrideConfirmTap,
  synthesizeRiddleHint,
  type RiddlesConfig,
  type RiddlesPlayerView,
  type RiddlesStageView,
} from "../shared";
import {
  FFA_MAX_GUESSES,
  RIDDLES_TIMER_ID,
  riddlesServerModule,
  type RiddlesState,
} from "../server/engine";
import { RIDDLES_BUILTIN_PACKS } from "../server/packs";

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
const playerOne = makeParticipant({
  id: "p1",
  nickname: "Ada",
  avatarColor: "terracotta",
  avatarIcon: "op_shade",
});
const playerTwo = makeParticipant({
  id: "p2",
  nickname: "Grace",
  avatarColor: "sage",
  avatarIcon: "op_scout",
});
const playerThree = makeParticipant({
  id: "p3",
  nickname: "Tobi",
  avatarColor: "cobalt",
  avatarIcon: "op_nova",
});
const playerFour = makeParticipant({
  id: "p4",
  nickname: "Zainab",
  avatarColor: "ochre",
  avatarIcon: "op_luna",
});
const playerFive = makeParticipant({
  id: "p5",
  nickname: "Chinedu",
  avatarColor: "plum",
  avatarIcon: "op_nova",
});

const gmActor: GameActor = { participantId: "gm", isGm: true, gmMode: "moderating" };
const playingGmActor: GameActor = {
  participantId: "pgm",
  isGm: true,
  gmMode: "playing",
};
const p1Actor: GameActor = { participantId: "p1", isGm: false, gmMode: "playing" };
const p2Actor: GameActor = { participantId: "p2", isGm: false, gmMode: "playing" };
const p3Actor: GameActor = { participantId: "p3", isGm: false, gmMode: "playing" };
const p4Actor: GameActor = { participantId: "p4", isGm: false, gmMode: "playing" };

const fixtureItems: RiddleItem[] = [
  {
    id: "fix-1",
    riddle: "I tag along behind you on sunny streets but disappear when lamps go out. What am I?",
    answer: "shadow",
    aliases: ["shadows", "a shadow"],
    hint: "A dark shape on the ground.",
    explanation: "Cast whenever something blocks bright rays.",
    category: "Test",
    difficulty: "easy",
  },
  {
    id: "fix-2",
    riddle: "Shout into a canyon and I throw your own words straight back at you. What am I?",
    answer: "echo",
    aliases: ["an echo", "echoes"],
    hint: "The canyon repeats your voice.",
    explanation: "Sound waves bounce off canyon walls.",
    category: "Test",
    difficulty: "medium",
  },
  {
    id: "fix-3",
    riddle: "I stand on a wick and burn down slowly as my crown of flame melts. What am I?",
    answer: "candle",
    aliases: ["a candle", "candles"],
    hint: "Wax with a tiny flame on top.",
    explanation: "Wax melts away as the wick burns.",
    category: "Test",
    difficulty: "hard",
  },
];

function makePack(
  id: string,
  items: RiddleItem[],
  overrides: Partial<ContentPackFull<RiddleItem>> = {},
): ContentPackFull<RiddleItem> {
  return {
    id,
    gameId: "riddles",
    title: "Fixture Pack",
    description: "Test riddle pack",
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

const fixturePack = makePack("fixture", fixtureItems);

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
    roomCode: "RIDDLE",
    now: options.now ?? 1_000,
    random: options.random ?? (() => 0.42),
    participants: options.participants ?? [modGm, playerOne],
    packs: {
      getPack: (packId) => packs.find((pack) => pack.id === packId) ?? null,
      listPacks: (gameId) =>
        packs.filter((pack) => pack.gameId === gameId).map((pack) => metaOf(pack)),
    },
  };
}

function baseConfig(overrides: Partial<RiddlesConfig> = {}): RiddlesConfig {
  return {
    ...RIDDLES_DEFAULT_CONFIG,
    packIds: ["fixture"],
    riddleCount: 3,
    turnSeconds: 30,
    stealSeconds: 15,
    hintsEnabled: true,
    difficulty: "all",
    autoAdvance: false,
    ...overrides,
  };
}

function startGame(options: {
  participants: GameParticipant[];
  config?: Partial<RiddlesConfig>;
  packs?: ContentPackFull[];
  now?: number;
  random?: () => number;
  start?: boolean;
}): { state: RiddlesState; ctx: GameContext } {
  const ctx = makeContext({
    participants: options.participants,
    packs: options.packs,
    now: options.now,
    random: options.random,
  });
  const created = riddlesServerModule.createInitialState(
    ctx,
    baseConfig(options.config ?? {}),
  );
  if (created.error) throw new Error(created.error);
  let state = created.state;
  if (options.start !== false) {
    const started = riddlesServerModule.handleAction(ctx, state, gmActor, { type: "gm_start" });
    if (started.error) throw new Error(started.error);
    state = started.state;
  }
  return { state, ctx };
}

function act(
  state: RiddlesState,
  ctx: GameContext,
  actor: GameActor,
  action: Parameters<typeof riddlesServerModule.handleAction>[3],
) {
  return riddlesServerModule.handleAction(ctx, state, actor, action);
}

function project(
  state: RiddlesState,
  viewer: Parameters<typeof riddlesServerModule.projectState>[1],
): RiddlesPlayerView | RiddlesStageView {
  return riddlesServerModule.projectState(state, viewer) as
    | RiddlesPlayerView
    | RiddlesStageView;
}

function playerView(state: RiddlesState, participantId: string, isGm = false, gmMode: "playing" | "moderating" = "playing"): RiddlesPlayerView {
  return project(state, {
    kind: "participant",
    participantId,
    isGm,
    gmMode,
  }) as RiddlesPlayerView;
}

function stageView(state: RiddlesState): RiddlesStageView {
  return project(state, { kind: "stage" }) as RiddlesStageView;
}

function currentRiddle(state: RiddlesState) {
  const riddle = state.riddles[state.riddleIndex];
  if (!riddle) throw new Error("No current riddle");
  return riddle;
}

/* -------------------------------------------------------------------------- */
/* Smart answer matcher & hint helpers                                        */
/* -------------------------------------------------------------------------- */

describe("matchRiddleAnswer & synthesizeRiddleHint", () => {
  it("matches exact answers and strips conversational prefixes and articles", () => {
    expect(matchRiddleAnswer("shadow", "shadow")).toEqual({ matched: true, matchKind: "exact" });
    expect(matchRiddleAnswer("It's a shadow!", "shadow").matched).toBe(true);
    expect(matchRiddleAnswer("the echo", "echo").matched).toBe(true);
    expect(matchRiddleAnswer("  A   CANDLE  ", "candle").matched).toBe(true);
  });

  it("accepts plurals and singular forms", () => {
    expect(matchRiddleAnswer("shadows", "shadow").matched).toBe(true);
    expect(matchRiddleAnswer("candle", "candles").matched).toBe(true);
    expect(matchRiddleAnswer("footprints", "footsteps", ["footprint"]).matched).toBe(true);
    expect(matchRiddleAnswer("mosquitoes", "mosquito", ["mozzie"]).matched).toBe(true);
  });

  it("accepts -se/-ze plurals and genuine -es endings without stripping them wrongly", () => {
    const pairs: Array<[string, string]> = [
      ["roses", "rose"],
      ["noses", "nose"],
      ["houses", "house"],
      ["prizes", "prize"],
      ["glasses", "glass"],
      ["boxes", "box"],
      ["watches", "watch"],
      ["brushes", "brush"],
      ["bushes", "bush"],
      ["buzzes", "buzz"],
      ["shoes", "shoe"],
    ];
    for (const [guess, answer] of pairs) {
      const result = matchRiddleAnswer(guess, answer);
      expect(result.matched, `${guess} -> ${answer}`).toBe(true);
      expect(result.matchKind, `${guess} -> ${answer}`).toBe("plural");
    }
  });

  it("computes effective dealt riddle count and override confirm tap transitions", () => {
    expect(resolveDealtRiddleCount(5, 1)).toBe(1);
    expect(resolveDealtRiddleCount(5, 8)).toBe(5);
    expect(resolveDealtRiddleCount(5, 0)).toBe(5);
    expect(isRiddlePoolLimited(5, 1)).toBe(true);
    expect(isRiddlePoolLimited(5, 5)).toBe(false);
    expect(isRiddlePoolLimited(5, 0)).toBe(false);
    expect(resolveOverrideConfirmTap(null, "att-1")).toEqual({
      armedAttemptId: "att-1",
      confirmed: false,
    });
    expect(resolveOverrideConfirmTap("att-1", "att-1")).toEqual({
      armedAttemptId: null,
      confirmed: true,
    });
    expect(resolveOverrideConfirmTap("att-1", "att-2")).toEqual({
      armedAttemptId: "att-2",
      confirmed: false,
    });
  });

  it("canonicalizes digits and number words", () => {
    expect(
      matchRiddleAnswer("all 12 months", "all of them", ["all twelve months"]).matched,
    ).toBe(true);
    expect(matchRiddleAnswer("12", "all twelve months", ["12"]).matched).toBe(true);
    expect(matchRiddleAnswer("twenty eight", "28").matched).toBe(true);
  });

  it("accepts reordered two-word answers", () => {
    expect(
      matchRiddleAnswer("bridge mainland third", "third mainland bridge", ["third mainland"]).matched,
    ).toBe(true);
    expect(matchRiddleAnswer("cards of deck", "deck of cards", []).matched).toBe(true);
    expect(matchRiddleAnswer("car race", "racecar", ["race car"]).matched).toBe(true);
  });

  it("tolerates one or two close typos on longer answers only", () => {
    expect(matchRiddleAnswer("candl", "candle").matched).toBe(true);
    expect(matchRiddleAnswer("generater", "generator").matched).toBe(true);
    expect(matchRiddleAnswer("elecricity", "electricity").matched).toBe(true);
    expect(matchRiddleAnswer("elektriciti", "electricity").matched).toBe(true);
    expect(matchRiddleAnswer("elecriciti", "electricity").matched).toBe(true);
  });

  it("never applies fuzzy tolerance to short answers (4 chars or fewer)", () => {
    expect(matchRiddleAnswer("corn", "coin").matched).toBe(false);
    expect(matchRiddleAnswer("boon", "moon").matched).toBe(false);
    expect(matchRiddleAnswer("tone", "ton").matched).toBe(false);
    expect(matchRiddleAnswer("ship", "shop").matched).toBe(false);
    expect(matchRiddleAnswer("corn", "coin").matched).toBe(false);
  });

  it("rejects unrelated guesses cleanly", () => {
    expect(matchRiddleAnswer("banana", "candle").matched).toBe(false);
    expect(matchRiddleAnswer("   ", "candle").matched).toBe(false);
  });

  it("synthesizes safe hints when no custom hint is supplied", () => {
    expect(synthesizeRiddleHint("candle", "Wax with a tiny flame.")).toBe(
      "Wax with a tiny flame.",
    );
    expect(synthesizeRiddleHint("candle")).toBe('Starts with "C" · 6 letters');
    expect(synthesizeRiddleHint("third mainland bridge")).toBe(
      '3 words (5 + 8 + 6 letters) · starts with "T"',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Built-in packs                                                             */
/* -------------------------------------------------------------------------- */

describe("RIDDLES_BUILTIN_PACKS", () => {
  it("ships 6 valid built-in packs with Global and Nigeria editions", () => {
    expect(RIDDLES_BUILTIN_PACKS).toHaveLength(6);
    expect(RIDDLES_BUILTIN_PACKS.map((pack) => pack.id)).toEqual([
      "riddles-classic-global",
      "riddles-naija-folktale",
      "riddles-wordplay-puns",
      "riddles-lateral-trick",
      "riddles-everyday-objects",
      "riddles-naija-brainbusters",
    ]);
    const categories = new Set(RIDDLES_BUILTIN_PACKS.map((pack) => pack.category));
    expect(categories.has("Global")).toBe(true);
    expect(categories.has("Nigeria")).toBe(true);

    let totalItems = 0;
    const seenIds = new Set<string>();
    const seenAnswers = new Map<string, string>();
    const seenPrompts = new Map<string, string>();

    for (const pack of RIDDLES_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("riddles");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.authorProfileId).toBeNull();
      expect(pack.authorName).toBeNull();
      expect(pack.createdAt).toBe(0);
      expect(pack.updatedAt).toBe(0);
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(18);
      totalItems += pack.items.length;

      const difficulties = new Set<string>();

      for (const rawItem of pack.items) {
        const parsed = RiddleItemSchema.safeParse(rawItem);
        if (!parsed.success) {
          throw new Error(`${pack.id} item schema: ${JSON.stringify(parsed.error.issues)}`);
        }
        const item = parsed.data;
        expect(seenIds.has(item.id), `duplicate id ${item.id}`).toBe(false);
        seenIds.add(item.id);
        const normAnswer = normalizeRiddleText(item.answer);
        expect(
          seenAnswers.has(normAnswer),
          `duplicate canonical answer "${item.answer}" in ${item.id} (already in ${seenAnswers.get(normAnswer)})`,
        ).toBe(false);
        seenAnswers.set(normAnswer, item.id);
        const normPrompt = normalizeRiddleText(item.riddle);
        expect(
          seenPrompts.has(normPrompt),
          `duplicate riddle prompt in ${item.id} (already in ${seenPrompts.get(normPrompt)})`,
        ).toBe(false);
        seenPrompts.set(normPrompt, item.id);
        expect(item.riddle.length).toBeGreaterThanOrEqual(15);
        expect(item.answer.length).toBeGreaterThan(0);
        expect(item.aliases.length).toBeGreaterThan(0);
        expect(item.hint && item.hint.length > 0).toBe(true);
        expect(item.explanation && item.explanation.length > 0).toBe(true);
        difficulties.add(item.difficulty);

        const hintNorm = ` ${normalizeRiddleText(item.hint ?? "")} `;
        for (const candidate of [item.answer, ...item.aliases]) {
          const candidateNorm = normalizeRiddleText(candidate);
          if (!candidateNorm || candidateNorm.length < 2) continue;
          expect(
            hintNorm.includes(` ${candidateNorm} `),
            `hint for ${item.id} leaks "${candidate}": "${item.hint}"`,
          ).toBe(false);
        }
      }
      expect(difficulties.size).toBeGreaterThanOrEqual(2);
    }

    expect(totalItems).toBeGreaterThanOrEqual(120);
  });

  it("locks in enriched pack sizes with zero duplicate ids, prompts or answers across all packs", () => {
    expect(RIDDLES_BUILTIN_PACKS.map((pack) => [pack.id, pack.items.length])).toEqual([
      ["riddles-classic-global", 35],
      ["riddles-naija-folktale", 32],
      ["riddles-wordplay-puns", 34],
      ["riddles-lateral-trick", 34],
      ["riddles-everyday-objects", 34],
      ["riddles-naija-brainbusters", 30],
    ]);

    const allItems = RIDDLES_BUILTIN_PACKS.flatMap((pack) => pack.items);
    expect(allItems).toHaveLength(199);

    const idOwners = new Map<string, string>();
    const answerOwners = new Map<string, string>();
    const promptOwners = new Map<string, string>();
    for (const pack of RIDDLES_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(idOwners.has(item.id), `duplicate id ${item.id}`).toBe(false);
        idOwners.set(item.id, pack.id);

        const answerKey = normalizeRiddleText(item.answer);
        expect(
          answerOwners.has(answerKey),
          `duplicate canonical answer "${item.answer}" in ${item.id} (already in ${answerOwners.get(answerKey)})`,
        ).toBe(false);
        answerOwners.set(answerKey, item.id);

        const promptKey = normalizeRiddleText(item.riddle);
        expect(
          promptOwners.has(promptKey),
          `duplicate riddle prompt in ${item.id} (already in ${promptOwners.get(promptKey)})`,
        ).toBe(false);
        promptOwners.set(promptKey, item.id);
      }
    }
    expect(idOwners.size).toBe(199);
    expect(answerOwners.size).toBe(199);
    expect(promptOwners.size).toBe(199);
  });

  it("matches natural variations against every built-in riddle answer", () => {
    for (const pack of RIDDLES_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(matchRiddleAnswer(item.answer.toUpperCase(), item.answer, item.aliases).matched).toBe(
          true,
        );
        if (item.aliases.length > 0) {
          const alias = item.aliases[0];
          if (alias) {
            expect(matchRiddleAnswer(alias, item.answer, item.aliases).matched).toBe(true);
          }
        }
      }
    }
  });

  it("aggregates all built-in packs when packIds is empty", () => {
    const { state } = startGame({
      participants: [modGm, playerOne],
      config: { packIds: [], riddleCount: 10, mode: "solo" },
      start: false,
    });
    expect(state.riddles).toHaveLength(10);
    expect(state.packTitles.length).toBeGreaterThan(0);
    expect(state.packTitles).toContain("Classic Brainteasers");
  });
});

/* -------------------------------------------------------------------------- */
/* Solo mode                                                                  */
/* -------------------------------------------------------------------------- */

describe("Solo mode", () => {
  it("rejects zero-width-only guesses and strips them from real answers (P3-7)", () => {
    const { state, ctx } = startGame({
      participants: [modGm, playerOne],
      config: { mode: "solo", riddleCount: 2, turnSeconds: 30 },
    });
    expect(state.phase).toBe("answering");

    const blank = act(state, ctx, p1Actor, {
      type: "submit_answer",
      guess: "\u200B\u200C\u200D\u2060\uFEFF",
    });
    expect(blank.error).toBe("Type an answer first.");
    expect(blank.state).toBe(state);
    expect(blank.state.phase).toBe("answering");

    const r1 = currentRiddle(state);
    const solved = act(state, ctx, p1Actor, {
      type: "submit_answer",
      guess: `\u200B${r1.answer}\u2060`,
    });
    expect(solved.error).toBeUndefined();
    expect(solved.state.phase).toBe("reveal");
    expect(solved.state.reveal?.outcome).toBe("solved");
  });

  it("runs sequentially with wrong reveal, hint penalty, streak bonus, and finish commit", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne],
      config: { mode: "solo", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p1");

    // Riddle 1: wrong guess ends the solo riddle and resets streak.
    const r1 = currentRiddle(state);
    const wrong = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" });
    expect(wrong.error).toBeUndefined();
    state = wrong.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    const reveal1 = playerView(state, "p1").reveal;
    expect(reveal1?.answer).toBe(r1.answer);
    expect(reveal1?.aliases).toEqual(r1.aliases);
    expect(reveal1?.explanation).toBe(r1.explanation);
    expect(state.players.p1?.score).toBe(0);
    expect(state.players.p1?.streak).toBe(0);
    expect((wrong.effects ?? []).some((effect) => effect.type === "clear_timer")).toBe(true);

    // Advance to riddle 2.
    const next1 = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    expect(next1.error).toBeUndefined();
    state = next1.state;
    expect(state.phase).toBe("answering");
    expect(state.riddleIndex).toBe(1);
    const r2 = currentRiddle(state);

    // Hint reveal + correct answer.
    const hintRes = act(state, ctx, p1Actor, { type: "use_hint" });
    expect(hintRes.error).toBeUndefined();
    state = hintRes.state;
    expect(state.hintRevealed).toBe(true);
    expect(playerView(state, "p1").currentRiddle?.hint).toBe(r2.hint);

    const solve1 = act(state, ctx, p1Actor, { type: "submit_answer", guess: r2.answer });
    expect(solve1.error).toBeUndefined();
    state = solve1.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("solved");
    const expected1 = computeRiddlePoints({
      difficulty: r2.difficulty,
      mode: "solo",
      isSteal: false,
      hintUsed: true,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.pointsAwarded).toBe(expected1.totalPoints);
    expect(state.reveal?.breakdown).toEqual(expected1);
    expect(state.reveal?.breakdown?.hintPenalty).toBe(30);
    expect(state.players.p1?.score).toBe(expected1.totalPoints);
    expect(state.players.p1?.solves).toBe(1);
    expect(state.players.p1?.streak).toBe(1);

    // Riddle 3: streak 2 adds streak bonus.
    const next2 = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    state = next2.state;
    const r3 = currentRiddle(state);
    const solve2 = act(state, ctx, p1Actor, { type: "submit_answer", guess: r3.answer });
    state = solve2.state;
    const expected2 = computeRiddlePoints({
      difficulty: r3.difficulty,
      mode: "solo",
      isSteal: false,
      hintUsed: false,
      streakAfterSolve: 2,
    });
    expect(expected2.streakBonus).toBe(25);
    expect(state.players.p1?.score).toBe(expected1.totalPoints + expected2.totalPoints);
    expect(state.players.p1?.bestStreak).toBe(2);

    // Final gm_next finishes the game & commits once.
    const finished = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
      expectedRiddleIndex: 2,
    });
    expect(finished.error).toBeUndefined();
    state = finished.state;
    expect(state.phase).toBe("finished");
    expect(riddlesServerModule.isFinished(state)).toBe(true);
    const effects = finished.effects ?? [];
    expect(effects.some((e) => e.type === "clear_all_timers")).toBe(true);
    expect(effects.some((e) => e.type === "cue_sound" && e.cue === "fanfare")).toBe(true);
    const commit = effects.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("riddles");
      expect(commit.result.standings[0]?.participantId).toBe("p1");
      expect(commit.result.standings[0]?.rawScore).toBe(state.players.p1?.score);
      expect(commit.result.summary).toContain("Ada");
    }
    expect(state.awards.map((a) => a.id)).toContain("riddle-master");
    expect(state.awards.map((a) => a.id)).toContain("streak-wizard");
    expect(state.awards.some((a) => a.id === "master-thief")).toBe(false);
    expect(state.committed).toBe(true);
    expect(playerView(state, "p1").summaryText).toContain("Ada");

    // Further advancement is rejected.
    const after = act(state, ctx, gmActor, { type: "gm_next" });
    expect(after.error).toBe("The game has already finished.");
  });

  it("supports pass_turn and timeout reveals in solo", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne],
      config: { mode: "solo", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    const passed = act(state, ctx, p1Actor, { type: "pass_turn" });
    expect(passed.error).toBeUndefined();
    state = passed.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    expect(state.attempts[0]?.kind).toBe("pass");

    const next = act(state, ctx, gmActor, { type: "gm_next" });
    state = next.state;
    const timed = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID);
    expect(timed.error).toBeUndefined();
    state = timed.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    expect(state.attempts[0]?.kind).toBe("timeout");
  });

  it("rejects answers from non-challengers and when hints are disabled", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "solo", riddleCount: 3, hintsEnabled: false },
    });
    let state = initial;
    expect(state.activeParticipantId).toBe("p1");
    const intruder = act(state, ctx, p2Actor, { type: "submit_answer", guess: "shadow" });
    expect(intruder.error).toBe("This solo run belongs to the challenger.");
    const hint = act(state, ctx, p1Actor, { type: "use_hint" });
    expect(hint.error).toBe("Hints are disabled for this game.");
  });
});

/* -------------------------------------------------------------------------- */
/* Turn-based mode                                                            */
/* -------------------------------------------------------------------------- */

describe("Turn-based mode", () => {
  it("enforces turn order, shows failed guesses to stealers, and awards steal points", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
    });
    let state = initial;
    expect(state.activeParticipantId).toBe("p1");
    expect(state.isSteal).toBe(false);

    const holder = playerView(state, "p1").turnHolder;
    expect(holder?.kind).toBe("player");
    expect(holder?.participantId).toBe("p1");
    expect(holder?.upNextNames).toEqual(["Grace", "Tobi"]);

    // Out of turn guesses are rejected.
    const outOfTurn = act(state, ctx, p2Actor, { type: "submit_answer", guess: "shadow" });
    expect(outOfTurn.error).toBe("Wait for your turn.");

    const r1 = currentRiddle(state);
    const wrong = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" });
    expect(wrong.error).toBeUndefined();
    state = wrong.state;
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p2");
    expect(state.isSteal).toBe(true);
    expect(state.stealStep).toBe(1);
    expect(state.timerTotalSeconds).toBe(15);
    expect(state.timerEndsAt).toBe(ctx.now + 15_000);
    expect(wrong.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "schedule_timer", durationMs: 15_000 }),
        expect.objectContaining({ type: "cue_sound", cue: "tick" }),
        expect.objectContaining({ type: "toast", message: "Steal chance for Grace!" }),
      ]),
    );

    // Failed guess is visible to the stealer.
    const p2View = playerView(state, "p2");
    expect(p2View.canAnswerNow).toBe(true);
    expect(p2View.attempts[0]?.guess).toBe("banana");
    expect(p2View.turnHolder?.isSteal).toBe(true);
    expect(playerView(state, "p1").canAnswerNow).toBe(false);

    const stolen = act(state, ctx, p2Actor, { type: "submit_answer", guess: r1.answer });
    expect(stolen.error).toBeUndefined();
    state = stolen.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("stolen");
    expect(state.reveal?.isSteal).toBe(true);
    expect(state.reveal?.winnerParticipantId).toBe("p2");
    const stealPoints = computeRiddlePoints({
      difficulty: r1.difficulty,
      mode: "turn_based",
      isSteal: true,
      hintUsed: false,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.pointsAwarded).toBe(stealPoints.totalPoints);
    expect(state.players.p2?.score).toBe(stealPoints.totalPoints);
    expect(state.players.p2?.steals).toBe(1);
    expect(state.players.p1?.streak).toBe(0);

    // Next riddle rotates primary turn to the next player (baseTurnIndex 1 => p2).
    const next = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
      expectedRiddleIndex: 0,
    });
    expect(next.error).toBeUndefined();
    state = next.state;
    expect(state.phase).toBe("answering");
    expect(state.riddleIndex).toBe(1);
    expect(state.activeParticipantId).toBe("p2");

    // All three players miss (pass + wrongs) -> unsolved reveal.
    const pass1 = act(state, ctx, p2Actor, { type: "pass_turn" });
    state = pass1.state;
    expect(state.activeParticipantId).toBe("p3");
    expect(state.isSteal).toBe(true);

    const wrong2 = act(state, ctx, p3Actor, { type: "submit_answer", guess: "banana" });
    state = wrong2.state;
    expect(state.activeParticipantId).toBe("p1");
    expect(state.stealStep).toBe(2);

    const wrong3 = act(state, ctx, p1Actor, { type: "submit_answer", guess: "plantain" });
    state = wrong3.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    expect(state.attempts.map((attempt) => attempt.kind)).toEqual(["pass", "wrong", "wrong"]);
    expect(state.attempts.map((attempt) => attempt.isSteal)).toEqual([false, true, true]);
    expect((wrong3.effects ?? []).some((e) => e.type === "clear_timer")).toBe(true);

    // Finish via gm_end_game -> awards include Master Thief for Grace.
    const ended = act(state, ctx, gmActor, { type: "gm_end_game" });
    state = ended.state;
    expect(state.phase).toBe("finished");
    expect(state.awards.find((a) => a.id === "master-thief")?.winnerName).toBe("Grace");
    expect(state.awards.find((a) => a.id === "riddle-master")?.winnerName).toBe("Grace");
  });

  it("keeps a revealed hint visible to subsequent stealers and applies the penalty", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 12 },
    });
    let state = initial;
    const r1 = currentRiddle(state);

    const hint = act(state, ctx, p1Actor, { type: "use_hint" });
    state = hint.state;
    const p2HintView = playerView(state, "p2");
    expect(p2HintView.currentRiddle?.hint).toBe(r1.hint);
    expect(p2HintView.hintRevealed).toBe(true);
    const secondHint = act(state, ctx, p1Actor, { type: "use_hint" });
    expect(secondHint.error).toBe("The hint is already revealed.");

    const miss = act(state, ctx, p1Actor, { type: "submit_answer", guess: "nope" });
    state = miss.state;
    expect(state.activeParticipantId).toBe("p2");
    expect(playerView(state, "p2").currentRiddle?.hint).toBe(r1.hint);

    const solve = act(state, ctx, p2Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    const expected = computeRiddlePoints({
      difficulty: r1.difficulty,
      mode: "turn_based",
      isSteal: true,
      hintUsed: true,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.hintUsed).toBe(true);
    expect(state.reveal?.pointsAwarded).toBe(expected.totalPoints);
    expect(state.reveal?.breakdown?.hintPenalty).toBe(30);
  });

  it("gm_skip_riddle advances immediately with expectedRiddleIndex guard and finishes on last", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 12 },
    });
    let state = initial;
    const skipped = act(state, ctx, gmActor, {
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: 0,
    });
    expect(skipped.error).toBeUndefined();
    state = skipped.state;
    expect(state.phase).toBe("answering");
    expect(state.riddleIndex).toBe(1);
    expect(state.activeParticipantId).toBe("p2");
    expect(skipped.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "clear_timer" }),
        expect.objectContaining({ type: "cue_sound", cue: "skip" }),
        expect.objectContaining({ type: "schedule_timer", durationMs: 30_000 }),
      ]),
    );

    // Stale index from the skipped riddle is rejected.
    const stale = act(state, ctx, gmActor, {
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: 0,
    });
    expect(stale.error).toBe("Riddle changed — please try again.");

    const skip2 = act(state, ctx, gmActor, {
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: 1,
    });
    state = skip2.state;
    expect(state.riddleIndex).toBe(2);

    const skip3 = act(state, ctx, gmActor, {
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: 2,
    });
    state = skip3.state;
    expect(state.phase).toBe("finished");
    expect(state.committed).toBe(true);
    expect((skip3.effects ?? []).some((e) => e.type === "commit_result")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Teams mode                                                                 */
/* -------------------------------------------------------------------------- */

describe("Teams mode", () => {
  it("handles Room Teams string assignments, any teammate answer, steals, and override credit", () => {
    const rawConfig = {
      ...baseConfig({ mode: "teams", riddleCount: 3, teamCount: 2 }),
      teamNames: ["Naija Stars", "Lagos Lions"],
      teamAssignments: {
        p1: "terracotta-foxes",
        p2: "terracotta-foxes",
        p3: "sage-owls",
        p4: "sage-owls",
      } as unknown as Record<string, number>,
    };
    const ctx = makeContext({ participants: [modGm, playerOne, playerTwo, playerThree, playerFour] });
    const created = riddlesServerModule.createInitialState(ctx, rawConfig);
    let state = created.state;
    expect(state.teams).toHaveLength(2);
    expect(state.teams[0]?.name).toBe("Naija Stars");
    expect(state.teams[1]?.name).toBe("Lagos Lions");
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p2"]);
    expect(state.teams[1]?.memberIds).toEqual(["p3", "p4"]);

    const started = act(state, ctx, gmActor, { type: "gm_start" });
    state = started.state;
    expect(state.activeTeamIndex).toBe(0);

    // Any connected teammate can answer for the active squad.
    const p1View = playerView(state, "p1");
    const p2View = playerView(state, "p2");
    const p3View = playerView(state, "p3");
    expect(p1View.canAnswerNow).toBe(true);
    expect(p2View.canAnswerNow).toBe(true);
    expect(p3View.canAnswerNow).toBe(false);
    expect(p1View.viewerTeamIndex).toBe(0);
    expect(p1View.turnHolder).toMatchObject({
      kind: "team",
      teamIndex: 0,
      teamName: "Naija Stars",
      upNextNames: ["Lagos Lions"],
    });

    const wrongTeam = act(state, ctx, p3Actor, { type: "submit_answer", guess: "shadow" });
    expect(wrongTeam.error).toBe("Only the active squad can answer right now.");

    // Teammate p2 submits a wrong guess -> pass to Lagos Lions.
    const wrong = act(state, ctx, p2Actor, { type: "submit_answer", guess: "banana" });
    state = wrong.state;
    expect(state.activeTeamIndex).toBe(1);
    expect(state.isSteal).toBe(true);
    expect(state.attempts[0]).toMatchObject({
      participantId: "p2",
      teamIndex: 0,
      guess: "banana",
      kind: "wrong",
    });
    expect(wrong.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "toast", message: "Steal chance for Lagos Lions!" }),
        expect.objectContaining({ type: "schedule_timer", durationMs: 15_000 }),
      ]),
    );
    expect(playerView(state, "p4").canAnswerNow).toBe(true);
    expect(playerView(state, "p2").canAnswerNow).toBe(false);

    // Teammate p4 steals it; both team and player get points.
    const r1 = currentRiddle(state);
    const stolen = act(state, ctx, p4Actor, { type: "submit_answer", guess: r1.answer });
    state = stolen.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("stolen");
    expect(state.reveal?.winnerTeamIndex).toBe(1);
    expect(state.reveal?.winnerParticipantId).toBe("p4");
    const expectedSteal = computeRiddlePoints({
      difficulty: r1.difficulty,
      mode: "teams",
      isSteal: true,
      hintUsed: false,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.pointsAwarded).toBe(expectedSteal.totalPoints);
    expect(state.teams[1]?.score).toBe(expectedSteal.totalPoints);
    expect(state.teams[1]?.steals).toBe(1);
    expect(state.players.p4?.score).toBe(expectedSteal.totalPoints);
    expect(state.players.p4?.steals).toBe(1);
    expect(state.players.p4?.solves).toBe(1);
    expect(state.teams[0]?.score).toBe(0);

    // Team leaderboard snapshot.
    const board = riddlesServerModule.getLeaderboard(state);
    expect(board?.mode).toBe("team");
    expect(board?.entries[0]?.teamId).toBe("sage-owls");
    expect(board?.entries[0]?.teamName).toBe("Lagos Lions");
    expect(board?.entries[0]?.teamColor).toBe("#2D7A5E");
    expect(board?.entries[0]?.memberIds).toEqual(["p3", "p4"]);
    expect(board?.entries[0]?.meta?.memberCount).toBe(2);

    // Riddle 2 starts with team index 1 (baseTurnIndex 1).
    const next = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    state = next.state;
    expect(state.activeTeamIndex).toBe(1);

    // Team 1 misses, team 0 misses -> unsolved reveal; then GM overrides p1 (team 0) attempt.
    const pass = act(state, ctx, p3Actor, { type: "pass_turn" });
    state = pass.state;
    expect(state.activeTeamIndex).toBe(0);
    expect(state.isSteal).toBe(true);
    const r2 = currentRiddle(state);
    const wrong2 = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" });
    state = wrong2.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");

    const attemptId = state.attempts.find((a) => a.participantId === "p1")?.id;
    expect(attemptId).toBeDefined();
    const beforeTeam0 = state.teams[0]?.score ?? 0;
    const overridden = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: attemptId ?? "",
    });
    expect(overridden.error).toBeUndefined();
    state = overridden.state;
    // Team 0 was stealing after team 1 passed, so the override counts as a steal.
    expect(state.reveal?.outcome).toBe("stolen");
    expect(state.reveal?.overriddenByGm).toBe(true);
    expect(state.reveal?.isSteal).toBe(true);
    expect(state.reveal?.winnerTeamIndex).toBe(0);
    const expectedOverride = computeRiddlePoints({
      difficulty: r2.difficulty,
      mode: "teams",
      isSteal: true,
      hintUsed: false,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.pointsAwarded).toBe(expectedOverride.totalPoints);
    expect(state.teams[0]?.score).toBe(beforeTeam0 + expectedOverride.totalPoints);
    expect(state.players.p1?.score).toBe(expectedOverride.totalPoints);
  });

  it("auto-balances teams when no assignments are provided and ranks final standings", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
      config: { mode: "teams", riddleCount: 3, teamCount: 2 },
    });
    let state = initial;
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p3"]);
    expect(state.teams[1]?.memberIds).toEqual(["p2", "p4"]);

    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    expect(state.phase).toBe("reveal");

    const finished = act(state, ctx, gmActor, { type: "gm_end_game" });
    state = finished.state;
    const commit = (finished.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings).toHaveLength(4);
      const p1Standing = commit.result.standings.find((s) => s.participantId === "p1");
      expect(p1Standing?.teamName).toBe("Terracotta Foxes");
      expect(p1Standing?.rank).toBe(1);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Free-for-All mode                                                          */
/* -------------------------------------------------------------------------- */

describe("Free-for-All mode", () => {
  it("races everyone simultaneously, keeps wrong guesses private, and scales speed points", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
      now: 1_000,
    });
    let state = initial;
    expect(playerView(state, "p1").turnHolder?.kind).toBe("all");
    expect(playerView(state, "p1").canAnswerNow).toBe(true);
    expect(playerView(state, "p2").canAnswerNow).toBe(true);
    expect(playerView(state, "p1").canPassNow).toBe(false);
    const passAttempt = act(state, ctx, p1Actor, { type: "pass_turn" });
    expect(passAttempt.error).toBe("Passing is not available in Free-for-All — keep guessing!");

    const r1 = currentRiddle(state);
    ctx.now = 2_000;
    const wrongP1 = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" });
    expect(wrongP1.error).toBeUndefined();
    state = wrongP1.state;
    expect(state.phase).toBe("answering");
    expect(wrongP1.effects ?? []).toEqual([
      { type: "cue_sound", cue: "wrong", audience: { participantId: "p1" } },
    ]);
    expect(playerView(state, "p1").myWrongGuesses).toEqual(["banana"]);
    expect(playerView(state, "p1").attempts[0]?.guess).toBe("banana");
    expect(playerView(state, "p2").attempts[0]?.guess).toBeNull();
    expect(playerView(state, "p2").myWrongGuesses).toEqual([]);
    expect(stageView(state).attempts[0]?.guess).toBeNull();

    ctx.now = 3_000;
    const wrongP2 = act(state, ctx, p2Actor, { type: "submit_answer", guess: "plantain" });
    state = wrongP2.state;
    expect(playerView(state, "p2").myWrongGuesses).toEqual(["plantain"]);
    expect(playerView(state, "p1").attempts[1]?.guess).toBeNull();

    // Fastest correct answer wins immediately with speed-scaled points.
    ctx.now = 7_000;
    const solve = act(state, ctx, p2Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    state = solve.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("solved");
    expect(state.reveal?.winnerParticipantId).toBe("p2");
    const remainingFraction = (31_000 - 7_000) / 30_000;
    const expected = computeRiddlePoints({
      difficulty: r1.difficulty,
      mode: "free_for_all",
      isSteal: false,
      hintUsed: false,
      streakAfterSolve: 1,
      remainingFraction,
    });
    expect(state.reveal?.pointsAwarded).toBe(expected.totalPoints);
    expect(state.reveal?.breakdown?.speedBonus).toBeGreaterThan(0);

    // At reveal, all guesses become visible to everyone.
    expect(playerView(state, "p1").attempts.map((a) => a.guess)).toEqual([
      "banana",
      "plantain",
      r1.answer,
    ]);
    expect(stageView(state).reveal?.answer).toBe(r1.answer);

    // Anti-flood cap: 12 wrong guesses per player per riddle.
    const next = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    state = next.state;
    expect(state.phase).toBe("answering");
    for (let i = 0; i < FFA_MAX_GUESSES; i += 1) {
      const res = act(state, ctx, p1Actor, { type: "submit_answer", guess: `wrong guess ${i}` });
      expect(res.error).toBeUndefined();
      state = res.state;
    }
    expect(playerView(state, "p1").canAnswerNow).toBe(false);
    expect(playerView(state, "p1").myWrongGuesses).toHaveLength(FFA_MAX_GUESSES);
    const capped = act(state, ctx, p1Actor, { type: "submit_answer", guess: "one more" });
    expect(capped.error).toBe("You've used all 12 guesses on this riddle.");

    // Timer expiry reveals unsolved and resets streak of attempters.
    const timeout = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID);
    expect(timeout.state.phase).toBe("reveal");
    expect(timeout.state.reveal?.outcome).toBe("unsolved");
  });

  it("allows GMs to reveal hints in Free-for-All but not regular players", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    expect(playerView(state, "p1").canRequestHint).toBe(false);
    expect(playerView(state, "gm", true, "moderating").canRequestHint).toBe(true);
    const playerAttempt = act(state, ctx, p1Actor, { type: "use_hint" });
    expect(playerAttempt.error).toBe("You can't reveal the hint right now.");
    const gmHint = act(state, ctx, gmActor, { type: "use_hint" });
    expect(gmHint.error).toBeUndefined();
    state = gmHint.state;
    expect(state.hintRevealed).toBe(true);
    const r1 = currentRiddle(state);
    expect(playerView(state, "p1").currentRiddle?.hint).toBe(r1.hint);

    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    expect(state.reveal?.hintUsed).toBe(true);
    expect(state.reveal?.breakdown?.hintPenalty).toBe(30);
  });
});

/* -------------------------------------------------------------------------- */
/* Pause contract                                                             */
/* -------------------------------------------------------------------------- */

describe("Pause contract", () => {
  it("blocks every gameplay/advance action while paused and resumes with remaining ms", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
      now: 1_000,
    });
    let state = initial;
    expect(state.timerEndsAt).toBe(31_000);

    ctx.now = 11_000;
    const paused = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    state = paused.state;
    expect(state.paused).toBe(true);
    expect(state.remainingMsWhenPaused).toBe(20_000);
    expect(paused.effects ?? []).toEqual([{ type: "pause_timer", timerId: RIDDLES_TIMER_ID }]);
    const pausedView = playerView(state, "p1");
    expect(pausedView.paused).toBe(true);
    expect(pausedView.remainingMsWhenPaused).toBe(20_000);
    expect(pausedView.canAnswerNow).toBe(false);
    expect(pausedView.canRequestHint).toBe(false);
    expect(pausedView.canPassNow).toBe(false);

    const pausedMsg = "Game is paused — resume first.";
    expect(act(state, ctx, p1Actor, { type: "submit_answer", guess: "shadow" }).error).toBe(pausedMsg);
    expect(act(state, ctx, p1Actor, { type: "pass_turn" }).error).toBe(pausedMsg);
    expect(act(state, ctx, p1Actor, { type: "use_hint" }).error).toBe(pausedMsg);
    expect(act(state, ctx, p1Actor, { type: "gm_start" }).error).toBe("Only the game master can do that.");
    expect(act(state, ctx, gmActor, { type: "gm_start" }).error).toBe(pausedMsg);
    expect(act(state, ctx, gmActor, { type: "gm_next" }).error).toBe(pausedMsg);
    expect(act(state, ctx, gmActor, { type: "gm_skip_riddle" }).error).toBe(pausedMsg);
    expect(
      act(state, ctx, gmActor, { type: "gm_override_accept", attemptId: "att-1" }).error,
    ).toBe(pausedMsg);
    // Non-GM trying player action still gets the paused error first.
    expect(act(state, ctx, p2Actor, { type: "submit_answer", guess: "echo" }).error).toBe(pausedMsg);

    // Timer firing while paused is a no-op.
    const timerWhilePaused = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID);
    expect(timerWhilePaused.state).toBe(state);
    expect(timerWhilePaused.effects).toBeUndefined();

    // Resume 15s later: remaining 20s should attach to the new current time.
    ctx.now = 26_000;
    const resumed = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    state = resumed.state;
    expect(state.paused).toBe(false);
    expect(state.remainingMsWhenPaused).toBeNull();
    expect(state.timerEndsAt).toBe(46_000);
    expect(resumed.effects ?? []).toEqual([{ type: "resume_timer", timerId: RIDDLES_TIMER_ID }]);
    expect(playerView(state, "p1").canAnswerNow).toBe(true);
    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    expect(solve.state.phase).toBe("reveal");
  });
});

/* -------------------------------------------------------------------------- */
/* Stale double-tap guards                                                    */
/* -------------------------------------------------------------------------- */

describe("Stale expectedPhase & expectedRiddleIndex guards", () => {
  it("rejects stale gm_start, gm_next, and gm_skip_riddle actions with errors", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3 },
      start: false,
    });
    let state = initial;
    expect(state.phase).toBe("intro");

    const staleStart = act(state, ctx, gmActor, {
      type: "gm_start",
      expectedPhase: "reveal",
    });
    expect(staleStart.error).toBe("Phase changed — please try again.");
    expect(staleStart.state).toBe(state);

    const freshStart = act(state, ctx, gmActor, {
      type: "gm_start",
      expectedPhase: "intro",
    });
    expect(freshStart.error).toBeUndefined();
    state = freshStart.state;
    expect(state.phase).toBe("answering");

    const staleNext = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
    });
    expect(staleNext.error).toBe("Phase changed — please try again.");
    const staleNextIndex = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "answering",
      expectedRiddleIndex: 2,
    });
    expect(staleNextIndex.error).toBe("Riddle changed — please try again.");
    const staleSkip = act(state, ctx, gmActor, {
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: 1,
    });
    expect(staleSkip.error).toBe("Riddle changed — please try again.");

    // gm_next during answering closes the riddle as skipped; subsequent stale gm_next is rejected.
    const skipReveal = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "answering",
      expectedRiddleIndex: 0,
    });
    expect(skipReveal.error).toBeUndefined();
    state = skipReveal.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("skipped");
    expect((skipReveal.effects ?? []).some((e) => e.type === "cue_sound" && e.cue === "skip")).toBe(
      true,
    );

    const staleAgain = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "answering",
      expectedRiddleIndex: 0,
    });
    expect(staleAgain.error).toBe("Phase changed — please try again.");

    const advance = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
      expectedRiddleIndex: 0,
    });
    expect(advance.error).toBeUndefined();
    state = advance.state;
    expect(state.phase).toBe("answering");
    expect(state.riddleIndex).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* GM Override                                                                */
/* -------------------------------------------------------------------------- */

describe("gm_override_accept", () => {
  it("accepts a failed attempt during an unsolved reveal, awards points, and blocks duplicates", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
    });
    let state = initial;
    const r1 = currentRiddle(state);

    // Not allowed during answering.
    const early = act(state, ctx, gmActor, { type: "gm_override_accept", attemptId: "att-1" });
    expect(early.error).toBe("Answers can only be adjusted during the reveal.");

    const miss1 = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" });
    state = miss1.state;
    const miss2 = act(state, ctx, p2Actor, { type: "submit_answer", guess: "plantain" });
    state = miss2.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");

    const stealAttemptId = state.attempts[1]?.id ?? "";
    const override = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: stealAttemptId,
    });
    expect(override.error).toBeUndefined();
    state = override.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("stolen");
    expect(state.reveal?.isSteal).toBe(true);
    expect(state.reveal?.overriddenByGm).toBe(true);
    expect(state.reveal?.winnerParticipantId).toBe("p2");
    expect(state.reveal?.winningGuess).toBe("plantain");
    expect(state.attempts[1]?.kind).toBe("override");
    const expected = computeRiddlePoints({
      difficulty: r1.difficulty,
      mode: "turn_based",
      isSteal: true,
      hintUsed: false,
      streakAfterSolve: 1,
    });
    expect(state.reveal?.pointsAwarded).toBe(expected.totalPoints);
    expect(state.players.p2?.score).toBe(expected.totalPoints);
    expect(state.players.p2?.steals).toBe(1);
    expect(override.effects ?? []).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "cue_sound", cue: "correct" })]),
    );

    const duplicate = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: stealAttemptId,
    });
    expect(duplicate.error).toBe("This reveal has already been adjusted.");

    // Wrong attempt id is rejected on a fresh unsolved reveal.
    const next = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    state = next.state;
    // Both players time out in turn (primary then steal) to reach an unsolved reveal.
    state = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID).state;
    expect(state.activeParticipantId).toBe("p1");
    const timeout = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID);
    state = timeout.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    const unknown = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: "does-not-exist",
    });
    expect(unknown.error).toBe("That attempt was not found on this riddle.");
  });

  it("rejects override on a solved reveal", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne],
      config: { mode: "solo", riddleCount: 3 },
    });
    let state = initial;
    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    expect(state.phase).toBe("reveal");
    const attemptId = state.attempts[0]?.id ?? "";
    const res = act(state, ctx, gmActor, { type: "gm_override_accept", attemptId });
    expect(res.error).toBe("Only an unsolved riddle can be overridden.");
  });
});

/* -------------------------------------------------------------------------- */
/* Secret projection                                                          */
/* -------------------------------------------------------------------------- */

describe("Secret-safe projection", () => {
  it("never leaks answers, aliases, explanations, or unrevealed hints to players, Playing GMs, or Stage", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playingGm, playerOne],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    const r1 = currentRiddle(state);

    const regular = playerView(state, "p1");
    const playing = playerView(state, "pgm", true, "playing");
    const moderating = playerView(state, "gm", true, "moderating");
    const stage = stageView(state);

    // Playing GM is treated as a regular player for secrets.
    expect(playing.isModerating).toBe(false);
    expect(playing.moderatorSecret).toBeNull();
    expect(playing.isGm).toBe(true);
    expect(playing.canActAsGm).toBe(true);
    expect(regular.moderatorSecret).toBeNull();
    expect(regular.isModerating).toBe(false);
    expect(regular.currentRiddle?.hint).toBeNull();
    expect(playing.currentRiddle?.hint).toBeNull();
    expect(stage.currentRiddle?.hint).toBeNull();
    expect(regular.reveal).toBeNull();
    expect(playing.reveal).toBeNull();
    expect(stage.reveal).toBeNull();

    for (const serialized of [
      JSON.stringify(regular),
      JSON.stringify(playing),
      JSON.stringify(stage),
    ]) {
      expect(serialized).not.toContain(r1.answer);
      expect(serialized).not.toContain(r1.explanation ?? "");
      for (const alias of r1.aliases) {
        expect(serialized).not.toContain(alias);
      }
      expect(serialized).not.toContain(r1.hint);
      expect(serialized).not.toContain("moderatorSecret\":{");
    }

    // Moderating GM sees the full secret.
    expect(moderating.isModerating).toBe(true);
    expect(moderating.moderatorSecret).toEqual({
      answer: r1.answer,
      aliases: r1.aliases,
      hint: r1.hint,
      explanation: r1.explanation,
    });
    expect(moderating.canAnswerNow).toBe(false);

    // Reveal hint: public hint appears, but secret answer/explanation still hidden while answering.
    const hint = act(state, ctx, gmActor, { type: "use_hint" });
    state = hint.state;
    const regularAfterHint = playerView(state, "p1");
    const playingAfterHint = playerView(state, "pgm", true, "playing");
    const stageAfterHint = stageView(state);
    expect(regularAfterHint.currentRiddle?.hint).toBe(r1.hint);
    expect(playingAfterHint.currentRiddle?.hint).toBe(r1.hint);
    expect(stageAfterHint.currentRiddle?.hint).toBe(r1.hint);
    expect(playingAfterHint.moderatorSecret).toBeNull();
    for (const serialized of [
      JSON.stringify(regularAfterHint),
      JSON.stringify(playingAfterHint),
      JSON.stringify(stageAfterHint),
    ]) {
      expect(serialized).not.toContain(r1.answer);
      expect(serialized).not.toContain(r1.explanation ?? "");
    }

    // Solve -> reveal now shares the answer publicly with players and stage.
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    expect(playerView(state, "p1").reveal?.answer).toBe(r1.answer);
    expect(playerView(state, "pgm", true, "playing").reveal?.answer).toBe(r1.answer);
    expect(stageView(state).reveal?.answer).toBe(r1.answer);
    expect(playerView(state, "gm", true, "moderating").reveal?.answer).toBe(r1.answer);
  });

  it("does not place a moderating GM in the playing roster or turn rotation", () => {
    const { state: initial } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3 },
    });
    expect(Object.keys(initial.players).sort()).toEqual(["p1", "p2"]);
    expect(initial.activeParticipantId).toBe("p1");
    expect(playerView(initial, "gm", true, "moderating").players).toHaveLength(2);
  });

  it("includes a Playing GM in the roster and rotation", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playingGm, playerOne],
      config: { mode: "turn_based", riddleCount: 3 },
    });
    expect(Object.keys(initial.players).sort()).toEqual(["p1", "pgm"]);
    expect(initial.activeParticipantId).toBe("pgm");
    const outOfTurn = act(initial, ctx, p1Actor, { type: "submit_answer", guess: "shadow" });
    expect(outOfTurn.error).toBe("Wait for your turn.");
  });
});

/* -------------------------------------------------------------------------- */
/* Disconnect / join handling                                                 */
/* -------------------------------------------------------------------------- */

describe("Disconnect, leave, and mid-game join handling", () => {
  it("auto-passes the steal in turn_based and reveals cleanly when nobody is left", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
      now: 1_000,
    });
    let state = initial;
    expect(state.activeParticipantId).toBe("p1");

    ctx.now = 4_000;
    const d1 = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p1",
    });
    state = d1.state;
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p2");
    expect(state.isSteal).toBe(true);
    expect(state.stealStep).toBe(1);
    expect(state.timerTotalSeconds).toBe(15);
    expect(state.timerEndsAt).toBe(19_000);
    expect(state.attempts[0]?.kind).toBe("timeout");
    expect(d1.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "schedule_timer", durationMs: 15_000 }),
        expect.objectContaining({ type: "toast", message: "Steal chance for Grace!" }),
      ]),
    );

    const d2 = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p2",
    });
    state = d2.state;
    expect(state.activeParticipantId).toBe("p3");
    expect(state.isSteal).toBe(true);

    const d3 = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p3",
    });
    state = d3.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    expect((d3.effects ?? []).some((e) => e.type === "clear_timer")).toBe(true);
  });

  it("auto-passes when an active team loses its last connected member (and ignores partial disconnects)", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
      config: {
        mode: "teams",
        riddleCount: 3,
        teamCount: 2,
        teamNames: ["Naija Stars", "Lagos Lions"],
      },
      now: 1_000,
    });
    let state = initial;
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p3"]);
    expect(state.teams[1]?.memberIds).toEqual(["p2", "p4"]);
    expect(state.activeTeamIndex).toBe(0);

    // Partial disconnect in active team: team 0 still has p3 connected, no steal yet.
    const dPartial = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p1",
    });
    state = dPartial.state;
    expect(state.phase).toBe("answering");
    expect(state.activeTeamIndex).toBe(0);
    expect(state.isSteal).toBe(false);
    expect(dPartial.effects ?? []).toEqual([]);

    // Last connected member of team 0 disconnects -> steal passes to team 1.
    ctx.now = 5_000;
    const dLast = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p3",
    });
    state = dLast.state;
    expect(state.phase).toBe("answering");
    expect(state.activeTeamIndex).toBe(1);
    expect(state.isSteal).toBe(true);
    expect(state.stealStep).toBe(1);
    expect(dLast.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "toast", message: "Steal chance for Lagos Lions!" }),
        expect.objectContaining({ type: "schedule_timer", durationMs: 15_000 }),
      ]),
    );

    // Team 1 also loses both members -> no connected teams remain -> reveal unsolved.
    const dP2 = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p2",
    });
    state = dP2.state;
    expect(state.activeTeamIndex).toBe(1);
    const dP4 = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p4",
    });
    state = dP4.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
  });

  it("adds mid-game joiners to players and the smallest team so they can play later riddles", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: {
        mode: "teams",
        riddleCount: 3,
        teamCount: 2,
        teamNames: ["Naija Stars", "Lagos Lions"],
      },
    });
    let state = initial;
    expect(state.teams[0]?.memberIds).toEqual(["p1"]);
    expect(state.teams[1]?.memberIds).toEqual(["p2"]);

    const joined = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "joined",
      participant: playerFive,
    });
    state = joined.state;
    expect(state.players.p5).toBeDefined();
    const allMembers = state.teams.flatMap((team) => team.memberIds);
    expect(allMembers).toContain("p5");
    // Balanced: tie goes to the first smallest team (team 0).
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p5"]);
    expect(playerView(state, "p5").teams[0]?.memberNames).toContain("Chinedu");

    // Leaving removes the participant from roster, players, and teams.
    const left = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p5",
    });
    state = left.state;
    expect(state.roster.p5).toBeUndefined();
    expect(state.players.p5).toBeUndefined();
    expect(state.teams[0]?.memberIds).toEqual(["p1"]);
  });

  it("handles active player leaving in turn_based and joiners in solo/turn modes", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3 },
    });
    let state = initial;
    const joined = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "joined",
      participant: playerThree,
    });
    state = joined.state;
    expect(state.players.p3).toBeDefined();

    const left = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p1",
    });
    state = left.state;
    expect(state.roster.p1).toBeUndefined();
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p2");
    expect(state.isSteal).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Leaderboard snapshot                                                       */
/* -------------------------------------------------------------------------- */

describe("getLeaderboard", () => {
  it("returns an individual leaderboard for solo/turn/FFA modes and updates after solves", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    const board0 = riddlesServerModule.getLeaderboard(state);
    expect(board0?.mode).toBe("individual");
    expect(board0?.title).toBe("Riddle Me This Standings");
    expect(board0?.entries.every((entry) => entry.score === 0)).toBe(true);

    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p2Actor, { type: "submit_answer", guess: r1.answer });
    state = solve.state;
    const board1 = riddlesServerModule.getLeaderboard(state);
    expect(board1?.entries[0]?.id).toBe("p2");
    expect(board1?.entries[0]?.label).toBe("Grace");
    expect(board1?.entries[0]?.rank).toBe(1);
    expect(board1?.entries[0]?.score).toBe(state.players.p2?.score);
    expect(board1?.entries[1]?.id).toBe("p1");
    expect(board1?.entries[1]?.score).toBe(0);
    expect(riddlesServerModule.manifest).toBe(RIDDLES_MANIFEST);
  });
});


/* -------------------------------------------------------------------------- */
/* Live-verified regression fixes                                            */
/* -------------------------------------------------------------------------- */

describe("Riddles regression fixes", () => {
  it("revalidates a disconnected active holder when resuming from pause in turn_based", () => {
    const started = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
      now: 1_000,
    });
    let state = started.state;
    const ctx = started.ctx;
    expect(state.activeParticipantId).toBe("p1");

    const paused = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    state = paused.state;
    expect(state.paused).toBe(true);

    const disconnected = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "p1",
    });
    state = disconnected.state;
    expect(state.paused).toBe(true);
    expect(state.activeParticipantId).toBe("p1");

    ctx.now = 6_000;
    const resumed = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    state = resumed.state;
    expect(state.paused).toBe(false);
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p2");
    expect(state.isSteal).toBe(true);
    expect(state.attempts.some((a) => a.participantId === "p1" && a.kind === "timeout")).toBe(
      true,
    );
    expect(
      (resumed.effects ?? []).some(
        (effect) => effect.type === "schedule_timer" && effect.durationMs === 15_000,
      ),
    ).toBe(true);
    expect(playerView(state, "p2").canAnswerNow).toBe(true);
  });

  it("revalidates a kicked holder and a team with no connected members when resuming", () => {
    const turn = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "turn_based", riddleCount: 3, turnSeconds: 30, stealSeconds: 15 },
      now: 1_000,
    });
    let state = turn.state;
    const ctx = turn.ctx;
    const paused = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    state = paused.state;
    const left = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p1",
    });
    state = left.state;
    expect(state.paused).toBe(true);
    expect(state.roster.p1).toBeUndefined();
    const resumedTurn = act(state, ctx, gmActor, { type: "gm_pause_toggle" });
    expect(resumedTurn.error).toBeUndefined();
    state = resumedTurn.state;
    expect(state.phase).toBe("answering");
    expect(state.activeParticipantId).toBe("p2");
    expect(state.isSteal).toBe(true);

    const teamsStarted = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
      config: {
        mode: "teams",
        riddleCount: 3,
        teamCount: 2,
        teamNames: ["Naija Stars", "Lagos Lions"],
      },
      now: 1_000,
    });
    let teamState = teamsStarted.state;
    const teamCtx = teamsStarted.ctx;
    const teamPaused = act(teamState, teamCtx, gmActor, { type: "gm_pause_toggle" });
    teamState = teamPaused.state;
    for (const id of ["p1", "p3"]) {
      teamState = riddlesServerModule.handleParticipantChange(teamCtx, teamState, {
        type: "left",
        participantId: id,
      }).state;
    }
    expect(teamState.paused).toBe(true);
    const teamResumed = act(teamState, teamCtx, gmActor, { type: "gm_pause_toggle" });
    expect(teamResumed.error).toBeUndefined();
    teamState = teamResumed.state;
    expect(teamState.phase).toBe("answering");
    expect(teamState.activeTeamIndex).toBe(1);
    expect(teamState.isSteal).toBe(true);
  });

  it("blocks a GM who switched to Moderating during a Free-for-All riddle from answering that riddle", () => {
    const started = startGame({
      participants: [modGm, playingGm, playerOne],
      config: { mode: "free_for_all", riddleCount: 2, turnSeconds: 30, hintsEnabled: true },
      now: 1_000,
    });
    let state = started.state;
    const ctx = started.ctx;
    expect(state.riddleModeratedByIds).toContain("gm");

    const toModerating = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    });
    state = toModerating.state;
    expect(state.riddleModeratedByIds).toContain("pgm");
    expect(
      playerView(state, "pgm", true, "moderating").moderatorSecret?.answer,
    ).toBe(currentRiddle(state).answer);

    const backToPlaying = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "playing",
    });
    state = backToPlaying.state;
    expect(playerView(state, "pgm", true, "playing").canAnswerNow).toBe(false);
    const exploit = act(state, ctx, playingGmActor, {
      type: "submit_answer",
      guess: currentRiddle(state).answer,
    });
    expect(exploit.error).toBe(
      "You moderated this riddle — you'll rejoin on the next riddle.",
    );

    // A GM who started the riddle moderating is also blocked if they switch to Playing.
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(playerView(state, "gm", true, "playing").canAnswerNow).toBe(false);
    expect(
      act(state, ctx, gmActor, {
        type: "submit_answer",
        guess: currentRiddle(state).answer,
      }).error,
    ).toBe("You moderated this riddle — you'll rejoin on the next riddle.");

    // The list clears on the next riddle so they can rejoin.
    state = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "answering",
      expectedRiddleIndex: 0,
    }).state;
    state = act(state, ctx, gmActor, {
      type: "gm_next",
      expectedPhase: "reveal",
      expectedRiddleIndex: 0,
    }).state;
    expect(state.phase).toBe("answering");
    expect(state.riddleModeratedByIds).not.toContain("pgm");
    expect(playerView(state, "pgm", true, "playing").canAnswerNow).toBe(true);
    expect(
      act(state, ctx, playingGmActor, {
        type: "submit_answer",
        guess: currentRiddle(state).answer,
      }).error,
    ).toBeUndefined();
  });

  it("pauses instead of ending a solo riddle when the sole player switches to Moderating", () => {
    const started = startGame({
      participants: [playingGm],
      config: { mode: "solo", riddleCount: 3, turnSeconds: 30 },
      now: 1_000,
    });
    let state = started.state;
    const ctx = started.ctx;
    expect(state.activeParticipantId).toBe("pgm");

    const switched = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    });
    state = switched.state;
    expect(state.phase).toBe("answering");
    expect(state.paused).toBe(true);
    expect(state.remainingMsWhenPaused).toBe(30_000);
    expect(switched.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "pause_timer", timerId: RIDDLES_TIMER_ID }),
        expect.objectContaining({
          type: "toast",
          message: "Paused — switch back to Playing or advance when ready.",
        }),
      ]),
    );
    expect(playerView(state, "pgm", true, "moderating").phase).toBe("answering");

    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(state.phase).toBe("answering");
    expect(state.paused).toBe(true);
    const resumed = act(state, ctx, playingGmActor, { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    state = resumed.state;
    expect(state.phase).toBe("answering");
    expect(state.paused).toBe(false);
  });

  it("warns with a toast and falls back to built-in riddles when requested packIds are unknown", () => {
    const ctx = makeContext({ participants: [modGm, playerOne], packs: [] });
    const created = riddlesServerModule.createInitialState(
      ctx,
      baseConfig({ packIds: ["does-not-exist"] }),
    );
    expect(created.error).toBeUndefined();
    expect(created.state.riddles.length).toBeGreaterThan(0);
    expect(created.state.packTitles.length).toBeGreaterThan(0);
    expect(created.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "toast",
          message: "Selected pack unavailable — using built-in riddles instead.",
          level: "warning",
        }),
      ]),
    );
  });

  it("hides Riddle 1's secret from moderating GMs during intro and blocks them after deal (initial game and rematch)", () => {
    const makeIntro = () =>
      startGame({
        participants: [modGm, playingGm, playerOne],
        config: { mode: "turn_based", riddleCount: 3 },
        start: false,
      });

    const first = makeIntro();
    let state = first.state;
    const ctx = first.ctx;
    const r1 = state.riddles[0]!;
    expect(state.phase).toBe("intro");

    const introView = playerView(state, "gm", true, "moderating");
    expect(introView.phase).toBe("intro");
    expect(introView.currentRiddle).toBeNull();
    expect(introView.moderatorSecret).toBeNull();
    const serializedIntro = JSON.stringify(introView);
    expect(serializedIntro).not.toContain(r1.answer);
    expect(serializedIntro).not.toContain(r1.hint);
    if (r1.explanation) expect(serializedIntro).not.toContain(r1.explanation);
    for (const alias of r1.aliases) expect(serializedIntro).not.toContain(alias);

    // A playing GM who switches to moderating during intro is flagged once Riddle 1 deals.
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(playerView(state, "pgm", true, "moderating").moderatorSecret).toBeNull();

    const started = act(state, ctx, gmActor, { type: "gm_start" });
    expect(started.error).toBeUndefined();
    state = started.state;
    expect(state.phase).toBe("answering");
    expect(state.riddleModeratedByIds).toContain("pgm");
    expect(playerView(state, "pgm", true, "moderating").moderatorSecret).toEqual({
      answer: r1.answer,
      aliases: r1.aliases,
      hint: r1.hint,
      explanation: r1.explanation,
    });
    // Switching back to Playing mid-riddle still cannot answer the riddle they moderated.
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(state.riddleModeratedByIds).toContain("pgm");
    expect(
      act(state, ctx, playingGmActor, { type: "submit_answer", guess: r1.answer }).error,
    ).toBe("You moderated this riddle — you'll rejoin on the next riddle.");

    // Rematch parity: a fresh engine state is back in intro and hides Riddle 1 again.
    const rematch = makeIntro();
    expect(rematch.state.phase).toBe("intro");
    const rematchView = playerView(rematch.state, "gm", true, "moderating");
    expect(rematchView.moderatorSecret).toBeNull();
    const rematchR1 = rematch.state.riddles[0]!;
    const serializedRematch = JSON.stringify(rematchView);
    expect(serializedRematch).not.toContain(rematchR1.answer);
    expect(serializedRematch).not.toContain(rematchR1.hint);
    for (const alias of rematchR1.aliases) expect(serializedRematch).not.toContain(alias);
  });

  it("populates previousRanks on solve so the leaderboard reports previousRank after a lead change", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;

    const r1 = currentRiddle(state);
    const solve1 = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve1.error).toBeUndefined();
    state = solve1.state;

    const next1 = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
    expect(next1.error).toBeUndefined();
    state = next1.state;

    const r2 = currentRiddle(state);
    const solve2 = act(state, ctx, p2Actor, { type: "submit_answer", guess: r2.answer });
    expect(solve2.error).toBeUndefined();
    state = solve2.state;

    if ((state.players.p2?.score ?? 0) <= (state.players.p1?.score ?? 0)) {
      const next2 = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" });
      expect(next2.error).toBeUndefined();
      state = next2.state;
      const r3 = currentRiddle(state);
      const solve3 = act(state, ctx, p2Actor, { type: "submit_answer", guess: r3.answer });
      expect(solve3.error).toBeUndefined();
      state = solve3.state;
    }

    expect(state.players.p2?.score ?? 0).toBeGreaterThan(state.players.p1?.score ?? 0);
    const board = riddlesServerModule.getLeaderboard(state)!;
    const p2Entry = board.entries.find((entry) => entry.id === "p2")!;
    const p1Entry = board.entries.find((entry) => entry.id === "p1")!;
    expect(p2Entry.rank).toBe(1);
    expect(p2Entry.previousRank).toBe(2);
    expect(p1Entry.rank).toBe(2);
    expect(p1Entry.previousRank).toBe(1);
  });

  it("snapshots previousRanks for GM override acceptance and for teams-mode solves", () => {
    // Individual FFA: GM override mutates scores and must snapshot ranks first.
    const ffa = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = ffa.state;
    const ctx = ffa.ctx;
    const r1 = currentRiddle(state);
    const solve1 = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve1.error).toBeUndefined();
    state = solve1.state;
    state = act(state, ctx, gmActor, { type: "gm_next", expectedPhase: "reveal" }).state;
    const r2 = currentRiddle(state);
    const wrong = act(state, ctx, p2Actor, { type: "submit_answer", guess: "definitely-wrong" });
    expect(wrong.error).toBeUndefined();
    state = wrong.state;
    const timedOut = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID);
    state = timedOut.state;
    expect(state.phase).toBe("reveal");
    expect(state.reveal?.outcome).toBe("unsolved");
    const attempt = state.attempts.find((entry) => entry.participantId === "p2")!;
    expect(attempt).toBeDefined();
    const override = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: attempt.id,
    });
    expect(override.error).toBeUndefined();
    state = override.state;
    expect(state.previousRanks).toEqual({ p1: 1, p2: 2 });
    const board = riddlesServerModule.getLeaderboard(state)!;
    const p2Entry = board.entries.find((entry) => entry.id === "p2")!;
    expect(p2Entry.previousRank).toBe(2);
    expect(r2.id).not.toBe(r1.id);

    // Teams mode: solves snapshot team ranks before mutating team scores.
    const teams = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
      config: { mode: "teams", teamCount: 2, riddleCount: 3, turnSeconds: 30 },
    });
    let teamState = teams.state;
    const teamCtx = teams.ctx;
    const activeIndex = teamState.activeTeamIndex!;
    const activeTeam = teamState.teams[activeIndex]!;
    const memberId = activeTeam.memberIds.find((id) => teamState.roster[id]?.connected)!;
    const activeActor: GameActor = {
      participantId: memberId,
      isGm: false,
      gmMode: "playing",
    };
    const teamSolve = act(teamState, teamCtx, activeActor, {
      type: "submit_answer",
      guess: currentRiddle(teamState).answer,
    });
    expect(teamSolve.error).toBeUndefined();
    teamState = teamSolve.state;
    const expectedPrevRanks: Record<string, number> = {};
    for (const team of teamState.teams) expectedPrevRanks[team.id] = 1;
    expect(teamState.previousRanks).toEqual(expectedPrevRanks);
    const teamBoard = riddlesServerModule.getLeaderboard(teamState)!;
    expect(teamBoard.mode).toBe("team");
    expect(teamBoard.entries.every((entry) => entry.previousRank !== undefined)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Unified squad & moderator invariant + leave/peek regressions               */
/* -------------------------------------------------------------------------- */

describe("Riddles unified squad/moderator invariant & leave regressions", () => {
  it("drops a kicked zero-roster scored squad from standings, leaderboard, summary and crown", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo, playerThree, playerFour],
      config: {
        mode: "teams",
        riddleCount: 3,
        teamCount: 2,
        teamNames: ["Naija Stars", "Lagos Lions"],
      },
    });
    let state = initial;
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p3"]);
    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    state = solve.state;
    const scoredTeam = state.teams[0]!;
    expect(scoredTeam.score).toBeGreaterThan(0);

    // Kick every member of the scored squad (0-roster ghost squad).
    for (const id of ["p1", "p3"]) {
      state = riddlesServerModule.handleParticipantChange(ctx, state, {
        type: "left",
        participantId: id,
      }).state;
    }
    expect(state.teams[0]?.memberIds).toEqual([]);

    const board = riddlesServerModule.getLeaderboard(state)!;
    expect(board.mode).toBe("team");
    expect(board.entries.some((entry) => entry.id === scoredTeam.id)).toBe(false);
    expect(playerView(state, "p2").teams.some((team) => team.id === scoredTeam.id)).toBe(
      false,
    );

    const finished = act(state, ctx, gmActor, { type: "gm_end_game" });
    expect(finished.error).toBeUndefined();
    const commit = (finished.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.some((row) => row.teamId === scoredTeam.id)).toBe(false);
      expect(commit.result.standings.map((row) => row.participantId).sort()).toEqual([
        "p2",
        "p4",
      ]);
      expect(commit.result.summary).not.toContain(scoredTeam.name);
      expect(commit.result.summary).toContain("nobody cracked");
    }
  });

  it("excludes a 0-score moderating GM from squads, standings, leaderboard and awards in teams mode", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playingGm, playerOne, playerTwo],
      config: {
        mode: "teams",
        riddleCount: 3,
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, pgm: 1 },
      },
    });
    let state = initial;
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p2"]);
    expect(state.teams[1]?.memberIds).toEqual(["pgm"]);
    const ghostTeam = state.teams[1]!;

    // Playing GM switches to Moderating without ever scoring.
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(state.roster.pgm).toBeDefined();
    expect(state.players.pgm?.score ?? 0).toBe(0);

    const p1View = playerView(state, "p1");
    expect(p1View.players.some((player) => player.participantId === "pgm")).toBe(false);
    expect(p1View.teams.some((team) => team.id === ghostTeam.id)).toBe(false);

    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    state = solve.state;

    const board = riddlesServerModule.getLeaderboard(state)!;
    expect(board.entries.some((entry) => entry.id === ghostTeam.id)).toBe(false);
    expect(board.entries[0]?.teamId).toBe(state.teams[0]?.id);

    const finished = act(state, ctx, gmActor, { type: "gm_end_game" });
    const commit = (finished.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.every((row) => row.teamId === state.teams[0]?.id)).toBe(
        true,
      );
      expect(commit.result.standings.some((row) => row.participantId === "pgm")).toBe(false);
      expect(commit.result.summary).toContain("Squad A");
      expect(commit.result.summary).not.toContain("Squad B");
    }
    expect(state.awards.some((award) => award.winnerName === "Player Host")).toBe(false);
  });

  it("keeps a scored still-in-room former player consistent across leaderboard, summaries, standings and awards when they switch to Moderating", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playingGm, playerOne],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    let state = initial;
    const r1 = currentRiddle(state);
    const solve = act(state, ctx, playingGmActor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    state = solve.state;
    const earnedScore = state.players.pgm?.score ?? 0;
    expect(earnedScore).toBeGreaterThan(0);

    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(state.roster.pgm?.gmMode).toBe("moderating");

    const p1View = playerView(state, "p1");
    expect(
      p1View.players.find((player) => player.participantId === "pgm")?.score,
    ).toBe(earnedScore);
    expect(p1View.players.some((player) => player.participantId === "gm")).toBe(false);

    const board = riddlesServerModule.getLeaderboard(state)!;
    expect(board.entries.find((entry) => entry.id === "pgm")?.score).toBe(earnedScore);
    expect(board.entries.some((entry) => entry.id === "gm")).toBe(false);

    const finished = act(state, ctx, gmActor, { type: "gm_end_game" });
    state = finished.state;
    const commit = (finished.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(
        commit.result.standings.find((row) => row.participantId === "pgm")?.rawScore,
      ).toBe(earnedScore);
      expect(commit.result.standings.some((row) => row.participantId === "gm")).toBe(false);
      expect(commit.result.summary).toContain("Player Host");
    }
    expect(state.awards.some((award) => award.winnerName === "Player Host")).toBe(true);
    expect(state.awards.some((award) => award.winnerName === "Host")).toBe(false);
  });

  it("never places a 0-score moderating GM in a solo leaderboard after switching from Playing", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playingGm, playerOne],
      config: { mode: "solo", riddleCount: 2, turnSeconds: 30 },
    });
    let state = initial;
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const board = riddlesServerModule.getLeaderboard(state)!;
    expect(board.entries.map((entry) => entry.id)).toEqual(["p1"]);
    expect(playerView(state, "p1").players.map((player) => player.participantId)).toEqual([
      "p1",
    ]);
  });

  it("clears the anti-peek lock for the sole solo player but keeps it when other competitors exist", () => {
    const solo = startGame({
      participants: [playingGm],
      config: { mode: "solo", riddleCount: 3, turnSeconds: 30 },
      now: 1_000,
    });
    let state = solo.state;
    const ctx = solo.ctx;
    const r1 = currentRiddle(state);

    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(state.paused).toBe(true);
    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(state.riddleModeratedByIds).not.toContain("pgm");

    const resumed = act(state, ctx, playingGmActor, { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    state = resumed.state;
    expect(playerView(state, "pgm", true, "playing").canAnswerNow).toBe(true);
    const answer = act(state, ctx, playingGmActor, {
      type: "submit_answer",
      guess: r1.answer,
    });
    expect(answer.error).toBeUndefined();

    // With another competing player present, switching back remains anti-peek blocked.
    const multi = startGame({
      participants: [modGm, playerOne, playingGm],
      config: { mode: "solo", riddleCount: 3, turnSeconds: 30 },
      now: 1_000,
    });
    let multiState = multi.state;
    const multiCtx = multi.ctx;
    const holderId = multiState.activeParticipantId!;
    const holder = multiState.roster[holderId]!;
    const holderActor: GameActor = {
      participantId: holderId,
      isGm: holder.isGm,
      gmMode: holder.gmMode,
    };
    multiState = riddlesServerModule.handleParticipantChange(multiCtx, multiState, {
      type: "gm_changed",
      participantId: holderId,
      isGm: true,
      gmMode: "moderating",
    }).state;
    multiState = riddlesServerModule.handleParticipantChange(multiCtx, multiState, {
      type: "gm_changed",
      participantId: holderId,
      isGm: holder.isGm,
      gmMode: "playing",
    }).state;
    expect(multiState.riddleModeratedByIds).toContain(holderId);
    const multiResumed = act(multiState, multiCtx, gmActor, { type: "gm_pause_toggle" });
    multiState = multiResumed.state;
    const blocked = act(multiState, multiCtx, holderActor, {
      type: "submit_answer",
      guess: currentRiddle(multiState).answer,
    });
    expect(blocked.error).toBe(
      "You moderated this riddle — you'll rejoin on the next riddle.",
    );
  });

  it("prunes departed attempts on leave and rejects stale override without creating ghost player records", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 2, turnSeconds: 30 },
      now: 1_000,
    });
    let state = initial;
    state = act(state, ctx, p1Actor, { type: "submit_answer", guess: "banana" }).state;
    const p1AttemptId = state.attempts.find((a) => a.participantId === "p1")?.id ?? "";
    expect(p1AttemptId.length).toBeGreaterThan(0);
    state = act(state, ctx, p2Actor, { type: "submit_answer", guess: "plantain" }).state;
    ctx.now = 40_000;
    state = riddlesServerModule.handleTimer(ctx, state, RIDDLES_TIMER_ID).state;
    expect(state.phase).toBe("reveal");

    state = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(state.attempts.some((attempt) => attempt.participantId === "p1")).toBe(false);
    expect(state.attempts.some((attempt) => attempt.participantId === "p2")).toBe(true);
    expect(
      playerView(state, "p2").attempts.some((attempt) => attempt.participantId === "p1"),
    ).toBe(false);

    const override = act(state, ctx, gmActor, {
      type: "gm_override_accept",
      attemptId: p1AttemptId,
    });
    expect(override.error).toBeDefined();
    expect(override.state.players.p1).toBeUndefined();
    expect(Object.keys(override.state.players).sort()).toEqual(["p2"]);

    // A departed solver also loses their reveal winner attribution.
    const solved = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 2, turnSeconds: 30 },
      now: 1_000,
    });
    let solvedState = solved.state;
    const r1 = currentRiddle(solvedState);
    solvedState = act(solvedState, solved.ctx, p1Actor, {
      type: "submit_answer",
      guess: r1.answer,
    }).state;
    expect(solvedState.reveal?.winnerParticipantId).toBe("p1");
    solvedState = riddlesServerModule.handleParticipantChange(solved.ctx, solvedState, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(solvedState.reveal?.winnerParticipantId).toBeNull();
    expect(solvedState.attempts).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 6 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Riddle Me This Round 6 regressions", () => {
  it("R6-06: refreshes stored awards and summary when a podium player is kicked or changes role", () => {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 2, turnSeconds: 30 },
    });
    let state = initial;
    const r1 = currentRiddle(state);
    const solve = act(state, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    state = solve.state;
    expect(state.players.p1?.score ?? 0).toBeGreaterThan(0);

    const ended = act(state, ctx, gmActor, { type: "gm_end_game" });
    expect(ended.error).toBeUndefined();
    state = ended.state;
    expect(state.phase).toBe("finished");
    expect(state.summaryText ?? "").toContain("Ada");
    expect(state.awards.some((award) => award.winnerName === "Ada")).toBe(true);

    // Kick the champion while the podium is showing.
    const kicked = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "left",
      participantId: "p1",
    });
    expect((kicked.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    expect(kicked.state.phase).toBe("finished");
    expect(kicked.state.summaryText ?? "").not.toContain("Ada");
    expect(kicked.state.summaryText ?? "").toContain("nobody cracked");
    expect(kicked.state.awards).toEqual([]);
    expect(
      JSON.stringify({ awards: kicked.state.awards, summaryText: kicked.state.summaryText }),
    ).not.toContain("Ada");

    // A 0-score player switching to moderating refreshes without re-committing.
    const gmChanged = riddlesServerModule.handleParticipantChange(ctx, kicked.state, {
      type: "gm_changed",
      participantId: "p2",
      isGm: true,
      gmMode: "moderating",
    });
    expect(
      (gmChanged.effects ?? []).some((effect) => effect.type === "commit_result"),
    ).toBe(false);
    expect(gmChanged.state.phase).toBe("finished");
    expect(gmChanged.state.awards).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & refresh (QA7-02, R7-02)                           */
/* -------------------------------------------------------------------------- */

describe("Riddle Me This post-podium roster guards", () => {
  function playToPodium() {
    const { state: initial, ctx } = startGame({
      participants: [modGm, playerOne, playerTwo],
      config: { mode: "free_for_all", riddleCount: 3, turnSeconds: 30 },
    });
    const r1 = currentRiddle(initial);
    const solve = act(initial, ctx, p1Actor, { type: "submit_answer", guess: r1.answer });
    expect(solve.error).toBeUndefined();
    const finished = act(solve.state, ctx, gmActor, { type: "gm_end_game" });
    expect(finished.error).toBeUndefined();
    expect(finished.state.phase).toBe("finished");
    return { ctx, state: finished.state };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playToPodium();
    const late = makeParticipant({
      id: "late",
      nickname: "Late",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    const joined = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "joined",
      participant: late,
    }).state;
    expect(joined.roster.late).toBeDefined();
    expect(joined.players.late).toBeUndefined();
    expect(riddlesServerModule.getLeaderboard(joined)?.entries.map((e) => e.id)).not.toContain(
      "late",
    );

    const updated = riddlesServerModule.handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: makeParticipant({ id: "late2", nickname: "Late Two" }),
    }).state;
    expect(updated.players.late2).toBeUndefined();
    expect(riddlesServerModule.getLeaderboard(updated)?.entries.map((e) => e.id)).not.toContain(
      "late2",
    );

    const gmPlaying = riddlesServerModule.handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.players.gm).toBeUndefined();
    expect(riddlesServerModule.getLeaderboard(gmPlaying)?.entries.map((e) => e.id)).not.toContain(
      "gm",
    );
  });

  it("refreshes stored awards and summary on profile_updated during finished without re-committing", () => {
    const { ctx, state } = playToPodium();
    expect(state.summaryText).toContain("Ada");
    const renamed = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...playerOne, nickname: "Ada Lovelace" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.summaryText).toContain("Ada Lovelace");
  });

  it("keeps a real 0-score solo competitor through Playing -> Moderating -> Playing at the finished podium", () => {
    const { ctx, state } = playToPodium();
    expect(riddlesServerModule.getLeaderboard(state)?.entries.map((e) => e.id)).toContain("p2");
    const moderating = riddlesServerModule.handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "p2",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(
      riddlesServerModule.getLeaderboard(moderating)?.entries.map((e) => e.id),
    ).not.toContain("p2");
    const restored = riddlesServerModule.handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: "p2",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(riddlesServerModule.getLeaderboard(restored)?.entries.map((e) => e.id)).toContain("p2");
    expect(
      playerView(restored, "p2").players.map((player) => player.participantId),
    ).toContain("p2");
  });
});
