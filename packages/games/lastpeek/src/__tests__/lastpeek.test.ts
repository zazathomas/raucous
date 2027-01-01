import type {
  GameActor,
  GameContext,
  GameEffect,
  GameFinalResult,
  GameParticipant,
  ParticipantEvent,
  StateViewer,
  TransitionResult,
} from "@raucous/game-sdk";
import {
  LastPeekArenaItemSchema,
  TEAM_PRESETS,
  type ContentPackFull,
  type ContentPackMeta,
  type LastPeekArenaItem,
} from "@raucous/shared";
import { describe, expect, it } from "vitest";

import {
  LASTPEEK_AIM_TIMER_ID,
  LASTPEEK_DEFAULT_CONFIG,
  LASTPEEK_MANIFEST,
  LASTPEEK_REVEAL_TIMER_ID,
  LASTPEEK_SCORING,
  LastPeekActionSchema,
  LastPeekConfigSchema,
  type LastPeekAction,
  type LastPeekAward,
  type LastPeekConfig,
  type LastPeekEscapeOutcome,
  type LastPeekExchangeResolution,
  type LastPeekShotOutcome,
  type LastPeekView,
  type WindowIndex,
} from "../shared";
import {
  LASTPEEK_MAX_ARENA_POOL,
  lastpeekServerModule,
  type LastPeekState,
} from "../server/engine";
import {
  DEFAULT_FALLBACK_ARENA,
  GLOBAL_ARENAS_PACK,
  LASTPEEK_BUILTIN_PACKS,
  NAIJA_ARENAS_PACK,
} from "../server/packs";

/* -------------------------------------------------------------------------- */
/* Fixtures & helpers                                                         */
/* -------------------------------------------------------------------------- */

const BASE_COLORS = [
  "terracotta",
  "sage",
  "ochre",
  "cobalt",
  "plum",
  "pine",
  "rust",
  "indigo",
] as const;

const BASE_ICONS = [
  "op_shade",
  "op_spark",
  "op_drift",
  "op_bass",
  "op_gizmo",
  "op_cozy",
  "op_nova",
  "op_chill",
  "op_rico",
  "op_luna",
  "op_brain",
  "op_blitz",
] as const;

function makeParticipant(
  id: string,
  nickname: string,
  overrides: Partial<GameParticipant> = {},
): GameParticipant {
  const numericIndex = Number.parseInt(id.replace(/\D+/g, ""), 10);
  const slot = Number.isFinite(numericIndex) ? numericIndex : 0;
  return {
    id,
    nickname,
    avatarColor: BASE_COLORS[slot % BASE_COLORS.length] ?? "terracotta",
    avatarIcon: BASE_ICONS[slot % BASE_ICONS.length] ?? "op_shade",
    isGm: false,
    gmMode: "playing",
    connected: true,
    clubProfileId: null,
    ...overrides,
  };
}

const p1 = makeParticipant("p1", "Ada");
const p2 = makeParticipant("p2", "Grace");
const p3 = makeParticipant("p3", "Tobi");
const p4 = makeParticipant("p4", "Zainab");
const p5 = makeParticipant("p5", "Chinedu");
const p6 = makeParticipant("p6", "Funke");
const p7 = makeParticipant("p7", "Sadiq");
const p8 = makeParticipant("p8", "Amara");

const modGm = makeParticipant("gm", "Host", {
  isGm: true,
  gmMode: "moderating",
  avatarColor: "plum",
  avatarIcon: "op_spark",
});
const playingGm = makeParticipant("pgm", "Player Host", {
  isGm: true,
  gmMode: "playing",
  avatarColor: "cobalt",
  avatarIcon: "op_nova",
});

function actorFor(p: GameParticipant): GameActor {
  return { participantId: p.id, isGm: p.isGm, gmMode: p.gmMode };
}

function viewerFor(p: GameParticipant): StateViewer {
  return {
    kind: "participant",
    participantId: p.id,
    isGm: p.isGm,
    gmMode: p.gmMode,
  };
}

const STAGE_VIEWER: StateViewer = { kind: "stage" };

function metaOf(pack: ContentPackFull<LastPeekArenaItem>): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  void _items;
  return { ...meta, itemCount: pack.items.length };
}

function sequenceRandom(values: readonly number[], fallback = 0.42): () => number {
  let index = 0;
  return () => {
    if (values.length === 0) return fallback;
    const value = values[index % values.length];
    index += 1;
    return value ?? fallback;
  };
}

function makeContext(
  options: {
    participants?: GameParticipant[];
    packs?: ContentPackFull<LastPeekArenaItem>[];
    now?: number;
    random?: () => number;
  } = {},
): GameContext {
  const packs = options.packs ?? [];
  return {
    roomId: "room-1",
    roomCode: "PEEK",
    now: options.now ?? 1_000,
    random: options.random ?? sequenceRandom([0.42]),
    participants: options.participants ?? [modGm, p1, p2],
    packs: {
      getPack: (packId) => packs.find((pack) => pack.id === packId) ?? null,
      listPacks: (gameId) =>
        packs.filter((pack) => pack.gameId === gameId).map((pack) => metaOf(pack)),
    },
  };
}

function baseConfig(overrides: Partial<LastPeekConfig> = {}): LastPeekConfig {
  return { ...LASTPEEK_DEFAULT_CONFIG, ...overrides };
}

function newGame(options: {
  participants: GameParticipant[];
  config?: Partial<LastPeekConfig>;
  packs?: ContentPackFull<LastPeekArenaItem>[];
  now?: number;
  random?: () => number;
}): { ctx: GameContext; state: LastPeekState; effects: GameEffect[] } {
  const ctx = makeContext({
    participants: options.participants,
    packs: options.packs,
    now: options.now,
    random: options.random,
  });
  const created = lastpeekServerModule.createInitialState(
    ctx,
    baseConfig(options.config ?? {}),
  );
  if (created.error) throw new Error(created.error);
  return { ctx, state: created.state, effects: created.effects ?? [] };
}

function attempt(
  state: LastPeekState,
  ctx: GameContext,
  actor: GameActor,
  action: LastPeekAction,
): TransitionResult<LastPeekState> {
  return lastpeekServerModule.handleAction(ctx, state, actor, action);
}

function apply(
  state: LastPeekState,
  ctx: GameContext,
  actor: GameActor,
  action: LastPeekAction,
): { state: LastPeekState; effects: GameEffect[] } {
  const result = attempt(state, ctx, actor, action);
  if (result.error) throw new Error(result.error);
  return { state: result.state, effects: result.effects ?? [] };
}

function expectError(
  state: LastPeekState,
  ctx: GameContext,
  actor: GameActor,
  action: LastPeekAction,
): string {
  const result = attempt(state, ctx, actor, action);
  expect(result.error, `expected error for ${action.type}`).toBeTruthy();
  expect(result.state).toBe(state);
  return result.error ?? "";
}

function useTimer(
  state: LastPeekState,
  ctx: GameContext,
  timerId: string,
): { state: LastPeekState; effects: GameEffect[] } {
  const result = lastpeekServerModule.handleTimer(ctx, state, timerId);
  if (result.error) throw new Error(result.error);
  return { state: result.state, effects: result.effects ?? [] };
}

function changeParticipant(
  state: LastPeekState,
  ctx: GameContext,
  event: ParticipantEvent,
): { state: LastPeekState; effects: GameEffect[] } {
  const result = lastpeekServerModule.handleParticipantChange(ctx, state, event);
  if (result.error) throw new Error(result.error);
  return { state: result.state, effects: result.effects ?? [] };
}

function viewFor(state: LastPeekState, viewer: StateViewer): LastPeekView {
  return lastpeekServerModule.projectState(state, viewer);
}

function pView(state: LastPeekState, p: GameParticipant): LastPeekView {
  return viewFor(state, viewerFor(p));
}

function stageView(state: LastPeekState): LastPeekView {
  return viewFor(state, STAGE_VIEWER);
}

interface ShotInput {
  peekWindow: WindowIndex;
  targetId: string;
  aimWindow: WindowIndex;
  overcharge?: boolean;
}

function shot(
  state: LastPeekState,
  ctx: GameContext,
  p: GameParticipant,
  input: ShotInput,
): TransitionResult<LastPeekState> {
  return lastpeekServerModule.handleAction(ctx, state, actorFor(p), {
    type: "submit_shot",
    ...input,
  });
}

function lock(
  state: LastPeekState,
  ctx: GameContext,
  p: GameParticipant,
  input: ShotInput,
): { state: LastPeekState; effects: GameEffect[] } {
  const result = shot(state, ctx, p, input);
  if (result.error) throw new Error(result.error);
  return { state: result.state, effects: result.effects ?? [] };
}

function startGame(options: {
  participants: GameParticipant[];
  config?: Partial<LastPeekConfig>;
  packs?: ContentPackFull<LastPeekArenaItem>[];
  /** Random source used for the initial arena shuffle. */
  random?: () => number;
  /** Random source installed just before gm_start (drives Hot Window rolls). */
  hotRandom?: () => number;
  gm?: GameParticipant;
}): { ctx: GameContext; state: LastPeekState; effects: GameEffect[] } {
  const { ctx, state } = newGame(options);
  if (options.hotRandom) ctx.random = options.hotRandom;
  const gm = options.gm ?? modGm;
  const started = apply(state, ctx, actorFor(gm), { type: "gm_start" });
  return { ctx, state: started.state, effects: started.effects };
}

function resolutionOf(state: LastPeekState): LastPeekExchangeResolution {
  if (!state.lastResolution) throw new Error("No resolution available");
  return state.lastResolution;
}

function shotFrom(
  resolution: LastPeekExchangeResolution,
  attackerId: string,
): LastPeekShotOutcome {
  const found = resolution.shots.find((entry) => entry.attackerId === attackerId);
  if (!found) throw new Error(`No shot from ${attackerId}`);
  return found;
}

function escapeFor(
  resolution: LastPeekExchangeResolution,
  participantId: string,
): LastPeekEscapeOutcome {
  const found = resolution.escapes.find((entry) => entry.participantId === participantId);
  if (!found) throw new Error(`No escape entry for ${participantId}`);
  return found;
}

function effectsOfType(effects: readonly GameEffect[], type: GameEffect["type"]): GameEffect[] {
  return effects.filter((effect) => effect.type === type);
}

function commitResults(effects: readonly GameEffect[]): Array<{ result: GameFinalResult }> {
  return effects.filter(
    (effect): effect is Extract<GameEffect, { type: "commit_result" }> =>
      effect.type === "commit_result",
  );
}

function toastMessages(effects: readonly GameEffect[]): string[] {
  return effects
    .filter((effect): effect is Extract<GameEffect, { type: "toast" }> => effect.type === "toast")
    .map((effect) => effect.message);
}

function soundCues(effects: readonly GameEffect[]): string[] {
  return effects
    .filter((effect): effect is Extract<GameEffect, { type: "cue_sound" }> => effect.type === "cue_sound")
    .map((effect) => String(effect.cue));
}

function awardById(awards: readonly LastPeekAward[], id: string): LastPeekAward | undefined {
  return awards.find((award) => award.id === id);
}

/**
 * Removes the only two fields that legitimately change when a rival locks a shot:
 * `lockedCount` and each player's `hasLocked`. If any other field differs, a pending
 * shot (window, target, aim, or Overcharge) leaked into the view.
 */
function stripLockVolatile(view: LastPeekView): LastPeekView {
  return {
    ...view,
    lockedCount: 0,
    players: view.players.map((player) => ({ ...player, hasLocked: false })),
    standings: view.standings.map((player) => ({ ...player, hasLocked: false })),
  };
}

function activePlayersWithHot(state: LastPeekState): Array<{
  id: string;
  hotWindow: WindowIndex | null;
  overheatedWindow: WindowIndex | null;
}> {
  return Object.values(state.players)
    .filter((player) => !player.departed)
    .map((player) => ({
      id: player.id,
      hotWindow: player.hotWindow,
      overheatedWindow: player.overheatedWindow,
    }));
}

/* -------------------------------------------------------------------------- */
/* 1. Built-in packs & schema validation                                       */
/* -------------------------------------------------------------------------- */

