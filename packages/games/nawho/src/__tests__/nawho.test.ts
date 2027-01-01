import type {
  ContentPackFull,
  ContentPackMeta,
  NaWhoPrompt,
  NaWhoSpice,
} from "@raucous/shared";
import { NaWhoPromptSchema } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameEffect,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type {
  NaWhoAction,
  NaWhoConfig,
  NaWhoView,
} from "../shared/index.js";
import {
  DEFAULT_NAWHO_CONFIG,
  NAWHO_DEFEND_SECONDS_OPTIONS,
  NAWHO_DEFEND_TIMER_ID,
  NAWHO_GAME_ID,
  NAWHO_MANIFEST,
  NAWHO_MATCH_POINTS,
  NAWHO_VOTING_TIMER_ID,
  NaWhoActionSchema,
  NaWhoConfigSchema,
  naWhoDefendEndedPhoneCopy,
  naWhoDefendEndedStageCopy,
  naWhoDefendOutcome,
  naWhoSpiceForPackId,
  naWhoSpiceLabel,
  naWhoWinnerCalloutCopy,
} from "../shared/index.js";
import {
  NAWHO_BUILTIN_PACKS,
  NAWHO_BUILTIN_PACK_IDS,
  nawhoServerModule,
} from "../server/index.js";
import {
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  projectState,
} from "../server/engine.js";
import type { NaWhoState } from "../server/engine.js";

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
const EVE = participant("eve", { nickname: "Eve", avatarColor: "plum", avatarIcon: "op_bass" });
const FIFI = participant("fifi", { nickname: "Fifi", avatarColor: "pine", avatarIcon: "op_gizmo" });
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

