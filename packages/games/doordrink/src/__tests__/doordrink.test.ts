import type {
  ContentPackFull,
  ContentPackMeta,
  DoOrDrinkCard,
  DoOrDrinkSpice,
} from "@raucous/shared";
import { DoOrDrinkCardSchema } from "@raucous/shared";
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
import type { DoOrDrinkAction, DoOrDrinkConfig, DoOrDrinkView } from "../shared/index.js";
import {
  DEFAULT_DOORDRINK_CONFIG,
  DOORDRINK_BUILTIN_PACK_ID_GLOBAL,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL,
  DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY,
  DOORDRINK_GAME_ID,
  DOORDRINK_MANIFEST,
  DOORDRINK_SOLO_DARE_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_POINTS,
  DOORDRINK_TABLE_SAFE_POINTS,
  DOORDRINK_TURN_SECONDS_OPTIONS,
  DOORDRINK_TURN_TIMER_ID,
  DOORDRINK_BUILTIN_TABLE_CARD_COUNTS,
  DOORDRINK_BUILTIN_PACK_IDS as SHARED_BUILTIN_PACK_IDS,
  DoOrDrinkActionSchema,
  DoOrDrinkConfigSchema,
  doOrDrinkCanSkipCard,
  doOrDrinkCardPrompt,
  doOrDrinkPackCardCount,
  doOrDrinkPodiumSelfLabel,
  doOrDrinkShotChampionLabel,
  doOrDrinkSpiceForPackId,
  doOrDrinkSpiceLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTookLabel,
  shotTextToPassText,
} from "../shared/index.js";
import {
  DOORDRINK_BUILTIN_PACKS,
  DOORDRINK_BUILTIN_PACK_IDS,
  doordrinkServerModule,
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
import type { DoOrDrinkState } from "../server/engine.js";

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

const CORE = [ADA, BEN, CY, MOD_GM] as const;

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? DOORDRINK_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "DDRK",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<DoOrDrinkConfig> = {}): DoOrDrinkConfig {
  return DoOrDrinkConfigSchema.parse({ ...DEFAULT_DOORDRINK_CONFIG, ...partial });
}

interface CardSeed {
  type?: "solo" | "table";
  prompt: string;
  shots?: number;
  spice?: DoOrDrinkSpice;
  altNonAlcohol?: string;
  category?: string;
}