describe("Last Peek · built-in packs & schema validation", () => {
  it("ships two built-in arena packs with the expected editions and metadata", () => {
    expect(LASTPEEK_BUILTIN_PACKS).toHaveLength(2);
    expect(LASTPEEK_BUILTIN_PACKS[0]).toBe(NAIJA_ARENAS_PACK);
    expect(LASTPEEK_BUILTIN_PACKS[1]).toBe(GLOBAL_ARENAS_PACK);

    expect(NAIJA_ARENAS_PACK.category).toBe("Nigerian Edition");
    expect(GLOBAL_ARENAS_PACK.category).toBe("Global Classics");

    for (const pack of LASTPEEK_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("lastpeek");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.id).toBeTruthy();
      expect(pack.title.trim().length).toBeGreaterThan(0);
      expect(pack.description.trim().length).toBeGreaterThan(0);
      expect(pack.items.length).toBe(6);
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.authorProfileId).toBeNull();
    }
  });

  it("validates every arena item against LastPeekArenaItemSchema with globally unique ids", () => {
    const seenIds = new Set<string>();
    for (const pack of LASTPEEK_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const parsed = LastPeekArenaItemSchema.safeParse(item);
        expect(parsed.success, `${item.id} should validate`).toBe(true);
        if (!parsed.success) continue;
        expect(parsed.data).toEqual(item);
        expect(seenIds.has(item.id), `duplicate arena id ${item.id}`).toBe(false);
        seenIds.add(item.id);
      }
    }
    expect(seenIds.size).toBe(12);
    expect(DEFAULT_FALLBACK_ARENA).toBe(LASTPEEK_BUILTIN_PACKS[0]?.items[0]);
    expect(LastPeekArenaItemSchema.safeParse(DEFAULT_FALLBACK_ARENA).success).toBe(true);
  });

  it("gives every built-in arena three non-empty window labels", () => {
    for (const pack of LASTPEEK_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(item.windowLabels).toHaveLength(3);
        for (const label of item.windowLabels) {
          expect(typeof label).toBe("string");
          expect(label.length).toBeGreaterThan(0);
          expect(label).toBe(label.trim());
        }
        expect(new Set(item.windowLabels).size).toBe(3);
      }
    }
  });

  it("rejects malformed arena items and invalid action payloads via Zod schemas", () => {
    const badArena = LastPeekArenaItemSchema.safeParse({
      id: "bad-arena",
      name: "Bad Arena",
      location: "Nowhere",
      flavor: "Only two windows here.",
      windowLabels: ["Left", "Right"],
      paletteKey: "rooftop",
    });
    expect(badArena.success).toBe(false);

    const emptyLabelArena = LastPeekArenaItemSchema.safeParse({
      id: "empty-label",
      name: "Empty Label",
      location: "Nowhere",
      flavor: "A blank window label.",
      windowLabels: ["Left", "  ", "Right"],
      paletteKey: "rooftop",
    });
    expect(emptyLabelArena.success).toBe(false);

    expect(
      LastPeekActionSchema.safeParse({
        type: "submit_shot",
        peekWindow: 0,
        targetId: "p2",
        aimWindow: 2,
        overcharge: true,
      }).success,
    ).toBe(true);
    expect(
      LastPeekActionSchema.safeParse({
        type: "submit_shot",
        peekWindow: 3,
        targetId: "p2",
        aimWindow: 0,
      }).success,
    ).toBe(false);
    expect(
      LastPeekActionSchema.safeParse({
        type: "submit_shot",
        peekWindow: 0,
        targetId: "",
        aimWindow: 0,
      }).success,
    ).toBe(false);
    expect(LastPeekActionSchema.safeParse({ type: "gm_start" }).success).toBe(true);
    expect(LastPeekActionSchema.safeParse({ type: "not_an_action" }).success).toBe(false);
  });

  it("exposes a coherent manifest and default config", () => {
    expect(LASTPEEK_MANIFEST.id).toBe("lastpeek");
    expect(LASTPEEK_MANIFEST.name).toBe("Last Peek");
    expect(LASTPEEK_MANIFEST.minPlayers).toBe(2);
    expect(LASTPEEK_MANIFEST.maxPlayers).toBe(12);
    expect(LASTPEEK_MANIFEST.supportsTeams).toBe(true);
    expect(LASTPEEK_MANIFEST.supportsBigScreen).toBe(true);
    expect(LASTPEEK_MANIFEST.supportsPlayingGm).toBe(true);
    expect(LASTPEEK_MANIFEST.rules).toHaveLength(3);
    for (const rule of LASTPEEK_MANIFEST.rules ?? []) {
      expect(rule.trim().length).toBeGreaterThan(0);
    }

    const parsed = LastPeekConfigSchema.parse({});
    expect(parsed.mode).toBe("solo");
    expect(parsed.exchangeCount).toBe(10);
    expect(parsed.aimSeconds).toBe(12);
    expect(parsed.revealSeconds).toBe(5);
    expect(parsed.hotWindowEnabled).toBe(true);
    expect(parsed.overchargeEnabled).toBe(true);
    expect(parsed.autoAdvance).toBe(true);
    expect(parsed.useRoomTeams).toBe(true);
    expect(parsed.teamNames).toEqual(TEAM_PRESETS.slice(0, 4).map((preset) => preset.name));
    expect(parsed).toEqual(LASTPEEK_DEFAULT_CONFIG);
    expect(LASTPEEK_SCORING).toMatchObject({
      HIT: 2,
      OVERCHARGE_HIT: 4,
      HOT_SURVIVE: 1,
      CLEAN_ESCAPE: 2,
      STREAK_BONUS: 1,
      STREAK_THRESHOLD: 3,
    });
  });

  it("uses the full built-in arena pool and starts in briefing when no packs are provided", () => {
    const { state, effects } = newGame({ participants: [modGm, p1, p2] });
    expect(effects).toHaveLength(0);
    expect(state.phase).toBe("briefing");
    expect(state.exchangeNumber).toBe(0);
    expect(state.exchangesCompleted).toBe(0);
    expect(state.formatLabel).toBe("1v1 Duel");
    expect(state.arenaPool).toHaveLength(12);
    expect(state.arenaPool.length).toBeLessThanOrEqual(LASTPEEK_MAX_ARENA_POOL);
    expect(state.arena).toBe(state.arenaPool[0]);
    expect(LastPeekArenaItemSchema.safeParse(state.arena).success).toBe(true);
    expect(lastpeekServerModule.isFinished(state)).toBe(false);

    const view = pView(state, p1);
    expect(view.phase).toBe("briefing");
    expect(view.exchangeNumber).toBe(0);
    expect(view.myChoice).toBeNull();
    expect(view.lastResolution).toBeNull();
    expect(view.moderatorIntel).toBeNull();
    expect(view.sightlineTargetIds).toEqual([]);
    expect(view.canSubmit).toBe(false);
    expect(view.canActAsGm).toBe(false);
    expect(view.myHotWindow).toBeNull();
    expect(view.myOverheatedWindow).toBeNull();
    expect(view.awards).toEqual([]);
  });

  it("falls back to built-in arenas with a warning toast when requested packs are missing", () => {
    const { state, effects } = newGame({
      participants: [modGm, p1, p2],
      config: { packIds: ["does-not-exist"] },
    });
    expect(state.arenaPool).toHaveLength(12);
    expect(toastMessages(effects)).toEqual([
      "Selected pack unavailable — using built-in Last Peek arenas instead.",
    ]);
    expect(effectsOfType(effects, "toast")[0]).toMatchObject({ level: "warning" });
  });

  it("loads valid custom pack arenas, skips malformed items and rejects other games' packs", () => {
    const customItem: LastPeekArenaItem = {
      id: "custom-roof",
      name: "Custom Roof",
      location: "Test Quarter",
      flavor: "A custom arena supplied by the pack provider, complete with two vents.",
      windowLabels: ["Left Vent", "Middle Vent", "Right Vent"],
      paletteKey: "rooftop",
    };
    const customPack: ContentPackFull<LastPeekArenaItem> = {
      id: "custom-pack",
      gameId: "lastpeek",
      title: "Custom Pack",
      description: "Custom test pack",
      category: "Custom",
      isBuiltin: false,
      itemCount: 2,
      authorProfileId: null,
      authorName: null,
      createdAt: 1,
      updatedAt: 1,
      items: [
        customItem,
        {
          id: "broken-item",
          name: "Broken",
          location: "Nowhere",
          flavor: "Missing a window label.",
          windowLabels: ["Only One", "Two"],
          paletteKey: "rooftop",
        } as unknown as LastPeekArenaItem,
      ],
    };
    const foreignPack: ContentPackFull<LastPeekArenaItem> = {
      ...customPack,
      id: "foreign-pack",
      gameId: "riddles",
      items: [customItem],
    };

    const { state, effects } = newGame({
      participants: [modGm, p1, p2],
      config: { packIds: ["custom-pack"] },
      packs: [customPack],
    });
    expect(effects).toHaveLength(0);
    expect(state.arenaPool).toEqual([customItem]);
    expect(state.arena).toEqual(customItem);

    const foreign = newGame({
      participants: [modGm, p1, p2],
      config: { packIds: ["foreign-pack"] },
      packs: [foreignPack],
    });
    expect(foreign.state.arenaPool).toHaveLength(12);
    expect(toastMessages(foreign.effects)).toHaveLength(1);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. 1v1 Duel full match loop                                                */
/* -------------------------------------------------------------------------- */

describe("Last Peek · 1v1 Duel full match loop", () => {
  it("starts from briefing into aiming and schedules the aim timer plus round-start cue", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, aimSeconds: 9 },
    });
    const started = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    expect(started.state.phase).toBe("aiming");
    expect(started.state.exchangeNumber).toBe(1);
    expect(started.state.formatLabel).toBe("1v1 Duel");
    expect(effectsOfType(started.effects, "schedule_timer")).toEqual([
      {
        type: "schedule_timer",
        timerId: LASTPEEK_AIM_TIMER_ID,
        durationMs: 9000,
      },
    ]);
    expect(soundCues(started.effects)).toEqual(["turn_start"]);

    const ada = pView(started.state, p1);
    expect(ada.phase).toBe("aiming");
    expect(ada.exchangeNumber).toBe(1);
    expect(ada.totalExchanges).toBe(4);
    expect(ada.activeCount).toBe(2);
    expect(ada.lockedCount).toBe(0);
    expect(ada.canSubmit).toBe(true);
    expect(ada.isCompeting).toBe(true);
    expect(ada.sightlineTargetIds).toEqual([p2.id]);
    expect(ada.myHotWindow).not.toBeNull();
    const grace = pView(started.state, p2);
    expect(grace.sightlineTargetIds).toEqual([p1.id]);
    expect(grace.canSubmit).toBe(true);
  });

  it("auto-resolves as soon as both duelists lock, scheduling the reveal timer", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, autoAdvance: true },
    });

    const oneLock = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(oneLock.effects).toEqual([]);
    expect(oneLock.state.phase).toBe("aiming");
    expect(oneLock.state.pendingChoices[p1.id]).toBeDefined();
    const midView = pView(oneLock.state, p2);
    expect(midView.lockedCount).toBe(1);
    expect(midView.myChoice).toBeNull();

    const resolved = lock(oneLock.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(resolved.state.phase).toBe("reveal");
    expect(resolved.state.exchangesCompleted).toBe(1);
    expect(resolved.state.pendingChoices).toEqual({});
    const resolution = resolutionOf(resolved.state);
    expect(resolution.exchangeNumber).toBe(1);
    expect(resolution.shots).toHaveLength(2);
    expect(resolution.escapes).toHaveLength(2);
    expect(shotFrom(resolution, p1.id).hit).toBe(true);
    expect(shotFrom(resolution, p2.id).hit).toBe(true);
    expect(resolution.highlight.kind).toBe("crossfire");

    expect(effectsOfType(resolved.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);
    expect(effectsOfType(resolved.effects, "schedule_timer")).toEqual([
      {
        type: "schedule_timer",
        timerId: LASTPEEK_REVEAL_TIMER_ID,
        durationMs: 5000,
      },
    ]);
    expect(soundCues(resolved.effects)).toEqual(["correct"]);

    const revealView = pView(resolved.state, p1);
    expect(revealView.lastResolution).not.toBeNull();
    expect(revealView.myChoice).toBeNull();
    expect(revealView.players.every((player) => player.hasLocked === false)).toBe(true);
  });

  it("advances from reveal to the next exchange and keeps only the previous highlight", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, autoAdvance: false },
    });
    let next = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    next = lock(next.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    expect(next.state.phase).toBe("reveal");

    const advanced = apply(next.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(advanced.state.pendingChoices).toEqual({});
    expect(pView(advanced.state, p1).lastResolution).toBeNull();
    expect(stageView(advanced.state).lastResolution).toBeNull();
    expect(advanced.state.previousHighlight?.kind).toBe("crossfire");
    expect(effectsOfType(advanced.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: LASTPEEK_REVEAL_TIMER_ID },
    ]);
    expect(effectsOfType(advanced.effects, "schedule_timer")).toEqual([
      {
        type: "schedule_timer",
        timerId: LASTPEEK_AIM_TIMER_ID,
        durationMs: 12000,
      },
    ]);

    const aimingView = pView(advanced.state, p1);
    expect(aimingView.lastResolution).toBeNull();
    expect(aimingView.previousHighlight?.kind).toBe("crossfire");
    expect(aimingView.exchangeNumber).toBe(2);
    expect(aimingView.sightlineTargetIds).toEqual([p2.id]);
  });

  it("runs a full 4-exchange duel to podium and emits commit_result exactly once", () => {
    const started = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: true,
        autoAdvance: true,
      },
    });
    const { ctx } = started;
    let state = started.state;
    const allEffects: GameEffect[] = [...started.effects];

    // Exchange 1: both hit each other (crossfire), +2 each.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    allEffects.push(...step.effects);
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    allEffects.push(...step.effects);
    state = step.state;
    expect(state.phase).toBe("reveal");
    expect(state.players[p1.id]?.score).toBe(2);
    expect(state.players[p2.id]?.score).toBe(2);
    expect(shotFrom(resolutionOf(state), p1.id).mutualCrossfire).toBe(true);

    // Advance to exchange 2 via gm_next_exchange.
    const advanced = apply(state, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    allEffects.push(...advanced.effects);
    state = advanced.state;
    expect(state.exchangeNumber).toBe(2);

    // Exchange 2: both hit again (+2 each, streak 2).
    step = lock(state, ctx, p1, { peekWindow: 1, targetId: p2.id, aimWindow: 2 });
    allEffects.push(...step.effects);
    step = lock(step.state, ctx, p2, { peekWindow: 2, targetId: p1.id, aimWindow: 1 });
    allEffects.push(...step.effects);
    state = step.state;
    expect(state.players[p1.id]?.score).toBe(4);
    expect(state.players[p2.id]?.score).toBe(4);

    // Advance to exchange 3 via the reveal timer (autoAdvance).
    let timed = useTimer(state, ctx, LASTPEEK_REVEAL_TIMER_ID);
    allEffects.push(...timed.effects);
    state = timed.state;
    expect(state.phase).toBe("aiming");
    expect(state.exchangeNumber).toBe(3);

    // Exchange 3: third straight hit adds the +1 streak bonus (+3 each).
    step = lock(state, ctx, p1, { peekWindow: 2, targetId: p2.id, aimWindow: 0 });
    allEffects.push(...step.effects);
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    allEffects.push(...step.effects);
    state = step.state;
    expect(state.players[p1.id]?.score).toBe(7);
    expect(state.players[p2.id]?.score).toBe(7);
    expect(shotFrom(resolutionOf(state), p1.id).streakBonus).toBe(1);

    timed = useTimer(state, ctx, LASTPEEK_REVEAL_TIMER_ID);
    allEffects.push(...timed.effects);
    state = timed.state;
    expect(state.exchangeNumber).toBe(4);

    // Exchange 4: Ada goes Overcharge (+4 + 1 streak = +5), Grace lands +3.
    step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
      overcharge: true,
    });
    allEffects.push(...step.effects);
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    allEffects.push(...step.effects);
    state = step.state;
    expect(state.players[p1.id]?.score).toBe(12);
    expect(state.players[p2.id]?.score).toBe(10);
    expect(state.players[p1.id]?.overchargeUsed).toBe(true);
    expect(resolutionOf(state).highlight.kind).toBe("overcharge_hit");
    expect(commitResults(allEffects)).toHaveLength(0);

    // Reveal timer finishes the match on the final exchange.
    const finished = useTimer(state, ctx, LASTPEEK_REVEAL_TIMER_ID);
    allEffects.push(...finished.effects);
    state = finished.state;
    expect(state.phase).toBe("podium");
    expect(lastpeekServerModule.isFinished(state)).toBe(true);
    expect(state.exchangesCompleted).toBe(4);
    expect(effectsOfType(finished.effects, "clear_all_timers")).toHaveLength(1);
    expect(soundCues(finished.effects)).toEqual(["fanfare"]);

    const commits = commitResults(allEffects);
    expect(commits).toHaveLength(1);
    const finalResult = commits[0]?.result;
    expect(finalResult?.gameId).toBe("lastpeek");
    expect(finalResult?.standings).toEqual([
      { participantId: p1.id, rawScore: 12, rank: 1 },
      { participantId: p2.id, rawScore: 10, rank: 2 },
    ]);
    expect(finalResult?.summary).toBe("Ada takes the Last Peek crown with 12 points!");
    expect(finalResult?.highlights).toEqual(
      expect.arrayContaining([
        { label: "Champion", value: "Ada · 12 pts" },
        { label: "Exchanges", value: "4" },
      ]),
    );

    const awards = state.awards;
    expect(awardById(awards, "deadeye")?.participantId).toBe(p1.id);
    expect(awardById(awards, "daredevil")?.participantId).toBe(p1.id);
    expect(awardById(awards, "clutch-shot")?.participantId).toBe(p1.id);
    expect(awardById(awards, "ghost")).toBeUndefined();

    const podiumView = pView(state, p1);
    expect(podiumView.phase).toBe("podium");
    expect(podiumView.canSubmit).toBe(false);
    expect(podiumView.lastResolution).not.toBeNull();
    expect(podiumView.awards).toEqual(awards);
    expect(podiumView.players.map((player) => player.id)).toEqual([p1.id, p2.id]);

    // Post-match actions are rejected.
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_next_exchange" })).toBe(
      "The match has already ended.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_start" })).toBe(
      "The match has ended — start a rematch.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_end_match" })).toBe(
      "The match has already ended.",
    );
    expect(state.resultCommitted).toBe(true);
  });

  it("does not schedule a reveal timer when autoAdvance is off", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, autoAdvance: false },
    });
    let next = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    next = lock(next.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    expect(next.state.phase).toBe("reveal");
    expect(effectsOfType(next.effects, "schedule_timer")).toEqual([]);
    expect(effectsOfType(next.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);

    // The reveal timer is ignored when no timer was scheduled / phase guard still applies.
    const ignored = lastpeekServerModule.handleTimer(
      ctx,
      next.state,
      "unknown_timer",
    );
    expect(ignored.state).toBe(next.state);

    // GM advance still works manually.
    const advanced = apply(next.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Sightlines: 1v1 Duel, 3P FFA and 8P FFA                                 */
/* -------------------------------------------------------------------------- */

describe("Last Peek · rotating sightlines", () => {
  it("gives both duelists one another as their only sightline and rejects self-aiming", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    expect(pView(state, p1).sightlineTargetIds).toEqual([p2.id]);
    expect(pView(state, p2).sightlineTargetIds).toEqual([p1.id]);

    const selfTarget = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(selfTarget.error).toBe("That rival isn't in your sightline this exchange.");
    expect(selfTarget.state).toBe(state);

    const locked = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(locked.state.pendingChoices[p1.id]?.targetId).toBe(p2.id);
  });

  it("gives every 3P FFA player the other two players without self-targeting or duplicates", () => {
    const { state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    expect(state.formatLabel).toBe("Free-for-All");
    const expected: Record<string, string[]> = {
      [p1.id]: [p2.id, p3.id],
      [p2.id]: [p1.id, p3.id],
      [p3.id]: [p1.id, p2.id],
    };
    for (const player of [p1, p2, p3]) {
      const targets = pView(state, player).sightlineTargetIds;
      expect(targets).toHaveLength(2);
      expect(targets).not.toContain(player.id);
      expect(new Set(targets).size).toBe(targets.length);
      expect([...targets].sort()).toEqual([...expected[player.id]!].sort());
    }
  });

  it("rotates two rivals per exchange across an 8P FFA lobby without self-targeting or dogpiling", () => {
    const roster = [p1, p2, p3, p4, p5, p6, p7, p8];
    const { ctx, state } = startGame({
      participants: [modGm, ...roster],
      config: { exchangeCount: 6, hotWindowEnabled: false },
    });
    expect(state.formatLabel).toBe("Free-for-All");
    const expectedExchange1: Record<string, string[]> = {
      p1: ["p3", "p4"],
      p2: ["p4", "p5"],
      p3: ["p5", "p6"],
      p4: ["p6", "p7"],
      p5: ["p7", "p8"],
      p6: ["p8", "p1"],
      p7: ["p1", "p2"],
      p8: ["p2", "p3"],
    };

    const exchange1: Record<string, string[]> = {};
    for (const player of roster) {
      const targets = pView(state, player).sightlineTargetIds;
      expect(targets).toHaveLength(2);
      expect(targets).not.toContain(player.id);
      expect(new Set(targets).size).toBe(2);
      expect(targets).toEqual(expectedExchange1[player.id]);
      exchange1[player.id] = targets;
    }

    // Perfectly balanced: each player is in exactly two rivals' sightlines (no dogpiling).
    const incomingCounts = new Map<string, number>(roster.map((player) => [player.id, 0]));
    for (const targets of Object.values(exchange1)) {
      for (const target of targets) {
        incomingCounts.set(target, (incomingCounts.get(target) ?? 0) + 1);
      }
    }
    for (const player of roster) {
      expect(incomingCounts.get(player.id)).toBe(2);
    }

    // Targeting a rival outside the sightline is rejected.
    const offSightline = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: "p5",
      aimWindow: 0,
    });
    expect(offSightline.error).toBe(
      "That rival isn't in your sightline this exchange.",
    );

    // Resolve exchange 1 and advance; sightlines rotate.
    const forced = apply(state, ctx, actorFor(modGm), { type: "gm_force_fire" });
    const advanced = apply(forced.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.exchangeNumber).toBe(2);
    for (const player of roster) {
      const targets = pView(advanced.state, player).sightlineTargetIds;
      expect(targets).toHaveLength(2);
      expect(targets).not.toContain(player.id);
      // Exchange 2 expected: shift = mod(index + 2, 7) into the ordered rival list.
      const index = roster.indexOf(player);
      const rivals = roster.filter((other) => other.id !== player.id).map((o) => o.id);
      const shift = (index + 2) % rivals.length;
      expect(targets).toEqual([
        rivals[shift],
        rivals[(shift + 1) % rivals.length],
      ]);
      expect(targets).not.toEqual(exchange1[player.id]);
    }
  });

  it("gives 4P FFA players two rotating rivals drawn from the other three", () => {
    const roster = [p1, p2, p3, p4];
    const { ctx, state } = startGame({
      participants: [modGm, ...roster],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    for (const player of roster) {
      const targets = pView(state, player).sightlineTargetIds;
      expect(targets).toHaveLength(2);
      expect(targets).not.toContain(player.id);
      expect(new Set(targets).size).toBe(2);
    }
    const before = pView(state, p1).sightlineTargetIds;
    const forced = apply(state, ctx, actorFor(modGm), { type: "gm_force_fire" });
    const advanced = apply(forced.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    const after = pView(advanced.state, p1).sightlineTargetIds;
    expect(after).not.toEqual(before);
    expect(after).toHaveLength(2);
    expect(after).not.toContain(p1.id);
    expect(new Set(after).size).toBe(2);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Squad Battle: team mapping, cross-team sightlines & normalization       */
/* -------------------------------------------------------------------------- */

describe("Last Peek · Squad Battle", () => {
  it("maps two Room Teams 1-to-1 preserving team names, colors and membership", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Red Rockets", "Blue Bolts"],
        teamAssignments: {
          p1: "team-1",
          p2: "team-2",
          p3: 0,
          p4: "Blue Bolts",
        },
        hotWindowEnabled: false,
      },
    });
    expect(state.formatLabel).toBe("Squad Battle");

    const view = pView(state, p1);
    expect(view.teamStandings).toHaveLength(2);
    const teamA = view.teamStandings.find((team) => team.teamId === TEAM_PRESETS[0]!.id);
    const teamB = view.teamStandings.find((team) => team.teamId === TEAM_PRESETS[1]!.id);
    expect(teamA?.name).toBe("Red Rockets");
    expect(teamA?.color).toBe(TEAM_PRESETS[0]!.hex);
    expect(teamA?.memberIds).toEqual([p1.id, p3.id]);
    expect(teamB?.name).toBe("Blue Bolts");
    expect(teamB?.color).toBe(TEAM_PRESETS[1]!.hex);
    expect(teamB?.memberIds).toEqual([p2.id, p4.id]);

    const players = view.players;
    expect(players.find((player) => player.id === p1.id)?.teamName).toBe("Red Rockets");
    expect(players.find((player) => player.id === p1.id)?.teamColor).toBe(
      TEAM_PRESETS[0]!.hex,
    );
    expect(players.find((player) => player.id === p3.id)?.teamId).toBe(TEAM_PRESETS[0]!.id);
    expect(players.find((player) => player.id === p2.id)?.teamId).toBe(TEAM_PRESETS[1]!.id);
    expect(players.find((player) => player.id === p4.id)?.teamName).toBe("Blue Bolts");
  });

  it("maps three Room Teams 1-to-1 into three native squads without dropping any player", () => {
    const roster = [p1, p2, p3, p4, p5, p6];
    const { state } = newGame({
      participants: [modGm, ...roster],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Red", "Blue", "Green"],
        teamAssignments: { p1: 0, p2: 1, p3: 2, p4: 0, p5: 1, p6: 2 },
        hotWindowEnabled: false,
      },
    });
    const teams = pView(state, p1).teamStandings;
    expect(teams).toHaveLength(3);
    const red = teams.find((team) => team.teamId === TEAM_PRESETS[0]!.id);
    const blue = teams.find((team) => team.teamId === TEAM_PRESETS[1]!.id);
    const green = teams.find((team) => team.teamId === TEAM_PRESETS[2]!.id);
    expect(red).toMatchObject({ name: "Red", color: TEAM_PRESETS[0]!.hex });
    expect(blue).toMatchObject({ name: "Blue", color: TEAM_PRESETS[1]!.hex });
    expect(green).toMatchObject({ name: "Green", color: TEAM_PRESETS[2]!.hex });
    expect(red?.memberIds).toEqual([p1.id, p4.id]);
    expect(blue?.memberIds).toEqual([p2.id, p5.id]);
    expect(green?.memberIds).toEqual([p3.id, p6.id]);

    const assigned = new Set(teams.flatMap((team) => team.memberIds));
    for (const player of roster) {
      expect(assigned.has(player.id), `${player.id} must be assigned`).toBe(true);
      const publicPlayer = pView(state, player).players.find(
        (entry) => entry.id === player.id,
      );
      expect(publicPlayer?.teamId).toBeTruthy();
      expect(publicPlayer?.teamName).toBeTruthy();
    }
  });

  it("maps four Room Teams 1-to-1 into four native squads with unique preset identities", () => {
    const roster = [p1, p2, p3, p4, p5, p6, p7, p8];
    const assignments: Record<string, number> = {};
    roster.forEach((player, index) => {
      assignments[player.id] = index % 4;
    });
    const { state } = newGame({
      participants: [modGm, ...roster],
      config: {
        mode: "teams",
        teamCount: 4,
        teamNames: ["Alpha", "Bravo", "Charlie", "Delta"],
        teamAssignments: assignments,
        hotWindowEnabled: false,
      },
    });
    const teams = pView(state, p1).teamStandings;
    expect(teams).toHaveLength(4);
    expect(teams.map((team) => team.name).sort()).toEqual([
      "Alpha",
      "Bravo",
      "Charlie",
      "Delta",
    ]);
    for (let i = 0; i < 4; i += 1) {
      const preset = TEAM_PRESETS[i]!;
      const team = teams.find((entry) => entry.teamId === preset.id);
      expect(team?.color).toBe(preset.hex);
    }
    expect(teams.find((team) => team.name === "Alpha")?.memberIds).toEqual([
      p1.id,
      p5.id,
    ]);
    expect(teams.find((team) => team.name === "Bravo")?.memberIds).toEqual([
      p2.id,
      p6.id,
    ]);
    expect(teams.find((team) => team.name === "Charlie")?.memberIds).toEqual([
      p3.id,
      p7.id,
    ]);
    expect(teams.find((team) => team.name === "Delta")?.memberIds).toEqual([
      p4.id,
      p8.id,
    ]);
    const assigned = new Set(teams.flatMap((team) => team.memberIds));
    expect(assigned.size).toBe(8);
    for (const player of roster) {
      expect(assigned.has(player.id)).toBe(true);
    }
  });

  it("ignores stale slot-2/slot-3 assignments when teamCount is explicitly 2 (P1-1)", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Foxes", "Owls", "Ravens", "Lions"],
        teamAssignments: { p1: 0, p2: 1, p3: 2, p4: 3 },
        hotWindowEnabled: false,
      },
    });
    expect(state.teams).toHaveLength(2);
    expect(state.teams.map((team) => team.sideIndex)).toEqual([0, 1]);
    expect(state.teams.map((team) => team.name)).toEqual(["Foxes", "Owls"]);
    const view = pView(state, p1);
    expect(view.teamStandings).toHaveLength(2);
    expect(view.teamStandings.map((team) => team.teamId).sort()).toEqual(
      [TEAM_PRESETS[0]!.id, TEAM_PRESETS[1]!.id].sort(),
    );
    for (const player of view.players) {
      expect([TEAM_PRESETS[0]!.id, TEAM_PRESETS[1]!.id]).toContain(player.teamId);
    }
  });

  it("materializes a trimmed squad when a moderating GM with an explicit slot flips to Playing (P3-5)", () => {
    const slotGm = makeParticipant("slotgm", "Slot Host", {
      isGm: true,
      gmMode: "moderating",
      avatarColor: "plum",
      avatarIcon: "op_spark",
    });
    const { ctx, state } = startGame({
      participants: [modGm, slotGm, p1, p2],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Alpha", "Bravo", "Charlie"],
        teamAssignments: { p1: 0, p2: 1, [slotGm.id]: 2 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    expect(state.teams.map((team) => team.sideIndex)).toEqual([0, 1]);
    expect(state.teams.some((team) => team.name === "Charlie")).toBe(false);

    const flipped = changeParticipant(state, ctx, {
      type: "gm_changed",
      participantId: slotGm.id,
      isGm: true,
      gmMode: "playing",
    });
    expect(flipped.state.players[slotGm.id]).toBeDefined();
    const charlie = flipped.state.teams.find((team) => team.name === "Charlie");
    expect(charlie).toBeDefined();
    expect(charlie?.sideIndex).toBe(2);
    expect(charlie?.memberIds).toEqual([slotGm.id]);
    expect(flipped.state.players[slotGm.id]?.teamId).toBe(TEAM_PRESETS[2]!.id);
    expect(flipped.state.teams.map((team) => team.sideIndex)).toEqual([0, 1, 2]);
    expect(pView(flipped.state, p1).teamStandings).toHaveLength(3);
  });

  it("trims trailing empty squads when fewer players join than configured squads", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2],
      config: {
        mode: "teams",
        teamCount: 4,
        teamNames: ["Alpha", "Bravo", "Charlie", "Delta"],
        teamAssignments: { p1: "team-1", p2: "team-2" },
        hotWindowEnabled: false,
      },
    });
    expect(state.teams).toHaveLength(2);
    expect(
      pView(state, p1)
        .teamStandings.map((team) => team.name)
        .sort(),
    ).toEqual(["Alpha", "Bravo"]);
  });

  it("gives every operative cross-squad sightlines in three- and four-squad battles", () => {
    const three = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Foxes", "Owls", "Ravens"],
        teamAssignments: { p1: 0, p2: 1, p3: 2 },
        exchangeCount: 4,
        hotWindowEnabled: false,
      },
    });
    for (const player of [p1, p2, p3]) {
      const targets = pView(three.state, player).sightlineTargetIds;
      const rivals = [p1, p2, p3]
        .filter((entry) => entry.id !== player.id)
        .map((entry) => entry.id)
        .sort();
      expect([...targets].sort()).toEqual(rivals);
    }

    const four = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 4,
        teamNames: ["Foxes", "Owls", "Ravens", "Lions"],
        teamAssignments: { p1: 0, p2: 1, p3: 2, p4: 3 },
        exchangeCount: 4,
        hotWindowEnabled: false,
      },
    });
    for (const player of [p1, p2, p3, p4]) {
      const targets = pView(four.state, player).sightlineTargetIds;
      const rivals = [p1, p2, p3, p4]
        .filter((entry) => entry.id !== player.id)
        .map((entry) => entry.id)
        .sort();
      expect([...targets].sort()).toEqual(rivals);
    }
  });

  it("normalizes uneven squad scores across three native squads", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Squad A", "Squad B", "Squad C"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 2 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 1 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, p4, { peekWindow: 0, targetId: p1.id, aimWindow: 0 });
    expect(step.state.phase).toBe("reveal");
    const resolution = resolutionOf(step.state);
    expect(shotFrom(resolution, p1.id).hit).toBe(true);
    expect(shotFrom(resolution, p2.id).hit).toBe(false);
    expect(shotFrom(resolution, p3.id).hit).toBe(true);
    expect(shotFrom(resolution, p4.id).hit).toBe(true);

    const view = pView(step.state, p1);
    expect(view.teamStandings).toHaveLength(3);
    const squadA = view.teamStandings.find((team) => team.name === "Squad A");
    const squadB = view.teamStandings.find((team) => team.name === "Squad B");
    const squadC = view.teamStandings.find((team) => team.name === "Squad C");
    // Squad A (2 players) is scaled by 1/2: round(2 * 1/2) = 1; B and C keep 2.
    expect(squadA).toMatchObject({ rawPoints: 2, score: 1 });
    expect(squadB).toMatchObject({ rawPoints: 2, score: 2 });
    expect(squadC).toMatchObject({ rawPoints: 2, score: 2 });
    expect(resolution.teamScoreDeltas).toEqual({
      [TEAM_PRESETS[0]!.id]: 1,
      [TEAM_PRESETS[1]!.id]: 2,
      [TEAM_PRESETS[2]!.id]: 2,
    });
  });

  it("keeps a 3-squad battle alive when one squad empties and finishes once only one squad remains", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Red", "Blue", "Green"],
        teamAssignments: { p1: 0, p2: 1, p3: 2 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    expect(state.teams).toHaveLength(3);

    // Green empties out mid-aiming: 3 -> 2 active squads, match keeps playing.
    let step = changeParticipant(state, ctx, {
      type: "left",
      participantId: p3.id,
    });
    expect(step.state.phase).toBe("aiming");
    expect(step.state.teams.filter((team) => team.memberIds.length > 0)).toHaveLength(2);
    expect(pView(step.state, p1).sightlineTargetIds).toContain(p2.id);

    // Blue empties too: only one active squad remains, so the match finishes cleanly.
    step = changeParticipant(step.state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    expect(step.state.phase).toBe("podium");
  });

  it("keeps squad sightlines cross-team only and rejects friendly fire", () => {
    const teamA = [p1, p2, p3];
    const teamB = [p4, p5, p6];
    const { ctx, state } = startGame({
      participants: [modGm, ...teamA, ...teamB],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Foxes", "Owls"],
        teamAssignments: { p1: 0, p2: 0, p3: 0, p4: 1, p5: 1, p6: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
      },
    });

    for (const player of teamA) {
      const targets = pView(state, player).sightlineTargetIds;
      expect([...targets].sort()).toEqual(teamB.map((t) => t.id).sort());
    }
    for (const player of teamB) {
      const targets = pView(state, player).sightlineTargetIds;
      expect([...targets].sort()).toEqual(teamA.map((t) => t.id).sort());
    }

    const friendlyFire = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(friendlyFire.error).toBe(
      "That rival isn't in your sightline this exchange.",
    );
    const legal = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: p4.id,
      aimWindow: 1,
    });
    expect(legal.error).toBeUndefined();
    expect(legal.state.pendingChoices[p1.id]?.targetId).toBe(p4.id);
  });

  it("rotates three cross-team targets when the opposing squad exceeds three", () => {
    const roster = [p1, p2, p3, p4, p5, p6, p7, p8];
    const { ctx, state } = startGame({
      participants: [modGm, ...roster],
      config: {
        mode: "teams",
        teamCount: 2,
        teamAssignments: {
          p1: 0,
          p2: 0,
          p3: 0,
          p4: 0,
          p5: 1,
          p6: 1,
          p7: 1,
          p8: 1,
        },
        exchangeCount: 6,
        hotWindowEnabled: false,
      },
    });

    const teamAIds = new Set(["p1", "p2", "p3", "p4"]);
    const teamBIds = new Set(["p5", "p6", "p7", "p8"]);
    const exchange1P1 = pView(state, p1).sightlineTargetIds;
    expect(exchange1P1).toEqual(["p6", "p7", "p8"]);
    const exchange1P5 = pView(state, p5).sightlineTargetIds;
    expect(exchange1P5).toEqual(["p2", "p3", "p4"]);

    for (const player of roster) {
      const targets = pView(state, player).sightlineTargetIds;
      expect(targets).toHaveLength(3);
      expect(targets).not.toContain(player.id);
      const ownTeam = teamAIds.has(player.id) ? teamAIds : teamBIds;
      for (const target of targets) {
        expect(ownTeam.has(target), `${player.id} cannot target teammate ${target}`).toBe(false);
      }
    }

    const forced = apply(state, ctx, actorFor(modGm), { type: "gm_force_fire" });
    const advanced = apply(forced.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(pView(advanced.state, p1).sightlineTargetIds).toEqual(["p7", "p8", "p5"]);
    expect(pView(advanced.state, p5).sightlineTargetIds).toEqual(["p3", "p4", "p1"]);
  });

  it("normalizes uneven squad scores so extra players cannot inflate team standings", () => {
    // Squad A has 3 players, Squad B has 2. Each squad scores the same 2 raw points.
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4, p5],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, p3: 0, p4: 1, p5: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p4.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p4.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 2, targetId: p4.id, aimWindow: 1 });
    step = lock(step.state, ctx, p4, { peekWindow: 0, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, p5, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });

    const resolution = resolutionOf(step.state);
    const stateAfter = step.state;
    expect(shotFrom(resolution, p1.id).hit).toBe(true);
    expect(shotFrom(resolution, p4.id).hit).toBe(true);
    expect(shotFrom(resolution, p2.id).hit).toBe(false);
    expect(shotFrom(resolution, p3.id).hit).toBe(false);
    expect(shotFrom(resolution, p5.id).hit).toBe(false);

    // Individual scores stay raw.
    expect(stateAfter.players[p1.id]?.score).toBe(2);
    expect(stateAfter.players[p4.id]?.score).toBe(2);

    const teams = stateAfter.teams;
    const squadA = teams.find((team) => team.name === "Squad A");
    const squadB = teams.find((team) => team.name === "Squad B");
    expect(squadA?.rawPoints).toBe(2);
    expect(squadB?.rawPoints).toBe(2);
    // Squad A (3 players) is scaled by 2/3: round(2 * 2/3) = 1; Squad B (2 players) keeps 2.
    expect(squadA?.score).toBe(1);
    expect(squadB?.score).toBe(2);

    const view = pView(stateAfter, p1);
    expect(view.teamStandings.map((team) => team.name)).toEqual(["Squad B", "Squad A"]);
    expect(view.teamStandings[0]).toMatchObject({
      name: "Squad B",
      score: 2,
      rawPoints: 2,
      rank: 1,
    });
    expect(view.teamStandings[1]).toMatchObject({
      name: "Squad A",
      score: 1,
      rawPoints: 2,
      rank: 2,
    });
    expect(resolution.teamScoreDeltas).toEqual({
      [TEAM_PRESETS[0]!.id]: 1,
      [TEAM_PRESETS[1]!.id]: 2,
    });
  });

  it("does not scale team scores when squads are even", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    const teams = step.state.teams;
    const sideA = teams.find((team) => team.teamId === TEAM_PRESETS[0]!.id);
    const sideB = teams.find((team) => team.teamId === TEAM_PRESETS[1]!.id);
    expect(sideA?.rawPoints).toBe(2);
    expect(sideA?.score).toBe(2);
    expect(sideB?.rawPoints).toBe(0);
    expect(sideB?.score).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Tactical scoring & rules                                                */
/* -------------------------------------------------------------------------- */

describe("Last Peek · tactical scoring & rules", () => {
  it("awards +2 for a direct hit and nothing for a miss", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, overchargeEnabled: false },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const resolution = resolutionOf(step.state);

    const adasShot = shotFrom(resolution, p1.id);
    expect(adasShot).toMatchObject({
      attackerId: p1.id,
      attackerName: "Ada",
      targetId: p2.id,
      targetName: "Grace",
      attackerPeekWindow: 0,
      aimWindow: 1,
      targetActualWindow: 1,
      hit: true,
      overcharged: false,
      pointsAwarded: 2,
      streakBonus: 0,
      mutualCrossfire: false,
    });
    const gracesShot = shotFrom(resolution, p2.id);
    expect(gracesShot).toMatchObject({
      attackerPeekWindow: 1,
      aimWindow: 2,
      targetActualWindow: 0,
      hit: false,
      pointsAwarded: 0,
      mutualCrossfire: false,
    });

    expect(step.state.players[p1.id]).toMatchObject({
      score: 2,
      hits: 1,
      misses: 0,
      hitStreak: 1,
      bestStreak: 1,
      lastPeekWindow: 0,
      overheatedWindow: 0,
    });
    expect(step.state.players[p2.id]).toMatchObject({
      score: 0,
      hits: 0,
      misses: 1,
      hitStreak: 0,
      bestStreak: 0,
      lastPeekWindow: 1,
      overheatedWindow: 1,
    });
    expect(resolution.escapes.map((entry) => entry.bonusPoints)).toEqual([0, 0]);
    expect(resolution.highlight.kind).toBe("standoff");
    expect(soundCues(step.effects)).toEqual(["correct"]);
  });

  it("awards +4 for an Overcharge hit and surfaces the overcharge_hit highlight", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, overchargeEnabled: true },
    });
    let step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
      overcharge: true,
    });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const resolution = resolutionOf(step.state);
    expect(shotFrom(resolution, p1.id)).toMatchObject({
      hit: true,
      overcharged: true,
      pointsAwarded: 4,
      streakBonus: 0,
    });
    expect(shotFrom(resolution, p2.id)).toMatchObject({ hit: false, pointsAwarded: 0 });
    expect(resolution.highlight).toMatchObject({
      kind: "overcharge_hit",
      headline: "Ada GOES OVERCHARGE!",
      focusParticipantId: p1.id,
      involvedIds: [p1.id, p2.id],
    });
    expect(step.state.players[p1.id]).toMatchObject({
      score: 4,
      overchargeUsed: true,
      overchargeHits: 1,
      hits: 1,
    });

    const adasView = pView(step.state, p1);
    expect(adasView.myOverchargeAvailable).toBe(false);
    expect(adasView.players.find((player) => player.id === p1.id)?.overchargeUsed).toBe(true);
    expect(pView(step.state, p2).myOverchargeAvailable).toBe(true);
  });

  it("adds a +1 streak bonus on the third straight hit and resets the streak on a miss", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let current = state;

    // Exchange 1: Ada hits Grace (+2), Grace misses.
    let step = lock(current, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    current = step.state;
    expect(shotFrom(resolutionOf(current), p1.id)).toMatchObject({
      hit: true,
      pointsAwarded: 2,
      streakBonus: 0,
    });
    expect(current.players[p1.id]?.hitStreak).toBe(1);

    // Exchange 2: Ada hits again (streak 2, still no bonus).
    let advanced = apply(current, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    current = advanced.state;
    step = lock(current, ctx, p1, { peekWindow: 1, targetId: p2.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    current = step.state;
    expect(shotFrom(resolutionOf(current), p1.id)).toMatchObject({
      hit: true,
      pointsAwarded: 2,
      streakBonus: 0,
    });
    expect(current.players[p1.id]?.hitStreak).toBe(2);

    // Exchange 3: third straight hit carries the +1 streak bonus.
    advanced = apply(current, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    current = advanced.state;
    step = lock(current, ctx, p1, { peekWindow: 2, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    current = step.state;
    const streakShot = shotFrom(resolutionOf(current), p1.id);
    expect(streakShot).toMatchObject({
      hit: true,
      pointsAwarded: 3,
      streakBonus: 1,
    });
    expect(current.players[p1.id]).toMatchObject({
      score: 7,
      hitStreak: 3,
      bestStreak: 3,
    });
    expect(resolutionOf(current).highlight.kind).toBe("streak");

    // Exchange 4: Ada misses, streak resets but bestStreak is preserved.
    advanced = apply(current, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    current = advanced.state;
    step = lock(current, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 2 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p1.id, aimWindow: 1 });
    current = step.state;
    expect(shotFrom(resolutionOf(current), p1.id)).toMatchObject({
      hit: false,
      pointsAwarded: 0,
      streakBonus: 0,
    });
    expect(current.players[p1.id]).toMatchObject({
      score: 7,
      hits: 3,
      misses: 1,
      hitStreak: 0,
      bestStreak: 3,
    });

    const finished = apply(current, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    expect(finished.state.phase).toBe("podium");
    expect(awardById(finished.state.awards, "clutch-shot")).toMatchObject({
      participantId: p1.id,
      stat: "3 in a row",
    });
  });

  it("detects mutual crossfire when rivals hit each other in the same exchange", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, overchargeEnabled: false },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    const resolution = resolutionOf(step.state);
    expect(shotFrom(resolution, p1.id)).toMatchObject({
      hit: true,
      mutualCrossfire: true,
    });
    expect(shotFrom(resolution, p2.id)).toMatchObject({
      hit: true,
      mutualCrossfire: true,
    });
    expect(resolution.highlight).toMatchObject({
      kind: "crossfire",
      headline: "MUTUAL CROSSFIRE!",
      focusParticipantId: p1.id,
      involvedIds: [p1.id, p2.id],
    });
    expect(resolution.highlight.subline).toContain("Ada and Grace");
    expect(step.state.players[p1.id]?.score).toBe(2);
    expect(step.state.players[p2.id]?.score).toBe(2);
  });

  it("consumes Overcharge on a miss, shows the whiff highlight and rejects a second use", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: true,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
      overcharge: true,
    });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p1.id, aimWindow: 1 });
    const stateAfter = step.state;
    const resolution = resolutionOf(stateAfter);
    expect(shotFrom(resolution, p1.id)).toMatchObject({
      hit: false,
      overcharged: true,
      pointsAwarded: 0,
    });
    expect(shotFrom(resolution, p2.id)).toMatchObject({ hit: false, pointsAwarded: 0 });
    expect(resolution.highlight).toMatchObject({
      kind: "whiff",
      headline: "OVERCHARGE WHIFF!",
      focusParticipantId: p1.id,
      involvedIds: [p1.id, p2.id],
    });
    expect(resolution.highlight.subline).toContain("Ada burned Overcharge and missed Grace.");
    expect(stateAfter.players[p1.id]).toMatchObject({
      score: 0,
      misses: 1,
      overchargeUsed: true,
      overchargeHits: 0,
    });
    expect(soundCues(step.effects)).toEqual(["buzz"]);
    expect(pView(stateAfter, p1).myOverchargeAvailable).toBe(false);

    const advanced = apply(stateAfter, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    const nextState = advanced.state;
    expect(nextState.exchangeNumber).toBe(2);

    const secondAttempt = shot(nextState, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    expect(secondAttempt.error).toBe("Overcharge already used this match.");
    expect(secondAttempt.state).toBe(nextState);

    // A regular shot still works, and no whiff is reported without a pending Overcharge.
    let second = lock(nextState, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
    });
    second = lock(second.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const secondResolution = resolutionOf(second.state);
    expect(secondResolution.shots.every((entry) => entry.overcharged === false)).toBe(true);
    expect(secondResolution.highlight.kind).toBe("standoff");
  });

  it("rejects Overcharge when it is disabled in the config", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false, overchargeEnabled: false },
    });
    const rejected = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
      overcharge: true,
    });
    expect(rejected.error).toBe("Overcharge is disabled for this match.");
    expect(rejected.state).toBe(state);
    expect(pView(state, p1).myOverchargeAvailable).toBe(false);

    const regular = shot(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(regular.error).toBeUndefined();
  });

  it("enforces overheat: the window peeked last exchange is rejected on the next exchange", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 1, targetId: p2.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p1.id, aimWindow: 0 });
    const stateAfter = step.state;
    expect(stateAfter.players[p1.id]?.overheatedWindow).toBe(1);
    expect(stateAfter.players[p2.id]?.overheatedWindow).toBe(0);

    const advanced = apply(stateAfter, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    const nextState = advanced.state;
    const adaView = pView(nextState, p1);
    expect(adaView.myOverheatedWindow).toBe(1);
    expect(adaView.players.find((player) => player.id === p2.id)?.overheatedWindow).toBe(0);

    const overheatedForAda = shot(nextState, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 0,
    });
    expect(overheatedForAda.error).toBe(
      "That window is overheated — pick another window.",
    );
    expect(overheatedForAda.state).toBe(nextState);

    const overheatedForGrace = shot(nextState, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(overheatedForGrace.error).toBe(
      "That window is overheated — pick another window.",
    );

    const legalForAda = shot(nextState, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 0,
    });
    expect(legalForAda.error).toBeUndefined();
    expect(legalForAda.state.pendingChoices[p1.id]?.peekWindow).toBe(0);
  });

  it("never assigns a Hot Window that matches the player's overheated window", () => {
    const roster = [p1, p2, p3];
    const { ctx, state } = startGame({
      participants: [modGm, ...roster],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: true,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      hotRandom: sequenceRandom([0.05, 0.45, 0.95]),
    });
    for (const player of activePlayersWithHot(state)) {
      expect(player.hotWindow).not.toBeNull();
      expect(player.hotWindow).not.toBe(player.overheatedWindow);
      expect([0, 1, 2]).toContain(player.hotWindow);
    }

    let current = state;
    for (let exchange = 1; exchange <= 4; exchange += 1) {
      const forced = apply(current, ctx, actorFor(modGm), { type: "gm_force_fire" });
      current = forced.state;
      expect(current.phase).toBe("reveal");
      if (exchange === 4) break;
      // Vary the random source before each hot-window roll.
      ctx.random = sequenceRandom([
        (exchange * 0.17) % 0.99,
        (exchange * 0.29 + 0.13) % 0.99,
        (exchange * 0.41 + 0.07) % 0.99,
      ]);
      const advanced = apply(current, ctx, actorFor(modGm), {
        type: "gm_next_exchange",
      });
      current = advanced.state;
      expect(current.phase).toBe("aiming");
      for (const player of activePlayersWithHot(current)) {
        expect(player.hotWindow).not.toBeNull();
        expect(player.hotWindow).not.toBe(player.overheatedWindow);
      }
      for (const player of roster) {
        const view = pView(current, player);
        expect(view.myHotWindow).not.toBeNull();
        expect(view.myHotWindow).not.toBe(view.myOverheatedWindow);
      }
    }

    // Disabling Hot Windows removes them entirely.
    const disabled = startGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    for (const player of activePlayersWithHot(disabled.state)) {
      expect(player.hotWindow).toBeNull();
    }
    expect(pView(disabled.state, p1).myHotWindow).toBeNull();
  });

  it("grants +1 for surviving a Hot Window with no incoming shots (HOT_SURVIVE)", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: true,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      // Ada -> window 0 (Hot), Grace & Tobi -> window 2 (Hot).
      hotRandom: sequenceRandom([0.1, 0.9, 0.9]),
    });
    expect(state.players[p1.id]?.hotWindow).toBe(0);
    expect(state.players[p2.id]?.hotWindow).toBe(2);
    expect(state.players[p3.id]?.hotWindow).toBe(2);

    // Nobody aims at Ada; all three peek window 0 and miss one another.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 1 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });

    const resolution = resolutionOf(step.state);
    expect(resolution.shots.every((entry) => entry.hit === false)).toBe(true);
    const adaEscape = escapeFor(resolution, p1.id);
    expect(adaEscape).toMatchObject({
      peekWindow: 0,
      hotWindow: true,
      incomingShots: 0,
      cleanEscape: false,
      bonusPoints: LASTPEEK_SCORING.HOT_SURVIVE,
    });
    expect(adaEscape.bonusPoints).toBe(1);

    // Grace and Tobi peeked off their Hot Window, so they earn nothing.
    expect(escapeFor(resolution, p2.id)).toMatchObject({
      hotWindow: false,
      incomingShots: 1,
      cleanEscape: false,
      bonusPoints: 0,
    });
    expect(escapeFor(resolution, p3.id)).toMatchObject({
      hotWindow: false,
      incomingShots: 2,
      cleanEscape: false,
      bonusPoints: 0,
    });

    expect(step.state.players[p1.id]).toMatchObject({
      score: 1,
      hotSurvivals: 1,
      dodges: 0,
      hits: 0,
      misses: 1,
    });
    expect(step.state.players[p2.id]).toMatchObject({ score: 0, hotSurvivals: 0, dodges: 1 });
    expect(step.state.players[p3.id]).toMatchObject({ score: 0, hotSurvivals: 0, dodges: 2 });
    expect(resolution.scoreDeltas).toEqual({ [p1.id]: 1, [p2.id]: 0, [p3.id]: 0 });
    expect(resolution.highlight.kind).toBe("standoff");
  });

  it("grants +2 Clean Escape for dodging incoming fire on a Hot Window", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: true,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      // Ada -> window 0 (Hot), Grace -> window 2 (Hot).
      hotRandom: sequenceRandom([0.1, 0.9]),
    });
    expect(state.players[p1.id]?.hotWindow).toBe(0);
    expect(state.players[p2.id]?.hotWindow).toBe(2);

    // Ada peeks her Hot Window 0; Grace fires at window 1 and misses.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 2 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 1 });
    const resolution = resolutionOf(step.state);

    const adaEscape = escapeFor(resolution, p1.id);
    expect(adaEscape).toMatchObject({
      peekWindow: 0,
      hotWindow: true,
      incomingShots: 1,
      cleanEscape: true,
      bonusPoints: LASTPEEK_SCORING.CLEAN_ESCAPE,
    });
    expect(adaEscape.bonusPoints).toBe(2);
    expect(escapeFor(resolution, p2.id)).toMatchObject({
      hotWindow: false,
      incomingShots: 1,
      cleanEscape: false,
      bonusPoints: 0,
    });
    expect(step.state.players[p1.id]).toMatchObject({
      score: 2,
      dodges: 1,
      hotSurvivals: 1,
      hits: 0,
      misses: 1,
    });
    expect(step.state.players[p2.id]).toMatchObject({
      score: 0,
      dodges: 1,
      hotSurvivals: 0,
    });
    expect(resolution.highlight).toMatchObject({
      kind: "clean_escape",
      headline: "CLEAN ESCAPE!",
      focusParticipantId: p1.id,
      involvedIds: [p1.id],
    });
    expect(resolution.highlight.subline).toContain("Ada dodged 1 shot on a Hot Window!");
  });

  it("gives no Hot Window bonus when a player is hit on their Hot Window", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: true,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      hotRandom: sequenceRandom([0.1, 0.9]),
    });
    // Ada peeks her Hot Window 0 and is hit; Grace peeks window 1 and hits her.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 2 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    const resolution = resolutionOf(step.state);

    expect(escapeFor(resolution, p1.id)).toMatchObject({
      hotWindow: true,
      incomingShots: 1,
      cleanEscape: false,
      bonusPoints: 0,
    });
    expect(escapeFor(resolution, p2.id)).toMatchObject({
      hotWindow: false,
      incomingShots: 1,
      cleanEscape: false,
      bonusPoints: 0,
    });
    expect(step.state.players[p1.id]).toMatchObject({
      score: 0,
      hotSurvivals: 0,
      dodges: 0,
      misses: 1,
    });
    expect(step.state.players[p2.id]).toMatchObject({
      score: 2,
      hits: 1,
      hotSurvivals: 0,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Strict secret safety (projectState)                                     */
/* -------------------------------------------------------------------------- */

describe("Last Peek · strict secret safety in projectState", () => {
  const secretConfig: Partial<LastPeekConfig> = {
    exchangeCount: 4,
    hotWindowEnabled: false,
    overchargeEnabled: true,
  };

  it("hides every pending shot from other players while aiming (no window, target or Overcharge leak)", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: secretConfig,
    });
    const graceViewer = viewerFor(p2);
    const before = viewFor(state, graceViewer);

    const locked = lock(state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    expect(locked.state.phase).toBe("aiming");
    const after = viewFor(locked.state, graceViewer);

    expect(after.myChoice).toBeNull();
    expect(after.lastResolution).toBeNull();
    expect(after.moderatorIntel).toBeNull();
    expect(after.lockedCount).toBe(1);

    const adaPublic = after.players.find((player) => player.id === p1.id);
    expect(adaPublic).toMatchObject({
      hasLocked: true,
      overchargeUsed: false,
      overchargeHits: 0,
      score: 0,
    });
    expect(Object.keys(adaPublic ?? {})).not.toContain("overcharge");
    expect(Object.keys(adaPublic ?? {})).not.toContain("peekWindow");
    expect(Object.keys(adaPublic ?? {})).not.toContain("targetId");
    expect(Object.keys(adaPublic ?? {})).not.toContain("aimWindow");

    const serialized = JSON.stringify(after);
    expect(serialized).not.toContain('"peekWindow"');
    expect(serialized).not.toContain('"aimWindow"');
    expect(serialized).not.toContain('"targetId"');
    expect(serialized).not.toContain('"overcharge":');

    // Nothing except lockedCount and hasLocked may change once a rival locks.
    expect(stripLockVolatile(after)).toEqual(stripLockVolatile(before));
  });

  it("gives a playing GM the exact same secret-stripped view as a regular player", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, playingGm],
      config: secretConfig,
      gm: playingGm,
    });
    const pgmViewer = viewerFor(playingGm);
    const beforePgm = viewFor(state, pgmViewer);
    const beforePlayer = viewFor(state, viewerFor(p2));

    expect(beforePgm.moderatorIntel).toBeNull();
    expect(beforePgm.isModerating).toBe(false);
    expect(beforePgm.isCompeting).toBe(true);
    expect(beforePgm.canActAsGm).toBe(true);
    expect(beforePgm.canSubmit).toBe(true);

    const locked = lock(state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    expect(locked.state.phase).toBe("aiming");

    const afterPgm = viewFor(locked.state, pgmViewer);
    const afterPlayer = viewFor(locked.state, viewerFor(p2));

    expect(afterPgm.moderatorIntel).toBeNull();
    expect(afterPgm.myChoice).toBeNull();
    expect(afterPgm.lastResolution).toBeNull();
    expect(afterPlayer.moderatorIntel).toBeNull();
    expect(afterPlayer.myChoice).toBeNull();

    // Both the regular player and the playing GM see identical non-secret deltas.
    expect(stripLockVolatile(afterPgm)).toEqual(stripLockVolatile(beforePgm));
    expect(stripLockVolatile(afterPlayer)).toEqual(stripLockVolatile(beforePlayer));

    const pgmSerialized = JSON.stringify(afterPgm);
    expect(pgmSerialized).not.toContain('"peekWindow"');
    expect(pgmSerialized).not.toContain('"aimWindow"');
    expect(pgmSerialized).not.toContain('"targetId"');
    expect(pgmSerialized).not.toContain('"overcharge":');

    // The moderator-only intel field is absent for both kinds of player.
    expect(afterPgm.moderatorIntel).toEqual(afterPlayer.moderatorIntel);
    expect(afterPgm.moderatorIntel).toBeNull();
  });

  it("hides pending choices, sightlines and resolution from the Big Screen stage", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: secretConfig,
    });
    const locked = lock(state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    const stage = stageView(locked.state);

    expect(stage.phase).toBe("aiming");
    expect(stage.myId).toBeNull();
    expect(stage.myChoice).toBeNull();
    expect(stage.lastResolution).toBeNull();
    expect(stage.moderatorIntel).toBeNull();
    expect(stage.sightlineTargetIds).toEqual([]);
    expect(stage.myHotWindow).toBeNull();
    expect(stage.myOverheatedWindow).toBeNull();
    expect(stage.myOverchargeAvailable).toBe(false);
    expect(stage.canSubmit).toBe(false);
    expect(stage.canActAsGm).toBe(false);
    expect(stage.isCompeting).toBe(false);
    expect(stage.isModerating).toBe(false);
    expect(stage.peekBlocked).toBe(false);
    expect(stage.lockedCount).toBe(1);
    expect(stage.activeCount).toBe(2);
    expect(stage.players.every((player) => typeof player.hasLocked === "boolean")).toBe(true);

    const serialized = JSON.stringify(stage);
    expect(serialized).not.toContain('"peekWindow"');
    expect(serialized).not.toContain('"aimWindow"');
    expect(serialized).not.toContain('"targetId"');
    expect(serialized).not.toContain('"overcharge":');
    expect(serialized).not.toContain('"myChoice":{');

    // The stage still receives the public reveal once the exchange resolves.
    const resolved = lock(locked.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 0,
    });
    const revealStage = stageView(resolved.state);
    expect(revealStage.phase).toBe("reveal");
    expect(revealStage.lastResolution).not.toBeNull();
    expect(revealStage.lastResolution?.shots).toHaveLength(2);
    expect(revealStage.myChoice).toBeNull();
    expect(revealStage.moderatorIntel).toBeNull();
  });

  it("gives a moderating GM moderatorIntel while keeping myChoice and lastResolution null", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: secretConfig,
    });

    const before = pView(state, modGm);
    expect(before.isModerating).toBe(true);
    expect(before.moderatorIntel).toEqual({
      lockedNames: [],
      waitingNames: ["Ada", "Grace"],
      exchangeSightlines: [
        { shooterName: "Ada", targetNames: ["Grace"] },
        { shooterName: "Grace", targetNames: ["Ada"] },
      ],
    });
    expect(before.myChoice).toBeNull();
    expect(before.lastResolution).toBeNull();

    const locked = lock(state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    const after = pView(locked.state, modGm);
    expect(after.isModerating).toBe(true);
    expect(after.isCompeting).toBe(false);
    expect(after.canSubmit).toBe(false);
    expect(after.myChoice).toBeNull();
    expect(after.lastResolution).toBeNull();
    expect(after.myHotWindow).toBeNull();
    expect(after.myOverheatedWindow).toBeNull();
    expect(after.sightlineTargetIds).toEqual([]);
    expect(after.moderatorIntel).toEqual({
      lockedNames: ["Ada"],
      waitingNames: ["Grace"],
      exchangeSightlines: [
        { shooterName: "Ada", targetNames: ["Grace"] },
        { shooterName: "Grace", targetNames: ["Ada"] },
      ],
    });
    expect(Object.keys(after.moderatorIntel ?? {}).sort()).toEqual([
      "exchangeSightlines",
      "lockedNames",
      "waitingNames",
    ]);
    const intelJson = JSON.stringify(after.moderatorIntel);
    expect(intelJson).not.toContain("peekWindow");
    expect(intelJson).not.toContain("aimWindow");
    expect(intelJson).not.toContain("overcharge");
  });

  it("clears moderatorIntel outside aiming and reveals lastResolution only after resolution", () => {
    const { ctx, state: briefingState } = newGame({
      participants: [modGm, p1, p2],
      config: secretConfig,
    });
    // Briefing: no intel.
    const briefingGm = pView(briefingState, modGm);
    expect(briefingGm.moderatorIntel).toBeNull();
    expect(briefingGm.lastResolution).toBeNull();

    const { state } = apply(briefingState, ctx, actorFor(modGm), { type: "gm_start" });
    // Aiming: GM intel present, no resolution anywhere.
    expect(pView(state, modGm).moderatorIntel).not.toBeNull();
    expect(pView(state, p1).lastResolution).toBeNull();
    expect(stageView(state).lastResolution).toBeNull();

    // Reveal: resolution public, moderatorIntel gone.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    const revealState = step.state;
    expect(revealState.phase).toBe("reveal");
    const revealGm = pView(revealState, modGm);
    expect(revealGm.moderatorIntel).toBeNull();
    expect(revealGm.lastResolution).not.toBeNull();
    expect(pView(revealState, p1).moderatorIntel).toBeNull();
    expect(pView(revealState, p1).lastResolution).not.toBeNull();
    expect(stageView(revealState).moderatorIntel).toBeNull();

    // Next aiming exchange: moderatorIntel returns, lastResolution hidden again.
    const advanced = apply(revealState, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    const aimingAgain = pView(advanced.state, modGm);
    expect(aimingAgain.moderatorIntel).not.toBeNull();
    expect(aimingAgain.lastResolution).toBeNull();
    expect(pView(advanced.state, p1).lastResolution).toBeNull();

    // Podium: awards + final resolution, no moderatorIntel.
    const ended = apply(advanced.state, ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    const podiumGm = pView(ended.state, modGm);
    expect(ended.state.phase).toBe("podium");
    expect(podiumGm.moderatorIntel).toBeNull();
    expect(podiumGm.lastResolution).not.toBeNull();
    expect(podiumGm.awards.length).toBeGreaterThan(0);
  });

  it("shows a player their own locked choice during aiming and clears it on reveal", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: secretConfig,
      now: 1234,
    });
    const started = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    const locked = lock(started.state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });

    const adasView = pView(locked.state, p1);
    expect(adasView.myChoice).toEqual({
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
      lockedAt: 1234,
    });
    expect(adasView.lockedCount).toBe(1);
    expect(adasView.canSubmit).toBe(true);
    expect(adasView.players.find((player) => player.id === p1.id)?.hasLocked).toBe(true);
    expect(pView(locked.state, p2).myChoice).toBeNull();

    const resolved = lock(locked.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 0,
    });
    const revealAda = pView(resolved.state, p1);
    expect(revealAda.myChoice).toBeNull();
    expect(revealAda.players.find((player) => player.id === p1.id)?.hasLocked).toBe(false);
    expect(revealAda.lastResolution?.shots.map((entry) => entry.attackerId).sort()).toEqual([
      p1.id,
      p2.id,
    ]);
  });

  it("keeps players in roster order until the podium and then orders them by rank", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    // Grace scores on Ada to flip the final rank order.
    let current = state;
    for (let exchange = 1; exchange <= 4; exchange += 1) {
      const adaPeek: WindowIndex = ((exchange - 1) % 3) as WindowIndex;
      const gracePeek: WindowIndex = (exchange % 3) as WindowIndex;
      let step = lock(current, ctx, p1, {
        peekWindow: adaPeek,
        targetId: p2.id,
        aimWindow: gracePeek === 0 ? 1 : 0,
      });
      step = lock(step.state, ctx, p2, {
        peekWindow: gracePeek,
        targetId: p1.id,
        aimWindow: adaPeek,
      });
      current = step.state;
      expect(pView(current, p1).players.map((player) => player.id)).toEqual([p1.id, p2.id]);
      const next = apply(current, ctx, actorFor(modGm), { type: "gm_next_exchange" });
      current = next.state;
    }
    expect(current.phase).toBe("podium");
    expect(current.players[p2.id]!.score).toBeGreaterThan(current.players[p1.id]!.score);
    const podium = pView(current, p1);
    expect(podium.players.map((player) => player.id)).toEqual([p2.id, p1.id]);
    expect(podium.standings.map((entry) => entry.id)).toEqual([p2.id, p1.id]);
    expect(podium.standings[0]?.rank).toBe(1);
    expect(podium.standings[1]?.rank).toBe(2);

    const leaderboard = lastpeekServerModule.getLeaderboard(current);
    expect(leaderboard?.title).toBe("Last Peek Standings");
    expect(leaderboard?.subtitle).toBe("Final results");
    expect(leaderboard?.entries.map((entry) => entry.id)).toEqual([p2.id, p1.id]);
    expect(leaderboard?.entries[0]?.rank).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Anti-peek guard                                                         */
/* -------------------------------------------------------------------------- */

describe("Last Peek · anti-peek guard", () => {
  it("peek-blocks a GM who flips to moderating and back to playing in the same exchange", () => {
    const { ctx, state } = startGame({
      participants: [p1, p2, playingGm],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      gm: playingGm,
    });
    expect(state.phase).toBe("aiming");
    expect(state.players[playingGm.id]).toBeDefined();

    // 1. Flip to moderating mid-aiming: the GM leaves the competing roster and peeks at intel.
    const moderating = changeParticipant(state, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    });
    const modView = viewFor(moderating.state, {
      kind: "participant",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(modView.isModerating).toBe(true);
    expect(modView.moderatorIntel).not.toBeNull();
    expect(modView.moderatorIntel?.waitingNames).toEqual(["Ada", "Grace"]);
    expect(moderating.state.peekBlockedIds).toContain(playingGm.id);
    expect(moderating.state.players[playingGm.id]).toBeUndefined();

    // 2. Flip back to playing in the same exchange: still blocked.
    const backToPlaying = changeParticipant(moderating.state, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "playing",
    });
    const blockedState = backToPlaying.state;
    expect(blockedState.phase).toBe("aiming");
    expect(blockedState.peekBlockedIds).toContain(playingGm.id);
    expect(blockedState.players[playingGm.id]).toBeDefined();

    const pgmView = pView(blockedState, playingGm);
    expect(pgmView.isCompeting).toBe(true);
    expect(pgmView.peekBlocked).toBe(true);
    expect(pgmView.canSubmit).toBe(false);
    expect(pgmView.moderatorIntel).toBeNull();
    expect(pgmView.myChoice).toBeNull();

    const rejected = shot(blockedState, ctx, playingGm, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(rejected.error).toBe(
      "You peeked at moderator intel — sit out this exchange.",
    );
    expect(rejected.state).toBe(blockedState);

    // 3. The peek-blocked GM is excluded from the locked-shooter check: Ada + Grace resolve alone.
    let step = lock(blockedState, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(step.state.phase).toBe("aiming");
    step = lock(step.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(step.state.phase).toBe("reveal");
    const resolution = resolutionOf(step.state);
    expect(resolution.shots.map((entry) => entry.attackerId).sort()).toEqual([
      p1.id,
      p2.id,
    ]);
    expect(step.state.peekBlockedIds).toEqual([]);

    // 4. The block clears for the next exchange and the GM can fire again.
    const advanced = apply(step.state, ctx, actorFor(playingGm), {
      type: "gm_next_exchange",
    });
    const nextState = advanced.state;
    expect(nextState.phase).toBe("aiming");
    expect(nextState.exchangeNumber).toBe(2);
    expect(nextState.peekBlockedIds).toEqual([]);
    const clearedView = pView(nextState, playingGm);
    expect(clearedView.peekBlocked).toBe(false);
    expect(clearedView.canSubmit).toBe(true);

    const accepted = shot(nextState, ctx, playingGm, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.state.pendingChoices[playingGm.id]).toMatchObject({
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });

    const forced = apply(accepted.state, ctx, actorFor(playingGm), {
      type: "gm_force_fire",
    });
    const pgmShot = shotFrom(resolutionOf(forced.state), playingGm.id);
    expect(pgmShot.attackerId).toBe(playingGm.id);
    expect(pgmShot.attackerPeekWindow).toBe(0);
    expect(pgmShot.overcharged).toBe(false);
  });

  it("flags moderating hosts as non-shooters and rejects their submit_shot attempts", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
      },
    });
    const modView = pView(state, modGm);
    expect(modView.isModerating).toBe(true);
    expect(modView.isCompeting).toBe(false);
    expect(modView.canSubmit).toBe(false);
    expect(modView.peekBlocked).toBe(true);

    const rejected = shot(state, ctx, modGm, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(rejected.error).toBe("Only competing players can shoot.");
    expect(rejected.state).toBe(state);

    // A player who never joined the competing roster also cannot fire.
    const outsider = makeParticipant("p9", "Outsider");
    const outsiderAttempt = shot(state, ctx, outsider, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(outsiderAttempt.error).toBe("Only competing players can shoot.");
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Timers, pause/resume, disconnects, leaves & reconnects                  */
/* -------------------------------------------------------------------------- */

describe("Last Peek · timers, pause/resume & presence changes", () => {
  it("auto-resolves locked and passive players on aiming timer expiry with legal windows", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    // Only Ada locks; Grace goes AFK and must be auto-defaulted.
    const locked = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(locked.state.phase).toBe("aiming");

    const expired = useTimer(locked.state, ctx, LASTPEEK_AIM_TIMER_ID);
    const resolved = expired.state;
    expect(resolved.phase).toBe("reveal");
    expect(resolved.exchangesCompleted).toBe(1);
    const resolution = resolutionOf(resolved);
    expect(resolution.shots).toHaveLength(2);

    const adaShot = shotFrom(resolution, p1.id);
    expect(adaShot).toMatchObject({
      attackerPeekWindow: 0,
      aimWindow: 1,
      hit: true,
      pointsAwarded: 2,
    });
    // Grace's auto-default peek rolls ctx.random (default 0.42): floor(0.42 * 3) = 1.
    expect(escapeFor(resolution, p2.id).peekWindow).toBe(1);
    const graceShot = shotFrom(resolution, p2.id);
    expect(graceShot.attackerPeekWindow).toBe(1);
    expect(graceShot.hit).toBe(false);
    expect(graceShot.overcharged).toBe(false);

    expect(effectsOfType(expired.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);
    expect(effectsOfType(expired.effects, "schedule_timer")).toEqual([]);
    expect(soundCues(expired.effects)).toEqual(["correct"]);
    expect(pView(resolved, p2).lastResolution).not.toBeNull();
  });

  it("never picks an overheated window when auto-resolving a passive player across a match", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let current = state;
    const peekCycle: WindowIndex[] = [0, 1, 2, 0];
    let commits = 0;

    for (let exchange = 1; exchange <= 4; exchange += 1) {
      const graceOverheatBefore = current.players[p2.id]?.overheatedWindow ?? null;
      const adaPeek = peekCycle[exchange - 1] ?? 0;
      expect(adaPeek).not.toBe(current.players[p1.id]?.overheatedWindow ?? null);

      const locked = lock(current, ctx, p1, {
        peekWindow: adaPeek,
        targetId: p2.id,
        aimWindow: 1,
      });
      const expired = useTimer(locked.state, ctx, LASTPEEK_AIM_TIMER_ID);
      current = expired.state;
      expect(current.phase).toBe("reveal");
      const graceEscape = escapeFor(resolutionOf(current), p2.id);
      expect(graceEscape.peekWindow).not.toBe(graceOverheatBefore);
      expect(current.players[p2.id]?.overheatedWindow).toBe(graceEscape.peekWindow);
      expect(current.players[p1.id]?.overheatedWindow).toBe(adaPeek);

      const advanced = apply(current, ctx, actorFor(modGm), {
        type: "gm_next_exchange",
      });
      commits += commitResults(advanced.effects).length;
      current = advanced.state;
    }

    expect(current.phase).toBe("podium");
    expect(commits).toBe(1);
    expect(current.exchangesCompleted).toBe(4);
  });

  it("pauses and resumes the aiming timer, blocking shots and timer expiry while paused", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    const paused = apply(state, ctx, actorFor(modGm), { type: "gm_pause_toggle" });
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);
    expect(pView(paused.state, p1).paused).toBe(true);
    expect(pView(paused.state, p1).canSubmit).toBe(false);

    const blockedShot = shot(paused.state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(blockedShot.error).toBe("Game is paused — resume first.");
    expect(blockedShot.state).toBe(paused.state);
    expect(
      expectError(paused.state, ctx, actorFor(modGm), { type: "gm_force_fire" }),
    ).toBe("Game is paused — resume first.");

    const ignoredTimer = useTimer(paused.state, ctx, LASTPEEK_AIM_TIMER_ID);
    expect(ignoredTimer.state).toBe(paused.state);
    expect(ignoredTimer.state.phase).toBe("aiming");

    const resumed = apply(paused.state, ctx, actorFor(modGm), {
      type: "gm_pause_toggle",
    });
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);
    expect(pView(resumed.state, p1).canSubmit).toBe(true);

    const locked = lock(resumed.state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(locked.state.phase).toBe("aiming");
    const resolved = lock(locked.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 2,
    });
    expect(resolved.state.phase).toBe("reveal");

    // Pause during reveal blocks advancing and the reveal timer.
    const revealPaused = apply(resolved.state, ctx, actorFor(modGm), {
      type: "gm_pause_toggle",
    });
    expect(revealPaused.state.paused).toBe(true);
    expect(revealPaused.effects).toEqual([
      { type: "pause_timer", timerId: LASTPEEK_REVEAL_TIMER_ID },
    ]);
    expect(
      expectError(revealPaused.state, ctx, actorFor(modGm), {
        type: "gm_next_exchange",
      }),
    ).toBe("Game is paused — resume first.");
    const ignoredRevealTimer = useTimer(
      revealPaused.state,
      ctx,
      LASTPEEK_REVEAL_TIMER_ID,
    );
    expect(ignoredRevealTimer.state).toBe(revealPaused.state);
    expect(ignoredRevealTimer.state.phase).toBe("reveal");

    const revealResumed = apply(revealPaused.state, ctx, actorFor(modGm), {
      type: "gm_pause_toggle",
    });
    expect(revealResumed.state.paused).toBe(false);
    expect(revealResumed.effects).toEqual([
      { type: "resume_timer", timerId: LASTPEEK_REVEAL_TIMER_ID },
    ]);
    const advanced = apply(revealResumed.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
  });

  it("rejects pausing outside an exchange and rejects GM-only actions from players", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    // Briefing: pause not available.
    expect(
      expectError(state, ctx, actorFor(modGm), { type: "gm_pause_toggle" }),
    ).toBe("Pause is only available during an exchange.");

    // Regular players cannot use any GM action.
    const gmOnly: LastPeekAction[] = [
      { type: "gm_start" },
      { type: "gm_force_fire" },
      { type: "gm_next_exchange" },
      { type: "gm_pause_toggle" },
      { type: "gm_rematch" },
      { type: "gm_end_match" },
    ];
    for (const action of gmOnly) {
      expect(expectError(state, ctx, actorFor(p1), action)).toBe(
        "Only the game master can do that.",
      );
    }

    // Podium: pause not available either.
    const started = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    const ended = apply(started.state, ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    expect(ended.state.phase).toBe("podium");
    expect(
      expectError(ended.state, ctx, actorFor(modGm), { type: "gm_pause_toggle" }),
    ).toBe("Pause is only available during an exchange.");
  });

  it("keeps the match alive when the last unlocked rival disconnects mid-aiming and resumes on reconnect", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const locked = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(locked.state.phase).toBe("aiming");

    // Grace's phone drops: the 1v1 must NOT end, nor collapse into a solo resolve.
    const disconnected = changeParticipant(locked.state, ctx, {
      type: "disconnected",
      participantId: p2.id,
    });
    expect(disconnected.state.phase).toBe("aiming");
    expect(disconnected.state.exchangesCompleted).toBe(0);
    expect(disconnected.state.pendingChoices[p1.id]).toBeDefined();
    expect(disconnected.effects).toEqual([]);
    const graceView = pView(disconnected.state, p2);
    expect(graceView.players.find((player) => player.id === p2.id)?.connected).toBe(false);
    expect(graceView.players.find((player) => player.id === p1.id)?.connected).toBe(true);

    // Grace refreshes her phone and locks in: the exchange resolves normally.
    const reconnected = changeParticipant(disconnected.state, ctx, {
      type: "reconnected",
      participantId: p2.id,
    });
    expect(reconnected.state.phase).toBe("aiming");
    expect(pView(reconnected.state, p2).canSubmit).toBe(true);

    const resolved = lock(reconnected.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(resolved.state.phase).toBe("reveal");
    expect(resolved.state.exchangesCompleted).toBe(1);
    const resolution = resolutionOf(resolved.state);
    expect(resolution.shots.map((entry) => entry.attackerId).sort()).toEqual([
      p1.id,
      p2.id,
    ]);
    expect(shotFrom(resolution, p1.id).hit).toBe(true);
    expect(effectsOfType(resolved.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: LASTPEEK_AIM_TIMER_ID },
    ]);
  });

  it("rejects shots from a disconnected player and restores them on reconnect", () => {
    const roster = [p1, p2, p3];
    const { ctx, state } = startGame({
      participants: [modGm, ...roster],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const disconnected = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: p2.id,
    });
    expect(disconnected.state.phase).toBe("aiming");
    expect(disconnected.state.players[p2.id]?.connected).toBe(false);
    expect(disconnected.state.roster[p2.id]?.connected).toBe(false);
    expect(pView(disconnected.state, p2).canSubmit).toBe(false);

    const rejected = shot(disconnected.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(rejected.error).toBe("Reconnect before firing.");
    expect(rejected.state).toBe(disconnected.state);

    const reconnected = changeParticipant(disconnected.state, ctx, {
      type: "reconnected",
      participantId: p2.id,
    });
    expect(reconnected.state.players[p2.id]?.connected).toBe(true);
    expect(reconnected.state.roster[p2.id]?.connected).toBe(true);
    const graceView = pView(reconnected.state, p2);
    expect(graceView.canSubmit).toBe(true);
    expect(graceView.players.find((player) => player.id === p2.id)?.connected).toBe(true);
    expect(graceView.myHotWindow).toBeNull();

    const accepted = shot(reconnected.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.state.pendingChoices[p2.id]).toBeDefined();
  });

  it("finishes cleanly on podium when a rival leaves mid-aiming after play began", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const advanced = apply(step.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);

    const left = changeParticipant(advanced.state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    const finished = left.state;
    expect(finished.phase).toBe("podium");
    expect(lastpeekServerModule.isFinished(finished)).toBe(true);
    expect(finished.players[p2.id]?.departed).toBe(true);
    expect(effectsOfType(left.effects, "clear_all_timers")).toHaveLength(1);
    const commits = commitResults(left.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.standings).toEqual([
      { participantId: p1.id, rawScore: 2, rank: 1 },
    ]);

    const graceView = pView(finished, p2);
    expect(graceView.phase).toBe("podium");
    expect(graceView.players.some((player) => player.id === p2.id)).toBe(false);
    expect(graceView.sightlineTargetIds).toEqual([]);
  });

  it("ends the match on the next advance when a player leaves during reveal", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");

    const left = changeParticipant(step.state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    expect(left.state.phase).toBe("reveal");
    expect(left.state.sightlines[p2.id]).toBeUndefined();
    expect(left.state.sightlines[p1.id]).toEqual([]);
    expect(left.state.players[p1.id]?.departed).toBe(false);

    const advanced = apply(left.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("podium");
    expect(commitResults(advanced.effects)).toHaveLength(1);
    expect(advanced.state.players[p2.id]?.departed).toBe(true);
    expect(pView(advanced.state, p1).players.map((player) => player.id)).not.toContain(p2.id);
  });

  it("removes a never-played leaver from the roster during briefing", () => {
    const roster = [p1, p2, p3];
    const { ctx, state } = newGame({
      participants: [modGm, ...roster],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    const left = changeParticipant(state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    expect(left.state.phase).toBe("briefing");
    expect(left.state.players[p2.id]).toBeUndefined();
    expect(left.state.playerOrder).toEqual([p1.id, p3.id]);
    const view = pView(left.state, p1);
    expect(view.activeCount).toBe(2);
    expect(view.players.map((player) => player.id)).toEqual([p1.id, p3.id]);

    // Starting now proceeds with the two remaining players.
    const started = apply(left.state, ctx, actorFor(modGm), { type: "gm_start" });
    expect(started.state.phase).toBe("aiming");
    expect(started.state.formatLabel).toBe("1v1 Duel");
    expect(started.state.sightlines).toEqual({
      [p1.id]: [p3.id],
      [p3.id]: [p1.id],
    });
  });

  it("finishes a Squad Battle to podium when rivals leave mid-aiming and drops them from team member lists", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Red Crew", "Blue Crew"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    const advanced = apply(step.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.exchangeNumber).toBe(2);

    // Three players leave: only Ada (Red Crew) remains.
    let current = changeParticipant(advanced.state, ctx, {
      type: "left",
      participantId: p2.id,
    }).state;
    current = changeParticipant(current, ctx, { type: "left", participantId: p4.id }).state;
    expect(current.phase).toBe("aiming");
    current = changeParticipant(current, ctx, { type: "left", participantId: p3.id }).state;

    expect(current.phase).toBe("podium");
    const view = pView(current, p1);
    const sideRed = view.teamStandings.find((team) => team.name === "Red Crew");
    const sideBlue = view.teamStandings.find((team) => team.name === "Blue Crew");
    expect(sideRed?.memberIds).toEqual([p1.id]);
    expect(sideBlue).toBeUndefined();
    expect(view.players.map((player) => player.id)).toEqual([p1.id]);
  });

  it("rejects starting or shooting in the wrong phase and surfaces GM guard errors", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    // Briefing guards.
    expect(
      shot(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 }).error,
    ).toBe("Shots can only be fired during the aiming phase.");
    expect(
      expectError(state, ctx, actorFor(modGm), { type: "gm_force_fire" }),
    ).toBe("There is no exchange to resolve right now.");
    expect(
      expectError(state, ctx, actorFor(modGm), { type: "gm_next_exchange" }),
    ).toBe("Wait for the reveal before advancing.");

    const started = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    // Aiming guards.
    expect(
      expectError(started.state, ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("The match has already started.");
    expect(
      expectError(started.state, ctx, actorFor(modGm), {
        type: "gm_force_fire",
        expectedExchange: 2,
      }),
    ).toBe("Exchange changed — please try again.");
    expect(
      expectError(started.state, ctx, actorFor(modGm), {
        type: "gm_next_exchange",
        expectedExchange: 99,
      }),
    ).toBe("Exchange changed — please try again.");

    const forced = apply(started.state, ctx, actorFor(modGm), {
      type: "gm_force_fire",
      expectedExchange: 1,
    });
    expect(forced.state.phase).toBe("reveal");
    // Reveal guards.
    expect(
      shot(forced.state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 }).error,
    ).toBe("Shots can only be fired during the aiming phase.");
    expect(
      expectError(forced.state, ctx, actorFor(modGm), { type: "gm_force_fire" }),
    ).toBe("This exchange is already resolved.");
  });

  it("refuses to start a match without two connected competing players", () => {
    const solo = makeParticipant("p1", "Ada");
    const afk = makeParticipant("p2", "Grace", { connected: false });
    const { ctx, state } = newGame({
      participants: [modGm, solo, afk],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_start" })).toBe(
      "Need at least 2 connected players to start.",
    );
    // A lone connected player plus a moderating GM also cannot start.
    const lone = newGame({
      participants: [modGm, solo],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    expect(
      expectError(lone.state, lone.ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("Need at least 2 connected players to start.");
  });
});

/* -------------------------------------------------------------------------- */
/* 9. gm_end_match & gm_rematch                                               */
/* -------------------------------------------------------------------------- */

describe("Last Peek · gm_end_match & gm_rematch", () => {
  it("commits scores on gm_end_match once at least one exchange has resolved", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const advanced = apply(step.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);

    const ended = apply(advanced.state, ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    expect(ended.state.phase).toBe("podium");
    expect(lastpeekServerModule.isFinished(ended.state)).toBe(true);
    expect(effectsOfType(ended.effects, "clear_all_timers")).toHaveLength(1);
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.standings[0]).toMatchObject({
      participantId: p1.id,
      rawScore: 2,
      rank: 1,
    });
    expect(ended.state.exchangesCompleted).toBe(1);
    expect(ended.state.resultCommitted).toBe(true);
    const leaderboard = lastpeekServerModule.getLeaderboard(ended.state);
    expect(leaderboard?.subtitle).toBe("Final results");
  });

  it("does not emit commit_result on gm_end_match when zero exchanges were completed", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: { exchangeCount: 4, hotWindowEnabled: false },
    });
    expect(state.phase).toBe("briefing");
    const ended = apply(state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    expect(ended.state.exchangesCompleted).toBe(0);
    expect(commitResults(ended.effects)).toHaveLength(0);
    expect(effectsOfType(ended.effects, "clear_all_timers")).toHaveLength(1);
    expect(soundCues(ended.effects)).toEqual([]);
    expect(ended.state.resultCommitted).toBe(false);
    expect(ended.state.awards).toEqual([]);
    expect(lastpeekServerModule.isFinished(ended.state)).toBe(true);

    // Another gm_end_match is rejected once on the podium.
    expect(expectError(ended.state, ctx, actorFor(modGm), { type: "gm_end_match" })).toBe(
      "The match has already ended.",
    );

    // A rematch from a 0-exchange podium still works and resets cleanly.
    const rematch = apply(ended.state, ctx, actorFor(modGm), { type: "gm_rematch" });
    expect(rematch.state.phase).toBe("aiming");
    expect(rematch.state.resultCommitted).toBe(false);
  });

  it("rejects gm_rematch before the podium and never rotates the arena mid-match", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_rematch" })).toBe(
      "A rematch is only available after the match ends.",
    );
    const started = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    expect(started.state.arena).toBe(state.arenaPool[0]);
    expect(started.state.arenaIndex).toBe(0);
    expect(expectError(started.state, ctx, actorFor(modGm), { type: "gm_rematch" })).toBe(
      "A rematch is only available after the match ends.",
    );
    const resolved = apply(started.state, ctx, actorFor(modGm), {
      type: "gm_force_fire",
    });
    expect(resolved.state.phase).toBe("reveal");
    expect(expectError(resolved.state, ctx, actorFor(modGm), { type: "gm_rematch" })).toBe(
      "A rematch is only available after the match ends.",
    );
    expect(resolved.state.arena).toBe(state.arenaPool[0]);
    expect(resolved.state.arenaIndex).toBe(0);
  });

  it("gm_rematch from podium resets scores, streaks, overheat, overcharge, rotates the arena and lets a second match commit", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: true,
        autoAdvance: false,
      },
    });

    // Match 1: Ada lands an Overcharge hit (+4), Grace misses, and the host ends the match.
    let step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
      overcharge: true,
    });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.players[p1.id]).toMatchObject({
      score: 4,
      hits: 1,
      hitStreak: 1,
      bestStreak: 1,
      overchargeUsed: true,
      overchargeHits: 1,
      overheatedWindow: 0,
    });
    const advanced = apply(step.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    const firstEnd = apply(advanced.state, ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    const podiumState = firstEnd.state;
    expect(podiumState.phase).toBe("podium");
    expect(commitResults(firstEnd.effects)).toHaveLength(1);
    expect(podiumState.arena).toBe(state.arenaPool[0]);

    // Rematch: fresh aiming exchange 1, rotated arena, reset stats.
    const rematch = apply(podiumState, ctx, actorFor(modGm), { type: "gm_rematch" });
    const second = rematch.state;
    expect(second.phase).toBe("aiming");
    expect(lastpeekServerModule.isFinished(second)).toBe(false);
    expect(second.exchangeNumber).toBe(1);
    expect(second.exchangesCompleted).toBe(0);
    expect(second.resultCommitted).toBe(false);
    expect(second.paused).toBe(false);
    expect(second.lastResolution).toBeNull();
    expect(second.pendingChoices).toEqual({});
    expect(second.sightlines).toEqual({
      [p1.id]: [p2.id],
      [p2.id]: [p1.id],
    });
    expect(second.arenaIndex).toBe(1);
    expect(second.arena).toBe(state.arenaPool[1]);
    expect(second.arena.id).not.toBe(podiumState.arena.id);

    for (const id of [p1.id, p2.id]) {
      expect(second.players[id]).toMatchObject({
        score: 0,
        hits: 0,
        misses: 0,
        dodges: 0,
        hotSurvivals: 0,
        overchargeUsed: false,
        overchargeHits: 0,
        hitStreak: 0,
        bestStreak: 0,
        lastPeekWindow: null,
        overheatedWindow: null,
        recentPeeks: [],
      });
    }
    expect(effectsOfType(rematch.effects, "clear_all_timers")).toHaveLength(1);
    expect(effectsOfType(rematch.effects, "schedule_timer")).toEqual([
      {
        type: "schedule_timer",
        timerId: LASTPEEK_AIM_TIMER_ID,
        durationMs: 12000,
      },
    ]);
    expect(soundCues(rematch.effects)).toEqual(["turn_start"]);
    expect(pView(second, p1).canSubmit).toBe(true);
    expect(pView(second, p1).myOverchargeAvailable).toBe(true);

    // Second match plays with a clean overcharge and commits its own result.
    let match2 = lock(second, ctx, p1, {
      peekWindow: 2,
      targetId: p2.id,
      aimWindow: 0,
      overcharge: true,
    });
    expect(match2.state.phase).toBe("aiming");
    match2 = lock(match2.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(match2.state.phase).toBe("reveal");
    expect(match2.state.players[p1.id]?.score).toBe(4);
    expect(match2.state.players[p1.id]?.overchargeUsed).toBe(true);

    const end2 = apply(match2.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(end2.state.phase).toBe("podium");
    const commits = commitResults(end2.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.standings).toEqual([
      { participantId: p1.id, rawScore: 4, rank: 1 },
      { participantId: p2.id, rawScore: 0, rank: 2 },
    ]);
    expect(commits[0]?.result.highlights).toEqual(
      expect.arrayContaining([
        { label: "Arena", value: `${second.arena.name} · ${second.arena.location}` },
        { label: "Exchanges", value: "1" },
      ]),
    );
  });

  it("blocks gm_rematch when fewer than two competing players remain connected", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const ended = apply(state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");

    const disconnected = changeParticipant(ended.state, ctx, {
      type: "disconnected",
      participantId: p2.id,
    });
    expect(disconnected.state.phase).toBe("podium");
    expect(
      expectError(disconnected.state, ctx, actorFor(modGm), { type: "gm_rematch" }),
    ).toBe("Need at least 2 connected players for a rematch.");

    const reconnected = changeParticipant(disconnected.state, ctx, {
      type: "reconnected",
      participantId: p2.id,
    });
    const rematch = apply(reconnected.state, ctx, actorFor(modGm), {
      type: "gm_rematch",
    });
    expect(rematch.state.phase).toBe("aiming");
    expect(rematch.state.formatLabel).toBe("1v1 Duel");
  });

  it("rematch recomputes teams and restarts a Squad Battle with fresh team scores", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Jets"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    expect(ended.state.teams[0]?.score).toBe(2);

    const rematch = apply(ended.state, ctx, actorFor(modGm), { type: "gm_rematch" });
    const second = rematch.state;
    expect(second.phase).toBe("aiming");
    expect(second.exchangesCompleted).toBe(0);
    expect(second.teams).toHaveLength(2);
    expect(second.teams.every((team) => team.score === 0 && team.rawPoints === 0)).toBe(true);
    expect(second.teams[0]?.memberIds).toEqual([p1.id, p2.id]);
    expect(second.teams[1]?.memberIds).toEqual([p3.id, p4.id]);
    expect(second.teams.map((team) => team.name)).toEqual(["Sharks", "Jets"]);
    // Cross-team sightlines are recomputed for the rematch.
    expect(pView(second, p1).sightlineTargetIds.sort()).toEqual([p3.id, p4.id].sort());
    expect(pView(second, p3).sightlineTargetIds.sort()).toEqual([p1.id, p2.id].sort());
  });
});


/* -------------------------------------------------------------------------- */
/* 10. Adversarial regression fixes                                           */
/* -------------------------------------------------------------------------- */

describe("Last Peek · adversarial regression fixes", () => {
  it("keeps a 1v1 alive across a reveal-phase disconnect and advances instead of ending", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    expect(step.state.phase).toBe("reveal");

    // Grace's phone drops during the reveal: the match must stay alive.
    const disconnected = changeParticipant(step.state, ctx, {
      type: "disconnected",
      participantId: p2.id,
    });
    expect(disconnected.state.phase).toBe("reveal");

    const advanced = apply(disconnected.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(commitResults(advanced.effects)).toHaveLength(0);

    // The aim timer resolves the exchange for the connected shooter only — it
    // never ends the match either.
    const expired = useTimer(advanced.state, ctx, LASTPEEK_AIM_TIMER_ID);
    expect(expired.state.phase).toBe("reveal");
    expect(expired.state.exchangesCompleted).toBe(2);
    expect(commitResults(expired.effects)).toHaveLength(0);

    // A permanent leave still ends the match cleanly.
    const left = changeParticipant(expired.state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    expect(left.state.phase).toBe("reveal");
    const finished = apply(left.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(finished.state.phase).toBe("podium");
    expect(commitResults(finished.effects)).toHaveLength(1);
  });

  it("does not finish a Squad Battle when an entire opposing squad briefly disconnects", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Jets"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    // Both Jets drop off (sleeping phones) — the match must not end.
    let current = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: p3.id,
    }).state;
    current = changeParticipant(current, ctx, {
      type: "disconnected",
      participantId: p4.id,
    }).state;
    expect(current.phase).toBe("aiming");
    expect(current.exchangesCompleted).toBe(0);

    // They come back and the exchange plays out in full.
    current = changeParticipant(current, ctx, {
      type: "reconnected",
      participantId: p3.id,
    }).state;
    current = changeParticipant(current, ctx, {
      type: "reconnected",
      participantId: p4.id,
    }).state;
    expect(pView(current, p3).canSubmit).toBe(true);

    let step = lock(current, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 1 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    expect(resolutionOf(step.state).shots).toHaveLength(4);
  });

  it("skips an invalidated shot and refunds Overcharge when the locked target leaves mid-exchange", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: true,
        autoAdvance: false,
      },
    });

    // Exchange 1: everyone plays so P2 is kept on the podium as departed later.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, p3, { peekWindow: 2, targetId: p1.id, aimWindow: 0 });
    expect(step.state.phase).toBe("reveal");
    const advanced = apply(step.state, ctx, actorFor(modGm), { type: "gm_next_exchange" });
    expect(advanced.state.exchangeNumber).toBe(2);

    // Exchange 2: Ada commits Overcharge on Grace, then Grace leaves mid-aiming.
    const locked = lock(advanced.state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 2,
      overcharge: true,
    });
    expect(locked.state.phase).toBe("aiming");

    const left = changeParticipant(locked.state, ctx, {
      type: "left",
      participantId: p2.id,
    });
    expect(left.state.phase).toBe("aiming");
    expect(left.state.players[p2.id]?.departed).toBe(true);
    expect(left.state.pendingChoices[p1.id]?.overcharge).toBe(true);

    // Tobi locks in; Ada's shot at the departed Grace is skipped, not resolved as
    // a phantom hit or a burnt Overcharge.
    const resolved = lock(left.state, ctx, p3, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 2,
    });
    expect(resolved.state.phase).toBe("reveal");
    const resolution = resolutionOf(resolved.state);
    expect(resolution.shots.map((entry) => entry.attackerId)).toEqual([p3.id]);
    expect(resolution.escapes.map((entry) => entry.participantId).sort()).toEqual(
      [p1.id, p3.id].sort(),
    );
    expect(resolved.state.players[p1.id]).toMatchObject({
      score: 2,
      hits: 1,
      misses: 0,
      overchargeUsed: false,
      overchargeHits: 0,
    });
    expect(pView(resolved.state, p1).myOverchargeAvailable).toBe(true);
    expect(resolution.highlight.kind).not.toBe("overcharge_hit");
    expect(resolution.highlight.kind).not.toBe("whiff");
  });

  it("skips an invalidated shot and refunds Overcharge when the locked target flips to moderating GM", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p3, playingGm],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: true,
        autoAdvance: false,
      },
      gm: playingGm,
    });

    // Exchange 1: all three competitors play (Ada lands a clean hit on the GM).
    let step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: playingGm.id,
      aimWindow: 2,
    });
    step = lock(step.state, ctx, p3, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, playingGm, {
      peekWindow: 2,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(step.state.phase).toBe("reveal");
    const advanced = apply(step.state, ctx, actorFor(playingGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.exchangeNumber).toBe(2);

    // Exchange 2: Ada commits Overcharge on the playing GM, who flips to moderating.
    const locked = lock(advanced.state, ctx, p1, {
      peekWindow: 1,
      targetId: playingGm.id,
      aimWindow: 2,
      overcharge: true,
    });
    const moderated = changeParticipant(locked.state, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(moderated.state.phase).toBe("aiming");
    expect(moderated.state.peekBlockedIds).toContain(playingGm.id);

    const resolved = lock(moderated.state, ctx, p3, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 2,
    });
    expect(resolved.state.phase).toBe("reveal");
    const resolution = resolutionOf(resolved.state);
    expect(resolution.shots.map((entry) => entry.attackerId)).toEqual([p3.id]);
    expect(resolved.state.players[p1.id]).toMatchObject({
      misses: 0,
      overchargeUsed: false,
      overchargeHits: 0,
    });
    expect(pView(resolved.state, p1).myOverchargeAvailable).toBe(true);
  });

  it("rolls AFK fallback peek windows from ctx.random instead of a predictable formula", () => {
    const config: Partial<LastPeekConfig> = {
      exchangeCount: 4,
      hotWindowEnabled: false,
      overchargeEnabled: false,
      autoAdvance: false,
    };

    // Nobody locks; the GM force-fires. The old deterministic seed was
    // mod(1 + index*3 + recentPeeks, 3), identical for every random source.
    const low = startGame({
      participants: [modGm, p1, p2],
      config,
      random: sequenceRandom([0.0]),
    });
    const lowForced = apply(low.state, low.ctx, actorFor(modGm), { type: "gm_force_fire" });
    const lowResolution = resolutionOf(lowForced.state);
    expect(escapeFor(lowResolution, p1.id).peekWindow).toBe(0);
    expect(escapeFor(lowResolution, p2.id).peekWindow).toBe(0);
    expect(shotFrom(lowResolution, p1.id).attackerPeekWindow).toBe(0);
    expect(shotFrom(lowResolution, p2.id).attackerPeekWindow).toBe(0);

    const high = startGame({
      participants: [modGm, p1, p2],
      config,
      random: sequenceRandom([0.99]),
    });
    const highForced = apply(high.state, high.ctx, actorFor(modGm), { type: "gm_force_fire" });
    const highResolution = resolutionOf(highForced.state);
    expect(escapeFor(highResolution, p1.id).peekWindow).toBe(2);
    expect(escapeFor(highResolution, p2.id).peekWindow).toBe(2);
    expect(shotFrom(highResolution, p1.id).attackerPeekWindow).toBe(2);
    expect(shotFrom(highResolution, p2.id).attackerPeekWindow).toBe(2);
  });

  it("never awards Hot Survival points or dodges to a disconnected player", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: true,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      // Ada -> window 0 (Hot), Grace & Tobi -> window 2 (Hot).
      hotRandom: sequenceRandom([0.1, 0.9, 0.9]),
    });
    expect(state.players[p1.id]?.hotWindow).toBe(0);
    expect(state.players[p2.id]?.hotWindow).toBe(2);
    expect(state.players[p3.id]?.hotWindow).toBe(2);

    const disconnected = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: p2.id,
    });
    expect(disconnected.state.phase).toBe("aiming");

    // Grace's fallback peek rolls onto her Hot Window (2). Ada chips a shot at her
    // and misses, so an online Grace would have banked a Clean Escape.
    ctx.random = sequenceRandom([0.9]);
    let step = lock(disconnected.state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    step = lock(step.state, ctx, p3, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 2,
    });
    const resolved = step.state;
    expect(resolved.phase).toBe("reveal");
    const resolution = resolutionOf(resolved);

    const adaShotOnGrace = shotFrom(resolution, p1.id);
    expect(adaShotOnGrace.targetId).toBe(p2.id);
    expect(adaShotOnGrace.hit).toBe(false);
    const graceEscape = escapeFor(resolution, p2.id);
    expect(graceEscape).toMatchObject({
      peekWindow: 2,
      hotWindow: true,
      incomingShots: 1,
      cleanEscape: false,
      bonusPoints: 0,
    });
    expect(resolved.players[p2.id]).toMatchObject({
      score: 0,
      dodges: 0,
      hotSurvivals: 0,
    });
    expect(resolution.scoreDeltas[p2.id]).toBe(0);

    // Ada, who is connected, still earns her Clean Escape that exchange.
    expect(escapeFor(resolution, p1.id)).toMatchObject({
      peekWindow: 0,
      hotWindow: true,
      cleanEscape: true,
      bonusPoints: LASTPEEK_SCORING.CLEAN_ESCAPE,
    });
    expect(resolved.players[p1.id]?.score).toBe(LASTPEEK_SCORING.CLEAN_ESCAPE);
  });

  it("never lets an AFK auto-shot friendly-fire in Squad Battle", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Jets"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const teamOf = (participantId: string): string | undefined =>
      state.teams.find((team) => team.memberIds.includes(participantId))?.teamId;

    // Zainab (Jets) goes AFK. Even with a sightline that only lists her own squad
    // mate, the auto-fire must land on an opposing Shark — never Tobi.
    const rigged: LastPeekState = {
      ...state,
      sightlines: { ...state.sightlines, [p4.id]: [p3.id] },
    };
    const forced = apply(rigged, ctx, actorFor(modGm), { type: "gm_force_fire" });
    const resolution = resolutionOf(forced.state);
    expect(resolution.shots.length).toBeGreaterThan(0);
    for (const entry of resolution.shots) {
      expect(entry.attackerId).not.toBe(entry.targetId);
      expect(teamOf(entry.attackerId)).not.toBe(teamOf(entry.targetId));
    }
    const zainabShot = shotFrom(resolution, p4.id);
    expect([p1.id, p2.id]).toContain(zainabShot.targetId);
    expect(zainabShot.targetId).not.toBe(p3.id);

    // With no opposing player left at all, the auto-shot is skipped cleanly.
    const noOpponents: LastPeekState = {
      ...state,
      players: {
        ...state.players,
        [p1.id]: { ...state.players[p1.id]!, departed: true },
        [p2.id]: { ...state.players[p2.id]!, departed: true },
      },
      sightlines: { ...state.sightlines, [p4.id]: [p3.id] },
    };
    const skipped = apply(noOpponents, ctx, actorFor(modGm), { type: "gm_force_fire" });
    const skippedResolution = resolutionOf(skipped.state);
    expect(skippedResolution.shots).toEqual([]);
  });

  it("makes a mid-aiming joiner sit out the exchange so they cannot one-way snipe", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const locked = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    expect(locked.state.phase).toBe("aiming");

    // Tobi joins mid-aiming while Ada is already locked.
    const joined = changeParticipant(locked.state, ctx, {
      type: "joined",
      participant: p3,
    });
    expect(joined.state.phase).toBe("aiming");
    expect(joined.state.players[p3.id]).toBeDefined();
    expect(joined.state.sightlines[p3.id]).toEqual([]);
    expect(pView(joined.state, p3).sightlineTargetIds).toEqual([]);
    expect(pView(joined.state, p3).canSubmit).toBe(false);

    // Tobi cannot fire at a locked duelist who cannot see him.
    const rejected = shot(joined.state, ctx, p3, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(rejected.error).toBe("That rival isn't in your sightline this exchange.");
    expect(rejected.state).toBe(joined.state);

    // Ada + Grace still resolve the exchange on their own; Tobi is not a shooter.
    const resolved = lock(joined.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(resolved.state.phase).toBe("reveal");
    const resolution = resolutionOf(resolved.state);
    expect(resolution.shots.map((entry) => entry.attackerId).sort()).toEqual([
      p1.id,
      p2.id,
    ]);
    expect(resolution.escapes.map((entry) => entry.participantId)).toContain(p3.id);

    // The next exchange gives Tobi a real sightline and he can shoot.
    const advanced = apply(resolved.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(pView(advanced.state, p3).sightlineTargetIds.sort()).toEqual(
      [p1.id, p2.id].sort(),
    );
    expect(pView(advanced.state, p3).canSubmit).toBe(true);
    const accepted = shot(advanced.state, ctx, p3, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.state.pendingChoices[p3.id]).toBeDefined();
  });

  it("makes a departed player who rejoins mid-aiming sit out the rest of the exchange", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    // Exchange 1 resolves; Tobi leaves during the reveal.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, p3, { peekWindow: 2, targetId: p1.id, aimWindow: 1 });
    expect(step.state.phase).toBe("reveal");
    const left = changeParticipant(step.state, ctx, {
      type: "left",
      participantId: p3.id,
    });
    expect(left.state.players[p3.id]?.departed).toBe(true);

    // Exchange 2 starts without Tobi; he rejoins mid-aiming while Ada is locked.
    const advanced = apply(left.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(advanced.state.sightlines[p3.id]).toBeUndefined();

    const adaLocked = lock(advanced.state, ctx, p1, {
      peekWindow: 1,
      targetId: p2.id,
      aimWindow: 0,
    });
    expect(adaLocked.state.phase).toBe("aiming");

    const rejoined = changeParticipant(adaLocked.state, ctx, {
      type: "joined",
      participant: p3,
    });
    expect(rejoined.state.phase).toBe("aiming");
    expect(rejoined.state.players[p3.id]?.departed).toBe(false);
    expect(rejoined.state.sightlines[p3.id]).toEqual([]);
    expect(pView(rejoined.state, p3).canSubmit).toBe(false);

    const rejected = shot(rejoined.state, ctx, p3, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 1,
    });
    expect(rejected.error).toBe("That rival isn't in your sightline this exchange.");

    const resolved = lock(rejoined.state, ctx, p2, {
      peekWindow: 0,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(resolved.state.phase).toBe("reveal");
    expect(resolutionOf(resolved.state).shots.map((entry) => entry.attackerId).sort()).toEqual(
      [p1.id, p2.id],
    );

    const next = apply(resolved.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(next.state.phase).toBe("aiming");
    expect(pView(next.state, p3).sightlineTargetIds.sort()).toEqual(
      [p1.id, p2.id].sort(),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Novel-QA fixes                                                         */
/* -------------------------------------------------------------------------- */

describe("Last Peek · novel QA fixes", () => {
  it("returns a squad-mode leaderboard and ranks all members of the winning squad first", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    // Ada lands the only hit of the exchange for Squad A.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");

    const squadA = step.state.teams.find((team) => team.name === "Squad A");
    const squadB = step.state.teams.find((team) => team.name === "Squad B");
    expect(squadA?.score).toBe(2);
    expect(squadB?.score).toBe(0);

    const leaderboard = lastpeekServerModule.getLeaderboard(step.state);
    expect(leaderboard?.mode).toBe("team");
    expect(leaderboard?.title).toBe("Squad Standings");
    expect(leaderboard?.entries).toHaveLength(2);
    expect(leaderboard?.entries[0]).toMatchObject({
      id: squadA!.teamId,
      label: "Squad A",
      teamId: squadA!.teamId,
      teamName: "Squad A",
      teamColor: squadA!.color,
      avatarColor: squadA!.colorId,
      memberIds: [p1.id, p2.id],
      score: 2,
      rank: 1,
      badge: `${squadA!.hits} hits`,
    });
    expect(leaderboard?.entries[1]).toMatchObject({
      id: squadB!.teamId,
      label: "Squad B",
      teamId: squadB!.teamId,
      teamName: "Squad B",
      teamColor: squadB!.color,
      avatarColor: squadB!.colorId,
      memberIds: [p3.id, p4.id],
      score: 0,
      rank: 2,
      badge: `${squadB!.hits} hits`,
    });

    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    const byPlayer = new Map(
      (commits[0]?.result.standings ?? []).map((row) => [row.participantId, row]),
    );
    for (const id of [p1.id, p2.id]) {
      expect(byPlayer.get(id)).toMatchObject({ rank: 1, teamName: "Squad A" });
    }
    for (const id of [p3.id, p4.id]) {
      expect(byPlayer.get(id)).toMatchObject({ rank: 2, teamName: "Squad B" });
    }
  });

  it("shares rank 1 across tied squads in both the leaderboard and final result", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    // Everyone misses deliberately: 0-0 squad tie.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.teams.every((team) => team.score === 0)).toBe(true);

    const leaderboard = lastpeekServerModule.getLeaderboard(step.state);
    expect(leaderboard?.mode).toBe("team");
    expect(leaderboard?.entries.map((entry) => entry.rank)).toEqual([1, 1]);
    const tiedView = pView(step.state, p1);
    expect(tiedView.teamStandings.map((team) => team.rank)).toEqual([1, 1]);

    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.standings.every((row) => row.rank === 1)).toBe(true);
  });

  it("shares solo ranks for exact score, hit and dodge ties (1, 1, 3, 3)", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });

    // Ada hits Tobi, Grace hits Zainab; Tobi and Zainab miss their shots.
    // Ada & Grace tie at 2 pts / 1 hit / 1 dodge; Tobi & Zainab tie at 0.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 0, targetId: p4.id, aimWindow: 0 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 1 });
    step = lock(step.state, ctx, p4, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    expect(step.state.phase).toBe("reveal");

    const view = pView(step.state, p1);
    expect(view.standings.map((entry) => entry.id)).toEqual([
      p1.id,
      p2.id,
      p3.id,
      p4.id,
    ]);
    expect(view.standings.map((entry) => entry.rank)).toEqual([1, 1, 3, 3]);

    const leaderboard = lastpeekServerModule.getLeaderboard(step.state);
    expect(leaderboard?.entries.map((entry) => entry.rank)).toEqual([1, 1, 3, 3]);

    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    const rankByPlayer = new Map(
      (commits[0]?.result.standings ?? []).map((row) => [row.participantId, row.rank]),
    );
    expect(rankByPlayer.get(p1.id)).toBe(1);
    expect(rankByPlayer.get(p2.id)).toBe(1);
    expect(rankByPlayer.get(p3.id)).toBe(3);
    expect(rankByPlayer.get(p4.id)).toBe(3);
  });

  it("does not inject a ghost player when an offline moderating GM flips to competing", () => {
    const offlineModGm = makeParticipant("offgm", "Offline Host", {
      isGm: true,
      gmMode: "moderating",
      connected: false,
    });
    const { ctx, state } = startGame({
      participants: [modGm, offlineModGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Jets"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    expect(state.players[offlineModGm.id]).toBeUndefined();

    const demoted = changeParticipant(state, ctx, {
      type: "gm_changed",
      participantId: offlineModGm.id,
      isGm: true,
      gmMode: "playing",
    });
    expect(demoted.state.phase).toBe("aiming");
    expect(demoted.state.players[offlineModGm.id]).toBeUndefined();
    expect(demoted.state.playerOrder).not.toContain(offlineModGm.id);
    expect(
      demoted.state.teams.every((team) => !team.memberIds.includes(offlineModGm.id)),
    ).toBe(true);
    expect(demoted.state.sightlines[offlineModGm.id]).toBeUndefined();
    expect(demoted.state.formatLabel).toBe("Squad Battle");
    const view = pView(demoted.state, p1);
    expect(view.activeCount).toBe(4);
    expect(view.players.some((player) => player.id === offlineModGm.id)).toBe(false);
  });

  it("LP-1: rebalances a 2v1 squad briefing leave so both sides have a connected player before gm_start", () => {
    const { ctx, state } = newGame({
      participants: [modGm, p1, p2, p3],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Jets"],
        teamAssignments: { p1: 0, p2: 0, p3: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
      },
    });
    expect(state.phase).toBe("briefing");
    expect(state.teams[1]?.memberIds).toEqual([p3.id]);

    const left = changeParticipant(state, ctx, {
      type: "left",
      participantId: p3.id,
    });
    expect(left.state.teams[1]?.memberIds).toEqual([]);

    const started = apply(left.state, ctx, actorFor(modGm), { type: "gm_start" });
    expect(started.state.phase).toBe("aiming");
    expect(started.state.formatLabel).toBe("Squad Battle");
    for (const team of started.state.teams) {
      expect(team.memberIds.length).toBeGreaterThanOrEqual(1);
      for (const id of team.memberIds) {
        expect(started.state.players[id]?.teamId).toBe(team.teamId);
      }
    }
    const p1Targets = pView(started.state, p1).sightlineTargetIds;
    expect(p1Targets.length).toBeGreaterThan(0);
    expect(p1Targets.every((id) => id !== p1.id)).toBe(true);
  });

  it("LP-2: strips a flipped Moderating GM from sightlines, projections and shot validation", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p3, playingGm],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      gm: playingGm,
    });

    // Exchange 1: everyone plays so the playing GM has a persisted player record.
    let step = lock(state, ctx, p1, {
      peekWindow: 0,
      targetId: playingGm.id,
      aimWindow: 2,
    });
    step = lock(step.state, ctx, p3, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    step = lock(step.state, ctx, playingGm, {
      peekWindow: 2,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(step.state.phase).toBe("reveal");
    const advanced = apply(step.state, ctx, actorFor(playingGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(advanced.state.sightlines[p1.id]).toContain(playingGm.id);

    const moderated = changeParticipant(advanced.state, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(moderated.state.phase).toBe("aiming");
    expect(moderated.state.sightlines[playingGm.id]).toBeUndefined();
    for (const targets of Object.values(moderated.state.sightlines)) {
      expect(targets).not.toContain(playingGm.id);
    }
    expect(pView(moderated.state, p1).sightlineTargetIds).not.toContain(playingGm.id);
    expect(pView(moderated.state, p3).sightlineTargetIds).not.toContain(playingGm.id);

    expect(
      expectError(moderated.state, ctx, actorFor(p3), {
        type: "submit_shot",
        peekWindow: 0,
        targetId: playingGm.id,
        aimWindow: 1,
      }),
    ).toBe("That rival isn't in your sightline this exchange.");
  });

  it("LP-3: aligns solo summary co-champion ties with score, hits and dodges", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const step = apply(state, ctx, actorFor(modGm), { type: "gm_force_fire" });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.exchangesCompleted).toBe(1);

    const patched: LastPeekState = {
      ...step.state,
      players: {
        ...step.state.players,
        [p1.id]: {
          ...step.state.players[p1.id]!,
          score: 2,
          hits: 1,
          dodges: 0,
        },
        [p2.id]: {
          ...step.state.players[p2.id]!,
          score: 2,
          hits: 1,
          dodges: 1,
        },
        [p3.id]: { ...step.state.players[p3.id]!, score: 0, hits: 0, dodges: 0 },
        [p4.id]: { ...step.state.players[p4.id]!, score: 0, hits: 0, dodges: 0 },
      },
    };
    const ended = apply(patched, ctx, actorFor(modGm), { type: "gm_end_match" });
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.summary).toBe(
      "Grace takes the Last Peek crown with 2 points!",
    );
  });

  it("excludes a departed high-scorer and crowns the top live player", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.players[p1.id]?.score).toBe(2);

    const left = changeParticipant(step.state, ctx, {
      type: "left",
      participantId: p1.id,
    });
    expect(left.state.players[p1.id]?.departed).toBe(true);
    const advanced = apply(left.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("podium");

    const view = pView(advanced.state, p2);
    expect(view.standings.map((entry) => [entry.id, entry.rank])).toEqual([[p2.id, 1]]);
    const leaderboard = lastpeekServerModule.getLeaderboard(advanced.state);
    expect(leaderboard?.entries.map((entry) => [entry.id, entry.rank])).toEqual([
      [p2.id, 1],
    ]);
    const commits = commitResults(advanced.effects);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.result.standings).toEqual([
      { participantId: p2.id, rawScore: 0, rank: 1 },
    ]);
  });

  it("drops a fully departed squad so the live squad wins rank 1 everywhere", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, p4, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");

    let current = changeParticipant(step.state, ctx, {
      type: "left",
      participantId: p1.id,
    }).state;
    current = changeParticipant(current, ctx, { type: "left", participantId: p2.id }).state;
    const advanced = apply(current, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("podium");

    const view = pView(advanced.state, p3);
    expect(view.teamStandings.map((team) => [team.name, team.rank])).toEqual([
      ["Squad B", 1],
    ]);
    const leaderboard = lastpeekServerModule.getLeaderboard(advanced.state);
    expect(
      leaderboard?.entries.map((entry) => [entry.label, entry.rank]),
    ).toEqual([["Squad B", 1]]);
    const commits = commitResults(advanced.effects);
    expect(commits).toHaveLength(1);
    const standings = commits[0]?.result.standings ?? [];
    expect(standings.map((row) => row.participantId).sort()).toEqual(
      [p3.id, p4.id].sort(),
    );
    expect(standings.every((row) => row.rank === 1 && row.teamName === "Squad B")).toBe(
      true,
    );
  });

  it("excludes a 0-score playing GM who flips to moderating during reveal", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, playingGm],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Squad A", "Squad B"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, [playingGm.id]: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
      gm: playingGm,
    });
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p3.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p3.id, aimWindow: 2 });
    step = lock(step.state, ctx, p3, { peekWindow: 0, targetId: p1.id, aimWindow: 2 });
    step = lock(step.state, ctx, playingGm, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 2,
    });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.players[playingGm.id]?.score).toBe(0);

    const moderated = changeParticipant(step.state, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(moderated.state.phase).toBe("reveal");
    expect(moderated.state.players[playingGm.id]).toBeUndefined();

    const view = pView(moderated.state, p1);
    expect(view.players.some((player) => player.id === playingGm.id)).toBe(false);
    const squadB = view.teamStandings.find((team) => team.name === "Squad B");
    expect(squadB?.memberIds).toEqual([p3.id]);
    const leaderboard = lastpeekServerModule.getLeaderboard(moderated.state);
    const squadBEntry = leaderboard?.entries.find((entry) => entry.label === "Squad B");
    expect(squadBEntry?.memberIds).toEqual([p3.id]);

    const ended = apply(moderated.state, ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    const ids = (commits[0]?.result.standings ?? []).map((row) => row.participantId);
    expect(ids).not.toContain(playingGm.id);
    expect(ids.sort()).toEqual([p1.id, p2.id, p3.id].sort());
  });

  it("keeps the 1v1 Duel format label stable while a mid-exchange joiner sits out", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    expect(state.formatLabel).toBe("1v1 Duel");

    const joined = changeParticipant(state, ctx, {
      type: "joined",
      participant: p3,
    });
    expect(joined.state.phase).toBe("aiming");
    expect(joined.state.formatLabel).toBe("1v1 Duel");
    expect(pView(joined.state, p1).formatLabel).toBe("1v1 Duel");
    expect(pView(joined.state, p3).isCompeting).toBe(true);
    expect(pView(joined.state, p3).sightlineTargetIds).toEqual([]);

    let step = lock(joined.state, ctx, p1, {
      peekWindow: 0,
      targetId: p2.id,
      aimWindow: 1,
    });
    step = lock(step.state, ctx, p2, {
      peekWindow: 1,
      targetId: p1.id,
      aimWindow: 0,
    });
    expect(step.state.phase).toBe("reveal");

    const advanced = apply(step.state, ctx, actorFor(modGm), {
      type: "gm_next_exchange",
    });
    expect(advanced.state.phase).toBe("aiming");
    expect(advanced.state.exchangeNumber).toBe(2);
    expect(advanced.state.formatLabel).toBe("Free-for-All");
    expect(pView(advanced.state, p1).formatLabel).toBe("Free-for-All");
  });
});

