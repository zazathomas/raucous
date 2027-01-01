import type { ContentPackFull, ContentPackMeta } from "@raucous/shared";
import { TEAM_PRESETS, WordShakeWordSchema } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameEffect,
  GameParticipant,
  ParticipantEvent,
  StateViewer,
  TransitionResult,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_WORDSHAKE_CONFIG,
  WORDSHAKE_BUILTIN_PACKS,
  WORDSHAKE_GAME_ID,
  WORDSHAKE_PACK_FOOD_FEAST,
  WORDSHAKE_PACK_NAIJA_VIBES,
  WORDSHAKE_PACK_POP_PARTY,
  WORDSHAKE_PACK_WORLD_TRAVEL,
  WORDSHAKE_ROUND_TIMER_ID,
  WORDSHAKE_THEME_BONUS,
  findWordPathOnBoard,
  isCommonEnglishWord,
  isValidDictionaryWord,
  normalizeWordShakeWord,
  solveWordShakeBoard,
  spellWordFromPath,
  validatePathOnBoard,
  wordshakeBasePoints,
  wordshakeLengthMultiplier,
  wordshakePraiseForWord,
  wordshakeServerModule,
  type WordShakeAction,
  type WordShakeConfig,
  type WordShakeState,
  type WordShakeView,
} from "../server/index.js";
import { generateWordShakeBoard, WORDSHAKE_BOGGLE_DICE } from "../server/dictionary.js";

/* -------------------------------------------------------------------------- */
/* Test fixtures & harness                                                    */
/* -------------------------------------------------------------------------- */

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function participant(
  id: string,
  overrides: Partial<GameParticipant> = {},
): GameParticipant {
  return {
    id,
    nickname: id.charAt(0).toUpperCase() + id.slice(1),
    avatarColor: "terracotta",
    avatarIcon: "op_shade",
    isGm: false,
    gmMode: "playing",
    connected: true,
    clubProfileId: null,
    ...overrides,
  };
}

const ada = () => participant("ada", { nickname: "Ada", avatarColor: "terracotta" });
const ben = () => participant("ben", { nickname: "Ben", avatarColor: "sage", avatarIcon: "op_spark" });
const cy = () => participant("cy", { nickname: "Cy", avatarColor: "cobalt", avatarIcon: "op_nova" });
const playingGm = () => participant("gm", { nickname: "Host", isGm: true, gmMode: "playing" });
const moderatingGm = () => participant("mod", { nickname: "Mod", isGm: true, gmMode: "moderating" });

interface Harness {
  readonly state: WordShakeState;
  setState(next: WordShakeState): void;
  advance(ms: number): void;
  actor(id: string): GameActor;
  act(id: string, action: WordShakeAction): TransitionResult<WordShakeState>;
  timer(timerId?: string): TransitionResult<WordShakeState>;
  event(ev: ParticipantEvent): TransitionResult<WordShakeState>;
  submit(id: string, word: string, path?: number[]): TransitionResult<WordShakeState>;
  view(viewer: StateViewer): WordShakeView;
  viewAs(id: string): WordShakeView;
  stageView(): WordShakeView;
  boardWords(): string[];
  submitAny(id: string, index?: number): { word: string; result: TransitionResult<WordShakeState> };
}

function createHarness(opts: {
  participants: GameParticipant[];
  config?: Partial<WordShakeConfig>;
  seed?: number;
  now?: number;
}): Harness {
  let now = opts.now ?? 1_000_000;
  const random = seededRandom(opts.seed ?? 123456);
  const participants = opts.participants;
  const packMap = new Map<string, ContentPackFull>();
  for (const pack of WORDSHAKE_BUILTIN_PACKS) {
    packMap.set(pack.id, pack as unknown as ContentPackFull);
  }
  const packs: ContentPackProvider = {
    getPack: (id) => packMap.get(id) ?? null,
    listPacks: (gameId) =>
      WORDSHAKE_BUILTIN_PACKS.filter((pack) => pack.gameId === gameId) as unknown as ContentPackMeta[],
  };
  const ctx = (): GameContext => ({
    roomId: "room-1",
    roomCode: "TEST",
    now,
    random,
    participants,
    packs,
  });

  const initialConfig: WordShakeConfig = {
    ...DEFAULT_WORDSHAKE_CONFIG,
    ...(opts.config ?? {}),
  };
  let state = wordshakeServerModule.createInitialState(ctx(), initialConfig).state;

  const actor = (participantId: string): GameActor => {
    const p = state.roster[participantId];
    return {
      participantId,
      isGm: p?.isGm ?? false,
      gmMode: p?.gmMode ?? "playing",
    };
  };

  const apply = (res: TransitionResult<WordShakeState>): TransitionResult<WordShakeState> => {
    if (!res.error) state = res.state;
    return res;
  };

  const act = (id: string, action: WordShakeAction): TransitionResult<WordShakeState> => {
    const res = wordshakeServerModule.handleAction(ctx(), state, actor(id), action);
    return apply(res);
  };

  const submit = (id: string, word: string, path?: number[]): TransitionResult<WordShakeState> =>
    act(id, {
      type: "submit_word",
      word,
      ...(path ? { path } : {}),
    });

  const boardWords = (): string[] => {
    const solved = solveWordShakeBoard(
      state.board,
      state.gridSize,
      state.config.minWordLength,
      new Set(state.extraThemeWords),
    );
    return [...solved.commonWords].sort(
      (a, b) => wordshakeBasePoints(b) - wordshakeBasePoints(a) || a.localeCompare(b),
    );
  };

  const viewAs = (id: string): WordShakeView => {
    const p = state.roster[id];
    return wordshakeServerModule.projectState(state, {
      kind: "participant",
      participantId: id,
      isGm: p?.isGm ?? false,
      gmMode: p?.gmMode ?? "playing",
    });
  };

  return {
    get state() {
      return state;
    },
    setState(next: WordShakeState) {
      state = next;
    },
    advance(ms: number) {
      now += ms;
    },
    actor,
    act,
    timer(timerId?: string) {
      const res = wordshakeServerModule.handleTimer(
        ctx(),
        state,
        timerId ?? WORDSHAKE_ROUND_TIMER_ID,
      );
      return apply(res);
    },
    event(ev: ParticipantEvent) {
      const res = wordshakeServerModule.handleParticipantChange(ctx(), state, ev);
      return apply(res);
    },
    submit,
    view(viewer: StateViewer) {
      return wordshakeServerModule.projectState(state, viewer);
    },
    viewAs,
    stageView() {
      return wordshakeServerModule.projectState(state, { kind: "stage" });
    },
    boardWords,
    submitAny(id: string, index = 0) {
      const words = boardWords();
      const word = words[index] ?? words[0] ?? "";
      return { word, result: submit(id, word) };
    },
  };
}

function startRound(h: Harness, gmId = "mod"): TransitionResult<WordShakeState> {
  return h.act(gmId, { type: "gm_start_round" });
}

function hasEffect(effects: GameEffect[] | undefined, type: GameEffect["type"]): boolean {
  return (effects ?? []).some((effect) => effect.type === type);
}

/* -------------------------------------------------------------------------- */
/* 1. Scoring math                                                            */
/* -------------------------------------------------------------------------- */