function customPack(
  id: string,
  cards: readonly CardSeed[],
  overrides: Partial<ContentPackFull<DoOrDrinkCard>> = {},
): ContentPackFull<DoOrDrinkCard> {
  const items: DoOrDrinkCard[] = cards.map((card, index) => ({
    id: `${id}-${index + 1}`,
    type: card.type ?? "solo",
    prompt: card.prompt,
    shots: card.shots ?? 1,
    category: card.category ?? "Custom",
    spice: card.spice ?? "chaos",
    ...(card.altNonAlcohol !== undefined ? { altNonAlcohol: card.altNonAlcohol } : {}),
  }));
  return {
    id,
    gameId: DOORDRINK_GAME_ID,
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

function soloPack(id = "custom-solo", shots = 1): ContentPackFull<DoOrDrinkCard> {
  return customPack(id, [{ type: "solo", prompt: `Solo test prompt ${shots}`, shots }]);
}

function tablePack(id = "custom-table", shots = 1): ContentPackFull<DoOrDrinkCard> {
  return customPack(id, [{ type: "table", prompt: `Table test prompt ${shots}`, shots }]);
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<DoOrDrinkConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: DoOrDrinkState; config: DoOrDrinkConfig } {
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

function act(ctx: GameContext, state: DoOrDrinkState, actor: GameActor, action: DoOrDrinkAction) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: DoOrDrinkState, viewer: StateViewer): DoOrDrinkView {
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

function startActive(
  participants: readonly GameParticipant[] = CORE,
  configPartial: Partial<DoOrDrinkConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: DoOrDrinkState } {
  const { ctx, state } = start(participants, configPartial, options);
  const active = handleAction(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
  return { ctx, state: noError(active) };
}

function resolveSolo(
  ctx: GameContext,
  state: DoOrDrinkState,
  actor: GameParticipant,
  choice: "did_it" | "shot",
): DoOrDrinkState {
  return noError(
    handleAction(ctx, state, actorOf(actor), { type: "resolve_solo", choice }),
  );
}

function respondTable(
  ctx: GameContext,
  state: DoOrDrinkState,
  actor: GameParticipant,
  choice: "safe" | "shot",
): DoOrDrinkState {
  return noError(
    handleAction(ctx, state, actorOf(actor), { type: "respond_table", choice }),
  );
}

function gmNext(ctx: GameContext, state: DoOrDrinkState): DoOrDrinkState {
  return noError(handleAction(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
}

/* -------------------------------------------------------------------------- */
/* Manifest, config & schemas                                                 */
/* -------------------------------------------------------------------------- */

describe("Do or Drink manifest, config & action schemas", () => {
  it("exposes the exact manifest from the spec", () => {
    expect(DOORDRINK_MANIFEST).toEqual({
      id: "doordrink",
      name: "Do or Drink",
      tagline: "Do the dare, tell the truth, or take the shot!",
      description:
        "High-energy party deck mixing Solo Hot-Seat dares and Table-Wide Take-a-Shot-If cards. Includes Naija Edition by default plus Global Party and custom editions, with an optional Zero-Alcohol toggle.",
      icon: "glass",
      accentColor: "#C93B52",
      minPlayers: 2,
      maxPlayers: 24,
      supportsTeams: false,
      supportsBigScreen: true,
      supportsLeaderboard: true,
      supportsPlayingGm: true,
      rules: [
        "Draw a card: do the dare, tell the truth, or take the shot.",
        "Solo cards spotlight one player; table cards include everyone.",
        "Doing the dare earns points — the highest score takes the crown.",
      ],
    });
    expect(rootExports.DOORDRINK_MANIFEST).toEqual(DOORDRINK_MANIFEST);
    expect(DOORDRINK_GAME_ID).toBe("doordrink");
  });

  it("exposes the default config with spec defaults", () => {
    expect(DEFAULT_DOORDRINK_CONFIG).toEqual({
      packIds: ["builtin-doordrink-naija-chill", "builtin-doordrink-naija-chaos"],
      roundCount: 10,
      turnSeconds: 45,
      nonAlcoholMode: false,
      includeTableCards: true,
    });
    expect(DoOrDrinkConfigSchema.parse({})).toEqual(DEFAULT_DOORDRINK_CONFIG);
    expect(DOORDRINK_TURN_SECONDS_OPTIONS).toEqual([0, 30, 45, 60]);
  });

  it("validates config bounds and timer options", () => {
    expect(DoOrDrinkConfigSchema.safeParse({ roundCount: 5 }).success).toBe(false);
    expect(DoOrDrinkConfigSchema.safeParse({ roundCount: 21 }).success).toBe(false);
    expect(DoOrDrinkConfigSchema.safeParse({ roundCount: 6 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ roundCount: 20 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ turnSeconds: 0 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ turnSeconds: 30 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ turnSeconds: 45 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ turnSeconds: 60 }).success).toBe(true);
    expect(DoOrDrinkConfigSchema.safeParse({ turnSeconds: 20 }).success).toBe(false);
    expect(DoOrDrinkConfigSchema.safeParse({ nonAlcoholMode: "yes" }).success).toBe(false);
    expect(DoOrDrinkConfigSchema.safeParse({ includeTableCards: 1 }).success).toBe(false);
  });

  it("parses every defined action and rejects malformed ones", () => {
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "resolve_solo", choice: "did_it" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "resolve_solo", choice: "shot" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "respond_table", choice: "safe" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "respond_table", choice: "shot" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "react", reaction: "respect" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "react", reaction: "shots" }).success,
    ).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "react", reaction: "no_cap" }).success,
    ).toBe(true);
    expect(DoOrDrinkActionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(DoOrDrinkActionSchema.safeParse({ type: "gm_skip_card" }).success).toBe(true);
    expect(DoOrDrinkActionSchema.safeParse({ type: "gm_pause_toggle" }).success).toBe(true);
    expect(
      DoOrDrinkActionSchema.safeParse({ type: "resolve_solo", choice: "chicken" }).success,
    ).toBe(false);
    expect(DoOrDrinkActionSchema.safeParse({ type: "react", reaction: "boo" }).success).toBe(false);
    expect(DoOrDrinkActionSchema.safeParse({ type: "dance" }).success).toBe(false);
  });

  it("formats shot and pass wording helpers cleanly", () => {
    expect(doOrDrinkSpiceLabel("chill")).toBe("Chill");
    expect(doOrDrinkSpiceLabel("chaos")).toBe("Chaos");
    expect(doOrDrinkSpiceLabel("spicy")).toBe("Spicy");
    expect(doOrDrinkSpiceForPackId(DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHILL)).toBe("chill");
    expect(doOrDrinkSpiceForPackId(DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS)).toBe("chaos");
    expect(doOrDrinkSpiceForPackId(DOORDRINK_BUILTIN_PACK_ID_NAIJA_SPICY)).toBe("spicy");
    expect(doOrDrinkSpiceForPackId(DOORDRINK_BUILTIN_PACK_ID_GLOBAL)).toBeNull();
    expect(doOrDrinkSpiceForPackId("custom-pack")).toBeNull();

    expect(doOrDrinkTakeLabel(1, false)).toBe("Take 1 Shot");
    expect(doOrDrinkTakeLabel(2, false)).toBe("Take 2 Shots");
    expect(doOrDrinkTakeLabel(1, true)).toBe("Take 1 Pass Penalty");
    expect(doOrDrinkTakeLabel(3, true)).toBe("Take 3 Pass Penalties");
    expect(doOrDrinkTookLabel(false)).toBe("Took the Shot!");
    expect(doOrDrinkTookLabel(true)).toBe("Took a Pass");
    expect(doOrDrinkShotChampionLabel(false)).toBe("Shot Champion");
    expect(doOrDrinkShotChampionLabel(true)).toBe("Most Passes Taken");

    expect(shotTextToPassText("Take 2 shots if you dare")).toBe(
      "Take 2 pass penalties if you dare",
    );
    expect(shotTextToPassText("Take 1 shot now")).toBe("Take 1 pass penalty now");
    expect(shotTextToPassText("Shots all around")).toBe("Passes all around");
  });

  it("honors altNonAlcohol text when provided and switches wording cleanly", () => {
    const card: DoOrDrinkCard = {
      id: "c1",
      type: "table",
      prompt: "Take 2 shots if you snore",
      shots: 2,
      category: "Custom",
      spice: "chaos",
      altNonAlcohol: "Take 2 pass penalties if you snore loudly",
    };
    expect(doOrDrinkCardPrompt(card, false)).toBe("Take 2 shots if you snore");
    expect(doOrDrinkCardPrompt(card, true)).toBe("Take 2 pass penalties if you snore loudly");
    const withoutAlt: DoOrDrinkCard = { ...card, altNonAlcohol: undefined };
    expect(doOrDrinkCardPrompt(withoutAlt, true)).toBe(
      "Take 2 pass penalties if you snore",
    );
  });

  it("wires the server module contract", () => {
    expect(doordrinkServerModule.manifest).toEqual(DOORDRINK_MANIFEST);
    expect(doordrinkServerModule.defaultConfig).toEqual(DEFAULT_DOORDRINK_CONFIG);
    expect(doordrinkServerModule.actionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(doordrinkServerModule.isFinished).toBeTypeOf("function");
    expect(doordrinkServerModule.projectState).toBeTypeOf("function");
    expect(DOORDRINK_SOLO_DARE_POINTS).toBe(100);
    expect(DOORDRINK_SOLO_MULTI_SHOT_POINTS).toBe(150);
    expect(DOORDRINK_TABLE_SAFE_POINTS).toBe(50);
  });
});

/* -------------------------------------------------------------------------- */
/* Built-in packs                                                             */
/* -------------------------------------------------------------------------- */

describe("Do or Drink built-in card packs", () => {
  it("ships 4 built-in packs with 190 total cards and exact editions", () => {
    expect(DOORDRINK_BUILTIN_PACKS).toHaveLength(4);
    expect(DOORDRINK_BUILTIN_PACK_IDS).toEqual([
      "builtin-doordrink-naija-chill",
      "builtin-doordrink-naija-chaos",
      "builtin-doordrink-naija-spicy",
      "builtin-doordrink-global",
    ]);

    const expected: Array<{
      id: string;
      title: string;
      category: string;
      spice: DoOrDrinkSpice | "mixed";
      count: number;
      solo: number;
      table: number;
    }> = [
      {
        id: "builtin-doordrink-naija-chill",
        title: "Naija Warm-Up",
        category: "Naija Edition",
        spice: "chill",
        count: 45,
        solo: 30,
        table: 15,
      },
      {
        id: "builtin-doordrink-naija-chaos",
        title: "Lagos & Owambe Chaos",
        category: "Naija Edition",
        spice: "chaos",
        count: 50,
        solo: 33,
        table: 17,
      },
      {
        id: "builtin-doordrink-naija-spicy",
        title: "After Dark Spicy",
        category: "Naija Edition",
        spice: "spicy",
        count: 45,
        solo: 30,
        table: 15,
      },
      {
        id: "builtin-doordrink-global",
        title: "Global Party Mix",
        category: "Global Party",
        spice: "mixed",
        count: 50,
        solo: 33,
        table: 17,
      },
    ];

    let total = 0;
    DOORDRINK_BUILTIN_PACKS.forEach((pack, index) => {
      const meta = expected[index];
      expect(meta).toBeDefined();
      if (!meta) return;
      expect(pack.id).toBe(meta.id);
      expect(pack.gameId).toBe(DOORDRINK_GAME_ID);
      expect(pack.title).toBe(meta.title);
      expect(pack.category).toBe(meta.category);
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(meta.count);
      expect(pack.itemCount).toBe(meta.count);
      expect(pack.authorName).toBe("Raucous Curated");
      expect(pack.authorProfileId).toBeNull();
      expect(pack.description.length).toBeGreaterThan(10);

      const solo = pack.items.filter((item) => item.type === "solo").length;
      const table = pack.items.filter((item) => item.type === "table").length;
      expect(solo).toBe(meta.solo);
      expect(table).toBe(meta.table);

      const seenSpices = new Set<DoOrDrinkSpice>();
      for (const raw of pack.items) {
        const parsed = DoOrDrinkCardSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) continue;
        const card = parsed.data;
        expect(card.category).toBe(meta.category);
        expect(card.prompt.trim()).toBe(card.prompt);
        expect(card.prompt.length).toBeGreaterThan(10);
        expect(card.shots).toBeGreaterThanOrEqual(1);
        expect(card.shots).toBeLessThanOrEqual(3);
        expect(Number.isInteger(card.shots)).toBe(true);
        expect(card.id.startsWith(`${pack.id}-`)).toBe(true);
        if (meta.spice === "mixed") {
          seenSpices.add(card.spice);
        } else {
          expect(card.spice).toBe(meta.spice);
        }
        if (card.type === "table") {
          expect(card.prompt.toLowerCase()).toContain("shot");
        }
      }
      if (meta.spice === "mixed") {
        expect(seenSpices).toEqual(new Set<DoOrDrinkSpice>(["chill", "chaos", "spicy"]));
      }
      total += pack.items.length;
    });
    expect(total).toBe(190);
  });

  it("has globally unique ids and unique prompt text", () => {
    const ids = new Set<string>();
    const prompts = new Set<string>();
    for (const pack of DOORDRINK_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        const normalized = item.prompt.trim().toLowerCase();
        expect(prompts.has(normalized)).toBe(false);
        prompts.add(normalized);
      }
    }
    expect(ids.size).toBe(190);
    expect(prompts.size).toBe(190);
  });

  it("keeps every built-in card schema-valid, unique across ALL packs and Zero-Alcohol clean", () => {
    // Permanent regression guard: no duplicate ids or near-identical card wording
    // across the built-in packs, and every card must survive Zero-Alcohol Mode
    // without leftover alcohol wording.
    const ids = new Set<string>();
    const exactPrompts = new Set<string>();
    const loosePrompts = new Map<string, string>();
    const looseKey = (text: string): string =>
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    for (const pack of DOORDRINK_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(45);

      for (const raw of pack.items) {
        const parsed = DoOrDrinkCardSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) continue;
        const card = parsed.data;

        expect(ids.has(card.id)).toBe(false);
        ids.add(card.id);
        expect(card.id.startsWith(`${pack.id}-`)).toBe(true);

        expect(["solo", "table"]).toContain(card.type);
        expect(["chill", "chaos", "spicy"]).toContain(card.spice);
        expect(Number.isInteger(card.shots)).toBe(true);
        expect(card.shots).toBeGreaterThanOrEqual(1);
        expect(card.shots).toBeLessThanOrEqual(3);
        expect(card.category).toBe(pack.category);
        expect(card.prompt).toBe(card.prompt.trim());
        expect(card.prompt.length).toBeGreaterThan(10);
        expect(card.prompt.length).toBeLessThanOrEqual(180);
        expect(/\s{2,}/.test(card.prompt)).toBe(false);

        // Table cards are "Take N shot(s) if ..." and solo dares never mention shots.
        if (card.type === "table") {
          expect(card.prompt).toMatch(/^Take [1-3] shots? if\b/);
        } else {
          expect(/\bshots?\b/i.test(card.prompt)).toBe(false);
        }

        // No "sip" language anywhere in the built-in deck.
        expect(/sip/i.test(card.prompt)).toBe(false);
        expect(/sip/i.test(card.altNonAlcohol ?? "")).toBe(false);

        // Zero-Alcohol wording must be clean and fully de-alcoholised.
        const zeroPrompt = doOrDrinkCardPrompt(card, true);
        expect(/\bshots?\b/i.test(zeroPrompt)).toBe(false);
        expect(/sip/i.test(zeroPrompt)).toBe(false);
        if (card.type === "table") {
          expect(zeroPrompt).not.toBe(card.prompt);
          expect(zeroPrompt).toMatch(/pass penalt/i);
        } else {
          expect(zeroPrompt).toBe(card.prompt);
        }

        const exact = card.prompt.toLowerCase();
        expect(exactPrompts.has(exact)).toBe(false);
        exactPrompts.add(exact);

        const loose = looseKey(card.prompt);
        expect(loose.length).toBeGreaterThan(10);
        const collision = loosePrompts.get(loose);
        if (collision !== undefined) {
          throw new Error(
            `Duplicate built-in card concept: "${card.prompt}" (${card.id}) collides with "${collision}"`,
          );
        }
        loosePrompts.set(loose, `${card.id}: ${card.prompt}`);
      }
    }

    expect(ids.size).toBe(190);
    expect(exactPrompts.size).toBe(190);
    expect(loosePrompts.size).toBe(190);
  });

  it("never uses the word sip anywhere in built-in packs", () => {
    for (const pack of DOORDRINK_BUILTIN_PACKS) {
      const strings = [pack.title, pack.description, pack.category];
      for (const item of pack.items) {
        strings.push(item.prompt, item.category, item.altNonAlcohol ?? "");
      }
      for (const text of strings) {
        expect(/sip/i.test(text)).toBe(false);
      }
    }
  });

  it("uses clean pass wording in Zero-Alcohol mode with no leftover shot wording", () => {
    for (const pack of DOORDRINK_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const localized = doOrDrinkCardPrompt(item, true);
        expect(/\bshots?\b/i.test(localized)).toBe(false);
        expect(/sip/i.test(localized)).toBe(false);
      }
    }
  });

  it("includes the signature Naija chaos cards from the spec", () => {
    const chaos =
      DOORDRINK_BUILTIN_PACKS.find((p) => p.id === DOORDRINK_BUILTIN_PACK_ID_NAIJA_CHAOS)
        ?.items ?? [];
    const prompts = chaos.map((item) => item.prompt);
    expect(
      prompts.some(
        (p) => p.includes("₦50,000") && p.toLowerCase().includes("straight face"),
      ),
    ).toBe(true);
    expect(prompts.some((p) => p.toLowerCase().includes("last three whatsapp voice notes"))).toBe(
      true,
    );
    expect(prompts.some((p) => p.toLowerCase().includes("rank everyone at the table"))).toBe(true);
    expect(prompts).toContain(
      "Take 1 shot if you've taken 2+ takeaway packs from an Owambe",
    );
    expect(prompts).toContain(
      "Take 2 shots if you've said 'I'm outside' while still in the shower",
    );
  });

  it("keeps the Global Party Mix free of country-specific slang", () => {
    const global =
      DOORDRINK_BUILTIN_PACKS.find((p) => p.id === DOORDRINK_BUILTIN_PACK_ID_GLOBAL)?.items ??
      [];
    expect(global).toHaveLength(50);
    for (const item of global) {
      expect(/owambe|lagos|naija|nepa|jollof|aso-ebi|₦|naira/i.test(item.prompt)).toBe(false);
    }
  });

  it("includes 1, 2 and 3 shot cards across the packs", () => {
    const all = DOORDRINK_BUILTIN_PACKS.flatMap((pack) => pack.items);
    expect(all.some((card) => card.shots === 1)).toBe(true);
    expect(all.some((card) => card.shots === 2)).toBe(true);
    expect(all.some((card) => card.shots === 3)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Initial state & intro                                                      */
/* -------------------------------------------------------------------------- */

describe("Do or Drink initial state & intro phase", () => {
  it("starts in intro with the preview card and default packs", () => {
    const { state } = start(CORE);
    expect(state.phase).toBe("intro");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(10);
    expect(state.config.roundCount).toBe(10);
    expect(state.currentCard).not.toBeNull();
    expect(state.currentCard?.id.startsWith("builtin-doordrink-")).toBe(true);
    expect(state.packTitles).toEqual(["Naija Warm-Up", "Lagos & Owambe Chaos"]);
    expect(state.tableResponses).toEqual({});
    expect(state.reactions).toEqual({});
    expect(state.roundResult).toBeNull();
    expect(state.daresCompleted).toEqual({});
    expect(state.shotsTaken).toEqual({});
    expect(isFinished(state)).toBe(false);
  });

  it("excludes moderating GMs but keeps playing GMs competing", () => {
    const { state } = start([ADA, BEN, CY, PLAY_GM, MOD_GM]);
    const view = viewOf(state, viewerOf(ADA));
    const playerIds = view.players.map((p) => p.id);
    expect(playerIds).toEqual(["ada", "ben", "cy", "gm-play"]);
    expect(playerIds).not.toContain("gm-mod");
    expect(state.turnOrder).not.toContain("gm-mod");
    expect(state.turnOrder).toContain("gm-play");

    const playGmView = projectState(state, viewerOf(PLAY_GM));
    expect(playGmView.isCompeting).toBe(true);
    expect(playGmView.canActAsGm).toBe(true);

    const modView = projectState(state, viewerOf(MOD_GM));
    expect(modView.isModerating).toBe(true);
    expect(modView.canActAsGm).toBe(true);
    expect(modView.isCompeting).toBe(false);

    const stageView = projectState(state, STAGE_VIEWER);
    expect(stageView.isCompeting).toBe(false);
    expect(stageView.canActAsGm).toBe(false);
  });

  it("filters out table cards when includeTableCards is off", () => {
    const { ctx, state } = startActive(
      CORE,
      { includeTableCards: false, packIds: [...DOORDRINK_BUILTIN_PACK_IDS], roundCount: 6 },
    );
    expect(state.currentCard?.type).toBe("solo");
    let current = state;
    for (let round = 0; round < 6; round += 1) {
      expect(current.currentCard?.type).toBe("solo");
      const spotlightId = current.spotlightPlayerId;
      const player = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
      current = resolveSolo(ctx, current, player, "did_it");
      if (round < 5) {
        current = gmNext(ctx, current);
      }
    }
    expect(current.history).toHaveLength(6);
    expect(current.history.every((result) => result.type === "solo")).toBe(true);
  });

  it("normalizes weird config values safely", () => {
    const ctx = makeCtx(CORE);
    const normalized = createInitialState(ctx, {
      ...DEFAULT_DOORDRINK_CONFIG,
      roundCount: 99,
      turnSeconds: 50 as DoOrDrinkConfig["turnSeconds"],
      packIds: [],
      nonAlcoholMode: true,
      includeTableCards: false,
    }).state.config;
    expect(normalized.roundCount).toBe(20);
    expect(normalized.turnSeconds).toBe(45);
    expect(normalized.packIds).toEqual([...DEFAULT_DOORDRINK_CONFIG.packIds]);
    expect(normalized.nonAlcoholMode).toBe(true);
    expect(normalized.includeTableCards).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Solo Hot-Seat mechanics                                                    */
/* -------------------------------------------------------------------------- */

describe("Do or Drink Solo Hot-Seat mechanics", () => {
  it("rotates solo spotlights evenly across competing players (shuffled round-robin)", () => {
    const pack = customPack(
      "custom-rotate",
      Array.from({ length: 8 }, (_, i) => ({
        type: "solo" as const,
        prompt: `Rotation dare number ${i + 1}`,
      })),
    );
    const { ctx, state } = startActive(
      [ADA, BEN, CY, MOD_GM],
      { roundCount: 6, packIds: ["custom-rotate"] },
      { packs: [pack], random: seededRandom(7) },
    );
    const order = [...state.turnOrder];
    expect(order).toHaveLength(3);
    expect(new Set(order)).toEqual(new Set(["ada", "ben", "cy"]));

    const spotlights: string[] = [];
    let current = state;
    const players = [ADA, BEN, CY];
    for (let round = 0; round < 6; round += 1) {
      const spotlightId = current.spotlightPlayerId;
      expect(spotlightId).not.toBeNull();
      if (spotlightId) spotlights.push(spotlightId);
      const player = players.find((p) => p.id === spotlightId) ?? ADA;
      current = resolveSolo(ctx, current, player, "did_it");
      if (round < 5) current = gmNext(ctx, current);
    }
    // Each competing player gets the hot seat exactly twice over 6 rounds.
    expect(spotlights).toHaveLength(6);
    for (const id of order) {
      expect(spotlights.filter((s) => s === id)).toHaveLength(2);
    }
    // Cycles in the shuffled turn order without skipping.
    for (let i = 0; i < 6; i += 1) {
      expect(spotlights[i]).toBe(order[i % 3]);
    }
  });

  it("awards +100 for a 1-shot dare and increments daresCompleted", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const spotlightId = state.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const result = handleAction(ctx, state, actorOf(spotlight), {
      type: "resolve_solo",
      choice: "did_it",
    });
    const next = noError(result);
    expect(next.phase).toBe("card_result");
    expect(next.participantScores[spotlight.id]).toBe(100);
    expect(next.daresCompleted[spotlight.id]).toBe(1);
    expect(next.shotsTaken[spotlight.id]).toBeUndefined();
    expect(effectsOfType(result.effects, "cue_sound")[0]?.cue).toBe("correct");
    expect(effectsOfType(result.effects, "clear_timer")[0]?.timerId).toBe(
      DOORDRINK_TURN_TIMER_ID,
    );
    const view = viewOf(next, viewerOf(spotlight));
    expect(view.result).not.toBeNull();
    expect(view.result).toMatchObject({
      type: "solo",
      soloChoice: "did_it",
      pointsAwarded: 100,
      shotsTaken: 0,
      daresCompleted: true,
      iAmSpotlight: true,
      myChoice: "did_it",
      myPointsAwarded: 100,
    });
  });

  it("awards +150 for 2-shot and 3-shot solo dares", () => {
    for (const shots of [2, 3]) {
      const { ctx, state } = startActive(
        CORE,
        { packIds: ["custom-solo"] },
        { packs: [soloPack("custom-solo", shots)], random: seededRandom(shots) },
      );
      const spotlightId = state.spotlightPlayerId;
      const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
      const next = resolveSolo(ctx, state, spotlight, "did_it");
      expect(next.participantScores[spotlight.id]).toBe(150);
      expect(next.daresCompleted[spotlight.id]).toBe(1);
      expect(next.shotsTaken[spotlight.id]).toBeUndefined();
      expect(viewOf(next, viewerOf(spotlight)).result?.pointsAwarded).toBe(150);
    }
  });

  it("accounting for taking the shot is exact on 1, 2 and 3 shot cards", () => {
    for (const shots of [1, 2, 3]) {
      const { ctx, state } = startActive(
        CORE,
        { packIds: ["custom-solo"] },
        { packs: [soloPack("custom-solo", shots)] },
      );
      const spotlightId = state.spotlightPlayerId;
      const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
      const result = handleAction(ctx, state, actorOf(spotlight), {
        type: "resolve_solo",
        choice: "shot",
      });
      const next = noError(result);
      expect(next.phase).toBe("card_result");
      expect(next.participantScores[spotlight.id] ?? 0).toBe(0);
      expect(next.daresCompleted[spotlight.id] ?? 0).toBe(0);
      expect(next.shotsTaken[spotlight.id]).toBe(shots);
      expect(effectsOfType(result.effects, "cue_sound")[0]?.cue).toBe("buzz");
      const resultView = viewOf(next, viewerOf(spotlight)).result;
      expect(resultView).toMatchObject({
        type: "solo",
        soloChoice: "shot",
        pointsAwarded: 0,
        shotsTaken: shots,
        daresCompleted: false,
        myChoice: "shot",
        myPointsAwarded: 0,
      });
    }
  });

  it("rejects resolve_solo from non-spotlight players and accepts GM override", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 2)] },
    );
    const spotlightId = state.spotlightPlayerId;
    const others = [ADA, BEN, CY].filter((p) => p.id !== spotlightId);
    const outsider = others[0] ?? ADA;
    const forbidden = handleAction(ctx, state, actorOf(outsider), {
      type: "resolve_solo",
      choice: "did_it",
    });
    expect(forbidden.error).toBeDefined();
    expect(forbidden.state).toBe(state);

    const override = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "resolve_solo",
      choice: "did_it",
    });
    const next = noError(override);
    expect(next.phase).toBe("card_result");
    expect(next.roundResult?.soloByGmOverride).toBe(true);
    expect(next.participantScores[spotlightId ?? ""]).toBe(150);
    expect(next.daresCompleted[spotlightId ?? ""]).toBe(1);
    const view = viewOf(next, viewerOf(spotlightId === ADA.id ? ADA : BEN));
    expect(view.result?.soloByGmOverride).toBe(true);
  });

  it("playing GM in the spotlight resolves without GM-override flag", () => {
    const players = [ADA, PLAY_GM, MOD_GM];
    const pack = customPack("custom-solo", [
      { type: "solo", prompt: "GM hot seat dare" },
    ]);
    // Build state then force the playing GM to be the spotlight via rotation seed search.
    let found: { ctx: GameContext; state: DoOrDrinkState } | null = null;
    for (let seed = 1; seed < 40; seed += 1) {
      const candidate = startActive(
        players,
        { packIds: ["custom-solo"] },
        { packs: [pack], random: seededRandom(seed) },
      );
      if (candidate.state.spotlightPlayerId === PLAY_GM.id) {
        found = candidate;
        break;
      }
    }
    expect(found).not.toBeNull();
    if (!found) return;
    const next = resolveSolo(found.ctx, found.state, PLAY_GM, "did_it");
    expect(next.roundResult?.soloByGmOverride).toBe(false);
    expect(next.participantScores[PLAY_GM.id]).toBe(100);
  });

  it("errors when resolving a table card or wrong phase", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    const wrongCard = handleAction(ctx, state, actorOf(ADA), {
      type: "resolve_solo",
      choice: "did_it",
    });
    expect(wrongCard.error).toBeDefined();
    const intro = start(CORE).state;
    const wrongPhase = handleAction(ctx, intro, actorOf(ADA), {
      type: "resolve_solo",
      choice: "shot",
    });
    expect(wrongPhase.error).toBeDefined();
  });

  it("auto-resolves solo timeout as taking the shots (timedOut true)", () => {
    const { state } = startActive(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 30 },
      { packs: [soloPack("custom-solo", 2)] },
    );
    const spotlightId = state.spotlightPlayerId ?? "";
    const timerResult = handleTimer(state, DOORDRINK_TURN_TIMER_ID);
    expect(timerResult.error).toBeUndefined();
    const next = timerResult.state;
    expect(next.phase).toBe("card_result");
    expect(next.roundResult?.soloChoice).toBe("shot");
    expect(next.roundResult?.timedOut).toBe(true);
    expect(next.shotsTaken[spotlightId]).toBe(2);
    expect(next.participantScores[spotlightId] ?? 0).toBe(0);
    expect(effectsOfType(timerResult.effects, "cue_sound")[0]?.cue).toBe("buzz");
  });

  it("untimed mode schedules no timer and ignores timer ticks", () => {
    const { ctx, state: intro } = start(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const activeResult = handleAction(ctx, intro, actorOf(MOD_GM), { type: "gm_next" });
    const active = noError(activeResult);
    expect(effectsOfType(activeResult.effects, "schedule_timer")).toEqual([]);
    const tick = handleTimer(active, DOORDRINK_TURN_TIMER_ID);
    expect(tick.state).toBe(active);
    const nextResult = handleAction(ctx, active, actorOf(MOD_GM), { type: "gm_next" });
    expect(nextResult.error).toBeDefined();
  });

  it("pauses and resumes the card timer only for GMs on timed cards", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 45 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const pausedResult = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    const paused = noError(pausedResult);
    expect(paused.paused).toBe(true);
    expect(effectsOfType(pausedResult.effects, "pause_timer")[0]?.timerId).toBe(
      DOORDRINK_TURN_TIMER_ID,
    );
    const doneWhilePaused = handleTimer(paused, DOORDRINK_TURN_TIMER_ID);
    expect(doneWhilePaused.state.phase).toBe("card_active");

    const resumedResult = handleAction(ctx, paused, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    const resumed = noError(resumedResult);
    expect(resumed.paused).toBe(false);
    expect(effectsOfType(resumedResult.effects, "resume_timer")[0]?.timerId).toBe(
      DOORDRINK_TURN_TIMER_ID,
    );

    const playerPause = handleAction(ctx, state, actorOf(ADA), { type: "gm_pause_toggle" });
    expect(playerPause.error).toBeDefined();

    const untimedRun = startActive(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const noTimer = handleAction(untimedRun.ctx, untimedRun.state, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    expect(noTimer.error).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Table-Wide mechanics & secret safety                                       */
/* -------------------------------------------------------------------------- */

describe("Do or Drink Table-Wide mechanics & secret safety", () => {
  it("keeps table choices secret until card_result and auto-advances when everyone answers", () => {
    const pack = customPack("custom-table", [{ type: "table", prompt: "Secret table test" }]);
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [pack] },
    );
    expect(state.currentCard?.type).toBe("table");

    const afterAda = respondTable(ctx, state, ADA, "safe");
    expect(afterAda.phase).toBe("card_active");
    expect(afterAda.tableResponses).toEqual({ ada: "safe" });

    const adaView = viewOf(afterAda, viewerOf(ADA));
    const benView = viewOf(afterAda, viewerOf(BEN));
    const modView = viewOf(afterAda, viewerOf(MOD_GM));
    const stageView = viewOf(afterAda, STAGE_VIEWER);

    expect(adaView.myTableChoice).toBe("safe");
    expect(benView.myTableChoice).toBeNull();
    expect(modView.myTableChoice).toBeNull();
    expect(stageView.myTableChoice).toBeNull();

    for (const view of [adaView, benView, modView, stageView]) {
      expect(view.result).toBeNull();
      expect(view.respondedIds).toEqual(["ada"]);
      expect(view.respondedCount).toBe(1);
      expect(view.eligibleResponderCount).toBe(3);
      expect(Object.keys(view)).not.toContain("tableResponses");
    }
    // Custom prompt has no safe/shot words, so no secret choice leaks in JSON.
    expect(JSON.stringify(benView)).not.toContain('"safe"');
    expect(JSON.stringify(stageView)).not.toContain('"safe"');

    const afterBen = respondTable(ctx, afterAda, BEN, "safe");
    expect(afterBen.phase).toBe("card_active");
    expect(viewOf(afterBen, viewerOf(CY)).respondedCount).toBe(2);

    const finalResult = handleAction(ctx, afterBen, actorOf(CY), {
      type: "respond_table",
      choice: "safe",
    });
    const done = noError(finalResult);
    expect(done.phase).toBe("card_result");
    expect(done.participantScores).toEqual({ ada: 50, ben: 50, cy: 50 });
    expect(done.shotsTaken).toEqual({});
    expect(effectsOfType(finalResult.effects, "cue_sound")[0]?.cue).toBe("correct");

    const result = viewOf(done, viewerOf(CY)).result;
    expect(result).not.toBeNull();
    expect(result).toMatchObject({
      type: "table",
      safeCount: 3,
      shotCount: 0,
      missedCount: 0,
      pointsAwarded: 150,
      shotsTaken: 0,
      myChoice: "safe",
      myPointsAwarded: 50,
    });
    expect(result?.tableEntries.map((e) => e.choice)).toEqual(["safe", "safe", "safe"]);
    expect(result?.card.prompt).toBe("Secret table test");
  });

  it("scores safe +50 and shot 0 pts with exact multi-shot accounting", () => {
    const pack = customPack("custom-table", [
      { type: "table", prompt: "Take 2 shots if testing", shots: 2 },
    ]);
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [pack] },
    );
    let current = respondTable(ctx, state, ADA, "safe");
    current = respondTable(ctx, current, BEN, "shot");
    current = respondTable(ctx, current, CY, "shot");
    expect(current.phase).toBe("card_result");
    expect(current.participantScores).toEqual({ ada: 50 });
    expect(current.shotsTaken).toEqual({ ben: 2, cy: 2 });
    const result = viewOf(current, viewerOf(BEN)).result;
    expect(result).toMatchObject({
      type: "table",
      safeCount: 1,
      shotCount: 2,
      missedCount: 0,
      pointsAwarded: 50,
      shotsTaken: 4,
      myChoice: "shot",
      myPointsAwarded: 0,
    });
    const benEntry = result?.tableEntries.find((e) => e.playerId === "ben");
    expect(benEntry).toMatchObject({ choice: "shot", shotsTaken: 2, pointsAwarded: 0 });
    const adaEntry = result?.tableEntries.find((e) => e.playerId === "ada");
    expect(adaEntry).toMatchObject({ choice: "safe", shotsTaken: 0, pointsAwarded: 50 });
  });

  it("uses a buzz cue when all table players took the shot", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = respondTable(ctx, state, ADA, "shot");
    current = respondTable(ctx, current, BEN, "shot");
    const result = handleAction(ctx, current, actorOf(CY), {
      type: "respond_table",
      choice: "shot",
    });
    const done = noError(result);
    expect(effectsOfType(result.effects, "cue_sound")[0]?.cue).toBe("buzz");
    expect(done.participantScores).toEqual({});
    expect(done.shotsTaken).toEqual({ ada: 1, ben: 1, cy: 1 });
  });

  it("lets a player switch their hidden table answer before the reveal", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = respondTable(ctx, state, ADA, "shot");
    expect(viewOf(current, viewerOf(ADA)).myTableChoice).toBe("shot");
    current = respondTable(ctx, current, ADA, "safe");
    expect(viewOf(current, viewerOf(ADA)).myTableChoice).toBe("safe");
    expect(current.tableResponses).toEqual({ ada: "safe" });
    current = respondTable(ctx, current, BEN, "safe");
    current = respondTable(ctx, current, CY, "safe");
    expect(current.participantScores.ada).toBe(50);
    expect(current.shotsTaken).toEqual({});
    const afterResult = handleAction(ctx, current, actorOf(ADA), {
      type: "respond_table",
      choice: "shot",
    });
    expect(afterResult.error).toBeDefined();
  });

  it("does not require disconnected players and marks them as missed", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 2)] },
    );
    const afterDisconnect = noError(
      handleParticipantChange(ctx, state, { type: "disconnected", participantId: BEN.id }),
    );
    expect(viewOf(afterDisconnect, viewerOf(ADA)).eligibleResponderCount).toBe(2);
    let current = respondTable(ctx, afterDisconnect, ADA, "safe");
    expect(current.phase).toBe("card_active");
    current = respondTable(ctx, current, CY, "safe");
    expect(current.phase).toBe("card_result");
    expect(current.participantScores).toEqual({ ada: 50, cy: 50 });
    expect(current.shotsTaken).toEqual({});
    const result = viewOf(current, viewerOf(ADA)).result;
    expect(result).toMatchObject({ safeCount: 2, shotCount: 0, missedCount: 1 });
    const benEntry = result?.tableEntries.find((e) => e.playerId === "ben");
    expect(benEntry).toMatchObject({ choice: "none", pointsAwarded: 0, shotsTaken: 0 });
  });

  it("auto-closes a table card when a silent player disconnects", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = respondTable(ctx, state, ADA, "safe");
    current = respondTable(ctx, current, BEN, "shot");
    expect(current.phase).toBe("card_active");
    const closed = noError(
      handleParticipantChange(ctx, current, {
        type: "disconnected",
        participantId: CY.id,
      }),
    );
    expect(closed.phase).toBe("card_result");
    expect(closed.participantScores).toEqual({ ada: 50 });
    expect(closed.shotsTaken).toEqual({ ben: 1 });
    expect(closed.roundResult?.missedCount).toBe(1);
  });

  it("GM can advance a table card early without waiting for stragglers", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 2)] },
    );
    let current = respondTable(ctx, state, ADA, "shot");
    expect(current.phase).toBe("card_active");
    const closed = gmNext(ctx, current);
    expect(closed.phase).toBe("card_result");
    expect(closed.roundResult?.timedOut).toBe(false);
    expect(closed.roundResult?.missedCount).toBe(2);
    expect(closed.shotsTaken).toEqual({ ada: 2 });
    expect(closed.participantScores).toEqual({});
    expect(closed.roundResult?.safeCount).toBe(0);
    expect(closed.roundResult?.shotCount).toBe(1);
  });

  it("closes a table card on timer expiry and marks non-responders", () => {
    const { state } = startActive(
      CORE,
      { packIds: ["custom-table"], turnSeconds: 30 },
      { packs: [tablePack("custom-table", 1)] },
    );
    const result = handleTimer(state, DOORDRINK_TURN_TIMER_ID);
    const done = result.state;
    expect(done.phase).toBe("card_result");
    expect(done.roundResult?.timedOut).toBe(true);
    expect(done.roundResult?.missedCount).toBe(3);
    expect(done.participantScores).toEqual({});
    expect(effectsOfType(result.effects, "cue_sound")[0]?.cue).toBe("skip");
  });

  it("rejects table responses from non-competing players and during non-table cards", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    const fromMod = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "respond_table",
      choice: "safe",
    });
    expect(fromMod.error).toBeDefined();
    const fromPlayGm = startActive(
      [ADA, PLAY_GM, MOD_GM],
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    // Playing GM is competing, so they can respond.
    const ok = handleAction(fromPlayGm.ctx, fromPlayGm.state, actorOf(PLAY_GM), {
      type: "respond_table",
      choice: "safe",
    });
    expect(ok.error).toBeUndefined();
    expect(ok.state.tableResponses[PLAY_GM.id]).toBe("safe");

    const solo = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const wrongType = handleAction(solo.ctx, solo.state, actorOf(ADA), {
      type: "respond_table",
      choice: "safe",
    });
    expect(wrongType.error).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* Zero-Alcohol mode                                                          */
/* -------------------------------------------------------------------------- */

describe("Do or Drink Zero-Alcohol mode", () => {
  it("switches card prompts, labels and result wording without shot language", () => {
    const { ctx, state } = startActive(
      CORE,
      {
        packIds: ["custom-table"],
        nonAlcoholMode: true,
      },
      {
        packs: [
          customPack("custom-table", [
            { type: "table", prompt: "Take 2 shots if you snore", shots: 2 },
          ]),
        ],
      },
    );
    const view = viewOf(state, viewerOf(ADA));
    expect(view.config.nonAlcoholMode).toBe(true);
    expect(view.card?.prompt).toBe("Take 2 pass penalties if you snore");
    const playerView = viewOf(state, viewerOf(ADA));
    expect(playerView.canRespondTable).toBe(true);
    // Labels come from shared helpers.
    expect(doOrDrinkTakeLabel(view.card?.shots ?? 1, true)).toBe("Take 2 Pass Penalties");
    expect(doOrDrinkTookLabel(true)).toBe("Took a Pass");

    let current = respondTable(ctx, state, ADA, "safe");
    current = respondTable(ctx, current, BEN, "shot");
    current = respondTable(ctx, current, CY, "safe");
    const result = viewOf(current, viewerOf(BEN)).result;
    expect(result?.card.prompt).toBe("Take 2 pass penalties if you snore");
    expect(result?.shotsTaken).toBe(2);
    expect(result?.myChoice).toBe("shot");
    expect(result?.myPointsAwarded).toBe(0);
    // Shared wording helper stays pass-based.
    expect(doOrDrinkTakeLabel(2, current.config.nonAlcoholMode)).toBe("Take 2 Pass Penalties");
  });

  it("counts pass penalties in shotsTaken during Zero-Alcohol solo cards", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"], nonAlcoholMode: true },
      { packs: [soloPack("custom-solo", 2)] },
    );
    const spotlightId = state.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const next = resolveSolo(ctx, state, spotlight, "shot");
    expect(next.shotsTaken[spotlight.id]).toBe(2);
    expect(next.participantScores[spotlight.id] ?? 0).toBe(0);
    const result = viewOf(next, viewerOf(spotlight)).result;
    expect(result?.soloChoice).toBe("shot");
    expect(result?.shotsTaken).toBe(2);
  });

  it("uses Most Passes Taken award wording on the final podium", () => {
    const { ctx, state: intro } = start(
      [ADA, BEN, MOD_GM],
      {
        packIds: ["custom-table"],
        roundCount: 6,
        nonAlcoholMode: true,
        turnSeconds: 0,
      },
      { packs: [tablePack("custom-table", 2)] },
    );
    let current = gmNext(ctx, intro);
    for (let round = 0; round < 6; round += 1) {
      current = respondTable(ctx, current, ADA, "safe");
      current = respondTable(ctx, current, BEN, "shot");
      expect(current.phase).toBe("card_result");
      current = gmNext(ctx, current);
    }
    expect(current.phase).toBe("final_podium");
    const podium = viewOf(current, viewerOf(ADA)).podium;
    expect(podium).not.toBeNull();
    expect(podium?.shotChampion).toMatchObject({
      playerIds: ["ben"],
      names: ["Ben"],
      count: 12,
    });
    const championHighlight = podium?.highlights.find(
      (h) => h.label === "Most Passes Taken",
    );
    expect(championHighlight?.value).toBe("Ben (12 passes)");
    expect(podium?.highlights.some((h) => h.label === "Shot Champion")).toBe(false);
    expect(podium?.highlights.some((h) => h.value.includes("passes"))).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Live crowd reactions                                                       */
/* -------------------------------------------------------------------------- */

describe("Do or Drink live crowd reactions", () => {
  it("lets non-spotlight players react during a solo card and shows them live", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const spotlightId = state.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const other = [ADA, BEN, CY].find((p) => p.id !== spotlightId) ?? BEN;

    const selfReact = handleAction(ctx, state, actorOf(spotlight), {
      type: "react",
      reaction: "respect",
    });
    expect(selfReact.error).toBeDefined();

    const reacted = noError(
      handleAction(ctx, state, actorOf(other), {
        type: "react",
        reaction: "respect",
      }),
    );
    const otherView = viewOf(reacted, viewerOf(other));
    expect(otherView.myReaction).toBe("respect");
    expect(otherView.canReact).toBe(true);
    expect(otherView.reactions).toEqual([
      {
        playerId: other.id,
        nickname: other.nickname,
        avatarColor: other.avatarColor,
        avatarIcon: other.avatarIcon,
        reaction: "respect",
      },
    ]);
    expect(viewOf(reacted, viewerOf(spotlight)).canReact).toBe(false);
    expect(viewOf(reacted, STAGE_VIEWER).reactions).toHaveLength(1);
    expect(viewOf(reacted, viewerOf(MOD_GM)).canReact).toBe(false);
  });

  it("supports all three reactions, switching your reaction, and multiple reactors", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const spotlightId = state.spotlightPlayerId;
    const others = [ADA, BEN, CY].filter((p) => p.id !== spotlightId);
    const first = others[0] ?? ADA;
    const second = others[1] ?? BEN;

    let current = noError(
      handleAction(ctx, state, actorOf(first), { type: "react", reaction: "respect" }),
    );
    current = noError(
      handleAction(ctx, current, actorOf(first), { type: "react", reaction: "shots" }),
    );
    current = noError(
      handleAction(ctx, current, actorOf(second), { type: "react", reaction: "no_cap" }),
    );
    const view = viewOf(current, viewerOf(first));
    expect(view.reactions.map((r) => r.reaction)).toEqual(["shots", "no_cap"]);
    expect(view.myReaction).toBe("shots");
  });

  it("allows reactions during card_result and resets them on the next card", () => {
    const pack = customPack("custom-solo", [
      { type: "solo", prompt: "Reaction reset dare one" },
      { type: "solo", prompt: "Reaction reset dare two" },
      { type: "solo", prompt: "Reaction reset dare three" },
    ]);
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"], roundCount: 6 },
      { packs: [pack] },
    );
    const spotlightId = state.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const other = [ADA, BEN, CY].find((p) => p.id !== spotlightId) ?? BEN;
    let current = resolveSolo(ctx, state, spotlight, "did_it");
    expect(current.phase).toBe("card_result");
    current = noError(
      handleAction(ctx, current, actorOf(other), { type: "react", reaction: "no_cap" }),
    );
    expect(viewOf(current, viewerOf(other)).reactions).toHaveLength(1);

    current = gmNext(ctx, current);
    expect(current.phase).toBe("card_active");
    expect(viewOf(current, viewerOf(other)).reactions).toEqual([]);
  });

  it("lets table players react and blocks reactions outside active cards", () => {
    const { ctx, state: intro } = start(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    const introReact = handleAction(ctx, intro, actorOf(ADA), {
      type: "react",
      reaction: "respect",
    });
    expect(introReact.error).toBeDefined();
    const active = gmNext(ctx, intro);
    const reacted = noError(
      handleAction(ctx, active, actorOf(ADA), { type: "react", reaction: "shots" }),
    );
    expect(reacted.reactions.ada).toBe("shots");
    expect(viewOf(reacted, viewerOf(BEN)).reactions[0]).toMatchObject({
      playerId: "ada",
      reaction: "shots",
    });
  });
});

/* -------------------------------------------------------------------------- */
/* GM controls, skip, participant events                                      */
/* -------------------------------------------------------------------------- */

describe("Do or Drink GM controls & participant events", () => {
  it("GM skip card works in intro and card_active and resets transient state", () => {
    const pack = customPack("custom-multi", [
      { type: "solo", prompt: "Skip dare one" },
      { type: "solo", prompt: "Skip dare two" },
      { type: "solo", prompt: "Skip dare three" },
    ]);
    const { ctx, state: intro } = start(
      CORE,
      { packIds: ["custom-multi"] },
      { packs: [pack] },
    );
    const skippedIntro = handleAction(ctx, intro, actorOf(MOD_GM), {
      type: "gm_skip_card",
    });
    const introNext = noError(skippedIntro);
    expect(introNext.phase).toBe("intro");
    expect(effectsOfType(skippedIntro.effects, "cue_sound")[0]?.cue).toBe("skip");

    const active = gmNext(ctx, introNext);
    const spotlightId = active.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const other = [ADA, BEN, CY].find((p) => p.id !== spotlightId) ?? BEN;
    let dirty = noError(
      handleAction(ctx, active, actorOf(other), { type: "react", reaction: "respect" }),
    );
    dirty = { ...dirty, tableResponses: { ada: "safe" }, paused: true };
    const skipResult = handleAction(ctx, dirty, actorOf(MOD_GM), {
      type: "gm_skip_card",
    });
    const skipped = noError(skipResult);
    expect(skipped.phase).toBe("card_active");
    expect(skipped.reactions).toEqual({});
    expect(skipped.tableResponses).toEqual({});
    expect(skipped.paused).toBe(false);
    expect(skipped.roundResult).toBeNull();
    expect(skipped.soloResolution).toBeNull();
    expect(effectsOfType(skipResult.effects, "clear_timer")[0]?.timerId).toBe(
      DOORDRINK_TURN_TIMER_ID,
    );
    expect(effectsOfType(skipResult.effects, "schedule_timer")).toHaveLength(1);
  });

  it("blocks skip_card from non-GMs and after the result", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"] },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const fromPlayer = handleAction(ctx, state, actorOf(ADA), { type: "gm_skip_card" });
    expect(fromPlayer.error).toBeDefined();
    const spotlightId = state.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const resultState = resolveSolo(ctx, state, spotlight, "did_it");
    const afterResult = handleAction(ctx, resultState, actorOf(MOD_GM), {
      type: "gm_skip_card",
    });
    expect(afterResult.error).toBeDefined();
  });

  it("rejects gm_next from non-GMs and on final_podium", () => {
    const { ctx, state } = start(CORE);
    const fromPlayer = handleAction(ctx, state, actorOf(ADA), { type: "gm_next" });
    expect(fromPlayer.error).toBeDefined();
    const finished = { ...state, phase: "final_podium" as const };
    const onFinish = handleAction(ctx, finished, actorOf(MOD_GM), { type: "gm_next" });
    expect(onFinish.error).toBeDefined();
  });

  it("ignores a stale expectedPhase on gm_next so a double-tap cannot skip a phase", () => {
    const { ctx, state } = start(CORE);
    expect(state.phase).toBe("intro");

    const stale = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "card_active",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(state);
    expect(stale.effects).toBeUndefined();
    expect(stale.state.phase).toBe("intro");

    const fresh = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(fresh.error).toBeUndefined();
    expect(fresh.state.phase).toBe("card_active");

    // Replaying the intro action after the phase already moved on is a safe no-op.
    const replay = handleAction(ctx, fresh.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(replay.error).toBeUndefined();
    expect(replay.state).toBe(fresh.state);
    expect(replay.state.phase).toBe("card_active");
  });

  it("rotates spotlight when the spotlight player leaves mid-solo", () => {
    const pack = customPack(
      "custom-solo",
      Array.from({ length: 6 }, (_, i) => ({ type: "solo" as const, prompt: `Leave dare ${i + 1}` })),
    );
    const { ctx, state } = startActive(
      [ADA, BEN, CY, MOD_GM],
      { packIds: ["custom-solo"], roundCount: 6 },
      { packs: [pack] },
    );
    const oldSpotlightId = state.spotlightPlayerId;
    const oldSpotlight = [ADA, BEN, CY].find((p) => p.id === oldSpotlightId);
    expect(oldSpotlight).toBeDefined();
    if (!oldSpotlight) return;
    const next = noError(
      handleParticipantChange(ctx, state, {
        type: "left",
        participantId: oldSpotlight.id,
      }),
    );
    expect(next.turnOrder).not.toContain(oldSpotlight.id);
    expect(next.spotlightPlayerId).not.toBe(oldSpotlight.id);
    expect(next.spotlightPlayerId).not.toBeNull();
    expect([ADA, BEN, CY].map((p) => p.id)).toContain(next.spotlightPlayerId);
  });

  it("drops a departed table player's response and auto-closes when everyone left has answered", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = respondTable(ctx, state, ADA, "safe");
    current = respondTable(ctx, current, BEN, "safe");
    expect(current.phase).toBe("card_active");
    const afterLeave = noError(
      handleParticipantChange(ctx, current, { type: "left", participantId: CY.id }),
    );
    // CY was the only non-responder and left: the two connected responses close the card.
    expect(afterLeave.phase).toBe("card_result");
    expect(afterLeave.participantScores).toEqual({ ada: 50, ben: 50 });
    expect(afterLeave.roundResult?.tableEntries.map((e) => e.playerId)).toEqual([
      "ada",
      "ben",
    ]);
  });

  it("handles joined players mid-game and gm_changed transitions", () => {
    const pack = customPack("custom-table", [{ type: "table", prompt: "Join table test" }]);
    const { ctx, state } = startActive(
      [ADA, BEN, MOD_GM],
      { packIds: ["custom-table"] },
      { packs: [pack] },
    );
    const joined = noError(
      handleParticipantChange(ctx, state, { type: "joined", participant: CY }),
    );
    expect(joined.roster.map((r) => r.id)).toContain(CY.id);
    expect(joined.turnOrder).toContain(CY.id);
    let responded = respondTable(ctx, joined, ADA, "safe");
    responded = respondTable(ctx, responded, BEN, "safe");
    responded = respondTable(ctx, responded, CY, "safe");
    expect(responded.phase).toBe("card_result");
    expect(responded.participantScores).toEqual({ ada: 50, ben: 50, cy: 50 });

    const nextState = startActive(
      [ADA, BEN, CY, MOD_GM],
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    let partial = respondTable(nextState.ctx, nextState.state, ADA, "safe");
    partial = respondTable(nextState.ctx, partial, BEN, "shot");
    const gmChanged = noError(
      handleParticipantChange(nextState.ctx, partial, {
        type: "gm_changed",
        participantId: CY.id,
        isGm: true,
        gmMode: "moderating",
      }),
    );
    expect(gmChanged.phase).toBe("card_result");
    expect(gmChanged.participantScores).toEqual({ ada: 50 });
    expect(gmChanged.shotsTaken).toEqual({ ben: 1 });
    expect(gmChanged.roundResult?.missedCount).toBe(0);
    expect(gmChanged.roundResult?.tableEntries.map((e) => e.playerId)).toEqual([
      "ada",
      "ben",
    ]);
  });

  it("rotates the solo hot seat when the spotlight player disconnects", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo-timer"], turnSeconds: 0 },
      { packs: [soloPack("custom-solo-timer", 1)] },
    );
    const spotlightId = state.spotlightPlayerId;
    expect(spotlightId).toBeTruthy();
    const disconnected = noError(
      handleParticipantChange(ctx, state, {
        type: "disconnected",
        participantId: spotlightId ?? "",
      }),
    );
    expect(disconnected.phase).toBe("card_active");
    expect(disconnected.spotlightPlayerId).not.toBe(spotlightId);
    expect(disconnected.spotlightPlayerId).toBeTruthy();
  });

  it("updates reconnection state without leaking or losing progress", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"] },
      { packs: [tablePack("custom-table", 1)] },
    );
    const disconnected = noError(
      handleParticipantChange(ctx, state, { type: "disconnected", participantId: CY.id }),
    );
    expect(viewOf(disconnected, viewerOf(ADA)).players.find((p) => p.id === "cy")?.connected).toBe(
      false,
    );
    const reconnected = noError(
      handleParticipantChange(ctx, disconnected, {
        type: "reconnected",
        participantId: CY.id,
      }),
    );
    expect(viewOf(reconnected, viewerOf(ADA)).players.find((p) => p.id === "cy")?.connected).toBe(
      true,
    );
    const after = respondTable(ctx, reconnected, CY, "safe");
    expect(after.tableResponses.cy).toBe("safe");
  });
});