/* -------------------------------------------------------------------------- */
/* Round 3 all-zero podium fixes                                              */
/* -------------------------------------------------------------------------- */

describe("Last Peek · Round 3 all-zero podium", () => {
  function playScorelessExchange(
    participants: GameParticipant[],
    config: Partial<LastPeekConfig>,
  ): {
    ctx: GameContext;
    state: LastPeekState;
    summary: string | undefined;
    result: GameFinalResult | undefined;
  } {
    const { ctx, state } = startGame({
      participants,
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
        ...config,
      },
    });
    // Both players peek window 1 and aim at window 0, so every shot misses.
    let step = lock(state, ctx, p1, { peekWindow: 1, targetId: p2.id, aimWindow: 0 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 0 });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.players[p1.id]?.score).toBe(0);
    expect(step.state.players[p2.id]?.score).toBe(0);
    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    const commits = commitResults(ended.effects);
    expect(commits).toHaveLength(1);
    return {
      ctx,
      state: ended.state,
      summary: commits[0]?.result.summary,
      result: commits[0]?.result,
    };
  }

  it("reports nobody scored instead of crowning a 0-point solo champion", () => {
    const { state, summary, result } = playScorelessExchange([modGm, p1, p2], {});
    const view = pView(state, p1);
    expect(view.phase).toBe("podium");
    expect(summary).toBe("Last Peek complete — nobody scored!");
    expect(summary).not.toContain("0 points");
    const labels = (result?.highlights ?? []).map((highlight) => highlight.label);
    expect(labels).not.toContain("Champion");
    expect(labels).not.toContain("Winning squad");
    expect(labels).toContain("Arena");
    expect(labels).toContain("Exchanges");
  });

  it("reports nobody scored instead of a 0-point Tie in Squad Battle", () => {
    const { state, summary, result } = playScorelessExchange([modGm, p1, p2], {
      mode: "teams",
      teamCount: 2,
      teamNames: ["Red Rockets", "Blue Bolts"],
      teamAssignments: { p1: "team-1", p2: "team-2" },
    });
    const view = pView(state, p1);
    expect(view.phase).toBe("podium");
    expect(summary).toBe("Last Peek complete — nobody scored!");
    expect(summary).not.toContain("share the Last Peek crown");
    expect(summary).not.toContain("claim the Last Peek crown");
    const labels = (result?.highlights ?? []).map((highlight) => highlight.label);
    expect(labels).not.toContain("Winning squad");
    expect(labels).not.toContain("Champion");
    expect(labels).toContain("Arena");
  });
});

