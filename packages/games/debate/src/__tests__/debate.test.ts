import { readFileSync } from "node:fs";
import type { ContentPackFull, ContentPackMeta, DebateTopic } from "@raucous/shared";
import { DebateTopicSchema, TEAM_PRESETS } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type { DebateAction, DebateConfig, DebateView } from "../shared/index.js";
import {
  DEBATE_GAME_ID,
  DEBATE_MANIFEST,
  DebateActionSchema,
  DebateConfigSchema,
  DEFAULT_DEBATE_CONFIG,
  debateDifficultyLabel,
} from "../shared/index.js";
import {
  DEBATE_BUILTIN_PACKS,
  DEBATE_BUILTIN_PACK_IDS,
  debateServerModule,
} from "../server/index.js";
import {
  DEBATE_JUDGING_TIMER_ID,
  DEBATE_SPEAKING_TIMER_ID,
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  projectState,
} from "../server/engine.js";
import type { DebateState } from "../server/engine.js";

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

function participant(id: string, overrides: Partial<GameParticipant> = {}): GameParticipant {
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

const SINGLE_PACK = "builtin-debate-controversial";
const SECOND_PACK = "builtin-debate-conspiracy";

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? DEBATE_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "DEBT",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<DebateConfig> = {}): DebateConfig {
  return DebateConfigSchema.parse({ ...DEFAULT_DEBATE_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<DebateConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: DebateState; config: DebateConfig } {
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
  topics: ReadonlyArray<{
    motion: string;
    difficulty?: "easy" | "medium" | "hard";
    category?: string;
    context?: string;
  }>,
): ContentPackFull<DebateTopic> {
  const items: DebateTopic[] = topics.map((topic, index) => ({
    id: `${id}-${index + 1}`,
    motion: topic.motion,
    category: topic.category ?? "Custom",
    difficulty: topic.difficulty ?? "medium",
    ...(topic.context ? { context: topic.context } : {}),
  }));
  return {
    id,
    gameId: "debate",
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

function act(ctx: GameContext, state: DebateState, actor: GameActor, action: DebateAction) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: DebateState, viewer: StateViewer): DebateView {
  return projectState(state, viewer);
}

function startSpeakingWithStances(
  participants: readonly GameParticipant[],
  stances: ReadonlyArray<[GameParticipant, "agree" | "disagree"]>,
  configPartial: Partial<DebateConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: DebateState } {
  const { ctx, state } = start(participants, { autoAdvanceOnAllStances: true, ...configPartial }, options);
  let current = state;
  for (const [p, stance] of stances) {
    current = noError(act(ctx, current, actorOf(p), { type: "pick_stance", stance }));
  }
  if (current.phase !== "speaking") {
    // Last pick should have auto-advanced; force advance if a disconnect timer changed config.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
  }
  return { ctx, state: current };
}

function finishSpeakerTurn(
  ctx: GameContext,
  state: DebateState,
  votes: Array<[GameParticipant, "valid" | "invalid"]> = [],
): DebateState {
  let current = state;
  if (current.phase === "speaking") {
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
  }
  if (current.phase === "judging") {
    for (const [voter, vote] of votes) {
      current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote }));
    }
    if (current.phase === "judging") {
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
  } else if (current.phase === "verdict") {
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
  }
  if (current.phase === "verdict") {
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
  }
  return current;
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("Debate manifest & schemas", () => {
  it("exposes the required manifest contract", () => {
    expect(DEBATE_MANIFEST).toEqual({
      id: "debate",
      name: "Debate",
      tagline: "Pick a side, defend your hot take, win the room",
      description:
        "Face off over spicy hot takes, conspiracy theories, career myths, and Naija debates. Defend your stance out loud while the room votes Valid or Not Buying It.",
      icon: "scale",
      accentColor: "#2F5DA8",
      minPlayers: 2,
      maxPlayers: 30,
      supportsLeaderboard: true,
      supportsTeams: true,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Pick Agree or Disagree on the hot take, then make your case out loud.",
        "The room votes Valid or Not Buying It — the majority carries the points.",
        "Top speaker or team on the leaderboard after the final round takes it.",
      ],
    });
  });

  it("re-exports the shared contract from the package root and server module", () => {
    expect(rootExports.DEBATE_GAME_ID).toBe("debate");
    expect(rootExports.DEBATE_MANIFEST).toBe(DEBATE_MANIFEST);
    expect(rootExports.DEFAULT_DEBATE_CONFIG.mode).toBe("solo");
    expect(debateServerModule.manifest).toBe(DEBATE_MANIFEST);
    expect(DEBATE_GAME_ID).toBe("debate");
  });

  it("applies documented default config values", () => {
    const parsed = DebateConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: [
        "builtin-debate-controversial",
        "builtin-debate-conspiracy",
        "builtin-debate-occupations",
        "builtin-debate-naija-pop",
      ],
      mode: "solo",
      teamCount: 2,
      roundCount: 4,
      speakDurationSec: 45,
      judgeDurationSec: 20,
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      difficultyFilter: "all",
      useRoomTeams: true,
    });
    expect(DEFAULT_DEBATE_CONFIG).toEqual(parsed);
  });

  it("rejects out-of-range config values", () => {
    expect(DebateConfigSchema.safeParse({ teamCount: 1 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ roundCount: 0 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ roundCount: 13 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ speakDurationSec: -1 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ speakDurationSec: 181 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ judgeDurationSec: 9 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ judgeDurationSec: 91 }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ difficultyFilter: "insane" }).success).toBe(false);
    expect(DebateConfigSchema.safeParse({ mode: "duo" }).success).toBe(false);
  });

  it("parses every action type and rejects malformed actions", () => {
    const actions: DebateAction[] = [
      { type: "pick_stance", stance: "agree" },
      { type: "pick_stance", stance: "disagree" },
      { type: "finish_speaking" },
      { type: "submit_verdict", vote: "valid" },
      { type: "submit_verdict", vote: "invalid" },
      { type: "gm_flip_stance", targetId: "ada" },
      { type: "gm_next" },
      { type: "gm_pause_toggle" },
      { type: "gm_skip_topic" },
    ];
    for (const action of actions) {
      expect(DebateActionSchema.parse(action)).toEqual(action);
    }
    expect(DebateActionSchema.safeParse({ type: "pick_stance", stance: "maybe" }).success).toBe(
      false,
    );
    expect(DebateActionSchema.safeParse({ type: "submit_verdict", vote: "cap" }).success).toBe(
      false,
    );
    expect(DebateActionSchema.safeParse({ type: "gm_flip_stance", targetId: "" }).success).toBe(
      false,
    );
    expect(DebateActionSchema.safeParse({ type: "shout" }).success).toBe(false);
  });

  it("labels difficulty levels", () => {
    expect(debateDifficultyLabel("easy")).toBe("Easy");
    expect(debateDifficultyLabel("medium")).toBe("Medium");
    expect(debateDifficultyLabel("hard")).toBe("Hard");
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Curated built-in decks                                                  */
/* -------------------------------------------------------------------------- */

describe("Curated built-in debate decks", () => {
  it("ships four curated decks with 45 topics each (180 total)", () => {
    expect(DEBATE_BUILTIN_PACKS).toHaveLength(4);
    expect(DEBATE_BUILTIN_PACKS.map((p) => p.id)).toEqual([...DEBATE_BUILTIN_PACK_IDS]);
    expect([...DEBATE_BUILTIN_PACK_IDS]).toEqual([
      "builtin-debate-controversial",
      "builtin-debate-conspiracy",
      "builtin-debate-occupations",
      "builtin-debate-naija-pop",
    ]);

    let total = 0;
    for (const pack of DEBATE_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("debate");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(45);
      expect(pack.itemCount).toBe(45);
      total += pack.items.length;
    }
    expect(total).toBe(180);
  });

  it("has unique ids and motions with valid payloads across all difficulties", () => {
    const seenIds = new Set<string>();
    const seenMotions = new Set<string>();
    for (const pack of DEBATE_BUILTIN_PACKS) {
      const difficulties = new Set(pack.items.map((item) => item.difficulty));
      expect(difficulties.has("easy")).toBe(true);
      expect(difficulties.has("medium")).toBe(true);
      expect(difficulties.has("hard")).toBe(true);

      for (const item of pack.items) {
        const parsed = DebateTopicSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);
        const normalized = item.motion.trim().toLowerCase();
        expect(seenMotions.has(normalized)).toBe(false);
        seenMotions.add(normalized);
        expect(item.motion.trim().length).toBeGreaterThan(0);
        expect(item.category.trim().length).toBeGreaterThan(0);
        if (item.context !== undefined) {
          expect(item.context.trim().length).toBeGreaterThan(0);
        }
      }
    }
    expect(seenIds.size).toBe(180);
    expect(seenMotions.size).toBe(180);
  });

  it("keeps every motion across all built-in decks unique, schema-valid, and fully annotated", () => {
    const seenMotionKeys = new Map<string, string>();
    const seenTopicIds = new Set<string>();

    for (const pack of DEBATE_BUILTIN_PACKS) {
      // Metadata stays in lockstep with the items array.
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(45);

      const categories = new Set(pack.items.map((item) => item.category));
      expect(categories.size).toBeGreaterThanOrEqual(4);

      pack.items.forEach((item, index) => {
        const parsed = DebateTopicSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        if (!parsed.success) return;

        const topic = parsed.data;
        expect(topic.id).toBe(`${pack.id}-${String(index + 1).padStart(2, "0")}`);
        expect(seenTopicIds.has(topic.id)).toBe(false);
        seenTopicIds.add(topic.id);

        expect(topic.motion.trim().length).toBeGreaterThan(12);
        expect(topic.category.trim().length).toBeGreaterThan(0);
        expect(topic.context?.trim().length ?? 0).toBeGreaterThan(0);

        // Normalize whitespace, case and trailing punctuation before comparing motions.
        const key = topic.motion
          .toLowerCase()
          .replace(/[\u2018\u2019]/g, "'")
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
        expect(key.length).toBeGreaterThan(0);
        const existingOwner = seenMotionKeys.get(key);
        expect(existingOwner, `Duplicate motion in ${pack.id}: "${topic.motion}"`).toBeUndefined();
        seenMotionKeys.set(key, `${pack.id}/${topic.id}`);
      });
    }

    expect(seenTopicIds.size).toBe(180);
    expect(seenMotionKeys.size).toBe(180);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Initial state, teams & topics                                           */
/* -------------------------------------------------------------------------- */

describe("createInitialState", () => {
  it("starts solo games in stance with a public motion and competing entities", () => {
    const { state } = start([ADA, BEN, CY, MOD_GM, PLAY_GM], {
      mode: "solo",
      roundCount: 3,
      packIds: [SINGLE_PACK],
    });

    expect(state.phase).toBe("stance");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(3);
    expect(state.currentTopic).not.toBeNull();
    expect(state.currentTopic?.motion.length).toBeGreaterThan(0);
    expect(state.teams).toEqual([]);
    expect(state.speakerQueue).toEqual([]);
    expect(state.currentSpeakerEntityId).toBeNull();
    expect(state.paused).toBe(false);

    const view = viewOf(state, viewerOf(ADA));
    expect(view.roundNumber).toBe(1);
    expect(view.totalRounds).toBe(3);
    expect(view.topic?.id).toBe(state.currentTopic?.id);
    expect(view.entities.map((e) => e.entityId)).toEqual(["ada", "ben", "cy", "gm-play"]);
    expect(view.entities.every((e) => e.kind === "player")).toBe(true);
    expect(view.topic?.motion).toBe(state.currentTopic?.motion);
    expect(view.myStance).toBeNull();
    expect(view.teams).toEqual([]);
    expect(view.verdict).toBeNull();
    expect(view.roundResults).toEqual([]);
    expect(view.podium).toBeNull();
  });

  it("balances teams, applies custom names and picks round-one spokespeople", () => {
    const { state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      teamCount: 2,
      packIds: [SINGLE_PACK],
    });

    expect(state.teams).toHaveLength(2);
    expect(state.teams.map((t) => t.id)).toEqual([TEAM_PRESETS[0].id, TEAM_PRESETS[1].id]);
    expect(state.teams.map((t) => t.memberIds)).toEqual([
      ["ada", "cy"],
      ["ben", "dee"],
    ]);
    expect(state.teamSpokespeople[TEAM_PRESETS[0].id]).toBe("ada");
    expect(state.teamSpokespeople[TEAM_PRESETS[1].id]).toBe("ben");

    const view = viewOf(state, viewerOf(ADA));
    expect(view.entities).toHaveLength(2);
    expect(view.entities.every((e) => e.kind === "team")).toBe(true);
    expect(view.entities[0]?.teamId).toBe(TEAM_PRESETS[0].id);
    expect(view.entities[0]?.spokespersonId).toBe("ada");
    expect(view.entities[1]?.spokespersonName).toBe("Ben");
    expect(view.teams).toHaveLength(2);
    expect(view.teams[0]?.spokespersonId).toBe("ada");
    expect(view.teams[1]?.score).toBe(0);
  });

  it("honours explicit team assignments, custom team names and drops empty teams", () => {
    const { state } = start([ADA, BEN, CY, DEE, PLAY_GM], {
      mode: "teams",
      teamCount: 3,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        cy: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
        [PLAY_GM.id]: TEAM_PRESETS[1].id,
      },
      teamNames: ["Red Rascals", "Blue Bandits", "Gold Gang"],
      packIds: [SINGLE_PACK],
    });

    expect(state.teams.map((t) => t.name)).toEqual(["Red Rascals", "Blue Bandits"]);
    expect(state.teams[1]?.memberIds).toEqual(["ben", "dee", PLAY_GM.id]);
    expect(state.teams[0]?.memberIds).toEqual(["ada", "cy"]);

    const lopsided = start([ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      teamAssignments: { ada: TEAM_PRESETS[0].id, ben: TEAM_PRESETS[0].id },
      packIds: [SINGLE_PACK],
    });
    expect(lopsided.state.teams).toHaveLength(1);
    expect(lopsided.state.teams[0]?.memberIds).toEqual(["ada", "ben"]);
  });

  it("caps team count at the number of competing participants", () => {
    const { state } = start([ADA, BEN, CY], {
      mode: "teams",
      teamCount: 4,
      packIds: [SINGLE_PACK],
    });
    expect(state.teams).toHaveLength(3);
    expect(state.teams.map((t) => t.memberIds.length)).toEqual([1, 1, 1]);
  });

  it("filters topics by difficulty when enough matching motions exist", () => {
    const { state } = start([ADA, BEN], {
      packIds: [SINGLE_PACK],
      difficultyFilter: "hard",
    });
    const allTopics = state.topicPools.flatMap((pool) => [...pool.deck, ...pool.discard]);
    expect(allTopics.length).toBeGreaterThanOrEqual(4);
    expect(state.currentTopic?.difficulty).toBe("hard");
    for (const topic of allTopics) {
      expect(topic.difficulty).toBe("hard");
    }
  });

  it("falls back to all difficulties when a filter yields fewer than four motions", () => {
    const pack = customPack("tiny", [
      { motion: "Easy One", difficulty: "easy" },
      { motion: "Easy Two", difficulty: "easy" },
      ...Array.from({ length: 6 }, (_, i) => ({
        motion: `Medium ${i + 1}`,
        difficulty: "medium" as const,
      })),
    ]);
    const { state } = start(
      [ADA, BEN],
      { packIds: ["tiny"], difficultyFilter: "easy" },
      { packs: [pack] },
    );
    const allTopics = [
      ...(state.currentTopic ? [state.currentTopic] : []),
      ...state.topicPools.flatMap((pool) => [...pool.deck, ...pool.discard]),
    ];
    expect(allTopics).toHaveLength(8);
    expect(allTopics.some((t) => t.difficulty === "medium")).toBe(true);
  });

  it("falls back to the provider's first debate pack, then to the first built-in pack", () => {
    const custom = customPack("custom-deck", [
      { motion: "Alpha motion", category: "Letters" },
      { motion: "Beta motion", category: "Letters" },
    ]);
    const withProvider = start(
      [ADA, BEN],
      { packIds: ["does-not-exist"] },
      { packs: [custom] },
    );
    expect(withProvider.state.packTitles).toEqual(["Pack custom-deck"]);
    expect(withProvider.state.currentTopic?.motion).toMatch(/Alpha|Beta/);

    const noPacks = start([ADA, BEN], { packIds: ["does-not-exist"] }, { packs: [] });
    expect(noPacks.state.packTitles).toEqual([DEBATE_BUILTIN_PACKS[0]?.title]);
    expect(noPacks.state.currentTopic?.id.startsWith(SINGLE_PACK)).toBe(true);
  });

  it("shuffles deterministically with the injected RNG and alternates decks round-robin", () => {
    const a = start([ADA, BEN], { packIds: [SINGLE_PACK, SECOND_PACK] }, { random: seededRandom(7) });
    const b = start([ADA, BEN], { packIds: [SINGLE_PACK, SECOND_PACK] }, { random: seededRandom(7) });
    expect(a.state.currentTopic?.id).toBe(b.state.currentTopic?.id);
    expect(a.state.currentTopic?.id.startsWith(SINGLE_PACK)).toBe(true);

    const skipped = noError(
      act(a.ctx, a.state, actorOf(MOD_GM), { type: "gm_skip_topic" }),
    );
    expect(skipped.currentTopic?.id.startsWith(SECOND_PACK)).toBe(true);
    expect(skipped.roundIndex).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Stance phase & secret lock-in projection                                */
/* -------------------------------------------------------------------------- */

describe("stance phase & lock-in privacy", () => {
  it("hides other stances until phase advances, but moderating GMs see live picks", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM, PLAY_GM], {
      mode: "solo",
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });

    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));

    const adaView = viewOf(current, viewerOf(ADA));
    expect(adaView.myStance).toBe("agree");
    expect(adaView.lockedEntityIds).toEqual(["ada"]);
    expect(adaView.lockedCount).toBe(1);
    expect(adaView.totalEntities).toBe(4);
    expect(adaView.allStancesLocked).toBe(false);
    expect(adaView.entities.find((e) => e.entityId === "ada")?.stance).toBe("agree");
    expect(adaView.entities.find((e) => e.entityId === "ben")?.stance).toBeNull();
    expect(adaView.moderatorStances).toBeNull();

    const benView = viewOf(current, viewerOf(BEN));
    expect(benView.myStance).toBeNull();
    expect(benView.entities.every((e) => e.stance === null)).toBe(true);
    expect(benView.lockedEntityIds).toEqual(["ada"]);

    const playingGmView = viewOf(current, viewerOf(PLAY_GM));
    expect(playingGmView.entities.every((e) => e.stance === null)).toBe(true);
    expect(playingGmView.moderatorStances).toBeNull();

    const stageView = viewOf(current, STAGE_VIEWER);
    expect(stageView.entities.every((e) => e.stance === null)).toBe(true);
    expect(stageView.myStance).toBeNull();
    expect(stageView.moderatorStances).toBeNull();

    const modView = viewOf(current, viewerOf(MOD_GM));
    expect(modView.moderatorStances).not.toBeNull();
    expect(modView.moderatorStances?.find((p) => p.entityId === "ada")?.stance).toBe("agree");
    expect(modView.moderatorStances?.find((p) => p.entityId === "ben")?.stance).toBeNull();
    expect(JSON.stringify(benView)).not.toContain('"stance":"agree"');
    expect(JSON.stringify(stageView)).not.toContain('"stance":"agree"');
  });

  it("lets players switch stances until speeches begin", () => {
    const { ctx, state } = start([ADA, BEN, CY], {
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    expect(current.stances["ada"]).toBe("disagree");

    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("stance");

    const started = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(started.phase).toBe("speaking");

    const late = act(ctx, started, actorOf(ADA), { type: "pick_stance", stance: "agree" });
    expect(late.error).toBeTruthy();
  });

  it("auto-advances to speaking when the last connected side locks in", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllStances: true,
      speakDurationSec: 45,
      packIds: [SINGLE_PACK],
    });

    const first = act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" });
    expect(first.error).toBeUndefined();
    expect(first.state.phase).toBe("stance");
    expect(first.effects).toBeUndefined();

    const second = act(ctx, first.state, actorOf(BEN), { type: "pick_stance", stance: "disagree" });
    expect(second.error).toBeUndefined();
    expect(second.state.phase).toBe("speaking");
    expect(second.state.speakerQueue).toHaveLength(2);
    expect(second.effects).toContainEqual({
      type: "schedule_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
      durationMs: 45000,
      label: "Speaking timer",
    });
    expect(second.effects).toContainEqual({ type: "cue_sound", cue: "turn_start" });
  });

  it("defaults missing stances to balance sides when the GM starts speeches", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    expect(current.phase).toBe("speaking");
    expect(current.speakerQueue).toHaveLength(4);
    const stances = Object.values(current.stances);
    expect(stances).toHaveLength(4);
    expect(stances.filter((s) => s === "agree")).toHaveLength(2);
    expect(stances.filter((s) => s === "disagree")).toHaveLength(2);
  });

  it("rejects stance picks from non-competing participants and outside stance phase", () => {
    const { ctx, state } = start([ADA, BEN, MOD_GM], { packIds: [SINGLE_PACK] });
    expect(act(ctx, state, actorOf(MOD_GM), { type: "pick_stance", stance: "agree" }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(ADA), { type: "finish_speaking" }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(BEN), { type: "submit_verdict", vote: "valid" }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(BEN), { type: "gm_flip_stance", targetId: "ada" }).error).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Speaker queue & speaking phase                                          */
/* -------------------------------------------------------------------------- */

describe("speaker queue & speaking phase", () => {
  it("interleaves Agree and Disagree speakers back and forth", () => {
    const { state } = startSpeakingWithStances(
      [ADA, BEN, CY, DEE],
      [
        [ADA, "agree"],
        [BEN, "agree"],
        [CY, "disagree"],
        [DEE, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    expect(state.phase).toBe("speaking");
    expect(state.speakerQueue).toHaveLength(4);
    const queueStances = state.speakerQueue.map((id) => state.stances[id]);
    expect(queueStances).toEqual(["agree", "disagree", "agree", "disagree"]);
    expect(state.speakerQueue.slice(0, 6).every((id) => ["ada", "ben", "cy", "dee"].includes(id))).toBe(true);
    expect(new Set(state.speakerQueue)).toEqual(new Set(["ada", "ben", "cy", "dee"]));

    const view = viewOf(state, viewerOf(ADA));
    expect(view.speakerQueue.map((entry) => entry.stance)).toEqual([
      "agree",
      "disagree",
      "agree",
      "disagree",
    ]);
    expect(view.speakerQueue[0]?.status).toBe("speaking");
    expect(view.speakerQueue[1]?.status).toBe("pending");
    expect(view.currentSpeaker?.entityId).toBe(state.speakerQueue[0]);
  });

  it("keeps alternating until the shorter side runs out", () => {
    const { state } = startSpeakingWithStances(
      [ADA, BEN, CY, DEE],
      [
        [ADA, "agree"],
        [BEN, "agree"],
        [CY, "agree"],
        [DEE, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const queueStances = state.speakerQueue.map((id) => state.stances[id]);
    expect(queueStances[0]).toBe("agree");
    expect(queueStances[1]).toBe("disagree");
    expect(queueStances.slice(2)).toEqual(["agree", "agree"]);
  });

  it("schedules no speaking timer when speakDurationSec is 0", () => {
    const { ctx, state } = start([ADA, BEN], {
      speakDurationSec: 0,
      autoAdvanceOnAllStances: true,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    const result = act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" });
    current = noError(result);
    expect(current.phase).toBe("speaking");
    expect(result.effects?.some((e) => e.type === "schedule_timer")).toBe(false);
    expect(result.effects).toContainEqual({ type: "cue_sound", cue: "turn_start" });

    const paused = act(ctx, current, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeTruthy();
  });

  it("lets only the active speaker or a GM end a solo speech", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId;
    if (!speakerId) throw new Error("missing speaker");
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId);
    if (!speaker) throw new Error("missing speaker fixture");
    const other = [ADA, BEN, CY].find((p) => p.id !== speakerId);
    if (!other) throw new Error("missing other fixture");

    expect(act(ctx, state, actorOf(other), { type: "finish_speaking" }).error).toBeTruthy();

    const bySpeaker = act(ctx, state, actorOf(speaker), { type: "finish_speaking" });
    expect(bySpeaker.error).toBeUndefined();
    expect(bySpeaker.state.phase).toBe("judging");
    expect(bySpeaker.effects).toContainEqual({
      type: "clear_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
    });
    expect(bySpeaker.effects).toContainEqual({
      type: "schedule_timer",
      timerId: DEBATE_JUDGING_TIMER_ID,
      durationMs: 20000,
      label: "Judging timer",
    });

    // A GM can also cut any speech short.
    const byGm = act(ctx, state, actorOf(MOD_GM), { type: "finish_speaking" });
    expect(byGm.error).toBeUndefined();
    expect(byGm.state.phase).toBe("judging");
  });

  it("lets any member of the speaking team end a team speech", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");

    const speakingTeam = current.teams.find((t) => t.id === current.currentSpeakerEntityId);
    if (!speakingTeam) throw new Error("missing speaking team");
    const teammateId = speakingTeam.memberIds.find((id) => id !== current.teamSpokespeople[speakingTeam.id]);
    if (!teammateId) throw new Error("missing teammate");
    const teammate = [ADA, BEN, CY, DEE].find((p) => p.id === teammateId)!;
    const opponent = [ADA, BEN, CY, DEE].find((p) => !speakingTeam.memberIds.includes(p.id))!;

    expect(act(ctx, current, actorOf(opponent), { type: "finish_speaking" }).error).toBeTruthy();
    const finished = act(ctx, current, actorOf(teammate), { type: "finish_speaking" });
    expect(finished.error).toBeUndefined();
    expect(finished.state.phase).toBe("judging");
  });

  it("transitions speaking -> judging on the speaking timer and ignores unknown timers", () => {
    const { state } = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const expired = handleTimer(state, DEBATE_SPEAKING_TIMER_ID);
    expect(expired.state.phase).toBe("judging");
    expect(expired.effects).toContainEqual({
      type: "schedule_timer",
      timerId: DEBATE_JUDGING_TIMER_ID,
      durationMs: 20000,
      label: "Judging timer",
    });
    expect(expired.effects).toContainEqual({
      type: "clear_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
    });

    expect(handleTimer(state, "nope").state).toBe(state);
    expect(handleTimer(expired.state, DEBATE_SPEAKING_TIMER_ID).state).toBe(expired.state);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Judging, privacy & verdict scoring                                      */
/* -------------------------------------------------------------------------- */

describe("judging & verdict scoring", () => {
  function twoPlayerJudging() {
    const base = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = base.state.currentSpeakerEntityId;
    if (!speakerId) throw new Error("missing speaker");
    const speaker = speakerId === "ada" ? ADA : BEN;
    const voter = speaker.id === "ada" ? BEN : ADA;
    const judging = noError(act(base.ctx, base.state, actorOf(speaker), { type: "finish_speaking" }));
    return { ctx: base.ctx, speaker, voter, judging };
  }

  it("rejects self-votes, duplicates, ineligible voters and out-of-phase votes", () => {
    const { ctx, speaker, voter, judging } = twoPlayerJudging();
    expect(judging.phase).toBe("judging");

    const selfVote = act(ctx, judging, actorOf(speaker), { type: "submit_verdict", vote: "valid" });
    expect(selfVote.error).toMatch(/cannot judge your own/i);
    expect(selfVote.state).toBe(judging);

    const nonCompeting = act(ctx, judging, actorOf(MOD_GM), {
      type: "submit_verdict",
      vote: "valid",
    });
    expect(nonCompeting.error).toBeTruthy();

    // With auto-advance off, a duplicate vote is rejected cleanly.
    const autoOff = start(
      [ADA, BEN],
      { autoAdvanceOnAllJudged: false, packIds: [SINGLE_PACK] },
    );
    let state = noError(act(autoOff.ctx, autoOff.state, actorOf(MOD_GM), { type: "gm_next" }));
    state = noError(act(autoOff.ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    expect(state.phase).toBe("judging");
    // Derive the eligible voter from this game's own random speaker assignment.
    const autoSpeakerId = state.currentSpeakerEntityId;
    expect(autoSpeakerId).toBeTruthy();
    const autoVoter = autoSpeakerId === ADA.id ? BEN : ADA;
    const first = noError(
      act(autoOff.ctx, state, actorOf(autoVoter), { type: "submit_verdict", vote: "valid" }),
    );
    const duplicate = act(autoOff.ctx, first, actorOf(autoVoter), {
      type: "submit_verdict",
      vote: "invalid",
    });
    expect(duplicate.error).toMatch(/already voted/i);
    expect(duplicate.state).toBe(first);
  });

  it("hides voter choices during judging from players, playing GMs and stage, but not moderating GMs", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM, PLAY_GM], {
      autoAdvanceOnAllJudged: false,
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    // Use GM to start: Ada agrees, Ben disagrees, Cy agrees, PlayGM disagrees -> balanced
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(PLAY_GM), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    expect(current.phase).toBe("judging");

    const speakerId = current.currentSpeakerEntityId!;
    const voter = [ADA, BEN, CY, PLAY_GM].find((p) => p.id !== speakerId)!;
    current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));

    const voterView = viewOf(current, viewerOf(voter));
    expect(voterView.myVote).toBe("valid");
    expect(voterView.votedParticipantIds).toEqual([voter.id]);
    expect(voterView.moderatorTally).toBeNull();
    expect(voterView.verdict).toBeNull();
    expect(voterView.roundResults).toEqual([]);
    expect(voterView.canVote).toBe(false);

    const speakerView = viewOf(current, viewerOf(
      [ADA, BEN, CY, PLAY_GM].find((p) => p.id === speakerId)!,
    ));
    expect(speakerView.myVote).toBeNull();
    expect(speakerView.moderatorTally).toBeNull();
    expect(speakerView.isOnActiveSide).toBe(true);

    const stageView = viewOf(current, STAGE_VIEWER);
    expect(stageView.moderatorTally).toBeNull();
    expect(stageView.myVote).toBeNull();
    expect(stageView.votedParticipantIds).toEqual([voter.id]);
    expect(stageView.verdict).toBeNull();
    expect(JSON.stringify(stageView)).not.toMatch(/"validCount"|"validPercent"|"vote":"valid"/);
    expect(JSON.stringify(speakerView)).not.toMatch(/"vote":"valid"/);

    const modView = viewOf(current, viewerOf(MOD_GM));
    expect(modView.moderatorTally).not.toBeNull();
    expect(modView.moderatorTally?.validCount).toBe(1);
    expect(modView.moderatorTally?.invalidCount).toBe(0);
    expect(modView.moderatorTally?.votes).toEqual([
      { voterId: voter.id, voterNickname: voter.nickname, vote: "valid" },
    ]);

    // Playing GM who is not a moderating GM never sees the live tally.
    const playGmNonSpeaker = [PLAY_GM].find((p) => p.id !== speakerId) ?? null;
    if (playGmNonSpeaker) {
      expect(viewOf(current, viewerOf(playGmNonSpeaker)).moderatorTally).toBeNull();
    }
  });

  it("awards 1,200 for a unanimous mic-drop and reveals the voter breakdown", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);

    let current = noError(act(ctx, state, actorOf(speaker), { type: "finish_speaking" }));
    for (const voter of voters) {
      current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    }
    expect(current.phase).toBe("verdict");

    const verdict = current.roundResults[0];
    expect(verdict).toMatchObject({
      entityId: speakerId,
      stance: "agree",
      validCount: 2,
      invalidCount: 0,
      totalVotes: 2,
      validPercent: 100,
      passed: true,
      unanimous: true,
      pointsAwarded: 1200,
    });
    expect(current.entityScores[speakerId]).toBe(1200);
    expect(current.participantScores[speakerId]).toBe(1200);
    expect(current.allResults).toHaveLength(1);

    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(MOD_GM), STAGE_VIEWER]) {
      const view = viewOf(current, viewer);
      expect(view.phase).toBe("verdict");
      expect(view.verdict).not.toBeNull();
      expect(view.verdict?.validCount).toBe(2);
      expect(view.verdict?.unanimous).toBe(true);
      expect(view.verdict?.voters).toHaveLength(2);
      expect(view.verdict?.voters.map((v) => v.voterId).sort()).toEqual(voters.map((v) => v.id).sort());
      expect(view.verdict?.voters.every((v) => v.vote === "valid")).toBe(true);
    }
  });

  it("rejects a 50/50 tied jury vote: no VALID ARGUMENT and no +100 bonus (500 pts)", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);

    let current = noError(act(ctx, state, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
    const final = act(ctx, current, actorOf(voters[1]!), {
      type: "submit_verdict",
      vote: "invalid",
    });
    expect(final.error).toBeUndefined();
    current = final.state;
    expect(current.phase).toBe("verdict");
    expect(current.roundResults[0]).toMatchObject({
      validCount: 1,
      invalidCount: 1,
      totalVotes: 2,
      validPercent: 50,
      passed: false,
      unanimous: false,
      pointsAwarded: 500,
    });
    // Strict majority required: a tie never stamps VALID ARGUMENT or pays the bonus.
    const verdictView = viewOf(current, STAGE_VIEWER).verdict;
    expect(verdictView?.passed).toBe(false);
    expect(verdictView?.pointsAwarded).toBe(500);
    expect(final.effects).toContainEqual({ type: "cue_sound", cue: "wrong" });
  });

  it("regression: an explicit 1-1 tie fails the majority rule and pays 500 pts without bonus", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);
    let current = noError(act(ctx, state, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
    const tied = noError(
      act(ctx, current, actorOf(voters[1]!), { type: "submit_verdict", vote: "invalid" }),
    );
    const result = tied.roundResults[0];
    expect(result?.validCount).toBe(1);
    expect(result?.invalidCount).toBe(1);
    expect(result?.passed).toBe(false);
    expect(result?.unanimous).toBe(false);
    expect(result?.pointsAwarded).toBe(500);
    expect(tied.invalidVotesByParticipant[voters[1]!.id]).toBe(1);
  });

  it("scores 2 of 3 valid as proportional 767 pts and all-invalid as 0 with a wrong cue", () => {
    const base = startSpeakingWithStances(
      [ADA, BEN, CY, DEE],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
        [DEE, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = base.state.currentSpeakerEntityId!;
    const speaker = [ADA, BEN, CY, DEE].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY, DEE].filter((p) => p.id !== speakerId);
    let current = noError(act(base.ctx, base.state, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(base.ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
    current = noError(act(base.ctx, current, actorOf(voters[1]!), { type: "submit_verdict", vote: "valid" }));
    const final = act(base.ctx, current, actorOf(voters[2]!), {
      type: "submit_verdict",
      vote: "invalid",
    });
    current = noError(final);
    expect(current.roundResults[0]).toMatchObject({
      validCount: 2,
      invalidCount: 1,
      totalVotes: 3,
      validPercent: 67,
      passed: true,
      unanimous: false,
      pointsAwarded: 767,
    });
    expect(current.invalidVotesByParticipant[voters[2]!.id]).toBe(1);

    const badBase = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const badSpeakerId = badBase.state.currentSpeakerEntityId!;
    const badSpeaker = [ADA, BEN, CY].find((p) => p.id === badSpeakerId)!;
    const badVoters = [ADA, BEN, CY].filter((p) => p.id !== badSpeakerId);
    let bad = noError(
      act(badBase.ctx, badBase.state, actorOf(badSpeaker), { type: "finish_speaking" }),
    );
    bad = noError(act(badBase.ctx, bad, actorOf(badVoters[0]!), { type: "submit_verdict", vote: "invalid" }));
    const badFinal = act(badBase.ctx, bad, actorOf(badVoters[1]!), {
      type: "submit_verdict",
      vote: "invalid",
    });
    expect(badFinal.state.phase).toBe("verdict");
    expect(badFinal.state.roundResults[0]).toMatchObject({
      validCount: 0,
      invalidCount: 2,
      totalVotes: 2,
      validPercent: 0,
      passed: false,
      unanimous: false,
      pointsAwarded: 0,
    });
    expect(badFinal.effects).toContainEqual({ type: "cue_sound", cue: "wrong" });
  });

  it("gives a single valid voter 1,100 pts (no unanimous bonus) and zero votes 0 pts", () => {
    const single = twoPlayerJudging();
    const voted = noError(
      act(single.ctx, single.judging, actorOf(single.voter), {
        type: "submit_verdict",
        vote: "valid",
      }),
    );
    expect(voted.phase).toBe("verdict");
    expect(voted.roundResults[0]).toMatchObject({
      validCount: 1,
      invalidCount: 0,
      totalVotes: 1,
      validPercent: 100,
      passed: true,
      unanimous: false,
      pointsAwarded: 1100,
    });

    const empty = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    let current = noError(act(empty.ctx, empty.state, actorOf(MOD_GM), { type: "finish_speaking" }));
    const closed = act(empty.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    current = noError(closed);
    expect(current.phase).toBe("verdict");
    expect(current.roundResults[0]).toMatchObject({
      validCount: 0,
      invalidCount: 0,
      totalVotes: 0,
      validPercent: 0,
      passed: false,
      unanimous: false,
      pointsAwarded: 0,
    });
    expect(closed.effects).toContainEqual({ type: "cue_sound", cue: "wrong" });
  });

  it("stays in judging when auto-advance is off until the GM or timer reveals the verdict", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllJudged: false,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("judging");
    const speakerId = current.currentSpeakerEntityId!;
    const voter = speakerId === "ada" ? BEN : ADA;
    current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("judging");
    expect(current.currentVotes[voter.id]).toBe("valid");

    const closed = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(closed.error).toBeUndefined();
    expect(closed.state.phase).toBe("verdict");
    expect(closed.state.roundResults[0]?.pointsAwarded).toBe(1100);
  });

  it("rejects verdicts and hides canVote while judging is paused", () => {
    const base = twoPlayerJudging();
    const paused = noError(act(base.ctx, base.judging, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    const voter = base.judging.currentSpeakerEntityId === "ada" ? BEN : ADA;
    expect(viewOf(paused, viewerOf(voter)).canVote).toBe(false);
    const rejected = act(base.ctx, paused, actorOf(voter), { type: "submit_verdict", vote: "valid" });
    expect(rejected.error).toBeTruthy();
    expect(rejected.state).toBe(paused);
    const resumed = noError(act(base.ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(viewOf(resumed, viewerOf(voter)).canVote).toBe(true);
    const accepted = noError(
      act(base.ctx, resumed, actorOf(voter), { type: "submit_verdict", vote: "valid" }),
    );
    expect(accepted.currentVotes[voter.id]).toBe("valid");
  });

  it("closes judging on the judging timer and respects pause", () => {
    const base = twoPlayerJudging();
    const paused = act(base.ctx, base.judging, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: DEBATE_JUDGING_TIMER_ID },
    ]);
    expect(handleTimer(paused.state, DEBATE_JUDGING_TIMER_ID).state).toBe(paused.state);

    const expired = handleTimer(base.judging, DEBATE_JUDGING_TIMER_ID);
    expect(expired.state.phase).toBe("verdict");
    expect(expired.effects).toContainEqual({
      type: "clear_timer",
      timerId: DEBATE_JUDGING_TIMER_ID,
    });

    const nonGm = act(base.ctx, base.judging, actorOf(base.voter), { type: "gm_pause_toggle" });
    expect(nonGm.error).toBeTruthy();
    const resumed = act(base.ctx, paused.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: DEBATE_JUDGING_TIMER_ID },
    ]);
  });

  it("does not auto-close judging while paused and closes on resume once every connected voter voted (R4-01)", () => {
    const players = [ADA, BEN, CY];
    const base = startSpeakingWithStances(
      players,
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = base.state.currentSpeakerEntityId;
    if (!speakerId) throw new Error("missing speaker");
    const speaker = players.find((p) => p.id === speakerId)!;
    const voters = players.filter((p) => p.id !== speakerId);
    let current = noError(
      act(base.ctx, base.state, actorOf(speaker), { type: "finish_speaking" }),
    );
    expect(current.phase).toBe("judging");

    current = noError(
      act(base.ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }),
    );
    expect(current.phase).toBe("judging");

    const paused = noError(act(base.ctx, current, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(paused.paused).toBe(true);

    // The remaining voter drops while paused — every connected voter has voted,
    // but judging must stay open while paused.
    const afterDisconnect = handleParticipantChange(base.ctx, paused, {
      type: "disconnected",
      participantId: voters[1]!.id,
    }).state;
    expect(afterDisconnect.phase).toBe("judging");
    expect(afterDisconnect.paused).toBe(true);

    // Resuming honours autoAdvanceOnAllJudged right away.
    const resumed = act(base.ctx, afterDisconnect, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.phase).toBe("verdict");
    expect(resumed.state.roundResults[0]?.validCount).toBe(1);
    expect(resumed.effects).toContainEqual({
      type: "clear_timer",
      timerId: DEBATE_JUDGING_TIMER_ID,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Teams mode: shared sides, voters, scoring & spokesperson rotation       */
/* -------------------------------------------------------------------------- */

describe("teams mode", () => {
  it("shares a team stance across members and rotates spokespeople each round", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 2,
      packIds: [SINGLE_PACK],
    });

    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    const cyView = viewOf(current, viewerOf(CY));
    expect(cyView.myEntityId).toBe(TEAM_PRESETS[0].id);
    expect(cyView.myStance).toBe("agree");
    expect(cyView.entities.find((e) => e.entityId === TEAM_PRESETS[0].id)?.stance).toBe("agree");
    expect(cyView.entities.find((e) => e.entityId === TEAM_PRESETS[1].id)?.stance).toBeNull();

    // A teammate can switch the shared team stance.
    current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "disagree" }));
    expect(current.stances[TEAM_PRESETS[0].id]).toBe("disagree");

    // Restore agree and have the other team pick disagree.
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    expect(current.speakerQueue).toHaveLength(2);
    expect(current.speakerQueue.map((id) => current.stances[id])).toEqual(["agree", "disagree"]);

    // Round 1: finish both speakers with no votes -> round_summary.
    current = finishSpeakerTurn(ctx, current);
    expect(current.phase).toBe("speaking");
    current = finishSpeakerTurn(ctx, current);
    expect(current.phase).toBe("round_summary");

    // Advance to round 2: spokespeople rotate to the next team member.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("stance");
    expect(current.roundIndex).toBe(1);
    expect(current.teamSpokespeople[TEAM_PRESETS[0].id]).toBe("cy");
    expect(current.teamSpokespeople[TEAM_PRESETS[1].id]).toBe("dee");
  });

  it("only lets the opposing team judge and awards points to the team plus spokesperson MVP", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      roundCount: 2,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");

    const speakingTeamId = current.currentSpeakerEntityId!;
    const speakingTeam = current.teams.find((t) => t.id === speakingTeamId)!;
    const opposingTeam = current.teams.find((t) => t.id !== speakingTeamId)!;
    const teammate = [ADA, BEN, CY, DEE].find((p) => speakingTeam.memberIds.includes(p.id))!;
    const [opp1, opp2] = opposingTeam.memberIds.map(
      (id) => [ADA, BEN, CY, DEE].find((p) => p.id === id)!,
    );
    if (!opp1 || !opp2) throw new Error("missing opposing members");

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    expect(current.phase).toBe("judging");
    const view = viewOf(current, viewerOf(ADA));
    expect(view.eligibleVoterIds.sort()).toEqual([...opposingTeam.memberIds].sort());

    const selfJudge = act(ctx, current, actorOf(teammate), {
      type: "submit_verdict",
      vote: "valid",
    });
    expect(selfJudge.error).toMatch(/own team/i);

    current = noError(act(ctx, current, actorOf(opp1), { type: "submit_verdict", vote: "valid" }));
    current = noError(act(ctx, current, actorOf(opp2), { type: "submit_verdict", vote: "invalid" }));
    expect(current.phase).toBe("verdict");
    expect(current.roundResults[0]).toMatchObject({
      entityId: speakingTeamId,
      validCount: 1,
      invalidCount: 1,
      validPercent: 50,
      passed: false,
      unanimous: false,
      pointsAwarded: 500,
    });

    const speakerId = current.roundResults[0]?.speakerParticipantId;
    expect(speakerId).toBe("ada");
    expect(current.entityScores[speakingTeamId]).toBe(500);
    expect(current.participantScores["ada"]).toBe(500);
    expect(current.teams.find((t) => t.id === speakingTeamId)?.score).toBe(500);

    const leaderboard = getLeaderboard(current);
    expect(leaderboard.mode).toBe("team");
    expect(leaderboard.unit).toBe("pts");
    expect(leaderboard.title).toBe("Team Standings");
    expect(leaderboard.entries[0]).toMatchObject({
      id: speakingTeamId,
      score: 500,
      rank: 1,
      teamId: speakingTeamId,
    });
    expect(leaderboard.secondaryTitle).toBe("Top Debaters");
    expect(leaderboard.secondaryEntries?.[0]).toMatchObject({
      id: "ada",
      score: 500,
      badge: "MVP",
    });
  });

  it("keeps R1 verdict and Round MVP credited to the original speaker after a playing GM switches to moderating", () => {
    const { ctx, state } = start([PLAY_GM, ADA, BEN, CY], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: {
        "gm-play": TEAM_PRESETS[0]!.id,
        ada: TEAM_PRESETS[0]!.id,
        ben: TEAM_PRESETS[1]!.id,
        cy: TEAM_PRESETS[1]!.id,
      },
    });
    let current = noError(act(ctx, state, actorOf(PLAY_GM), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");
    expect(current.currentSpeakerEntityId).toBe(TEAM_PRESETS[0]!.id);
    expect(current.teamSpokespeople[TEAM_PRESETS[0]!.id]).toBe("gm-play");

    // Playing GM speaks in R1 and both opposing voters mark Valid -> 1200 pts.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    expect(current.phase).toBe("judging");
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_verdict", vote: "valid" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");
    expect(current.roundResults[0]).toMatchObject({
      entityId: TEAM_PRESETS[0]!.id,
      speakerParticipantId: "gm-play",
      pointsAwarded: 1200,
    });

    // Mid-recap the playing GM switches to Moderating. The live spokesperson
    // pointer rotates to their teammate, but the stored speaker must win.
    const switched = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    });
    current = switched.state;
    expect(current.phase).toBe("verdict");
    expect(current.teamSpokespeople[TEAM_PRESETS[0]!.id]).toBe("ada");

    const verdictView = viewOf(current, STAGE_VIEWER);
    expect(verdictView.verdict).toMatchObject({
      entityId: TEAM_PRESETS[0]!.id,
      speakerParticipantId: "gm-play",
      speakerNickname: "PlayGM",
      avatarColor: "pine",
      avatarIcon: "op_drift",
      pointsAwarded: 1200,
    });
    expect(verdictView.roundResults[0]).toMatchObject({
      speakerParticipantId: "gm-play",
      speakerNickname: "PlayGM",
    });

    // Second speaker (team1) speaks and gets no votes -> round_summary.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    current = finishSpeakerTurn(ctx, current, [[ADA, "invalid"]]);
    expect(current.phase).toBe("round_summary");

    const recapView = viewOf(current, STAGE_VIEWER);
    expect(recapView.roundResults[0]).toMatchObject({
      speakerParticipantId: "gm-play",
      speakerNickname: "PlayGM",
      avatarColor: "pine",
    });
    expect(recapView.roundMvp).toMatchObject({
      entityId: TEAM_PRESETS[0]!.id,
      speakerNickname: "PlayGM",
      points: 1200,
    });
  });

  it("commits every team member at their team's rank and score on the podium", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: true,
      roundCount: 1,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    // Speaker 1: team0 (Ada) — opposing team Ben + Dee both vote Valid -> 1200.
    current = finishSpeakerTurn(ctx, current, [
      [BEN, "valid"],
      [DEE, "valid"],
    ]);
    expect(current.phase).toBe("speaking");

    // Speaker 2: team1 (Ben) — opposing team Ada + Cy vote invalid -> 0.
    current = finishSpeakerTurn(ctx, current, [
      [ADA, "invalid"],
      [CY, "invalid"],
    ]);
    expect(current.phase).toBe("round_summary");
    expect(current.roundMvpEntityId).toBe(TEAM_PRESETS[0].id);
    expect(current.roundMvpPoints).toBe(1200);

    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    current = noError(podiumResult);
    expect(current.phase).toBe("podium");
    expect(isFinished(current)).toBe(true);
    expect(podiumResult.effects).toContainEqual({ type: "clear_all_timers" });
    expect(podiumResult.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });
    const commit = podiumResult.effects?.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("debate");
      expect(commit.result.standings).toHaveLength(4);
      const first = commit.result.standings.filter((s) => s.rank === 1);
      expect(first.map((s) => s.participantId).sort()).toEqual(["ada", "cy"]);
      for (const row of first) {
        expect(row.rawScore).toBe(1200);
        expect(row.teamId).toBe(TEAM_PRESETS[0].id);
        expect(row.teamName).toBe(TEAM_PRESETS[0].name);
      }
      const second = commit.result.standings.filter((s) => s.rank === 2);
      expect(second.map((s) => s.participantId).sort()).toEqual(["ben", "dee"]);
      for (const row of second) {
        expect(row.rawScore).toBe(0);
        expect(row.teamId).toBe(TEAM_PRESETS[1].id);
      }
      expect(commit.result.summary).toContain(TEAM_PRESETS[0].name);
      expect(commit.result.highlights?.map((h) => h.label)).toEqual(
        expect.arrayContaining(["Most Persuasive", "Unanimous Mic-Drops", "Toughest Critic"]),
      );
    }

    const view = viewOf(current, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    expect(view.topic).toBeNull();
    expect(view.roomSplit).toMatchObject({ agreeCount: 1, disagreeCount: 1, total: 2 });
    const leaderboard = getLeaderboard(current);
    expect(leaderboard.entries[0]?.label).toBe(TEAM_PRESETS[0].name);
    expect(leaderboard.secondaryTitle).toBe("Top Debaters");

    const repeat = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* 8. GM controls: flip, skip topic, pause                                    */
/* -------------------------------------------------------------------------- */

describe("GM controls", () => {
  it("flips a stance to Devil's Advocate during stance and rejects non-GMs / invalid targets", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "agree" }));

    expect(
      act(ctx, current, actorOf(ADA), { type: "gm_flip_stance", targetId: "ben" }).error,
    ).toBeTruthy();
    expect(
      act(ctx, current, actorOf(MOD_GM), { type: "gm_flip_stance", targetId: "ghost" }).error,
    ).toBeTruthy();

    const flipped = act(ctx, current, actorOf(MOD_GM), {
      type: "gm_flip_stance",
      targetId: "ben",
    });
    expect(flipped.error).toBeUndefined();
    expect(flipped.state.stances["ben"]).toBe("disagree");
    expect(flipped.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });

    // Flipping back restores agree.
    const flippedBack = noError(
      act(ctx, flipped.state, actorOf(MOD_GM), { type: "gm_flip_stance", targetId: "ben" }),
    );
    expect(flippedBack.stances["ben"]).toBe("agree");

    // Unpicked targets default to Devil's Advocate (disagree) when flipped.
    const unpicked = start([ADA, BEN, CY], {
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    const setDisagree = noError(
      act(unpicked.ctx, unpicked.state, actorOf(MOD_GM), {
        type: "gm_flip_stance",
        targetId: "ben",
      }),
    );
    expect(setDisagree.stances["ben"]).toBe("disagree");
  });

  it("auto-advances from stance after a GM stance flip locks the last connected side (R4-05)", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllStances: true,
      packIds: [SINGLE_PACK],
    });
    const current = noError(
      act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }),
    );
    expect(current.phase).toBe("stance");

    const flipped = act(ctx, current, actorOf(MOD_GM), {
      type: "gm_flip_stance",
      targetId: "ben",
    });
    expect(flipped.error).toBeUndefined();
    expect(flipped.state.stances["ben"]).toBe("disagree");
    expect(flipped.state.phase).toBe("speaking");
    expect(flipped.state.currentSpeakerEntityId).toBeTruthy();
    expect(flipped.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
    expect(flipped.effects).toContainEqual({ type: "cue_sound", cue: "turn_start" });
  });

  it("flips stances during speaking until a side has already been judged", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const otherEntity = state.speakerQueue[1]!;
    const flipped = noError(
      act(ctx, state, actorOf(MOD_GM), { type: "gm_flip_stance", targetId: otherEntity }),
    );
    const before = state.stances[otherEntity];
    expect(flipped.stances[otherEntity]).not.toBe(before);

    // Finish the current speaker and vote, then move on to the next speaker.
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);
    let current = noError(act(ctx, flipped, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
    current = noError(act(ctx, current, actorOf(voters[1]!), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");
    const nextSpeaker = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(nextSpeaker.phase).toBe("speaking");

    // During speaking, a side that already finished this round cannot be flipped.
    const lateFlip = act(ctx, nextSpeaker, actorOf(MOD_GM), {
      type: "gm_flip_stance",
      targetId: speakerId,
    });
    expect(lateFlip.error).toBeTruthy();
    expect(
      act(ctx, nextSpeaker, actorOf(MOD_GM), { type: "gm_flip_stance", targetId: otherEntity })
        .error,
    ).toBeUndefined();
  });

  it("skips topics during stance (clearing picks) and speaking (keeping the turn) without advancing rounds", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllStances: false,
      roundCount: 3,
      packIds: [SINGLE_PACK],
    });
    expect(
      act(ctx, state, actorOf(ADA), { type: "gm_skip_topic" }).error,
    ).toBeTruthy();

    const firstTopicId = state.currentTopic?.id;
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    const skippedStance = act(ctx, current, actorOf(MOD_GM), { type: "gm_skip_topic" });
    current = noError(skippedStance);
    expect(current.phase).toBe("stance");
    expect(current.roundIndex).toBe(0);
    expect(current.currentTopic?.id).not.toBe(firstTopicId);
    expect(current.stances).toEqual({});
    expect(skippedStance.effects).toContainEqual({ type: "cue_sound", cue: "skip" });

    // Now enter speaking and skip again mid-speech.
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    const speakingTopicId = current.currentTopic?.id;
    const speakerBefore = current.currentSpeakerEntityId;
    const queueBefore = [...current.speakerQueue];
    const skippedSpeaking = act(ctx, current, actorOf(MOD_GM), { type: "gm_skip_topic" });
    const next = noError(skippedSpeaking);
    expect(next.phase).toBe("speaking");
    expect(next.roundIndex).toBe(0);
    expect(next.currentTopic?.id).not.toBe(speakingTopicId);
    expect(next.currentSpeakerEntityId).toBe(speakerBefore);
    expect(next.speakerQueue).toEqual(queueBefore);

    // Skipping is not allowed during judging/verdict.
    const judging = noError(act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }));
    expect(judging.phase).toBe("judging");
    expect(act(ctx, judging, actorOf(MOD_GM), { type: "gm_skip_topic" }).error).toBeTruthy();
  });

  it("pauses and resumes only active speaking/judging timers", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const paused = act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: DEBATE_SPEAKING_TIMER_ID },
    ]);
    expect(handleTimer(paused.state, DEBATE_SPEAKING_TIMER_ID).state).toBe(paused.state);
    const resumed = act(ctx, paused.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: DEBATE_SPEAKING_TIMER_ID },
    ]);

    const stanceState = start([ADA, BEN], { packIds: [SINGLE_PACK] }).state;
    expect(act(ctx, stanceState, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();
  });

  it("blocks finish_speaking and canFinishSpeaking while speaking is paused (R6-01)", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId;
    if (!speakerId) throw new Error("missing speaker");
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const paused = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(paused.paused).toBe(true);

    const bySpeaker = act(ctx, paused, actorOf(speaker), { type: "finish_speaking" });
    expect(bySpeaker.error).toBe("The round is paused.");
    expect(bySpeaker.state).toBe(paused);
    const byGm = act(ctx, paused, actorOf(MOD_GM), { type: "finish_speaking" });
    expect(byGm.error).toBe("The round is paused.");
    expect(byGm.state).toBe(paused);

    expect(viewOf(paused, viewerOf(speaker)).canFinishSpeaking).toBe(false);
    expect(viewOf(paused, viewerOf(MOD_GM)).canFinishSpeaking).toBe(false);
    expect(viewOf(state, viewerOf(speaker)).canFinishSpeaking).toBe(true);
  });

  it("keeps the next speaking timer paused when a paused speaker leaves (R6-02)", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId;
    if (!speakerId) throw new Error("missing speaker");
    const paused = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(paused.paused).toBe(true);

    const left = handleParticipantChange(ctx, paused, {
      type: "left",
      participantId: speakerId,
    });
    expect(left.state.phase).toBe("speaking");
    expect(left.state.currentSpeakerEntityId).not.toBe(speakerId);
    expect(left.state.paused).toBe(true);
    const effectTypes = (left.effects ?? []).map((effect) => effect.type);
    const scheduleIdx = effectTypes.indexOf("schedule_timer");
    const pauseIdx = effectTypes.indexOf("pause_timer");
    expect(scheduleIdx).toBeGreaterThanOrEqual(0);
    expect(pauseIdx).toBeGreaterThan(scheduleIdx);
    expect(left.effects).toContainEqual({
      type: "pause_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
    });
  });

  it("ignores gm_next carrying a stale expectedPhase so double-taps never skip a phase", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    expect(state.phase).toBe("speaking");

    // A stale tap from the previous stance screen is a safe no-op.
    const stale = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "stance",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(state);
    expect(stale.state.phase).toBe("speaking");

    // Matching phase advances normally into judging.
    const judging = noError(
      act(ctx, state, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "speaking" }),
    );
    expect(judging.phase).toBe("judging");

    // A double-tap still carrying "speaking" cannot skip judging straight to verdict.
    const doubleTap = act(ctx, judging, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "speaking",
    });
    expect(doubleTap.error).toBeUndefined();
    expect(doubleTap.state).toBe(judging);
    expect(doubleTap.state.phase).toBe("judging");

    // Matching phase reveals the verdict, and the projection agrees there is another speaker.
    const verdict = noError(
      act(ctx, judging, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "judging" }),
    );
    expect(verdict.phase).toBe("verdict");
    expect(viewOf(verdict, viewerOf(MOD_GM)).hasNextSpeaker).toBe(true);

    // Advance to the final speaker in the queue and judge them.
    const lastSpeaker = noError(
      act(ctx, verdict, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "verdict" }),
    );
    expect(lastSpeaker.phase).toBe("speaking");
    const lastJudging = noError(
      act(ctx, lastSpeaker, actorOf(MOD_GM), { type: "finish_speaking" }),
    );
    expect(lastJudging.phase).toBe("judging");
    const lastVerdict = noError(
      act(ctx, lastJudging, actorOf(MOD_GM), { type: "gm_next", expectedPhase: "judging" }),
    );
    expect(lastVerdict.phase).toBe("verdict");

    // No more eligible speakers left: the CTA must reflect round_summary, not "Next Speaker".
    const finalView = viewOf(lastVerdict, viewerOf(MOD_GM));
    expect(finalView.hasNextSpeaker).toBe(false);

    const recap = noError(
      act(ctx, lastVerdict, actorOf(MOD_GM), {
        type: "gm_next",
        expectedPhase: "verdict",
      }),
    );
    expect(recap.phase).toBe("round_summary");
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Verdict progression, round summary, leaderboard & podium                */
/* -------------------------------------------------------------------------- */