describe("Word Shake scoring math", () => {
  it("matches the official Wordshake QUIZZES = 136 example", () => {
    expect(wordshakeBasePoints("QUIZZES")).toBe(136);
    expect(wordshakeBasePoints("quizzes")).toBe(136);
  });

  it("applies length multipliers 3-4L=1x, 5L=2x, 6L=3x, 7L=4x, 8+L=5x", () => {
    expect(wordshakeLengthMultiplier(3)).toBe(1);
    expect(wordshakeLengthMultiplier(4)).toBe(1);
    expect(wordshakeLengthMultiplier(5)).toBe(2);
    expect(wordshakeLengthMultiplier(6)).toBe(3);
    expect(wordshakeLengthMultiplier(7)).toBe(4);
    expect(wordshakeLengthMultiplier(8)).toBe(5);
    expect(wordshakeLengthMultiplier(12)).toBe(5);

    expect(wordshakeBasePoints("cat")).toBe(5); // 3+1+1
    expect(wordshakeBasePoints("apple")).toBe(18); // 9 * 2
    expect(wordshakeBasePoints("banana")).toBe(24); // 8 * 3
    expect(wordshakeBasePoints("quizzing")).toBe(180); // 36 * 5 (8 letters)
  });

  it("returns tiered praise labels and theme bonus praise", () => {
    expect(wordshakePraiseForWord("cat")).toBe("GOOD!");
    expect(wordshakePraiseForWord("apple")).toBe("GREAT!");
    expect(wordshakePraiseForWord("banana")).toBe("IMPRESSIVE!");
    expect(wordshakePraiseForWord("quizzes")).toBe("AMAZING!");
    expect(wordshakePraiseForWord("quizzing")).toBe("BRILLIANT!");
    expect(wordshakePraiseForWord("incredible")).toBe("INCREDIBLE!");
    expect(wordshakePraiseForWord("jollof", true)).toBe("THEME BONUS!");
  });

  it("normalizes words and paths Qu tiles through path helpers", () => {
    expect(normalizeWordShakeWord("  QuIzZes!! ")).toBe("quizzes");
    expect(spellWordFromPath(["qu", "i", "z", "a"], [0, 1, 2])).toBe("quiz");
    const board = ["qu", "i", "z", "a", "b", "c", "d", "e", "f"];
    expect(validatePathOnBoard(board, 3, [0, 1, 2], "quiz")).toBe(true);
    expect(validatePathOnBoard(board, 3, [0, 0, 1], "quu")).toBe(false);
    expect(findWordPathOnBoard(board, 3, "quiz")).toEqual([0, 1, 2]);
    expect(findWordPathOnBoard(board, 3, "zzz")).toBeNull();
  });

  it("validates dictionary words and common flags", () => {
    expect(isValidDictionaryWord("quiz")).toBe(true);
    expect(isValidDictionaryWord("zzzzq")).toBe(false);
    expect(isValidDictionaryWord("jollof")).toBe(false);
    expect(isValidDictionaryWord("jollof", new Set(["jollof"]))).toBe(true);
    expect(isCommonEnglishWord("quiz")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Board generation                                                        */
/* -------------------------------------------------------------------------- */

describe("Word Shake board generation", () => {
  it("generates deterministic 4x4 boards with seeded random", () => {
    const a = generateWordShakeBoard({
      gridSize: 4,
      minWordLength: 3,
      random: seededRandom(99),
    });
    const b = generateWordShakeBoard({
      gridSize: 4,
      minWordLength: 3,
      random: seededRandom(99),
    });
    expect(a.board).toHaveLength(16);
    expect(a.board).toEqual(b.board);
    expect(a.solved.commonWords.length).toBeGreaterThanOrEqual(20);
    for (let i = 3; i <= 7; i++) {
      expect(a.solved.bucketTotals[i]).toBeTypeOf("number");
    }
    expect(WORDSHAKE_BOGGLE_DICE).toHaveLength(16);
  });

  it("generates 3x3 boards and respects minWordLength=4", () => {
    const small = generateWordShakeBoard({
      gridSize: 3,
      minWordLength: 4,
      random: seededRandom(7),
    });
    expect(small.board).toHaveLength(9);
    expect(small.solved.commonWords.every((word) => word.length >= 4)).toBe(true);
  });

  it("snakes and verifies theme pack words on generated boards", () => {
    const pack = WORDSHAKE_BUILTIN_PACKS.find((p) => p.id === WORDSHAKE_PACK_NAIJA_VIBES);
    expect(pack).toBeDefined();
    const candidates = pack!.items.map((item) => ({
      word: item.word.toLowerCase(),
      hint: item.hint,
    }));
    const extra = new Set(candidates.map((c) => c.word));

    let found: ReturnType<typeof generateWordShakeBoard> | null = null;
    for (let seed = 1; seed <= 60 && !found; seed++) {
      const result = generateWordShakeBoard({
        gridSize: 4,
        minWordLength: 3,
        random: seededRandom(seed),
        themeCandidates: candidates,
        extraThemeWords: extra,
      });
      if (result.seededThemeWords.length > 0) found = result;
    }
    expect(found).not.toBeNull();
    expect(found!.seededThemeWords.length).toBeLessThanOrEqual(2);
    for (const seed of found!.seededThemeWords) {
      expect(findWordPathOnBoard(found!.board, 4, seed.word)).not.toBeNull();
      expect(seed.hint).toBeTruthy();
    }
    expect(found!.solved.topWords.some((entry) => entry.isThemeBonus)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Built-in packs                                                          */
/* -------------------------------------------------------------------------- */

describe("Word Shake built-in packs", () => {
  it("ships 4 curated, valid 46-48 item packs", () => {
    expect(WORDSHAKE_BUILTIN_PACKS).toHaveLength(4);
    const ids = WORDSHAKE_BUILTIN_PACKS.map((pack) => pack.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).toEqual(
      expect.arrayContaining([
        WORDSHAKE_PACK_NAIJA_VIBES,
        WORDSHAKE_PACK_FOOD_FEAST,
        WORDSHAKE_PACK_POP_PARTY,
        WORDSHAKE_PACK_WORLD_TRAVEL,
      ]),
    );

    for (const pack of WORDSHAKE_BUILTIN_PACKS) {
      expect(pack.gameId).toBe(WORDSHAKE_GAME_ID);
      expect(pack.isBuiltin).toBe(true);
      expect(pack.authorProfileId).toBeNull();
      expect(pack.authorName).toBe("Raucous Curated");
      expect(pack.category.trim().length).toBeGreaterThan(0);
      expect(pack.items.length).toBeGreaterThanOrEqual(46);
      expect(pack.items.length).toBeLessThanOrEqual(48);
      expect(pack.itemCount).toBe(pack.items.length);

      const seenWords = new Set<string>();
      for (const item of pack.items) {
        const parsed = WordShakeWordSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        expect(item.word).toMatch(/^[A-Z]{4,9}$/);
        expect(seenWords.has(item.word)).toBe(false);
        seenWords.add(item.word);
        expect(item.hint && item.hint.length > 0).toBe(true);
        expect(item.hint!.length).toBeLessThan(100);
      }
    }
  });

  it("keeps ids, words and hints unique across every built-in pack", () => {
    expect(WORDSHAKE_BUILTIN_PACKS.map((pack) => pack.items.length)).toEqual([48, 46, 46, 48]);
    expect(WORDSHAKE_BUILTIN_PACKS.reduce((sum, pack) => sum + pack.items.length, 0)).toBe(188);

    const seenIds = new Set<string>();
    const seenWords = new Set<string>();
    const seenHints = new Set<string>();
    for (const pack of WORDSHAKE_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);

        const normalizedWord = item.word.trim().toUpperCase();
        expect(seenWords.has(normalizedWord)).toBe(false);
        seenWords.add(normalizedWord);

        const normalizedHint = item.hint?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
        expect(normalizedHint.length).toBeGreaterThan(0);
        expect(seenHints.has(normalizedHint)).toBe(false);
        seenHints.add(normalizedHint);
      }
    }
  });

  it("includes the Naija street & culture words", () => {
    const pack = WORDSHAKE_BUILTIN_PACKS.find((p) => p.id === WORDSHAKE_PACK_NAIJA_VIBES)!;
    expect(pack.title).toBe("Naija Street & Culture");
    expect(pack.category).toBe("Naija Edition");
    const words = pack.items.map((item) => item.word);
    for (const expected of [
      "JOLLOF",
      "SUYA",
      "WAHALA",
      "GBEDU",
      "SHAYO",
      "OWAMBE",
      "NAIJA",
      "LAGOS",
      "ABUJA",
      "BANGER",
      "PLANTAIN",
    ]) {
      expect(words).toContain(expected);
    }
  });

  it("loads selected packs into extraThemeWords, hints and packTitles", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { packIds: [WORDSHAKE_PACK_NAIJA_VIBES] },
    });
    expect(h.state.packTitles).toEqual(["Naija Street & Culture"]);
    expect(h.state.extraThemeWords).toContain("jollof");
    expect(h.state.extraThemeWords).toContain("wahala");
    expect(h.state.themeHints["jollof"]).toBeTruthy();
    const view = h.viewAs("ada");
    expect(view.packTitles).toEqual(["Naija Street & Culture"]);
    expect(view.themeWordCountOnBoard).toBe(0);
  });

  it("runs pure Classic mode with no packs", () => {
    const h = createHarness({ participants: [moderatingGm(), ada()] });
    expect(h.state.packTitles).toEqual([]);
    expect(h.state.extraThemeWords).toEqual([]);
    startRound(h);
    const view = h.viewAs("ada");
    expect(view.themeWordCountOnBoard).toBe(0);
    expect(view.packTitles).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Ready phase & projection secrecy                                        */
/* -------------------------------------------------------------------------- */

describe("Word Shake ready phase and initial projection", () => {
  it("hides the board in ready and exposes spoiler only to Moderating GM", () => {
    const h = createHarness({ participants: [moderatingGm(), ada(), ben()] });
    const playerView = h.viewAs("ada");
    expect(playerView.phase).toBe("ready");
    expect(playerView.board).toEqual([]);
    expect(playerView.lengthBuckets).toEqual([]);
    expect(playerView.reveal).toBeNull();
    expect(playerView.awards).toBeNull();
    expect(playerView.moderatorSpoiler).toBeNull();
    expect(playerView.canSubmit).toBe(false);

    const modView = h.viewAs("mod");
    expect(modView.board).toEqual([]);
    expect(modView.lengthBuckets).toEqual([]);
    expect(modView.isModerating).toBe(true);
    expect(modView.canActAsGm).toBe(true);
    expect(modView.moderatorSpoiler).toEqual({
      feed: [],
      seededThemeWords: [],
      topBoardWords: [],
    });

    const stageView = h.stageView();
    expect(stageView.board).toEqual([]);
    expect(stageView.moderatorSpoiler).toBeNull();
    expect(stageView.myWords).toEqual([]);
  });

  it("starts a round with board, lengthBuckets, timer and sound effects", () => {
    const h = createHarness({ participants: [moderatingGm(), ada(), ben()] });
    const started = startRound(h);
    expect(started.error).toBeUndefined();
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundVersion).toBe(1);
    expect(h.state.board).toHaveLength(16);
    const scheduled = (started.effects ?? []).find((e) => e.type === "schedule_timer");
    expect(scheduled).toMatchObject({
      type: "schedule_timer",
      timerId: WORDSHAKE_ROUND_TIMER_ID,
      durationMs: 90_000,
      label: "Find words!",
    });
    expect(hasEffect(started.effects, "cue_sound")).toBe(true);

    const view = h.viewAs("ada");
    expect(view.phase).toBe("playing");
    expect(view.roundNumber).toBe(1);
    expect(view.totalRounds).toBe(3);
    expect(view.board).toHaveLength(16);
    expect(view.lengthBuckets.map((bucket) => bucket.label)).toEqual([
      "3L",
      "4L",
      "5L",
      "6L",
      "7+",
    ]);
    expect(view.canSubmit).toBe(true);
    expect(view.myWords).toEqual([]);
    expect(view.players.every((p) => p.words === undefined)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Submitting words                                                        */
/* -------------------------------------------------------------------------- */

describe("Word Shake submit_word validation & scoring", () => {
  it("accepts typed and path-traced words, normalizes input and awards points", () => {
    const h = createHarness({ participants: [moderatingGm(), ada(), ben()], seed: 42 });
    startRound(h);
    const word = h.boardWords()[0]!;
    const path = findWordPathOnBoard(h.state.board, h.state.gridSize, word);
    expect(path).not.toBeNull();

    const first = h.submit("ada", word.toUpperCase(), path!);
    expect(first.error).toBeUndefined();
    expect(hasEffect(first.effects, "cue_sound")).toBe(true);

    const view = h.viewAs("ada");
    expect(view.myWords).toHaveLength(1);
    expect(view.myWords[0]?.word).toBe(word);
    expect(view.myWords[0]?.points).toBe(wordshakeBasePoints(word));
    expect(view.myTentativePoints).toBe(wordshakeBasePoints(word));

    const second = h.submitAny("ada", 1);
    expect(second.result.error).toBeUndefined();
    expect(h.viewAs("ada").myWords).toHaveLength(2);
  });

  it("rejects submissions outside playing, while paused, from non-competing and disconnected players", () => {
    const h = createHarness({ participants: [moderatingGm(), ada(), ben()] });
    expect(h.submit("ada", "quiz").error).toBe("No round is open right now.");

    startRound(h);
    const word = h.boardWords()[0]!;
    expect(h.submit("mod", word).error).toBe("Only competing players can submit words.");

    h.event({ type: "disconnected", participantId: "ada" });
    expect(h.submit("ada", word).error).toBe("Reconnect before submitting words.");
    h.event({ type: "reconnected", participantId: "ada" });

    h.act("mod", { type: "gm_pause_toggle" });
    expect(h.submit("ada", word).error).toBe(
      "The round is paused — wait for the host to resume.",
    );
    h.act("mod", { type: "gm_pause_toggle" });
    expect(h.submit("ada", word).error).toBeUndefined();
  });

  it("rejects too-short, untraceable, invalid-path, non-dictionary and duplicate words", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { gridSize: 3, minWordLength: 3 },
      seed: 5,
    });
    startRound(h);

    expect(h.submit("ada", "ab").error).toBe("Words must be at least 3 letters.");

    // Untraceable nonsense (only one 'z' die exists, so zzzz cannot appear).
    expect(h.submit("ada", "zzzz").error).toBe("Word cannot be traced on this board.");

    const word = h.boardWords()[0]!;
    const goodPath = findWordPathOnBoard(h.state.board, 3, word)!;
    // Swap a letter with a non-adjacent index so the path spells the wrong word.
    expect(h.submit("ada", word, [0, 0]).error).toBe("Word cannot be traced on this board.");
    expect(h.submit("ada", word, goodPath).error).toBeUndefined();
    expect(h.submit("ada", word).error).toBe("Already found!");

    // Replace the board with a clean 3x3 spelling an invalid dictionary string.
    h.setState({
      ...h.state,
      board: ["b", "c", "d", "e", "f", "g", "h", "i", "j"],
    });
    expect(h.submit("ada", "bcd", [0, 1, 2]).error).toBe(
      "Not in the Word Shake dictionary.",
    );
  });

  it("scores Qu tile paths using Q(10)+U(1) letter values", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { gridSize: 3, minWordLength: 3 },
    });
    startRound(h);
    h.setState({
      ...h.state,
      board: ["qu", "i", "z", "a", "b", "c", "d", "e", "f"],
    });
    const res = h.submit("ada", "quiz", [0, 1, 2]);
    expect(res.error).toBeUndefined();
    const view = h.viewAs("ada");
    expect(view.myWords[0]?.word).toBe("quiz");
    expect(view.myWords[0]?.points).toBe(22);
  });

  it("awards theme bonus points and THEME BONUS praise for pack words", () => {
    let h: Harness | null = null;
    for (let seed = 1; seed <= 60 && !h; seed++) {
      const candidate = createHarness({
        participants: [moderatingGm(), ada()],
        config: {
          packIds: [WORDSHAKE_PACK_NAIJA_VIBES],
          roundCount: 1,
        },
        seed,
      });
      startRound(candidate);
      if (candidate.state.themeSeedWords.length > 0) h = candidate;
    }
    expect(h).not.toBeNull();
    const themeWord = h!.state.themeSeedWords[0]!.word;
    expect(findWordPathOnBoard(h!.state.board, h!.state.gridSize, themeWord)).not.toBeNull();
    const res = h!.submit("ada", themeWord);
    expect(res.error).toBeUndefined();
    const view = h!.viewAs("ada");
    const entry = view.myWords.find((w) => w.word === themeWord)!;
    expect(entry.isThemeBonus).toBe(true);
    expect(entry.bonusPoints).toBe(WORDSHAKE_THEME_BONUS);
    expect(entry.points).toBe(wordshakeBasePoints(themeWord) + WORDSHAKE_THEME_BONUS);
    expect(entry.praise).toBe("THEME BONUS!");
    expect(view.themeWordCountOnBoard).toBeGreaterThan(0);

    h!.act("mod", { type: "gm_end_round" });
    const reveal = h!.viewAs("ada").reveal!;
    const themeReveal = reveal.themeWordsOnBoard.find((t) => t.word === themeWord);
    expect(themeReveal).toBeDefined();
    expect(themeReveal!.foundBy).toEqual(["Ada"]);
    expect(reveal.missedTopWords.some((m) => m.word === themeWord)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Unique Only vs Keep All                                                 */
/* -------------------------------------------------------------------------- */

describe("Word Shake unique_only vs keep_all scoring", () => {
  it("cancels duplicates across 2+ players in unique_only and awards unique words", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { scoringMode: "unique_only", roundCount: 1 },
    });
    startRound(h);
    const words = h.boardWords();
    const shared = words[0]!;
    const uniqueAda = words[1]!;
    const uniqueBen = words[2]!;

    expect(h.submit("ada", shared).error).toBeUndefined();
    expect(h.submit("ada", uniqueAda).error).toBeUndefined();
    expect(h.submit("ben", shared).error).toBeUndefined();
    expect(h.submit("ben", uniqueBen).error).toBeUndefined();

    const ended = h.act("mod", { type: "gm_end_round" });
    expect(ended.error).toBeUndefined();
    expect(h.state.phase).toBe("round_reveal");
    expect(hasEffect(ended.effects, "cue_sound")).toBe(true);
    expect(h.state.lastRoundWordMeta[shared]?.cancelled).toBe(true);
    expect(h.state.lastRoundWordMeta[uniqueAda]?.cancelled).toBe(false);

    const view = h.viewAs("ada");
    const reveal = view.reveal!;
    expect(reveal.roundNumber).toBe(1);
    expect(reveal.scoringMode).toBe("unique_only");
    expect(reveal.cancelledDuplicates).toHaveLength(1);
    expect(reveal.cancelledDuplicates[0]?.word).toBe(shared);
    expect(new Set(reveal.cancelledDuplicates[0]?.foundBy)).toEqual(new Set(["Ada", "Ben"]));
    expect(reveal.totalBoardWords).toBeGreaterThan(0);
    expect(reveal.missedTopWords.length).toBeGreaterThan(0);
    expect(reveal.missedTopWords.some((m) => m.word === shared)).toBe(false);
    expect(reveal.longestWordFound).not.toBeNull();
    expect(reveal.highestScoringWord).not.toBeNull();

    const adaStanding = view.players.find((p) => p.participantId === "ada")!;
    const benStanding = view.players.find((p) => p.participantId === "ben")!;
    expect(adaStanding.totalScore).toBe(wordshakeBasePoints(uniqueAda));
    expect(adaStanding.roundScore).toBe(wordshakeBasePoints(uniqueAda));
    expect(adaStanding.uniqueWordCount).toBe(1);
    expect(adaStanding.cancelledWordCount).toBe(1);
    expect(benStanding.totalScore).toBe(wordshakeBasePoints(uniqueBen));
    expect(benStanding.cancelledWordCount).toBe(1);
    expect(adaStanding.words?.find((w) => w.word === shared)?.cancelled).toBe(true);
    expect(adaStanding.words?.find((w) => w.word === uniqueAda)?.cancelled).toBeUndefined();
  });

  it("never self-cancels a solo player's repeated word across rounds", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { scoringMode: "unique_only", roundCount: 2 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    const reveal = h.viewAs("ada").reveal!;
    expect(reveal.cancelledDuplicates).toEqual([]);
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.totalScore).toBe(
      wordshakeBasePoints(word),
    );

    // Next round still never cancels a lone finder.
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const word2 = h.boardWords()[0]!;
    h.submit("ada", word2);
    h.timer();
    expect(h.state.phase).toBe("round_reveal");
    expect(h.viewAs("ada").reveal!.cancelledDuplicates).toEqual([]);
  });

  it("awards full points to every finder in keep_all mode", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { scoringMode: "keep_all", roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.submit("ben", word);

    // During play, keep_all shows live confirmed scores without leaking words.
    const midView = h.viewAs("ada");
    expect(midView.reveal).toBeNull();
    const midBen = midView.players.find((p) => p.participantId === "ben")!;
    expect(midBen.roundScore).toBe(wordshakeBasePoints(word));
    expect(midBen.totalScore).toBe(wordshakeBasePoints(word));
    expect(midBen.words).toBeUndefined();
    expect(midView.players.every((p) => p.words === undefined)).toBe(true);

    h.act("mod", { type: "gm_end_round" });
    const reveal = h.viewAs("ada").reveal!;
    expect(reveal.cancelledDuplicates).toEqual([]);
    const adaStanding = h.viewAs("ada").players.find((p) => p.participantId === "ada")!;
    const benStanding = h.viewAs("ada").players.find((p) => p.participantId === "ben")!;
    expect(adaStanding.totalScore).toBe(wordshakeBasePoints(word));
    expect(benStanding.totalScore).toBe(wordshakeBasePoints(word));
    expect(adaStanding.bestWord).toEqual({ word, points: wordshakeBasePoints(word) });
  });

  it("hides pending unique_only round scores during play", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { scoringMode: "unique_only" },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    const view = h.viewAs("ada");
    expect(view.myTentativePoints).toBe(wordshakeBasePoints(word));
    const adaStanding = view.players.find((p) => p.participantId === "ada")!;
    expect(adaStanding.roundWordCount).toBe(1);
    expect(adaStanding.roundScore).toBeNull();
    expect(adaStanding.totalScore).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Secret projection audit                                                 */
/* -------------------------------------------------------------------------- */

describe("Word Shake secret-safe projection audit", () => {
  it("never leaks other players' words or spoilers to Player, Playing GM or Stage during play", () => {
    const h = createHarness({
      participants: [playingGm(), ada(), ben()],
      config: { scoringMode: "unique_only" },
      seed: 42,
    });
    startRound(h, "gm");
    const word = h.boardWords()[0]!;
    const otherWord = h.boardWords()[1]!;
    expect(h.submit("ada", word).error).toBeUndefined();
    expect(h.submit("gm", otherWord).error).toBeUndefined();

    const benView = h.viewAs("ben");
    expect(benView.myWords).toEqual([]);
    expect(benView.moderatorSpoiler).toBeNull();
    expect(benView.reveal).toBeNull();
    expect(benView.awards).toBeNull();
    expect(benView.players.every((p) => p.words === undefined)).toBe(true);
    expect(benView.players.every((p) => p.roundScore === null)).toBe(true);
    expect(benView.teams.every((t) => t.words === undefined)).toBe(true);
    const benJson = JSON.stringify(benView);
    expect(benJson.includes(`"word":"${word}"`)).toBe(false);
    expect(benJson.includes(`"word":"${otherWord}"`)).toBe(false);

    const gmView = h.viewAs("gm");
    expect(gmView.isCompeting).toBe(true);
    expect(gmView.moderatorSpoiler).toBeNull();
    expect(gmView.isModerating).toBe(false);
    expect(gmView.myWords.map((w) => w.word)).toEqual([otherWord]);
    expect(gmView.players.every((p) => p.words === undefined)).toBe(true);
    expect(JSON.stringify(gmView).includes(`"word":"${word}"`)).toBe(false);

    const adaView = h.viewAs("ada");
    expect(adaView.myWords.map((w) => w.word)).toEqual([word]);
    expect(adaView.moderatorSpoiler).toBeNull();

    const stage = h.stageView();
    expect(stage.myWords).toEqual([]);
    expect(stage.isCompeting).toBe(false);
    expect(stage.moderatorSpoiler).toBeNull();
    expect(stage.players.every((p) => p.words === undefined)).toBe(true);
    expect(JSON.stringify(stage).includes(`"word":"${word}"`)).toBe(false);
    expect(JSON.stringify(stage).includes(`"word":"${otherWord}"`)).toBe(false);
  });

  it("exposes moderatorSpoiler ONLY to the Moderating GM", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { packIds: [WORDSHAKE_PACK_NAIJA_VIBES] },
      seed: 42,
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);

    const modView = h.viewAs("mod");
    expect(modView.isModerating).toBe(true);
    expect(modView.myWords).toEqual([]);
    expect(modView.canSubmit).toBe(false);
    const spoiler = modView.moderatorSpoiler!;
    expect(spoiler).not.toBeNull();
    expect(spoiler.feed).toHaveLength(1);
    expect(spoiler.feed[0]).toMatchObject({
      word,
      points: wordshakeBasePoints(word),
      ownerId: "ada",
      ownerName: "Ada",
    });
    expect(spoiler.topBoardWords.length).toBeGreaterThan(0);
    expect(spoiler.seededThemeWords.length).toBe(h.state.themeSeedWords.length);

    expect(h.viewAs("ada").moderatorSpoiler).toBeNull();
    expect(h.stageView().moderatorSpoiler).toBeNull();
  });

  it("clears reveal and awards at final podium and keeps words out of playing views", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    expect(h.viewAs("ben").reveal).not.toBeNull();
    expect(h.viewAs("ben").awards).toBeNull();

    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    const view = h.viewAs("ben");
    expect(view.reveal).toBeNull();
    expect(view.awards).not.toBeNull();
    expect(view.awards?.bestWord).toMatchObject({ word, ownerName: "Ada" });
    expect(view.players.every((p) => p.words === undefined)).toBe(true);
    expect(view.myWords).toEqual([]);
    expect(view.canSubmit).toBe(false);
    expect(h.stageView().myWords).toEqual([]);
    expect(h.stageView().reveal).toBeNull();
  });

  it("hides team word pools and round scores during unique_only play", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben(), cy()],
      config: {
        mode: "teams",
        scoringMode: "unique_only",
        teamCount: 2,
        teamAssignments: {
          ada: TEAM_PRESETS[0].id,
          cy: TEAM_PRESETS[0].id,
          ben: TEAM_PRESETS[1].id,
        },
      },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);

    const benView = h.viewAs("ben");
    expect(benView.myWords).toEqual([]);
    expect(benView.teams.every((t) => t.words === undefined)).toBe(true);
    expect(benView.teams.every((t) => t.roundScore === null)).toBe(true);
    expect(JSON.stringify(benView).includes(`"word":"${word}"`)).toBe(false);

    // Teammate sees the squad pool in myWords, stage does not.
    const cyView = h.viewAs("cy");
    expect(cyView.myTeamId).toBe(TEAM_PRESETS[0].id);
    expect(cyView.myWords.map((w) => w.word)).toEqual([word]);
    expect(h.stageView().myWords).toEqual([]);
    expect(JSON.stringify(h.stageView()).includes(`"word":"${word}"`)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Teams & squads                                                          */
/* -------------------------------------------------------------------------- */

describe("Word Shake teams mode", () => {
  it("dedupes teammate submissions and cancels cross-team duplicates in unique_only", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben(), cy()],
      config: {
        mode: "teams",
        scoringMode: "unique_only",
        teamCount: 2,
        roundCount: 1,
        teamAssignments: {
          ada: TEAM_PRESETS[0].id,
          cy: TEAM_PRESETS[0].id,
          ben: TEAM_PRESETS[1].id,
        },
      },
    });
    startRound(h);
    const words = h.boardWords();
    const shared = words[0]!;
    const uniqueAda = words[1]!;

    expect(h.submit("ada", shared).error).toBeUndefined();
    expect(h.submit("cy", shared).error).toBe("Your squad already found that word!");
    expect(h.submit("ben", shared).error).toBeUndefined();
    expect(h.submit("cy", uniqueAda).error).toBeUndefined();

    const ended = h.act("mod", { type: "gm_end_round" });
    expect(ended.error).toBeUndefined();
    const reveal = h.viewAs("ada").reveal!;
    expect(reveal.cancelledDuplicates).toHaveLength(1);
    expect(reveal.cancelledDuplicates[0]?.word).toBe(shared);
    expect(new Set(reveal.cancelledDuplicates[0]?.foundBy)).toEqual(
      new Set([TEAM_PRESETS[0].name, TEAM_PRESETS[1].name]),
    );

    const teamStandings = h.viewAs("ada").teams;
    const team1 = teamStandings.find((t) => t.teamId === TEAM_PRESETS[0].id)!;
    const team2 = teamStandings.find((t) => t.teamId === TEAM_PRESETS[1].id)!;
    expect(team1.totalScore).toBe(wordshakeBasePoints(uniqueAda));
    expect(team1.roundScore).toBe(wordshakeBasePoints(uniqueAda));
    expect(team1.words?.find((w) => w.word === shared)?.cancelled).toBe(true);
    expect(team2.totalScore).toBe(0);
    expect(team2.cancelledWordCount).toBe(1);
  });

  it("awards full marks to both squads for shared words in keep_all", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: {
        mode: "teams",
        scoringMode: "keep_all",
        teamCount: 2,
        roundCount: 1,
        teamAssignments: { ada: "team-1", ben: "team-2" },
      },
    });
    expect(h.state.teams[0]?.memberIds).toEqual(["ada"]);
    expect(h.state.teams[1]?.memberIds).toEqual(["ben"]);
    startRound(h);
    const word = h.boardWords()[0]!;
    expect(h.submit("ada", word).error).toBeUndefined();
    expect(h.submit("ben", word).error).toBeUndefined();

    const liveTeam = h.viewAs("ada").teams.find((t) => t.teamId === "terracotta-foxes")!;
    expect(liveTeam.roundScore).toBe(wordshakeBasePoints(word));
    expect(liveTeam.totalScore).toBe(wordshakeBasePoints(word));

    h.act("mod", { type: "gm_end_round" });
    const reveal = h.viewAs("ada").reveal!;
    expect(reveal.cancelledDuplicates).toEqual([]);
    for (const team of h.viewAs("ada").teams) {
      expect(team.totalScore).toBe(wordshakeBasePoints(word));
    }
  });

  it("auto-balances unassigned competing players across squads", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben(), cy()],
      config: { mode: "teams", teamCount: 2 },
    });
    const memberCounts = h.state.teams.map((team) => team.memberIds.length);
    expect(memberCounts.reduce((a, b) => a + b, 0)).toBe(3);
    expect(Math.max(...memberCounts) - Math.min(...memberCounts)).toBeLessThanOrEqual(1);
  });

  it("reports team leaderboard and team podium standings", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: {
        mode: "teams",
        roundCount: 1,
        teamCount: 2,
        teamNames: ["Lagos Lions", "Abuja Owls"],
      },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    const board = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(board.mode).toBe("team");
    const teamIds = h.state.teams.map((t) => t.id);
    expect(board.entries).toHaveLength(2);
    expect(board.entries.map((e) => e.teamId)).toEqual(expect.arrayContaining(teamIds));

    const finished = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finished.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.every((s) => s.teamId && s.teamName)).toBe(true);
      expect(commit.result.standings.length).toBeGreaterThanOrEqual(2);
      const winnerStanding = commit.result.standings.find((s) => s.rawScore > 0);
      expect(winnerStanding?.teamName).toMatch(/Lagos Lions|Abuja Owls/);
      expect(winnerStanding?.rank).toBe(1);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Pause contract, timers & double-tap guards                              */
/* -------------------------------------------------------------------------- */

describe("Word Shake pause contract & timer handling", () => {
  it("pauses the timer, rejects submit_word while paused and resumes cleanly", () => {
    const h = createHarness({ participants: [moderatingGm(), ada()] });
    startRound(h);
    const endsAtBefore = h.state.roundEndsAt!;

    const paused = h.act("mod", { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(h.state.paused).toBe(true);
    expect(paused.effects).toEqual([{ type: "pause_timer", timerId: WORDSHAKE_ROUND_TIMER_ID }]);
    expect(h.viewAs("ada").canSubmit).toBe(false);

    const word = h.boardWords()[0]!;
    expect(h.submit("ada", word).error).toBe(
      "The round is paused — wait for the host to resume.",
    );

    h.advance(5000);
    const timerWhilePaused = h.timer();
    expect(timerWhilePaused.state.phase).toBe("playing");
    expect(h.state.roundVersion).toBe(1);

    const resumed = h.act("mod", { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    expect(h.state.paused).toBe(false);
    expect(resumed.effects).toEqual([{ type: "resume_timer", timerId: WORDSHAKE_ROUND_TIMER_ID }]);
    expect(h.state.roundEndsAt).toBe(endsAtBefore + 5000);
    expect(h.viewAs("ada").canSubmit).toBe(true);
    expect(h.submit("ada", word).error).toBeUndefined();
  });

  it("only allows the GM to pause and ignores pause outside playing", () => {
    const h = createHarness({ participants: [moderatingGm(), ada()] });
    expect(h.act("mod", { type: "gm_pause_toggle" }).error).toBe(
      "You can only pause during a round.",
    );
    startRound(h);
    expect(h.act("ada", { type: "gm_pause_toggle" }).error).toBe(
      "Only the game master can do that.",
    );
  });

  it("ends the round automatically when the timer expires or manually via gm_end_round", () => {
    const h = createHarness({ participants: [moderatingGm(), ada()] });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.advance(90_000);
    const timed = h.timer();
    expect(timed.error).toBeUndefined();
    expect(h.state.phase).toBe("round_reveal");
    expect(hasEffect(timed.effects, "clear_timer")).toBe(true);
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.totalScore).toBe(
      wordshakeBasePoints(word),
    );

    // Calling the timer again during reveal is a no-op.
    const again = h.timer();
    expect(again.state).toStrictEqual(h.state);

    // Manual gm_end_round also works while paused.
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    h.act("mod", { type: "gm_pause_toggle" });
    const ended = h.act("mod", { type: "gm_end_round", expectedPhase: "playing" });
    expect(ended.error).toBeUndefined();
    expect(h.state.phase).toBe("round_reveal");
    expect(h.state.paused).toBe(false);
  });

  it("guards gm_start_round and gm_next against expectedPhase double taps", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { roundCount: 2 },
    });
    const first = h.act("mod", { type: "gm_start_round", expectedPhase: "ready" });
    expect(first.error).toBeUndefined();
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundVersion).toBe(1);
    const boardAfterFirst = [...h.state.board];

    const second = h.act("mod", { type: "gm_start_round", expectedPhase: "ready" });
    expect(second.error).toBeUndefined();
    expect(second.effects).toBeUndefined();
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundVersion).toBe(1);
    expect(h.state.board).toEqual(boardAfterFirst);

    h.act("mod", { type: "gm_end_round" });
    expect(h.state.phase).toBe("round_reveal");
    const next = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(next.error).toBeUndefined();
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundIndex).toBe(1);
    expect(h.state.roundVersion).toBe(2);

    const duplicateNext = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(duplicateNext.error).toBeUndefined();
    expect(duplicateNext.effects).toBeUndefined();
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundIndex).toBe(1);
    expect(h.state.roundVersion).toBe(2);

    h.act("mod", { type: "gm_end_round" });
    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(finish.error).toBeUndefined();
    expect(h.state.phase).toBe("final_podium");
    expect(hasEffect(finish.effects, "commit_result")).toBe(true);

    const duplicateFinish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(duplicateFinish.error).toBeUndefined();
    expect(duplicateFinish.effects).toBeUndefined();
    expect(h.state.phase).toBe("final_podium");
  });
});