/* -------------------------------------------------------------------------- */
/* Round 6 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Last Peek · Round 6 regressions", () => {
  it("R6-06: refreshes stored awards when a podium player is kicked or changes role", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    // p1 lands a hit on p2; p2 misses p1.
    let step = lock(state, ctx, p1, { peekWindow: 0, targetId: p2.id, aimWindow: 1 });
    step = lock(step.state, ctx, p2, { peekWindow: 1, targetId: p1.id, aimWindow: 2 });
    expect(step.state.phase).toBe("reveal");
    expect(step.state.players[p1.id]?.hits ?? 0).toBeGreaterThan(0);
    expect(step.state.players[p2.id]?.hits ?? 0).toBe(0);

    const ended = apply(step.state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    expect(commitResults(ended.effects)).toHaveLength(1);
    expect(awardById(ended.state.awards, "deadeye")?.participantId).toBe(p1.id);

    // Kick the Deadeye winner while the podium is showing.
    const kicked = changeParticipant(ended.state, ctx, {
      type: "left",
      participantId: p1.id,
    });
    expect(kicked.state.phase).toBe("podium");
    expect(commitResults(kicked.effects)).toHaveLength(0);
    expect(kicked.state.awards).toEqual([]);
    const view = pView(kicked.state, p2);
    expect(view.phase).toBe("podium");
    expect(view.awards).toEqual([]);
    expect(JSON.stringify(view.awards)).not.toContain("Ada");

    // A 0-score player switching to moderating refreshes without re-committing.
    const gmChanged = changeParticipant(kicked.state, ctx, {
      type: "gm_changed",
      participantId: p2.id,
      isGm: true,
      gmMode: "moderating",
    });
    expect(commitResults(gmChanged.effects)).toHaveLength(0);
    expect(gmChanged.state.phase).toBe("podium");
    expect(gmChanged.state.awards).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium squad stability (QA7-01, R7-01)                                */