describe("round progression, summaries & podium", () => {
  it("steps through speakers into round_summary with MVP, split and breakdowns", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY, DEE],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
        [DEE, "disagree"],
      ],
      { roundCount: 2, packIds: [SINGLE_PACK] },
    );
    let current = state;

    // Speaker 1: both opposing players vote Valid (unanimous, 1200).
    const speaker1 = current.currentSpeakerEntityId!;
    const voters1 = [ADA, BEN, CY, DEE].filter((p) => p.id !== speaker1);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    for (const voter of voters1) {
      current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    }
    expect(current.phase).toBe("verdict");
    expect(current.roundResults).toHaveLength(1);

    const next1 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(next1.error).toBeUndefined();
    current = next1.state;
    expect(current.phase).toBe("speaking");
    expect(current.speakerIndex).toBe(1);
    expect(current.currentSpeakerEntityId).toBe(current.speakerQueue[1]);
    expect(next1.effects).toContainEqual({
      type: "schedule_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
      durationMs: 45000,
      label: "Speaking timer",
    });
    expect(next1.effects).toContainEqual({ type: "cue_sound", cue: "turn_start" });

    // Remaining speakers get 0 votes each.
    for (let i = 1; i < 4; i += 1) {
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      // verdict -> next speaker or summary
      const advanced = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      current = noError(advanced);
    }
    expect(current.phase).toBe("round_summary");
    expect(current.roundResults).toHaveLength(4);
    expect(current.roundMvpEntityId).toBe(speaker1);
    expect(current.roundMvpPoints).toBe(1200);

    const view = viewOf(current, STAGE_VIEWER);
    expect(view.phase).toBe("round_summary");
    expect(view.roundResults).toHaveLength(4);
    expect(view.roundResults[0]?.voters).toHaveLength(3);
    expect(view.roundResults.every((r) => r.voters.length === r.totalVotes)).toBe(true);
    expect(view.roundMvp).toMatchObject({ entityId: speaker1, points: 1200 });
    expect(view.roomSplit).toEqual({
      agreeCount: 2,
      disagreeCount: 2,
      total: 4,
      agreePercent: 50,
    });
    expect(view.verdict).toBeNull();

    // Advancing to round 2 deals a fresh motion and clears stances.
    const round2 = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(round2.error).toBeUndefined();
    expect(round2.state.phase).toBe("stance");
    expect(round2.state.roundIndex).toBe(1);
    expect(round2.state.stances).toEqual({});
    expect(round2.state.roundResults).toEqual([]);
    expect(round2.state.currentTopic?.id).not.toBe(state.currentTopic?.id);
    expect(round2.state.entityScores[speaker1]).toBe(1200);
    const round2View = viewOf(round2.state, viewerOf(ADA));
    expect(round2View.roundNumber).toBe(2);
    expect(round2View.entities.find((e) => e.entityId === speaker1)?.lastDelta).toBe(0);
  });

  it("finishes solo games with ranked standings, highlights and a single commit", () => {
    const { ctx, state } = start([ADA, BEN, CY], {
      mode: "solo",
      roundCount: 2,
      autoAdvanceOnAllStances: true,
      packIds: [SINGLE_PACK],
    });
    let current = state;

    for (let round = 0; round < 2; round += 1) {
      // Round stance: alternate sides deterministically so queue contains all three.
      current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
      current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
      current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "agree" }));
      expect(current.phase).toBe("speaking");

      // Give every speaker an appropriate verdict: first speaker gets 2 valid votes (1200),
      // second gets 1 valid + 1 invalid (600), third gets 0 votes via GM.
      for (let i = 0; i < 3; i += 1) {
        const speakerId = current.currentSpeakerEntityId!;
        const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);
        current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
        if (i === 0) {
          for (const voter of voters) {
            current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
          }
        } else if (i === 1) {
          current = noError(act(ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
          current = noError(act(ctx, current, actorOf(voters[1]!), { type: "submit_verdict", vote: "invalid" }));
        } else {
          current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
        }
        expect(current.phase).toBe("verdict");
        const advanced = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
        current = noError(advanced);
      }
      expect(current.phase).toBe("round_summary");

      const leaderboardMid = getLeaderboard(current);
      expect(leaderboardMid.mode).toBe("individual");
      expect(leaderboardMid.unit).toBe("pts");
      expect(leaderboardMid.entries).toHaveLength(3);
      expect(leaderboardMid.entries[0]?.score).toBeGreaterThan(0);
      expect(leaderboardMid.entries[0]?.badge).toBe("Leading");
      expect(leaderboardMid.entries.some((e) => e.delta > 0)).toBe(true);

      const next = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      current = noError(next);
      if (round === 0) {
        expect(current.phase).toBe("stance");
      } else {
        expect(current.phase).toBe("podium");
        expect(next.effects).toContainEqual({ type: "clear_all_timers" });
        expect(next.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });
        const commit = next.effects?.find((e) => e.type === "commit_result");
        expect(commit).toBeDefined();
        if (commit && commit.type === "commit_result") {
          expect(commit.result.gameId).toBe("debate");
          expect(commit.result.standings).toHaveLength(3);
          expect(commit.result.standings.map((s) => s.rank)).toEqual([1, 2, 3]);
          expect(commit.result.highlights?.map((h) => h.label)).toEqual(
            expect.arrayContaining(["Most Persuasive", "Unanimous Mic-Drops", "Toughest Critic"]),
          );
          expect((commit.result.summary ?? "").length).toBeGreaterThan(0);
        }
      }
    }

    expect(current.phase).toBe("podium");
    expect(isFinished(current)).toBe(true);
    const podiumView = viewOf(current, STAGE_VIEWER);
    expect(podiumView.podium?.winnerLabel.length).toBeGreaterThan(0);
    expect(podiumView.podium?.highlights).toHaveLength(4);
    expect(podiumView.topic).toBeNull();
    expect(podiumView.currentSpeaker).toBeNull();
    expect(podiumView.roundResults).toEqual([]);
    expect(podiumView.verdict).toBeNull();
    expect(podiumView.roomSplit?.total).toBe(6);
    expect(getLeaderboard(current).entries[0]?.rank).toBe(1);

    // No double commits / advancing after podium.
    const repeat = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();
  });

  it("builds a solo leaderboard with individual entries, deltas and avatar details", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const speaker = speakerId === "ada" ? ADA : BEN;
    const voter = speaker.id === "ada" ? BEN : ADA;
    let current = noError(act(ctx, state, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");

    const leaderboard = getLeaderboard(current);
    expect(leaderboard.mode).toBe("individual");
    expect(leaderboard.unit).toBe("pts");
    expect(leaderboard.entries).toHaveLength(2);
    expect(leaderboard.entries[0]).toMatchObject({
      id: speaker.id,
      label: speaker.nickname,
      score: 1100,
      delta: 1100,
      rank: 1,
      badge: "Leading",
      avatarColor: speaker.avatarColor,
      avatarIcon: speaker.avatarIcon,
    });
    expect(leaderboard.entries[1]).toMatchObject({ score: 0, delta: 0, rank: 2 });
    expect(leaderboard.secondaryEntries).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Participant changes & edge cases                                       */
/* -------------------------------------------------------------------------- */

describe("participant changes", () => {
  it("recloses judging when a pending voter disconnects after everyone else voted", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const speakerId = state.currentSpeakerEntityId!;
    const speaker = [ADA, BEN, CY].find((p) => p.id === speakerId)!;
    const voters = [ADA, BEN, CY].filter((p) => p.id !== speakerId);
    let current = noError(act(ctx, state, actorOf(speaker), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voters[0]!), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("judging");

    const disconnected = handleParticipantChange(ctx, current, {
      type: "disconnected",
      participantId: voters[1]!.id,
    });
    expect(disconnected.error).toBeUndefined();
    expect(disconnected.state.phase).toBe("verdict");
    expect(disconnected.state.roundResults[0]).toMatchObject({
      validCount: 1,
      totalVotes: 1,
      pointsAwarded: 1100,
    });
    const view = viewOf(disconnected.state, STAGE_VIEWER);
    expect(view.verdict?.voters).toHaveLength(1);
  });

  it("auto-starts speeches when a disconnected player is the only one left deciding in stance", () => {
    const { ctx, state } = start([ADA, BEN, CY], {
      autoAdvanceOnAllStances: true,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("stance");

    const left = handleParticipantChange(ctx, current, { type: "left", participantId: "cy" });
    expect(left.state.phase).toBe("speaking");
    expect(left.state.speakerQueue).toHaveLength(2);
    expect(left.state.roster.some((p) => p.id === "cy")).toBe(false);
    expect(left.effects).toContainEqual({
      type: "schedule_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
      durationMs: 45000,
      label: "Speaking timer",
    });
  });

  it("keeps projected speakerQueue and currentSpeakerIndex aligned after a speaker leaves", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN, CY, DEE],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
        [CY, "agree"],
        [DEE, "disagree"],
      ],
      { packIds: [SINGLE_PACK] },
    );
    const currentId = state.currentSpeakerEntityId ?? "";
    expect(currentId).toBeTruthy();
    const afterLeave = handleParticipantChange(ctx, state, {
      type: "left",
      participantId: currentId,
    }).state;
    expect(afterLeave.phase).toBe("speaking");
    const view = viewOf(afterLeave, viewerOf(BEN));
    expect(view.speakerQueue).toHaveLength(3);
    expect(view.currentSpeakerIndex).toBe(0);
    expect(view.speakerQueue[view.currentSpeakerIndex]?.entityId).toBe(
      view.currentSpeaker?.entityId,
    );
    expect(view.speakerQueue[view.currentSpeakerIndex]?.status).toBe("speaking");
  });

  it("adds a joining competitor into the next stance check and team balancing", () => {
    const { ctx, state } = start([ADA, BEN], {
      autoAdvanceOnAllStances: false,
      mode: "teams",
      packIds: [SINGLE_PACK],
    });
    const joined = handleParticipantChange(ctx, state, {
      type: "joined",
      participant: CY,
    });
    expect(joined.state.roster.some((p) => p.id === "cy")).toBe(true);
    expect(joined.state.teams).toHaveLength(2);
    expect(joined.state.teams[0]?.memberIds).toContain("cy");
    const view = viewOf(joined.state, viewerOf(CY));
    expect(view.myEntityId).toBe(TEAM_PRESETS[0].id);
    expect(view.isCompeting).toBe(true);
  });

  it("exposes server module helpers through the module interface", () => {
    const { ctx, state } = start([ADA, BEN], { packIds: [SINGLE_PACK] });
    const viaModule = debateServerModule.createInitialState(ctx, DEFAULT_DEBATE_CONFIG);
    expect(viaModule.error).toBeUndefined();
    expect(viaModule.state.phase).toBe("stance");

    const next = debateServerModule.handleAction(ctx, state, actorOf(ADA), {
      type: "pick_stance",
      stance: "agree",
    });
    expect(next.error).toBeUndefined();
    const projected = debateServerModule.projectState(next.state, viewerOf(BEN));
    expect(projected.phase).toBe("stance");
    expect(projected.myStance).toBeNull();
    expect(debateServerModule.isFinished(state)).toBe(false);
    expect(debateServerModule.getLeaderboard(state)?.unit).toBe("pts");
  });

  it("refreshes stored podium fields when the champion leaves on podium (R6-11)", () => {
    const { ctx, state } = startSpeakingWithStances(
      [ADA, BEN],
      [
        [ADA, "agree"],
        [BEN, "disagree"],
      ],
      { roundCount: 1, packIds: [SINGLE_PACK] },
    );
    let current = state;
    for (let i = 0; i < 2; i += 1) {
      const speakerId = current.currentSpeakerEntityId;
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
      if (speakerId === "ada") {
        current = noError(act(ctx, current, actorOf(BEN), { type: "submit_verdict", vote: "valid" }));
      }
      if (current.phase === "judging") {
        current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      }
      expect(current.phase).toBe("verdict");
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("round_summary");
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("podium");
    expect(viewOf(current, STAGE_VIEWER).podium?.winnerLabel).toContain("Ada");

    const left = handleParticipantChange(ctx, current, { type: "left", participantId: "ada" });
    expect(left.effects ?? []).not.toContainEqual(
      expect.objectContaining({ type: "commit_result" }),
    );
    const podium = viewOf(left.state, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).not.toContain("Ada");
    expect(podium?.summary).not.toContain("Ada");
    expect(podium?.winnerLabel).toBe("No winner");
  });
});

/* -------------------------------------------------------------------------- */
/* 12. Regression tests: deck recycling, strict majority, zero-score podium   */
/* -------------------------------------------------------------------------- */

describe("Regression: custom 1-motion deck recycling", () => {
  it("recycles a 1-motion custom pack across rounds without leaking built-in topics", () => {
    const one = customPack("one-motion", [
      { motion: "Only Custom Motion", category: "Custom" },
    ]);
    const { ctx, state } = start(
      [ADA, BEN],
      { packIds: ["one-motion"], roundCount: 3 },
      { packs: [one] },
    );
    expect(state.currentTopic?.id).toBe("one-motion-1");
    expect(state.packTitles).toEqual(["Pack one-motion"]);

    // Skipping inside the same round recycles the sole custom motion.
    const skipped = noError(
      act({ ...ctx, now: ctx.now + 400 }, state, actorOf(MOD_GM), { type: "gm_skip_topic" }),
    );
    expect(skipped.currentTopic?.id).toBe("one-motion-1");

    // Drive a full round into round 2: the draw must stay on the custom pack.
    let current = state;
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      current = noError(act({ ...ctx, now: ctx.now + 1000 + guard }, current, actorOf(MOD_GM), { type: "gm_next" }));
      if (current.currentTopic) {
        expect(current.currentTopic.id).toBe("one-motion-1");
      }
      if (current.phase === "stance" && current.roundIndex > 0) break;
    }
    expect(current.roundIndex).toBe(1);
    expect(current.currentTopic?.id).toBe("one-motion-1");
    expect(current.packTitles).toEqual(["Pack one-motion"]);
    for (const pool of current.topicPools) {
      expect(pool.packId).toBe("one-motion");
      for (const topic of [...pool.deck, ...pool.discard]) {
        expect(topic.id).toBe("one-motion-1");
      }
    }
  });
});

describe("Regression: zero-score podium", () => {
  it("announces No winner instead of a co-champion tie when no points were scored (solo)", () => {
    const { ctx, state } = start([ADA, BEN], {
      packIds: [SINGLE_PACK],
      roundCount: 1,
    });
    let current = state;
    let guard = 0;
    while (current.phase !== "podium" && guard < 40) {
      guard += 1;
      const next = act({ ...ctx, now: ctx.now + guard }, current, actorOf(MOD_GM), { type: "gm_next" });
      current = noError(next);
      if (current.phase === "podium") {
        const commit = next.effects?.find((effect) => effect.type === "commit_result");
        expect(commit?.type).toBe("commit_result");
        if (commit && commit.type === "commit_result") {
          expect(commit.result.summary).toBe("No points were scored this debate.");
        }
      }
    }
    expect(current.phase).toBe("podium");
    const podium = viewOf(current, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).toBe("No winner");
    expect(podium?.summary).toBe("No points were scored this debate.");
  });

  it("announces No winner for an all-zero game in teams mode", () => {
    const { ctx, state } = start([ADA, BEN], {
      packIds: [SINGLE_PACK],
      roundCount: 1,
      mode: "teams",
      teamCount: 2,
      teamAssignments: { ada: TEAM_PRESETS[0]!.id, ben: TEAM_PRESETS[1]!.id },
    });
    let current = state;
    let guard = 0;
    while (current.phase !== "podium" && guard < 40) {
      guard += 1;
      current = noError(
        act({ ...ctx, now: ctx.now + guard }, current, actorOf(MOD_GM), { type: "gm_next" }),
      );
    }
    expect(current.phase).toBe("podium");
    const podium = viewOf(current, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).toBe("No winner");
    expect(podium?.summary).toBe("No points were scored this debate.");
  });
});

/* -------------------------------------------------------------------------- */
/* Regression: Round 2 live-verified fixes                                    */
/* -------------------------------------------------------------------------- */

describe("Regression: Round 2 fixes", () => {
  it("pins the latest verdict and keeps speaker metadata when the latest speaker leaves mid-verdict", () => {
    const people = [ADA, BEN, CY];
    const personById = (id: string): GameParticipant => {
      const found = people.find((p) => p.id === id);
      if (!found) throw new Error(`missing participant ${id}`);
      return found;
    };
    const { ctx, state } = start(people, {
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 1,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");

    const firstEntity = current.speakerQueue[0];
    const secondEntity = current.speakerQueue[1];
    if (!firstEntity || !secondEntity) throw new Error("expected two speakers");

    // First speaker reaches verdict.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    for (const voter of people.filter((p) => p.id !== firstEntity)) {
      current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    }
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("verdict");
    expect(viewOf(current, STAGE_VIEWER).verdict?.entityId).toBe(firstEntity);

    // Second speaker reaches verdict.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    expect(current.currentSpeakerEntityId).toBe(secondEntity);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    for (const voter of people.filter((p) => p.id !== secondEntity)) {
      current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    }
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("verdict");
    expect(current.roundResults).toHaveLength(2);
    const secondBefore = viewOf(current, STAGE_VIEWER).verdict;
    expect(secondBefore?.entityId).toBe(secondEntity);

    const secondParticipant = personById(secondEntity);
    const afterLeave = handleParticipantChange(ctx, current, {
      type: "left",
      participantId: secondEntity,
    }).state;
    expect(afterLeave.phase).toBe("verdict");
    const view = viewOf(afterLeave, STAGE_VIEWER);
    expect(view.verdict).not.toBeNull();
    expect(view.verdict?.entityId).not.toBe(firstEntity);
    expect(view.verdict).toMatchObject({
      entityId: secondEntity,
      label: secondParticipant.nickname,
      speakerNickname: secondParticipant.nickname,
      avatarColor: secondParticipant.avatarColor,
      avatarIcon: secondParticipant.avatarIcon,
      stance: secondBefore?.stance,
    });
    expect(view.roundResults).toHaveLength(2);
    expect(view.roundResults[1]?.entityId).toBe(secondEntity);
  });

  it("keeps team and speaker metadata when a speaker and team are removed mid-verdict", () => {
    const { ctx, state } = start([ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      roundCount: 1,
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: TEAM_PRESETS[0]!.id, ben: TEAM_PRESETS[1]!.id },
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");
    const speakerEntityId = current.currentSpeakerEntityId;
    if (!speakerEntityId) throw new Error("expected active speaker");
    const speakerId = current.teamSpokespeople[speakerEntityId];
    if (!speakerId) throw new Error("expected designated speaker");
    const speaker = [ADA, BEN].find((p) => p.id === speakerId);
    if (!speaker) throw new Error("missing speaker participant");
    const voter = speaker.id === ADA.id ? BEN : ADA;
    const speakerTeam = current.teams.find((t) => t.id === speakerEntityId);
    if (!speakerTeam) throw new Error("missing speaker team");

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");

    const afterLeave = handleParticipantChange(ctx, current, {
      type: "left",
      participantId: speaker.id,
    }).state;
    expect(afterLeave.phase).toBe("verdict");
    expect(afterLeave.roster.some((p) => p.id === speaker.id)).toBe(false);
    expect(afterLeave.teams.some((t) => t.id === speakerEntityId)).toBe(false);
    const view = viewOf(afterLeave, STAGE_VIEWER);
    expect(view.verdict).not.toBeNull();
    expect(view.verdict).toMatchObject({
      entityId: speakerEntityId,
      kind: "team",
      label: speakerTeam.name,
      speakerNickname: speaker.nickname,
      avatarColor: speaker.avatarColor,
      avatarIcon: speaker.avatarIcon,
      teamId: speakerTeam.id,
      teamName: speakerTeam.name,
      teamColor: speakerTeam.hex,
    });
  });

  it("tracks who locked a team stance and toasts teammates when it is switched", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: false,
      packIds: [SINGLE_PACK],
    });
    const teamId = TEAM_PRESETS[0].id;
    const locked = act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" });
    expect(locked.error).toBeUndefined();
    expect(locked.state.stancePickerByEntityId[teamId]).toBe("ada");
    expect((locked.effects ?? []).some((e) => e.type === "toast")).toBe(false);

    const cyTeam = viewOf(locked.state, viewerOf(CY)).entities.find((e) => e.entityId === teamId);
    expect(cyTeam?.stance).toBe("agree");
    expect(cyTeam?.stanceLockedById).toBe("ada");
    expect(cyTeam?.stanceLockedByName).toBe("Ada");

    // Opponents cannot peek at the picker while the stance itself is hidden.
    const benTeam = viewOf(locked.state, viewerOf(BEN)).entities.find((e) => e.entityId === teamId);
    expect(benTeam?.stance).toBeNull();
    expect(benTeam?.stanceLockedById).toBeNull();
    expect(benTeam?.stanceLockedByName).toBeNull();

    const switched = act(ctx, locked.state, actorOf(CY), { type: "pick_stance", stance: "disagree" });
    expect(switched.error).toBeUndefined();
    expect(switched.state.stances[teamId]).toBe("disagree");
    expect(switched.state.stancePickerByEntityId[teamId]).toBe("cy");
    const toasts = (switched.effects ?? []).filter((e) => e.type === "toast");
    expect(toasts).toContainEqual({
      type: "toast",
      message: `Cy switched ${TEAM_PRESETS[0].name} to Disagree`,
      level: "info",
      audience: { participantId: "ada" },
    });

    const cyView = viewOf(switched.state, viewerOf(CY)).entities.find((e) => e.entityId === teamId);
    expect(cyView?.stanceLockedByName).toBe("Cy");

    const same = act(ctx, switched.state, actorOf(CY), { type: "pick_stance", stance: "disagree" });
    expect((same.effects ?? []).some((e) => e.type === "toast")).toBe(false);
  });

  it("defensively renders the GM advance button in null-verdict branches", () => {
    const playerSource = readFileSync(
      new URL("../client/PlayerView.tsx", import.meta.url),
      "utf8",
    );
    const moderatorSource = readFileSync(
      new URL("../client/ModeratorView.tsx", import.meta.url),
      "utf8",
    );
    const playerNullBranch = playerSource.slice(
      playerSource.indexOf("if (!verdict)"),
      playerSource.indexOf("const noVotes"),
    );
    expect(playerNullBranch).toContain('type: "gm_next"');
    const moderatorNullBranch = moderatorSource.slice(
      moderatorSource.indexOf("if (!verdict)"),
      moderatorSource.indexOf("const noVotes"),
    );
    expect(moderatorNullBranch).not.toContain("content = null");
    expect(moderatorNullBranch).toContain('type: "gm_next"');
  });
});