/* -------------------------------------------------------------------------- */
/* 10. End game, rematch & tie-breaking                                       */
/* -------------------------------------------------------------------------- */

describe("Word Shake end_game, rematch & tie-breaking", () => {
  it("mid-game end_game commits active round scores before finishing", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 3 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    expect(h.state.players["ada"]?.totalScore).toBe(0);

    const ended = h.act("mod", { type: "end_game" });
    expect(ended.error).toBeUndefined();
    expect(h.state.phase).toBe("final_podium");
    expect(h.state.committed).toBe(true);
    expect(wordshakeServerModule.isFinished(h.state)).toBe(true);

    const commit = (ended.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe(WORDSHAKE_GAME_ID);
      const adaStanding = commit.result.standings.find((s) => s.participantId === "ada")!;
      expect(adaStanding.rawScore).toBe(wordshakeBasePoints(word));
      expect(adaStanding.rank).toBe(1);
      expect(commit.result.highlights?.some((h) => h.label === "Longest word")).toBe(true);
    }
    expect(h.viewAs("ada").awards?.bestWord?.word).toBe(word);
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.totalScore).toBe(
      wordshakeBasePoints(word),
    );

    const secondEnd = h.act("mod", { type: "end_game" });
    expect(secondEnd.error).toBe("The game has already finished.");
    expect(h.act("ada", { type: "end_game" }).error).toBe("Only the game master can do that.");
  });

  it("resets cleanly on gm_rematch and allows a fresh committed match", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { roundCount: 1 },
    });
    expect(h.act("mod", { type: "gm_rematch" }).error).toBe(
      "Rematch is only available after the final podium.",
    );
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    expect(h.act("ada", { type: "gm_rematch" }).error).toBe(
      "Only the game master can do that.",
    );

    const rematch = h.act("mod", { type: "gm_rematch" });
    expect(rematch.error).toBeUndefined();
    expect(h.state.phase).toBe("ready");
    expect(h.state.roundIndex).toBe(0);
    expect(h.state.usedThemeWords).toEqual([]);
    expect(h.state.committed).toBe(false);
    expect(h.state.awards).toBeNull();
    expect(h.state.reveal).toBeNull();
    expect(h.state.players["ada"]?.totalScore).toBe(0);
    expect(h.state.roundSubmissions).toEqual({});
    expect(h.viewAs("ada").board).toEqual([]);
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.totalScore).toBe(0);

    startRound(h);
    expect(h.state.phase).toBe("playing");
    expect(h.state.roundIndex).toBe(0);
    const word2 = h.boardWords()[0]!;
    h.submit("ada", word2);
    h.act("mod", { type: "gm_end_round" });
    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(hasEffect(finish.effects, "commit_result")).toBe(true);
  });

  it("breaks equal-score ties as joint champions with shared rank 1", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { scoringMode: "keep_all", roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.submit("ben", word);
    h.act("mod", { type: "gm_end_round" });

    const leaderboard = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(leaderboard.mode).toBe("individual");
    const topEntries = leaderboard.entries.filter((e) => e.rank === 1);
    expect(topEntries).toHaveLength(2);
    expect(topEntries.every((e) => e.score === wordshakeBasePoints(word))).toBe(true);

    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finish.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.filter((s) => s.rank === 1)).toHaveLength(2);
      expect(commit.result.summary).toContain("share");
    }
  });

  it("ranks distinct scores correctly on final podium and leaderboard", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { scoringMode: "unique_only", roundCount: 1 },
    });
    startRound(h);
    const words = h.boardWords();
    const big = words[0]!;
    const small = [...words]
      .reverse()
      .find((word) => word !== big && wordshakeBasePoints(word) < wordshakeBasePoints(big))!;
    expect(small).toBeDefined();
    expect(h.submit("ada", big).error).toBeUndefined();
    expect(h.submit("ben", small).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    const leaderboard = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(leaderboard.entries[0]?.rank).toBe(1);
    expect(leaderboard.entries[0]?.id).toBe("ada");
    expect(leaderboard.entries[0]?.label).toBe("Ada");
    expect(leaderboard.entries[1]?.id).toBe("ben");
    expect(leaderboard.entries[1]?.rank).toBe(2);
    expect(leaderboard.entries[1]?.delta).toBe(wordshakeBasePoints(small));
    expect(leaderboard.entries[0]?.score).toBe(wordshakeBasePoints(big));
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Participant lifecycle                                                  */
/* -------------------------------------------------------------------------- */

describe("Word Shake participant lifecycle", () => {
  it("preserves round submissions across disconnect/reconnect and blocks offline submits", () => {
    const h = createHarness({ participants: [moderatingGm(), ada(), ben()] });
    startRound(h);
    const words = h.boardWords();
    expect(h.submit("ada", words[0]!).error).toBeUndefined();

    h.event({ type: "disconnected", participantId: "ada" });
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.connected).toBe(false);
    expect(h.viewAs("ada").canSubmit).toBe(false);
    expect(h.submit("ada", words[1]!).error).toBe("Reconnect before submitting words.");

    h.event({ type: "reconnected", participantId: "ada" });
    expect(h.viewAs("ada").canSubmit).toBe(true);
    expect(h.submit("ada", words[1]!).error).toBeUndefined();
    expect(h.viewAs("ada").myWords).toHaveLength(2);

    h.act("mod", { type: "gm_end_round" });
    expect(h.viewAs("ada").players.find((p) => p.participantId === "ada")?.uniqueWordCount).toBe(2);
  });

  it("handles participant left, profile updates and gm_changed transitions", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { mode: "teams", teamCount: 2, roundCount: 1 },
    });
    expect(h.state.teams.some((team) => team.memberIds.includes("ben"))).toBe(true);

    h.event({ type: "left", participantId: "ben" });
    expect(h.state.roster["ben"]).toBeUndefined();
    expect(h.state.players["ben"]).toBeUndefined();
    expect(h.state.teams.some((team) => team.memberIds.includes("ben"))).toBe(false);
    startRound(h);
    expect(h.submit("ben", h.boardWords()[0]!).error).toBe(
      "Only competing players can submit words.",
    );

    h.event({
      type: "profile_updated",
      participant: { ...ada(), nickname: "Adaeze", avatarColor: "ochre" },
    });
    const updated = h.viewAs("ada").players.find((p) => p.participantId === "ada")!;
    expect(updated.nickname).toBe("Adaeze");
    expect(updated.avatarColor).toBe("ochre");

    // Promote Ada to Moderating GM mid-round: stops submitting, gains spoiler.
    h.event({
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    const modView = h.viewAs("ada");
    expect(modView.isModerating).toBe(true);
    expect(modView.isCompeting).toBe(false);
    expect(modView.canSubmit).toBe(false);
    expect(modView.moderatorSpoiler).not.toBeNull();
    expect(h.submit("ada", h.boardWords()[0]!).error).toBe(
      "Only competing players can submit words.",
    );

    h.event({
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "playing",
    });
    expect(h.viewAs("ada").isCompeting).toBe(true);
    expect(h.viewAs("ada").canSubmit).toBe(false);
    expect(h.submit("ada", h.boardWords()[0]!).error).toBe(
      "You moderated this round — you'll rejoin on the next round.",
    );
  });

  it("lets a new participant join mid-round and submit", () => {
    const h = createHarness({ participants: [moderatingGm(), ada()] });
    startRound(h);
    const joiner = participant("dee", { nickname: "Dee" });
    h.event({ type: "joined", participant: joiner });
    expect(h.state.players["dee"]).toBeDefined();
    const word = h.boardWords()[0]!;
    expect(h.submit("dee", word).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    expect(h.viewAs("dee").players.find((p) => p.participantId === "dee")?.totalScore).toBe(
      wordshakeBasePoints(word),
    );
  });

  it("collects best-word and longest-word awards across multiple rounds", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { roundCount: 2 },
    });
    startRound(h);
    const words = h.boardWords();
    const round1Word = words[0]!;
    h.submit("ada", round1Word);
    h.act("mod", { type: "gm_end_round" });
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });

    const round2Word = h.boardWords()[0]!;
    h.submit("ada", round2Word);
    h.act("mod", { type: "gm_end_round" });
    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(hasEffect(finish.effects, "commit_result")).toBe(true);
    const awards = h.viewAs("ada").awards!;
    expect(awards.longestWord).not.toBeNull();
    expect(awards.bestWord).not.toBeNull();
    expect(awards.mostUniqueWords?.count).toBe(2);
    expect(h.state.roundsScored).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* 12. Live-verified regression fixes                                         */
