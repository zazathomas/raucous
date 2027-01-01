import type {
  CharadesPrompt,
  ContentPackFull,
  ContentPackMeta,
} from "@raucous/shared";
import { CharadesPromptSchema, TEAM_PRESETS } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
  TransitionResult,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type { CharadesAction, CharadesConfig, CharadesView } from "../shared/index.js";
import {
  CHARADES_BUILTIN_PACK_IDS,
  CHARADES_MANIFEST,
  CharadesActionSchema,
  CharadesConfigSchema,
  DEFAULT_CHARADES_CONFIG,
  summarizeTurnHistory,
} from "../shared/index.js";
import {
  CHARADES_BUILTIN_PACKS,
  CHARADES_TURN_TIMER_ID,
  charadesServerModule,
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  projectState,
} from "../server/index.js";
import type { CharadesState } from "../server/index.js";

/* -------------------------------------------------------------------------- */
/* Test fixtures & helpers                                                    */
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
const MOD_GM = participant("gm-mod", {
  nickname: "Mod",
  avatarColor: "plum",
  avatarIcon: "op_scout",
  isGm: true,
  gmMode: "moderating",
});
const PLAY_GM = participant("gm-play", {
  nickname: "PlayGM",
  avatarColor: "pine",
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
  const allPacks = options.packs ?? CHARADES_BUILTIN_PACKS;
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

function parseConfig(partial: Partial<CharadesConfig> = {}): CharadesConfig {
  return CharadesConfigSchema.parse({ ...DEFAULT_CHARADES_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<CharadesConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: CharadesState; config: CharadesConfig } {
  const ctx = makeCtx(participants, options);
  const config = parseConfig(configPartial);
  const result = createInitialState(ctx, config);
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
  prompts: ReadonlyArray<{
    text: string;
    difficulty?: "easy" | "medium" | "hard";
    category?: string;
    hint?: string;
  }>,
): ContentPackFull<CharadesPrompt> {
  const items: CharadesPrompt[] = prompts.map((p, index) => ({
    id: `${id}-${index + 1}`,
    text: p.text,
    category: p.category ?? "Custom",
    difficulty: p.difficulty ?? "medium",
    ...(p.hint ? { hint: p.hint } : {}),
  }));
  return {
    id,
    gameId: "charades",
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
  };
}

function act(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor,
  action: CharadesAction,
) {
  return handleAction(ctx, state, actor, action);
}

function beginTurn(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor = actorOf(MOD_GM),
) {
  const result = act(ctx, state, actor, { type: "actor_ready" });
  if (result.error || !result.state) {
    throw new Error(`beginTurn failed: ${result.error ?? "unknown"}`);
  }
  return result;
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: CharadesState, viewer: StateViewer): CharadesView {
  return projectState(state, viewer);
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("Charades manifest & schemas", () => {
  it("exposes the required manifest contract", () => {
    expect(CHARADES_MANIFEST).toEqual({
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
    });
  });

  it("re-exports the shared contract from the package root", () => {
    expect(rootExports.CHARADES_GAME_ID).toBe("charades");
    expect(rootExports.CHARADES_MANIFEST).toBe(CHARADES_MANIFEST);
    expect(rootExports.DEFAULT_CHARADES_CONFIG.mode).toBe("teams");
  });

  it("applies documented defaults", () => {
    const parsed = CharadesConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: [
        "builtin-charades-naija",
        "builtin-charades-movies",
        "builtin-charades-actions",
      ],
      mode: "teams",
      teamCount: 2,
      turnDurationSec: 60,
      turnsPerPlayer: 2,
      maxSkipsPerTurn: 3,
      difficultyFilter: "all",
      useRoomTeams: true,
    });
    expect(DEFAULT_CHARADES_CONFIG).toEqual(parsed);
  });

  it("rejects out-of-range config values", () => {
    expect(CharadesConfigSchema.safeParse({ teamCount: 1 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ turnDurationSec: 10 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ turnDurationSec: 181 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ turnsPerPlayer: 0 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ turnsPerPlayer: 6 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ maxSkipsPerTurn: 11 }).success).toBe(false);
    expect(CharadesConfigSchema.safeParse({ difficultyFilter: "insane" }).success).toBe(false);
  });

  it("parses every action type and rejects malformed actions", () => {
    const actions: CharadesAction[] = [
      { type: "actor_ready" },
      { type: "mark_got_it" },
      { type: "mark_got_it", guesserId: "ben" },
      { type: "mark_skip" },
      { type: "gm_pause_toggle" },
      { type: "gm_toggle_word_result", wordIndex: 0 },
      { type: "gm_next" },
      { type: "gm_next", expectedPhase: "turn_summary" },
      { type: "gm_show_leaderboard" },
      { type: "gm_show_leaderboard", expectedPhase: "turn_summary" },
      { type: "gm_swap_actor", participantId: "ben" },
    ];
    for (const action of actions) {
      expect(CharadesActionSchema.parse(action)).toEqual(action);
    }
    expect(CharadesActionSchema.safeParse({ type: "dance" }).success).toBe(false);
    expect(
      CharadesActionSchema.safeParse({ type: "gm_toggle_word_result", wordIndex: -1 }).success,
    ).toBe(false);
    expect(CharadesActionSchema.safeParse({ type: "gm_swap_actor", participantId: "" }).success).toBe(
      false,
    );
  });

  it("summarizes turn history counts", () => {
    const summary = summarizeTurnHistory([
      {
        promptId: "p1",
        text: "Jaws",
        category: "Thriller",
        difficulty: "easy",
        status: "guessed",
      },
      {
        promptId: "p2",
        text: "Titanic",
        category: "Drama",
        difficulty: "easy",
        status: "skipped",
      },
    ]);
    expect(summary).toEqual({ guessed: 1, skipped: 1 });
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Curated built-in decks                                                  */
/* -------------------------------------------------------------------------- */

describe("Curated built-in charades decks", () => {
  it("ships six curated decks with 45 prompts each (270 total)", () => {
    expect(CHARADES_BUILTIN_PACKS).toHaveLength(6);
    const ids = CHARADES_BUILTIN_PACKS.map((p) => p.id);
    expect(ids).toEqual([...CHARADES_BUILTIN_PACK_IDS]);

    let total = 0;
    for (const pack of CHARADES_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("charades");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(45);
      expect(pack.itemCount).toBe(45);
      total += pack.items.length;
    }
    expect(total).toBe(270);
  });

  it("has unique prompt ids and valid prompt payloads", () => {
    const seen = new Set<string>();
    for (const pack of CHARADES_BUILTIN_PACKS) {
      const difficulties = new Set(pack.items.map((item) => item.difficulty));
      expect(difficulties.has("easy")).toBe(true);
      expect(difficulties.has("medium")).toBe(true);
      expect(difficulties.has("hard")).toBe(true);

      for (const item of pack.items) {
        const parsed = CharadesPromptSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
        expect(item.text.trim().length).toBeGreaterThan(0);
        expect(item.category.trim().length).toBeGreaterThan(0);
        expect(item.hint && item.hint.length > 0).toBe(true);
      }
    }
    expect(seen.size).toBe(270);
  });

  it("ships the Naija Party pack first with 45 valid prompts", () => {
    const naija = CHARADES_BUILTIN_PACKS[0];
    expect(naija?.id).toBe("builtin-charades-naija");
    expect(naija?.title).toBe("Naija Party & Everyday Life");
    expect(naija?.category).toBe("Naija Party");
    expect(naija?.items).toHaveLength(45);
    expect(naija?.itemCount).toBe(45);
    const difficulties = new Set(naija?.items.map((item) => item.difficulty));
    expect(difficulties.has("easy")).toBe(true);
    expect(difficulties.has("medium")).toBe(true);
    expect(difficulties.has("hard")).toBe(true);
    for (const item of naija?.items ?? []) {
      expect(CharadesPromptSchema.safeParse(item).success).toBe(true);
      expect(item.category).toBe("Naija Party");
      expect(item.text.trim().length).toBeGreaterThan(0);
      expect(item.hint && item.hint.length > 0).toBe(true);
    }
  });

  it("keeps every prompt unique across all decks and within mobile copy limits", () => {
    const normalize = (value: string) =>
      value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    const seen = new Set<string>();
    let total = 0;

    for (const pack of CHARADES_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      for (const item of pack.items) {
        expect(CharadesPromptSchema.safeParse(item).success, `${item.id}: invalid schema`).toBe(
          true,
        );
        const key = normalize(item.text);
        expect(key.length, `${item.id}: empty prompt`).toBeGreaterThan(0);
        expect(seen.has(key), `${item.id}: duplicate prompt "${item.text}"`).toBe(false);
        seen.add(key);
        expect(item.text.length, `${item.id}: "${item.text}" is too long`).toBeLessThanOrEqual(55);
        expect(item.hint?.trim().length ?? 0, `${item.id}: missing hint`).toBeGreaterThan(0);
        expect(item.category.trim().length, `${item.id}: missing category`).toBeGreaterThan(0);
        total += 1;
      }
    }

    expect(total).toBe(270);
    expect(seen.size).toBe(270);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Initial state, teams & turn queue                                       */
/* -------------------------------------------------------------------------- */

describe("createInitialState", () => {
  it("auto-balances teams and interleaves fair turns in teams mode", () => {
    const { state } = start([ADA, BEN, CY, DEE]);
    expect(state.phase).toBe("ready");
    expect(state.config.mode).toBe("teams");
    expect(state.activePrompt).toBeNull();
    expect(state.paused).toBe(false);

    expect(state.teams).toHaveLength(2);
    expect(state.teams.map((t) => t.memberIds)).toEqual([
      ["ada", "cy"],
      ["ben", "dee"],
    ]);
    expect(state.teams.map((t) => t.id)).toEqual([
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
    ]);

    // ceil(4 players / 2 teams) = 2 rounds * 2 turnsPerPlayer * 2 teams = 8 turns
    expect(state.turnQueue).toHaveLength(8);
    expect(state.turnQueue).toEqual(["ada", "ben", "cy", "dee", "ada", "ben", "cy", "dee"]);
    expect(state.currentActorId).toBe("ada");
    expect(state.turnIndex).toBe(0);
  });

  it("excludes moderating GMs but includes playing GMs as competitors", () => {
    const { state } = start([ADA, BEN, MOD_GM, PLAY_GM], { mode: "solo", turnsPerPlayer: 1 });
    expect(state.turnQueue).toHaveLength(3);
    expect(state.turnQueue).not.toContain(MOD_GM.id);
    expect(state.turnQueue).toContain(PLAY_GM.id);
    expect(state.turnQueue).toContain(ADA.id);
    expect(state.turnQueue).toContain(BEN.id);
  });

  it("honours explicit team assignments, custom names and balances the rest", () => {
    const { state } = start([ADA, BEN, CY, DEE, PLAY_GM], {
      teamAssignments: {
        ben: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
        [PLAY_GM.id]: TEAM_PRESETS[1].id,
      },
      teamNames: ["Red Rascals", "Blue Bandits"],
      turnsPerPlayer: 1,
    });

    expect(state.teams.map((t) => t.name)).toEqual(["Red Rascals", "Blue Bandits"]);
    expect(state.teams[1]?.memberIds).toEqual(["ben", "dee", PLAY_GM.id]);
    expect(state.teams[0]?.memberIds).toEqual(["ada", "cy"]);
    // Total turns = ceil(5/2)=3 * 1 * 2 = 6, each team gets exactly 3 turns
    expect(state.turnQueue).toHaveLength(6);
    const teamACount = state.turnQueue.filter((id) => state.teams[0]?.memberIds.includes(id)).length;
    const teamBCount = state.turnQueue.filter((id) => state.teams[1]?.memberIds.includes(id)).length;
    expect(teamACount).toBe(3);
    expect(teamBCount).toBe(3);
  });

  it("caps team count at the number of competing participants and drops empty teams", () => {
    const three = start([ADA, BEN, CY], { teamCount: 4, turnsPerPlayer: 1 });
    expect(three.state.teams).toHaveLength(3);
    expect(three.state.teams.map((t) => t.memberIds.length)).toEqual([1, 1, 1]);

    const lopsided = start([ADA, BEN], {
      teamCount: 2,
      teamAssignments: { ada: TEAM_PRESETS[0].id, ben: TEAM_PRESETS[0].id },
    });
    expect(lopsided.state.teams).toHaveLength(1);
    expect(lopsided.state.teams[0]?.memberIds).toEqual(["ada", "ben"]);
  });

  it("builds a solo queue where every competing player acts turnsPerPlayer times", () => {
    const { state } = start([ADA, BEN, CY, MOD_GM], {
      mode: "solo",
      turnsPerPlayer: 3,
    });
    expect(state.teams).toEqual([]);
    expect(state.turnQueue).toHaveLength(9);
    for (const id of ["ada", "ben", "cy"]) {
      expect(state.turnQueue.filter((entry) => entry === id)).toHaveLength(3);
    }
    expect(state.turnQueue).not.toContain(MOD_GM.id);
  });

  it("loads all selected pack titles and filters by difficulty when enough prompts exist", () => {
    const { state } = start([ADA, BEN], {
      packIds: ["builtin-charades-movies", "builtin-charades-animals"],
    });
    expect(state.packTitles).toEqual(["Blockbusters & Binge-Watch", "Wild Kingdom"]);
    expect(state.deck).toHaveLength(90);

    const hardOnly = start([ADA, BEN], {
      packIds: ["builtin-charades-movies"],
      difficultyFilter: "hard",
    });
    expect(hardOnly.state.deck.length).toBeGreaterThanOrEqual(5);
    for (const prompt of hardOnly.state.deck) {
      expect(prompt.difficulty).toBe("hard");
    }
  });

  it("falls back to all difficulties when a filter yields fewer than 5 prompts", () => {
    const pack = customPack("tiny", [
      { text: "Easy One", difficulty: "easy" },
      { text: "Easy Two", difficulty: "easy" },
      ...Array.from({ length: 6 }, (_, i) => ({
        text: `Medium ${i + 1}`,
        difficulty: "medium" as const,
      })),
    ]);
    const { state } = start(
      [ADA, BEN],
      { packIds: ["tiny"], difficultyFilter: "easy" },
      { packs: [pack] },
    );
    expect(state.deck).toHaveLength(8);
    expect(state.deck.some((p) => p.difficulty === "medium")).toBe(true);
  });

  it("falls back to the first provider pack, then to the first built-in pack", () => {
    const custom = customPack("custom-deck", [
      { text: "Alpha", category: "Letters" },
      { text: "Beta", category: "Letters" },
    ]);
    const withProvider = start(
      [ADA, BEN],
      { packIds: ["does-not-exist"] },
      { packs: [custom] },
    );
    expect(withProvider.state.packTitles).toEqual(["Pack custom-deck"]);
    expect(withProvider.state.deck).toHaveLength(2);

    const noPacks = start(
      [ADA, BEN],
      { packIds: ["does-not-exist"] },
      { packs: [] },
    );
    expect(noPacks.state.packTitles).toEqual([CHARADES_BUILTIN_PACKS[0]?.title]);
    expect(noPacks.state.deck).toHaveLength(45);
  });

  it("shuffles the deck deterministically with the injected RNG", () => {
    const a = start([ADA, BEN], {}, { random: seededRandom(7) });
    const b = start([ADA, BEN], {}, { random: seededRandom(7) });
    expect(a.state.deck.map((p) => p.id)).toEqual(b.state.deck.map((p) => p.id));
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Turn lifecycle, scoring & skips                                         */
/* -------------------------------------------------------------------------- */

describe("turn lifecycle & scoring", () => {
  it("starts a turn with a private prompt, timer and sound cue", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE]);
    const result = beginTurn(ctx, state, actorOf(ADA));

    expect(result.state.phase).toBe("acting");
    expect(result.state.activePrompt).not.toBeNull();
    expect(result.state.paused).toBe(false);
    expect(result.effects).toEqual([
      {
        type: "schedule_timer",
        timerId: CHARADES_TURN_TIMER_ID,
        durationMs: 60000,
        label: "Turn timer",
      },
      { type: "cue_sound", cue: "turn_start" },
    ]);
    expect(state.phase).toBe("ready");
    expect(state.activePrompt).toBeNull();
  });

  it("reinforces turn duration config on the scheduled timer", () => {
    const { ctx, state } = start([ADA, BEN], { turnDurationSec: 90 });
    const result = beginTurn(ctx, state, actorOf(ADA));
    const timerEffect = result.effects?.find((e) => e.type === "schedule_timer");
    expect(timerEffect).toEqual({
      type: "schedule_timer",
      timerId: CHARADES_TURN_TIMER_ID,
      durationMs: 90000,
      label: "Turn timer",
    });
  });

  it("allows actor, moderating GM or any GM to start a turn; blocks others", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM]);
    const rejected = act(ctx, state, actorOf(BEN), { type: "actor_ready" });
    expect(rejected.error).toBeTruthy();
    expect(rejected.state).toBe(state);

    // Moderating GM can start for the actor
    const gmStarted = beginTurn(ctx, state, actorOf(MOD_GM));
    expect(gmStarted.state.phase).toBe("acting");
    expect(gmStarted.state.currentActorId).toBe("ada");

    const inActing = act(ctx, gmStarted.state, actorOf(ADA), { type: "actor_ready" });
    expect(inActing.error).toBeTruthy();
  });

  it("scores team points and actor MVP tally on mark_got_it, drawing the next prompt", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE]);
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    const firstPrompt = current.activePrompt;
    expect(firstPrompt).not.toBeNull();

    const guessed1 = act(ctx, current, actorOf(ADA), { type: "mark_got_it" });
    expect(guessed1.error).toBeUndefined();
    expect(guessed1.effects).toEqual([{ type: "cue_sound", cue: "correct" }]);
    current = guessed1.state;

    expect(current.teams[0]?.score).toBe(1);
    expect(current.teams[0]?.lastTurnDelta).toBe(1);
    expect(current.participantScores["ada"]).toBe(1);
    expect(current.turnHistory).toHaveLength(1);
    expect(current.turnHistory[0]).toMatchObject({
      promptId: firstPrompt?.id,
      text: firstPrompt?.text,
      status: "guessed",
    });
    expect(current.activePrompt?.id).not.toBe(firstPrompt?.id);

    // Timer keeps running: no reschedule effect on mark_got_it
    expect(guessed1.effects?.some((e) => e.type === "schedule_timer")).toBe(false);

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "mark_got_it" }));
    expect(current.teams[0]?.score).toBe(2);
    expect(current.participantScores["ada"]).toBe(2);
    expect(current.turnHistory).toHaveLength(2);
  });

  it("blocks non-acting playing GMs and regular guessers from scoring", () => {
    const { ctx, state } = start([ADA, BEN, PLAY_GM, MOD_GM]);
    const acting = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    expect(acting.currentActorId).toBe("ada");

    const guesser = act(ctx, acting, actorOf(BEN), { type: "mark_got_it" });
    expect(guesser.error).toBeTruthy();
    expect(guesser.state).toBe(acting);

    const playingGm = act(ctx, acting, actorOf(PLAY_GM), { type: "mark_got_it" });
    expect(playingGm.error).toBeTruthy();

    const playingGmSkip = act(ctx, acting, actorOf(PLAY_GM), { type: "mark_skip" });
    expect(playingGmSkip.error).toBeTruthy();

    // Moderating GM can score remotely
    const modScore = act(ctx, acting, actorOf(MOD_GM), { type: "mark_got_it" });
    expect(modScore.error).toBeUndefined();
    expect(modScore.state.participantScores["ada"]).toBe(1);
  });

  it("enforces skips remaining and records skipped prompts", () => {
    const { ctx, state } = start([ADA, BEN], { maxSkipsPerTurn: 2, turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    const promptBefore = current.activePrompt;

    const skip1 = act(ctx, current, actorOf(ADA), { type: "mark_skip" });
    expect(skip1.error).toBeUndefined();
    expect(skip1.effects).toEqual([{ type: "cue_sound", cue: "skip" }]);
    current = skip1.state;
    expect(current.turnHistory).toHaveLength(1);
    expect(current.turnHistory[0]?.status).toBe("skipped");
    expect(current.activePrompt?.id).not.toBe(promptBefore?.id);

    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_skip" }));
    expect(summarizeTurnHistory(current.turnHistory)).toEqual({ guessed: 0, skipped: 2 });

    const overLimit = act(ctx, current, actorOf(ADA), { type: "mark_skip" });
    expect(overLimit.error).toMatch(/No skips remaining/i);
    expect(overLimit.state).toBe(current);
  });

  it("supports zero skips per turn", () => {
    const { ctx, state } = start([ADA, BEN], { maxSkipsPerTurn: 0 });
    const current = beginTurn(ctx, state, actorOf(ADA)).state;
    const blocked = act(ctx, current, actorOf(ADA), { type: "mark_skip" });
    expect(blocked.error).toMatch(/No skips remaining/i);
  });

  it("transitions to turn_summary on timer expiry with buzz and clears active prompt", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));

    const expired = handleTimer(current, CHARADES_TURN_TIMER_ID);
    expect(expired.state.phase).toBe("turn_summary");
    expect(expired.state.activePrompt).toBeNull();
    expect(expired.state.paused).toBe(false);
    expect(expired.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
    expect(expired.state.previousRanks[TEAM_PRESETS[0].id]).toBe(1);

    // Unknown timer & non-acting timers are ignored
    const unknown = handleTimer(current, "some-other-timer");
    expect(unknown.state).toBe(current);
    const afterSummary = handleTimer(expired.state, CHARADES_TURN_TIMER_ID);
    expect(afterSummary.state).toBe(expired.state);
  });

  it("pauses and resumes the turn timer only for GMs during acting", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM]);
    const acting = beginTurn(ctx, state, actorOf(ADA)).state;

    const nonGm = act(ctx, acting, actorOf(ADA), { type: "gm_pause_toggle" });
    expect(nonGm.error).toBeTruthy();

    const paused = act(ctx, acting, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: CHARADES_TURN_TIMER_ID },
    ]);

    // Scoring & skipping are frozen while paused; timer expiry is ignored
    expect(act(ctx, paused.state, actorOf(ADA), { type: "mark_got_it" }).error).toBeTruthy();
    expect(act(ctx, paused.state, actorOf(ADA), { type: "mark_skip" }).error).toBeTruthy();
    expect(handleTimer(paused.state, CHARADES_TURN_TIMER_ID).state).toBe(paused.state);

    const resumed = act(ctx, paused.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: CHARADES_TURN_TIMER_ID },
    ]);

    // Pausing outside of acting is rejected
    const readyState = start([ADA, BEN, MOD_GM]).state;
    expect(act(ctx, readyState, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();
  });

  it("advances turn_summary directly to the next ready turn with optional leaderboard detour", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    expect(state.turnQueue).toEqual(["ada", "ben", "cy", "dee"]);
    expect(state.turnQueue).toHaveLength(4);

    // Turn 1 (ada) -> summary -> directly to next ready turn
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    const ended1 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "acting" });
    expect(ended1.state.phase).toBe("turn_summary");
    expect(ended1.effects).toContainEqual({
      type: "clear_timer",
      timerId: CHARADES_TURN_TIMER_ID,
    });
    expect(ended1.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });

    // Stale expectedPhase is a safe no-op and never skips a turn.
    const stale = act(ctx, ended1.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "acting",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(ended1.state);

    const next1 = act(ctx, ended1.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "turn_summary",
    });
    expect(next1.state.phase).toBe("ready");
    expect(next1.state.currentActorId).toBe("ben");
    expect(next1.state.turnIndex).toBe(1);

    // Turn 2 (ben) -> summary -> DIRECTLY to ready turn 3 (no forced leaderboard)
    current = beginTurn(ctx, next1.state, actorOf(BEN)).state;
    const ended2 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "acting" });
    const next2 = act(ctx, ended2.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "turn_summary",
    });
    expect(next2.state.phase).toBe("ready");
    expect(next2.state.currentActorId).toBe("cy");
    expect(next2.state.turnIndex).toBe(2);

    // Turn 3 (cy) -> summary -> explicit gm_show_leaderboard -> leaderboard -> ready turn 4
    current = beginTurn(ctx, next2.state, actorOf(CY)).state;
    const ended3 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "acting" });
    expect(
      act(ctx, ended3.state, actorOf(ADA), { type: "gm_show_leaderboard" }).error,
    ).toBeTruthy();
    const staleLb = act(ctx, ended3.state, actorOf(MOD_GM), {
      type: "gm_show_leaderboard",
      expectedPhase: "acting",
    });
    expect(staleLb.error).toBeUndefined();
    expect(staleLb.state).toBe(ended3.state);

    const lb = act(ctx, ended3.state, actorOf(MOD_GM), {
      type: "gm_show_leaderboard",
      expectedPhase: "turn_summary",
    });
    expect(lb.error).toBeUndefined();
    expect(lb.state.phase).toBe("leaderboard");
    expect(lb.state.currentActorId).toBe("cy");

    const staleAfterLb = act(ctx, lb.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "turn_summary",
    });
    expect(staleAfterLb.state).toBe(lb.state);

    const next4 = act(ctx, lb.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "leaderboard",
    });
    expect(next4.state.phase).toBe("ready");
    expect(next4.state.currentActorId).toBe("dee");
    expect(next4.state.turnIndex).toBe(3);

    // Turn 4 (dee) — final turn -> podium directly
    current = beginTurn(ctx, next4.state, actorOf(DEE)).state;
    const ended4 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "acting" });
    // gm_show_leaderboard is rejected on the final turn.
    expect(
      act(ctx, ended4.state, actorOf(MOD_GM), {
        type: "gm_show_leaderboard",
        expectedPhase: "turn_summary",
      }).error,
    ).toBeTruthy();
    const podium = act(ctx, ended4.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "turn_summary",
    });
    expect(podium.state.phase).toBe("podium");
    expect(isFinished(podium.state)).toBe(true);
    expect(podium.effects?.some((e) => e.type === "commit_result")).toBe(true);
    expect(podium.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });

    // Repeated gm_next on podium is rejected and does not commit again
    const repeat = act(ctx, podium.state, actorOf(MOD_GM), { type: "gm_next" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();
  });

  it("supports direct turn_summary -> ready and explicit standings in solo mode", () => {
    const { ctx, state } = start([ADA, BEN], {
      mode: "solo",
      turnsPerPlayer: 2,
      packIds: ["builtin-charades-actions"],
    });
    expect(state.turnQueue).toHaveLength(4);

    // Turn 1 -> summary -> direct ready turn 2
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    let summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(next.phase).toBe("ready");
    expect(next.turnIndex + 1).toBe(2);

    // Turn 2 -> summary -> explicit leaderboard detour -> ready turn 3
    current = beginTurn(ctx, next, actorOf(MOD_GM)).state;
    summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    const lb = act(ctx, summary, actorOf(MOD_GM), {
      type: "gm_show_leaderboard",
      expectedPhase: "turn_summary",
    }).state;
    expect(lb.phase).toBe("leaderboard");
    const afterLb = act(ctx, lb, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "leaderboard",
    }).state;
    expect(afterLb.phase).toBe("ready");
    expect(afterLb.turnIndex + 1).toBe(3);
  });

  it("keeps drawing prompts when the deck runs dry by reshuffling the discard pile", () => {
    const pack = customPack("mini", [
      { text: "One" },
      { text: "Two" },
      { text: "Three" },
    ]);
    const { ctx, state } = start(
      [ADA, BEN],
      { packIds: ["mini"], turnsPerPlayer: 1 },
      { packs: [pack], random: seededRandom(11) },
    );
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    const seenPromptIds: string[] = [];
    let previousId: string | undefined;

    for (let i = 0; i < 12; i += 1) {
      const active = current.activePrompt;
      expect(active).not.toBeNull();
      if (!active) break;
      expect(active.id).not.toBe(previousId);
      seenPromptIds.push(active.id);
      previousId = active.id;
      const result = act(ctx, current, actorOf(ADA), { type: "mark_got_it" });
      expect(result.error).toBeUndefined();
      current = result.state;
    }
    expect(seenPromptIds.length).toBe(12);
    expect(seenPromptIds.every((id) => id.startsWith("mini-"))).toBe(true);
  });

  it("recycles a single-prompt custom pack instead of falling back to built-in prompts", () => {
    const pack = customPack("single-custom", [{ text: "Only Long Word" }]);
    const { ctx, state } = start(
      [ADA, BEN],
      { packIds: ["single-custom"], turnsPerPlayer: 1 },
      { packs: [pack] },
    );
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    for (let i = 0; i < 4; i += 1) {
      expect(current.activePrompt?.id.startsWith("single-custom-")).toBe(true);
      const result = act(ctx, current, actorOf(ADA), { type: "mark_got_it" });
      expect(result.error).toBeUndefined();
      current = result.state;
    }
  });

  it("restricts gm_next and gm_swap_actor to GMs and enforces phase rules", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(ctx, state, actorOf(ADA), { type: "gm_next" }).error).toBeTruthy();
    expect(
      act(ctx, state, actorOf(ADA), { type: "gm_swap_actor", participantId: "ben" }).error,
    ).toBeTruthy();
    expect(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }).error).toBeTruthy();

    const swapped = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_swap_actor",
      participantId: "ben",
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.currentActorId).toBe("ben");
    expect(swapped.state.turnQueue[0]).toBe("ben");

    const swappedByPlayingGm = act(ctx, state, actorOf(PLAY_GM), {
      type: "gm_swap_actor",
      participantId: "cy",
    });
    expect(swappedByPlayingGm.state.currentActorId).toBe("cy");

    // Unknown or non-competing targets are rejected
    expect(
      act(ctx, state, actorOf(MOD_GM), { type: "gm_swap_actor", participantId: "ghost" }).error,
    ).toBeTruthy();
    expect(
      act(ctx, state, actorOf(MOD_GM), {
        type: "gm_swap_actor",
        participantId: MOD_GM.id,
      }).error,
    ).toBeTruthy();

    // Swapping is not allowed once acting starts
    const acting = beginTurn(ctx, swapped.state, actorOf(BEN)).state;
    expect(
      act(ctx, acting, actorOf(MOD_GM), { type: "gm_swap_actor", participantId: "ada" }).error,
    ).toBeTruthy();
  });

  it("swaps queue positions so neither actor repeats nor gets skipped", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const firstActorId = state.currentActorId;
    expect(firstActorId).toBeTruthy();
    const otherId = firstActorId === "ada" ? "ben" : "ada";
    const otherParticipant = otherId === "ada" ? ADA : BEN;
    const swapped = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_swap_actor",
      participantId: otherId,
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.currentActorId).toBe(otherId);
    expect(swapped.state.turnQueue).toEqual([otherId, firstActorId]);

    const acting = beginTurn(ctx, swapped.state, actorOf(otherParticipant)).state;
    const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.phase).toBe("turn_summary");
    const nextTurn = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(nextTurn.phase).toBe("ready");
    expect(nextTurn.currentActorId).toBe(firstActorId);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Solo guesser attribution                                                */