/* -------------------------------------------------------------------------- */

describe("Last Peek · post-podium squad stability", () => {
  it("keeps 2v2 squad podium standings stable when a late joiner or moderating GM switches to Playing (QA7-01)", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Foxes", "Owls"],
        teamAssignments: { p1: 0, p2: 0, p3: 1, p4: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const scored: LastPeekState = {
      ...state,
      teams: state.teams.map((team) =>
        team.name === "Foxes"
          ? { ...team, rawPoints: 40, score: 40 }
          : { ...team, rawPoints: 30, score: 30 },
      ),
    };
    const ended = apply(scored, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    expect(pView(ended.state, p1).teamStandings[0]).toMatchObject({
      name: "Foxes",
      score: 40,
      rank: 1,
    });
    expect(pView(ended.state, p1).teamStandings[1]).toMatchObject({
      name: "Owls",
      score: 30,
      rank: 2,
    });

    // A brand-new joiner during the podium must not be seated or rescale squads.
    const late = makeParticipant("p9", "Late");
    const joined = changeParticipant(ended.state, ctx, {
      type: "joined",
      participant: late,
    }).state;
    expect(joined.roster["p9"]).toBeDefined();
    expect(joined.teams.some((team) => team.memberIds.includes("p9"))).toBe(false);
    expect(joined.teams.find((team) => team.name === "Foxes")?.score).toBe(40);
    const afterJoin = pView(joined, p1).teamStandings;
    expect(afterJoin[0]).toMatchObject({ name: "Foxes", score: 40, rank: 1 });
    expect(afterJoin[1]).toMatchObject({ name: "Owls", score: 30, rank: 2 });

    // A moderating GM switching to Playing during the podium must not add a
    // ghost competitor or rescale squad scores either.
    const gmPlaying = changeParticipant(joined, ctx, {
      type: "gm_changed",
      participantId: modGm.id,
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster[modGm.id]?.gmMode).toBe("playing");
    expect(gmPlaying.teams.some((team) => team.memberIds.includes(modGm.id))).toBe(false);
    const afterGm = pView(gmPlaying, p1).teamStandings;
    expect(afterGm[0]).toMatchObject({ name: "Foxes", score: 40, rank: 1 });
    expect(afterGm[1]).toMatchObject({ name: "Owls", score: 30, rank: 2 });
    expect(lastpeekServerModule.getLeaderboard(gmPlaying)?.entries[0]).toMatchObject({
      label: "Foxes",
      score: 40,
      rank: 1,
    });

    // A fresh rematch still seats the late-joined roster member.
    const rematch = apply(gmPlaying, ctx, actorFor(modGm), { type: "gm_rematch" });
    expect(rematch.state.playerOrder).toContain("p9");
    expect(rematch.state.teams.some((team) => team.memberIds.includes("p9"))).toBe(true);
  });

  it("keeps a real played competitor and squad seat through Playing -> Moderating -> Playing at the podium", () => {
    const { ctx, state } = startGame({
      participants: [modGm, p1, p2],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Foxes", "Owls"],
        teamAssignments: { p1: 0, p2: 1 },
        exchangeCount: 4,
        hotWindowEnabled: false,
        overchargeEnabled: false,
        autoAdvance: false,
      },
    });
    const ended = apply(state, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    const moderating = changeParticipant(ended.state, ctx, {
      type: "gm_changed",
      participantId: p1.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    const restored = changeParticipant(moderating, ctx, {
      type: "gm_changed",
      participantId: p1.id,
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(restored.players[p1.id]).toBeDefined();
    expect(restored.teams.find((team) => team.name === "Foxes")?.memberIds).toContain(p1.id);
    expect(pView(restored, p1).isCompeting).toBe(true);
    expect(pView(restored, p1).standings.map((row) => row.id)).toContain(p1.id);
  });
});