const CORE = [ADA, BEN, CY, MOD_GM] as const;

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? NAWHO_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "NAWH",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<NaWhoConfig> = {}): NaWhoConfig {
  return NaWhoConfigSchema.parse({ ...DEFAULT_NAWHO_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<NaWhoConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NaWhoState; config: NaWhoConfig } {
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
  prompts: ReadonlyArray<{ prompt: string; category?: string; spice?: NaWhoSpice }>,
  overrides: Partial<ContentPackFull<NaWhoPrompt>> = {},
): ContentPackFull<NaWhoPrompt> {
  const items: NaWhoPrompt[] = prompts.map((item, index) => ({
    id: `${id}-${index + 1}`,
    prompt: item.prompt,
    category: item.category ?? "Custom",
    spice: item.spice ?? "chaos",
  }));
  return {
    id,
    gameId: NAWHO_GAME_ID,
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

function act(ctx: GameContext, state: NaWhoState, actor: GameActor, action: NaWhoAction) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: NaWhoState, viewer: StateViewer): NaWhoView {
  return projectState(state, viewer);
}

function effectsOfType<T extends GameEffect["type"]>(
  effects: GameEffect[] | undefined,
  type: T,
): Extract<GameEffect, { type: T }>[] {
  return (effects ?? []).filter((effect): effect is Extract<GameEffect, { type: T }> =>
    effect.type === type,
  );
}

function startVoting(
  participants: readonly GameParticipant[] = CORE,
  configPartial: Partial<NaWhoConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NaWhoState } {
  const { ctx, state } = start(participants, configPartial, options);
  const next = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
  return { ctx, state: next };
}

function vote(
  ctx: GameContext,
  state: NaWhoState,
  voter: GameParticipant,
  targetId: string,
): NaWhoState {
  return noError(act(ctx, state, actorOf(voter), { type: "cast_vote", targetId }));
}

/** 3-player unanimous pattern that crowns the chosen target each round. */
function playUnanimousRound(
  ctx: GameContext,
  state: NaWhoState,
  target: GameParticipant,
): NaWhoState {
  let current = state;
  for (const voter of [ADA, BEN, CY]) {
    current = vote(ctx, current, voter, target.id);
  }
  return current;
}

/**
 * 3-player majority pattern: the two non-target players vote for the target,
 * while the target votes for someone else. The target is crowned with 2/3 votes
 * (a landslide) and only the two matching voters score +150.
 */
function playMajorityCrown(
  ctx: GameContext,
  state: NaWhoState,
  target: GameParticipant,
): NaWhoState {
  const others = [ADA, BEN, CY].filter((p) => p.id !== target.id);
  const fallback = others[0];
  if (!fallback) throw new Error("expected at least two other players");
  let current = vote(ctx, state, target, fallback.id);
  for (const voter of others) {
    current = vote(ctx, current, voter, target.id);
  }
  return current;
}

/* -------------------------------------------------------------------------- */
/* Manifest, config & schemas                                                 */
/* -------------------------------------------------------------------------- */

describe("Na Who? manifest, config & action schemas", () => {
  it("exposes the exact manifest from the spec", () => {
    expect(NAWHO_MANIFEST).toEqual({
      id: "nawho",
      name: "Most Likely To…",
      tagline: "Secretly point at someone at the table — watch the room erupt",
      description:
        "Read the prompt, secretly vote for who fits best, and match the majority for points while the winner gets 15 seconds to defend themselves. Includes Na Who? (Naija) and Global Party editions.",
      icon: "flame",
      accentColor: "#D99B26",
      minPlayers: 3,
      maxPlayers: 24,
      supportsLeaderboard: true,
      supportsTeams: false,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Read the prompt, then secretly point at whoever fits it best.",
        "Match the majority vote to score points — the most-voted player is crowned.",
        "Crowned players get 15 seconds to defend themselves before the next round.",
      ],
    });
    expect(rootExports.NAWHO_MANIFEST).toEqual(NAWHO_MANIFEST);
    expect(NAWHO_GAME_ID).toBe("nawho");
  });

  it("exposes the default config with spec defaults", () => {
    expect(DEFAULT_NAWHO_CONFIG).toEqual({
      packIds: ["builtin-nawho-chill", "builtin-nawho-naija"],
      roundCount: 8,
      voteSeconds: 25,
      defendSeconds: 15,
      allowSelfVote: true,
    });
    expect(NaWhoConfigSchema.parse({})).toEqual(DEFAULT_NAWHO_CONFIG);
    expect(NAWHO_DEFEND_SECONDS_OPTIONS).toEqual([0, 15, 20]);
  });

  it("validates config bounds and defend options", () => {
    expect(NaWhoConfigSchema.safeParse({ roundCount: 4 }).success).toBe(false);
    expect(NaWhoConfigSchema.safeParse({ roundCount: 16 }).success).toBe(false);
    expect(NaWhoConfigSchema.safeParse({ voteSeconds: 14 }).success).toBe(false);
    expect(NaWhoConfigSchema.safeParse({ voteSeconds: 46 }).success).toBe(false);
    expect(NaWhoConfigSchema.safeParse({ defendSeconds: 10 }).success).toBe(false);
    expect(NaWhoConfigSchema.safeParse({ defendSeconds: 0 }).success).toBe(true);
    expect(NaWhoConfigSchema.safeParse({ defendSeconds: 15 }).success).toBe(true);
    expect(NaWhoConfigSchema.safeParse({ defendSeconds: 20 }).success).toBe(true);
    expect(NaWhoConfigSchema.safeParse({ allowSelfVote: "yes" }).success).toBe(false);
  });

  it("parses every defined action and rejects malformed ones", () => {
    expect(NaWhoActionSchema.safeParse({ type: "cast_vote", targetId: "ben" }).success).toBe(true);
    expect(NaWhoActionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(NaWhoActionSchema.safeParse({ type: "gm_skip_prompt" }).success).toBe(true);
    expect(NaWhoActionSchema.safeParse({ type: "gm_pause_toggle" }).success).toBe(true);
    expect(NaWhoActionSchema.safeParse({ type: "gm_end_defend" }).success).toBe(true);
    expect(NaWhoActionSchema.safeParse({ type: "cast_vote", targetId: "" }).success).toBe(false);
    expect(NaWhoActionSchema.safeParse({ type: "cast_vote" }).success).toBe(false);
    expect(NaWhoActionSchema.safeParse({ type: "dance" }).success).toBe(false);
  });

  it("normalizes spicy helpers", () => {
    expect(naWhoSpiceLabel("chill")).toBe("Chill");
    expect(naWhoSpiceLabel("chaos")).toBe("Chaos");
    expect(naWhoSpiceLabel("spicy")).toBe("Spicy");
    expect(naWhoSpiceForPackId("builtin-nawho-chill")).toBe("chill");
    expect(naWhoSpiceForPackId("builtin-nawho-naija")).toBe("chaos");
    expect(naWhoSpiceForPackId("builtin-nawho-spicy")).toBe("spicy");
    expect(naWhoSpiceForPackId("builtin-nawho-global")).toBe("chaos");
    expect(naWhoSpiceForPackId("custom-pack")).toBeNull();
  });

  it("wires the server module contract", () => {
    expect(nawhoServerModule.manifest).toEqual(NAWHO_MANIFEST);
    expect(nawhoServerModule.defaultConfig).toEqual(DEFAULT_NAWHO_CONFIG);
    expect(nawhoServerModule.actionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(nawhoServerModule.isFinished).toBeTypeOf("function");
    expect(nawhoServerModule.projectState).toBeTypeOf("function");
    expect(NAWHO_MATCH_POINTS).toBe(100);
  });
});

/* -------------------------------------------------------------------------- */
/* Built-in packs                                                             */
/* -------------------------------------------------------------------------- */

describe("Na Who? built-in prompt packs", () => {
  it("ships 4 built-in packs with 50 prompts each (200 total)", () => {
    expect(NAWHO_BUILTIN_PACKS).toHaveLength(4);
    expect(NAWHO_BUILTIN_PACK_IDS).toEqual([
      "builtin-nawho-chill",
      "builtin-nawho-naija",
      "builtin-nawho-spicy",
      "builtin-nawho-global",
    ]);

    const expected: Array<{
      id: string;
      title: string;
      category: string;
      spice: NaWhoSpice | "mixed";
    }> = [
      {
        id: "builtin-nawho-chill",
        title: "Chill & Relatable",
        category: "Na Who? (Naija)",
        spice: "chill",
      },
      {
        id: "builtin-nawho-naija",
        title: "Lagos & Naija Chaos",
        category: "Na Who? (Naija)",
        spice: "chaos",
      },
      {
        id: "builtin-nawho-spicy",
        title: "Spicy Table Shakers",
        category: "Na Who? (Naija)",
        spice: "spicy",
      },
      {
        id: "builtin-nawho-global",
        title: "Global Party Mix",
        category: "Global Party",
        spice: "mixed",
      },
    ];

    let total = 0;
    NAWHO_BUILTIN_PACKS.forEach((pack, index) => {
      const meta = expected[index];
      expect(meta).toBeDefined();
      if (!meta) return;
      expect(pack.id).toBe(meta.id);
      expect(pack.gameId).toBe(NAWHO_GAME_ID);
      expect(pack.title).toBe(meta.title);
      expect(pack.category).toBe(meta.category);
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(50);
      expect(pack.itemCount).toBe(50);
      expect(pack.authorName).toBe("Raucous Curated");
      expect(pack.authorProfileId).toBeNull();
      expect(pack.description.length).toBeGreaterThan(10);
      expect(pack.category.length).toBeGreaterThan(0);

      const seenSpices = new Set<NaWhoSpice>();
      for (const raw of pack.items) {
        const parsed = NaWhoPromptSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) continue;
        if (meta.spice === "mixed") {
          seenSpices.add(parsed.data.spice);
        } else {
          expect(parsed.data.spice).toBe(meta.spice);
        }
        expect(parsed.data.category.length).toBeGreaterThan(0);
        expect(parsed.data.prompt.trim()).toBe(parsed.data.prompt);
        expect(parsed.data.prompt.length).toBeGreaterThan(10);
      }
      if (meta.spice === "mixed") {
        expect(seenSpices).toEqual(new Set<NaWhoSpice>(["chill", "chaos", "spicy"]));
      }
      total += pack.items.length;
    });
    expect(total).toBeGreaterThanOrEqual(105);
    expect(total).toBe(200);
  });

  it("has globally unique prompt ids and unique prompt text", () => {
    const ids = new Set<string>();
    const prompts = new Set<string>();
    for (const pack of NAWHO_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        expect(item.id.startsWith(`${pack.id}-`)).toBe(true);
        const normalized = item.prompt.trim().toLowerCase();
        expect(prompts.has(normalized)).toBe(false);
        prompts.add(normalized);
      }
    }
    expect(ids.size).toBe(200);
    expect(prompts.size).toBe(200);
  });

  it("keeps every built-in prompt schema-valid and deduplicated across ALL packs", () => {
    // Permanent regression guard: no duplicate ids or near-identical prompt
    // wording may ever appear inside or across the built-in Na Who? packs.
    const ids = new Set<string>();
    const exactPrompts = new Set<string>();
    const loosePrompts = new Map<string, string>();
    const looseKey = (text: string): string =>
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    for (const pack of NAWHO_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(50);
      const uniqueCategories = new Set(
        pack.items.map((item) => NaWhoPromptSchema.parse(item).category),
      );
      expect(uniqueCategories.size).toBeGreaterThanOrEqual(5);

      for (const raw of pack.items) {
        const parsed = NaWhoPromptSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) continue;
        const item = parsed.data;

        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        expect(item.id.startsWith(`${pack.id}-`)).toBe(true);

        expect(item.category.trim()).toBe(item.category);
        expect(item.category.length).toBeGreaterThan(0);
        expect(item.prompt).toBe(item.prompt.trim());
        expect(item.prompt.length).toBeGreaterThan(10);
        expect(item.prompt.length).toBeLessThanOrEqual(160);
        expect(/\s{2,}/.test(item.prompt)).toBe(false);

        const exact = item.prompt.toLowerCase();
        expect(exactPrompts.has(exact)).toBe(false);
        exactPrompts.add(exact);

        const loose = looseKey(item.prompt);
        expect(loose.length).toBeGreaterThan(10);
        const collision = loosePrompts.get(loose);
        if (collision !== undefined) {
          throw new Error(
            `Duplicate built-in prompt concept: "${item.prompt}" (${item.id}) collides with "${collision}"`,
          );
        }
        loosePrompts.set(loose, `${item.id}: ${item.prompt}`);
      }
    }

    expect(ids.size).toBe(200);
    expect(exactPrompts.size).toBe(200);
    expect(loosePrompts.size).toBe(200);
  });

  it("includes the spec's signature prompts in each pack", () => {
    const byId = new Map(NAWHO_BUILTIN_PACKS.map((p) => [p.id, p] as const));
    const promptTexts = (packId: string): string[] =>
      byId.get(packId)?.items.map((item) => item.prompt) ?? [];

    const chill = promptTexts("builtin-nawho-chill");
    expect(chill).toContain("Say \"I'm five minutes away\" while still choosing an outfit");
    expect(chill.some((p) => p.startsWith("Send \"Good morning family\" to the WhatsApp group"))).toBe(
      true,
    );
    expect(chill).toContain("Be asked to lead opening prayer because they look spiritual");
    expect(chill.some((p) => p.includes("voice note") && p.includes("last 11 minutes"))).toBe(true);
    expect(chill).toContain("Keep an ice-cream container full of stew in the freezer");

    const naija = promptTexts("builtin-nawho-naija");
    expect(naija).toContain(
      "Arrive 3 hours late to an Owambe and still ask for takeaway Jollof",
    );
    expect(naija).toContain(
      "Leave an Owambe with three takeaway packs and insist \"they gave it to me\"",
    );
    expect(naija).toContain(
      "Collect aso-ebi then mysteriously develop another commitment on party day",
    );
    expect(naija).toContain("Argue with a Lagos bus conductor and actually win");
    expect(naija).toContain("Japa quietly and only post from Heathrow");
    expect(naija).toContain("Start the generator then discover there's no fuel");

    const spicy = promptTexts("builtin-nawho-spicy");
    expect(spicy).toContain("Mysteriously vanish to the restroom when the bill lands");
    expect(spicy).toContain("Have 4 active talking stages and call themselves \"single\"");
    expect(spicy).toContain("Ghost someone for 3 weeks then reply \"sorry I was offline\"");
    expect(spicy).toContain("Claim soft life on Instagram while eating soaked garri at home");
    expect(spicy).toContain(
      "Fall in love during Detty December and forget their name by January 5th",
    );

    const global = promptTexts("builtin-nawho-global");
    expect(global).toHaveLength(50);
    expect(global).toContain("Miss the train by 30 seconds and blame everyone else on the platform");
    expect(global).toContain("Turn their camera off in a meeting and immediately start eating");
    expect(global).toContain("Ghost someone and later like their vacation photo");
  });
});

/* -------------------------------------------------------------------------- */
/* Initial state & intro                                                      */
/* -------------------------------------------------------------------------- */

describe("Na Who? initial state & intro phase", () => {
  it("starts in intro with the first prompt and default packs", () => {
    const { state } = start(CORE);
    expect(state.phase).toBe("intro");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(8);
    expect(state.config.roundCount).toBe(8);
    expect(state.currentPrompt).not.toBeNull();
    expect(state.currentPrompt?.id.startsWith("builtin-nawho-")).toBe(true);
    expect(state.packTitles).toEqual(["Chill & Relatable", "Lagos & Naija Chaos"]);
    expect(state.votes).toEqual({});
    expect(state.reveal).toBeNull();
    expect(state.timesCrowned).toEqual({});
    expect(isFinished(state)).toBe(false);
  });

  it("excludes moderating GMs from the table but keeps playing GMs competing", () => {
    const { state } = start([ADA, BEN, CY, PLAY_GM, MOD_GM]);
    const playerIds = viewOf(state, viewerOf(ADA)).players.map((p) => p.id);
    expect(playerIds).toEqual(["ada", "ben", "cy", "gm-play"]);
    expect(playerIds).not.toContain("gm-mod");

    const playGmView = projectState(state, viewerOf(PLAY_GM));
    expect(playGmView.isCompeting).toBe(true);
    expect(playGmView.players.some((p) => p.isGm && p.id === "gm-play")).toBe(true);
  });

  it("projects a secret-safe intro view", () => {
    const { state } = start(CORE);
    const adaView = viewOf(state, viewerOf(ADA));
    expect(adaView.phase).toBe("intro");
    expect(adaView.prompt?.prompt).toBe(state.currentPrompt?.prompt);
    expect(adaView.roundNumber).toBe(1);
    expect(adaView.totalRounds).toBe(8);
    expect(adaView.myVoteTargetId).toBeNull();
    expect(adaView.hasVoted).toBe(false);
    expect(adaView.canVote).toBe(false);
    expect(adaView.votedIds).toEqual([]);
    expect(adaView.reveal).toBeNull();
    expect(adaView.defend).toBeNull();
    expect(adaView.moderatorTally).toBeNull();
    expect(adaView.podium).toBeNull();
    expect(adaView.isCompeting).toBe(true);
    expect(adaView.isModerating).toBe(false);
    expect(adaView.canActAsGm).toBe(false);
    expect(adaView.config.allowSelfVote).toBe(true);
  });

  it("normalizes out-of-range or invalid config gracefully", () => {
    const ctx = makeCtx(CORE);
    const rawConfig = (partial: Record<string, unknown>): NaWhoConfig =>
      ({ ...DEFAULT_NAWHO_CONFIG, ...partial }) as unknown as NaWhoConfig;

    const normalized = createInitialState(
      ctx,
      rawConfig({
        packIds: [],
        roundCount: 99,
        voteSeconds: 2,
        defendSeconds: 12,
        allowSelfVote: false,
      }),
    ).state;
    expect(normalized.config.roundCount).toBe(15);
    expect(normalized.totalRounds).toBe(15);
    expect(normalized.config.voteSeconds).toBe(15);
    expect(normalized.config.defendSeconds).toBe(15);
    expect(normalized.config.allowSelfVote).toBe(false);
    expect(normalized.config.packIds).toEqual([
      "builtin-nawho-chill",
      "builtin-nawho-naija",
    ]);

    const lowDefend = createInitialState(ctx, rawConfig({ defendSeconds: 5 })).state;
    expect(lowDefend.config.defendSeconds).toBe(0);

    const highDefend = createInitialState(ctx, rawConfig({ defendSeconds: 18 })).state;
    expect(highDefend.config.defendSeconds).toBe(20);

    const exactDefend = createInitialState(ctx, rawConfig({ defendSeconds: 0 })).state;
    expect(exactDefend.config.defendSeconds).toBe(0);

    const clampedLow = createInitialState(
      ctx,
      rawConfig({ roundCount: 1, voteSeconds: 1 }),
    ).state;
    expect(clampedLow.config.roundCount).toBe(5);
    expect(clampedLow.config.voteSeconds).toBe(15);
  });

  it("skips malformed pack items and falls back to builtin packs", () => {
    const brokenPack = customPack("custom-broken", [], {
      items: [
        { id: "custom-broken-bad" } as unknown as NaWhoPrompt,
        {
          id: "custom-broken-1",
          prompt: "Be the one who always forgets the aux cable",
          category: "Custom",
          spice: "chill",
        },
      ],
      itemCount: 2,
    });
    const { state } = start(CORE, { packIds: ["custom-broken"] }, { packs: [brokenPack] });
    expect(state.currentPrompt?.id).toBe("custom-broken-1");
    expect(state.packTitles).toEqual(["Pack custom-broken"]);

    const wrongGame = customPack("foreign-pack", [{ prompt: "Something else" }], {
      gameId: "debate",
    });
    const { state: fallback } = start(CORE, { packIds: ["foreign-pack", "missing"] }, {
      packs: [wrongGame],
    });
    expect(fallback.packTitles).toEqual(["Chill & Relatable"]);
    expect(fallback.currentPrompt?.id.startsWith("builtin-nawho-chill-")).toBe(true);
  });

  it("loads only the selected pack when configured", () => {
    const { state } = start(CORE, { packIds: ["builtin-nawho-spicy"] });
    expect(state.packTitles).toEqual(["Spicy Table Shakers"]);
    expect(state.currentPrompt?.id.startsWith("builtin-nawho-spicy-")).toBe(true);
    expect(state.currentPrompt?.spice).toBe("spicy");
  });

  it("returns an empty leaderboard when nobody is competing", () => {
    const { state } = start([MOD_GM]);
    const board = getLeaderboard(state);
    expect(board.mode).toBe("individual");
    expect(board.entries).toEqual([]);
    const modView = viewOf(state, viewerOf(MOD_GM));
    expect(modView.players).toEqual([]);
    expect(modView.isModerating).toBe(true);
    expect(modView.canVote).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Intro -> Voting                                                            */
/* -------------------------------------------------------------------------- */

describe("Na Who? intro to voting transition", () => {
  it("only lets a GM start voting and schedules the voting timer", () => {
    const { ctx, state } = start(CORE);
    const playerAttempt = act(ctx, state, actorOf(ADA), { type: "gm_next" });
    expect(playerAttempt.error).toBeTruthy();
    expect(playerAttempt.state.phase).toBe("intro");

    const result = act(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
    const next = noError(result);
    expect(next.phase).toBe("voting");
    expect(next.paused).toBe(false);
    expect(next.votes).toEqual({});
    const timers = effectsOfType(result.effects, "schedule_timer");
    expect(timers).toHaveLength(1);
    expect(timers[0]).toMatchObject({
      timerId: NAWHO_VOTING_TIMER_ID,
      durationMs: 25_000,
    });
    expect(effectsOfType(result.effects, "cue_sound").some((e) => e.cue === "turn_start")).toBe(
      true,
    );

    const adaView = viewOf(next, viewerOf(ADA));
    expect(adaView.phase).toBe("voting");
    expect(adaView.canVote).toBe(true);
    expect(adaView.hasVoted).toBe(false);
    expect(adaView.eligibleVoterIds).toEqual(["ada", "ben", "cy"]);
    expect(adaView.eligibleVoterCount).toBe(3);
    expect(adaView.votedIds).toEqual([]);

    const modView = viewOf(next, viewerOf(MOD_GM));
    expect(modView.canVote).toBe(false);
    expect(modView.isCompeting).toBe(false);
    expect(modView.moderatorTally).toEqual({ totalVotes: 0, votes: [], counts: [] });
    expect(viewOf(next, STAGE_VIEWER).canVote).toBe(false);
  });

  it("ignores a stale expectedPhase on gm_next so a double-tap cannot skip a phase", () => {
    const { ctx, state } = start(CORE);
    expect(state.phase).toBe("intro");

    const stale = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "voting",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(state);
    expect(stale.state.phase).toBe("intro");

    const fresh = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(fresh.error).toBeUndefined();
    expect(fresh.state.phase).toBe("voting");

    // Replaying the intro action after the phase already moved on is a safe no-op.
    const replay = act(ctx, fresh.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(replay.error).toBeUndefined();
    expect(replay.state).toBe(fresh.state);
    expect(replay.state.phase).toBe("voting");
  });

  it("respects a custom vote timer", () => {
    const { ctx, state } = start(CORE, { voteSeconds: 45 });
    const result = handleAction(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
    const timers = effectsOfType(result.effects, "schedule_timer");
    expect(timers[0]?.durationMs).toBe(45_000);
  });
});

/* -------------------------------------------------------------------------- */
/* Casting votes & strict secret projection                                   */
/* -------------------------------------------------------------------------- */

describe("Na Who? voting & strict secret projection", () => {
  it("accepts votes from competing players and exposes only lock-in state", () => {
    const participants = [ADA, BEN, CY, DEE, PLAY_GM, MOD_GM];
    const { ctx, state: intro } = start(
      participants.map((p) => p),
      { defendSeconds: 0 },
    );
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    let current = vote(ctx, voting, ADA, BEN.id);
    current = vote(ctx, current, BEN, CY.id);
    current = vote(ctx, current, PLAY_GM, BEN.id);

    expect(current.phase).toBe("voting");
    expect(current.votes).toEqual({ ada: "ben", ben: "cy", "gm-play": "ben" });

    const adaView = viewOf(current, viewerOf(ADA));
    expect(adaView.myVoteTargetId).toBe("ben");
    expect(adaView.hasVoted).toBe(true);
    expect(adaView.canVote).toBe(true);
    expect(adaView.votedIds).toEqual(["ada", "ben", "gm-play"]);
    expect(adaView.votedCount).toBe(3);
    expect(adaView.eligibleVoterIds).toEqual(["ada", "ben", "cy", "dee", "gm-play"]);
    expect(adaView.reveal).toBeNull();
    expect(adaView.defend).toBeNull();
    expect(adaView.moderatorTally).toBeNull();

    const benView = viewOf(current, viewerOf(BEN));
    expect(benView.myVoteTargetId).toBe("cy");
    expect(benView.reveal).toBeNull();
    expect(benView.moderatorTally).toBeNull();

    const cyView = viewOf(current, viewerOf(CY));
    expect(cyView.myVoteTargetId).toBeNull();
    expect(cyView.hasVoted).toBe(false);
    expect(cyView.canVote).toBe(true);
    expect(cyView.moderatorTally).toBeNull();

    const playGmView = viewOf(current, viewerOf(PLAY_GM));
    expect(playGmView.isCompeting).toBe(true);
    expect(playGmView.canActAsGm).toBe(true);
    expect(playGmView.isModerating).toBe(false);
    expect(playGmView.myVoteTargetId).toBe("ben");
    expect(playGmView.moderatorTally).toBeNull();

    // Non-moderating players and playing GMs must never see whom others picked.
    const adaJson = JSON.stringify(adaView);
    expect(adaJson).not.toContain('"targetId"');
    expect(adaJson).not.toContain('"voterId"');
    expect(adaJson).not.toContain('"moderatorTally":{');
    const benJson = JSON.stringify(benView);
    expect(benJson).not.toContain('"targetId"');
    expect(benJson).not.toContain('"voterId"');
    expect(benJson).not.toContain('"ada":"ben"');
    const playGmJson = JSON.stringify(playGmView);
    expect(playGmJson).not.toContain('"targetId"');
    expect(playGmJson).not.toContain('"voterId"');

    // Stage receives lock-in counts only — never picks.
    const stageView = viewOf(current, STAGE_VIEWER);
    expect(stageView.myVoteTargetId).toBeNull();
    expect(stageView.hasVoted).toBe(false);
    expect(stageView.canVote).toBe(false);
    expect(stageView.isCompeting).toBe(false);
    expect(stageView.isModerating).toBe(false);
    expect(stageView.canActAsGm).toBe(false);
    expect(stageView.votedIds).toEqual(["ada", "ben", "gm-play"]);
    expect(stageView.votedCount).toBe(3);
    expect(stageView.moderatorTally).toBeNull();
    expect(stageView.reveal).toBeNull();
    const stageJson = JSON.stringify(stageView);
    expect(stageJson).not.toContain('"targetId"');
    expect(stageJson).not.toContain('"voterId"');
    expect(stageJson).not.toContain('"moderatorTally":{');

    // Moderating GMs get the full live secret tally.
    const modView = viewOf(current, viewerOf(MOD_GM));
    expect(modView.isModerating).toBe(true);
    expect(modView.isCompeting).toBe(false);
    expect(modView.canActAsGm).toBe(true);
    expect(modView.myVoteTargetId).toBeNull();
    expect(modView.votedIds).toEqual(["ada", "ben", "gm-play"]);
    expect(modView.moderatorTally).toEqual({
      totalVotes: 3,
      votes: [
        { voterId: "ada", voterNickname: "Ada", targetId: "ben", targetNickname: "Ben" },
        { voterId: "ben", voterNickname: "Ben", targetId: "cy", targetNickname: "Cy" },
        {
          voterId: "gm-play",
          voterNickname: "PlayGM",
          targetId: "ben",
          targetNickname: "Ben",
        },
      ],
      counts: [
        { targetId: "ben", targetNickname: "Ben", count: 2 },
        { targetId: "cy", targetNickname: "Cy", count: 1 },
      ],
    });
  });

  it("rejects invalid votes (phase, role, target, disconnection, self-vote rules)", () => {
    const { ctx, state: intro } = start(CORE);
    expect(
      act(ctx, intro, actorOf(ADA), { type: "cast_vote", targetId: BEN.id }).error,
    ).toBeTruthy();

    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    expect(
      act(ctx, voting, actorOf(MOD_GM), { type: "cast_vote", targetId: BEN.id }).error,
    ).toBeTruthy();
    expect(
      act(
        ctx,
        voting,
        { participantId: "outsider", isGm: false, gmMode: "playing" },
        { type: "cast_vote", targetId: BEN.id },
      ).error,
    ).toBeTruthy();
    expect(
      act(ctx, voting, actorOf(ADA), { type: "cast_vote", targetId: "ghost" }).error,
    ).toBeTruthy();
    expect(
      act(ctx, voting, actorOf(ADA), { type: "cast_vote", targetId: MOD_GM.id }).error,
    ).toBeTruthy();

    // Disconnected players cannot vote until they reconnect.
    const disconnected = handleParticipantChange(ctx, voting, {
      type: "disconnected",
      participantId: ADA.id,
    }).state;
    expect(
      act(ctx, disconnected, actorOf(ADA), { type: "cast_vote", targetId: BEN.id }).error,
    ).toBeTruthy();

    // Self-votes allowed by default.
    const selfVote = vote(ctx, voting, ADA, ADA.id);
    expect(selfVote.votes.ada).toBe("ada");
    expect(viewOf(selfVote, viewerOf(ADA)).myVoteTargetId).toBe("ada");

    // Self-votes rejected when disabled.
    const noSelf = startVoting(CORE, { allowSelfVote: false });
    expect(
      act(ctx, noSelf.state, actorOf(ADA), { type: "cast_vote", targetId: ADA.id }).error,
    ).toBeTruthy();
    const valid = vote(ctx, noSelf.state, ADA, BEN.id);
    expect(valid.votes.ada).toBe("ben");
  });

  it("lets a voter change their pick before reveal without leaking it", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    let current = vote(ctx, voting, ADA, BEN.id);
    expect(viewOf(current, viewerOf(ADA)).myVoteTargetId).toBe("ben");

    current = vote(ctx, current, ADA, CY.id);
    expect(current.votes.ada).toBe("cy");
    expect(viewOf(current, viewerOf(ADA)).myVoteTargetId).toBe("cy");
    expect(viewOf(current, viewerOf(BEN)).myVoteTargetId).toBeNull();
    expect(viewOf(current, viewerOf(BEN)).votedIds).toEqual(["ada"]);
    expect(viewOf(current, viewerOf(MOD_GM)).moderatorTally?.votes).toEqual([
      { voterId: "ada", voterNickname: "Ada", targetId: "cy", targetNickname: "Cy" },
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* Reveal, scoring & defend                                                   */
/* -------------------------------------------------------------------------- */

describe("Na Who? auto-reveal, timers & scoring", () => {
  it("auto-reveals when everyone connected has voted and pays +150 on a landslide", () => {
    const { ctx, state: intro } = start(CORE);
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    const afterAda = vote(ctx, voting, ADA, BEN.id);
    const afterBen = vote(ctx, afterAda, BEN, CY.id);
    const lastResult = act(ctx, afterBen, actorOf(CY), { type: "cast_vote", targetId: BEN.id });
    const revealed = noError(lastResult);

    expect(revealed.phase).toBe("reveal");
    expect(revealed.roundIndex).toBe(0);
    expect(revealed.defendActive).toBe(true);
    expect(effectsOfType(lastResult.effects, "clear_timer").some((e) => e.timerId === "voting")).toBe(
      true,
    );
    expect(effectsOfType(lastResult.effects, "cue_sound").some((e) => e.cue === "correct")).toBe(
      true,
    );
    const defendTimers = effectsOfType(lastResult.effects, "schedule_timer").filter(
      (e) => e.timerId === NAWHO_DEFEND_TIMER_ID,
    );
    expect(defendTimers).toHaveLength(1);
    expect(defendTimers[0]?.durationMs).toBe(15_000);

    // Scoring: Ada & Cy matched Ben -> +150 each; Ben gets 0 but is crowned.
    expect(revealed.participantScores).toEqual({ ada: 150, cy: 150 });
    expect(revealed.timesCrowned).toEqual({ ben: 1 });
    expect(revealed.history).toHaveLength(1);

    const adaReveal = viewOf(revealed, viewerOf(ADA)).reveal;
    expect(adaReveal).not.toBeNull();
    if (!adaReveal) throw new Error("expected reveal");
    expect(adaReveal.roundNumber).toBe(1);
    expect(adaReveal.totalVotes).toBe(3);
    expect(adaReveal.maxVotes).toBe(2);
    expect(adaReveal.landslide).toBe(true);
    expect(adaReveal.pointsPerMatchingVoter).toBe(150);
    expect(adaReveal.winnerIds).toEqual(["ben"]);
    expect(adaReveal.winners).toEqual([
      {
        id: "ben",
        nickname: "Ben",
        avatarColor: "sage",
        avatarIcon: "op_spark",
        voteCount: 2,
        percent: 67,
      },
    ]);
    expect(adaReveal.tallies.map((t) => t.targetId)).toEqual(["ben", "cy"]);
    expect(adaReveal.tallies[0]).toMatchObject({
      targetId: "ben",
      nickname: "Ben",
      voteCount: 2,
      percent: 67,
      isWinner: true,
      voterIds: ["ada", "cy"],
      voterNames: ["Ada", "Cy"],
    });
    expect(adaReveal.tallies[1]).toMatchObject({
      targetId: "cy",
      voteCount: 1,
      percent: 33,
      isWinner: false,
      voterIds: ["ben"],
      voterNames: ["Ben"],
    });
    expect(adaReveal.matchingVoterIds).toEqual(["ada", "cy"]);
    expect(adaReveal.myPointsAwarded).toBe(150);
    expect(adaReveal.iMatchedWinner).toBe(true);
    expect(adaReveal.iAmWinner).toBe(false);

    const benView = viewOf(revealed, viewerOf(BEN));
    expect(benView.reveal?.myPointsAwarded).toBe(0);
    expect(benView.reveal?.iMatchedWinner).toBe(false);
    expect(benView.reveal?.iAmWinner).toBe(true);
    expect(benView.defend).toEqual({
      active: true,
      endedByDisconnect: false,
      winnerIds: ["ben"],
      winnerNames: ["Ben"],
      seconds: 15,
      iAmDefending: true,
    });
    expect(benView.players.find((p) => p.id === "ben")).toMatchObject({
      score: 0,
      timesCrowned: 1,
    });

    const adaDefend = viewOf(revealed, viewerOf(ADA)).defend;
    expect(adaDefend?.active).toBe(true);
    expect(adaDefend?.iAmDefending).toBe(false);

    // Public reveal is now safe to expose to stage & moderating GM.
    const stageView = viewOf(revealed, STAGE_VIEWER);
    expect(stageView.reveal?.tallies[0]?.voterNames).toEqual(["Ada", "Cy"]);
    expect(stageView.reveal?.myPointsAwarded).toBe(0);
    expect(stageView.reveal?.iMatchedWinner).toBe(false);
    expect(stageView.reveal?.iAmWinner).toBe(false);
    expect(stageView.defend?.iAmDefending).toBe(false);
    expect(stageView.votedIds).toEqual([]);
    expect(stageView.myVoteTargetId).toBeNull();

    const modView = viewOf(revealed, viewerOf(MOD_GM));
    expect(modView.moderatorTally).toBeNull();
    expect(modView.reveal?.tallies[0]?.voteCount).toBe(2);
  });

  it("pays only +100 when the winner has less than 50% of votes", () => {
    const participants = [ADA, BEN, CY, DEE, EVE, MOD_GM];
    const { ctx, state: intro } = start(participants);
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    let current = voting;
    current = vote(ctx, current, ADA, BEN.id);
    current = vote(ctx, current, BEN, BEN.id);
    current = vote(ctx, current, CY, CY.id);
    current = vote(ctx, current, DEE, DEE.id);
    current = vote(ctx, current, EVE, EVE.id);

    expect(current.phase).toBe("reveal");
    const reveal = viewOf(current, viewerOf(ADA)).reveal;
    expect(reveal).not.toBeNull();
    if (!reveal) throw new Error("expected reveal");
    expect(reveal.totalVotes).toBe(5);
    expect(reveal.maxVotes).toBe(2);
    expect(reveal.landslide).toBe(false);
    expect(reveal.pointsPerMatchingVoter).toBe(100);
    expect(reveal.winnerIds).toEqual(["ben"]);
    expect(reveal.winners[0]?.percent).toBe(40);
    expect(current.participantScores).toEqual({ ada: 100, ben: 100 });
    expect(current.timesCrowned).toEqual({ ben: 1 });
    expect(viewOf(current, viewerOf(ADA)).defend?.active).toBe(true);
  });

  it("does not count a 2-2 tie (50% each) as a landslide — no +50 bonus", () => {
    const participants = [ADA, BEN, CY, DEE, MOD_GM];
    const { ctx, state: intro } = start(participants);
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    let current = voting;
    current = vote(ctx, current, ADA, BEN.id);
    current = vote(ctx, current, BEN, ADA.id);
    current = vote(ctx, current, CY, ADA.id);
    current = vote(ctx, current, DEE, BEN.id);

    expect(current.phase).toBe("reveal");
    const reveal = viewOf(current, viewerOf(ADA)).reveal;
    expect(reveal?.totalVotes).toBe(4);
    expect(reveal?.maxVotes).toBe(2);
    expect(reveal?.landslide).toBe(false);
    expect(reveal?.pointsPerMatchingVoter).toBe(100);
    expect(reveal?.winnerIds).toEqual(["ada", "ben"]);
    expect(reveal?.tallies.map((t) => t.targetId)).toEqual(["ada", "ben"]);
    expect(reveal?.tallies.every((t) => t.percent === 50 && t.isWinner)).toBe(true);
    expect(current.participantScores).toEqual({ ada: 100, ben: 100, cy: 100, dee: 100 });
    expect(current.timesCrowned).toEqual({ ada: 1, ben: 1 });
    expect(viewOf(current, viewerOf(ADA)).defend?.winnerNames).toEqual(["Ada", "Ben"]);
  });

  it("handles a three-way 1-1-1 tie with no landslide bonus", () => {
    const { ctx, state: intro } = start(CORE);
    const voting = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));

    let current = voting;
    current = vote(ctx, current, ADA, BEN.id);
    current = vote(ctx, current, BEN, CY.id);
    current = vote(ctx, current, CY, ADA.id);

    expect(current.phase).toBe("reveal");
    const reveal = viewOf(current, viewerOf(ADA)).reveal;
    expect(reveal?.totalVotes).toBe(3);
    expect(reveal?.maxVotes).toBe(1);
    expect(reveal?.landslide).toBe(false);
    expect(reveal?.pointsPerMatchingVoter).toBe(100);
    expect(reveal?.winnerIds).toEqual(["ada", "ben", "cy"]);
    expect(reveal?.tallies.map((t) => t.percent)).toEqual([33, 33, 33]);
    expect(current.participantScores).toEqual({ ada: 100, ben: 100, cy: 100 });
    expect(current.timesCrowned).toEqual({ ada: 1, ben: 1, cy: 1 });
  });

  it("reveals with zero votes when the voting timer expires", () => {
    const { state: voting } = startVoting(CORE);
    const result = handleTimer(voting, NAWHO_VOTING_TIMER_ID);
    const revealed = result.state;
    expect(revealed.phase).toBe("reveal");
    expect(revealed.participantScores).toEqual({});
    expect(revealed.timesCrowned).toEqual({});
    expect(revealed.defendActive).toBe(false);
    expect(effectsOfType(result.effects, "schedule_timer")).toHaveLength(0);

    const reveal = viewOf(revealed, viewerOf(ADA)).reveal;
    expect(reveal).not.toBeNull();
    expect(reveal?.totalVotes).toBe(0);
    expect(reveal?.maxVotes).toBe(0);
    expect(reveal?.winnerIds).toEqual([]);
    expect(reveal?.winners).toEqual([]);
    expect(reveal?.tallies).toEqual([]);
    expect(reveal?.landslide).toBe(false);
    expect(reveal?.pointsPerMatchingVoter).toBe(100);
    expect(reveal?.myPointsAwarded).toBe(0);
    expect(viewOf(revealed, viewerOf(ADA)).defend).toBeNull();
    expect(viewOf(revealed, STAGE_VIEWER).defend).toBeNull();
  });

  it("omits the defend countdown when defendSeconds is 0", () => {
    const setup = startVoting(CORE, { defendSeconds: 0 });
    let next = vote(setup.ctx, setup.state, ADA, BEN.id);
    next = vote(setup.ctx, next, BEN, CY.id);
    const last = act(setup.ctx, next, actorOf(CY), { type: "cast_vote", targetId: BEN.id });
    const revealed = noError(last);
    expect(revealed.phase).toBe("reveal");
    expect(revealed.defendActive).toBe(false);
    expect(
      effectsOfType(last.effects, "schedule_timer").some((e) => e.timerId === NAWHO_DEFEND_TIMER_ID),
    ).toBe(false);
    expect(viewOf(revealed, viewerOf(BEN)).defend).toBeNull();
  });

  it("supports a 20-second defend countdown", () => {
    const setup = startVoting(CORE, { defendSeconds: 20 });
    let next = vote(setup.ctx, setup.state, ADA, BEN.id);
    next = vote(setup.ctx, next, BEN, CY.id);
    const last = act(setup.ctx, next, actorOf(CY), { type: "cast_vote", targetId: BEN.id });
    const revealed = noError(last);
    const timers = effectsOfType(last.effects, "schedule_timer").filter(
      (e) => e.timerId === NAWHO_DEFEND_TIMER_ID,
    );
    expect(timers[0]?.durationMs).toBe(20_000);
    expect(viewOf(revealed, viewerOf(BEN)).defend).toMatchObject({
      active: true,
      seconds: 20,
      iAmDefending: true,
    });
  });

  it("pauses and resumes the voting timer without revealing while paused", () => {
    const { ctx, state: voting } = startVoting(CORE);
    const pauseAttempt = act(ctx, voting, actorOf(ADA), { type: "gm_pause_toggle" });
    expect(pauseAttempt.error).toBeTruthy();

    const pausedResult = act(ctx, voting, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    const paused = noError(pausedResult);
    expect(paused.paused).toBe(true);
    expect(effectsOfType(pausedResult.effects, "pause_timer")[0]?.timerId).toBe(
      NAWHO_VOTING_TIMER_ID,
    );

    // Paused timer expiry is a no-op and player votes are blocked until resumed.
    expect(handleTimer(paused, NAWHO_VOTING_TIMER_ID).state.phase).toBe("voting");
    expect(viewOf(paused, viewerOf(ADA)).canVote).toBe(false);
    expect(act(ctx, paused, actorOf(ADA), { type: "cast_vote", targetId: BEN.id }).error).toBeTruthy();

    const resumedResult = act(ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    const resumed = noError(resumedResult);
    expect(resumed.paused).toBe(false);
    expect(viewOf(resumed, viewerOf(ADA)).canVote).toBe(true);
    expect(act(ctx, resumed, actorOf(ADA), { type: "cast_vote", targetId: BEN.id }).error).toBeUndefined();
    expect(effectsOfType(resumedResult.effects, "resume_timer")[0]?.timerId).toBe(
      NAWHO_VOTING_TIMER_ID,
    );

    const revealed = handleTimer(resumed, NAWHO_VOTING_TIMER_ID).state;
    expect(revealed.phase).toBe("reveal");
  });

  it("runs, pauses, and ends the defend countdown", () => {
    const setup = startVoting(CORE);
    let next = vote(setup.ctx, setup.state, ADA, BEN.id);
    next = vote(setup.ctx, next, BEN, CY.id);
    const revealed = vote(setup.ctx, next, CY, BEN.id);
    expect(revealed.phase).toBe("reveal");
    expect(revealed.defendActive).toBe(true);

    // Non-GM cannot pause or end defence.
    expect(
      act(setup.ctx, revealed, actorOf(ADA), { type: "gm_pause_toggle" }).error,
    ).toBeTruthy();
    expect(act(setup.ctx, revealed, actorOf(ADA), { type: "gm_end_defend" }).error).toBeTruthy();

    const pausedResult = act(setup.ctx, revealed, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    const paused = noError(pausedResult);
    expect(paused.paused).toBe(true);
    expect(effectsOfType(pausedResult.effects, "pause_timer")[0]?.timerId).toBe(
      NAWHO_DEFEND_TIMER_ID,
    );
    expect(handleTimer(paused, NAWHO_DEFEND_TIMER_ID).state.defendActive).toBe(true);

    const resumed = noError(act(setup.ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(resumed.paused).toBe(false);

    // Defend timer expiry ends the spotlight but stays on reveal.
    const expired = handleTimer(resumed, NAWHO_DEFEND_TIMER_ID);
    expect(expired.state.phase).toBe("reveal");
    expect(expired.state.defendActive).toBe(false);
    expect(effectsOfType(expired.effects, "cue_sound").some((e) => e.cue === "buzz")).toBe(true);
    expect(viewOf(expired.state, viewerOf(BEN)).defend).toEqual({
      active: false,
      endedByDisconnect: false,
      winnerIds: ["ben"],
      winnerNames: ["Ben"],
      seconds: 15,
      iAmDefending: true,
    });
    expect(viewOf(expired.state, viewerOf(ADA)).defend?.active).toBe(false);

    // End-defend action works while active and clears the timer.
    const endedResult = act(setup.ctx, revealed, actorOf(MOD_GM), { type: "gm_end_defend" });
    const ended = noError(endedResult);
    expect(ended.defendActive).toBe(false);
    expect(effectsOfType(endedResult.effects, "clear_timer")[0]?.timerId).toBe(
      NAWHO_DEFEND_TIMER_ID,
    );
    expect(act(setup.ctx, ended, actorOf(MOD_GM), { type: "gm_end_defend" }).error).toBeTruthy();
    expect(
      act(setup.ctx, revealed, actorOf(ADA), { type: "gm_end_defend" }).error,
    ).toBeTruthy();
  });

  it("pays self-voters when the table crowns them", () => {
    const setup = startVoting(CORE);
    let next = vote(setup.ctx, setup.state, ADA, ADA.id);
    next = vote(setup.ctx, next, BEN, ADA.id);
    next = vote(setup.ctx, next, CY, ADA.id);

    expect(next.phase).toBe("reveal");
    expect(next.participantScores).toEqual({ ada: 150, ben: 150, cy: 150 });
    expect(next.timesCrowned).toEqual({ ada: 1 });
    const adaView = viewOf(next, viewerOf(ADA));
    expect(adaView.reveal?.iAmWinner).toBe(true);
    expect(adaView.reveal?.iMatchedWinner).toBe(true);
    expect(adaView.reveal?.myPointsAwarded).toBe(150);
  });
});

/* -------------------------------------------------------------------------- */
/* Round navigation, skips & podium                                           */
/* -------------------------------------------------------------------------- */

describe("Na Who? round progression, skips & final podium", () => {
  it("advances to a fresh voting round with a new prompt and cleared votes", () => {
    const setup = startVoting(CORE);
    const firstPromptId = setup.state.currentPrompt?.id;
    let next = playMajorityCrown(setup.ctx, setup.state, BEN);
    expect(next.phase).toBe("reveal");
    expect(getLeaderboard(next).entries.find((e) => e.id === "ada")?.delta).toBe(150);

    const advanceResult = act(setup.ctx, next, actorOf(MOD_GM), { type: "gm_next" });
    const round2 = noError(advanceResult);
    expect(round2.phase).toBe("voting");
    expect(round2.roundIndex).toBe(1);
    expect(round2.currentPrompt?.id).not.toBe(firstPromptId);
    expect(round2.votes).toEqual({});
    expect(round2.reveal).toBeNull();
    expect(round2.defendActive).toBe(false);
    expect(round2.paused).toBe(false);
    expect(round2.participantScores).toEqual({ ada: 150, cy: 150 });
    expect(effectsOfType(advanceResult.effects, "clear_all_timers")).toHaveLength(1);
    expect(
      effectsOfType(advanceResult.effects, "schedule_timer").some(
        (e) => e.timerId === NAWHO_VOTING_TIMER_ID && e.durationMs === 25_000,
      ),
    ).toBe(true);

    const round2View = viewOf(round2, viewerOf(ADA));
    expect(round2View.roundNumber).toBe(2);
    expect(round2View.reveal).toBeNull();
    expect(round2View.defend).toBeNull();
    expect(round2View.myVoteTargetId).toBeNull();
    expect(round2View.players.find((p) => p.id === "ada")).toMatchObject({
      score: 150,
      lastDelta: 0,
      timesCrowned: 0,
    });
    const board = getLeaderboard(round2);
    expect(board.entries.find((e) => e.id === "ben")?.delta).toBe(0);
    expect(board.entries.find((e) => e.id === "ben")?.score).toBe(0);
  });

  it("balances prompt drawing across the selected packs (round-robin)", () => {
    const setup = startVoting(CORE);
    const drawnIds: string[] = [];
    if (setup.state.currentPrompt) drawnIds.push(setup.state.currentPrompt.id);

    let current = setup.state;
    for (let round = 0; round < 4; round += 1) {
      current = playMajorityCrown(setup.ctx, current, BEN);
      expect(current.phase).toBe("reveal");
      const advance = act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      if (advance.error) break;
      current = advance.state;
      if (current.currentPrompt) drawnIds.push(current.currentPrompt.id);
    }

    expect(drawnIds).toHaveLength(5);
    const prefixes = drawnIds.map((id) => id.replace(/-\d+$/, ""));
    expect(prefixes).toEqual([
      "builtin-nawho-chill",
      "builtin-nawho-naija",
      "builtin-nawho-chill",
      "builtin-nawho-naija",
      "builtin-nawho-chill",
    ]);
  });

  it("skips prompts during intro and voting, but not during reveal", () => {
    const { ctx, state: intro } = start(CORE);
    const firstId = intro.currentPrompt?.id;

    const skipAttempt = act(ctx, intro, actorOf(ADA), { type: "gm_skip_prompt" });
    expect(skipAttempt.error).toBeTruthy();

    const introSkip = act(ctx, intro, actorOf(MOD_GM), { type: "gm_skip_prompt" });
    const afterIntroSkip = noError(introSkip);
    expect(afterIntroSkip.phase).toBe("intro");
    expect(afterIntroSkip.currentPrompt?.id).not.toBe(firstId);
    expect(effectsOfType(introSkip.effects, "cue_sound").some((e) => e.cue === "skip")).toBe(true);

    const voting = noError(act(ctx, afterIntroSkip, actorOf(MOD_GM), { type: "gm_next" }));
    const voted = vote(ctx, voting, ADA, BEN.id);
    const votingPromptId = voted.currentPrompt?.id;

    const votingSkipResult = act(ctx, voted, actorOf(MOD_GM), { type: "gm_skip_prompt" });
    const afterVotingSkip = noError(votingSkipResult);
    expect(afterVotingSkip.phase).toBe("voting");
    expect(afterVotingSkip.currentPrompt?.id).not.toBe(votingPromptId);
    expect(afterVotingSkip.votes).toEqual({});
    expect(afterVotingSkip.paused).toBe(false);
    expect(
      effectsOfType(votingSkipResult.effects, "clear_timer").some(
        (e) => e.timerId === NAWHO_VOTING_TIMER_ID,
      ),
    ).toBe(true);
    expect(
      effectsOfType(votingSkipResult.effects, "schedule_timer").some(
        (e) => e.timerId === NAWHO_VOTING_TIMER_ID,
      ),
    ).toBe(true);

    const revealed = playMajorityCrown(ctx, afterVotingSkip, BEN);
    expect(revealed.phase).toBe("reveal");
    expect(act(ctx, revealed, actorOf(MOD_GM), { type: "gm_skip_prompt" }).error).toBeTruthy();
  });

  it("never runs out of prompts with a tiny custom pack", () => {
    const tiny = customPack("tiny-pack", [
      { prompt: "Show up late to their own surprise party", spice: "chill" },
      { prompt: "Ask for extra meat at a stranger's wedding", spice: "spicy" },
    ]);
    const { ctx, state } = start(CORE, { packIds: ["tiny-pack"], roundCount: 5 }, {
      packs: [tiny],
    });
    expect(state.currentPrompt?.id.startsWith("tiny-pack-")).toBe(true);

    let current = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    for (let round = 0; round < 5; round += 1) {
      expect(current.currentPrompt?.id.startsWith("tiny-pack-")).toBe(true);
      current = playMajorityCrown(ctx, current, BEN);
      expect(current.phase).toBe("reveal");
      const advance = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      current = noError(advance);
    }
    expect(current.phase).toBe("final_podium");
    expect(current.history).toHaveLength(5);
  });

  it("refreshes stored podium fields when the champions leave on final_podium (R6-11)", () => {
    const setup = startVoting(CORE, { roundCount: 5 });
    let current = setup.state;
    for (let round = 0; round < 5; round += 1) {
      expect(current.phase).toBe("voting");
      current = playMajorityCrown(setup.ctx, current, BEN);
      expect(current.phase).toBe("reveal");
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("final_podium");
    expect(viewOf(current, STAGE_VIEWER).podium?.winnerLabel).toContain("Ada");

    const leftAda = handleParticipantChange(setup.ctx, current, {
      type: "left",
      participantId: "ada",
    });
    expect((leftAda.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const leftCy = handleParticipantChange(setup.ctx, leftAda.state, {
      type: "left",
      participantId: "cy",
    });
    expect((leftCy.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const podium = viewOf(leftCy.state, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).not.toContain("Ada");
    expect(podium?.winnerLabel).toBe("Pure Vibes");
    expect(podium?.summary).not.toContain("Ada");
  });

  it("plays a full 5-round game, crowns a winner, and commits the final result once", () => {
    const setup = startVoting(CORE, { roundCount: 5 });
    let current = setup.state;
    const commitEffects: GameEffect[] = [];

    for (let round = 0; round < 5; round += 1) {
      expect(current.phase).toBe("voting");
      current = playMajorityCrown(setup.ctx, current, BEN);
      expect(current.phase).toBe("reveal");
      const nextResult = act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      for (const effect of nextResult.effects ?? []) {
        if (effect.type === "commit_result") commitEffects.push(effect);
      }
      current = noError(nextResult);
    }

    expect(current.phase).toBe("final_podium");
    expect(isFinished(current)).toBe(true);
    expect(commitEffects).toHaveLength(1);

    const finalResult = commitEffects[0];
    if (!finalResult || finalResult.type !== "commit_result") {
      throw new Error("expected commit_result effect");
    }
    expect(finalResult.result.gameId).toBe("nawho");
    expect(finalResult.result.standings).toEqual([
      { participantId: "ada", rawScore: 750, rank: 1 },
      { participantId: "cy", rawScore: 750, rank: 1 },
      { participantId: "ben", rawScore: 0, rank: 3 },
    ]);
    expect(finalResult.result.summary).toBe("Ada & Cy tied at the top with 750 points!");
    expect(finalResult.result.highlights).toEqual([
      { label: "Main Character of the Night", value: "Ben (5x crowned)" },
      { label: "Landslide Rounds", value: "5 of 5" },
      { label: "Votes Cast", value: "15" },
      { label: "Rounds Played", value: "5" },
    ]);

    const adaView = viewOf(current, viewerOf(ADA));
    expect(adaView.phase).toBe("final_podium");
    expect(adaView.prompt).toBeNull();
    expect(adaView.reveal).toBeNull();
    expect(adaView.defend).toBeNull();
    expect(adaView.podium).toEqual({
      winnerLabel: "Ada & Cy",
      summary: "Ada & Cy tied at the top with 750 points!",
      highlights: [
        { label: "Main Character of the Night", value: "Ben (5x crowned)" },
        { label: "Landslide Rounds", value: "5 of 5" },
        { label: "Votes Cast", value: "15" },
        { label: "Rounds Played", value: "5" },
      ],
      mainCharacter: {
        playerIds: ["ben"],
        names: ["Ben"],
        timesCrowned: 5,
      },
      roundsPlayed: 5,
    });
    expect(adaView.players.find((p) => p.id === "ada")?.score).toBe(750);
    expect(adaView.players.find((p) => p.id === "ben")?.timesCrowned).toBe(5);

    // Stage gets the same public podium.
    const stageView = viewOf(current, STAGE_VIEWER);
    expect(stageView.podium?.winnerLabel).toBe("Ada & Cy");
    expect(stageView.podium?.mainCharacter?.names).toEqual(["Ben"]);

    // Leaderboard after the final round (deltas intact until next round starts).
    const board = getLeaderboard(current);
    expect(board.title).toBe("Na Who? Standings");
    expect(board.unit).toBe("pts");
    expect(board.mode).toBe("individual");
    expect(board.subtitle).toBe("Chill & Relatable · Lagos & Naija Chaos");
    expect(board.entries).toHaveLength(3);
    expect(board.entries[0]).toMatchObject({
      id: "ada",
      score: 750,
      delta: 150,
      rank: 1,
      badge: "Leading",
      meta: { timesCrowned: 0 },
    });
    expect(board.entries[1]).toMatchObject({
      id: "cy",
      score: 750,
      delta: 150,
      rank: 1,
      badge: "Leading",
      meta: { timesCrowned: 0 },
    });
    expect(board.entries[2]).toMatchObject({
      id: "ben",
      score: 0,
      delta: 0,
      rank: 3,
      meta: { timesCrowned: 5 },
    });
    expect(board.entries[2]?.badge).toBeUndefined();
    expect(board.entries[2]?.previousRank).toBe(3);

    // No further transitions from final_podium and no duplicate commit.
    const again = act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(again.error).toBeTruthy();
    expect(again.state).toBe(current);
    expect(effectsOfType(again.effects, "commit_result")).toHaveLength(0);
    expect(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();
  });

  it("awards Main Character of the Night separately from the points leader (and handles ties)", () => {
    const setup = startVoting(CORE, { roundCount: 5 });
    let current = setup.state;
    const targets = [BEN, BEN, CY, CY, ADA];
    for (const target of targets) {
      current = playMajorityCrown(setup.ctx, current, target);
      expect(current.phase).toBe("reveal");
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }

    expect(current.phase).toBe("final_podium");
    const podium = viewOf(current, viewerOf(ADA)).podium;
    expect(podium?.winnerLabel).toBe("Ada");
    expect(podium?.summary).toBe("Ada read the table best with 600 points!");
    expect(podium?.mainCharacter).toEqual({
      playerIds: ["ben", "cy"],
      names: ["Ben", "Cy"],
      timesCrowned: 2,
    });
    expect(podium?.highlights[0]).toEqual({
      label: "Main Character of the Night",
      value: "Ben & Cy (2x crowned)",
    });
    expect(current.participantScores).toEqual({ ada: 600, ben: 450, cy: 450 });
    expect(current.timesCrowned).toEqual({ ada: 1, ben: 2, cy: 2 });
  });

  it("handles a zero-score finish and zero-vote rounds gracefully", () => {
    const setup = startVoting(CORE, { roundCount: 5, defendSeconds: 0 });
    let current = setup.state;
    for (let round = 0; round < 5; round += 1) {
      expect(current.phase).toBe("voting");
      current = handleTimer(current, NAWHO_VOTING_TIMER_ID).state;
      expect(current.phase).toBe("reveal");
      expect(viewOf(current, viewerOf(ADA)).defend).toBeNull();
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("final_podium");
    const podium = viewOf(current, viewerOf(ADA)).podium;
    expect(podium?.winnerLabel).toBe("Pure Vibes");
    expect(podium?.summary).toBe("Nobody scored a point — the table was pure chaos.");
    expect(podium?.mainCharacter).toBeNull();
    expect(podium?.highlights[0]).toEqual({
      label: "Main Character of the Night",
      value: "Nobody got crowned",
    });
    expect(podium?.highlights[1]).toEqual({ label: "Landslide Rounds", value: "0 of 5" });
    const board = getLeaderboard(current);
    expect(board.entries.every((entry) => entry.score === 0 && entry.rank === 1)).toBe(true);
  });

  it("commits a result even with no competing players", () => {
    const setup = start([MOD_GM], { roundCount: 5, defendSeconds: 0 });
    const ctx = setup.ctx;
    let current = noError(act(ctx, setup.state, actorOf(MOD_GM), { type: "gm_next" }));
    let commit: GameEffect | undefined;
    for (let round = 0; round < 5; round += 1) {
      current = handleTimer(current, NAWHO_VOTING_TIMER_ID).state;
      const result = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
      for (const effect of result.effects ?? []) {
        if (effect.type === "commit_result") commit = effect;
      }
      current = noError(result);
    }
    expect(current.phase).toBe("final_podium");
    expect(commit?.type).toBe("commit_result");
    if (commit?.type === "commit_result") {
      expect(commit.result.standings).toEqual([]);
      expect(commit.result.summary).toBe("No one made it to the table.");
    }
    const podium = viewOf(current, viewerOf(MOD_GM)).podium;
    expect(podium?.winnerLabel).toBe("Nobody");
    expect(podium?.summary).toBe("No one made it to the table.");
  });
});

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

describe("Na Who? leaderboard snapshot", () => {
  it("tracks scores, deltas, ranks and crowns across rounds", () => {
    const setup = startVoting(CORE);
    let current = playMajorityCrown(setup.ctx, setup.state, BEN);

    const revealBoard = getLeaderboard(current);
    expect(revealBoard.entries.map((entry) => entry.id)).toEqual(["ada", "cy", "ben"]);
    expect(revealBoard.entries[0]).toMatchObject({
      score: 150,
      delta: 150,
      rank: 1,
      previousRank: 1,
      badge: "Leading",
    });
    expect(revealBoard.entries[2]).toMatchObject({
      score: 0,
      delta: 0,
      rank: 3,
      previousRank: 1,
      meta: { timesCrowned: 1 },
    });

    // Round 2: crown Cy so Ada extends the lead while Ben & Cy tie behind her.
    current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    current = playMajorityCrown(setup.ctx, current, CY);
    expect(current.participantScores).toEqual({ ada: 300, ben: 150, cy: 150 });
    const round2Board = getLeaderboard(current);
    expect(round2Board.entries.map((entry) => entry.id)).toEqual(["ada", "ben", "cy"]);
    expect(round2Board.entries[0]).toMatchObject({
      id: "ada",
      score: 300,
      rank: 1,
      delta: 150,
      previousRank: 1,
      badge: "Leading",
    });
    expect(round2Board.entries[1]).toMatchObject({
      id: "ben",
      score: 150,
      delta: 150,
      rank: 2,
      previousRank: 3,
    });
    expect(round2Board.entries[2]).toMatchObject({
      id: "cy",
      score: 150,
      delta: 0,
      rank: 2,
      previousRank: 1,
    });
    expect(round2Board.entries[2]?.badge).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Graceful participant changes                                               */
/* -------------------------------------------------------------------------- */

describe("Na Who? participant change handling", () => {
  it("lets a late joiner vote before auto-reveal fires", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);

    const joinedResult = handleParticipantChange(ctx, state, {
      type: "joined",
      participant: FIFI,
    });
    state = joinedResult.state;
    expect(viewOf(state, viewerOf(FIFI)).canVote).toBe(true);
    expect(viewOf(state, viewerOf(FIFI)).players.map((p) => p.id)).toContain("fifi");

    state = vote(ctx, state, BEN, CY.id);
    state = vote(ctx, state, CY, BEN.id);
    expect(state.phase).toBe("voting");
    expect(viewOf(state, viewerOf(FIFI)).votedIds).toEqual(["ada", "ben", "cy"]);

    const last = act(ctx, state, actorOf(FIFI), { type: "cast_vote", targetId: BEN.id });
    state = noError(last);
    expect(state.phase).toBe("reveal");
    const reveal = viewOf(state, viewerOf(ADA)).reveal;
    expect(reveal?.totalVotes).toBe(4);
    expect(reveal?.winnerIds).toEqual(["ben"]);
    expect(reveal?.tallies[0]?.voterIds).toEqual(["ada", "cy", "fifi"]);
  });

  it("does not auto-reveal when an un-voted holdout disconnects mid-voting (reload/blip safe)", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    state = vote(ctx, state, BEN, CY.id);
    state = vote(ctx, state, CY, BEN.id);
    expect(state.phase).toBe("voting");
    expect(viewOf(state, viewerOf(ADA)).eligibleVoterCount).toBe(4);

    const disconnectResult = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: DEE.id,
    });
    state = disconnectResult.state;
    expect(state.phase).toBe("voting");
    expect(viewOf(state, viewerOf(DEE)).players.find((p) => p.id === "dee")?.connected).toBe(
      false,
    );

    // Reconnecting restores their vote right and the round can finish cleanly.
    const reconnected = handleParticipantChange(ctx, state, {
      type: "reconnected",
      participantId: DEE.id,
    }).state;
    expect(
      viewOf(reconnected, viewerOf(DEE)).players.find((p) => p.id === "dee")?.connected,
    ).toBe(true);
    state = vote(ctx, reconnected, DEE, BEN.id);
    expect(state.phase).toBe("reveal");
    expect(viewOf(state, viewerOf(ADA)).reveal?.totalVotes).toBe(4);
  });

  it("auto-reveals when a player who already voted disconnects and the rest are done", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    state = vote(ctx, state, BEN, CY.id);
    // CY hasn't voted and drops — voting stays open (reload-safe).
    state = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: CY.id,
    }).state;
    expect(state.phase).toBe("voting");
    // DEE also hasn't voted and drops — still open.
    state = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: DEE.id,
    }).state;
    expect(state.phase).toBe("voting");

    // Now ADA (who already voted) drops; the only connected player left (BEN) has voted.
    const adaDrop = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: ADA.id,
    });
    expect(adaDrop.state.phase).toBe("reveal");
  });

  it("never auto-closes voting while paused, and closes on resume if everyone already voted", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(state.paused).toBe(true);

    const kicked = handleParticipantChange(ctx, state, { type: "left", participantId: CY.id });
    state = kicked.state;
    expect(state.phase).toBe("voting");
    expect(state.paused).toBe(true);

    const resumedResult = act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    const resumed = noError(resumedResult);
    expect(resumed.paused).toBe(false);
    // Nobody has voted yet, so it stays in voting and resumes the timer.
    expect(resumed.phase).toBe("voting");
    expect(
      effectsOfType(resumedResult.effects, "resume_timer").some(
        (e) => e.timerId === NAWHO_VOTING_TIMER_ID,
      ),
    ).toBe(true);
  });

  it("closes voting cleanly on resume when all remaining players voted while paused", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, CY.id);
    state = vote(ctx, state, BEN, CY.id);
    state = vote(ctx, state, CY, BEN.id);
    state = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(state.paused).toBe(true);

    // Kicking the un-voted player while paused must not close the round early.
    const kicked = handleParticipantChange(ctx, state, { type: "left", participantId: DEE.id });
    expect(kicked.state.phase).toBe("voting");
    expect(kicked.state.paused).toBe(true);

    const resumedResult = act(ctx, kicked.state, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    const resumed = noError(resumedResult);
    expect(resumed.phase).toBe("reveal");
    expect(effectsOfType(resumedResult.effects, "clear_timer").some(
      (e) => e.timerId === NAWHO_VOTING_TIMER_ID,
    )).toBe(true);
  });

  it("does not award the landslide bonus for a lone vote on partial turnout (1 of 3)", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, MOD_GM], { roundCount: 5 });
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    expect(state.phase).toBe("voting");
    const timedOut = handleTimer(state, NAWHO_VOTING_TIMER_ID).state;
    expect(timedOut.phase).toBe("reveal");
    const reveal = viewOf(timedOut, viewerOf(ADA)).reveal;
    expect(reveal?.totalVotes).toBe(1);
    expect(reveal?.maxVotes).toBe(1);
    expect(reveal?.landslide).toBe(false);
    expect(reveal?.pointsPerMatchingVoter).toBe(100);
    expect(timedOut.participantScores).toEqual({ ada: 100 });
  });

  it("recycles a 1-prompt custom pack without leaking built-in Chill prompts", () => {
    const single = customPack("one-pack", [
      { prompt: "Show up late to their own surprise party", spice: "chill" },
    ]);
    const { ctx, state } = start(CORE, { packIds: ["one-pack"], roundCount: 5 }, {
      packs: [single],
    });
    let current = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    for (let round = 0; round < 5; round += 1) {
      expect(current.currentPrompt?.id).toBe("one-pack-1");
      current = playMajorityCrown(ctx, current, BEN);
      expect(current.phase).toBe("reveal");
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("final_podium");
    expect(current.history).toHaveLength(5);
    expect(current.history.every((entry) => entry.prompt.id === "one-pack-1")).toBe(true);
  });

  it("does not auto-reveal on disconnect while a connected player still hasn't voted", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);

    state = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: BEN.id,
    }).state;
    expect(state.phase).toBe("voting");
    const view = viewOf(state, viewerOf(ADA));
    expect(view.eligibleVoterIds).toEqual(["ada", "cy", "dee"]);
    expect(view.votedCount).toBe(1);
  });

  it("cleans up votes when a player leaves and auto-reveals if the rest are done", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    state = vote(ctx, state, BEN, ADA.id);
    expect(state.phase).toBe("voting");

    const leftResult = handleParticipantChange(ctx, state, {
      type: "left",
      participantId: CY.id,
    });
    state = leftResult.state;
    expect(state.phase).toBe("reveal");
    expect(state.roster.some((p) => p.id === "cy")).toBe(false);
    const reveal = viewOf(state, viewerOf(ADA)).reveal;
    expect(reveal?.totalVotes).toBe(2);
    expect(reveal?.winnerIds).toEqual(["ada", "ben"]);
    expect(reveal?.landslide).toBe(false);
    expect(reveal?.pointsPerMatchingVoter).toBe(100);
    expect(state.participantScores).toEqual({ ada: 100, ben: 100 });
    expect(getLeaderboard(state).entries.map((entry) => entry.id)).toEqual(["ada", "ben"]);
  });

  it("drops votes by and for a player who switches from competing to moderating", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    state = vote(ctx, state, CY, BEN.id);
    state = vote(ctx, state, DEE, CY.id);
    expect(Object.keys(state.votes)).toHaveLength(3);

    const gmChange = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: BEN.id,
      isGm: true,
      gmMode: "moderating",
    });
    state = gmChange.state;
    // Ben's own vote (none) and votes targeting Ben (Ada & Cy) are removed.
    expect(state.votes).toEqual({ dee: "cy" });
    expect(state.phase).toBe("voting");

    const benView = viewOf(state, {
      kind: "participant",
      participantId: BEN.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(benView.isModerating).toBe(true);
    expect(benView.isCompeting).toBe(false);
    expect(benView.canVote).toBe(false);
    expect(benView.myVoteTargetId).toBeNull();
    expect(benView.players.map((p) => p.id)).toEqual(["ada", "cy", "dee"]);
    expect(benView.moderatorTally).toEqual({
      totalVotes: 1,
      votes: [{ voterId: "dee", voterNickname: "Dee", targetId: "cy", targetNickname: "Cy" }],
      counts: [{ targetId: "cy", targetNickname: "Cy", count: 1 }],
    });

    // Remaining players can vote again; once all three are in, the room reveals.
    state = vote(ctx, state, ADA, CY.id);
    state = vote(ctx, state, CY, CY.id);
    expect(state.phase).toBe("reveal");
    expect(viewOf(state, viewerOf(ADA)).reveal?.totalVotes).toBe(3);
  });

  it("adds a moderating GM who switches to playing mid-voting and waits for them", () => {
    const fresh = startVoting([ADA, BEN, CY, MOD_GM]);
    let voting = vote(fresh.ctx, fresh.state, ADA, BEN.id);
    const changed = handleParticipantChange(fresh.ctx, voting, {
      type: "gm_changed",
      participantId: MOD_GM.id,
      isGm: true,
      gmMode: "playing",
    });
    voting = changed.state;
    expect(voting.phase).toBe("voting");
    const modView = viewOf(voting, {
      kind: "participant",
      participantId: MOD_GM.id,
      isGm: true,
      gmMode: "playing",
    });
    expect(modView.isCompeting).toBe(true);
    expect(modView.canVote).toBe(true);
    expect(modView.isModerating).toBe(false);
    expect(modView.players.map((p) => p.id)).toContain("gm-mod");

    voting = vote(fresh.ctx, voting, BEN, CY.id);
    voting = vote(fresh.ctx, voting, CY, BEN.id);
    expect(voting.phase).toBe("voting");
    const last = act(fresh.ctx, voting, actorOf(MOD_GM), { type: "cast_vote", targetId: BEN.id });
    voting = noError(last);
    expect(voting.phase).toBe("reveal");
    expect(voting.participantScores).toEqual({ ada: 150, cy: 150, "gm-mod": 150 });
  });

  it("applies profile updates and handles competing-status updates gracefully", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Adaeze", avatarColor: "plum", avatarIcon: "op_rico" },
    }).state;
    expect(viewOf(renamed, viewerOf(BEN)).players.find((p) => p.id === "ada")).toMatchObject({
      nickname: "Adaeze",
      avatarColor: "plum",
      avatarIcon: "op_rico",
    });

    // A profile update that flips a competitor into a moderating GM cleans votes.
    const demoted = handleParticipantChange(ctx, renamed, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Adaeze", isGm: true, gmMode: "moderating" },
    }).state;
    expect(demoted.votes).toEqual({});
    expect(
      viewOf(demoted, {
        kind: "participant",
        participantId: ADA.id,
        isGm: true,
        gmMode: "moderating",
      }).isModerating,
    ).toBe(true);
    expect(viewOf(demoted, viewerOf(BEN)).players.map((p) => p.id)).toEqual(["ben", "cy"]);
  });

  it("ends the defend countdown if every crowned winner leaves, keeping the snapshot", () => {
    const setup = startVoting(CORE);
    let state = playMajorityCrown(setup.ctx, setup.state, BEN);
    expect(state.phase).toBe("reveal");
    expect(state.defendActive).toBe(true);

    const leftResult = handleParticipantChange(setup.ctx, state, {
      type: "left",
      participantId: BEN.id,
    });
    state = leftResult.state;
    expect(state.defendActive).toBe(false);
    expect(effectsOfType(leftResult.effects, "clear_timer").some(
      (e) => e.timerId === NAWHO_DEFEND_TIMER_ID,
    )).toBe(true);
    expect(state.phase).toBe("reveal");

    const view = viewOf(state, viewerOf(ADA));
    expect(view.reveal?.winners[0]?.nickname).toBe("Ben");
    expect(view.reveal?.tallies[0]?.voterNames).toEqual(["Ada", "Cy"]);
    expect(view.defend).toEqual({
      active: false,
      endedByDisconnect: true,
      endedReason: "left",
      winnerIds: ["ben"],
      winnerNames: ["Ben"],
      seconds: 15,
      iAmDefending: false,
    });

    // The game can still finish cleanly after the winner left.
    const next = noError(act(setup.ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
    expect(next.phase).toBe("voting");
    expect(next.roundIndex).toBe(1);
  });

  it("ignores participant events for unknown participants", () => {
    const { ctx, state } = start(CORE);
    const result = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "ghost",
    });
    expect(result.state.phase).toBe("intro");
    expect(result.error).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Round 2 live regressions                                                   */
/* -------------------------------------------------------------------------- */

describe("Na Who? Round 2 defend spotlight regressions", () => {
  /** 1-1-1 tie across Ada, Ben and Cy with a 15s defend spotlight running. */
  function threeWayTie() {
    const setup = startVoting(CORE);
    let state = vote(setup.ctx, setup.state, ADA, BEN.id);
    state = vote(setup.ctx, state, BEN, CY.id);
    state = vote(setup.ctx, state, CY, ADA.id);
    return { ctx: setup.ctx, state };
  }

  it("drops a kicked or disconnected tied winner from the defend spotlight banner", () => {
    const setup = threeWayTie();
    expect(setup.state.phase).toBe("reveal");
    expect(setup.state.defendActive).toBe(true);

    // Cy disconnects from the tie: the spotlight keeps running for Ada & Ben only.
    const afterCy = handleParticipantChange(setup.ctx, setup.state, {
      type: "disconnected",
      participantId: CY.id,
    }).state;
    expect(afterCy.defendActive).toBe(true);

    const adaDefend = viewOf(afterCy, viewerOf(ADA)).defend;
    expect(adaDefend).toMatchObject({
      active: true,
      endedByDisconnect: false,
      winnerIds: ["ada", "ben"],
      winnerNames: ["Ada", "Ben"],
      iAmDefending: true,
    });
    expect(adaDefend?.endedReason).toBeUndefined();
    // Big Screen never names Cy while she's away from the table.
    expect(viewOf(afterCy, STAGE_VIEWER).defend?.winnerNames).toEqual(["Ada", "Ben"]);
    // Cy is no longer on the spot herself.
    expect(viewOf(afterCy, viewerOf(CY)).defend?.iAmDefending).toBe(false);

    // Ben is kicked: only Ada is left defending.
    const afterBen = handleParticipantChange(setup.ctx, afterCy, {
      type: "left",
      participantId: BEN.id,
    }).state;
    expect(afterBen.defendActive).toBe(true);
    expect(viewOf(afterBen, viewerOf(ADA)).defend).toMatchObject({
      active: true,
      winnerIds: ["ada"],
      winnerNames: ["Ada"],
    });
    expect(viewOf(afterBen, STAGE_VIEWER).defend?.winnerNames).toEqual(["Ada"]);

    // Once every crowned winner is gone the spotlight ends and keeps the snapshot.
    const afterAda = handleParticipantChange(setup.ctx, afterBen, {
      type: "left",
      participantId: ADA.id,
    }).state;
    expect(afterAda.defendActive).toBe(false);
    const endedDefend = viewOf(afterAda, STAGE_VIEWER).defend;
    expect(endedDefend).toMatchObject({
      active: false,
      endedByDisconnect: true,
      endedReason: "left",
      winnerIds: ["ada", "ben", "cy"],
      winnerNames: ["Ada", "Ben", "Cy"],
    });
    expect(naWhoDefendOutcome(endedDefend!)).toBe("left");
  });

  it("blames a host switching to moderating on the copy, not a table exit", () => {
    const setup = startVoting(CORE);
    let state = vote(setup.ctx, setup.state, ADA, BEN.id);
    state = vote(setup.ctx, state, BEN, CY.id);
    state = vote(setup.ctx, state, CY, BEN.id);
    expect(state.phase).toBe("reveal");
    expect(state.defendActive).toBe(true);

    // Ben (the crowned winner) flips himself to a moderating GM mid-defend.
    const demoted = handleParticipantChange(setup.ctx, state, {
      type: "gm_changed",
      participantId: BEN.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(demoted.defendActive).toBe(false);
    expect(demoted.defendEndedByDisconnect).toBe(true);
    expect(demoted.defendEndedReason).toBe("moderating");

    const defend = viewOf(demoted, viewerOf(ADA)).defend!;
    expect(defend).toEqual({
      active: false,
      endedByDisconnect: true,
      endedReason: "moderating",
      winnerIds: ["ben"],
      winnerNames: ["Ben"],
      seconds: 15,
      iAmDefending: false,
    });
    expect(naWhoDefendOutcome(defend)).toBe("moderating");
    expect(naWhoDefendEndedPhoneCopy(defend)).toBe(
      "Spotlight ended — host switched to moderating.",
    );
    expect(naWhoDefendEndedStageCopy(defend)).toBe("Host switched to moderating");

    // A genuine table exit keeps the original "left the table" copy.
    const leftSetup = startVoting(CORE);
    let leftState = vote(leftSetup.ctx, leftSetup.state, ADA, BEN.id);
    leftState = vote(leftSetup.ctx, leftState, BEN, CY.id);
    leftState = vote(leftSetup.ctx, leftState, CY, BEN.id);
    const exited = handleParticipantChange(leftSetup.ctx, leftState, {
      type: "disconnected",
      participantId: BEN.id,
    }).state;
    const exitedDefend = viewOf(exited, viewerOf(ADA)).defend!;
    expect(exitedDefend.endedReason).toBe("left");
    expect(naWhoDefendEndedPhoneCopy(exitedDefend)).toBe(
      "Spotlight ended — the crowned player left the table.",
    );
    expect(naWhoDefendEndedStageCopy(exitedDefend)).toBe("The crowned player left the table");

    // A tied winner switching to moderating only drops them from the live banner.
    const tieSetup = threeWayTie();
    const tiedDemoted = handleParticipantChange(tieSetup.ctx, tieSetup.state, {
      type: "gm_changed",
      participantId: BEN.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(tiedDemoted.defendActive).toBe(true);
    expect(viewOf(tiedDemoted, STAGE_VIEWER).defend).toMatchObject({
      active: true,
      winnerNames: ["Ada", "Cy"],
    });
    expect(viewOf(tiedDemoted, viewerOf(ADA)).defend?.endedReason).toBeUndefined();
  });

  it("only tells the crowned player to defend themselves while the spotlight is running", () => {
    // defendSeconds = 0: no spotlight at all, so no callout to defend.
    const zeroSetup = startVoting(CORE, { defendSeconds: 0 });
    let zeroState = vote(zeroSetup.ctx, zeroSetup.state, ADA, BEN.id);
    zeroState = vote(zeroSetup.ctx, zeroState, BEN, CY.id);
    zeroState = vote(zeroSetup.ctx, zeroState, CY, BEN.id);
    const zeroView = viewOf(zeroState, viewerOf(BEN));
    expect(zeroView.reveal?.iAmWinner).toBe(true);
    expect(zeroView.defend).toBeNull();
    expect(naWhoWinnerCalloutCopy(zeroView.defend?.active === true)).toBe(
      "That's YOU! The table has spoken — own the crown!",
    );

    // With a spotlight running the crowned player is asked to defend.
    const liveSetup = startVoting(CORE, { defendSeconds: 15 });
    let liveState = vote(liveSetup.ctx, liveSetup.state, ADA, BEN.id);
    liveState = vote(liveSetup.ctx, liveState, BEN, CY.id);
    liveState = vote(liveSetup.ctx, liveState, CY, BEN.id);
    const liveView = viewOf(liveState, viewerOf(BEN));
    expect(liveView.defend?.active).toBe(true);
    expect(naWhoWinnerCalloutCopy(liveView.defend?.active === true)).toBe(
      "That's YOU! The table has spoken — time to defend yourself.",
    );

    // Once the spotlight ends the callout falls back to crown-only copy.
    const ended = noError(act(liveSetup.ctx, liveState, actorOf(MOD_GM), { type: "gm_end_defend" }));
    const endedView = viewOf(ended, viewerOf(BEN));
    expect(endedView.defend?.active).toBe(false);
    expect(naWhoWinnerCalloutCopy(endedView.defend?.active === true)).toBe(
      "That's YOU! The table has spoken — own the crown!",
    );

    // Timer expiry keeps the "survived" copy with the current defending names.
    const expired = handleTimer(liveState, NAWHO_DEFEND_TIMER_ID).state;
    const expiredDefend = viewOf(expired, viewerOf(BEN)).defend!;
    expect(naWhoDefendOutcome(expiredDefend)).toBe("timer");
    expect(naWhoDefendEndedPhoneCopy(expiredDefend)).toBe("Time's up! Ben survived the defence.");
    expect(naWhoDefendEndedStageCopy(expiredDefend)).toBe("Ben survived the roast");
  });
});

describe("Na Who? QA regression fixes", () => {
  it("records endedReason host when the GM ends defence early", () => {
    const setup = startVoting(CORE);
    let state = vote(setup.ctx, setup.state, ADA, BEN.id);
    state = vote(setup.ctx, state, BEN, CY.id);
    state = vote(setup.ctx, state, CY, BEN.id);
    expect(state.phase).toBe("reveal");
    expect(state.defendActive).toBe(true);

    const ended = noError(act(setup.ctx, state, actorOf(MOD_GM), { type: "gm_end_defend" }));
    expect(ended.defendActive).toBe(false);

    const defend = viewOf(ended, viewerOf(ADA)).defend!;
    expect(defend).toEqual({
      active: false,
      endedByDisconnect: false,
      endedReason: "host",
      winnerIds: ["ben"],
      winnerNames: ["Ben"],
      seconds: 15,
      iAmDefending: false,
    });
    expect(naWhoDefendOutcome(defend)).toBe("host");
    expect(naWhoDefendEndedPhoneCopy(defend)).toBe("Spotlight ended by host.");
    expect(naWhoDefendEndedStageCopy(defend)).toBe("Spotlight ended by host");

    // Natural timer expiry still reports "Time's up!".
    const expired = handleTimer(state, NAWHO_DEFEND_TIMER_ID).state;
    const expiredDefend = viewOf(expired, viewerOf(ADA)).defend!;
    expect(expiredDefend.endedReason).toBeUndefined();
    expect(naWhoDefendOutcome(expiredDefend)).toBe("timer");
  });
});

describe("Na Who? Round 4 regressions", () => {
  it("never counts disconnected voters in votedIds or votedCount (R2-4)", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY, DEE, MOD_GM]);
    let state = noError(act(ctx, intro, actorOf(MOD_GM), { type: "gm_next" }));
    state = vote(ctx, state, ADA, BEN.id);
    state = vote(ctx, state, BEN, CY.id);
    state = vote(ctx, state, CY, BEN.id);
    expect(state.phase).toBe("voting");

    // A voted player drops while DEE is still un-voted: voting stays open.
    state = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: ADA.id,
    }).state;
    expect(state.phase).toBe("voting");
    let view = viewOf(state, viewerOf(BEN));
    expect(view.eligibleVoterIds).toEqual(["ben", "cy", "dee"]);
    expect(view.votedIds).toEqual(["ben", "cy"]);
    expect(view.votedCount).toBe(2);
    expect(view.votedCount).toBeLessThanOrEqual(view.eligibleVoterCount);

    // The un-voted holdout also drops: only connected voters remain eligible.
    state = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: DEE.id,
    }).state;
    expect(state.phase).toBe("voting");
    view = viewOf(state, viewerOf(BEN));
    expect(view.eligibleVoterIds).toEqual(["ben", "cy"]);
    expect(view.eligibleVoterCount).toBe(2);
    expect(view.votedIds).toEqual(["ben", "cy"]);
    expect(view.votedCount).toBe(2);
    expect(view.votedCount).toBeLessThanOrEqual(view.eligibleVoterCount);

    // Stage/Moderator views agree on the connected-voter tally.
    expect(viewOf(state, STAGE_VIEWER).votedIds).toEqual(["ben", "cy"]);
    expect(viewOf(state, viewerOf(MOD_GM)).votedCount).toBe(2);
  });
});

describe("Na Who? Round 5 regressions", () => {
  it("keeps a scored player who switches to moderating on the leaderboard, podium and score rows (R3-02)", () => {
    const setup = startVoting(CORE, { roundCount: 5 });
    let state = playMajorityCrown(setup.ctx, setup.state, BEN);
    expect(state.phase).toBe("reveal");
    expect(state.participantScores).toEqual({ ada: 150, cy: 150 });

    // Scored player flips to moderating right after the round.
    state = handleParticipantChange(setup.ctx, state, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "moderating",
    }).state;

    const board = getLeaderboard(state);
    expect(board.entries.find((entry) => entry.id === "ada")).toMatchObject({
      score: 150,
      rank: 1,
      badge: "Leading",
    });
    expect(board.entries.some((entry) => entry.id === "ben")).toBe(true);
    // Zero-score moderating GM stays off the board.
    expect(board.entries.some((entry) => entry.id === "gm-mod")).toBe(false);

    const revealView = viewOf(state, viewerOf(BEN));
    expect(revealView.players.find((p) => p.id === "ada")).toMatchObject({
      score: 150,
      isCompeting: false,
    });
    expect(revealView.players.some((p) => p.id === "gm-mod")).toBe(false);

    // Next round voting: live eligibility stays strictly competing, but the
    // scored moderator still appears in projected player score rows.
    let current = noError(
      act(setup.ctx, state, actorOf(MOD_GM), { type: "gm_next" }),
    );
    expect(current.phase).toBe("voting");
    const votingView = viewOf(current, viewerOf(BEN));
    expect(votingView.eligibleVoterIds).toEqual(["ben", "cy"]);
    expect(votingView.eligibleVoterIds).not.toContain("ada");
    expect(votingView.players.find((p) => p.id === "ada")).toMatchObject({
      score: 150,
      isCompeting: false,
    });
    const adaAsModerator: StateViewer = {
      kind: "participant",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    };
    expect(viewOf(current, adaAsModerator).canVote).toBe(false);
    expect(viewOf(current, adaAsModerator).isCompeting).toBe(false);

    // Close remaining rounds with zero votes and reach the podium.
    current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("reveal");
    for (let round = 2; round < 5; round += 1) {
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      expect(current.phase).toBe("voting");
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      expect(current.phase).toBe("reveal");
    }
    const podiumResult = act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.state.phase).toBe("final_podium");
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
      rawScore: 150,
      rank: 1,
    });
    expect(podiumResult.state.podium?.winnerLabel).toContain("Ada");
  });

  it("ignores stale gm_skip_prompt taps whose phase or prompt id no longer match (R3-10)", () => {
    const { ctx, state: voting } = startVoting(CORE);
    const firstPromptId = voting.currentPrompt?.id;
    if (!firstPromptId) throw new Error("expected a voting prompt");

    const skipped = act(ctx, voting, actorOf(MOD_GM), {
      type: "gm_skip_prompt",
      expectedPhase: "voting",
      expectedPromptId: firstPromptId,
    });
    expect(skipped.error).toBeUndefined();
    const newPromptId = skipped.state.currentPrompt?.id;
    expect(newPromptId).not.toBe(firstPromptId);

    // Double-tap from the previous prompt is ignored and does not draw another.
    const stale = act(ctx, skipped.state, actorOf(MOD_GM), {
      type: "gm_skip_prompt",
      expectedPhase: "voting",
      expectedPromptId: firstPromptId,
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(skipped.state);
    expect(stale.state.currentPrompt?.id).toBe(newPromptId);

    // Tap intended for a different phase is ignored too.
    const wrongPhase = act(ctx, skipped.state, actorOf(MOD_GM), {
      type: "gm_skip_prompt",
      expectedPhase: "intro",
      expectedPromptId: newPromptId,
    });
    expect(wrongPhase.error).toBeUndefined();
    expect(wrongPhase.state).toBe(skipped.state);

    // Legacy unguarded taps keep working.
    const legacy = act(ctx, skipped.state, actorOf(MOD_GM), { type: "gm_skip_prompt" });
    expect(legacy.state.currentPrompt?.id).not.toBe(newPromptId);
  });

  it("never arms a dead defend countdown when every crowned winner is already offline (R3-11)", () => {
    const setup = startVoting(CORE, { defendSeconds: 15 });
    let state = vote(setup.ctx, setup.state, BEN, ADA.id);
    state = handleParticipantChange(setup.ctx, state, {
      type: "disconnected",
      participantId: BEN.id,
    }).state;
    expect(state.phase).toBe("voting");

    state = vote(setup.ctx, state, ADA, BEN.id);
    const closing = act(setup.ctx, state, actorOf(CY), { type: "cast_vote", targetId: BEN.id });
    const revealed = noError(closing);
    expect(revealed.phase).toBe("reveal");
    expect(revealed.reveal?.winnerIds).toEqual(["ben"]);

    expect(revealed.defendActive).toBe(false);
    expect(revealed.defendEndedByDisconnect).toBe(true);
    expect(revealed.defendEndedReason).toBe("left");
    expect(
      effectsOfType(closing.effects, "schedule_timer").some(
        (timer) => timer.timerId === NAWHO_DEFEND_TIMER_ID,
      ),
    ).toBe(false);

    const defend = viewOf(revealed, viewerOf(ADA)).defend;
    expect(defend?.active).toBe(false);
    expect(defend?.endedReason).toBe("left");
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Na Who? post-podium roster guards", () => {
  function playToPodium() {
    const setup = startVoting(CORE, { roundCount: 5 });
    let current = setup.state;
    for (let round = 0; round < 5; round += 1) {
      expect(current.phase).toBe("voting");
      current = playMajorityCrown(setup.ctx, current, BEN);
      current = noError(act(setup.ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    expect(current.phase).toBe("final_podium");
    return { ctx: setup.ctx, state: current };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playToPodium();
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
    const { ctx, state } = playToPodium();
    expect(state.podium?.winnerLabel).toContain("Ada");

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Ada Lovelace" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.winnerLabel).toContain("Ada Lovelace");

    const demoted = handleParticipantChange(ctx, renamed.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect((demoted.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(
      demoted.state.podium?.highlights.find(
        (h) => h.label === "Main Character of the Night",
      )?.value,
    ).toBe("Nobody got crowned");
  });
});