/* -------------------------------------------------------------------------- */

describe("solo mode scoring & guesser attribution", () => {
  function soloState() {
    return start([ADA, BEN, CY], {
      mode: "solo",
      turnsPerPlayer: 1,
      packIds: ["builtin-charades-actions"],
    });
  }

  it("awards both actor and valid guesser, ignoring invalid guessers", () => {
    const { ctx, state } = soloState();
    const actorId = state.currentActorId;
    expect(actorId).toBeTruthy();
    if (!actorId) throw new Error("no actor");
    const actorP = [ADA, BEN, CY].find((p) => p.id === actorId);
    const others = [ADA, BEN, CY].filter((p) => p.id !== actorId);
    const guesser = others[0];
    const other2 = others[1];
    if (!actorP || !guesser || !other2) throw new Error("fixture missing");

    let current = beginTurn(ctx, state, actorOf(actorP)).state;

    // Valid guesser -> both +1
    current = noError(act(ctx, current, actorOf(actorP), { type: "mark_got_it", guesserId: guesser.id }));
    expect(current.participantScores[actorP.id]).toBe(1);
    expect(current.participantScores[guesser.id]).toBe(1);
    expect(current.turnHistory[0]).toMatchObject({
      status: "guessed",
      guesserId: guesser.id,
      guesserName: guesser.nickname,
    });

    // Self guesser -> ignored
    current = noError(act(ctx, current, actorOf(actorP), { type: "mark_got_it", guesserId: actorP.id }));
    expect(current.participantScores[actorP.id]).toBe(2);
    expect(current.participantScores[guesser.id]).toBe(1);
    expect(current.turnHistory[1]?.guesserId).toBeUndefined();

    // Unknown guesser or moderating GM -> ignored
    current = noError(act(ctx, current, actorOf(actorP), { type: "mark_got_it", guesserId: "ghost" }));
    expect(current.participantScores[actorP.id]).toBe(3);
    expect(current.turnHistory[2]?.guesserId).toBeUndefined();

    // No guesser -> actor only
    current = noError(act(ctx, current, actorOf(actorP), { type: "mark_got_it" }));
    expect(current.participantScores[actorP.id]).toBe(4);
    expect(current.participantScores[other2.id] ?? 0).toBe(0);
    expect(current.totalGuessed).toBe(4);
  });

  it("exposes soloGuesserOptions excluding the current actor", () => {
    const { state } = soloState();
    const view = viewOf(state, viewerOf(BEN));
    expect(view.soloGuesserOptions).toHaveLength(2);
    expect(view.soloGuesserOptions.map((o) => o.id)).not.toContain(state.currentActorId);
    expect(view.teams).toEqual([]);
  });

  it("toggles solo word results including guesser credit", () => {
    const { ctx, state } = soloState();
    const actorId = state.currentActorId;
    if (!actorId) throw new Error("no actor");
    const actorP = [ADA, BEN, CY].find((p) => p.id === actorId)!;
    const guesser = [ADA, BEN, CY].find((p) => p.id !== actorId)!;

    let current = beginTurn(ctx, state, actorOf(actorP)).state;
    current = noError(
      act(ctx, current, actorOf(actorP), { type: "mark_got_it", guesserId: guesser.id }),
    );
    let summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.phase).toBe("turn_summary");
    expect(summary.participantScores[actorP.id]).toBe(1);
    expect(summary.participantScores[guesser.id]).toBe(1);

    // Non-GM cannot flip
    expect(
      act(ctx, summary, actorOf(actorP), { type: "gm_toggle_word_result", wordIndex: 0 }).error,
    ).toBeTruthy();

    // Flip to skipped -> both lose their point
    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }),
    );
    expect(summary.turnHistory[0]?.status).toBe("skipped");
    expect(summary.participantScores[actorP.id] ?? 0).toBe(0);
    expect(summary.participantScores[guesser.id] ?? 0).toBe(0);
    expect(summary.totalGuessed).toBe(0);

    // Flip back -> points restored
    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }),
    );
    expect(summary.turnHistory[0]?.status).toBe("guessed");
    expect(summary.participantScores[actorP.id]).toBe(1);
    expect(summary.participantScores[guesser.id]).toBe(1);
    expect(summary.totalGuessed).toBe(1);

    // Out of range / wrong phase rejected
    expect(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 5 }).error,
    ).toBeTruthy();
    expect(
      act(ctx, current, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }).error,
    ).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Security invariant: activePrompt isolation                              */