/* -------------------------------------------------------------------------- */
/* Round 3 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Round 3 regressions", () => {
  it("preserves a 1-member scored squad after its member switches to moderating, but drops it on leave (R4)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { "gm-play": teamAId, ada: teamBId, ben: teamBId },
    });
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);

    let current = noError(
      act(ctx, state, actorOf(PLAY_GM), { type: "pick_stance", stance: "agree" }),
    );
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");

    let guard = 0;
    while (current.phase === "speaking" && guard < 5) {
      guard += 1;
      const speakerEntity = current.currentSpeakerEntityId;
      if (speakerEntity === teamAId) {
        current = finishSpeakerTurn(ctx, current, [
          [ADA, "valid"],
          [BEN, "valid"],
        ]);
      } else {
        current = finishSpeakerTurn(ctx, current, [[PLAY_GM, "invalid"]]);
      }
    }
    expect(current.phase).toBe("round_summary");
    expect(current.entityScores[teamAId]).toBe(1200);
    expect(current.participantScores["gm-play"]).toBe(1200);

    const switched = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.teams.some((t) => t.id === teamAId)).toBe(true);
    expect(switched.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === teamAId)?.score).toBe(1200);

    const podiumResult = act(ctx, switched, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.error).toBeUndefined();
    expect(podiumResult.state.phase).toBe("podium");
    const commit = podiumResult.effects?.find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "gm-play")).toMatchObject({
      rawScore: 1200,
      rank: 1,
      teamId: teamAId,
    });

    // R4: once the former member leaves the room, the 0-roster squad must vanish.
    const left = handleParticipantChange(ctx, switched, {
      type: "left",
      participantId: "gm-play",
    }).state;
    expect(left.teams.some((t) => t.id === teamAId)).toBe(false);
    expect(getLeaderboard(left).entries.some((entry) => entry.id === teamAId)).toBe(false);
    const leftPodiumResult = act(ctx, left, actorOf(MOD_GM), { type: "gm_next" });
    expect(leftPodiumResult.state.phase).toBe("podium");
    const leftCommit = leftPodiumResult.effects?.find((e) => e.type === "commit_result");
    if (!leftCommit || leftCommit.type !== "commit_result") throw new Error("missing commit_result");
    expect(leftCommit.result.standings.some((s) => s.participantId === "gm-play")).toBe(false);
    expect(leftCommit.result.summary).not.toContain(TEAM_PRESETS[0].name);
  });

  it("never keeps an empty squad alive for a 0-score GM switching to moderating", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { "gm-play": teamAId, ada: teamBId, ben: teamBId },
    });
    const switched = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.teams.some((t) => t.id === teamAId)).toBe(false);
    expect(getLeaderboard(switched).entries.map((entry) => entry.id)).toEqual([teamBId]);
  });

  it("restores a sole-member playing GM's squad when toggling back from moderating (R2-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { "gm-play": teamAId, ada: teamBId, ben: teamBId },
    });
    expect(state.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);

    const moderating = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderating.teams.map((t) => t.id)).toEqual([teamBId]);

    const restored = handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada", "ben"]);
    expect(restored.teams.find((t) => t.id === teamAId)).toMatchObject({
      name: TEAM_PRESETS[0].name,
      colorId: TEAM_PRESETS[0].colorId,
      hex: TEAM_PRESETS[0].hex,
      score: 0,
    });
    expect(restored.teamSpokespeople[teamAId]).toBe("gm-play");
    expect(getLeaderboard(restored).entries.map((entry) => entry.id)).toEqual([
      teamAId,
      teamBId,
    ]);
  });

  it("returns a playing GM to their scored squad instead of merging into a rival (R2-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { "gm-play": teamAId, ada: teamBId, ben: teamBId },
    });

    let current = noError(
      act(ctx, state, actorOf(PLAY_GM), { type: "pick_stance", stance: "agree" }),
    );
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");

    let guard = 0;
    while (current.phase === "speaking" && guard < 5) {
      guard += 1;
      if (current.currentSpeakerEntityId === teamAId) {
        current = finishSpeakerTurn(ctx, current, [
          [ADA, "valid"],
          [BEN, "valid"],
        ]);
      } else {
        current = finishSpeakerTurn(ctx, current, [[PLAY_GM, "invalid"]]);
      }
    }
    expect(current.phase).toBe("round_summary");
    expect(current.entityScores[teamAId]).toBe(1200);
    expect(current.participantScores["gm-play"]).toBe(1200);

    const moderating = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    // Scored squad stays alive with an empty roster while the member moderates.
    expect(moderating.teams.some((t) => t.id === teamAId)).toBe(true);
    expect(moderating.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);

    const restored = handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamAId)?.score).toBe(1200);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada", "ben"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  it("never auto-balances a late joiner onto a retained score-only squad (R5-05)", () => {
    const foxes = TEAM_PRESETS[0]!.id;
    const owls = TEAM_PRESETS[1]!.id;
    const { ctx, state } = start([ADA, BEN, CY, DEE], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      roundCount: 2,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: foxes, ben: foxes, cy: owls, dee: owls },
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");
    const speakingTeamId = current.currentSpeakerEntityId!;
    const opposingTeamId = speakingTeamId === foxes ? owls : foxes;
    const opposingMembers = current.teams.find((t) => t.id === opposingTeamId)!.memberIds;
    const opposing = opposingMembers.map((id) => [CY, DEE].find((p) => p.id === id)!);

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    expect(current.phase).toBe("judging");
    for (const voter of opposing) {
      current = noError(
        act(ctx, current, actorOf(voter), { type: "submit_verdict", vote: "valid" }),
      );
    }
    expect(current.phase).toBe("verdict");
    expect(current.entityScores[speakingTeamId]).toBeGreaterThan(0);

    // Everyone on the scoring squad switches to moderating, leaving a retained
    // score-only squad with zero competing members.
    const scoringMembers = [...current.teams.find((t) => t.id === speakingTeamId)!.memberIds];
    for (const id of scoringMembers) {
      current = handleParticipantChange(ctx, current, {
        type: "gm_changed",
        participantId: id,
        isGm: true,
        gmMode: "moderating",
      }).state;
    }
    const retained = current.teams.find((team) => team.id === speakingTeamId);
    expect(retained).toBeDefined();
    expect(retained?.memberIds).toEqual([]);

    const eve = participant("eve", { nickname: "Eve", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, current, {
      type: "joined",
      participant: eve,
    }).state;
    expect(joined.teams.find((team) => team.id === speakingTeamId)?.memberIds).not.toContain("eve");
    expect(joined.teams.find((team) => team.id === opposingTeamId)?.memberIds).toContain("eve");
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Debate post-podium roster guards", () => {
  function playSoloToPodium() {
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "solo",
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      roundCount: 1,
      packIds: [SINGLE_PACK],
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");

    let guard = 0;
    let adaSpoke = false;
    let benSpoke = false;
    while (current.phase === "speaking" && guard < 4) {
      guard += 1;
      if (current.currentSpeakerEntityId === ADA.id) {
        current = finishSpeakerTurn(ctx, current, [[BEN, "valid"]]);
        adaSpoke = true;
      } else {
        current = finishSpeakerTurn(ctx, current, [[ADA, "valid"]]);
        benSpoke = true;
      }
    }
    expect(adaSpoke).toBe(true);
    expect(benSpoke).toBe(true);
    while (current.phase !== "podium") {
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("podium");
    return { ctx, state: current };
  }

  function asParticipant(
    entry: DebateState["roster"][number],
    nickname: string,
  ): GameParticipant {
    return {
      id: entry.id,
      nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      isGm: entry.isGm,
      gmMode: entry.gmMode,
      connected: entry.connected,
      clubProfileId: null,
    };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playSoloToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(getLeaderboard(joined).entries.map((e) => e.id)).not.toContain("late");

    const updated = handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: participant("late2", { nickname: "Late Two" }),
    }).state;
    expect(getLeaderboard(updated).entries.map((e) => e.id)).not.toContain("late2");

    const gmPlaying = handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(getLeaderboard(gmPlaying).entries.map((e) => e.id)).not.toContain("gm-mod");
  });

  it("refreshes stored podium on profile_updated and gm_changed without re-committing (R7-02)", () => {
    const { ctx, state } = playSoloToPodium();
    const winnerId = getLeaderboard(state).entries[0]?.id;
    if (!winnerId) throw new Error("missing winner");
    const winnerEntry = state.roster.find((p) => p.id === winnerId);
    if (!winnerEntry) throw new Error("missing winner entry");

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: asParticipant(winnerEntry, "Fresh Winner"),
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.summary).toContain("Fresh Winner");

    const tampered: DebateState = {
      ...renamed.state,
      roster: renamed.state.roster.map((p) =>
        p.id === winnerId ? { ...p, nickname: "GM Refresh Winner" } : p,
      ),
    };
    const gmSwitched = handleParticipantChange(ctx, tampered, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect((gmSwitched.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(gmSwitched.state.podium?.summary).toContain("GM Refresh Winner");
  });

  it("returns a played competitor to their scored squad through Playing -> Moderating -> Playing at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, state } = start([PLAY_GM, ADA, BEN], {
      mode: "teams",
      teamCount: 2,
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: false,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { "gm-play": teamAId, ada: teamBId, ben: teamBId },
    });
    let current = noError(
      act(ctx, state, actorOf(PLAY_GM), { type: "pick_stance", stance: "agree" }),
    );
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");

    let guard = 0;
    while (current.phase === "speaking" && guard < 5) {
      guard += 1;
      if (current.currentSpeakerEntityId === teamAId) {
        current = finishSpeakerTurn(ctx, current, [
          [ADA, "valid"],
          [BEN, "valid"],
        ]);
      } else {
        current = finishSpeakerTurn(ctx, current, [[PLAY_GM, "invalid"]]);
      }
    }
    expect(current.phase).toBe("round_summary");
    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.state.phase).toBe("podium");
    expect(podiumResult.state.entityScores[teamAId]).toBe(1200);

    const moderating = handleParticipantChange(ctx, podiumResult.state, {
      type: "gm_changed",
      participantId: PLAY_GM.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    const restored = handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: PLAY_GM.id,
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(getLeaderboard(restored).entries[0]).toMatchObject({ id: teamAId, score: 1200 });
  });
});

/* -------------------------------------------------------------------------- */
/* Round 9 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 9 regressions", () => {
  it("R9-01: returning competitor and late joiner never inherit a retained score-only squad", () => {
    const foxes = TEAM_PRESETS[0]!.id;
    const owls = TEAM_PRESETS[1]!.id;
    const { ctx, state } = start([ADA, CY, MOD_GM], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      roundCount: 2,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: foxes, cy: owls },
    });
    // Team B (owls) picks agree first so they speak first and score.
    let current = noError(act(ctx, state, actorOf(CY), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");
    expect(current.currentSpeakerEntityId).toBe(owls);

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    expect(current.phase).toBe("judging");
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");
    expect(current.entityScores[owls]).toBeGreaterThan(0);

    // Team B scores then switches to moderating -> retained score-only squad.
    let next = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.find((team) => team.id === owls)).toMatchObject({
      memberIds: [],
    });
    expect(next.entityScores[owls]).toBeGreaterThan(0);

    // Team A (0 pts) switches to moderating -> its squad is pruned.
    next = handleParticipantChange(ctx, next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([owls]);

    // Returning non-scoring competitor restores their own 0-score squad instead
    // of inheriting Team B's points.
    const returned = handleParticipantChange(ctx, next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(returned.teams.find((team) => team.id === owls)?.memberIds).not.toContain("ada");
    expect(returned.teams.find((team) => team.id === foxes)).toMatchObject({
      score: 0,
      memberIds: ["ada"],
    });
    expect(returned.entityScores[foxes]).toBeUndefined();

    // After Team A leaves too, a late joiner must receive a fresh 0-score squad.
    const afterLeave = handleParticipantChange(ctx, returned, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(afterLeave.teams.map((team) => team.id)).toEqual([owls]);
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    const joined = handleParticipantChange(ctx, afterLeave, {
      type: "joined",
      participant: eve,
    }).state;
    const eveTeam = joined.teams.find((team) => team.memberIds.includes("eve"));
    expect(eveTeam).toBeDefined();
    expect(eveTeam?.id).not.toBe(owls);
    expect(eveTeam?.score).toBe(0);
    expect(joined.entityScores[eveTeam?.id ?? ""] ?? 0).toBe(0);
    expect(joined.teams.find((team) => team.id === owls)?.memberIds).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 13 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 13 regressions", () => {
  it("R13-A: recreated squad clears stale formerTeamId and never credits/merges an old ex-member", () => {
    const foxes = TEAM_PRESETS[0]!.id;
    const owls = TEAM_PRESETS[1]!.id;
    const { ctx, state } = start([ADA, CY, MOD_GM], {
      mode: "teams",
      autoAdvanceOnAllStances: true,
      autoAdvanceOnAllJudged: true,
      roundCount: 2,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: foxes, cy: owls },
    });
    // Round 1: Owls speak first and score; Foxes speak with an invalid verdict (0 pts).
    let current = noError(act(ctx, state, actorOf(CY), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "pick_stance", stance: "disagree" }));
    expect(current.phase).toBe("speaking");
    expect(current.currentSpeakerEntityId).toBe(owls);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_verdict", vote: "valid" }));
    expect(current.phase).toBe("verdict");
    expect(current.entityScores[owls]).toBeGreaterThan(0);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    expect(current.currentSpeakerEntityId).toBe(foxes);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "finish_speaking" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "submit_verdict", vote: "invalid" }));
    expect(current.phase).toBe("verdict");
    expect(current.entityScores[foxes] ?? 0).toBe(0);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("round_summary");

    // Cy moderates his scored squad -> retained score-only squad.
    let next = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.roster.find((p) => p.id === "cy")).toMatchObject({
      formerTeamId: owls,
      formerTeamScored: true,
    });
    expect(next.teams.some((t) => t.id === owls)).toBe(true);
    // Ada moderates her 0-point squad -> pruned, former link unscored.
    next = handleParticipantChange(ctx, next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: foxes,
      formerTeamScored: false,
    });
    expect(next.teams.some((t) => t.id === foxes)).toBe(false);

    // Eve joins -> fresh Foxes reusing the retired preset id; stale link cleared.
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    next = handleParticipantChange(ctx, next, { type: "joined", participant: eve }).state;
    const freshTeam = next.teams.find((t) => t.memberIds.includes("eve"));
    expect(freshTeam?.id).toBe(foxes);
    expect(freshTeam?.score).toBe(0);
    expect(next.entityScores[foxes]).toBeUndefined();
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamId).toBeUndefined();
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamScored).toBe(false);

    // Cy returns to his retained squad so round 2 has an opposing voter.
    next = handleParticipantChange(ctx, next, {
      type: "gm_changed",
      participantId: "cy",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(next.teams.find((t) => t.id === owls)?.memberIds).toEqual(["cy"]);

    // Round 2: fresh Foxes speak and score.
    next = noError(act(ctx, next, actorOf(MOD_GM), { type: "gm_next" }));
    expect(next.phase).toBe("stance");
    expect(next.roundIndex).toBe(1);
    let round2 = noError(act(ctx, next, actorOf(eve), { type: "pick_stance", stance: "agree" }));
    round2 = noError(act(ctx, round2, actorOf(CY), { type: "pick_stance", stance: "disagree" }));
    expect(round2.phase).toBe("speaking");
    expect(round2.currentSpeakerEntityId).toBe(foxes);
    round2 = noError(act(ctx, round2, actorOf(MOD_GM), { type: "finish_speaking" }));
    round2 = noError(act(ctx, round2, actorOf(CY), { type: "submit_verdict", vote: "valid" }));
    expect(round2.phase).toBe("verdict");
    expect(round2.entityScores[foxes]).toBeGreaterThan(0);

    // Finish remaining speaker and reach the podium.
    let after = noError(act(ctx, round2, actorOf(MOD_GM), { type: "gm_next" }));
    expect(after.phase).toBe("speaking");
    expect(after.currentSpeakerEntityId).toBe(owls);
    after = finishSpeakerTurn(ctx, after, [[eve, "invalid"]]);
    const podiumResult = act(ctx, after, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.error).toBeUndefined();
    expect(podiumResult.state.phase).toBe("podium");
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
    expect(commit.result.standings.some((s) => s.participantId === "eve")).toBe(true);

    // Old ex-member podium toggle must not merge into the recreated squad.
    const toggled = handleParticipantChange(ctx, podiumResult.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((t) => t.id === foxes)?.memberIds).toEqual(["eve"]);
    const adaTeam = toggled.teams.find((t) => t.memberIds.includes("ada"));
    expect(adaTeam?.id).not.toBe(foxes);
    expect(toggled.entityScores[adaTeam?.id ?? ""] ?? adaTeam?.score ?? 0).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 14 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 14 regressions", () => {
  it("R14-01: Team A {ada, cy} stays retained and wins after Ada scores, leaves, and Cy moderates", () => {
    const foxes = TEAM_PRESETS[0]!.id;
    const owls = TEAM_PRESETS[1]!.id;
    const { ctx, state } = start([ADA, CY, BEN, MOD_GM], {
      mode: "teams",
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: true,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: foxes, cy: foxes, ben: owls },
    });
    let current = noError(act(ctx, state, actorOf(ADA), { type: "pick_stance", stance: "agree" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "pick_stance", stance: "disagree" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.currentSpeakerEntityId).toBe(foxes);
    current = finishSpeakerTurn(ctx, current, [[BEN, "valid"]]);
    expect(current.phase).toBe("speaking");
    expect(current.entityScores[foxes]).toBeGreaterThan(0);

    // Ada (the speaker) leaves; Cy has 0 personal points and switches to moderating.
    current = handleParticipantChange(ctx, current, {
      type: "left",
      participantId: "ada",
    }).state;
    current = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(current.roster.find((p) => p.id === "cy")).toMatchObject({
      formerTeamId: foxes,
      formerTeamScored: true,
    });
    expect(current.participantScores.cy ?? 0).toBe(0);
    expect(current.teams.find((t) => t.id === foxes)?.memberIds).toEqual([]);

    // Finish the second speaker's scoreless turn and reach the podium.
    current = finishSpeakerTurn(ctx, current, []);
    expect(current.phase).toBe("round_summary");
    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    current = noError(podiumResult);
    expect(current.phase).toBe("podium");
    expect(current.podium?.winnerLabel).toBe(TEAM_PRESETS[0]!.name);
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    const cyRow = commit.result.standings.find((s) => s.participantId === "cy");
    expect(cyRow).toMatchObject({ teamId: foxes, rank: 1 });
    expect(cyRow?.rawScore).toBeGreaterThan(0);
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
    expect(getLeaderboard(current).entries[0]).toMatchObject({
      id: foxes,
      score: cyRow?.rawScore,
    });
  });

  it("R14-02: a real 0-point competitor survives Playing -> Moderating -> Playing at the podium", () => {
    const foxes = TEAM_PRESETS[0]!.id;
    const owls = TEAM_PRESETS[1]!.id;
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      mode: "teams",
      autoAdvanceOnAllStances: false,
      autoAdvanceOnAllJudged: true,
      roundCount: 1,
      packIds: [SINGLE_PACK],
      teamAssignments: { ada: foxes, ben: owls },
    });
    // Ada moderates during stance (0 pts) -> 0-pt Foxes pruned.
    let current = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(current.teams.some((t) => t.id === foxes)).toBe(false);
    expect(current.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: foxes,
      formerTeamScored: false,
    });

    // Owls speak alone and the match finishes with 0 points.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("speaking");
    current = finishSpeakerTurn(ctx, current, []);
    expect(current.phase).toBe("round_summary");
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("podium");

    // Real 0-pt competitor toggles back to Playing -> pruned Foxes restored at 0.
    const toggled = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((t) => t.id === foxes)).toMatchObject({
      memberIds: ["ada"],
      score: 0,
    });
    const board = getLeaderboard(toggled);
    expect(board.entries.some((e) => e.id === foxes && e.score === 0)).toBe(true);
    expect(board.secondaryEntries?.some((e) => e.id === "ada")).toBe(true);

    // Initial-only moderator stays excluded.
    const gmToggled = handleParticipantChange(ctx, toggled, {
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
    let late = handleParticipantChange(ctx, gmToggled, {
      type: "joined",
      participant: eve,
    }).state;
    expect(late.roster.find((p) => p.id === "eve")?.competing).toBe(false);
    late = handleParticipantChange(ctx, late, {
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
