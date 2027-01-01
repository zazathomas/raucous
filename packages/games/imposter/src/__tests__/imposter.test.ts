import { readFileSync } from "node:fs";
import type {
  ContentPackFull,
  ContentPackMeta,
  ImposterWord,
} from "@raucous/shared";
import { ImposterWordSchema } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type {
  ImposterAction,
  ImposterConfig,
  ImposterView,
} from "../shared/index.js";
import {
  DEFAULT_IMPOSTER_CONFIG,
  IMPOSTER_BUILTIN_PACK_IDS,
  IMPOSTER_DISCUSSION_TIMER_ID,
  IMPOSTER_GAME_ID,
  IMPOSTER_MANIFEST,
  IMPOSTER_VOTING_TIMER_ID,
  ImposterActionSchema,
  ImposterConfigSchema,
} from "../shared/index.js";
import {
  IMPOSTER_BUILTIN_PACKS,
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  imposterServerModule,
  isFinished,
  projectState,
} from "../server/index.js";
import type { ImposterState } from "../server/index.js";

/* -------------------------------------------------------------------------- */
/* Fixtures & helpers                                                         */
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

const ADA = participant("ada", { nickname: "Ada", avatarColor: "terracotta", avatarIcon: "op_shade" });
const BEN = participant("ben", { nickname: "Ben", avatarColor: "sage", avatarIcon: "op_spark" });
const CY = participant("cy", { nickname: "Cy", avatarColor: "cobalt", avatarIcon: "op_nova" });
const DEE = participant("dee", { nickname: "Dee", avatarColor: "ochre", avatarIcon: "op_rico" });
const EVE = participant("eve", { nickname: "Eve", avatarColor: "pine", avatarIcon: "op_blitz" });
const FAY = participant("fay", { nickname: "Fay", avatarColor: "rust", avatarIcon: "op_bass" });
const GUS = participant("gus", { nickname: "Gus", avatarColor: "indigo", avatarIcon: "op_gizmo" });
const MOD_GM = participant("gm-mod", {
  nickname: "Mod",
  avatarColor: "plum",
  avatarIcon: "op_scout",
  isGm: true,
  gmMode: "moderating",
});
const PLAY_GM = participant("gm-play", {
  nickname: "PlayGM",
  avatarColor: "plum",
  avatarIcon: "op_drift",
  isGm: true,
  gmMode: "playing",
});

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? IMPOSTER_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "ABCD",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<ImposterConfig> = {}): ImposterConfig {
  return ImposterConfigSchema.parse({ ...DEFAULT_IMPOSTER_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<ImposterConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: ImposterState; config: ImposterConfig } {
  const ctx = makeCtx(participants, options);
  const config = parseConfig(configPartial);
  const result = createInitialState(ctx, config);
  if (result.error) {
    throw new Error(`createInitialState failed: ${result.error}`);
  }
  return { ctx, state: result.state, config };
}

function actorOf(p: GameParticipant): GameActor {
  return { participantId: p.id, isGm: p.isGm, gmMode: p.gmMode };
}

function viewerOf(p: GameParticipant): StateViewer {
  return {
    kind: "participant",
    participantId: p.id,
    isGm: p.isGm,
    gmMode: p.gmMode,
  };
}

const STAGE_VIEWER: StateViewer = { kind: "stage" };

function customPack(
  id: string,
  words: ReadonlyArray<{
    word: string;
    category?: string;
    difficulty?: "easy" | "medium" | "hard";
    hint?: string;
  }>,
  overrides: Partial<ContentPackFull<ImposterWord>> = {},
): ContentPackFull<ImposterWord> {
  const items: ImposterWord[] = words.map((entry, index) => ({
    id: `${id}-${String(index + 1).padStart(2, "0")}`,
    word: entry.word,
    category: entry.category ?? "Test Creatures",
    difficulty: entry.difficulty ?? "medium",
    hint: entry.hint ?? `Hint ${index + 1}`,
  }));
  return {
    id,
    gameId: IMPOSTER_GAME_ID,
    title: `Pack ${id}`,
    description: "Test pack",
    category: "Custom",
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

function makeWords(count = 12, prefix = "Word"): Array<{ word: string; category: string; difficulty: "easy" | "medium" | "hard" }> {
  const diffs: Array<"easy" | "medium" | "hard"> = ["easy", "medium", "hard"];
  return Array.from({ length: count }, (_, i) => ({
    word: `${prefix} ${i + 1}`,
    category: "Test Creatures",
    difficulty: diffs[i % diffs.length] ?? "medium",
  }));
}

const TEST_PACK = customPack("test-pack", [
  { word: "ZEBRA-TOP-SECRET", category: "Secret Fauna", difficulty: "medium", hint: "Striped" },
  ...makeWords(15),
]);

function act(
  ctx: GameContext,
  state: ImposterState,
  actor: GameActor,
  action: ImposterAction,
) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: ImposterState, viewer: StateViewer): ImposterView {
  return projectState(state, viewer);
}

function competing(state: ImposterState): string[] {
  return state.roster.filter((p) => p.competing).map((p) => p.id);
}

function crewOf(state: ImposterState): string[] {
  const imposterSet = new Set(state.imposterIds);
  return state.speakerOrder.filter((id) => !imposterSet.has(id));
}

function actorById(state: ImposterState, id: string): GameActor {
  const entry = state.roster.find((p) => p.id === id);
  if (!entry) throw new Error(`Missing roster entry ${id}`);
  return { participantId: entry.id, isGm: entry.isGm, gmMode: entry.gmMode };
}

function enterClueCircle(ctx: GameContext, state: ImposterState): ImposterState {
  return noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
}

function enterVoting(ctx: GameContext, state: ImposterState): ImposterState {
  const clue = enterClueCircle(ctx, state);
  return noError(act(ctx, clue, actorOf(MOD_GM), { type: "gm_next" }));
}

function castVotes(
  ctx: GameContext,
  state: ImposterState,
  votes: Record<string, string>,
): { state: ImposterState; lastEffects: ReturnType<typeof act>["effects"] } {
  let current = state;
  let lastEffects: ReturnType<typeof act>["effects"] = undefined;
  for (const [voterId, targetId] of Object.entries(votes)) {
    const result = act(ctx, current, actorById(current, voterId), {
      type: "submit_vote",
      targetParticipantId: targetId,
    });
    current = noError(result);
    lastEffects = result.effects;
  }
  return { state: current, lastEffects };
}

function expectNoVoteLeak(view: ImposterView) {
  expect(view.reveal).toBeNull();
  expect("voteTallies" in view).toBe(false);
  const json = JSON.stringify(view);
  expect(json).not.toContain("voteTallies");
  expect(json).not.toContain("targetId");
  expect(json).not.toContain('"isImposter"');
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("Imposter manifest & schemas", () => {
  it("exposes the required manifest contract", () => {
    expect(IMPOSTER_MANIFEST).toEqual({
      id: "imposter",
      name: "Imposter",
      tagline: "One secret word, one smooth liar",
      description:
        "Everyone gets the secret word except the Imposter. Give clues around the room, spot the bluff, and vote them out.",
      icon: "mask",
      accentColor: "#8A3B6B",
      minPlayers: 3,
      maxPlayers: 20,
      supportsLeaderboard: true,
      supportsTeams: false,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Everyone shares the secret word — except the Imposter, who has to bluff.",
        "Go round the room with one clue each, then vote out your suspect.",
        "Catch the Imposter and the crew scores; survive the vote and the Imposter steals the round.",
      ],
    });
    expect(IMPOSTER_GAME_ID).toBe("imposter");
  });

  it("re-exports the shared contract from the package root and module", () => {
    expect(rootExports.IMPOSTER_GAME_ID).toBe("imposter");
    expect(rootExports.IMPOSTER_MANIFEST).toBe(IMPOSTER_MANIFEST);
    expect(imposterServerModule.manifest).toBe(IMPOSTER_MANIFEST);
  });

  it("applies documented defaults", () => {
    const parsed = ImposterConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: ["builtin-imposter-nigeria", "builtin-imposter-everyday"],
      roundCount: 5,
      imposterCount: 1,
      showImposterCategoryHint: true,
      impostersKnowEachOther: true,
      discussionDurationSec: 120,
      voteDurationSec: 45,
      autoRevealOnAllVoted: true,
      difficultyFilter: "all",
    });
    expect(DEFAULT_IMPOSTER_CONFIG).toEqual(parsed);
  });

  it("rejects out-of-range config values", () => {
    expect(ImposterConfigSchema.safeParse({ roundCount: 0 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ roundCount: 16 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ imposterCount: 0 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ imposterCount: 4 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ discussionDurationSec: -1 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ discussionDurationSec: 301 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ voteDurationSec: 14 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ voteDurationSec: 121 }).success).toBe(false);
    expect(ImposterConfigSchema.safeParse({ difficultyFilter: "insane" }).success).toBe(false);
  });

  it("parses every action type and rejects malformed actions", () => {
    const actions: ImposterAction[] = [
      { type: "ack_role" },
      { type: "next_speaker" },
      { type: "submit_vote", targetParticipantId: "ben" },
      { type: "gm_next" },
      { type: "gm_next", expectedPhase: "reveal" },
      { type: "gm_show_leaderboard" },
      { type: "gm_show_leaderboard", expectedPhase: "reveal" },
      { type: "gm_pause_toggle" },
      { type: "gm_skip_round" },
    ];
    for (const action of actions) {
      expect(ImposterActionSchema.parse(action)).toEqual(action);
    }
    expect(ImposterActionSchema.safeParse({ type: "dance" }).success).toBe(false);
    expect(ImposterActionSchema.safeParse({ type: "submit_vote" }).success).toBe(false);
    expect(
      ImposterActionSchema.safeParse({ type: "submit_vote", targetParticipantId: "" }).success,
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Curated built-in decks                                                  */
/* -------------------------------------------------------------------------- */

describe("Curated built-in imposter decks", () => {
  it("ships four curated decks with 55 words each (220 total)", () => {
    expect(IMPOSTER_BUILTIN_PACKS).toHaveLength(4);
    expect(IMPOSTER_BUILTIN_PACKS.map((p) => p.id)).toEqual([...IMPOSTER_BUILTIN_PACK_IDS]);
    expect(IMPOSTER_BUILTIN_PACKS.map((p) => p.title)).toEqual([
      "Naija Table",
      "Everyday & Pop Culture",
      "Jobs, Sports & Hobbies",
      "Tricky Club Curveballs",
    ]);
    expect(IMPOSTER_BUILTIN_PACKS.map((p) => p.description)).toEqual([
      "Jollof, Danfo, Owambe, Afrobeats, Lagos landmarks, and iconic Naija culture.",
      "Crowd-pleasing places, foods, movies, animals, and everyday life.",
      "Professions, sports, games, instruments, and skills.",
      "Clever concepts, social moments, and subtle curveballs for sharp bluffers.",
    ]);

    let total = 0;
    for (const pack of IMPOSTER_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("imposter");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(55);
      expect(pack.itemCount).toBe(55);
      total += pack.items.length;
    }
    expect(total).toBe(220);
  });

  it("has unique ids and unique words across all four decks with varied difficulty", () => {
    const seenIds = new Set<string>();
    const seenWords = new Set<string>();

    for (const pack of IMPOSTER_BUILTIN_PACKS) {
      const difficulties = new Set(pack.items.map((item) => item.difficulty));
      expect(difficulties.has("easy")).toBe(true);
      expect(difficulties.has("medium")).toBe(true);
      expect(difficulties.has("hard")).toBe(true);

      for (const item of pack.items) {
        const parsed = ImposterWordSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);
        const wordKey = item.word.trim().toLowerCase();
        expect(seenWords.has(wordKey)).toBe(false);
        seenWords.add(wordKey);
        expect(item.word.trim().length).toBeGreaterThan(0);
        expect(item.category.trim().length).toBeGreaterThan(0);
        expect(item.hint && item.hint.trim().length > 0).toBe(true);
      }
    }

    expect(seenIds.size).toBe(220);
    expect(seenWords.size).toBe(220);
  });

  it("never leaks a secret word inside its own category hint", () => {
    for (const pack of IMPOSTER_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const wordTokens = item.word
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 4);
        const catTokens = item.category
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 4);
        const overlap = wordTokens.filter((t) => catTokens.includes(t));
        expect(overlap, `${item.id}: "${item.word}" overlaps category "${item.category}"`).toEqual([]);
      }
    }
  });

  it("enforces zero duplicate normalized words and crisp schema across all built-in decks", () => {
    const normalize = (value: string) =>
      value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    const seenIds = new Set<string>();
    const seenWords = new Set<string>();
    let total = 0;

    for (const pack of IMPOSTER_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      for (const item of pack.items) {
        expect(ImposterWordSchema.safeParse(item).success, `${item.id}: invalid schema`).toBe(true);
        expect(seenIds.has(item.id), `${item.id}: duplicate id`).toBe(false);
        seenIds.add(item.id);

        const key = normalize(item.word);
        expect(key.length, `${item.id}: empty word`).toBeGreaterThan(0);
        expect(seenWords.has(key), `${item.id}: duplicate word "${item.word}"`).toBe(false);
        seenWords.add(key);

        expect(item.word.length, `${item.id}: "${item.word}" is too long`).toBeLessThanOrEqual(40);
        expect(item.hint?.trim().length ?? 0, `${item.id}: missing hint`).toBeGreaterThan(0);
        expect(item.category.trim().length, `${item.id}: missing category`).toBeGreaterThan(0);
        total += 1;
      }
    }

    expect(total).toBe(220);
    expect(seenIds.size).toBe(220);
    expect(seenWords.size).toBe(220);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Initial deal, deck loading & imposter fairness                          */
/* -------------------------------------------------------------------------- */

describe("Initial deal & deck loading", () => {
  it("deals round 1 in roles phase with a shuffled speaker order and imposter(s)", () => {
    const { state } = start([ADA, BEN, CY, DEE]);
    expect(state.phase).toBe("roles");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(5);
    expect(state.currentWord).not.toBeNull();
    expect(state.effectiveImposterCount).toBe(1);
    expect(state.imposterIds).toHaveLength(1);
    expect(state.speakerOrder).toHaveLength(4);
    expect(new Set(state.speakerOrder)).toEqual(new Set(["ada", "ben", "cy", "dee"]));
    expect(state.readyParticipantIds).toEqual([]);
    expect(state.votes).toEqual({});
    expect(state.roundOutcome).toBeNull();
    expect(state.paused).toBe(false);
  });

  it("clamps imposter count so crewmates always hold a majority", () => {
    expect(start([ADA, BEN, CY], { imposterCount: 3 }).state.effectiveImposterCount).toBe(1);
    expect(start([ADA, BEN, CY, DEE], { imposterCount: 3 }).state.effectiveImposterCount).toBe(1);
    expect(
      start([ADA, BEN, CY, DEE, EVE], { imposterCount: 3 }).state.effectiveImposterCount,
    ).toBe(2);
    expect(
      start([ADA, BEN, CY, DEE, EVE, FAY], { imposterCount: 3 }).state.effectiveImposterCount,
    ).toBe(2);
    expect(
      start([ADA, BEN, CY, DEE, EVE, FAY, GUS], { imposterCount: 3 }).state
        .effectiveImposterCount,
    ).toBe(3);
  });

  it("excludes moderating GMs from the round but deals playing GMs in", () => {
    const { state } = start([ADA, BEN, CY, MOD_GM, PLAY_GM]);
    expect(state.speakerOrder).not.toContain(MOD_GM.id);
    expect(state.speakerOrder).toContain(PLAY_GM.id);
    expect(state.speakerOrder).toHaveLength(4);
    expect(state.imposterIds).not.toContain(MOD_GM.id);
  });

  it("loads selected pack titles and filters by difficulty when enough words exist", () => {
    const { state } = start([ADA, BEN, CY], {
      packIds: ["builtin-imposter-nigeria", "builtin-imposter-everyday"],
    });
    expect(state.packTitles).toEqual(["Naija Table", "Everyday & Pop Culture"]);
    expect(state.deck).toHaveLength(109);
    expect(state.currentWord).not.toBeNull();

    const hardOnly = start([ADA, BEN, CY], {
      packIds: ["builtin-imposter-tricky"],
      difficultyFilter: "hard",
    });
    expect(hardOnly.state.deck.length).toBeGreaterThanOrEqual(5);
    for (const word of hardOnly.state.deck) {
      expect(word.difficulty).toBe("hard");
    }
  });

  it("falls back to all difficulties when a filter yields fewer than 5 words", () => {
    const tiny = customPack("tiny", [
      { word: "Easy One", difficulty: "easy" },
      { word: "Easy Two", difficulty: "easy" },
      ...Array.from({ length: 6 }, (_, i) => ({
        word: `Medium ${i + 1}`,
        difficulty: "medium" as const,
      })),
    ]);
    const { state } = start(
      [ADA, BEN, CY],
      { packIds: ["tiny"], difficultyFilter: "easy" },
      { packs: [tiny] },
    );
    expect(state.deck).toHaveLength(7);
    expect(state.currentWord).not.toBeNull();
    expect(state.deck.some((w) => w.difficulty === "medium")).toBe(true);
  });

  it("falls back to the first provider pack, then to the first built-in pack", () => {
    const custom = customPack("custom-deck", makeWords(4, "Alpha"));
    const withProvider = start(
      [ADA, BEN, CY],
      { packIds: ["does-not-exist"] },
      { packs: [custom] },
    );
    expect(withProvider.state.packTitles).toEqual(["Pack custom-deck"]);
    expect(withProvider.state.deck).toHaveLength(3);
    expect(withProvider.state.currentWord).not.toBeNull();

    const noPacks = start([ADA, BEN, CY], { packIds: ["does-not-exist"] }, { packs: [] });
    expect(noPacks.state.packTitles).toEqual([IMPOSTER_BUILTIN_PACKS[0]?.title]);
    expect(noPacks.state.deck).toHaveLength(54);
    expect(noPacks.state.currentWord).not.toBeNull();
  });

  it("shuffles deterministically with the injected RNG", () => {
    const a = start([ADA, BEN, CY], {}, { random: seededRandom(7) });
    const b = start([ADA, BEN, CY], {}, { random: seededRandom(7) });
    expect(a.state.deck.map((w) => w.id)).toEqual(b.state.deck.map((w) => w.id));
    expect(a.state.imposterIds).toEqual(b.state.imposterIds);
    expect(a.state.speakerOrder).toEqual(b.state.speakerOrder);
  });

  it("avoids selecting the same imposter two rounds in a row when the room is large enough", () => {
    const { ctx, state } = start([ADA, BEN, CY], { roundCount: 4 }, { random: seededRandom(11) });
    let current = state;
    const dealt: string[] = [current.imposterIds[0] ?? ""];
    for (let round = 0; round < 3; round += 1) {
      let next = current;
      while (next.phase !== "reveal") {
        next = noError(act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }));
      }
      // Direct reveal -> next round (no forced leaderboard detour).
      next = noError(
        act(ctx, next, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
      );
      expect(next.phase).toBe("roles");
      expect(next.roundIndex).toBe(round + 1);
      const imposter = next.imposterIds[0] ?? "";
      expect(imposter).not.toBe(dealt[dealt.length - 1]);
      dealt.push(imposter);
      current = next;
    }
    expect(new Set(dealt).size).toBeGreaterThan(1);
  });

  it("reshuffles the discard pile when the deck runs out", () => {
    const twoWords = customPack("two-words", [
      { word: "First Word" },
      { word: "Second Word" },
    ]);
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { packIds: ["two-words"], roundCount: 3 },
      { packs: [twoWords] },
    );
    const firstId = state.currentWord?.id;
    const afterSkip1 = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_skip_round" }));
    expect(afterSkip1.currentWord?.id).not.toBe(firstId);
    // Rapid duplicate re-deal inside the debounce window is ignored.
    const duplicateSkip = act(ctx, afterSkip1, actorOf(MOD_GM), { type: "gm_skip_round" });
    expect(duplicateSkip.error).toBeUndefined();
    expect(duplicateSkip.state.dealVersion).toBe(afterSkip1.dealVersion);
    const afterSkip2 = noError(
      act({ ...ctx, now: ctx.now + 400 }, afterSkip1, actorOf(MOD_GM), { type: "gm_skip_round" }),
    );
    expect(afterSkip2.currentWord).not.toBeNull();
    expect(afterSkip2.currentWord?.id).not.toBe(afterSkip1.currentWord?.id);
    expect(["two-words-01", "two-words-02"]).toContain(afterSkip2.currentWord?.id);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Roles -> clue_circle -> voting -> reveal lifecycle                      */
/* -------------------------------------------------------------------------- */

describe("Round lifecycle", () => {
  it("auto-advances to clue_circle when every connected competing player readies up", () => {
    const { ctx, state } = start([ADA, BEN, CY]);
    const a = act(ctx, state, actorOf(ADA), { type: "ack_role" });
    expect(a.error).toBeUndefined();
    expect(a.state.phase).toBe("roles");
    expect(a.state.readyParticipantIds).toEqual(["ada"]);

    // Duplicate ack rejected
    expect(act(ctx, a.state, actorOf(ADA), { type: "ack_role" }).error).toBeTruthy();
    // Moderating GM cannot ack
    const withMod = start([ADA, BEN, CY, MOD_GM]);
    expect(act(withMod.ctx, withMod.state, actorOf(MOD_GM), { type: "ack_role" }).error).toBeTruthy();

    const b = act(ctx, a.state, actorOf(BEN), { type: "ack_role" });
    const c = act(ctx, b.state, actorOf(CY), { type: "ack_role" });
    expect(c.error).toBeUndefined();
    expect(c.state.phase).toBe("clue_circle");
    expect(c.state.currentSpeakerIndex).toBe(0);
    expect(c.effects).toEqual([
      { type: "clear_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID },
      {
        type: "schedule_timer",
        timerId: IMPOSTER_DISCUSSION_TIMER_ID,
        durationMs: 120_000,
        label: "Discussion timer",
      },
      { type: "cue_sound", cue: "turn_start" },
    ]);
  });

  it("does not wait for disconnected players when auto-advancing roles", () => {
    const disconnectedBen = { ...BEN, connected: false };
    const { ctx, state } = start([ADA, disconnectedBen, CY]);
    let current = noError(act(ctx, state, actorOf(ADA), { type: "ack_role" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "ack_role" }));
    expect(current.phase).toBe("clue_circle");
  });

  it("schedules no discussion timer when discussionDurationSec is 0", () => {
    const { ctx, state } = start([ADA, BEN, CY], { discussionDurationSec: 0 });
    const result = act(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
    expect(result.error).toBeUndefined();
    expect(result.state.phase).toBe("clue_circle");
    expect(result.effects).toBeDefined();
    expect(result.effects?.some((e) => e.type === "schedule_timer")).toBe(false);
    expect(result.effects).toContainEqual({ type: "cue_sound", cue: "turn_start" });
  });

  it("advances the speaking spotlight for only the current speaker or a GM, clamped at the end", () => {
    const { ctx, state } = start([ADA, BEN, CY]);
    const clue = enterClueCircle(ctx, state);
    expect(clue.currentSpeakerIndex).toBe(0);
    const speaker0 = clue.speakerOrder[0] ?? "";
    const speaker1 = clue.speakerOrder[1] ?? "";
    const other = clue.speakerOrder.find((id) => id !== speaker0 && id !== speaker1) ?? "";

    // A non-speaker, non-GM is rejected
    expect(
      act(ctx, clue, actorById(clue, other), { type: "next_speaker" }).error,
    ).toBeTruthy();

    // The current speaker advances the spotlight
    let current = noError(act(ctx, clue, actorById(clue, speaker0), { type: "next_speaker" }));
    expect(current.currentSpeakerIndex).toBe(1);

    // A rapid duplicate GM advance inside the debounce window is ignored (double-tap guard).
    const duplicate = act(ctx, current, actorOf(MOD_GM), { type: "next_speaker" });
    expect(duplicate.error).toBeUndefined();
    expect(duplicate.state.currentSpeakerIndex).toBe(1);

    // A GM can also advance once the debounce window passes
    const laterCtx = { ...ctx, now: ctx.now + 300 };
    current = noError(act(laterCtx, current, actorOf(MOD_GM), { type: "next_speaker" }));
    expect(current.currentSpeakerIndex).toBe(2);

    // Clamped at last speaker (idempotent)
    const clamped = act(laterCtx, current, actorOf(MOD_GM), { type: "next_speaker" });
    expect(clamped.error).toBeUndefined();
    expect(clamped.state.currentSpeakerIndex).toBe(2);

    // Rejected outside clue_circle
    expect(act(ctx, state, actorOf(MOD_GM), { type: "next_speaker" }).error).toBeTruthy();
  });

  it("keeps clue-circle spotlight aligned when earlier or final speakers are removed", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const clue = enterClueCircle(ctx, state);
    const stepped = noError(act(ctx, clue, actorOf(MOD_GM), { type: "next_speaker" }));
    expect(stepped.currentSpeakerIndex).toBe(1);
    const currentId = stepped.speakerOrder[1] ?? "";
    const earlierId = stepped.speakerOrder[0] ?? "";

    const afterEarlier = handleParticipantChange(stepped, {
      type: "left",
      participantId: earlierId,
    }).state;
    expect(afterEarlier.currentSpeakerIndex).toBe(0);
    expect(afterEarlier.speakerOrder[afterEarlier.currentSpeakerIndex]).toBe(currentId);

    let lastState = afterEarlier;
    let stepNow = ctx.now + 500;
    while (lastState.currentSpeakerIndex < lastState.speakerOrder.length - 1) {
      lastState = noError(
        act({ ...ctx, now: stepNow }, lastState, actorOf(MOD_GM), {
          type: "next_speaker",
        }),
      );
      stepNow += 500;
    }
    const lastSpeakerId = lastState.speakerOrder[lastState.currentSpeakerIndex] ?? "";
    const afterLast = handleParticipantChange(lastState, {
      type: "left",
      participantId: lastSpeakerId,
    });
    expect(afterLast.state.phase).toBe("voting");
    expect(afterLast.effects?.some((effect) => effect.type === "schedule_timer")).toBe(true);
  });

  it("moves clue_circle -> voting with a voting timer and buzz cue", () => {
    const { ctx, state } = start([ADA, BEN, CY], { voteDurationSec: 60 });
    const clue = enterClueCircle(ctx, state);
    const voting = act(ctx, clue, actorOf(MOD_GM), { type: "gm_next" });
    expect(voting.error).toBeUndefined();
    expect(voting.state.phase).toBe("voting");
    expect(voting.state.paused).toBe(false);
    expect(voting.effects).toEqual([
      { type: "clear_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID },
      {
        type: "schedule_timer",
        timerId: IMPOSTER_VOTING_TIMER_ID,
        durationMs: 60_000,
        label: "Voting timer",
      },
      { type: "cue_sound", cue: "buzz" },
    ]);
  });

  it("runs a full game from roles through reveal, leaderboard, next round, and podium", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { roundCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    let current = state;

    // Round 1: all ready
    for (const p of [ADA, BEN, CY, DEE]) {
      current = noError(act(ctx, current, actorOf(p), { type: "ack_role" }));
    }
    expect(current.phase).toBe("clue_circle");

    // Open voting, then everyone votes for the imposter
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("voting");
    const imp1 = current.imposterIds[0] ?? "";
    const crew1 = crewOf(current);
    const votes: Record<string, string> = {};
    for (const id of current.speakerOrder) {
      votes[id] = id === imp1 ? (crew1[0] ?? id) : imp1;
    }
    const { state: afterVotes, lastEffects } = castVotes(ctx, current, votes);
    expect(afterVotes.phase).toBe("reveal");
    expect(lastEffects).toContainEqual({
      type: "cue_sound",
      cue: "correct",
    });
    expect(lastEffects).toContainEqual({
      type: "clear_timer",
      timerId: IMPOSTER_VOTING_TIMER_ID,
    });

    // Reveal -> next round DIRECTLY when another round remains
    // Stale expectedPhase is a safe no-op and never skips a phase.
    const staleReveal = act(ctx, afterVotes, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "voting",
    });
    expect(staleReveal.error).toBeUndefined();
    expect(staleReveal.state).toBe(afterVotes);

    const round2 = noError(
      act(ctx, afterVotes, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.roundIndex).toBe(1);
    expect(round2.readyParticipantIds).toEqual([]);
    expect(round2.votes).toEqual({});
    expect(round2.roundOutcome).toBeNull();
    expect(round2.currentWord?.id).not.toBe(state.currentWord?.id);

    // Round 2: skip voting via timer expiry (zero votes -> tie -> imposter wins)
    let r2 = noError(act(ctx, round2, actorOf(MOD_GM), { type: "gm_next" }));
    r2 = noError(act(ctx, r2, actorOf(MOD_GM), { type: "gm_next" }));
    expect(r2.phase).toBe("voting");
    const expired = handleTimer(r2, IMPOSTER_VOTING_TIMER_ID);
    expect(expired.state.phase).toBe("reveal");
    expect(expired.state.roundOutcome?.outcome).toBe("imposter_wins");
    expect(expired.state.roundOutcome?.isTie).toBe(true);
    expect(expired.effects).toContainEqual({ type: "cue_sound", cue: "wrong" });

    // Final reveal -> podium with committed result, fanfare and cleared timers
    const podium = act(ctx, expired.state, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.error).toBeUndefined();
    expect(podium.state.phase).toBe("podium");
    expect(isFinished(podium.state)).toBe(true);
    expect(podium.effects).toContainEqual({ type: "clear_all_timers" });
    expect(podium.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });
    const commit = podium.effects?.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("imposter");
      expect(commit.result.standings).toHaveLength(4);
      const labels = (commit.result.highlights ?? []).map((h) => h.label);
      expect(labels).toContain("Smoothest Bluffer");
      expect(labels).toContain("Top Detective");
    }

    // Further gm_next on podium rejected and does not commit again
    const repeat = act(ctx, podium.state, actorOf(MOD_GM), { type: "gm_next" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();
  });

  it("supports an explicit gm_show_leaderboard detour and guards stale expectedPhase", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { roundCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    expect(revealed.phase).toBe("reveal");

    // Stale expectedPhase on reveal is a safe no-op.
    const staleReveal = act(ctx, revealed, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "voting",
    });
    expect(staleReveal.error).toBeUndefined();
    expect(staleReveal.state).toBe(revealed);
    expect(staleReveal.effects).toBeUndefined();

    // Non-GM cannot request standings.
    expect(
      act(ctx, revealed, actorOf(ADA), { type: "gm_show_leaderboard", expectedPhase: "reveal" }).error,
    ).toMatch(/only a gm/i);

    // Stale expectedPhase on gm_show_leaderboard is also a safe no-op.
    const staleShow = act(ctx, revealed, actorOf(MOD_GM), {
      type: "gm_show_leaderboard",
      expectedPhase: "voting",
    });
    expect(staleShow.error).toBeUndefined();
    expect(staleShow.state).toBe(revealed);

    const leaderboard = noError(
      act(ctx, revealed, actorOf(MOD_GM), {
        type: "gm_show_leaderboard",
        expectedPhase: "reveal",
      }),
    );
    expect(leaderboard.phase).toBe("leaderboard");

    // Stale expectedPhase on leaderboard never skips to the next round.
    const staleLeaderboard = act(ctx, leaderboard, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "reveal",
    });
    expect(staleLeaderboard.state).toBe(leaderboard);

    const round2 = noError(
      act(ctx, leaderboard, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "leaderboard" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.roundIndex).toBe(1);

    // Final round: gm_show_leaderboard is rejected and gm_next enters the podium.
    const finalVoting = enterVoting(ctx, round2);
    const finalReveal = noError(act(ctx, finalVoting, actorOf(MOD_GM), { type: "gm_next" }));
    expect(finalReveal.phase).toBe("reveal");
    expect(
      act(ctx, finalReveal, actorOf(MOD_GM), {
        type: "gm_show_leaderboard",
        expectedPhase: "reveal",
      }).error,
    ).toBeTruthy();
    const podium = noError(
      act(ctx, finalReveal, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(podium.phase).toBe("podium");
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Voting rules & scoring                                                  */
/* -------------------------------------------------------------------------- */

describe("Voting & scoring", () => {
  it("rejects self-votes, duplicate votes, invalid targets and voting outside voting phase", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { autoRevealOnAllVoted: false, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );

    // Not voting yet
    expect(
      act(ctx, state, actorOf(ADA), { type: "submit_vote", targetParticipantId: "ben" }).error,
    ).toBeTruthy();

    const voting = enterVoting(ctx, state);

    // Concurrent self-vote
    const selfVote = act(ctx, voting, actorOf(ADA), {
      type: "submit_vote",
      targetParticipantId: ADA.id,
    });
    expect(selfVote.error).toMatch(/cannot vote for yourself/i);
    expect(selfVote.state).toBe(voting);

    // Unknown target
    const badTarget = act(ctx, voting, actorOf(ADA), {
      type: "submit_vote",
      targetParticipantId: "nobody",
    });
    expect(badTarget.error).toBeTruthy();

    // Moderating GM cannot vote
    const modVote = act(ctx, voting, actorOf(MOD_GM), {
      type: "submit_vote",
      targetParticipantId: BEN.id,
    });
    expect(modVote.error).toBeTruthy();

    // Valid vote locks in and cannot be changed
    const cast = act(ctx, voting, actorOf(ADA), {
      type: "submit_vote",
      targetParticipantId: BEN.id,
    });
    expect(cast.error).toBeUndefined();
    expect(cast.state.votes["ada"]).toBe("ben");
    const duplicate = act(ctx, cast.state, actorOf(ADA), {
      type: "submit_vote",
      targetParticipantId: CY.id,
    });
    expect(duplicate.error).toMatch(/already locked/i);
    expect(duplicate.state).toBe(cast.state);
  });

  it("auto-reveals when all connected competing players vote (and waits when disabled)", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { autoRevealOnAllVoted: true, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    let voting = enterVoting(ctx, state);
    const players = voting.speakerOrder;
    const p0 = players[0] ?? "";
    const p1 = players[1] ?? "";
    const p2 = players[2] ?? "";
    const p3 = players[3] ?? "";

    const votes: Record<string, string> = {
      [p0]: p1,
      [p1]: p0,
      [p2]: p0,
      [p3]: p0,
    };
    let current = voting;
    for (const [index, [voterId, targetId]] of Object.entries(votes).entries()) {
      const result = act(ctx, current, actorById(current, voterId), {
        type: "submit_vote",
        targetParticipantId: targetId ?? "",
      });
      current = noError(result);
      if (index < 3) {
        expect(current.phase).toBe("voting");
      }
    }
    expect(current.phase).toBe("reveal");

    // With autoReveal disabled, all votes stay in voting until GM advances.
    const manual = start(
      [ADA, BEN, CY],
      { autoRevealOnAllVoted: false, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    voting = enterVoting(manual.ctx, manual.state);
    const [m0, m1, m2] = voting.speakerOrder;
    const manualVotes = castVotes(manual.ctx, voting, {
      [m0 ?? ""]: m1 ?? "",
      [m1 ?? ""]: m0 ?? "",
      [m2 ?? ""]: m0 ?? "",
    });
    expect(manualVotes.state.phase).toBe("voting");
    expect(manualVotes.state.votes).toHaveProperty(m0 ?? "");
  });

  it("awards crew_wins points: +3 correct voters, +1 other crewmate, 0 caught imposter", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    // c1, c2 vote imposter (correct); c3 votes c1 (wrong); imposter votes c2.
    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });

    expect(revealed.phase).toBe("reveal");
    const outcome = revealed.roundOutcome;
    expect(outcome).not.toBeNull();
    expect(outcome?.outcome).toBe("crew_wins");
    expect(outcome?.isTie).toBe(false);
    expect(outcome?.accusedParticipantId).toBe(imposter);
    expect(outcome?.roundPoints[c1]).toBe(3);
    expect(outcome?.roundPoints[c2]).toBe(3);
    expect(outcome?.roundPoints[c3]).toBe(1);
    expect(outcome?.roundPoints[imposter]).toBe(0);
    expect(revealed.participantScores[c1]).toBe(3);
    expect(revealed.participantScores[c2]).toBe(3);
    expect(revealed.participantScores[c3]).toBe(1);
    expect(revealed.participantScores[imposter]).toBe(0);
    expect(revealed.crewWinCount).toBe(1);
    expect(revealed.crewCorrectVotes[c1]).toBe(1);
    expect(revealed.crewCorrectVotes[c2]).toBe(1);
    expect(revealed.crewCorrectVotes[c3]).toBeUndefined();
  });

  it("in multi-imposter rounds gives an uncaught partner imposter +1 when the crew catches one", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    expect(state.imposterIds).toHaveLength(2);
    const voting = enterVoting(ctx, state);
    const [impA, impB] = voting.imposterIds;
    if (!impA || !impB) throw new Error("expected two imposters");
    const crew = crewOf(voting);
    if (crew.length !== 3) throw new Error("expected 3 crewmates");

    const votes: Record<string, string> = {};
    for (const id of voting.speakerOrder) {
      votes[id] = id === impA || id === impB ? crew[0] ?? impA : impA;
    }
    // Ensure impB votes for a crewmate (not impA) so impA is sole top suspect.
    votes[impA] = crew[0] ?? impA;
    votes[impB] = crew[0] ?? impA;

    const { state: revealed } = castVotes(ctx, voting, votes);
    expect(revealed.roundOutcome?.outcome).toBe("crew_wins");
    expect(revealed.roundOutcome?.accusedParticipantId).toBe(impA);
    expect(revealed.roundOutcome?.roundPoints[impA]).toBe(0);
    expect(revealed.roundOutcome?.roundPoints[impB]).toBe(1);
    for (const id of crew) {
      expect(revealed.roundOutcome?.roundPoints[id]).toBe(3);
    }
  });

  it("awards imposter_wins when an innocent is voted out, with a +1 detective consolation point", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    // c1 correctly votes imposter; c2 votes c3; c3 votes c2; imposter votes c2.
    // c2 gets 2 votes (from c3 + imposter) -> sole top -> innocent accused.
    const { state: revealed, lastEffects } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: c3,
      [c3]: c2,
      [imposter]: c2,
    });

    expect(revealed.phase).toBe("reveal");
    expect(lastEffects).toContainEqual({ type: "cue_sound", cue: "wrong" });
    const outcome = revealed.roundOutcome;
    expect(outcome?.outcome).toBe("imposter_wins");
    expect(outcome?.isTie).toBe(false);
    expect(outcome?.accusedParticipantId).toBe(c2);
    expect(outcome?.roundPoints[imposter]).toBe(4);
    expect(outcome?.roundPoints[c1]).toBe(1); // detective consolation
    expect(outcome?.roundPoints[c2]).toBe(0);
    expect(outcome?.roundPoints[c3]).toBe(0);
    expect(revealed.imposterWinCounts[imposter]).toBe(1);
    expect(revealed.crewCorrectVotes[c1]).toBe(1);
  });

  it("awards imposter_wins on a tied vote (no one accused) and still tracks detective votes", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    // Every suspect gets exactly 1 vote -> 4-way tie.
    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: c1,
      [c3]: c2,
      [imposter]: c3,
    });

    const outcome = revealed.roundOutcome;
    expect(outcome?.outcome).toBe("imposter_wins");
    expect(outcome?.isTie).toBe(true);
    expect(outcome?.accusedParticipantId).toBeNull();
    expect(outcome?.roundPoints[imposter]).toBe(4);
    expect(outcome?.roundPoints[c1]).toBe(1);
    expect(outcome?.roundPoints[c2]).toBe(0);
    expect(outcome?.roundPoints[c3]).toBe(0);
    expect(outcome?.voteTallies.every((t) => t.votes === 1)).toBe(true);
    expect(outcome?.voteTallies.some((t) => t.isAccused)).toBe(false);
  });

  it("multi-imposter escape awards +4 to every imposter", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposters = voting.imposterIds;
    const crew = crewOf(voting);
    if (imposters.length !== 2 || crew.length !== 3) throw new Error("bad setup");

    // Everyone votes an innocent crewmate; imposters score +4 each.
    const innocent = crew[0] ?? "";
    const votes: Record<string, string> = {};
    for (const id of voting.speakerOrder) {
      if (id === innocent) {
        votes[id] = crew[1] ?? imposters[0] ?? "";
      } else {
        votes[id] = innocent;
      }
    }
    const { state: revealed } = castVotes(ctx, voting, votes);
    expect(revealed.roundOutcome?.outcome).toBe("imposter_wins");
    expect(revealed.roundOutcome?.accusedParticipantId).toBe(innocent);
    for (const id of imposters) {
      expect(revealed.roundOutcome?.roundPoints[id]).toBe(4);
    }
  });

  it("builds structured reveals with tallies and voter breakdowns only at reveal", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });

    const revealView = viewOf(revealed, STAGE_VIEWER).reveal;
    expect(revealView).not.toBeNull();
    expect(revealView?.secretWord).toBe(revealed.currentWord?.word);
    expect(revealView?.secretCategory).toBe(revealed.currentWord?.category);
    expect(revealView?.accusedParticipantId).toBe(imposter);
    expect(revealView?.accusedNickname).toBe(
      revealed.roster.find((p) => p.id === imposter)?.nickname,
    );
    expect(revealView?.imposterIds).toEqual([imposter]);
    expect(revealView?.imposters.map((i) => i.id)).toEqual([imposter]);
    expect(revealView?.voteTallies).toHaveLength(4);
    expect(revealView?.voteTallies[0]?.participantId).toBe(imposter);
    expect(revealView?.voteTallies[0]?.votes).toBe(2);
    expect(revealView?.voteTallies[0]?.isAccused).toBe(true);
    const breakdown = revealView?.voterBreakdown ?? [];
    expect(breakdown).toHaveLength(4);
    const c1Row = breakdown.find((row) => row.voterId === c1);
    expect(c1Row?.targetId).toBe(imposter);
    expect(c1Row?.targetWasImposter).toBe(true);
    const c3Row = breakdown.find((row) => row.voterId === c3);
    expect(c3Row?.targetWasImposter).toBe(false);
    expect(revealView?.roundPoints[c1]).toBe(3);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. SECURITY INVARIANT: strict secret isolation                             */
/* -------------------------------------------------------------------------- */

describe("Security invariants (secret word & imposter identity isolation)", () => {
  const SECRET_WORD = "ZEBRA-TOP-SECRET";
  const SECRET_CATEGORY = "Secret Fauna";

  const securityPack = customPack("security-pack", [
    { word: SECRET_WORD, category: SECRET_CATEGORY, difficulty: "hard", hint: "Hidden stripe" },
  ]);

  function setupSecurityGame(
    participants: readonly GameParticipant[],
    configPartial: Partial<ImposterConfig> = {},
  ) {
    return start(
      participants,
      { packIds: ["security-pack"], ...configPartial },
      { packs: [securityPack], random: seededRandom(5) },
    );
  }

  function assertFantasticNoLeakForStage(view: ImposterView) {
    expect(view.myRole).toBeNull();
    expect(view.mySecretWord).toBeNull();
    expect(view.secretCategory).toBeNull();
    expect(view.imposterHint).toBeNull();
    expect(view.fellowImposters).toBeUndefined();
    expect(view.moderatorSecret).toBeUndefined();
    expect(view.moderatorVoteProgress).toBeNull();
    expectNoVoteLeak(view);
    const json = JSON.stringify(view);
    expect(json).not.toContain(SECRET_WORD);
    expect(json).not.toContain(SECRET_CATEGORY);
    expect(json).not.toContain("imposterIds");
    expect(json).not.toContain("moderatorSecret");
  }

  it("never leaks secrets to stage, crewmates, imposters or GMs before reveal across phases", () => {
    const players = [ADA, BEN, CY, DEE, PLAY_GM];
    const setup = setupSecurityGame(
      [...players, MOD_GM],
      { autoRevealOnAllVoted: false, imposterCount: 2 },
    );
    const { ctx } = setup;
    let state = setup.state;

    // Phase 1: roles, Phase 2: clue_circle, Phase 3: voting (with one vote cast)
    const phases: string[] = [];
    for (let step = 0; step < 3; step += 1) {
      phases.push(state.phase);
      const imposterIds = new Set(state.imposterIds);
      expect(imposterIds.size).toBe(2);
      expect(state.currentWord?.word).toBe(SECRET_WORD);
      expect(state.currentWord?.category).toBe(SECRET_CATEGORY);

      // --- Stage ---
      const stageView = viewOf(state, STAGE_VIEWER);
      assertFantasticNoLeakForStage(stageView);

      // --- Crewmates (including a Playing GM who is a crewmate) ---
      for (const p of players) {
        const view = viewOf(state, viewerOf(p));
        expect(view.reveal).toBeNull();
        expect(view.moderatorSecret).toBeUndefined();
        expect(view.moderatorVoteProgress).toBeNull();
        expect("imposterIds" in view).toBe(false);
        expectNoVoteLeak(view);

        if (imposterIds.has(p.id)) {
          expect(view.myRole).toBe("imposter");
          expect(view.mySecretWord).toBeNull();
          expect(view.secretCategory).toBeNull();
          expect(view.imposterHint).toBe(SECRET_CATEGORY);
          expect(JSON.stringify(view)).not.toContain(SECRET_WORD);
          // Multi-imposter & imposters know each other -> sees the other imposter.
          const expectedFellows = [...imposterIds].filter((id) => id !== p.id);
          expect(view.fellowImposters?.map((f) => f.id).sort()).toEqual(expectedFellows.sort());
          expect(view.fellowImposters?.some((f) => f.id === p.id)).toBe(false);
        } else {
          expect(view.myRole).toBe("crewmate");
          expect(view.mySecretWord).toBe(SECRET_WORD);
          expect(view.secretCategory).toBe(SECRET_CATEGORY);
          expect(view.imposterHint).toBeNull();
          expect(view.fellowImposters).toBeUndefined();
          const json = JSON.stringify(view);
          expect(json).not.toContain('"isImposter"');
          expect(json).not.toContain("voteTallies");
        }
      }

      // --- Moderating GM ---
      const modView = viewOf(state, viewerOf(MOD_GM));
      expect(modView.myRole).toBe("moderator");
      expect(modView.mySecretWord).toBeNull();
      expect(modView.secretCategory).toBeNull();
      expect(modView.imposterHint).toBeNull();
      expect(modView.fellowImposters).toBeUndefined();
      expect(modView.moderatorSecret).toBeDefined();
      expect(modView.moderatorSecret?.word).toBe(SECRET_WORD);
      expect(modView.moderatorSecret?.category).toBe(SECRET_CATEGORY);
      expect(modView.moderatorSecret?.difficulty).toBe("hard");
      expect(modView.moderatorSecret?.hint).toBe("Hidden stripe");
      expect(modView.moderatorSecret?.imposters.map((i) => i.id).sort()).toEqual(
        [...imposterIds].sort(),
      );
      if (state.phase === "voting") {
        expect(modView.moderatorVoteProgress).not.toBeNull();
      } else {
        expect(modView.moderatorVoteProgress).toBeNull();
      }

      if (step === 0) {
        state = enterClueCircle(ctx, state);
      } else if (step === 1) {
        state = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
        // Cast one vote to verify partial votes still never leak to non-GMs.
        const voter = state.speakerOrder[0] ?? "";
        const target = state.speakerOrder[1] ?? "";
        state = noError(
          act(ctx, state, actorById(state, voter), {
            type: "submit_vote",
            targetParticipantId: target,
          }),
        );
      }
    }
    expect(phases).toEqual(["roles", "clue_circle", "voting"]);

    // Moderating GM sees live vote progress with target identity during voting.
    const modVoting = viewOf(state, viewerOf(MOD_GM));
    expect(modVoting.moderatorVoteProgress).toHaveLength(state.speakerOrder.length);
    const castRow = modVoting.moderatorVoteProgress?.find((row) => row.targetId !== null);
    expect(castRow).toBeDefined();
    expect(modVoting.reveal).toBeNull();

    // Non-moderator viewers never see vote targets before reveal.
    const stageVoting = viewOf(state, STAGE_VIEWER);
    expectNoVoteLeak(stageVoting);
    expect(stageVoting.votedCount).toBe(1);
    expect(stageVoting.votedParticipantIds).toEqual([state.speakerOrder[0]]);
    for (const p of players) {
      const view = viewOf(state, viewerOf(p));
      expect(view.moderatorVoteProgress).toBeNull();
      expectNoVoteLeak(view);
      // Only the voter sees their own chosen target.
      if (p.id === state.speakerOrder[0]) {
        expect(view.myVoteTargetId).toBe(state.speakerOrder[1]);
      } else {
        expect(view.myVoteTargetId).toBeNull();
      }
    }

    // Resolve the round: now reveal exposes word + imposters to everyone.
    const revealed = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    expect(revealed.phase).toBe("reveal");
    for (const viewer of [STAGE_VIEWER, viewerOf(ADA), viewerOf(MOD_GM), viewerOf(PLAY_GM)]) {
      const revealView = viewOf(revealed, viewer);
      expect(revealView.reveal).not.toBeNull();
      expect(revealView.reveal?.secretWord).toBe(SECRET_WORD);
      expect(revealView.reveal?.secretCategory).toBe(SECRET_CATEGORY);
      expect(revealView.reveal?.imposterIds).toEqual(revealed.imposterIds);
    }
  });

  it("hides the category hint from imposters when showImposterCategoryHint is false", () => {
    const { state } = setupSecurityGame([ADA, BEN, CY, DEE], {
      showImposterCategoryHint: false,
    });
    const imposter = state.imposterIds[0] ?? "";
    const crew = crewOf(state).find((id) => id !== imposter) ?? "";
    const imposterViewer: StateViewer = {
      kind: "participant",
      participantId: imposter,
      isGm: false,
      gmMode: "playing",
    };
    const crewViewer: StateViewer = {
      kind: "participant",
      participantId: crew,
      isGm: false,
      gmMode: "playing",
    };
    const imp = viewOf(state, imposterViewer);
    expect(imp.myRole).toBe("imposter");
    expect(imp.imposterHint).toBeNull();
    expect(imp.mySecretWord).toBeNull();
    const cr = viewOf(state, crewViewer);
    expect(cr.myRole).toBe("crewmate");
    expect(cr.mySecretWord).toBe(SECRET_WORD);
    expect(cr.secretCategory).toBe(SECRET_CATEGORY);

    // With the hint enabled, the imposter sees only the category.
    const withHint = setupSecurityGame([ADA, BEN, CY, DEE], {
      showImposterCategoryHint: true,
    });
    const imposterId = withHint.state.imposterIds[0] ?? "";
    const hintView = viewOf(withHint.state, {
      kind: "participant",
      participantId: imposterId,
      isGm: false,
      gmMode: "playing",
    });
    expect(hintView.imposterHint).toBe(SECRET_CATEGORY);
    expect(hintView.mySecretWord).toBeNull();
  });

  it("respects impostersKnowEachOther for 2+ imposters", () => {
    const known = setupSecurityGame(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, impostersKnowEachOther: true },
    );
    expect(known.state.imposterIds).toHaveLength(2);
    for (const id of known.state.imposterIds) {
      const view = viewOf(known.state, {
        kind: "participant",
        participantId: id,
        isGm: false,
        gmMode: "playing",
      });
      expect(view.fellowImposters).toHaveLength(1);
      expect(view.fellowImposters?.[0]?.id).not.toBe(id);
    }

    const hidden = setupSecurityGame(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, impostersKnowEachOther: false },
    );
    for (const id of hidden.state.imposterIds) {
      const view = viewOf(hidden.state, {
        kind: "participant",
        participantId: id,
        isGm: false,
        gmMode: "playing",
      });
      expect(view.fellowImposters).toBeUndefined();
      expect(view.mySecretWord).toBeNull();
    }
  });

  it("ensures a Playing GM gets strict role projection and never the moderator secret", () => {
    const { state } = start(
      [ADA, BEN, CY, PLAY_GM],
      { packIds: ["security-pack"] },
      { packs: [securityPack] },
    );

    // Force PLAY_GM to be the imposter.
    const forcedImposterState: ImposterState = {
      ...state,
      imposterIds: [PLAY_GM.id],
    };
    const imposterView = viewOf(forcedImposterState, viewerOf(PLAY_GM));
    expect(imposterView.myRole).toBe("imposter");
    expect(imposterView.mySecretWord).toBeNull();
    expect(imposterView.secretCategory).toBeNull();
    expect(imposterView.imposterHint).toBe(SECRET_CATEGORY);
    expect(imposterView.moderatorSecret).toBeUndefined();
    expect(imposterView.canActAsGm).toBe(true);
    expect(JSON.stringify(imposterView)).not.toContain(SECRET_WORD);

    // Force PLAY_GM to be a crewmate.
    const forcedCrewState: ImposterState = {
      ...state,
      imposterIds: [ADA.id],
    };
    const crewView = viewOf(forcedCrewState, viewerOf(PLAY_GM));
    expect(crewView.myRole).toBe("crewmate");
    expect(crewView.mySecretWord).toBe(SECRET_WORD);
    expect(crewView.secretCategory).toBe(SECRET_CATEGORY);
    expect(crewView.imposterHint).toBeNull();
    expect(crewView.moderatorSecret).toBeUndefined();
    expect(crewView.canActAsGm).toBe(true);
    expect("imposterIds" in crewView).toBe(false);
  });

  it("clears reveal outside the reveal phase", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { roundCount: 1, packIds: ["security-pack"] },
      { packs: [securityPack] },
    );
    const voting = enterVoting(ctx, state);
    const { state: revealed } = castVotes(ctx, voting, {
      [voting.speakerOrder[0] ?? ""]: voting.speakerOrder[1] ?? "",
      [voting.speakerOrder[1] ?? ""]: voting.speakerOrder[0] ?? "",
      [voting.speakerOrder[2] ?? ""]: voting.speakerOrder[1] ?? "",
      [voting.speakerOrder[3] ?? ""]: voting.speakerOrder[1] ?? "",
    });
    expect(revealed.phase).toBe("reveal");
    expect(viewOf(revealed, STAGE_VIEWER).reveal).not.toBeNull();

    const podium = noError(act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next" }));
    expect(podium.phase).toBe("podium");
    expect(viewOf(podium, STAGE_VIEWER).reveal).toBeNull();
    expect(viewOf(podium, viewerOf(ADA)).reveal).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Timers, pause, skip round                                               */
/* -------------------------------------------------------------------------- */

describe("Timers, pause & skip round", () => {
  it("transitions clue_circle -> voting when the discussion timer expires", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { discussionDurationSec: 90, voteDurationSec: 45, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const clue = enterClueCircle(ctx, state);
    const expired = handleTimer(clue, IMPOSTER_DISCUSSION_TIMER_ID);
    expect(expired.state.phase).toBe("voting");
    expect(expired.effects).toEqual([
      { type: "clear_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID },
      {
        type: "schedule_timer",
        timerId: IMPOSTER_VOTING_TIMER_ID,
        durationMs: 45_000,
        label: "Voting timer",
      },
      { type: "cue_sound", cue: "buzz" },
    ]);

    // Unknown timers are ignored
    const unknown = handleTimer(expired.state, "something-else");
    expect(unknown.state).toBe(expired.state);
    // Discussion timer in voting phase is ignored
    const stale = handleTimer(expired.state, IMPOSTER_DISCUSSION_TIMER_ID);
    expect(stale.state).toBe(expired.state);
  });

  it("pauses and resumes discussion/voting timers for GMs only", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, MOD_GM],
      { discussionDurationSec: 60, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const clue = enterClueCircle(ctx, state);

    // Non-GM rejected
    expect(act(ctx, clue, actorOf(ADA), { type: "gm_pause_toggle" }).error).toBeTruthy();
    // Pause rejected in roles
    expect(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();

    const paused = act(ctx, clue, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID },
    ]);

    // Expiry ignored while paused
    expect(handleTimer(paused.state, IMPOSTER_DISCUSSION_TIMER_ID).state).toBe(paused.state);

    const resumed = act(ctx, paused.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID },
    ]);

    // Voting pause/resume
    let voting = noError(act(ctx, resumed.state, actorOf(MOD_GM), { type: "gm_next" }));
    const vPaused = act(ctx, voting, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(vPaused.state.paused).toBe(true);
    expect(vPaused.effects).toEqual([
      { type: "pause_timer", timerId: IMPOSTER_VOTING_TIMER_ID },
    ]);
    // Voting is frozen while paused
    expect(
      act(ctx, vPaused.state, actorOf(ADA), {
        type: "submit_vote",
        targetParticipantId: BEN.id,
      }).error,
    ).toBeTruthy();
    expect(handleTimer(vPaused.state, IMPOSTER_VOTING_TIMER_ID).state).toBe(vPaused.state);

    const vResumed = act(ctx, vPaused.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(vResumed.state.paused).toBe(false);
    voting = vResumed.state;
    expect(
      act(ctx, voting, actorOf(ADA), {
        type: "submit_vote",
        targetParticipantId: BEN.id,
      }).error,
    ).toBeUndefined();
  });

  it("rejects pausing an untimed discussion", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, MOD_GM],
      { discussionDurationSec: 0, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const clue = enterClueCircle(ctx, state);
    expect(act(ctx, clue, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();
  });

  it("resolves voting into reveal when the voting timer expires", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    // Cast just one correct vote; timer expiry resolves the rest.
    const cast = act(ctx, voting, actorById(voting, crew[0] ?? ""), {
      type: "submit_vote",
      targetParticipantId: imposter,
    });
    const expired = handleTimer(noError(cast), IMPOSTER_VOTING_TIMER_ID);
    expect(expired.state.phase).toBe("reveal");
    expect(expired.effects).toContainEqual({
      type: "clear_timer",
      timerId: IMPOSTER_VOTING_TIMER_ID,
    });
    // Only one vote for the imposter -> sole top -> caught!
    expect(expired.state.roundOutcome?.outcome).toBe("crew_wins");
    expect(expired.state.roundOutcome?.accusedParticipantId).toBe(imposter);
    // Voter gets +3; other crewmates get +1; abstaining imposter gets 0.
    expect(expired.state.roundOutcome?.roundPoints[crew[0] ?? ""]).toBe(3);
    expect(expired.state.roundOutcome?.roundPoints[crew[1] ?? ""]).toBe(1);
    expect(expired.state.roundOutcome?.roundPoints[imposter]).toBe(0);
    expect(expired.effects).toContainEqual({ type: "cue_sound", cue: "correct" });
  });

  it("skips the current round without awarding points and deals a fresh word", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const originalWord = state.currentWord?.id;
    const originalImposter = state.imposterIds[0] ?? "";

    // Non-GM rejected
    expect(act(ctx, state, actorOf(ADA), { type: "gm_skip_round" }).error).toBeTruthy();

    const clue = enterClueCircle(ctx, state);
    const skipped = act(ctx, clue, actorOf(MOD_GM), { type: "gm_skip_round" });
    expect(skipped.error).toBeUndefined();
    expect(skipped.state.phase).toBe("roles");
    expect(skipped.state.roundIndex).toBe(0);
    expect(skipped.state.currentWord?.id).not.toBe(originalWord);
    expect(skipped.state.imposterIds[0]).not.toBe(originalImposter);
    expect(Object.values(skipped.state.participantScores).every((pts) => pts === 0)).toBe(
      true,
    );
    expect(skipped.effects).toContainEqual({ type: "clear_all_timers" });
    expect(skipped.effects).toContainEqual({ type: "cue_sound", cue: "skip" });
    expect(skipped.state.readyParticipantIds).toEqual([]);
    expect(skipped.state.votes).toEqual({});

    // Rejected in reveal and later phases
    const voting = enterVoting(ctx, skipped.state);
    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    expect(revealed.phase).toBe("reveal");
    expect(act(ctx, revealed, actorOf(MOD_GM), { type: "gm_skip_round" }).error).toBeTruthy();
  });

  it("increments dealVersion on every deal, including gm_skip_round", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { packIds: ["test-pack"], roundCount: 4 },
      { packs: [TEST_PACK] },
    );
    expect(state.dealVersion).toBe(1);
    expect(viewOf(state, viewerOf(MOD_GM)).dealVersion).toBe(1);

    const skipped = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_skip_round" }));
    expect(skipped.dealVersion).toBe(2);
    expect(viewOf(skipped, viewerOf(ADA)).dealVersion).toBe(2);

    const duplicate = act(ctx, skipped, actorOf(MOD_GM), { type: "gm_skip_round" });
    expect(duplicate.error).toBeUndefined();
    expect(duplicate.state.dealVersion).toBe(2);
    const skippedAgain = noError(
      act({ ...ctx, now: ctx.now + 400 }, skipped, actorOf(MOD_GM), { type: "gm_skip_round" }),
    );
    expect(skippedAgain.dealVersion).toBe(3);

    // Advancing to the next round also bumps dealVersion.
    const clue = enterClueCircle(ctx, skippedAgain);
    const voting = enterVoting(ctx, clue);
    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    const nextRound = noError(act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next" }));
    expect(nextRound.dealVersion).toBe(4);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Late joiners & participant events                                       */
/* -------------------------------------------------------------------------- */

describe("Late joiners & participant events", () => {
  it("waits until the next round for a mid-round joiner and never exposes the active word", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { roundCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const word = state.currentWord?.word ?? "";

    const joined = handleParticipantChange(state, { type: "joined", participant: DEE });
    expect(joined.state.roster.some((p) => p.id === "dee")).toBe(true);
    expect(joined.state.speakerOrder).not.toContain("dee");

    const deeView = viewOf(joined.state, viewerOf(DEE));
    expect(deeView.isCompeting).toBe(true);
    expect(deeView.isInRound).toBe(false);
    expect(deeView.myRole).toBeNull();
    expect(deeView.mySecretWord).toBeNull();
    expect(deeView.secretCategory).toBeNull();
    expect(deeView.imposterHint).toBeNull();
    expect(JSON.stringify(deeView)).not.toContain(word);

    // Cannot ack or vote this round
    expect(
      act(ctx, joined.state, actorOf(DEE), { type: "ack_role" }).error,
    ).toBeTruthy();

    const voting = enterVoting(ctx, joined.state);
    expect(
      act(ctx, voting, actorOf(DEE), {
        type: "submit_vote",
        targetParticipantId: ADA.id,
      }).error,
    ).toBeTruthy();

    // Finish round 1 and deal round 2 directly: DEE is now dealt in with a real role.
    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    const round2 = noError(
      act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.speakerOrder).toContain("dee");
    const deeRound2 = viewOf(round2, viewerOf(DEE));
    expect(deeRound2.isInRound).toBe(true);
    expect(deeRound2.myRole === "crewmate" || deeRound2.myRole === "imposter").toBe(true);
    expect(act(ctx, round2, actorOf(DEE), { type: "ack_role" }).error).toBeUndefined();
  });

  it("updates roster on profile updates and survives disconnects and leaves", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );

    const renamed = handleParticipantChange(state, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Ada Lovelace", avatarColor: "plum", avatarIcon: "op_gizmo" },
    });
    expect(renamed.state.roster.find((p) => p.id === "ada")?.nickname).toBe("Ada Lovelace");
    expect(viewOf(renamed.state, STAGE_VIEWER).speakerOrder.find((p) => p.id === "ada")?.nickname).toBe(
      "Ada Lovelace",
    );

    const disconnected = handleParticipantChange(state, {
      type: "disconnected",
      participantId: BEN.id,
    });
    expect(disconnected.state.roster.find((p) => p.id === "ben")?.connected).toBe(false);
    const reconnected = handleParticipantChange(disconnected.state, {
      type: "reconnected",
      participantId: BEN.id,
    });
    expect(reconnected.state.roster.find((p) => p.id === "ben")?.connected).toBe(true);

    // Leaving during voting removes them from speaker order and does not crash.
    const voting = enterVoting(ctx, state);
    const left = handleParticipantChange(voting, { type: "left", participantId: BEN.id });
    expect(left.state.speakerOrder).not.toContain("ben");
    expect(left.state.roster.some((p) => p.id === "ben")).toBe(false);
  });

  it("reassigns the imposter when the imposter leaves or switches to moderating mid-round", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const imp = state.imposterIds[0] ?? "";
    const swapped = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: imp,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(swapped.imposterIds).toHaveLength(1);
    expect(swapped.imposterIds).not.toContain(imp);
    expect(swapped.speakerOrder).toContain(swapped.imposterIds[0]);
    expect(swapped.readyParticipantIds).not.toContain(swapped.imposterIds[0]);

    const voting = enterVoting(ctx, swapped);
    const newImp = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const votes: Record<string, string> = {};
    for (const id of voting.speakerOrder) {
      votes[id] = id === newImp ? (crew[0] ?? id) : newImp;
    }
    const { state: revealed } = castVotes(ctx, voting, votes);
    expect(revealed.roundOutcome?.outcome).toBe("crew_wins");
    expect(revealed.roundOutcome?.imposterIds).toEqual([newImp]);
    expect(revealed.participantScores[newImp] ?? 0).toBe(0);
    expect(crew.some((id) => (revealed.participantScores[id] ?? 0) === 3)).toBe(true);

    const other = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const leftImp = other.state.imposterIds[0] ?? "";
    const leftState = handleParticipantChange(other.state, {
      type: "left",
      participantId: leftImp,
    }).state;
    expect(leftState.imposterIds).toHaveLength(1);
    expect(leftState.imposterIds).not.toContain(leftImp);
    expect(leftState.speakerOrder).toContain(leftState.imposterIds[0]);
  });

  it("auto-resolves voting when a disconnected non-voter leaves only voters connected", () => {
    const disconnectedCy = { ...CY, connected: false };
    const { ctx, state } = start(
      [ADA, BEN, disconnectedCy],
      { autoRevealOnAllVoted: true, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    // Pick the two connected players (ADa and Ben); CY was disconnected from the start.
    const first = voting.speakerOrder.includes(ADA.id) ? ADA.id : (voting.speakerOrder.find((id) => id !== CY.id) ?? "");
    const second = first === ADA.id ? BEN.id : ADA.id;
    // Both connected players vote (autoReveal triggers already because CY is disconnected).
    const firstVote = act(ctx, voting, actorById(voting, first), {
      type: "submit_vote",
      targetParticipantId: second,
    });
    expect(noError(firstVote).phase).toBe("voting");
    const secondVote = act(ctx, noError(firstVote), actorById(voting, second), {
      type: "submit_vote",
      targetParticipantId: first,
    });
    expect(noError(secondVote).phase).toBe("reveal");
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Leaderboard & podium                                                    */
/* -------------------------------------------------------------------------- */

describe("Leaderboard & podium", () => {
  it("returns an individual pts leaderboard with deltas, ranks and badges", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { roundCount: 1, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });

    const snapshot = getLeaderboard(revealed);
    expect(snapshot.mode).toBe("individual");
    expect(snapshot.unit).toBe("pts");
    expect(snapshot.entries).toHaveLength(4);
    // c1 and c2 tied on 3, c3 on 1, imposter on 0 (stable input order: ada.. based on roster).
    const sortedScores = snapshot.entries.map((e) => e.score);
    expect(sortedScores).toEqual([...sortedScores].sort((a, b) => b - a));
    const top = snapshot.entries[0];
    expect(top?.score).toBe(3);
    expect(top?.badge).toBe("Leading");
    expect(top?.delta).toBe(3);
    const imposterRow = snapshot.entries.find((e) => e.id === imposter);
    expect(imposterRow?.score).toBe(0);
    expect(imposterRow?.delta).toBe(0);
    const c3Row = snapshot.entries.find((e) => e.id === c3);
    expect(c3Row?.score).toBe(1);
    expect(c3Row?.delta).toBe(1);
  });

  it("refreshes stored podium fields when champions leave on podium (R6-11)", () => {
    const players = [ADA, BEN, CY, DEE];
    const { ctx, state } = start(
      players,
      { roundCount: 1, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");
    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });
    const podium = act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const c1p = players.find((p) => p.id === c1)!;
    const c2p = players.find((p) => p.id === c2)!;
    const c3p = players.find((p) => p.id === c3)!;
    expect(viewOf(podium.state, STAGE_VIEWER).podium?.winnerLabel).toContain(c1p.nickname);

    const leftOne = handleParticipantChange(podium.state, { type: "left", participantId: c1 });
    expect((leftOne.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const leftTwo = handleParticipantChange(leftOne.state, {
      type: "left",
      participantId: c2,
    });
    expect((leftTwo.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const after = viewOf(leftTwo.state, STAGE_VIEWER).podium;
    expect(after?.winnerLabel).toBe(c3p.nickname);
    expect(after?.summary).toContain(c3p.nickname);
    expect(after?.summary).not.toContain(c1p.nickname);
    expect(after?.summary).not.toContain(c2p.nickname);
  });

  it("finishes with podium highlights including Smoothest Bluffer and Top Detective", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { roundCount: 1, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");

    // Crew catches the imposter: c1 and c2 correct (+3), c3 +1, imposter 0.
    const { state: revealed } = castVotes(ctx, voting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });
    const podium = act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const view = viewOf(podium.state, STAGE_VIEWER);
    expect(view.podium).not.toBeNull();
    expect(view.podium?.winnerLabel).toContain("tie");
    expect(view.podium?.summary).toContain("points");
    const labels = view.podium?.highlights.map((h) => h.label) ?? [];
    expect(labels).toContain("Smoothest Bluffer");
    expect(labels).toContain("Top Detective");
    expect(labels).toContain("Crew Wins");
    const commit = podium.effects?.find((e) => e.type === "commit_result");
    expect(commit?.type).toBe("commit_result");
    if (commit && commit.type === "commit_result") {
      const ranks = commit.result.standings.map((s) => s.rank);
      expect(ranks.every((r) => Number.isInteger(r) && r >= 1)).toBe(true);
      // Top two crews share rank 1 because both scored 3.
      expect(commit.result.standings.filter((s) => s.rank === 1)).toHaveLength(2);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Playing GM -> Moderating GM score preservation                         */
/* -------------------------------------------------------------------------- */

describe("Moderating GM score preservation", () => {
  it("keeps points earned while playing after switching to moderating mid-game", () => {
    const { ctx, state } = start(
      [PLAY_GM, ADA, BEN, CY],
      { roundCount: 2, packIds: ["test-pack"], autoRevealOnAllVoted: true },
      { packs: [TEST_PACK] },
    );

    // Round 1: the playing GM competes and earns points.
    const voting = enterVoting(ctx, state);
    const imposterId = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    expect(crew.length).toBeGreaterThanOrEqual(2);
    const votes: Record<string, string> = {};
    if (imposterId === PLAY_GM.id) {
      // Split the crew so the Imposter escapes and banks 4 points.
      const firstCrew = crew[0] ?? "";
      crew.forEach((id, index) => {
        votes[id] = crew[(index + 1) % crew.length] ?? firstCrew;
      });
      votes[PLAY_GM.id] = firstCrew;
    } else {
      const firstCrew = crew[0] ?? "";
      for (const id of crew) {
        votes[id] = imposterId;
      }
      votes[imposterId] = firstCrew;
    }
    const { state: revealed } = castVotes(ctx, voting, votes);
    expect(revealed.phase).toBe("reveal");
    const earnedPoints = revealed.participantScores[PLAY_GM.id] ?? 0;
    expect(earnedPoints).toBeGreaterThan(0);

    // Mid-game switch to moderating: no longer competing in active gameplay.
    const switched = handleParticipantChange(revealed, {
      type: "gm_changed",
      participantId: PLAY_GM.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.roster.find((p) => p.id === PLAY_GM.id)?.competing).toBe(false);

    // Round 2: playing GM stays out of speaker order, suspect list and imposter picks.
    const round2 = noError(
      act(ctx, switched, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.roundIndex).toBe(1);
    expect(round2.speakerOrder).not.toContain(PLAY_GM.id);
    expect(round2.imposterIds).not.toContain(PLAY_GM.id);

    // Finish round 2 with a zero-vote tie so the game lands on the podium.
    let r2 = noError(act(ctx, round2, actorOf(MOD_GM), { type: "gm_next" }));
    r2 = noError(act(ctx, r2, actorOf(MOD_GM), { type: "gm_next" }));
    expect(r2.phase).toBe("voting");
    const expired = handleTimer(r2, IMPOSTER_VOTING_TIMER_ID);
    const podium = act(ctx, expired.state, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.error).toBeUndefined();
    expect(podium.state.phase).toBe("podium");
    expect(isFinished(podium.state)).toBe(true);

    // Earned points survive on the live leaderboard.
    const board = getLeaderboard(podium.state);
    const gmRow = board.entries.find((entry) => entry.id === PLAY_GM.id);
    expect(gmRow).toBeDefined();
    expect(gmRow?.score).toBe(earnedPoints);

    // ...and in the committed final result.
    const commit = podium.effects?.find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      const standing = commit.result.standings.find(
        (row) => row.participantId === PLAY_GM.id,
      );
      expect(standing).toBeDefined();
      expect(standing?.rawScore).toBe(earnedPoints);
      expect(standing?.rank).toBeGreaterThanOrEqual(1);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Regression tests: mid-vote departures, tiny decks, pause, 2P tie, reveal */
/* -------------------------------------------------------------------------- */

describe("Regression: mid-vote imposter departure", () => {
  it("never promotes a crewmate and closes cleanly when the sole imposter leaves mid-vote", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crew = crewOf(voting);
    expect(crew).toHaveLength(3);
    const c0 = crew[0] ?? "";
    const c1 = crew[1] ?? "";
    const c2 = crew[2] ?? "";

    let current = voting;
    current = noError(
      act(ctx, current, actorById(current, c0), {
        type: "submit_vote",
        targetParticipantId: imposter,
      }),
    );
    current = noError(
      act(ctx, current, actorById(current, c1), {
        type: "submit_vote",
        targetParticipantId: imposter,
      }),
    );
    const imposterNickname = current.roster.find((p) => p.id === imposter)?.nickname ?? "";

    const left = handleParticipantChange(current, { type: "left", participantId: imposter });
    expect(left.state.phase).toBe("reveal");
    // No replacement imposter was minted from the crew.
    expect(left.state.imposterIds).toHaveLength(0);
    expect(left.state.imposterIds.some((id) => crew.includes(id))).toBe(false);

    const outcome = left.state.roundOutcome;
    expect(outcome?.outcome).toBe("crew_wins");
    expect(outcome?.accusedParticipantId).toBe(imposter);
    // Votes that had locked on the departing imposter still count.
    expect(outcome?.roundPoints[c0]).toBe(3);
    expect(outcome?.roundPoints[c1]).toBe(3);
    expect(outcome?.roundPoints[c2]).toBe(1);

    const reveal = viewOf(left.state, STAGE_VIEWER).reveal;
    expect(reveal?.outcome).toBe("crew_wins");
    expect(reveal?.accusedNickname).toBe(imposterNickname);
    expect(reveal?.imposterIds).toEqual([imposter]);
    expect(reveal?.imposters.map((i) => i.id)).toEqual([imposter]);
    expect(reveal?.imposters[0]?.nickname).toBe(imposterNickname);
  });

  it("keeps voting open, mints no replacement, and only clears voided votes when a 2nd imposter leaves mid-vote", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, EVE, FAY],
      { imposterCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    expect(state.imposterIds).toHaveLength(2);
    const voting = enterVoting(ctx, state);
    const [impA, impB] = voting.imposterIds;
    if (!impA || !impB) throw new Error("expected two imposters");
    const crew = crewOf(voting);
    expect(crew).toHaveLength(4);
    const c0 = crew[0] ?? "";
    const c1 = crew[1] ?? "";
    const c2 = crew[2] ?? "";
    const c3 = crew[3] ?? "";

    let current = voting;
    current = noError(
      act(ctx, current, actorById(current, c0), { type: "submit_vote", targetParticipantId: impA }),
    );
    current = noError(
      act(ctx, current, actorById(current, c1), { type: "submit_vote", targetParticipantId: impB }),
    );
    current = noError(
      act(ctx, current, actorById(current, c2), { type: "submit_vote", targetParticipantId: c3 }),
    );

    const demoted = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: impA,
      isGm: true,
      gmMode: "moderating",
    });
    expect(demoted.state.phase).toBe("voting");
    // 6 -> 5 competing still allows 2 imposters by clamp math, but no one is promoted mid-vote.
    expect(demoted.state.imposterIds).toEqual([impB]);
    expect(demoted.state.speakerOrder).not.toContain(impA);
    // Only the vote that targeted the removed imposter is cleared.
    expect(demoted.state.votes[c0]).toBeUndefined();
    expect(demoted.state.votes[c1]).toBe(impB);
    expect(demoted.state.votes[c2]).toBe(c3);

    // The cleared voter can cast a fresh vote instead of being locked out.
    const revote = act(ctx, demoted.state, actorById(demoted.state, c0), {
      type: "submit_vote",
      targetParticipantId: impB,
    });
    expect(revote.error).toBeUndefined();
    expect(revote.state.votes[c0]).toBe(impB);
  });
});

describe("Regression: 1-word custom pack recycle", () => {
  it("recycles its own word from round 2 instead of leaking the built-in Nigeria deck", () => {
    const single = customPack("one-word", [
      { word: "Lonely Word", category: "Solo Deck", difficulty: "medium" },
    ]);
    const { ctx, state } = start(
      [ADA, BEN, CY],
      { packIds: ["one-word"], roundCount: 3 },
      { packs: [single] },
    );
    expect(state.currentWord?.id).toBe("one-word-01");
    expect(state.packTitles).toEqual(["Pack one-word"]);

    const clue = enterClueCircle(ctx, state);
    const voting = noError(act(ctx, clue, actorOf(MOD_GM), { type: "gm_next" }));
    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    expect(revealed.phase).toBe("reveal");
    const round2 = noError(
      act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.currentWord?.id).toBe("one-word-01");
    expect(round2.currentWord?.word).toBe("Lonely Word");
    for (const word of [...round2.deck, ...round2.discard]) {
      expect(word.id).toBe("one-word-01");
    }
    expect(round2.packTitles).toEqual(["Pack one-word"]);

    const skipped = noError(
      act({ ...ctx, now: ctx.now + 500 }, round2, actorOf(MOD_GM), { type: "gm_skip_round" }),
    );
    expect(skipped.currentWord?.id).toBe("one-word-01");
    expect(skipped.currentWord?.word).toBe("Lonely Word");
    for (const word of [...skipped.deck, ...skipped.discard]) {
      expect(word.id).toBe("one-word-01");
    }
  });
});

describe("Regression: pause survives last speaker removal in clue_circle", () => {
  it("keeps the voting clock paused when the last speaker is removed while paused", () => {
    // Pick a seed where the final speaker is a crewmate (not the imposter).
    let seed = 1;
    let setup = start(
      [ADA, BEN, CY, DEE],
      { packIds: ["test-pack"], discussionDurationSec: 60 },
      { packs: [TEST_PACK], random: seededRandom(seed) },
    );
    let lastSpeaker = "";
    for (; seed < 50; seed += 1) {
      setup = start(
        [ADA, BEN, CY, DEE],
        { packIds: ["test-pack"], discussionDurationSec: 60 },
        { packs: [TEST_PACK], random: seededRandom(seed) },
      );
      const order = setup.state.speakerOrder;
      const candidate = order[order.length - 1] ?? "";
      if (!setup.state.imposterIds.includes(candidate)) {
        lastSpeaker = candidate;
        break;
      }
    }
    const { ctx, state } = setup;
    expect(lastSpeaker).toBeTruthy();

    let clue = enterClueCircle(ctx, state);
    let stepNow = ctx.now + 500;
    while (clue.currentSpeakerIndex < clue.speakerOrder.length - 1) {
      clue = noError(
        act({ ...ctx, now: stepNow }, clue, actorOf(MOD_GM), { type: "next_speaker" }),
      );
      stepNow += 500;
    }
    expect(clue.speakerOrder[clue.currentSpeakerIndex]).toBe(lastSpeaker);

    const paused = noError(act({ ...ctx, now: stepNow }, clue, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(paused.paused).toBe(true);

    const removed = handleParticipantChange(paused, { type: "left", participantId: lastSpeaker });
    expect(removed.state.phase).toBe("voting");
    expect(removed.state.paused).toBe(true);
    expect(removed.effects).toContainEqual({
      type: "pause_timer",
      timerId: IMPOSTER_VOTING_TIMER_ID,
    });
    expect(
      removed.effects?.some(
        (effect) => effect.type === "schedule_timer" && effect.timerId === IMPOSTER_VOTING_TIMER_ID,
      ),
    ).toBe(true);
    // Timer expiry is ignored while paused.
    expect(handleTimer(removed.state, IMPOSTER_VOTING_TIMER_ID).state).toBe(removed.state);

    const voterId = removed.state.speakerOrder[0] ?? "";
    const targetId = removed.state.speakerOrder[1] ?? "";
    expect(
      act(ctx, removed.state, actorById(removed.state, voterId), {
        type: "submit_vote",
        targetParticipantId: targetId,
      }).error,
    ).toBeTruthy();

    const resumed = noError(
      act(ctx, removed.state, actorOf(MOD_GM), { type: "gm_pause_toggle" }),
    );
    expect(resumed.phase).toBe("voting");
    expect(resumed.paused).toBe(false);
    expect(
      act(ctx, resumed, actorById(resumed, voterId), {
        type: "submit_vote",
        targetParticipantId: targetId,
      }).error,
    ).toBeUndefined();
  });
});

describe("Regression: final-two 1-1 vote split", () => {
  it("resolves a 2-player 1-1 split as crew_wins when the sole crewmate voted the imposter", () => {
    const { ctx, state } = start(
      [ADA, BEN],
      { packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    expect(state.imposterIds).toHaveLength(1);
    const voting = enterVoting(ctx, state);
    const imposter = voting.imposterIds[0] ?? "";
    const crewmate = voting.speakerOrder.find((id) => id !== imposter) ?? "";
    expect(crewmate).toBeTruthy();

    let current = noError(
      act(ctx, voting, actorById(voting, crewmate), {
        type: "submit_vote",
        targetParticipantId: imposter,
      }),
    );
    expect(current.phase).toBe("voting");
    current = noError(
      act(ctx, current, actorById(current, imposter), {
        type: "submit_vote",
        targetParticipantId: crewmate,
      }),
    );
    expect(current.phase).toBe("reveal");
    const outcome = current.roundOutcome;
    expect(outcome?.outcome).toBe("crew_wins");
    expect(outcome?.accusedParticipantId).toBe(imposter);
    expect(outcome?.isTie).toBe(false);
    expect(outcome?.roundPoints[crewmate]).toBe(3);
    expect(outcome?.roundPoints[imposter]).toBe(0);
    expect(current.crewWinCount).toBe(1);
    expect(current.imposterWinCounts[imposter] ?? 0).toBe(0);
  });
});

describe("Regression: reveal keeps names after roster departures", () => {
  it("snapshots accused and imposter names so kicking them on reveal keeps the reveal intact", () => {
    const caught = start([ADA, BEN, CY, DEE], { packIds: ["test-pack"] }, { packs: [TEST_PACK] });
    const caughtVoting = enterVoting(caught.ctx, caught.state);
    const imposter = caughtVoting.imposterIds[0] ?? "";
    const crew = crewOf(caughtVoting);
    const [c1, c2, c3] = crew;
    if (!c1 || !c2 || !c3) throw new Error("expected 3 crewmates");
    const { state: caughtReveal } = castVotes(caught.ctx, caughtVoting, {
      [c1]: imposter,
      [c2]: imposter,
      [c3]: c1,
      [imposter]: c2,
    });
    expect(caughtReveal.phase).toBe("reveal");
    const imposterNickname = caughtReveal.roster.find((p) => p.id === imposter)?.nickname ?? "";

    const afterImposterLeft = handleParticipantChange(caughtReveal, {
      type: "left",
      participantId: imposter,
    }).state;
    expect(afterImposterLeft.roster.some((p) => p.id === imposter)).toBe(false);
    const reveal = viewOf(afterImposterLeft, STAGE_VIEWER).reveal;
    expect(reveal?.accusedParticipantId).toBe(imposter);
    expect(reveal?.accusedNickname).toBe(imposterNickname);
    expect(reveal?.imposterIds).toEqual([imposter]);
    expect(reveal?.imposters.map((i) => i.id)).toEqual([imposter]);
    expect(reveal?.imposters[0]?.nickname).toBe(imposterNickname);

    // Innocent accused kicked on an imposter_wins reveal also keeps their name.
    const framed = start([ADA, BEN, CY, DEE], { packIds: ["test-pack"] }, { packs: [TEST_PACK] });
    const framedVoting = enterVoting(framed.ctx, framed.state);
    const imp2 = framedVoting.imposterIds[0] ?? "";
    const crew2 = crewOf(framedVoting);
    const [a1, a2, a3] = crew2;
    if (!a1 || !a2 || !a3) throw new Error("expected 3 crewmates");
    const { state: framedReveal } = castVotes(framed.ctx, framedVoting, {
      [a1]: imp2,
      [a2]: a3,
      [a3]: a2,
      [imp2]: a2,
    });
    expect(framedReveal.roundOutcome?.outcome).toBe("imposter_wins");
    const accusedId = framedReveal.roundOutcome?.accusedParticipantId ?? "";
    const accusedNickname = framedReveal.roster.find((p) => p.id === accusedId)?.nickname ?? "";
    expect(accusedId).toBe(a2);
    const afterAccusedLeft = handleParticipantChange(framedReveal, {
      type: "left",
      participantId: accusedId,
    }).state;
    expect(afterAccusedLeft.roster.some((p) => p.id === accusedId)).toBe(false);
    const framedRevealView = viewOf(afterAccusedLeft, STAGE_VIEWER).reveal;
    expect(framedRevealView?.accusedParticipantId).toBe(accusedId);
    expect(framedRevealView?.accusedNickname).toBe(accusedNickname);
  });
});

/* -------------------------------------------------------------------------- */
/* Regression: Round 2 live-verified fixes                                    */
/* -------------------------------------------------------------------------- */

describe("Regression: Round 2 fixes", () => {
  it("clears hasAckedRole when a roles-phase kick demotes an acked imposter to crewmate", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    expect(state.imposterIds).toHaveLength(2);
    const [keptImposter, demotedImposter] = state.imposterIds;
    if (!keptImposter || !demotedImposter) throw new Error("expected two imposters");

    let current = noError(act(ctx, state, actorById(state, keptImposter), { type: "ack_role" }));
    current = noError(act(ctx, current, actorById(current, demotedImposter), { type: "ack_role" }));
    const demotedParticipant = current.roster.find((p) => p.id === demotedImposter);
    if (!demotedParticipant) throw new Error("missing demoted imposter");
    expect(
      viewOf(current, {
        kind: "participant",
        participantId: demotedParticipant.id,
        isGm: demotedParticipant.isGm,
        gmMode: demotedParticipant.gmMode,
      }).hasAckedRole,
    ).toBe(true);

    // Kicking a crewmate drops the 5-player room to 4, capping imposters at 1.
    const kickedCrewId = current.speakerOrder.find((id) => !current.imposterIds.includes(id));
    if (!kickedCrewId) throw new Error("expected a crewmate");
    const afterKick = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: kickedCrewId,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(afterKick.imposterIds).toEqual([keptImposter]);
    expect(afterKick.readyParticipantIds).not.toContain(demotedImposter);
    expect(afterKick.readyParticipantIds).toContain(keptImposter);

    const demotedView = viewOf(afterKick, {
      kind: "participant",
      participantId: demotedParticipant.id,
      isGm: demotedParticipant.isGm,
      gmMode: demotedParticipant.gmMode,
    });
    expect(demotedView.hasAckedRole).toBe(false);
    expect(demotedView.myRole).toBe("crewmate");
  });

  it("only increments timesCaught for the imposter who was actually caught", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, EVE],
      { imposterCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    const voting = enterVoting(ctx, state);
    const [impA, impB] = voting.imposterIds;
    if (!impA || !impB) throw new Error("expected two imposters");
    const crew = crewOf(voting);
    if (crew.length !== 3) throw new Error("expected 3 crewmates");
    const votes: Record<string, string> = {};
    for (const id of voting.speakerOrder) {
      votes[id] = id === impA || id === impB ? (crew[0] ?? impA) : impA;
    }
    votes[impA] = crew[0] ?? impA;
    votes[impB] = crew[0] ?? impA;
    const { state: revealed } = castVotes(ctx, voting, votes);
    expect(revealed.roundOutcome?.outcome).toBe("crew_wins");
    expect(revealed.roundOutcome?.accusedParticipantId).toBe(impA);

    const snapshot = getLeaderboard(revealed);
    expect(snapshot.entries.find((e) => e.id === impA)?.meta?.timesCaught).toBe(1);
    expect(snapshot.entries.find((e) => e.id === impB)?.meta?.timesCaught).toBe(0);
  });

  it("keeps a demoted moderating Co-GM sitting out the round with accurate messaging", () => {
    const { ctx, state } = start(
      [ADA, BEN, CY, MOD_GM],
      { roundCount: 2, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    expect(state.roundModeratedByIds).toContain("gm-mod");
    const demoted = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(demoted.speakerOrder).not.toContain("gm-mod");
    expect(demoted.roster.find((p) => p.id === "gm-mod")?.competing).toBe(true);

    const demotedActor: GameActor = { participantId: "gm-mod", isGm: true, gmMode: "playing" };
    const demotedViewer: StateViewer = {
      kind: "participant",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    };
    const view = projectState(demoted, demotedViewer);
    expect(view.isCompeting).toBe(true);
    expect(view.isInRound).toBe(false);
    expect(view.moderatedThisRound).toBe(true);
    expect(view.myRole).toBeNull();
    expect(view.mySecretWord).toBeNull();
    expect(act(ctx, demoted, demotedActor, { type: "ack_role" }).error).toBe(
      "You moderated this round — you'll play from the next round.",
    );

    const voting = enterVoting(ctx, demoted);
    expect(
      act(ctx, voting, demotedActor, {
        type: "submit_vote",
        targetParticipantId: ADA.id,
      }).error,
    ).toBe("You moderated this round — you can vote next round.");

    const revealed = noError(act(ctx, voting, actorOf(MOD_GM), { type: "gm_next" }));
    const round2 = noError(
      act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "reveal" }),
    );
    expect(round2.phase).toBe("roles");
    expect(round2.roundModeratedByIds).toEqual([]);
    expect(round2.speakerOrder).toContain("gm-mod");
    const round2View = projectState(round2, demotedViewer);
    expect(round2View.moderatedThisRound).toBe(false);
    expect(round2View.isInRound).toBe(true);
    expect(round2View.myRole === "crewmate" || round2View.myRole === "imposter").toBe(true);
  });

  it("collapses the ModeratorView Host Secret Card on every dealVersion bump", () => {
    const source = readFileSync(
      new URL("../client/ModeratorView.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toMatch(
      /setSecretsOpen\(false\);\s*\},\s*\[view\.roundNumber,\s*view\.dealVersion\]\);/,
    );
  });
});

describe("Regression: R2-04 expectedSpeakerIndex double-tap guard", () => {
  it("ignores a stale next_speaker frame and advances only for the current index", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { packIds: ["test-pack"] }, { packs: [TEST_PACK] });
    const clue = enterClueCircle(ctx, state);
    expect(clue.currentSpeakerIndex).toBe(0);

    const first = act({ ...ctx, now: ctx.now + 400 }, clue, actorOf(MOD_GM), {
      type: "next_speaker",
      expectedSpeakerIndex: 0,
    });
    expect(first.error).toBeUndefined();
    expect(first.state.currentSpeakerIndex).toBe(1);

    // A double-tap that still carried the old index is a silent no-op even
    // after the 250ms debounce window has passed.
    const stale = act({ ...ctx, now: ctx.now + 1_000 }, first.state, actorOf(MOD_GM), {
      type: "next_speaker",
      expectedSpeakerIndex: 0,
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state.currentSpeakerIndex).toBe(1);

    // A fresh frame with the current index advances normally.
    const next = act({ ...ctx, now: ctx.now + 1_500 }, first.state, actorOf(MOD_GM), {
      type: "next_speaker",
      expectedSpeakerIndex: 1,
    });
    expect(next.error).toBeUndefined();
    expect(next.state.currentSpeakerIndex).toBe(2);
  });

  it("validates expectedSpeakerIndex in the action schema", () => {
    expect(
      ImposterActionSchema.safeParse({ type: "next_speaker", expectedSpeakerIndex: 0 }).success,
    ).toBe(true);
    expect(
      ImposterActionSchema.safeParse({ type: "next_speaker", expectedSpeakerIndex: -1 }).success,
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  it("resolves the round on resume when the last outstanding voter dropped while paused (R5-03)", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], {
      autoRevealOnAllVoted: true,
      packIds: ["test-pack"],
    });
    const voting = enterVoting(ctx, state);
    const afterAda = noError(
      act(ctx, voting, actorOf(ADA), { type: "submit_vote", targetParticipantId: "ben" }),
    );
    const afterBen = noError(
      act(ctx, afterAda, actorOf(BEN), { type: "submit_vote", targetParticipantId: "ada" }),
    );
    expect(afterBen.phase).toBe("voting");

    const paused = act(ctx, afterBen, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect(
      (paused.effects ?? []).some((effect) => effect.type === "pause_timer"),
    ).toBe(true);

    // CY is the final holdout; they disconnect while the vote clock is paused.
    const withoutCy = handleParticipantChange(paused.state, {
      type: "disconnected",
      participantId: "cy",
    }).state;
    expect(withoutCy.phase).toBe("voting");
    expect(withoutCy.paused).toBe(true);

    // Resuming reveals immediately instead of restarting the vote timer.
    const resumed = act(ctx, withoutCy, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.phase).toBe("reveal");
    expect(resumed.state.paused).toBe(false);
    expect((resumed.effects ?? []).some((effect) => effect.type === "resume_timer")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Imposter post-podium roster guards", () => {
  function playToPodium() {
    const { ctx, state } = start(
      [ADA, BEN, CY, DEE, MOD_GM],
      { roundCount: 1, packIds: ["test-pack"] },
      { packs: [TEST_PACK] },
    );
    let current = state;
    for (const p of [ADA, BEN, CY, DEE]) {
      current = noError(act(ctx, current, actorOf(p), { type: "ack_role" }));
    }
    expect(current.phase).toBe("clue_circle");
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("voting");
    const imp = current.imposterIds[0] ?? "";
    const crewTarget = current.speakerOrder.find((id) => id !== imp) ?? imp;
    const votes: Record<string, string> = {};
    for (const id of current.speakerOrder) votes[id] = id === imp ? crewTarget : imp;
    const { state: revealed } = castVotes(ctx, current, votes);
    expect(revealed.phase).toBe("reveal");
    const podium = act(ctx, revealed, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    return { ctx, state: podium.state };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { state } = playToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(getLeaderboard(joined).entries.map((e) => e.id)).not.toContain("late");

    const updated = handleParticipantChange(joined, {
      type: "profile_updated",
      participant: participant("late2", { nickname: "Late Two" }),
    }).state;
    expect(getLeaderboard(updated).entries.map((e) => e.id)).not.toContain("late2");

    const gmPlaying = handleParticipantChange(updated, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(getLeaderboard(gmPlaying).entries.map((e) => e.id)).not.toContain("gm-mod");
  });

  it("refreshes stored podium on profile_updated and gm_changed without re-committing (R7-02)", () => {
    const { state } = playToPodium();
    const maxVotes = Math.max(
      0,
      ...Object.values(state.crewCorrectVotes),
    );
    const detective =
      state.roster.find(
        (p) => p.competing && (state.crewCorrectVotes[p.id] ?? 0) === maxVotes && maxVotes > 0,
      )?.id ?? "ben";
    const detectiveEntry = state.roster.find((p) => p.id === detective);
    const oldName = detectiveEntry?.nickname ?? "";
    expect(state.podium?.highlights.some((h) => h.value.includes(oldName))).toBe(true);

    const renamedParticipant: GameParticipant = {
      id: detective,
      nickname: "Renamed Detective",
      avatarColor: detectiveEntry?.avatarColor ?? "sage",
      avatarIcon: detectiveEntry?.avatarIcon ?? "op_spark",
      isGm: detectiveEntry?.isGm ?? false,
      gmMode: detectiveEntry?.gmMode ?? "playing",
      connected: detectiveEntry?.connected ?? true,
      clubProfileId: null,
    };
    const renamed = handleParticipantChange(state, {
      type: "profile_updated",
      participant: renamedParticipant,
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.highlights.some((h) => h.value.includes("Renamed Detective"))).toBe(true);

    const renamedState = {
      ...renamed.state,
      roster: renamed.state.roster.map((p) =>
        p.id === detective ? { ...p, nickname: "GM Refresh Name" } : p,
      ),
    };
    const gmSwitched = handleParticipantChange(renamedState, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect((gmSwitched.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(
      gmSwitched.state.podium?.highlights.some((h) => h.value.includes("GM Refresh Name")),
    ).toBe(true);
  });
});