/* -------------------------------------------------------------------------- */

describe("Word Shake regression fixes", () => {
  it("preserves a solo playing GM's record, clears current submissions, and blocks peek-and-play until next round", () => {
    const h = createHarness({
      participants: [playingGm(), ada()],
      config: { roundCount: 3, scoringMode: "keep_all" },
    });
    startRound(h, "gm");
    const round1Word = h.boardWords()[0]!;
    expect(h.submit("gm", round1Word).error).toBeUndefined();
    h.act("gm", { type: "gm_end_round" });
    h.act("gm", { type: "gm_next", expectedPhase: "round_reveal" });

    const words = h.boardWords();
    const hostWord = words[0]!;
    const adaWord = words.find((word) => word !== hostWord) ?? words[1]!;
    expect(h.submit("gm", hostWord).error).toBeUndefined();
    expect(h.submit("ada", adaWord).error).toBeUndefined();
    const priorScore = h.state.players["gm"]!.totalScore;
    expect(priorScore).toBeGreaterThan(0);

    const switched = h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(switched.error).toBeUndefined();
    expect(switched.effects ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "toast",
          message: "Switched to Moderating — sitting out this round.",
        }),
      ]),
    );
    expect(h.state.players["gm"]?.totalScore).toBe(priorScore);
    expect(h.state.roundSubmissions["gm"]).toBeUndefined();
    expect(h.viewAs("gm").players.some((p) => p.participantId === "gm")).toBe(true);
    const spoiler = h.viewAs("gm").moderatorSpoiler!;
    expect(spoiler.feed.some((entry) => entry.ownerId === "gm")).toBe(false);
    expect(spoiler.feed.some((entry) => entry.ownerId === "ada")).toBe(true);

    h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "playing",
    });
    expect(h.viewAs("gm").canSubmit).toBe(false);
    expect(h.submit("gm", hostWord).error).toBe(
      "You moderated this round — you'll rejoin on the next round.",
    );

    h.act("gm", { type: "gm_end_round" });
    h.act("gm", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.viewAs("gm").canSubmit).toBe(true);
    expect(h.state.players["gm"]?.totalScore).toBeGreaterThanOrEqual(priorScore);
    expect(h.submit("gm", h.boardWords()[0]!).error).toBeUndefined();
  });

  it("never deletes a solo GM's player record when they switch to Moderating with 0 points", () => {
    const h = createHarness({
      participants: [playingGm()],
      config: { roundCount: 2 },
    });
    startRound(h, "gm");
    const word = h.boardWords()[0]!;
    expect(h.submit("gm", word).error).toBeUndefined();
    const switched = h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(switched.error).toBeUndefined();
    expect(h.state.players["gm"]).toBeDefined();
    expect(h.state.players["gm"]?.totalScore).toBe(0);
    expect(h.state.roundSubmissions["gm"]).toBeUndefined();
    expect(h.viewAs("gm").players.some((p) => p.participantId === "gm")).toBe(false);
  });

  it("assigns a returning moderating GM to the smallest squad and blocks their moderated round in teams mode", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { mode: "teams", teamCount: 2, roundCount: 2 },
    });
    startRound(h);
    expect(h.state.teams.every((team) => !team.memberIds.includes("mod"))).toBe(true);
    const switched = h.event({
      type: "gm_changed",
      participantId: "mod",
      isGm: true,
      gmMode: "playing",
    });
    expect(switched.error).toBeUndefined();
    const squad = h.state.teams.find((team) => team.memberIds.includes("mod"));
    expect(squad).toBeDefined();
    expect(squad!.memberIds.length).toBeLessThanOrEqual(2);
    expect(h.viewAs("mod").canSubmit).toBe(false);
    expect(h.submit("mod", h.boardWords()[0]!).error).toBe(
      "You moderated this round — you'll rejoin on the next round.",
    );
    h.act("mod", { type: "gm_end_round" });
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.viewAs("mod").canSubmit).toBe(true);
    expect(h.submit("mod", h.boardWords()[0]!).error).toBeUndefined();
  });

  it("excludes empty-roster ghost teams from reveal, podium, awards, leaderboard, and commit_result", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { mode: "teams", teamCount: 2, roundCount: 1 },
    });
    startRound(h);
    const benTeam = h.state.teams.find((team) => team.memberIds.includes("ben"))!;
    const adaTeam = h.state.teams.find((team) => team.memberIds.includes("ada"))!;
    const word = h.boardWords()[0]!;
    expect(h.submit("ben", word).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    expect(
      h.viewAs("ada").reveal?.teamStandings.some((team) => team.teamId === benTeam.id),
    ).toBe(true);

    h.event({ type: "left", participantId: "ben" });
    expect(
      h.viewAs("ada").reveal?.teamStandings.some((team) => team.teamId === benTeam.id),
    ).toBe(false);
    expect(h.state.teams.find((team) => team.id === benTeam.id)?.totalScore).toBeGreaterThan(0);

    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finish.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(
        commit.result.standings.some(
          (row) => row.teamId === benTeam.id || row.participantId === "ben",
        ),
      ).toBe(false);
      expect(commit.result.standings.every((row) => row.teamId === adaTeam.id)).toBe(true);
      expect(commit.result.summary).toBe("No words were scored this game.");
    }
    const leaderboard = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(leaderboard.entries.some((entry) => entry.id === benTeam.id)).toBe(false);
    const awards = h.viewAs("ada").awards!;
    expect(awards.mostUniqueWords?.ownerName).not.toBe(benTeam.name);
    expect(awards.winnerLabel).toBe("No winner");
  });

  it("does not commit or crown a winner when end_game is called from ready", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada()],
      config: { roundCount: 3 },
    });
    const ended = h.act("mod", { type: "end_game" });
    expect(ended.error).toBeUndefined();
    expect(h.state.phase).toBe("final_podium");
    expect(h.state.roundsScored).toBe(0);
    expect(hasEffect(ended.effects, "commit_result")).toBe(false);
    const awards = h.viewAs("ada").awards!;
    expect(awards.winnerLabel).toBe("No winner");
    expect(awards.summary).toBe("No rounds were completed.");
  });

  it("labels a scored zero-word round as No winner instead of a 0-point tie", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 3 },
    });
    startRound(h);
    const ended = h.act("mod", { type: "end_game" });
    expect(ended.error).toBeUndefined();
    expect(h.state.roundsScored).toBe(1);
    const commit = (ended.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.summary).toBe("No words were scored this game.");
      expect(commit.result.summary).not.toContain("share the crown with 0 points");
    }
    const awards = h.viewAs("ada").awards!;
    expect(awards.winnerLabel).toBe("No winner");
    expect(awards.summary).toBe("No words were scored this game.");
  });

  it("prunes reveal standings and awards when the round winner is kicked during round_reveal", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    expect(h.submit("ada", word).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    expect(h.viewAs("ben").reveal?.standings.some((row) => row.participantId === "ada")).toBe(
      true,
    );
    expect(h.viewAs("ben").reveal?.longestWordFound?.ownerName).toBe("Ada");

    h.event({ type: "left", participantId: "ada" });
    const reveal = h.viewAs("ben").reveal!;
    expect(reveal.standings.some((row) => row.participantId === "ada")).toBe(false);
    expect(reveal.standings.map((row) => row.participantId)).toEqual(["ben"]);
    expect(reveal.longestWordFound).toBeNull();
    expect(reveal.highestScoringWord).toBeNull();

    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const awards = h.viewAs("ben").awards!;
    expect(awards.longestWord).toBeNull();
    expect(awards.bestWord).toBeNull();
    expect(awards.mostUniqueWords).toBeNull();
    expect(awards.winnerLabel).toBe("No winner");
    expect(awards.summary).toBe("No words were scored this game.");
    const commit = (finish.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.map((row) => row.participantId)).toEqual(["ben"]);
      expect(commit.result.standings[0]?.rawScore).toBe(0);
    }
  });

  it("gm_rematch resets in-engine state and Game #2 commits its own new winner", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben(), playingGm()],
      config: { roundCount: 1 },
    });

    // Game #1: Ada scores while the playing GM switches to moderating mid-round.
    startRound(h);
    h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(h.state.roundModeratedByIds).toContain("gm");
    const word1 = h.boardWords()[0]!;
    expect(h.submit("ada", word1).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    const finish1 = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    expect(wordshakeServerModule.isFinished(h.state)).toBe(true);
    expect(h.state.roundsScored).toBe(1);
    expect(Object.keys(h.state.previousRanks).length).toBeGreaterThan(0);
    const commit1 = (finish1.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit1).toBeDefined();
    if (commit1 && commit1.type === "commit_result") {
      expect(commit1.result.summary).toContain("Ada");
      expect(commit1.result.standings[0]?.participantId).toBe("ada");
    }

    // Rematch fully resets game-scoped state.
    const rematch = h.act("mod", { type: "gm_rematch" });
    expect(rematch.error).toBeUndefined();
    expect(wordshakeServerModule.isFinished(h.state)).toBe(false);
    expect(h.state.phase).toBe("ready");
    expect(h.state.roundModeratedByIds).toEqual([]);
    expect(h.state.roundsScored).toBe(0);
    expect(h.state.previousRanks).toEqual({});
    expect(h.state.awards).toBeNull();
    expect(h.state.reveal).toBeNull();
    expect(h.state.committed).toBe(false);
    expect(h.state.roundSubmissions).toEqual({});
    for (const player of Object.values(h.state.players)) {
      expect(player.totalScore).toBe(0);
    }

    // Game #2: Ben wins and a fresh commit_result carries Ben as the winner.
    startRound(h);
    expect(h.state.roundIndex).toBe(0);
    const word2 = h.boardWords()[0]!;
    expect(h.submit("ben", word2).error).toBeUndefined();
    h.act("mod", { type: "gm_end_round" });
    const finish2 = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    expect(wordshakeServerModule.isFinished(h.state)).toBe(true);
    const commit2 = (finish2.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit2).toBeDefined();
    if (commit2 && commit2.type === "commit_result") {
      expect(commit2.result.summary).toContain("Ben");
      expect(commit2.result.summary).not.toContain("Ada");
      expect(commit2.result.standings[0]?.participantId).toBe("ben");
      expect(
        commit2.result.standings.find((row) => row.participantId === "ada")?.rawScore,
      ).toBe(0);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Unified squad & moderator invariant regressions                            */
/* -------------------------------------------------------------------------- */

describe("Word Shake unified squad/moderator invariant", () => {
  it("excludes a 0-score moderating GM's ghost squad from standings, leaderboard, awards and crown", () => {
    const h = createHarness({
      participants: [playingGm(), ada()],
      config: {
        mode: "teams",
        roundCount: 1,
        teamCount: 2,
        teamAssignments: { gm: "team-1", ada: "team-2" },
      },
    });
    const ghostTeamId = TEAM_PRESETS[0].id;
    const liveTeamId = TEAM_PRESETS[1].id;
    expect(h.state.teams.find((team) => team.id === ghostTeamId)?.memberIds).toEqual(["gm"]);

    // Playing GM switches to Moderating without ever scoring a point.
    h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(h.state.roster["gm"]).toBeDefined();
    expect(h.state.players["gm"]?.totalScore ?? 0).toBe(0);

    expect(h.viewAs("ada").teams.some((team) => team.teamId === ghostTeamId)).toBe(false);
    expect(wordshakeServerModule.getLeaderboard(h.state)!.entries.some((e) => e.id === ghostTeamId)).toBe(
      false,
    );

    startRound(h, "gm");
    const word = h.boardWords()[0]!;
    expect(h.submit("ada", word).error).toBeUndefined();
    expect(h.act("gm", { type: "gm_end_round" }).error).toBeUndefined();
    expect(
      h.viewAs("ada").reveal?.teamStandings.some((team) => team.teamId === ghostTeamId),
    ).toBe(false);

    const finish = h.act("gm", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finish.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(
        commit.result.standings.some(
          (row) => row.teamId === ghostTeamId || row.participantId === "gm",
        ),
      ).toBe(false);
      expect(commit.result.standings.every((row) => row.teamId === liveTeamId)).toBe(true);
      expect(commit.result.summary).toContain(TEAM_PRESETS[1].name);
      expect(commit.result.summary).not.toContain(TEAM_PRESETS[0].name);
    }
    const awards = h.viewAs("ada").awards!;
    expect(awards.mostUniqueWords?.ownerName).toBe(TEAM_PRESETS[1].name);
    expect(awards.winnerLabel).toBe(TEAM_PRESETS[1].name);
  });

  it("keeps a scored still-in-room contributor's squad alive and credited after switching to Moderating", () => {
    const h = createHarness({
      participants: [playingGm(), ada()],
      config: {
        mode: "teams",
        roundCount: 1,
        teamCount: 2,
        teamAssignments: { gm: "team-1", ada: "team-2" },
      },
    });
    startRound(h, "gm");
    const word = h.boardWords()[0]!;
    expect(h.submit("gm", word).error).toBeUndefined();
    expect(h.act("gm", { type: "gm_end_round" }).error).toBeUndefined();
    const earned = h.state.players["gm"]?.totalScore ?? 0;
    expect(earned).toBeGreaterThan(0);

    h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(h.state.roster["gm"]).toBeDefined();
    expect(h.state.players["gm"]?.totalScore).toBe(earned);

    const teamId = TEAM_PRESETS[0].id;
    const board = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(board.entries.some((entry) => entry.id === teamId)).toBe(true);
    const teamStanding = h.viewAs("ada").teams.find((team) => team.teamId === teamId)!;
    expect(teamStanding.totalScore).toBe(earned);
    expect(teamStanding.memberNames).toEqual(["Host"]);

    const finish = h.act("gm", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finish.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      const standing = commit.result.standings.find((row) => row.participantId === "gm");
      expect(standing?.teamId).toBe(teamId);
      expect(standing?.rawScore).toBe(earned);
    }
  });

  it("keeps a scored solo player who switches to Moderating in standings, leaderboard, awards and summary", () => {
    const h = createHarness({
      participants: [moderatingGm(), playingGm(), ada()],
      config: { roundCount: 1 },
    });
    startRound(h, "mod");
    const word = h.boardWords()[0]!;
    expect(h.submit("gm", word).error).toBeUndefined();
    expect(h.act("mod", { type: "gm_end_round" }).error).toBeUndefined();
    const earned = h.state.players["gm"]?.totalScore ?? 0;
    expect(earned).toBeGreaterThan(0);

    h.event({
      type: "gm_changed",
      participantId: "gm",
      isGm: true,
      gmMode: "moderating",
    });
    expect(h.state.roster["gm"]).toBeDefined();
    expect(h.state.players["gm"]?.totalScore).toBe(earned);

    const view = h.viewAs("ada");
    expect(view.players.find((p) => p.participantId === "gm")?.totalScore).toBe(earned);
    const board = wordshakeServerModule.getLeaderboard(h.state)!;
    expect(board.entries.find((entry) => entry.id === "gm")).toMatchObject({
      score: earned,
      rank: 1,
    });

    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    const commit = (finish.effects ?? []).find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      const standing = commit.result.standings.find((row) => row.participantId === "gm");
      expect(standing).toMatchObject({ rawScore: earned, rank: 1 });
      expect(commit.result.summary).toContain("Host");
    }
    const awards = h.viewAs("ada").awards!;
    expect(awards.winnerLabel).toBe("Host");
    expect(awards.mostUniqueWords?.ownerName).toBe("Host");
  });
});

/* -------------------------------------------------------------------------- */
/* Round 6 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Word Shake Round 6 regressions", () => {
  it("R6-06: refreshes stored podium awards when the winner is kicked or a player changes role", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    expect(h.submit("ada", word).error).toBeUndefined();
    expect(h.act("mod", { type: "gm_end_round" }).error).toBeUndefined();
    const finish = h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    expect(h.viewAs("ben").awards?.winnerLabel).toBe("Ada");

    // Kick the champion while the podium is showing.
    const kicked = h.event({ type: "left", participantId: "ada" });
    expect(kicked.error).toBeUndefined();
    expect(h.state.phase).toBe("final_podium");
    expect((kicked.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    const awards = h.viewAs("ben").awards!;
    expect(awards.winnerLabel).toBe("No winner");
    expect(awards.summary).toBe("No words were scored this game.");
    expect(awards.longestWord).toBeNull();
    expect(awards.bestWord).toBeNull();
    expect(awards.mostUniqueWords).toBeNull();
    expect(JSON.stringify(awards)).not.toContain("Ada");

    // A 0-score player switching to moderating refreshes without re-committing.
    const gmChange = h.event({
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect((gmChange.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    expect(h.state.phase).toBe("final_podium");
    expect(h.viewAs("mod").awards?.winnerLabel).toBe("No winner");
    // Fresh game state still emits commit_result when finishing normally.
    expect(finish.effects?.some((effect) => effect.type === "commit_result")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins, rematch & refresh (QA7-02, R7-02)                  */
/* -------------------------------------------------------------------------- */

describe("Word Shake post-podium roster guards", () => {
  function playSoloToPodium() {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben()],
      config: { roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");
    return { h, word };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { h } = playSoloToPodium();
    const late = participant("late", { nickname: "Late" });
    h.event({ type: "joined", participant: late });
    expect(h.state.roster["late"]).toBeDefined();
    expect(h.state.players["late"]).toBeUndefined();
    expect(wordshakeServerModule.getLeaderboard(h.state)?.entries.map((e) => e.id)).not.toContain(
      "late",
    );

    h.event({ type: "profile_updated", participant: participant("late2", { nickname: "Late Two" }) });
    expect(h.state.players["late2"]).toBeUndefined();
    expect(wordshakeServerModule.getLeaderboard(h.state)?.entries.map((e) => e.id)).not.toContain(
      "late2",
    );

    h.event({
      type: "gm_changed",
      participantId: "mod",
      isGm: true,
      gmMode: "playing",
    });
    expect(h.state.players["mod"]).toBeUndefined();
    expect(wordshakeServerModule.getLeaderboard(h.state)?.entries.map((e) => e.id)).not.toContain(
      "mod",
    );
  });

  it("seats podium late joiners into squads and the player pool on gm_rematch (QA7-02)", () => {
    const h = createHarness({
      participants: [moderatingGm(), ada(), ben(), cy()],
      config: { mode: "teams", teamCount: 2, roundCount: 1 },
    });
    startRound(h);
    const word = h.boardWords()[0]!;
    h.submit("ada", word);
    h.act("mod", { type: "gm_end_round" });
    h.act("mod", { type: "gm_next", expectedPhase: "round_reveal" });
    expect(h.state.phase).toBe("final_podium");

    const late = participant("late", { nickname: "Late" });
    h.event({ type: "joined", participant: late });
    expect(h.state.teams.some((team) => team.memberIds.includes("late"))).toBe(false);

    const rematch = h.act("mod", { type: "gm_rematch" });
    expect(rematch.error).toBeUndefined();
    expect(h.state.phase).toBe("ready");
    expect(h.state.players["late"]).toBeDefined();
    expect(h.state.teams.some((team) => team.memberIds.includes("late"))).toBe(true);

    startRound(h);
    const leaderboard = wordshakeServerModule.getLeaderboard(h.state);
    expect(
      leaderboard?.entries.some((entry) => entry.memberIds?.includes("late")),
    ).toBe(true);
  });

  it("refreshes stored awards on profile_updated during final_podium without re-committing", () => {
    const { h } = playSoloToPodium();
    expect(h.state.awards?.winnerLabel).toBe("Ada");
    const renamed = h.event({
      type: "profile_updated",
      participant: participant("ada", { nickname: "Ada Lovelace" }),
    });
    expect((renamed.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    expect(h.state.awards?.winnerLabel).toBe("Ada Lovelace");
  });
});