/* -------------------------------------------------------------------------- */

describe("prompt privacy invariant in projectState", () => {
  it("never exposes activePrompt during the ready phase to anyone", () => {
    const { state } = start([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM]);
    const viewers: StateViewer[] = [
      viewerOf(ADA),
      viewerOf(BEN),
      viewerOf(MOD_GM),
      viewerOf(PLAY_GM),
      STAGE_VIEWER,
    ];
    for (const viewer of viewers) {
      const view = viewOf(state, viewer);
      expect(view.phase).toBe("ready");
      expect(view.activePrompt).toBeNull();
      expect(view.activePromptMeta).toBeNull();
    }
  });

  it("reveals activePrompt only to the current actor and moderating GMs during acting", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM]);
    const acting = beginTurn(ctx, state, actorOf(ADA)).state;
    const prompt = acting.activePrompt;
    expect(prompt).not.toBeNull();
    if (!prompt) throw new Error("missing prompt");

    const actorView = viewOf(acting, viewerOf(ADA));
    expect(actorView.isCurrentActor).toBe(true);
    expect(actorView.activePrompt).toEqual({
      id: prompt.id,
      text: prompt.text,
      category: prompt.category,
      difficulty: prompt.difficulty,
      ...(prompt.hint ? { hint: prompt.hint } : {}),
    });
    expect(actorView.activePromptMeta).toEqual({
      category: prompt.category,
      difficulty: prompt.difficulty,
    });

    const modView = viewOf(acting, viewerOf(MOD_GM));
    expect(modView.isModerating).toBe(true);
    expect(modView.canActAsGm).toBe(true);
    expect(modView.activePrompt?.text).toBe(prompt.text);

    // Other players — including a non-acting PLAYING GM — must never see the prompt
    for (const viewer of [viewerOf(BEN), viewerOf(CY), viewerOf(DEE), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(acting, viewer);
      expect(view.isCurrentActor).toBe(false);
      expect(view.activePrompt).toBeNull();
      expect(view.activePromptMeta).toEqual({
        category: prompt.category,
        difficulty: prompt.difficulty,
      });
      // Safe metadata exposes ONLY category & difficulty
      expect(Object.keys(view.activePromptMeta ?? {}).sort()).toEqual(["category", "difficulty"]);
      // Nothing in the serialized view may contain the secret prompt text or hint
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain(prompt.text);
      if (prompt.hint) {
        expect(serialized).not.toContain(prompt.hint);
      }
    }

    const playingGmView = viewOf(acting, viewerOf(PLAY_GM));
    expect(playingGmView.canActAsGm).toBe(true);
    expect(playingGmView.isModerating).toBe(false);
    expect(playingGmView.isCurrentActor).toBe(false);
    expect(playingGmView.activePrompt).toBeNull();
  });

  it("keeps turn history private to actor & moderating GM while acting, public at summary", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM]);
    let acting = beginTurn(ctx, state, actorOf(ADA)).state;
    acting = noError(act(ctx, acting, actorOf(ADA), { type: "mark_got_it" }));
    acting = noError(act(ctx, acting, actorOf(ADA), { type: "mark_skip" }));

    expect(viewOf(acting, viewerOf(ADA)).turnHistory).toHaveLength(2);
    expect(viewOf(acting, viewerOf(MOD_GM)).turnHistory).toHaveLength(2);
    expect(viewOf(acting, viewerOf(BEN)).turnHistory).toEqual([]);
    expect(viewOf(acting, viewerOf(PLAY_GM)).turnHistory).toEqual([]);
    expect(viewOf(acting, STAGE_VIEWER).turnHistory).toEqual([]);

    // Counts are safe to expose everywhere for the live ticker
    for (const viewer of [viewerOf(BEN), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(acting, viewer);
      expect(view.turnGuessedCount).toBe(1);
      expect(view.turnSkippedCount).toBe(1);
      expect(view.skipsRemaining).toBe(acting.config.maxSkipsPerTurn - 1);
    }

    const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(MOD_GM), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(summary, viewer);
      expect(view.activePrompt).toBeNull();
      expect(view.activePromptMeta).toBeNull();
      expect(view.turnHistory).toHaveLength(2);
      expect(view.turnHistory[0]?.status).toBe("guessed");
      expect(view.turnHistory[1]?.status).toBe("skipped");
      expect(view.turnGuessedCount).toBe(1);
      expect(view.turnSkippedCount).toBe(1);
    }
  });

  it("projects viewer roles flags accurately", () => {
    const { state } = start([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM]);
    const adaView = viewOf(state, viewerOf(ADA));
    expect(adaView.isCompeting).toBe(true);
    expect(adaView.canActAsGm).toBe(false);
    expect(adaView.isModerating).toBe(false);

    const modView = viewOf(state, viewerOf(MOD_GM));
    expect(modView.isCompeting).toBe(false);
    expect(modView.canActAsGm).toBe(true);
    expect(modView.isModerating).toBe(true);

    const playingGmView = viewOf(state, viewerOf(PLAY_GM));
    expect(playingGmView.isCompeting).toBe(true);
    expect(playingGmView.canActAsGm).toBe(true);
    expect(playingGmView.isModerating).toBe(false);

    const stageView = viewOf(state, STAGE_VIEWER);
    expect(stageView.isCurrentActor).toBe(false);
    expect(stageView.canActAsGm).toBe(false);
    expect(stageView.isModerating).toBe(false);
    expect(stageView.isCompeting).toBe(false);
    expect(stageView.currentActor?.nickname).toBe("Ada");
    expect(stageView.teams).toHaveLength(2);
  });

  it("includes actor team details in teams mode and omits team in solo mode", () => {
    const teams = start([ADA, BEN, CY, DEE]).state;
    const teamsView = viewOf(teams, STAGE_VIEWER);
    expect(teamsView.currentActor).toMatchObject({
      id: "ada",
      nickname: "Ada",
      avatarColor: "terracotta",
      avatarIcon: "op_shade",
      teamId: TEAM_PRESETS[0].id,
      teamName: "Terracotta Foxes",
      teamColor: TEAM_PRESETS[0].hex,
    });

    const solo = start([ADA, BEN, CY], { mode: "solo" }).state;
    const soloView = viewOf(solo, STAGE_VIEWER);
    expect(soloView.currentActor?.teamId).toBeUndefined();
    expect(soloView.teams).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Leaderboards & final commit                                             */
/* -------------------------------------------------------------------------- */

describe("leaderboards & final results", () => {
  it("builds a team leaderboard plus Top Actors secondary entries", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;

    const leaderboard = getLeaderboard(summary);
    expect(leaderboard.mode).toBe("team");
    expect(leaderboard.unit).toBe("words");
    expect(leaderboard.title).toBe("Team Standings");
    expect(leaderboard.entries).toHaveLength(2);
    expect(leaderboard.entries[0]).toMatchObject({
      id: TEAM_PRESETS[0].id,
      label: "Terracotta Foxes",
      teamColor: TEAM_PRESETS[0].hex,
      teamId: TEAM_PRESETS[0].id,
      teamName: "Terracotta Foxes",
      score: 2,
      delta: 2,
      rank: 1,
      previousRank: 1,
    });
    expect(leaderboard.entries[0]?.memberIds).toEqual(["ada", "cy"]);
    expect(leaderboard.entries[1]).toMatchObject({ score: 0, rank: 2, delta: 0 });

    expect(leaderboard.secondaryTitle).toBe("Top Actors");
    expect(leaderboard.secondaryEntries?.[0]).toMatchObject({
      id: "ada",
      label: "Ada",
      score: 2,
      rank: 1,
      badge: "MVP",
    });
    expect(leaderboard.secondaryEntries).toHaveLength(4);
  });

  it("toggles team word results accurately in turn summary", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    let summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;

    expect(summary.teams[0]?.score).toBe(2);
    expect(summary.participantScores["ada"]).toBe(2);
    expect(summary.totalGuessed).toBe(2);

    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }),
    );
    expect(summary.turnHistory[0]?.status).toBe("skipped");
    expect(summary.teams[0]?.score).toBe(1);
    expect(summary.teams[0]?.lastTurnDelta).toBe(1);
    expect(summary.participantScores["ada"]).toBe(1);
    expect(summary.totalGuessed).toBe(1);

    const view = viewOf(summary, viewerOf(BEN));
    expect(view.turnGuessedCount).toBe(1);
    expect(view.turnSkippedCount).toBe(1);

    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }),
    );
    expect(summary.turnHistory[0]?.status).toBe("guessed");
    expect(summary.teams[0]?.score).toBe(2);
    expect(summary.participantScores["ada"]).toBe(2);
    expect(summary.totalGuessed).toBe(2);
  });

  it("builds a solo leaderboard with individual entries", () => {
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "solo",
      turnsPerPlayer: 1,
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    const actorId = state.currentActorId!;
    const guesserId = actorId === "ada" ? "ben" : "ada";
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "mark_got_it", guesserId }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;

    const leaderboard = getLeaderboard(summary);
    expect(leaderboard.mode).toBe("individual");
    expect(leaderboard.unit).toBe("pts");
    expect(leaderboard.entries).toHaveLength(2);
    expect(leaderboard.entries.every((e) => e.score === 1 && e.rank === 1)).toBe(true);
    expect(leaderboard.entries[0]?.avatarColor).toBeTruthy();
    expect(leaderboard.entries[0]?.avatarIcon).toBeTruthy();
    expect(leaderboard.secondaryEntries).toBeUndefined();
  });

  it("commits the winning team's whole roster at 1st place on the podium", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = state;
    const directive: Record<string, number> = { ada: 2, ben: 1, cy: 0, dee: 0 };

    for (let turn = 0; turn < 4; turn += 1) {
      const actorId = current.currentActorId;
      if (!actorId) throw new Error("missing actor");
      const actorP = [ADA, BEN, CY, DEE].find((p) => p.id === actorId)!;
      const acting = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      let working = acting;
      for (let i = 0; i < (directive[actorId] ?? 0); i += 1) {
        working = noError(act(ctx, working, actorOf(actorP), { type: "mark_got_it" }));
      }
      const summary = act(ctx, working, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" });
      if (after.state.phase === "leaderboard") {
        current = act(ctx, after.state, actorOf(MOD_GM), { type: "gm_next" }).state;
      } else if (after.state.phase === "podium") {
        current = after.state;
        const commit = after.effects?.find((e) => e.type === "commit_result");
        expect(commit).toBeDefined();
        if (commit && commit.type === "commit_result") {
          const result = commit.result;
          expect(result.gameId).toBe("charades");
          expect(result.standings).toHaveLength(4);

          const rankedFirst = result.standings.filter((s) => s.rank === 1);
          expect(rankedFirst.map((s) => s.participantId).sort()).toEqual(["ada", "cy"]);
          for (const s of rankedFirst) {
            expect(s.rawScore).toBe(2);
            expect(s.teamId).toBe(TEAM_PRESETS[0].id);
            expect(s.teamName).toBe("Terracotta Foxes");
          }

          const rankedSecond = result.standings.filter((s) => s.rank === 2);
          expect(rankedSecond.map((s) => s.participantId).sort()).toEqual(["ben", "dee"]);
          for (const s of rankedSecond) {
            expect(s.rawScore).toBe(1);
            expect(s.teamId).toBe(TEAM_PRESETS[1].id);
          }
          expect(result.summary).toMatch(/Terracotta Foxes/);
          expect(result.highlights?.length).toBeGreaterThan(0);
        }
      } else {
        current = after.state;
      }
    }

    expect(current.phase).toBe("podium");
    const view = viewOf(current, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe("Terracotta Foxes");
    expect(view.podium?.summary).toContain("Terracotta Foxes");
    expect(view.podium?.highlights.map((h) => h.label)).toContain("Words Acted Out");
    expect(view.podium?.highlights.find((h) => h.label === "Top Actor")?.value).toBe("Ada (2)");

    // Podium only exposed in podium phase
    expect(viewOf(start([ADA, BEN]).state, STAGE_VIEWER).podium).toBeNull();
  });

  it("refreshes stored podium fields when the champion leaves on podium (R6-11)", () => {
    const players = [ADA, BEN];
    const { ctx, state } = start(players, { mode: "solo", turnsPerPlayer: 1 });
    let current = state;
    for (let turn = 0; turn < players.length; turn += 1) {
      const actorId = current.currentActorId;
      if (!actorId) throw new Error("missing actor");
      const actorP = players.find((p) => p.id === actorId);
      if (!actorP) throw new Error("missing actor fixture");
      let working = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      if (actorId === "ada") {
        working = noError(act(ctx, working, actorOf(actorP), { type: "mark_got_it" }));
      }
      const summary = act(ctx, working, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" });
      if (after.state.phase === "leaderboard") {
        current = act(ctx, after.state, actorOf(MOD_GM), { type: "gm_next" }).state;
      } else {
        current = after.state;
      }
    }
    expect(current.phase).toBe("podium");
    expect(viewOf(current, STAGE_VIEWER).podium?.winnerLabel).toContain("Ada");

    const left = handleParticipantChange(current, { type: "left", participantId: "ada" });
    expect((left.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const podium = viewOf(left.state, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).not.toContain("Ada");
    expect(podium?.winnerLabel).toBe("No winner");
  });

  it("commits ranked individuals in solo mode", () => {
    const { ctx, state } = start([ADA, BEN, CY], { mode: "solo", turnsPerPlayer: 1 });
    expect(state.turnQueue).toHaveLength(3);
    let current = state;
    const targetByActor: Record<string, number> = {
      [state.turnQueue[0]!]: 3,
      [state.turnQueue[1]!]: 1,
      [state.turnQueue[2]!]: 0,
    };

    let podiumEffects: Array<{ type: string }> = [];
    for (let turn = 0; turn < 3; turn += 1) {
      const actorId = current.currentActorId!;
      const actorP = [ADA, BEN, CY].find((p) => p.id === actorId)!;
      let working = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      for (let i = 0; i < targetByActor[actorId]!; i += 1) {
        working = noError(act(ctx, working, actorOf(actorP), { type: "mark_got_it" }));
      }
      const summary = act(ctx, working, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" });
      if (after.state.phase === "leaderboard") {
        current = act(ctx, after.state, actorOf(MOD_GM), { type: "gm_next" }).state;
      } else if (after.state.phase === "podium") {
        podiumEffects = after.effects ?? [];
        current = after.state;
      } else {
        current = after.state;
      }
    }

    expect(current.phase).toBe("podium");
    const commit = podiumEffects.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    const result = (
      commit as {
        type: "commit_result";
        result: { standings: Array<{ participantId: string; rawScore: number; rank: number }> };
      }
    ).result;
    expect(result.standings.map((s) => [s.participantId, s.rawScore, s.rank])).toEqual([
      [state.turnQueue[0], 3, 1],
      [state.turnQueue[1], 1, 2],
      [state.turnQueue[2], 0, 3],
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Participant changes                                                     */
/* -------------------------------------------------------------------------- */

describe("handleParticipantChange", () => {
  it("slots a newly joined competitor into the smallest team and exposes them on leaderboards", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    const EVE = participant("eve", { nickname: "Eve", avatarColor: "rust", avatarIcon: "op_blitz" });
    const result = handleParticipantChange(state, { type: "joined", participant: EVE });
    expect(result.error).toBeUndefined();
    expect(result.state.roster.some((p) => p.id === "eve")).toBe(true);
    // Teams were 2/2, greedy assigns to the first smallest team
    expect(result.state.teams[0]?.memberIds).toContain("eve");
    const board = getLeaderboard(result.state);
    expect(board.secondaryEntries?.some((e) => e.id === "eve")).toBe(true);

    // Original state untouched
    expect(state.roster.some((p) => p.id === "eve")).toBe(false);
    void ctx;
  });

  it("updates profile details for projections and leaderboards", () => {
    const { state } = start([ADA, BEN], { turnsPerPlayer: 1 });
    const changed = participant("ada", {
      nickname: "Ada Lovelace",
      avatarColor: "indigo",
      avatarIcon: "op_gizmo",
    });
    const result = handleParticipantChange(state, {
      type: "profile_updated",
      participant: changed,
    });
    const view = viewOf(result.state, STAGE_VIEWER);
    expect(view.currentActor?.nickname).toBe("Ada Lovelace");
    expect(view.currentActor?.avatarColor).toBe("indigo");
    expect(view.currentActor?.avatarIcon).toBe("op_gizmo");
    expect(getLeaderboard(result.state).secondaryEntries?.[0]?.label).toBe("Ada Lovelace");
  });

  it("advances the turn when the upcoming actor becomes a moderating GM", () => {
    const { state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    expect(state.currentActorId).toBe("ada");
    const result = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    expect(result.state.roster.find((p) => p.id === "ada")?.competing).toBe(false);
    expect(result.state.currentActorId).toBe("ben");
    expect(result.state.turnIndex).toBe(1);
  });

  it("ends the turn with a buzz when the acting actor leaves mid-turn", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    const acting = beginTurn(ctx, state, actorOf(ADA)).state;
    const result = handleParticipantChange(acting, { type: "left", participantId: "ada" });
    expect(result.state.phase).toBe("turn_summary");
    expect(result.state.activePrompt).toBeNull();
    expect(result.state.roster.some((p) => p.id === "ada")).toBe(false);
    expect(result.state.teams[0]?.memberIds).not.toContain("ada");
    expect(result.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
    expect(result.effects).toContainEqual({
      type: "clear_timer",
      timerId: CHARADES_TURN_TIMER_ID,
    });
  });

  it("removes a leaving player's future turns without disturbing the current one", () => {
    const { state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    expect(state.turnQueue).toEqual(["ada", "ben", "cy", "dee"]);
    const result = handleParticipantChange(state, { type: "left", participantId: "ben" });
    expect(result.state.currentActorId).toBe("ada");
    expect(result.state.turnQueue).not.toContain("ben");
    expect(result.state.turnQueue).toEqual(["ada", "cy", "dee"]);
    expect(result.state.teams[1]?.memberIds).toEqual(["dee"]);
  });

  it("keeps the last turn playable when its scheduled actor switches to moderating", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const firstActorId = state.currentActorId;
    expect(firstActorId).toBeTruthy();
    const firstActor = firstActorId === "ada" ? ADA : BEN;
    const secondActor = firstActorId === "ada" ? BEN : ADA;

    const acting = beginTurn(ctx, state, actorOf(firstActor)).state;
    const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
    const ready = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(ready.phase).toBe("ready");
    expect(ready.turnIndex).toBe(1);
    expect(ready.currentActorId).toBe(secondActor.id);

    const switched = handleParticipantChange(ready, {
      type: "gm_changed",
      participantId: secondActor.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(switched.state.phase).toBe("ready");
    expect(switched.state.turnIndex).toBe(1);
    expect(switched.state.currentActorId).toBe(firstActor.id);
    expect(switched.state.turnQueue[1]).toBe(firstActor.id);

    // The saved turn is immediately playable by the remaining competitor.
    const lastTurn = beginTurn(ctx, switched.state, actorOf(firstActor));
    expect(lastTurn.state.phase).toBe("acting");
    expect(lastTurn.state.currentActorId).toBe(firstActor.id);
  });

  it("keeps the last turn playable when its scheduled actor leaves", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const firstActorId = state.currentActorId;
    expect(firstActorId).toBeTruthy();
    const firstActor = firstActorId === "ada" ? ADA : BEN;
    const secondActor = firstActorId === "ada" ? BEN : ADA;

    const acting = beginTurn(ctx, state, actorOf(firstActor)).state;
    const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
    const ready = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(ready.currentActorId).toBe(secondActor.id);

    const left = handleParticipantChange(ready, {
      type: "left",
      participantId: secondActor.id,
    });
    expect(left.state.phase).toBe("ready");
    expect(left.state.turnIndex).toBe(1);
    expect(left.state.currentActorId).toBe(firstActor.id);
    const lastTurn = beginTurn(ctx, left.state, actorOf(firstActor));
    expect(lastTurn.state.phase).toBe("acting");
  });

  it("finishes cleanly when the last remaining competing actor leaves during ready", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const firstActorId = state.currentActorId;
    expect(firstActorId).toBeTruthy();
    const firstActor = firstActorId === "ada" ? ADA : BEN;
    const secondActor = firstActorId === "ada" ? BEN : ADA;

    const acting = beginTurn(ctx, state, actorOf(firstActor)).state;
    const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
    const ready = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(ready.currentActorId).toBe(secondActor.id);

    // First actor's turn is already done and leaves; then the last acting slot leaves too.
    const firstLeft = handleParticipantChange(ready, {
      type: "left",
      participantId: firstActor.id,
    });
    expect(firstLeft.state.phase).toBe("ready");
    const noneLeft = handleParticipantChange(firstLeft.state, {
      type: "left",
      participantId: secondActor.id,
    });
    expect(noneLeft.state.phase).toBe("podium");
    expect(noneLeft.state.committed).toBe(true);
    expect(noneLeft.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "commit_result" }),
        expect.objectContaining({ type: "cue_sound", cue: "fanfare" }),
      ]),
    );
  });

  it("repairs a broken ready state with currentActorId null instead of soft-locking", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const broken: CharadesState = { ...state, currentActorId: null };
    const healed = act(ctx, broken, actorOf(MOD_GM), { type: "gm_next" });
    expect(healed.state.phase).toBe("ready");
    expect(healed.state.currentActorId).not.toBeNull();
    const actingId = healed.state.currentActorId;
    const actingParticipant = actingId === "ada" ? ADA : BEN;
    const started = beginTurn(ctx, healed.state, actorOf(actingParticipant));
    expect(started.state.phase).toBe("acting");
  });

  it("assigns a referee switching to playing mid-game to the smallest squad", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], { turnsPerPlayer: 1 });
    expect(state.teams).toHaveLength(2);
    expect(state.teams.every((team) => !team.memberIds.includes(MOD_GM.id))).toBe(true);
    const smallerTeam = state.teams.reduce((smallest, team) =>
      team.memberIds.length < smallest.memberIds.length ? team : smallest,
    );
    expect(smallerTeam.memberIds.length).toBe(1);

    const promoted = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: MOD_GM.id,
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(promoted.teams.find((team) => team.id === smallerTeam.id)?.memberIds).toContain(
      MOD_GM.id,
    );
    expect(promoted.teams.reduce((count, team) => count + team.memberIds.length, 0)).toBe(4);

    // Swapping the newly-playing GM in as actor credits that squad on guess.
    const playingActor: GameActor = { participantId: MOD_GM.id, isGm: true, gmMode: "playing" };
    const swapped = act(ctx, promoted, playingActor, {
      type: "gm_swap_actor",
      participantId: MOD_GM.id,
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.currentActorId).toBe(MOD_GM.id);
    const acting = beginTurn(ctx, swapped.state, playingActor).state;
    const scored = act(ctx, acting, playingActor, { type: "mark_got_it" });
    expect(scored.error).toBeUndefined();
    expect(scored.state.teams.find((team) => team.id === smallerTeam.id)?.score).toBe(1);
    expect(scored.state.participantScores[MOD_GM.id]).toBe(1);
  });

  it("treats disconnect/reconnect as a no-op", () => {
    const { state } = start([ADA, BEN]);
    const disconnected = handleParticipantChange(state, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(disconnected.state).toBe(state);
    const reconnected = handleParticipantChange(state, {
      type: "reconnected",
      participantId: "ada",
    });
    expect(reconnected.state).toBe(state);
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Server module wiring                                                    */
/* -------------------------------------------------------------------------- */

describe("charadesServerModule", () => {
  it("wires manifest, schemas and lifecycle hooks", () => {
    expect(charadesServerModule.manifest).toBe(CHARADES_MANIFEST);
    expect(charadesServerModule.defaultConfig).toEqual(DEFAULT_CHARADES_CONFIG);
    expect(charadesServerModule.configSchema.parse({}).mode).toBe("teams");

    const ctx = makeCtx([ADA, BEN, MOD_GM]);
    const created = charadesServerModule.createInitialState(ctx, DEFAULT_CHARADES_CONFIG);
    expect(created.state.phase).toBe("ready");
    expect(charadesServerModule.isFinished(created.state)).toBe(false);
    expect(charadesServerModule.getLeaderboard(created.state)?.entries).toHaveLength(2);

    const started = charadesServerModule.handleAction(
      ctx,
      created.state,
      actorOf(ADA),
      { type: "actor_ready" },
    );
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("acting");

    const timedOut = charadesServerModule.handleTimer(
      ctx,
      started.state,
      CHARADES_TURN_TIMER_ID,
    );
    expect(timedOut.state.phase).toBe("turn_summary");

    const projected = charadesServerModule.projectState(
      timedOut.state,
      viewerOf(MOD_GM),
    ) as CharadesView;
    expect(projected.phase).toBe("turn_summary");
    expect(projected.turnHistory).toEqual([]);

    const changed = charadesServerModule.handleParticipantChange(ctx, timedOut.state, {
      type: "profile_updated",
      participant: participant("ada", { nickname: "Ada Prime" }),
    });
    expect(changed.state.roster.find((p) => p.id === "ada")?.nickname).toBe("Ada Prime");
  });

  it("keeps score deltas accurate when a team scores zero across turns", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary1 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    const ready2 = act(ctx, summary1, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(ready2.currentActorId).toBe("ben");

    let turn2 = beginTurn(ctx, ready2, actorOf(BEN)).state;
    // Ben skips twice, scores zero
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "mark_skip" }));
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "mark_skip" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "gm_next" }).state;

    const board = getLeaderboard(summary2);
    expect(board.entries[0]).toMatchObject({ id: TEAM_PRESETS[0].id, score: 1, rank: 1, delta: 0 });
    expect(board.entries[1]).toMatchObject({ id: TEAM_PRESETS[1].id, score: 0, rank: 2, delta: 0 });
    // 4 players -> 2 each team balanced across 2 turns; previousRanks from start of turn 2
    expect(summary2.teams[1]?.lastTurnDelta).toBe(0);
  });

  it("handles ties on the podium with a shared winner label", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    let current = state;
    // Both score 1 point
    for (let turn = 0; turn < 2; turn += 1) {
      const actorP = current.currentActorId === "ada" ? ADA : BEN;
      let acting = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      acting = noError(act(ctx, acting, actorOf(actorP), { type: "mark_got_it" }));
      const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" });
      if (after.state.phase === "leaderboard") {
        const next = act(ctx, after.state, actorOf(MOD_GM), { type: "gm_next" });
        current =
          next.state.phase === "podium"
            ? next.state
            : next.state;
      } else {
        current = after.state;
      }
    }
    expect(current.phase).toBe("podium");
    expect(current.podium?.winnerLabel).toContain("tie");
  });
});


/* -------------------------------------------------------------------------- */
/* Round 2 live-verified regression fixes                                     */
/* -------------------------------------------------------------------------- */

describe("Round 2 regressions", () => {
  it("retains earned points for a still-in-room referee while removing them from the squad roster", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    const teamAId = TEAM_PRESETS[0].id;
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.phase).toBe("turn_summary");
    expect(summary.teams.find((team) => team.id === teamAId)?.memberIds).toEqual(["ada", "cy"]);

    const moderated = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderated.teams.find((team) => team.id === teamAId)?.memberIds).toEqual(["cy"]);
    expect(getLeaderboard(moderated).entries.find((e) => e.id === teamAId)?.memberIds).toEqual([
      "cy",
    ]);
    // Earned points stay credited for a still-in-room player who switched to moderating.
    expect(
      getLeaderboard(moderated).secondaryEntries?.find((e) => e.id === "ada")?.score,
    ).toBe(2);

    // Switching back to playing re-attaches them to the smallest squad.
    const reattached = handleParticipantChange(moderated, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(reattached.teams.find((team) => team.id === teamAId)?.memberIds).toContain("ada");

    // Moderating again removes them cleanly for the podium commit.
    let playingState = handleParticipantChange(reattached, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(playingState.teams.find((team) => team.id === teamAId)?.memberIds).toEqual(["cy"]);

    // Finish the remaining turns without scoring.
    let next = act(ctx, playingState, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(next.phase).toBe("ready");
    expect(next.currentActorId).toBe("ben");
    for (const actorP of [BEN, CY, DEE]) {
      const acting = beginTurn(ctx, next, actorOf(MOD_GM)).state;
      const turnSummary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, turnSummary, actorOf(MOD_GM), { type: "gm_next" });
      next = after.state;
      if (after.state.phase === "podium") {
        const commit = (after.effects ?? []).find((e) => e.type === "commit_result");
        if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
        expect(commit.result.standings.map((s) => s.participantId).sort()).toEqual([
          "ada",
          "ben",
          "cy",
          "dee",
        ]);
        const adaStanding = commit.result.standings.find((s) => s.participantId === "ada");
        expect(adaStanding).toMatchObject({ rawScore: 2, rank: 1, teamId: teamAId });
        const cyStanding = commit.result.standings.find((s) => s.participantId === "cy");
        expect(cyStanding).toMatchObject({ rawScore: 2, rank: 1, teamId: teamAId });
      } else {
        expect(after.state.phase).toBe("ready");
      }
      void actorP;
    }
    expect(next.phase).toBe("podium");
  });

  it("prunes a trailing actor's future turns so final-turn UI shows Turn X of X", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    // Play turn 1 (ada) and turn 2 (ben), then stop at turn 3 (cy) summary.
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    let summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    current = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(current.currentActorId).toBe("ben");
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    current = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(current.currentActorId).toBe("cy");
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    const turnThreeSummary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(turnThreeSummary.phase).toBe("turn_summary");
    expect(turnThreeSummary.turnQueue).toEqual(["ada", "ben", "cy", "dee"]);

    // Trailing actor dee switches to moderating before their final turn.
    const switched = handleParticipantChange(turnThreeSummary, {
      type: "gm_changed",
      participantId: "dee",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.turnQueue).toEqual(["ada", "ben", "cy"]);
    const view = viewOf(switched, STAGE_VIEWER);
    expect(view.turnNumber).toBe(3);
    expect(view.totalTurns).toBe(3);

    // Standings button now rejects (only 3 turns remain) and gm_next ends the game.
    expect(
      act(ctx, switched, actorOf(MOD_GM), { type: "gm_show_leaderboard" }).error,
    ).toBeTruthy();
    const finished = act(ctx, switched, actorOf(MOD_GM), { type: "gm_next" });
    expect(finished.state.phase).toBe("podium");
  });

  it("preserves team turn balance when swapping to an already-acted opponent in Teams mode", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    // Advance past ada's turn to ready for ben (turnIndex 1).
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    const readyBen = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(readyBen.currentActorId).toBe("ben");

    const swapped = act(ctx, readyBen, actorOf(MOD_GM), {
      type: "gm_swap_actor",
      participantId: "ada",
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.currentActorId).toBe("ada");
    expect(swapped.state.turnQueue).toContain("ben");
    const teamACount = swapped.state.turnQueue.filter((id) =>
      swapped.state.teams.find((team) => team.id === teamAId)?.memberIds.includes(id),
    ).length;
    const teamBCount = swapped.state.turnQueue.filter((id) =>
      swapped.state.teams.find((team) => team.id === teamBId)?.memberIds.includes(id),
    ).length;
    expect(teamACount).toBe(2);
    expect(teamBCount).toBe(2);
  });

  it("rejects swapping to a player with no remaining turns for their squad and matches chips", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    // Advance to the final turn (dee, turnIndex 3).
    let current = state;
    for (const expectedActor of ["ada", "ben", "cy"]) {
      expect(current.currentActorId).toBe(expectedActor);
      const acting = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      const summary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
      current = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    }
    expect(current.currentActorId).toBe("dee");
    expect(current.turnIndex).toBe(3);

    const rejected = act(ctx, current, actorOf(MOD_GM), {
      type: "gm_swap_actor",
      participantId: "ada",
    });
    expect(rejected.error).toBeTruthy();
    expect(rejected.state.currentActorId).toBe("dee");

    // Swap chips only offer players the engine accepts.
    const view = viewOf(current, viewerOf(MOD_GM));
    expect(view.swapCandidateIds.slice().sort()).toEqual(["ben", "dee"]);
  });

  it("recomputes Best Turn highlight after Dispute Desk flips a word", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    let current = beginTurn(ctx, state, actorOf(ADA)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    let summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;

    // Flip both words to skipped -> best turn resets.
    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 0 }),
    );
    expect(summary.bestTurnCount).toBe(1);
    expect(summary.bestTurnActorId).toBe("ada");
    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 1 }),
    );
    expect(summary.bestTurnCount).toBe(0);
    expect(summary.bestTurnActorId).toBeNull();

    // Flip one back to guessed -> best turn reflects the corrected total.
    summary = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "gm_toggle_word_result", wordIndex: 1 }),
    );
    expect(summary.bestTurnCount).toBe(1);
    expect(summary.bestTurnActorId).toBe("ada");

    // Finish the remaining turns without scoring and check podium highlight.
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    let podiumState = next;
    for (const _actor of [BEN, CY, DEE]) {
      void _actor;
      const acting = beginTurn(ctx, podiumState, actorOf(MOD_GM)).state;
      const turnSummary = act(ctx, acting, actorOf(MOD_GM), { type: "gm_next" }).state;
      podiumState = act(ctx, turnSummary, actorOf(MOD_GM), { type: "gm_next" }).state;
    }
    expect(podiumState.phase).toBe("podium");
    const bestTurn = podiumState.podium?.highlights.find((h) => h.label === "Best Turn");
    expect(bestTurn?.value).toBe("1 word by Ada");
    const topActor = podiumState.podium?.highlights.find((h) => h.label === "Top Actor");
    expect(topActor?.value).toBe("Ada (1)");
    void next;
  });
});