/* -------------------------------------------------------------------------- */
/* Full game flow, leaderboard & podium highlights                            */
/* -------------------------------------------------------------------------- */

describe("Do or Drink full game flow, leaderboard & podium", () => {
  it("plays a 6-round game to final_podium with correct awards and commit_result", () => {
    const solo = customPack("custom-solo", [
      { type: "solo", prompt: "Final flow dare", shots: 1 },
    ]);
    const table = customPack("custom-table", [
      { type: "table", prompt: "Take 2 shots if final flow", shots: 2 },
    ]);
    const players = [ADA, BEN, MOD_GM];
    const { ctx, state: intro } = start(
      players,
      {
        packIds: ["custom-solo", "custom-table"],
        roundCount: 6,
        turnSeconds: 0,
      },
      { packs: [solo, table] },
    );
    expect(intro.phase).toBe("intro");
    let current = gmNext(ctx, intro);
    expect(current.phase).toBe("card_active");

    const soloSpotlights: string[] = [];
    for (let round = 0; round < 6; round += 1) {
      if (current.currentCard?.type === "solo") {
        const spotlightId = current.spotlightPlayerId;
        expect(spotlightId).not.toBeNull();
        if (spotlightId) soloSpotlights.push(spotlightId);
        const spotlight = players.find((p) => p.id === spotlightId) ?? ADA;
        current = resolveSolo(ctx, current, spotlight, "did_it");
      } else {
        current = respondTable(ctx, current, ADA, "safe");
        current = respondTable(ctx, current, BEN, "shot");
        expect(current.phase).toBe("card_result");
      }
      if (round < 5) {
        current = gmNext(ctx, current);
      }
    }
    expect(current.phase).toBe("card_result");
    expect(current.history).toHaveLength(6);
    expect(soloSpotlights).toHaveLength(3);

    const finishResult = handleAction(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    const finished = noError(finishResult);
    expect(finished.phase).toBe("final_podium");
    expect(isFinished(finished)).toBe(true);
    expect(finished.committed).toBe(true);
    expect(effectsOfType(finishResult.effects, "commit_result")).toHaveLength(1);
    expect(effectsOfType(finishResult.effects, "cue_sound")[0]?.cue).toBe("fanfare");
    expect(effectsOfType(finishResult.effects, "clear_all_timers")).toHaveLength(1);

    const firstSpotlightId = soloSpotlights[0] ?? "";
    const firstSpotlight = players.find((p) => p.id === firstSpotlightId);
    expect(firstSpotlight).toBeDefined();
    const bravestAward = finished.podium?.bravest;
    expect(bravestAward).toMatchObject({
      playerIds: [firstSpotlightId],
      names: [firstSpotlight?.nickname],
      count: 2,
    });
    expect(finished.podium?.shotChampion).toMatchObject({
      playerIds: ["ben"],
      names: ["Ben"],
      count: 6,
    });

    const podiumView = viewOf(finished, viewerOf(ADA)).podium;
    expect(podiumView).not.toBeNull();
    expect(podiumView?.highlights.find((h) => h.label === "Bravest at the Table")?.value).toBe(
      `${firstSpotlight?.nickname} (2 dares)`,
    );
    expect(podiumView?.highlights.find((h) => h.label === "Shot Champion")?.value).toBe(
      "Ben (6 shots)",
    );
    expect(podiumView?.highlights.find((h) => h.label === "Total Shots Taken")?.value ?? podiumView?.highlights.find((h) => h.label === "Shots Taken")?.value).toBe("6");
    expect(podiumView?.roundsPlayed).toBe(6);
    expect(podiumView?.totalShotsTaken).toBe(6);
    expect(podiumView?.winnerLabel).toBe(firstSpotlight?.nickname);
    expect(finished.podium?.winnerLabel).toBe(firstSpotlight?.nickname);

    const finishedView = viewOf(finished, viewerOf(ADA));
    expect(finishedView.card).toBeNull();
    expect(finishedView.result).toBeNull();
    expect(finishedView.podium).not.toBeNull();
    expect(finishedView.players.find((p) => p.id === "ben")?.shotsTaken).toBe(6);

    // Leaderboard feeds session + club all-time.
    const board = getLeaderboard(finished);
    expect(board.title).toBe("Do or Drink Standings");
    expect(board.unit).toBe("pts");
    expect(board.mode).toBe("individual");
    expect(board.entries[0]?.label).toBe(firstSpotlight?.nickname);
    const benBoard = board.entries.find((e) => e.id === "ben");
    expect(benBoard?.meta).toEqual({ daresCompleted: 1, shotsTaken: 6 });

    // GM cannot advance past the podium.
    const afterFinish = handleAction(ctx, finished, actorOf(MOD_GM), { type: "gm_next" });
    expect(afterFinish.error).toBeDefined();
  });

  it("handles all-zero scores gracefully on the podium", () => {
    const { ctx, state: intro } = start(
      [ADA, BEN, MOD_GM],
      { packIds: ["custom-solo"], roundCount: 6, turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    let current = gmNext(ctx, intro);
    for (let round = 0; round < 6; round += 1) {
      const spotlightId = current.spotlightPlayerId;
      const spotlight = [ADA, BEN].find((p) => p.id === spotlightId) ?? ADA;
      current = resolveSolo(ctx, current, spotlight, "shot");
      current = gmNext(ctx, current);
    }
    expect(current.phase).toBe("final_podium");
    const podium = viewOf(current, viewerOf(ADA)).podium;
    expect(podium?.winnerLabel).toBe("Pure Vibes");
    expect(podium?.summary).toContain("Nobody scored");
    expect(podium?.bravest).toBeNull();
    expect(podium?.shotChampion).not.toBeNull();
    expect(podium?.highlights.find((h) => h.label === "Bravest at the Table")?.value).toBe(
      "Nobody completed a dare",
    );
    expect(podium?.highlights.find((h) => h.label === "Shot Champion")?.value).toBe(
      "Ada & Ben (3 shots)",
    );
    const stagePodium = viewOf(current, STAGE_VIEWER).podium;
    expect(stagePodium?.shotChampion?.names).toEqual(["Ada", "Ben"]);
  });

  it("tracks active leaderboard scores, deltas and previous ranks as the game progresses", () => {
    const { ctx, state: intro } = start(
      CORE,
      { packIds: ["custom-solo"], roundCount: 6 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    const active = gmNext(ctx, intro);
    const boardBefore = getLeaderboard(active);
    expect(boardBefore.entries.every((entry) => entry.score === 0)).toBe(true);

    const spotlightId = active.spotlightPlayerId;
    const spotlight = [ADA, BEN, CY].find((p) => p.id === spotlightId) ?? ADA;
    const done = resolveSolo(ctx, active, spotlight, "did_it");
    const boardAfter = getLeaderboard(done);
    const leader = boardAfter.entries.find((e) => e.id === spotlight.id);
    expect(leader).toMatchObject({
      score: 100,
      delta: 100,
      rank: 1,
      badge: "Leading",
      meta: { daresCompleted: 1, shotsTaken: 0 },
    });
    expect(boardAfter.subtitle).toBe("Pack custom-solo");
  });

  it("podium highlight includes tie names for Bravest and Shot Champion", () => {
    const { ctx, state: intro } = start(
      [ADA, BEN, MOD_GM],
      { packIds: ["custom-table"], roundCount: 6, turnSeconds: 0 },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = gmNext(ctx, intro);
    for (let round = 0; round < 6; round += 1) {
      current = respondTable(ctx, current, ADA, "shot");
      current = respondTable(ctx, current, BEN, "shot");
      current = gmNext(ctx, current);
    }
    expect(current.phase).toBe("final_podium");
    const podium = viewOf(current, viewerOf(ADA)).podium;
    expect(podium?.shotChampion).toMatchObject({
      playerIds: ["ada", "ben"],
      names: ["Ada", "Ben"],
      count: 6,
    });
    expect(podium?.highlights.find((h) => h.label === "Shot Champion")?.value).toBe(
      "Ada & Ben (6 shots)",
    );
    expect(podium?.bravest).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Regression tests                                                           */
/* -------------------------------------------------------------------------- */

describe("Do or Drink regression fixes", () => {
  it("stale expectedCardId on gm_skip_card is an idempotent no-op", () => {
    const pack = customPack("custom-skip-stale", [
      { type: "solo", prompt: "First card" },
      { type: "solo", prompt: "Second card" },
      { type: "solo", prompt: "Third card" },
    ]);
    const { ctx, state: intro } = start(
      CORE,
      { packIds: ["custom-skip-stale"], turnSeconds: 0 },
      { packs: [pack] },
    );
    const firstId = intro.currentCard?.id ?? "";
    expect(firstId).toMatch(/^custom-skip-stale-[123]$/);

    const skipped = handleAction(ctx, intro, actorOf(MOD_GM), {
      type: "gm_skip_card",
      expectedCardId: firstId,
    });
    expect(skipped.error).toBeUndefined();
    const secondId = skipped.state.currentCard?.id ?? "";
    expect(secondId).not.toBe(firstId);

    // Double-tap replay: stale expectedCardId must not burn the next card.
    const replay = handleAction(ctx, skipped.state, actorOf(MOD_GM), {
      type: "gm_skip_card",
      expectedCardId: firstId,
    });
    expect(replay.error).toBeUndefined();
    expect(replay.state).toBe(skipped.state);
    expect(replay.state.currentCard?.id).toBe(secondId);

    // Client latch helper mirrors the guard.
    expect(doOrDrinkCanSkipCard(null, firstId)).toBe(true);
    expect(doOrDrinkCanSkipCard(firstId, firstId)).toBe(false);
    expect(doOrDrinkCanSkipCard(firstId, secondId)).toBe(true);
  });

  it("keeps a table-only custom pack when includeTableCards is off and toasts", () => {
    const pack = customPack("custom-table-only", [
      { type: "table", prompt: "Table only one", shots: 1 },
      { type: "table", prompt: "Table only two", shots: 2 },
    ]);
    const ctx = makeCtx(CORE, { packs: [...DOORDRINK_BUILTIN_PACKS, pack] });
    const config = parseConfig({
      packIds: ["custom-table-only"],
      includeTableCards: false,
      turnSeconds: 0,
    });
    const result = createInitialState(ctx, config);

    expect(result.state.cardPools).toHaveLength(1);
    expect(result.state.cardPools[0]?.packId).toBe("custom-table-only");
    expect(result.state.packTitles).toEqual(["Pack custom-table-only"]);
    expect(result.state.currentCard?.type).toBe("table");
    expect(["Table only one", "Table only two"]).toContain(result.state.currentCard?.prompt);

    const toasts = effectsOfType(result.effects, "toast");
    expect(toasts.some((t) =>
      t.message.includes("Selected pack only has table cards"),
    )).toBe(true);
  });

  it("podium self summary avoids fake #1 on an all-zero game", () => {
    expect(doOrDrinkPodiumSelfLabel({ rank: 1, score: 0 }, true)).toBe(
      "Pure Vibes — 0 pts on the board",
    );
    expect(doOrDrinkPodiumSelfLabel({ rank: 1, score: 0 }, false)).toBe(
      "You finished #1 with 0 pts",
    );
    expect(doOrDrinkPodiumSelfLabel({ rank: 2, score: 100 }, false)).toBe(
      "You finished #2 with 100 pts",
    );
  });

  it("stamps 0 points and finishes cleanly when the last competing player leaves mid-solo-card", () => {
    // Two competing players (Ada + Ben) with a solo card that has multi-shot value (150 pts).
    const { ctx, state: active } = startActive(
      [ADA, BEN, MOD_GM],
      { packIds: ["custom-solo"], roundCount: 6, turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 2)] },
    );
    expect(active.phase).toBe("card_active");
    expect(active.currentCard?.type).toBe("solo");
    expect(active.spotlightPlayerId).not.toBeNull();

    // Both competing players leave mid-card -> no competing players remain.
    let current = noError(
      handleParticipantChange(ctx, active, { type: "left", participantId: ADA.id }),
    );
    current = noError(
      handleParticipantChange(ctx, current, { type: "left", participantId: BEN.id }),
    );
    expect(active.currentCard?.type).toBe("solo");
    expect(current.spotlightPlayerId).toBeNull();

    // GM override resolves the dare for nobody.
    const resolved = handleAction(ctx, current, actorOf(MOD_GM), {
      type: "resolve_solo",
      choice: "did_it",
    });
    expect(resolved.error).toBeUndefined();
    const afterResolve = resolved.state;
    expect(afterResolve.phase).toBe("card_result");
    expect(afterResolve.roundResult?.pointsAwarded).toBe(0);
    expect(afterResolve.roundResult?.daresCompleted).toBe(false);
    expect(afterResolve.roundResult?.shotsTaken).toBe(0);
    expect(Object.values(afterResolve.participantScores)).toEqual([]);
    expect(afterResolve.daresCompleted).toEqual({});
    expect(viewOf(afterResolve, STAGE_VIEWER).result?.pointsAwarded).toBe(0);

    // gm_next finishes cleanly instead of failing with a misleading deck error.
    const advanced = handleAction(ctx, afterResolve, actorOf(MOD_GM), { type: "gm_next" });
    expect(advanced.error).toBeUndefined();
    const finished = advanced.state;
    expect(finished.phase).toBe("final_podium");
    expect(finished.podium?.summary).toBe("No competing players remain.");
    expect(finished.podium?.winnerLabel).toBe("Nobody");
    const commit = effectsOfType(advanced.effects, "commit_result");
    expect(commit).toHaveLength(1);
    expect(commit[0]?.result.summary).toBe("No competing players remain.");
  });

  it("deck-size helper subtracts built-in table cards and matches pack data", () => {
    for (const pack of DOORDRINK_BUILTIN_PACKS) {
      const actualTable = pack.items.filter((card) => card.type === "table").length;
      expect(DOORDRINK_BUILTIN_TABLE_CARD_COUNTS[pack.id]).toBe(actualTable);
      expect(doOrDrinkPackCardCount(pack.id, pack.itemCount, true)).toBe(pack.itemCount);
      expect(doOrDrinkPackCardCount(pack.id, pack.itemCount, false)).toBe(
        pack.itemCount - actualTable,
      );
    }
    // Unknown custom packs count all cards (engine keeps them if table-only).
    expect(doOrDrinkPackCardCount("custom-unknown", 6, false)).toBe(6);
    // Every built-in flag is represented.
    for (const id of SHARED_BUILTIN_PACK_IDS) {
      expect(DOORDRINK_BUILTIN_TABLE_CARD_COUNTS[id]).toBeGreaterThan(0);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Pause / auto-close and zero-competing-player error message regressions     */
/* -------------------------------------------------------------------------- */

describe("Do or Drink pause bypass & solo error message regressions", () => {
  it("blocks table responses while paused and auto-closes only when resuming", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-table"], turnSeconds: 45 },
      { packs: [tablePack("custom-table", 1)] },
    );
    let current = respondTable(ctx, state, ADA, "safe");
    current = respondTable(ctx, current, BEN, "shot");
    expect(current.phase).toBe("card_active");

    const pausedResult = handleAction(ctx, current, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    const paused = noError(pausedResult);
    expect(paused.paused).toBe(true);

    const blockedWhilePaused = handleAction(ctx, paused, actorOf(CY), {
      type: "respond_table",
      choice: "safe",
    });
    expect(blockedWhilePaused.error).toBeDefined();
    expect(blockedWhilePaused.state.phase).toBe("card_active");
    expect(blockedWhilePaused.state.paused).toBe(true);

    // Connecting player drops while paused: everyone left has answered, but
    // the card must stay paused until the host resumes.
    const afterDisconnect = noError(
      handleParticipantChange(ctx, paused, {
        type: "disconnected",
        participantId: CY.id,
      }),
    );
    expect(afterDisconnect.phase).toBe("card_active");
    expect(afterDisconnect.paused).toBe(true);

    const resumedResult = handleAction(ctx, afterDisconnect, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    const resumed = noError(resumedResult);
    expect(resumed.phase).toBe("card_result");
    expect(resumed.paused).toBe(false);
    expect(resumed.participantScores).toEqual({ ada: 50 });
    expect(resumed.shotsTaken).toEqual({ ben: 1 });
    expect(effectsOfType(resumedResult.effects, "clear_timer")).toHaveLength(1);
  });

  it("distinguishes zero competing players blocking a solo card from an empty deck", () => {
    const { ctx, state: intro } = start(
      [MOD_GM],
      { packIds: ["custom-solo"], turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 1)] },
    );
    expect(intro.phase).toBe("intro");
    expect(intro.currentCard?.type).toBe("solo");
    const startResult = handleAction(ctx, intro, actorOf(MOD_GM), { type: "gm_next" });
    expect(startResult.error).toBe(
      "No competing players at the table to take a solo card.",
    );

    // Skipping a live solo card after the last competitor leaves reports the
    // same accurate reason instead of blaming the deck.
    const active = startActive(
      [ADA, MOD_GM],
      { packIds: ["custom-solo"], turnSeconds: 0 },
      { packs: [soloPack("custom-solo", 2)] },
    );
    let current = noError(
      handleParticipantChange(active.ctx, active.state, {
        type: "left",
        participantId: ADA.id,
      }),
    );
    expect(current.phase).toBe("card_active");
    expect(current.currentCard?.type).toBe("solo");
    const skipResult = handleAction(active.ctx, current, actorOf(MOD_GM), {
      type: "gm_skip_card",
    });
    expect(skipResult.error).toBe(
      "No competing players at the table to take a solo card.",
    );
  });

  it("blocks solo resolves and reports canResolveSolo/canRespondTable false while paused (R2-5)", () => {
    const { ctx, state } = startActive(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 30 },
      { packs: [soloPack("custom-solo", 2)] },
    );
    const spotlight = [ADA, BEN, CY].find((p) => p.id === state.spotlightPlayerId);
    if (!spotlight) throw new Error("expected a spotlight player");

    const pausedResult = handleAction(ctx, state, actorOf(MOD_GM), {
      type: "gm_pause_toggle",
    });
    const paused = noError(pausedResult);
    expect(paused.paused).toBe(true);
    expect(viewOf(paused, viewerOf(spotlight)).canResolveSolo).toBe(false);

    const blockedSpotlight = handleAction(ctx, paused, actorOf(spotlight), {
      type: "resolve_solo",
      choice: "did_it",
    });
    expect(blockedSpotlight.error).toBe(
      "The card is paused — wait for the host to resume.",
    );
    expect(blockedSpotlight.state.phase).toBe("card_active");

    const blockedGm = handleAction(ctx, paused, actorOf(MOD_GM), {
      type: "resolve_solo",
      choice: "shot",
    });
    expect(blockedGm.error).toBe("The card is paused — wait for the host to resume.");
    expect(blockedGm.state.phase).toBe("card_active");

    // Resuming restores the ability to resolve.
    const resumed = noError(
      handleAction(ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" }),
    );
    expect(viewOf(resumed, viewerOf(spotlight)).canResolveSolo).toBe(true);
    const resolved = noError(
      handleAction(ctx, resumed, actorOf(spotlight), {
        type: "resolve_solo",
        choice: "did_it",
      }),
    );
    expect(resolved.phase).toBe("card_result");

    // Table cards report canRespondTable false while paused too.
    const table = startActive(
      CORE,
      { packIds: ["custom-table"], turnSeconds: 45 },
      { packs: [tablePack("custom-table", 1)] },
    );
    expect(viewOf(table.state, viewerOf(ADA)).canRespondTable).toBe(true);
    const tablePaused = noError(
      handleAction(table.ctx, table.state, actorOf(MOD_GM), { type: "gm_pause_toggle" }),
    );
    expect(viewOf(tablePaused, viewerOf(ADA)).canRespondTable).toBe(false);
  });
});

describe("Do or Drink Round 5 regressions", () => {
  it("keeps a scored player who switches to moderating on leaderboard, score rows and podium (R3-02)", () => {
    const { ctx, state: active } = startActive(
      CORE,
      { packIds: ["custom-solo"], turnSeconds: 0, roundCount: 6 },
      { packs: [soloPack("custom-solo", 2)] },
    );
    const spotlight = [ADA, BEN, CY].find((p) => p.id === active.spotlightPlayerId);
    if (!spotlight) throw new Error("expected a spotlight player");

    const resolved = resolveSolo(ctx, active, spotlight, "did_it");
    expect(resolved.phase).toBe("card_result");
    const points = resolved.participantScores[spotlight.id] ?? 0;
    expect(points).toBeGreaterThan(0);

    const switched = handleParticipantChange(ctx, resolved, {
      type: "gm_changed",
      participantId: spotlight.id,
      isGm: true,
      gmMode: "moderating",
    }).state;

    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === spotlight.id)).toMatchObject({
      score: points,
      rank: 1,
      badge: "Leading",
    });
    // Zero-score moderating GM is still excluded.
    expect(board.entries.some((entry) => entry.id === MOD_GM.id)).toBe(false);

    const projected = viewOf(switched, viewerOf(ADA));
    expect(projected.players.find((p) => p.id === spotlight.id)?.score).toBe(points);
    expect(projected.players.some((p) => p.id === MOD_GM.id)).toBe(false);
    // The demoted GM stays in standings but drops out of competing-only views (P3-3).
    expect(projected.players.find((p) => p.id === spotlight.id)?.isCompeting).toBe(false);
    expect(projected.players.filter((p) => p.isCompeting).map((p) => p.id)).not.toContain(
      spotlight.id,
    );

    // Flip the remaining zero-score players to moderating so the card result
    // immediately crowns the standings leader.
    let current = switched;
    for (const player of [ADA, BEN, CY]) {
      if (player.id === spotlight.id) continue;
      current = handleParticipantChange(ctx, current, {
        type: "gm_changed",
        participantId: player.id,
        isGm: true,
        gmMode: "moderating",
      }).state;
    }
    const podiumResult = handleAction(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    const finished = noError(podiumResult);
    expect(finished.phase).toBe("final_podium");
    expect(finished.podium?.winnerLabel).toBe(spotlight.nickname);
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings).toEqual([
      { participantId: spotlight.id, rawScore: points, rank: 1 },
    ]);
    expect(getLeaderboard(finished).entries.find((entry) => entry.id === spotlight.id)?.score).toBe(
      points,
    );
  });
});

describe("Do or Drink Round 6 regressions", () => {
  it("R6-06: refreshes the stored podium when a podium player is kicked or changes role", () => {
    const solo = soloPack("custom-solo", 1);
    const players = [ADA, BEN, MOD_GM];
    const { ctx, state: intro } = start(
      players,
      { packIds: ["custom-solo"], roundCount: 6, turnSeconds: 0 },
      { packs: [solo] },
    );
    let current = gmNext(ctx, intro);
    for (let round = 0; round < 6; round += 1) {
      const spotlightId = current.spotlightPlayerId;
      const spotlight = [ADA, BEN].find((p) => p.id === spotlightId) ?? ADA;
      current = resolveSolo(
        ctx,
        current,
        spotlight,
        spotlight.id === "ada" ? "did_it" : "shot",
      );
      if (round < 5) current = gmNext(ctx, current);
    }
    expect(current.phase).toBe("card_result");
    const finished = gmNext(ctx, current);
    expect(finished.phase).toBe("final_podium");
    const before = viewOf(finished, viewerOf(ADA)).podium!;
    expect(before.bravest?.names).toContain("Ada");
    expect(before.bravest?.names).not.toContain("Ben");
    expect(before.shotChampion?.names).toContain("Ben");
    expect(before.shotChampion?.names).not.toContain("Ada");

    // Kick the dare champion while the podium is showing.
    const kicked = handleParticipantChange(ctx, finished, {
      type: "left",
      participantId: "ada",
    });
    expect(kicked.state.phase).toBe("final_podium");
    expect(effectsOfType(kicked.effects, "commit_result")).toHaveLength(0);
    const afterKick = viewOf(kicked.state, viewerOf(BEN)).podium!;
    expect(afterKick.bravest).toBeNull();
    expect(afterKick.winnerLabel).toBe("Pure Vibes");
    expect(afterKick.summary).toContain("Nobody scored");
    expect(
      afterKick.highlights.find((h) => h.label === "Bravest at the Table")?.value,
    ).toBe("Nobody completed a dare");
    expect(JSON.stringify(afterKick)).not.toContain("Ada");

    // A 0-score player switching to moderating also refreshes without re-committing.
    const demoted = handleParticipantChange(ctx, kicked.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect(effectsOfType(demoted.effects, "commit_result")).toHaveLength(0);
    expect(demoted.state.phase).toBe("final_podium");
    const afterDemote = viewOf(demoted.state, viewerOf(MOD_GM)).podium!;
    expect(afterDemote.shotChampion).toBeNull();
    expect(JSON.stringify(afterDemote)).not.toContain("Ben");
  });
});


/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Do or Drink post-podium roster guards", () => {
  function playToPodium() {
    const solo = soloPack("custom-solo", 1);
    const { ctx, state: intro } = start(
      [ADA, BEN, MOD_GM],
      { packIds: ["custom-solo"], roundCount: 6, turnSeconds: 0 },
      { packs: [solo] },
    );
    let current = gmNext(ctx, intro);
    for (let round = 0; round < 6; round += 1) {
      const spotlightId = current.spotlightPlayerId;
      const spotlight = [ADA, BEN].find((p) => p.id === spotlightId) ?? ADA;
      current = resolveSolo(
        ctx,
        current,
        spotlight,
        spotlight.id === ADA.id ? "did_it" : "shot",
      );
      if (round < 5) current = gmNext(ctx, current);
    }
    expect(current.phase).toBe("card_result");
    current = gmNext(ctx, current);
    expect(current.phase).toBe("final_podium");
    return { ctx, state: current, spotlight: ADA };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(joined.turnOrder).not.toContain("late");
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
    const { ctx, state, spotlight } = playToPodium();
    expect(state.podium?.winnerLabel).toBe(spotlight.nickname);

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...spotlight, nickname: "Fresh Winner" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.winnerLabel).toBe("Fresh Winner");

    const tampered = {
      ...renamed.state,
      roster: renamed.state.roster.map((p) =>
        p.id === spotlight.id ? { ...p, nickname: "GM Refresh Winner" } : p,
      ),
    };
    const gmSwitched = handleParticipantChange(ctx, tampered, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect((gmSwitched.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(gmSwitched.state.podium?.winnerLabel).toBe("GM Refresh Winner");
  });
});