/* -------------------------------------------------------------------------- */
/* Round 3 regressions                                                       */
/* -------------------------------------------------------------------------- */

describe("Round 3 regressions", () => {
  it("keeps a scored solo player on leaderboard and podium after switching to moderating", () => {
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "solo",
      turnsPerPlayer: 1,
    });
    const actorId = state.currentActorId;
    if (!actorId) throw new Error("expected current actor");
    const scoringP = actorId === "ada" ? ADA : BEN;
    const otherP = scoringP === ADA ? BEN : ADA;

    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(scoringP), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.phase).toBe("turn_summary");

    const switched = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: scoringP.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.roster.find((p) => p.id === scoringP.id)?.competing).toBe(false);

    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === scoringP.id)?.score).toBe(1);
    expect(board.entries.some((entry) => entry.id === otherP.id)).toBe(true);

    // Finish the remaining turn to reach the podium and verify committed standings.
    let next = act(ctx, switched, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(next.phase).toBe("ready");
    next = beginTurn(ctx, next, actorOf(MOD_GM)).state;
    const secondSummary = act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }).state;
    const podium = act(ctx, secondSummary, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === scoringP.id)).toMatchObject({
      rawScore: 1,
    });
  });

  it("never ranks a 0-score moderating GM in solo standings", () => {
    const { state } = start([ADA, BEN, MOD_GM], { mode: "solo", turnsPerPlayer: 1 });
    const switched = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const board = getLeaderboard(switched);
    expect(board.entries.some((entry) => entry.id === "ada")).toBe(false);
    expect(board.entries.some((entry) => entry.id === "ben")).toBe(true);
  });

  it("keeps a 1-member scored squad alive after its member switches to moderating", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);
    expect(state.currentActorId).toBe("ada");

    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const switched = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(switched.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === teamAId)).toMatchObject({
      score: 1,
      rank: 1,
    });
    expect(board.secondaryEntries?.find((entry) => entry.id === "ada")?.score).toBe(1);

    let next = act(ctx, switched, actorOf(MOD_GM), { type: "gm_next" }).state;
    next = beginTurn(ctx, next, actorOf(MOD_GM)).state;
    const secondSummary = act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }).state;
    const podium = act(ctx, secondSummary, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
      rawScore: 1,
      rank: 1,
      teamId: teamAId,
    });
  });

  it("drops a scored squad when all of its members leave (R4)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const left = handleParticipantChange(summary, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(left.teams.some((t) => t.id === teamAId)).toBe(false);
    const board = getLeaderboard(left);
    expect(board.entries.some((entry) => entry.id === teamAId)).toBe(false);
    expect(board.entries.map((entry) => entry.id)).toEqual([teamBId]);

    let next = act(ctx, left, actorOf(MOD_GM), { type: "gm_next" }).state;
    next = beginTurn(ctx, next, actorOf(MOD_GM)).state;
    const secondSummary = act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }).state;
    const podium = act(ctx, secondSummary, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.summary).not.toContain(TEAM_PRESETS[0].name);
    const commit = (podium.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
  });

  it("debits the actor's squad score when toggling recap words after the actor leaves", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const { ctx, state } = start([ADA, BEN, CY, DEE], { turnsPerPlayer: 1 });
    expect(state.currentActorId).toBe("ada");
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada", "cy"]);

    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    expect(current.teams.find((t) => t.id === teamAId)?.score).toBe(2);

    const summary = handleParticipantChange(current, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(summary.phase).toBe("turn_summary");
    expect(summary.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["cy"]);

    let toggled = act(ctx, summary, actorOf(MOD_GM), {
      type: "gm_toggle_word_result",
      wordIndex: 0,
    });
    expect(toggled.error).toBeUndefined();
    expect(toggled.state.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    toggled = act(ctx, toggled.state, actorOf(MOD_GM), {
      type: "gm_toggle_word_result",
      wordIndex: 1,
    });
    expect(toggled.error).toBeUndefined();
    expect(toggled.state.teams.find((t) => t.id === teamAId)?.score).toBe(0);

    toggled = act(ctx, toggled.state, actorOf(MOD_GM), {
      type: "gm_toggle_word_result",
      wordIndex: 0,
    });
    expect(toggled.error).toBeUndefined();
    expect(toggled.state.teams.find((t) => t.id === teamAId)?.score).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 4 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Round 4 regressions", () => {
  it("restores a sole-member playing GM's squad when toggling back from moderating (R2-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { state } = start([PLAY_GM, ADA, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { "gm-play": teamAId, ada: teamBId },
    });
    expect(state.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);

    const moderating = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderating.teams.map((t) => t.id)).toEqual([teamBId]);

    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada"]);
    expect(restored.teams.find((t) => t.id === teamAId)).toMatchObject({
      name: TEAM_PRESETS[0].name,
      colorId: TEAM_PRESETS[0].colorId,
      hex: TEAM_PRESETS[0].hex,
      score: 0,
    });
  });

  it("returns a playing GM to their scored squad instead of merging into a rival (R2-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { "gm-play": teamAId, ada: teamBId },
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(PLAY_GM), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const moderating = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    // Scored squad stays alive with an empty roster while the member moderates.
    expect(moderating.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(moderating.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamAId)?.score).toBe(1);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 3 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 3 podium all-zero fixes", () => {
  function playOutScorelessTurns(
    ctx: GameContext,
    state: CharadesState,
  ): { state: CharadesState; commit?: TransitionResult<CharadesState>["effects"] } {
    let current = state;
    let last: TransitionResult<CharadesState> | undefined;
    let guard = 0;
    while (current.phase !== "podium" && guard < 20) {
      guard += 1;
      if (current.phase === "ready") {
        current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      } else if (current.phase === "acting" || current.phase === "turn_summary" || current.phase === "leaderboard") {
        last = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
        current = noError(last);
      } else {
        throw new Error(`Unexpected charades phase: ${current.phase}`);
      }
    }
    return { state: current, commit: last?.effects };
  }

  it("reports No winner / No points were scored instead of a 0-word tie (solo)", () => {
    const { ctx, state } = start([ADA, BEN], { mode: "solo", turnsPerPlayer: 1 });
    const { state: finished, commit } = playOutScorelessTurns(ctx, state);
    expect(finished.phase).toBe("podium");
    expect(finished.podium?.winnerLabel).toBe("No winner");
    expect(finished.podium?.summary).toBe("No points were scored this game.");
    expect(finished.podium?.summary).not.toContain("tied at 0");
    expect(finished.podium?.summary).not.toContain("0 points");
    const result = (commit ?? []).find((effect) => effect.type === "commit_result");
    expect(result && result.type === "commit_result").toBe(true);
    if (!result || result.type !== "commit_result") return;
    expect(result.result.summary).toBe("No points were scored this game.");
    expect(result.result.summary).not.toContain("Nobody took the crown with 0");
  });

  it("reports No winner / No points were scored instead of a 0-word squad tie", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    const { state: finished, commit } = playOutScorelessTurns(ctx, state);
    expect(finished.phase).toBe("podium");
    expect(finished.podium?.winnerLabel).toBe("No winner");
    expect(finished.podium?.summary).toBe("No points were scored this game.");
    expect(finished.podium?.summary).not.toContain("tied at 0");
    const result = (commit ?? []).find((effect) => effect.type === "commit_result");
    if (!result || result.type !== "commit_result") throw new Error("missing commit_result");
    expect(result.result.summary).toBe("No points were scored this game.");
  });

  it("reports No one competed in this game when no one took a turn", () => {
    // Solo mode with only a moderating GM means there are zero competing actors.
    const { ctx, state } = start([MOD_GM], { mode: "solo", turnsPerPlayer: 1 });
    let current = state;
    let podiumResult: TransitionResult<CharadesState> | undefined;
    for (let i = 0; i < 4 && current.phase !== "podium"; i += 1) {
      if (current.phase === "ready") {
        const ready = act(ctx, current, actorOf(MOD_GM), { type: "actor_ready" });
        if (ready.error) break;
        current = ready.state;
      } else {
        podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
        current = podiumResult.state;
      }
    }
    expect(current.phase).toBe("podium");
    expect(current.podium?.winnerLabel).toBe("No winner");
    expect(current.podium?.summary).toBe("No one competed in this game.");
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  it("ignores duplicate / cross-device mark_got_it and mark_skip taps that reuse a stale card sequence (R5-01)", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], { turnsPerPlayer: 1 });
    const acting = beginTurn(ctx, state, actorOf(ADA)).state;
    const actorView = viewOf(acting, viewerOf(ADA));
    expect(actorView.activePrompt).not.toBeNull();
    expect(actorView.cardSequence).toBe(acting.cardSequence);

    const promptId = actorView.activePrompt?.id ?? "";
    const scored = noError(
      act(ctx, acting, actorOf(ADA), {
        type: "mark_got_it",
        expectedCardSequence: actorView.cardSequence,
        expectedPromptId: promptId,
      }),
    );
    expect(scored.cardSequence).toBe(acting.cardSequence + 1);
    const teamBefore = scored.teams.find((team) => team.memberIds.includes("ada"))?.score;
    expect(teamBefore).toBe(1);

    // A concurrent tap from the moderating GM carrying the old guards is a silent no-op.
    const staleGotIt = act(ctx, scored, actorOf(MOD_GM), {
      type: "mark_got_it",
      expectedCardSequence: actorView.cardSequence,
      expectedPromptId: promptId,
    });
    expect(staleGotIt.error).toBeUndefined();
    expect(staleGotIt.state).toBe(scored);

    const staleSkip = act(ctx, scored, actorOf(MOD_GM), {
      type: "mark_skip",
      expectedPromptId: promptId,
    });
    expect(staleSkip.error).toBeUndefined();
    expect(staleSkip.state).toBe(scored);

    // An unguarded fresh tap from the moderating GM still scores exactly once more.
    const next = noError(act(ctx, scored, actorOf(MOD_GM), { type: "mark_got_it" }));
    expect(next.teams.find((team) => team.memberIds.includes("ada"))?.score).toBe(2);
    expect(next.turnHistory).toHaveLength(2);
  });

  it("protects a recycled single-prompt pack from a duplicate tap via cardSequence (R5-01)", () => {
    const pack = customPack("single-r5", [{ text: "Only Long Word" }]);
    const { ctx, state } = start(
      [ADA, BEN, MOD_GM],
      { packIds: ["single-r5"], turnsPerPlayer: 1 },
      { packs: [pack] },
    );
    const acting = beginTurn(ctx, state, actorOf(ADA)).state;
    const promptId = acting.activePrompt?.id ?? "";
    const sequence = acting.cardSequence;
    const scored = noError(
      act(ctx, acting, actorOf(ADA), {
        type: "mark_got_it",
        expectedCardSequence: sequence,
        expectedPromptId: promptId,
      }),
    );
    // The one-card pack recycles the same prompt, but the sequence moved on.
    expect(scored.activePrompt?.id).toBe(promptId);
    expect(scored.cardSequence).toBe(sequence + 1);
    const duplicate = act(ctx, scored, actorOf(MOD_GM), {
      type: "mark_got_it",
      expectedCardSequence: sequence,
      expectedPromptId: promptId,
    });
    expect(duplicate.error).toBeUndefined();
    expect(duplicate.state).toBe(scored);
  });

  it("never slots a late joiner onto a retained score-only squad (R5-05)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], {
      turnsPerPlayer: 1,
      teamCount: 2,
      teamAssignments: { ada: teamAId, ben: teamAId, cy: teamBId },
    });
    const acting = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    const scoringTeamId = acting.turnTeamId;
    expect(scoringTeamId).toBeTruthy();
    let current = noError(act(ctx, acting, actorOf(MOD_GM), { type: "mark_got_it" }));
    const scoringTeamMembers = [...(current.teams.find((t) => t.id === scoringTeamId)?.memberIds ?? [])];
    expect(scoringTeamMembers.length).toBeGreaterThan(0);
    // Everyone on the scoring squad switches to moderating, leaving a retained
    // score-only squad with zero competing members.
    for (const id of scoringTeamMembers) {
      current = handleParticipantChange(current, {
        type: "gm_changed",
        participantId: id,
        isGm: true,
        gmMode: "moderating",
      }).state;
    }
    const retained = current.teams.find((team) => team.id === scoringTeamId);
    expect(retained?.score).toBe(1);
    expect(retained?.memberIds).toEqual([]);

    const eve = participant("eve", { nickname: "Eve", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(current, { type: "joined", participant: eve }).state;
    // Eve is balanced onto the squad that still has competing members.
    expect(joined.teams.find((team) => team.id === scoringTeamId)?.memberIds).not.toContain("eve");
    const otherTeamId = scoringTeamId === teamAId ? teamBId : teamAId;
    expect(joined.teams.find((team) => team.id === otherTeamId)?.memberIds).toContain("eve");
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Charades post-podium roster guards", () => {
  function playSoloToPodium() {
    const players = [ADA, BEN];
    const { ctx, state } = startPlayers(players);
    let current = state;
    for (let turn = 0; turn < players.length; turn += 1) {
      const actorId = current.currentActorId;
      if (!actorId) throw new Error("missing actor");
      const actorP = players.find((p) => p.id === actorId);
      if (!actorP) throw new Error("missing actor fixture");
      let working = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      if (actorId === "ada") {
        working = noError(act(ctx, working, actorOf(actorP), { type: "mark_got_it" }));
      }
      const summary = act(ctx, working, actorOf(MOD_GM), { type: "gm_next" }).state;
      const after = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" });
      if (after.state.phase === "leaderboard") {
        current = act(ctx, after.state, actorOf(MOD_GM), { type: "gm_next" }).state;
      } else {
        current = after.state;
      }
    }
    expect(current.phase).toBe("podium");
    return { ctx, state: current };
  }

  function startPlayers(players: readonly GameParticipant[]) {
    return start([...players, MOD_GM], { mode: "solo", turnsPerPlayer: 1 });
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { state } = playSoloToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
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
    const { state } = playSoloToPodium();
    expect(state.podium?.summary).toContain("Ada");

    const renamed = handleParticipantChange(state, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Ada Lovelace" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.summary).toContain("Ada Lovelace");

    const demoted = handleParticipantChange(renamed.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect((demoted.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(
      demoted.state.podium?.highlights.find((h) => h.label === "Players")?.value,
    ).toBe("1 solo stars");
    expect(getLeaderboard(demoted.state).entries.map((e) => e.id)).toEqual(["ada"]);
  });

  it("keeps a sole-member scored squad intact through Playing -> Moderating -> Playing at the podium (R8-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "gm_next" }).state;
    next = beginTurn(ctx, next, actorOf(MOD_GM)).state;
    const secondSummary = act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }).state;
    const podium = act(ctx, secondSummary, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("podium");
    expect(podium.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);

    const moderating = handleParticipantChange(podium.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);
    expect(restored.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    expect(getLeaderboard(restored).entries[0]).toMatchObject({
      id: teamAId,
      score: 1,
      memberIds: ["ada"],
    });
    expect(
      projectState(restored, viewerOf(ADA)).teams.find((t) => t.id === teamAId)?.memberIds,
    ).toEqual(["ada"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 9 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 9 regressions", () => {
  it("R9-01: returning competitor and late joiner never inherit a retained score-only squad", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamAId);
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(current.currentActorId).toBe("ben");
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(BEN), { type: "mark_got_it" }));
    expect(current.teams.find((team) => team.id === teamBId)?.score).toBe(1);
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(current.phase).toBe("turn_summary");

    // Team B scores then switches to moderating -> retained score-only squad.
    let next = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.find((team) => team.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });

    // Team A (0 pts) switches to moderating -> its squad is pruned.
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([teamBId]);

    // Returning non-scoring competitor restores their own 0-score squad instead
    // of inheriting Team B's points.
    const returned = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(returned.teams.find((team) => team.id === teamBId)?.memberIds).not.toContain(
      "ada",
    );
    expect(returned.teams.find((team) => team.id === teamAId)).toMatchObject({
      score: 0,
      memberIds: ["ada"],
    });

    // After Team A leaves too, a late joiner must receive a fresh 0-score squad.
    const afterLeave = handleParticipantChange(returned, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(afterLeave.teams.map((team) => team.id)).toEqual([teamBId]);
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    const joined = handleParticipantChange(afterLeave, {
      type: "joined",
      participant: eve,
    }).state;
    const eveTeam = joined.teams.find((team) => team.memberIds.includes("eve"));
    expect(eveTeam).toBeDefined();
    expect(eveTeam?.id).not.toBe(teamBId);
    expect(eveTeam?.score).toBe(0);
    expect(joined.teams.find((team) => team.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });
  });

  it("R9-02: rebuilds squads when every squad was retired so a late joiner gets seated", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { state } = start([ADA, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId },
    });
    // All squads retired (e.g. every previous member left or stepped back).
    const retired: CharadesState = { ...state, teams: [] };

    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    const joined = handleParticipantChange(retired, {
      type: "joined",
      participant: eve,
    }).state;
    expect(joined.teams).toHaveLength(2);
    expect(joined.teams.map((team) => team.id)).toEqual([teamAId, teamBId]);
    const eveTeam = joined.teams.find((team) => team.memberIds.includes("eve"));
    expect(eveTeam).toBeDefined();
    expect(eveTeam?.score).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 10 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 10 regressions", () => {
  it("R10-01: fresh squad reusing a retired preset id clears stale delta and rank history", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const teamCId = TEAM_PRESETS[2].id;
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], {
      mode: "teams",
      teamCount: 3,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId, cy: teamCId },
    });

    // Turn 1 (Team A) scores 1 and ends.
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(ADA), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    // Turn 2 (Team B) scores 1 and ends.
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(BEN), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    // Turn 3 (Team C) scores 2 and ends, recording C's delta and rank history.
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamCId);
    current = noError(act(ctx, current, actorOf(CY), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "mark_got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("turn_summary");
    expect(current.lastDeltas[teamCId]).toBe(2);
    expect(current.previousRanks[teamCId]).toBeDefined();
    expect(current.turnStartScores[teamCId]).toBe(0);

    // A and B switch to moderating -> retained score-only squads. C is kicked -> pruned.
    let next = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    next = handleParticipantChange(next, {
      type: "left",
      participantId: "cy",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([teamAId, teamBId]);

    // Newcomer gets a fresh Team C (reusing the retired preset id) with zero stale history.
    const joined = handleParticipantChange(next, {
      type: "joined",
      participant: DEE,
    }).state;
    const freshTeam = joined.teams.find((team) => team.memberIds.includes("dee"));
    expect(freshTeam).toBeDefined();
    expect(freshTeam?.id).toBe(teamCId);
    expect(freshTeam?.score).toBe(0);

    const board = getLeaderboard(joined);
    const freshEntry = board.entries.find((entry) => entry.id === teamCId);
    expect(freshEntry).toBeDefined();
    expect(freshEntry?.delta).toBe(0);
    expect(freshEntry?.previousRank).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Round 13 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 13 regressions", () => {
  it("R13-A: recreated squad clears stale formerTeamId and never credits/merges an old ex-member", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Turn 1 (Team A, Ada) ends scoreless; advance to Ben.
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamAId);
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    // Turn 2 (Team B, Ben) scores 1 and ends.
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(BEN), { type: "mark_got_it" }));
    current = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }).state;
    expect(current.teams.find((t) => t.id === teamBId)?.score).toBe(1);

    // Ada moderates her 0-point squad -> pruned, former link unscored.
    let next = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: false,
    });
    expect(next.teams.some((t) => t.id === teamAId)).toBe(false);
    // Ben moderates his scored squad -> retained score-only squad.
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.find((t) => t.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });

    // Eve joins -> fresh Team A reusing the retired preset id; stale link cleared.
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    next = handleParticipantChange(next, { type: "joined", participant: eve }).state;
    const freshTeam = next.teams.find((t) => t.memberIds.includes("eve"));
    expect(freshTeam?.id).toBe(teamAId);
    expect(freshTeam?.score).toBe(0);
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamId).toBeUndefined();
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamScored).toBe(false);

    // Even with a tampered stale unscored link + personal score, the recreated
    // squad must not credit the old ex-member nor stay alive after Eve leaves.
    const tampered: CharadesState = {
      ...next,
      teams: next.teams.map((team) =>
        team.id === teamAId ? { ...team, score: 1 } : team,
      ),
      roster: next.roster.map((p) =>
        p.id === "ada"
          ? { ...p, formerTeamId: teamAId, formerTeamScored: false }
          : p,
      ),
      participantScores: { ...next.participantScores, ada: 1 },
    };
    const tamperedPodium = act(ctx, tampered, actorOf(MOD_GM), { type: "gm_next" });
    expect(tamperedPodium.error).toBeUndefined();
    expect(tamperedPodium.state.phase).toBe("podium");
    const tamperedCommit = (tamperedPodium.effects ?? []).find(
      (e) => e.type === "commit_result",
    );
    if (!tamperedCommit || tamperedCommit.type !== "commit_result") {
      throw new Error("missing commit_result");
    }
    expect(
      tamperedCommit.result.standings.some((s) => s.participantId === "ada"),
    ).toBe(false);
    expect(
      tamperedCommit.result.standings.some((s) => s.participantId === "eve"),
    ).toBe(true);
    const left = handleParticipantChange(tampered, {
      type: "left",
      participantId: "eve",
    }).state;
    expect(left.teams.some((t) => t.id === teamAId)).toBe(false);

    // Finish the match on the real timeline and ensure a podium toggle does not
    // merge the old ex-member into the recreated squad.
    const finished = noError(act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }));
    expect(finished.phase).toBe("podium");
    const toggled = handleParticipantChange(finished, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["eve"]);
    const adaTeam = toggled.teams.find((t) => t.memberIds.includes("ada"));
    expect(adaTeam?.id).not.toBe(teamAId);
    expect(adaTeam?.score).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 14 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 14 regressions", () => {
  it("R14-01: Team A {ada, cy} stays retained and wins after Ada scores, leaves, and Cy moderates", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, CY, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, cy: teamAId, ben: teamBId },
    });
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "mark_got_it" }));
    expect(current.teams.find((t) => t.id === teamAId)?.score).toBe(1);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    // Ada (the scorer) leaves; Cy stays on Team A then switches to moderating.
    current = handleParticipantChange(current, {
      type: "left",
      participantId: "ada",
    }).state;
    current = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(current.roster.find((p) => p.id === "cy")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: true,
    });
    expect((current.participantScores.cy ?? 0)).toBe(0);
    const keptTeamA = current.teams.find((t) => t.id === teamAId);
    expect(keptTeamA).toMatchObject({ score: 1, memberIds: [] });
    expect(getLeaderboard(current).entries[0]).toMatchObject({ id: teamAId, score: 1 });

    // Run out the remaining scoreless turns to the podium.
    let lastEffects: TransitionResult<CharadesState>["effects"];
    while (current.phase !== "podium") {
      current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      const advance = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      current = noError(advance);
      if (current.phase === "podium") lastEffects = advance.effects;
    }
    expect(current.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    const commit = (lastEffects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    const cyRow = commit.result.standings.find((s) => s.participantId === "cy");
    expect(cyRow).toMatchObject({ teamId: teamAId, rawScore: 1, rank: 1 });
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
  });

  it("R14-02: a real 0-point competitor survives Playing -> Moderating -> Playing at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      teamCount: 2,
      turnsPerPlayer: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Turn 1 (Team A, Ada) ends scoreless; Ada moderates -> 0-pt Team A pruned.
    let current = beginTurn(ctx, state, actorOf(MOD_GM)).state;
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(current.teams.some((t) => t.id === teamAId)).toBe(false);
    expect(current.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: false,
    });

    // Finish Team B's scoreless turn to reach the podium.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = beginTurn(ctx, current, actorOf(MOD_GM)).state;
    expect(current.turnTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    const finished = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    current = noError(finished);
    expect(current.phase).toBe("podium");

    const toggled = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((t) => t.id === teamAId)).toMatchObject({
      memberIds: ["ada"],
      score: 0,
    });
    const board = getLeaderboard(toggled);
    expect(board.entries.some((e) => e.id === teamAId && e.score === 0)).toBe(true);
    expect(board.secondaryEntries?.some((e) => e.id === "ada")).toBe(true);

    // Initial-only moderator stays excluded.
    const gmToggled = handleParticipantChange(toggled, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(gmToggled.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(gmToggled.playedParticipantIds).not.toContain("gm-mod");

    // Post-podium late joiner stays excluded even after flipping to Playing.
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    let late = handleParticipantChange(gmToggled, { type: "joined", participant: eve }).state;
    expect(late.roster.find((p) => p.id === "eve")?.competing).toBe(false);
    late = handleParticipantChange(late, {
      type: "gm_changed",
      participantId: "eve",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(late.roster.find((p) => p.id === "eve")?.competing).toBe(false);
    expect(late.playedParticipantIds).not.toContain("eve");
    expect(getLeaderboard(late).secondaryEntries?.some((e) => e.id === "eve")).toBe(false);
    expect(getLeaderboard(late).secondaryEntries?.some((e) => e.id === "ada")).toBe(true);
  });
});
