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
  TEAM_PRESETS,
  type ContentPackFull,
  type ContentPackMeta,
  type DoodleDriftPromptItem,
} from "@raucous/shared";
import { describe, expect, it } from "vitest";

import {
  DOODLEDRIFT_DEFAULT_CONFIG,
  DOODLEDRIFT_DEFAULT_TEAM_NAMES,
  DOODLEDRIFT_GAME_ID,
  DOODLEDRIFT_MANIFEST,
  DOODLEDRIFT_PREMIERE_TIMER_ID,
  DOODLEDRIFT_SCORING,
  DOODLEDRIFT_STEP_TIMER_ID,
  DOODLE_BRUSH_WIDTHS,
  DOODLE_MAX_POINTS_PER_STROKE,
  DOODLE_MAX_STROKES,
  DOODLE_MAX_TOTAL_COORDS,
  DOODLE_PALETTE,
  DoodleDrawingSchema,
  DoodleDriftActionSchema,
  DoodleDriftConfigSchema,
  DoodleDriftPromptItemSchema,
  EMPTY_DOODLE_DRAWING,
  countDrawingCoords,
  doodleStrokeToSvgPath,
  type DoodleDriftAction,
  type DoodleDriftAward,
  type DoodleDriftConfig,
  type DoodleDriftPhase,
  type DoodleDriftView,
  type DoodleDrawing,
} from "../shared";
import {
  DOODLEDRIFT_MAX_PROMPT_POOL,
  doodleDriftServerModule,
  type DoodleDriftChainRecord,
  type DoodleDriftPlayerRecord,
  type DoodleDriftState,
} from "../server/engine";
import {
  DOODLEDRIFT_BUILTIN_PACKS,
  DOODLEDRIFT_DEFAULT_PACK_IDS,
  DOODLEDRIFT_FALLBACK_PROMPTS,
  GLOBAL_PROMPTS_PACK,
  NAIJA_PROMPTS_PACK,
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
  "op_zest",
  "op_scout",
  "op_pip",
  "op_ace",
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
const p9 = makeParticipant("p9", "Bayo");
const p10 = makeParticipant("p10", "Chioma");
const p11 = makeParticipant("p11", "Dapo");
const p12 = makeParticipant("p12", "Efe");

const ALL_PLAYERS: readonly GameParticipant[] = [
  p1,
  p2,
  p3,
  p4,
  p5,
  p6,
  p7,
  p8,
  p9,
  p10,
  p11,
  p12,
];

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

function playersDraft(count: number): GameParticipant[] {
  return ALL_PLAYERS.slice(0, count);
}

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

function regularViewerFor(p: GameParticipant): StateViewer {
  return {
    kind: "participant",
    participantId: p.id,
    isGm: false,
    gmMode: "playing",
  };
}

function playingGmViewerFor(p: GameParticipant): StateViewer {
  return {
    kind: "participant",
    participantId: p.id,
    isGm: true,
    gmMode: "playing",
  };
}

const STAGE_VIEWER: StateViewer = { kind: "stage" };

function metaOf(pack: ContentPackFull<DoodleDriftPromptItem>): ContentPackMeta {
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
    packs?: ContentPackFull<DoodleDriftPromptItem>[];
    now?: number;
    random?: () => number;
  } = {},
): GameContext {
  const packs = options.packs ?? [];
  let clock = options.now ?? 1_000;
  const nowCallable = Object.assign(() => clock, {
    valueOf: () => clock,
    toString: () => String(clock),
    toJSON: () => clock,
  });
  const ctx: GameContext = {
    roomId: "room-1",
    roomCode: "DOOD",
    now: clock,
    random: options.random ?? sequenceRandom([0.42]),
    participants: options.participants ?? [modGm, p1, p2, p3],
    packs: {
      getPack: (packId) => packs.find((pack) => pack.id === packId) ?? null,
      listPacks: (gameId) =>
        packs.filter((pack) => pack.gameId === gameId).map((pack) => metaOf(pack)),
    },
  };
  // The SDK types GameContext.now as a number while some game engines call ctx.now().
  // Present a hybrid value that works both as a clock reader and as a callable clock.
  Object.defineProperty(ctx, "now", {
    configurable: true,
    enumerable: true,
    get: () => nowCallable as unknown as number,
    set: (value: number) => {
      clock = typeof value === "number" ? value : Number(value);
    },
  });
  return ctx;
}

function normalizeState(state: DoodleDriftState): DoodleDriftState {
  const raw = state.stepStartedAt as unknown;
  if (typeof raw === "function") {
    return { ...state, stepStartedAt: Number(raw) };
  }
  return state;
}

function baseConfig(overrides: Partial<DoodleDriftConfig> = {}): DoodleDriftConfig {
  return { ...DOODLEDRIFT_DEFAULT_CONFIG, ...overrides };
}

function newGame(options: {
  participants: GameParticipant[];
  config?: Partial<DoodleDriftConfig>;
  packs?: ContentPackFull<DoodleDriftPromptItem>[];
  now?: number;
  random?: () => number;
}): { ctx: GameContext; state: DoodleDriftState; effects: GameEffect[] } {
  const ctx = makeContext({
    participants: options.participants,
    packs: options.packs,
    now: options.now,
    random: options.random,
  });
  const created = doodleDriftServerModule.createInitialState(
    ctx,
    baseConfig(options.config ?? {}),
  );
  if (created.error) throw new Error(created.error);
  return { ctx, state: normalizeState(created.state), effects: created.effects ?? [] };
}

function attempt(
  state: DoodleDriftState,
  ctx: GameContext,
  actor: GameActor,
  action: DoodleDriftAction,
): TransitionResult<DoodleDriftState> {
  return doodleDriftServerModule.handleAction(ctx, state, actor, action);
}

function apply(
  state: DoodleDriftState,
  ctx: GameContext,
  actor: GameActor,
  action: DoodleDriftAction,
): { state: DoodleDriftState; effects: GameEffect[] } {
  const result = attempt(state, ctx, actor, action);
  if (result.error) throw new Error(`${action.type}: ${result.error}`);
  return { state: normalizeState(result.state), effects: result.effects ?? [] };
}

function expectError(
  state: DoodleDriftState,
  ctx: GameContext,
  actor: GameActor,
  action: DoodleDriftAction,
): string {
  const result = attempt(state, ctx, actor, action);
  expect(result.error, `expected error for ${action.type}`).toBeTruthy();
  expect(result.state).toBe(state);
  return result.error ?? "";
}

function useTimer(
  state: DoodleDriftState,
  ctx: GameContext,
  timerId: string,
): { state: DoodleDriftState; effects: GameEffect[] } {
  const result = doodleDriftServerModule.handleTimer(ctx, state, timerId);
  if (result.error) throw new Error(result.error);
  return { state: normalizeState(result.state), effects: result.effects ?? [] };
}

function changeParticipant(
  state: DoodleDriftState,
  ctx: GameContext,
  event: ParticipantEvent,
): { state: DoodleDriftState; effects: GameEffect[] } {
  const result = doodleDriftServerModule.handleParticipantChange(ctx, state, event);
  if (result.error) throw new Error(result.error);
  return { state: normalizeState(result.state), effects: result.effects ?? [] };
}

function viewFor(state: DoodleDriftState, viewer: StateViewer): DoodleDriftView {
  return doodleDriftServerModule.projectState(state, viewer);
}

function pView(state: DoodleDriftState, p: GameParticipant): DoodleDriftView {
  return viewFor(state, viewerFor(p));
}

function stageView(state: DoodleDriftState): DoodleDriftView {
  return viewFor(state, STAGE_VIEWER);
}

function startMatch(options: {
  participants: GameParticipant[];
  config?: Partial<DoodleDriftConfig>;
  packs?: ContentPackFull<DoodleDriftPromptItem>[];
  gm?: GameParticipant;
  now?: number;
  random?: () => number;
}): { ctx: GameContext; state: DoodleDriftState; effects: GameEffect[] } {
  const { ctx, state } = newGame(options);
  const gm = options.gm ?? modGm;
  const started = apply(state, ctx, actorFor(gm), { type: "gm_start" });
  return { ctx, state: started.state, effects: started.effects };
}

function required<T>(value: T | undefined | null, message: string): T {
  if (value === undefined || value === null) throw new Error(message);
  return value;
}

function chainOf(state: DoodleDriftState, chainId: string): DoodleDriftChainRecord {
  return required(
    state.chains.find((chain) => chain.chainId === chainId),
    `chain ${chainId} not found`,
  );
}

function chainOwnedBy(state: DoodleDriftState, ownerId: string): DoodleDriftChainRecord {
  return required(
    state.chains.find((chain) => chain.ownerId === ownerId),
    `no chain owned by ${ownerId}`,
  );
}

function assignedChain(
  state: DoodleDriftState,
  stepIndex: number,
  participantId: string,
): DoodleDriftChainRecord {
  return required(
    state.chains.find((chain) => chain.assignments[stepIndex] === participantId),
    `no chain assigned to ${participantId} at step ${stepIndex}`,
  );
}

function playerOf(state: DoodleDriftState, id: string): DoodleDriftPlayerRecord {
  return required(state.players[id], `player ${id} not found`);
}

function entryOf(
  state: DoodleDriftState,
  chainId: string,
  entryIndex: number,
): DoodleDriftChainRecord["entries"][number] {
  const chain = chainOf(state, chainId);
  return required(chain.entries[entryIndex], `entry ${entryIndex} missing on ${chainId}`);
}

function numericId(id: string): number {
  const digits = id.replace(/\D+/g, "");
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Deterministic, uniquely-identifiable drawing per seed (coords stay under 250). */
function drawingFor(seed: number): DoodleDrawing {
  const base = seed % 250;
  return {
    strokes: [
      {
        c: seed % 6,
        w: seed % 3,
        p: [base, base + 1, base + 2, base + 3],
      },
    ],
  };
}

function seedFor(playerId: string, stepIndex: number, offset = 0): number {
  return offset + numericId(playerId) * 10 + stepIndex;
}

function captionFor(prefix: string, playerId: string, chainId: string): string {
  return `${prefix}-${playerId}-${chainId}`;
}

function viewJson(view: DoodleDriftView): string {
  return JSON.stringify(view);
}

function containsStrokes(json: string, drawing: DoodleDrawing): boolean {
  return json.includes(JSON.stringify(drawing.strokes));
}

function isActiveStepPhase(phase: DoodleDriftPhase): boolean {
  return (
    phase === "draw" || phase === "interpret" || phase === "redraw" || phase === "identify"
  );
}

function effectsOfType(
  effects: readonly GameEffect[],
  type: GameEffect["type"],
): GameEffect[] {
  return effects.filter((effect) => effect.type === type);
}

function commitResults(
  effects: readonly GameEffect[],
): Array<Extract<GameEffect, { type: "commit_result" }>> {
  return effects.filter(
    (effect): effect is Extract<GameEffect, { type: "commit_result" }> =>
      effect.type === "commit_result",
  );
}

function scheduledTimer(
  effects: readonly GameEffect[],
): Extract<GameEffect, { type: "schedule_timer" }> | undefined {
  return effects.find(
    (effect): effect is Extract<GameEffect, { type: "schedule_timer" }> =>
      effect.type === "schedule_timer",
  );
}

function soundCues(effects: readonly GameEffect[]): string[] {
  return effects
    .filter(
      (effect): effect is Extract<GameEffect, { type: "cue_sound" }> =>
        effect.type === "cue_sound",
    )
    .map((effect) => String(effect.cue));
}

function awardByKey(
  awards: readonly DoodleDriftAward[],
  key: DoodleDriftAward["key"],
): DoodleDriftAward | undefined {
  return awards.find((award) => award.key === key);
}

function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface SubmitOptions {
  correct?: boolean;
  drawingOffset?: number;
  captionPrefix?: string;
  guessChoice?: (chain: DoodleDriftChainRecord, playerId: string) => number;
}

/**
 * Submits the right payload for every listed player in the *current* step phase.
 * Stops early if a submission triggers auto-advance mid-loop.
 */
function submitCurrentStep(
  state: DoodleDriftState,
  ctx: GameContext,
  players: readonly GameParticipant[],
  options: SubmitOptions = {},
): { state: DoodleDriftState; effects: GameEffect[] } {
  let current = state;
  let lastEffects: GameEffect[] = [];
  const stepIndex = state.currentStepIndex;
  const kind = state.relaySteps[stepIndex];
  if (!kind) throw new Error("No active step to submit");

  for (const player of players) {
    if (current.currentStepIndex !== stepIndex) break;
    const chain = assignedChain(current, stepIndex, player.id);
    if (kind === "draw" || kind === "redraw") {
      const drawing = drawingFor(seedFor(player.id, stepIndex, options.drawingOffset ?? 0));
      const res = apply(current, ctx, actorFor(player), {
        type: "submit_drawing",
        drawing,
      });
      current = res.state;
      lastEffects = res.effects;
    } else if (kind === "interpret") {
      const caption = captionFor(options.captionPrefix ?? "CAP", player.id, chain.chainId);
      const res = apply(current, ctx, actorFor(player), {
        type: "submit_caption",
        caption,
      });
      current = res.state;
      lastEffects = res.effects;
    } else {
      const correct = options.correct ?? true;
      const choice = options.guessChoice
        ? options.guessChoice(chain, player.id)
        : correct
          ? chain.correctOptionIndex
          : (chain.correctOptionIndex + 1) % 3;
      const res = apply(current, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: choice,
      });
      current = res.state;
      lastEffects = res.effects;
    }
  }
  return { state: current, effects: lastEffects };
}

function playRelay(
  state: DoodleDriftState,
  ctx: GameContext,
  players: readonly GameParticipant[],
  options: SubmitOptions = {},
): { state: DoodleDriftState; effects: GameEffect[] } {
  let current = state;
  let lastEffects: GameEffect[] = [];
  let guard = 0;
  while (isActiveStepPhase(current.phase) && guard < 12) {
    const res = submitCurrentStep(current, ctx, players, options);
    current = res.state;
    lastEffects = res.effects;
    guard += 1;
  }
  return { state: current, effects: lastEffects };
}

function nextBeat(
  state: DoodleDriftState,
  ctx: GameContext,
  gm: GameParticipant = modGm,
): { state: DoodleDriftState; effects: GameEffect[] } {
  return apply(state, ctx, actorFor(gm), { type: "gm_next_beat" });
}

function nextChain(
  state: DoodleDriftState,
  ctx: GameContext,
  gm: GameParticipant = modGm,
): { state: DoodleDriftState; effects: GameEffect[] } {
  return apply(state, ctx, actorFor(gm), { type: "gm_next_chain" });
}

function skipToPodium(
  state: DoodleDriftState,
  ctx: GameContext,
  gm: GameParticipant = modGm,
): { state: DoodleDriftState; effects: GameEffect[] } {
  return apply(state, ctx, actorFor(gm), { type: "gm_skip_to_podium" });
}

function runPremiereToPodium(
  state: DoodleDriftState,
  ctx: GameContext,
  gm: GameParticipant = modGm,
): { state: DoodleDriftState; effects: GameEffect[] } {
  let current = state;
  let lastEffects: GameEffect[] = [];
  let guard = 0;
  while (current.phase === "premiere" && guard < 500) {
    const res = nextBeat(current, ctx, gm);
    current = res.state;
    lastEffects = res.effects;
    guard += 1;
  }
  if (current.phase !== "podium") throw new Error("Premiere did not reach podium");
  return { state: current, effects: lastEffects };
}

/** Starts a solo match with `count` players plus the moderating GM and runs the relay. */
function fullMatchToPremiere(options: {
  count: number;
  config?: Partial<DoodleDriftConfig>;
  correct?: boolean;
  submitOptions?: SubmitOptions;
}): { ctx: GameContext; state: DoodleDriftState; players: GameParticipant[] } {
  const players = playersDraft(options.count);
  const { ctx, state: started } = startMatch({
    participants: [modGm, ...players],
    config: options.config,
  });
  const relay = playRelay(started, ctx, players, {
    ...(options.submitOptions ?? {}),
    ...(options.correct === undefined ? {} : { correct: options.correct }),
  });
  if (relay.state.phase !== "premiere") {
    throw new Error(`Expected premiere, got ${relay.state.phase}`);
  }
  return { ctx, state: relay.state, players };
}

function makePromptItem(index: number): DoodleDriftPromptItem {
  return {
    id: `custom-prompt-${index}`,
    prompt: `Custom sketch prompt number ${index}`,
    decoys: [
      `Custom decoy alpha for item ${index}`,
      `Custom decoy beta for item ${index}`,
      `Custom decoy gamma for item ${index}`,
    ],
    difficulty: "medium",
    tag: "Custom",
  };
}

function makeCustomPack(
  id: string,
  items: unknown[],
  overrides: Partial<ContentPackFull<DoodleDriftPromptItem>> = {},
): ContentPackFull<DoodleDriftPromptItem> {
  return {
    id,
    gameId: DOODLEDRIFT_GAME_ID,
    title: "Custom Test Pack",
    description: "Pack used only by tests",
    category: "Custom",
    isBuiltin: false,
    itemCount: items.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 0,
    updatedAt: 0,
    items: items as DoodleDriftPromptItem[],
    ...overrides,
  };
}

function stateNickname(state: DoodleDriftState, participantId: string): string | undefined {
  const player = state.players[participantId];
  if (player) return player.nickname;
  return (
    state.knownParticipants[participantId]?.nickname ??
    state.roster[participantId]?.nickname
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Built-in packs & schema validation                                      */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · built-in packs & schema validation", () => {
  it("ships two built-in prompt packs with the expected editions and metadata", () => {
    expect(DOODLEDRIFT_BUILTIN_PACKS).toHaveLength(2);
    expect(DOODLEDRIFT_BUILTIN_PACKS[0]).toBe(NAIJA_PROMPTS_PACK);
    expect(DOODLEDRIFT_BUILTIN_PACKS[1]).toBe(GLOBAL_PROMPTS_PACK);

    expect(NAIJA_PROMPTS_PACK.category).toBe("Nigerian");
    expect(GLOBAL_PROMPTS_PACK.category).toBe("Global");
    expect(DOODLEDRIFT_DEFAULT_PACK_IDS).toEqual([
      NAIJA_PROMPTS_PACK.id,
      GLOBAL_PROMPTS_PACK.id,
    ]);

    for (const pack of DOODLEDRIFT_BUILTIN_PACKS) {
      expect(pack.gameId).toBe(DOODLEDRIFT_GAME_ID);
      expect(pack.isBuiltin).toBe(true);
      expect(pack.id).toBeTruthy();
      expect(pack.title.trim().length).toBeGreaterThan(0);
      expect(pack.description.trim().length).toBeGreaterThan(0);
      expect(pack.items.length).toBe(30);
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.authorProfileId).toBeNull();
    }
  });

  it("ships 60 prompts total that all validate against DoodleDriftPromptItemSchema", () => {
    const allItems = DOODLEDRIFT_BUILTIN_PACKS.flatMap((pack) => pack.items);
    expect(allItems).toHaveLength(60);

    for (const item of allItems) {
      const parsed = DoodleDriftPromptItemSchema.safeParse(item);
      expect(parsed.success, `${item.id} should validate`).toBe(true);
      if (!parsed.success) continue;
      expect(parsed.data).toEqual(item);
      expect(item.prompt).toBe(item.prompt.trim());
      expect(item.prompt.length).toBeGreaterThanOrEqual(3);
      expect(item.prompt.length).toBeLessThanOrEqual(120);
      if (item.tag !== undefined) {
        expect(item.tag.length).toBeLessThanOrEqual(32);
        expect(item.tag).toBe(item.tag.trim());
      }
    }
  });

  it("gives every built-in prompt a globally unique id and exactly 3 distinct decoys", () => {
    const seenIds = new Set<string>();
    for (const pack of DOODLEDRIFT_BUILTIN_PACKS) {
      for (const item of pack.items) {
        expect(seenIds.has(item.id), `duplicate prompt id ${item.id}`).toBe(false);
        seenIds.add(item.id);

        expect(item.decoys).toHaveLength(3);
        const promptKey = item.prompt.trim().toLowerCase();
        const decoyKeys = item.decoys.map((decoy) => decoy.trim().toLowerCase());
        for (const decoy of decoyKeys) {
          expect(decoy).not.toBe(promptKey);
          expect(decoy.length).toBeGreaterThanOrEqual(3);
          expect(decoy.length).toBeLessThanOrEqual(120);
        }
        expect(new Set([promptKey, ...decoyKeys]).size).toBe(4);
      }
    }
    expect(seenIds.size).toBe(60);
    expect(DOODLEDRIFT_FALLBACK_PROMPTS).toHaveLength(12);
    for (const item of DOODLEDRIFT_FALLBACK_PROMPTS) {
      expect(DoodleDriftPromptItemSchema.safeParse(item).success).toBe(true);
    }
  });

  it("rejects malformed prompt items via DoodleDriftPromptItemSchema", () => {
    expect(
      DoodleDriftPromptItemSchema.safeParse({
        id: "bad-short",
        prompt: "Hi",
        decoys: ["Decoy one", "Decoy two"],
      }).success,
    ).toBe(false);

    expect(
      DoodleDriftPromptItemSchema.safeParse({
        id: "bad-few-decoys",
        prompt: "A valid prompt here",
        decoys: ["Only one decoy"],
      }).success,
    ).toBe(false);

    expect(
      DoodleDriftPromptItemSchema.safeParse({
        id: "bad-many-decoys",
        prompt: "A valid prompt here",
        decoys: ["One", "Two", "Three", "Four", "Five"],
      }).success,
    ).toBe(false);

    expect(
      DoodleDriftPromptItemSchema.safeParse({
        id: "bad-tag",
        prompt: "A valid prompt here",
        decoys: ["Decoy one", "Decoy two"],
        tag: "x".repeat(33),
      }).success,
    ).toBe(false);

    const defaults = DoodleDriftPromptItemSchema.safeParse({
      id: "ok-default",
      prompt: "A valid prompt here",
      decoys: ["Decoy one", "Decoy two"],
    });
    expect(defaults.success).toBe(true);
    if (defaults.success) {
      expect(defaults.data.difficulty).toBe("medium");
    }
  });

  it("accepts valid drawings and empty drawings in DoodleDrawingSchema", () => {
    const valid: DoodleDrawing = {
      strokes: [
        { c: 0, w: 0, p: [0, 0, 1000, 1000] },
        { c: 7, w: 2, p: [10, 20, 30, 40, 50, 60] },
      ],
    };
    const parsed = DoodleDrawingSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toEqual(valid);

    expect(DoodleDrawingSchema.safeParse({ strokes: [] }).success).toBe(true);
    expect(DoodleDrawingSchema.safeParse(EMPTY_DOODLE_DRAWING).success).toBe(true);

    // Boundary: exactly 48 strokes is allowed.
    const fortyEight: DoodleDrawing = {
      strokes: Array.from({ length: DOODLE_MAX_STROKES }, () => ({
        c: 1,
        w: 1,
        p: [1, 2, 3, 4],
      })),
    };
    expect(DoodleDrawingSchema.safeParse(fortyEight).success).toBe(true);

    // Boundary: exactly 3200 total coordinates is allowed (32 strokes × 100 coords).
    const maxCoords: DoodleDrawing = {
      strokes: Array.from({ length: 32 }, () => ({
        c: 2,
        w: 0,
        p: Array.from({ length: 100 }, (_, index) => index * 10),
      })),
    };
    expect(countDrawingCoords(maxCoords)).toBe(DOODLE_MAX_TOTAL_COORDS);
    expect(DoodleDrawingSchema.safeParse(maxCoords).success).toBe(true);
  });

  it("rejects odd coordinate lengths and malformed strokes in DoodleDrawingSchema", () => {
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 1, w: 1, p: [0, 0, 10] }],
      }).success,
    ).toBe(false);

    // Fewer than 2 coordinates (single value is not a point pair).
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 1, w: 1, p: [5] }],
      }).success,
    ).toBe(false);

    // Exceeds the per-stroke point budget (120 points = 240 coords).
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [
          {
            c: 1,
            w: 1,
            p: Array.from({ length: DOODLE_MAX_POINTS_PER_STROKE * 2 + 2 }, () => 5),
          },
        ],
      }).success,
    ).toBe(false);

    // Out-of-range coordinates and non-integer values.
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 1, w: 1, p: [0, 1001] }],
      }).success,
    ).toBe(false);
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 1, w: 1, p: [0, 12.5] }],
      }).success,
    ).toBe(false);
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 8, w: 1, p: [0, 10] }],
      }).success,
    ).toBe(false);
    expect(
      DoodleDrawingSchema.safeParse({
        strokes: [{ c: 1, w: 3, p: [0, 10] }],
      }).success,
    ).toBe(false);
    expect(DoodleDrawingSchema.safeParse({}).success).toBe(false);
  });

  it("rejects drawings over 48 strokes and over 3200 total coordinates", () => {
    const tooManyStrokes: DoodleDrawing = {
      strokes: Array.from({ length: DOODLE_MAX_STROKES + 1 }, () => ({
        c: 0,
        w: 0,
        p: [1, 2, 3, 4],
      })),
    };
    expect(DoodleDrawingSchema.safeParse(tooManyStrokes).success).toBe(false);

    // 48 strokes × 68 coords = 3264 (> 3200) while each stroke is within budget.
    const tooManyCoords: DoodleDrawing = {
      strokes: Array.from({ length: DOODLE_MAX_STROKES }, () => ({
        c: 3,
        w: 1,
        p: Array.from({ length: 68 }, (_, index) => index),
      })),
    };
    expect(countDrawingCoords(tooManyCoords)).toBe(3264);
    expect(DoodleDrawingSchema.safeParse(tooManyCoords).success).toBe(false);
  });

  it("converts single-point strokes into crisp dot SVG paths", () => {
    expect(doodleStrokeToSvgPath([10, 20])).toBe("M 10 20 L 10.1 20");
    expect(doodleStrokeToSvgPath([0, 0])).toBe("M 0 0 L 0.1 0");
    expect(doodleStrokeToSvgPath([])).toBe("");
  });

  it("converts two-point strokes into straight line SVG paths", () => {
    expect(doodleStrokeToSvgPath([0, 0, 100, 200])).toBe("M 0 0 L 100 200");
    expect(doodleStrokeToSvgPath([12.345, 6.789, 500, 750])).toBe(
      "M 12.35 6.79 L 500 750",
    );
  });

  it("smooths 3+ point strokes with quadratic midpoint Bezier segments", () => {
    expect(doodleStrokeToSvgPath([0, 0, 50, 100, 100, 0])).toBe(
      "M 0 0 Q 50 100 75 50 L 100 0",
    );
    expect(doodleStrokeToSvgPath([0, 0, 10, 10, 20, 0, 30, 10])).toBe(
      "M 0 0 Q 10 10 15 5 Q 20 0 25 5 L 30 10",
    );
    const path = doodleStrokeToSvgPath([1.111, 2.222, 3.333, 4.444, 5.555, 6.666]);
    expect(path.startsWith("M 1.11 2.22 Q ")).toBe(true);
    expect(path).toContain(" L 5.56 6.67");
  });

  it("counts total drawing coordinates across strokes", () => {
    expect(countDrawingCoords(EMPTY_DOODLE_DRAWING)).toBe(0);
    expect(
      countDrawingCoords({
        strokes: [
          { c: 0, w: 0, p: [0, 0, 1, 1] },
          { c: 1, w: 1, p: [2, 2, 3, 3, 4, 4] },
        ],
      }),
    ).toBe(10);
  });

  it("exposes a coherent manifest, scoring table and default config", () => {
    expect(DOODLEDRIFT_MANIFEST.id).toBe("doodledrift");
    expect(DOODLEDRIFT_MANIFEST.name).toBe("Doodle Drift");
    expect(DOODLEDRIFT_MANIFEST.minPlayers).toBe(3);
    expect(DOODLEDRIFT_MANIFEST.maxPlayers).toBe(12);
    expect(DOODLEDRIFT_MANIFEST.supportsLeaderboard).toBe(true);
    expect(DOODLEDRIFT_MANIFEST.supportsTeams).toBe(true);
    expect(DOODLEDRIFT_MANIFEST.supportsBigScreen).toBe(true);
    expect(DOODLEDRIFT_MANIFEST.supportsPlayingGm).toBe(true);
    expect(DOODLEDRIFT_MANIFEST.icon).toBe("paintbrush");
    expect(DOODLEDRIFT_MANIFEST.rules).toHaveLength(3);
    for (const rule of DOODLEDRIFT_MANIFEST.rules ?? []) {
      expect(rule.trim().length).toBeGreaterThan(0);
    }

    expect(DOODLEDRIFT_SCORING).toEqual({
      IDENTIFY_CORRECT: 2,
      UPSTREAM_SURVIVED: 1,
      FAVORITE_CHAIN_BONUS: 1,
    });
    expect(DOODLE_MAX_STROKES).toBe(48);
    expect(DOODLE_MAX_TOTAL_COORDS).toBe(3200);
    expect(DOODLE_PALETTE).toHaveLength(8);
    expect(DOODLE_PALETTE.map((color) => color.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(DOODLE_PALETTE[7]?.isEraser).toBe(true);
    expect(DOODLE_PALETTE.slice(0, 7).every((color) => !color.isEraser)).toBe(true);
    expect([...DOODLE_BRUSH_WIDTHS]).toEqual([10, 22, 40]);

    const parsed = DoodleDriftConfigSchema.parse({});
    expect(parsed.mode).toBe("solo");
    expect(parsed.drawSeconds).toBe(25);
    expect(parsed.interpretSeconds).toBe(14);
    expect(parsed.identifySeconds).toBe(12);
    expect(parsed.premiereBeatSeconds).toBe(5);
    expect(parsed.autoAdvancePremiere).toBe(true);
    expect(parsed.packIds).toEqual([]);
    expect(parsed.useRoomTeams).toBe(true);
    expect(parsed.teamCount).toBe(2);
    expect(parsed.teamNames).toEqual([...DOODLEDRIFT_DEFAULT_TEAM_NAMES]);
    expect(parsed.teamAssignments).toEqual({});
    expect(parsed).toEqual(DOODLEDRIFT_DEFAULT_CONFIG);
  });

  it("enforces config schema bounds on timers, modes and team settings", () => {
    expect(DoodleDriftConfigSchema.safeParse({ drawSeconds: 12 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ drawSeconds: 60 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ drawSeconds: 11 }).success).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ drawSeconds: 61 }).success).toBe(false);

    expect(DoodleDriftConfigSchema.safeParse({ interpretSeconds: 8 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ interpretSeconds: 30 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ interpretSeconds: 7 }).success).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ interpretSeconds: 31 }).success).toBe(false);

    expect(DoodleDriftConfigSchema.safeParse({ identifySeconds: 6 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ identifySeconds: 25 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ identifySeconds: 5 }).success).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ identifySeconds: 26 }).success).toBe(false);

    expect(DoodleDriftConfigSchema.safeParse({ premiereBeatSeconds: 3 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ premiereBeatSeconds: 10 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ premiereBeatSeconds: 2 }).success).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ premiereBeatSeconds: 11 }).success).toBe(false);

    expect(DoodleDriftConfigSchema.safeParse({ mode: "solo" }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ mode: "teams" }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ mode: "duel" }).success).toBe(false);

    expect(DoodleDriftConfigSchema.safeParse({ teamCount: 2 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ teamCount: 4 }).success).toBe(true);
    expect(DoodleDriftConfigSchema.safeParse({ teamCount: 1 }).success).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);

    expect(
      DoodleDriftConfigSchema.safeParse({ teamNames: ["A", "B", "C", "D"] }).success,
    ).toBe(true);
    expect(
      DoodleDriftConfigSchema.safeParse({ teamNames: ["A", "B", "C", "D", "E"] }).success,
    ).toBe(false);
    expect(DoodleDriftConfigSchema.safeParse({ teamNames: ["  "] }).success).toBe(false);
    expect(
      DoodleDriftConfigSchema.safeParse({ teamAssignments: { p1: 0, p2: "team-2" } })
        .success,
    ).toBe(true);
    expect(
      DoodleDriftConfigSchema.safeParse({ teamAssignments: { p1: 4 } }).success,
    ).toBe(false);
    expect(
      DoodleDriftConfigSchema.safeParse({ teamAssignments: { p1: -1 } }).success,
    ).toBe(false);
  });

  it("validates action payloads through DoodleDriftActionSchema", () => {
    expect(DoodleDriftActionSchema.safeParse({ type: "gm_start" }).success).toBe(true);
    expect(DoodleDriftActionSchema.safeParse({ type: "gm_advance_step" }).success).toBe(
      true,
    );
    expect(DoodleDriftActionSchema.safeParse({ type: "gm_rematch" }).success).toBe(true);

    expect(
      DoodleDriftActionSchema.safeParse({
        type: "submit_drawing",
        drawing: { strokes: [{ c: 2, w: 1, p: [0, 0, 50, 50] }] },
      }).success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({
        type: "submit_drawing",
        drawing: { strokes: [{ c: 2, w: 1, p: [0, 0, 50] }] },
      }).success,
    ).toBe(false);

    const trimmed = DoodleDriftActionSchema.safeParse({
      type: "submit_caption",
      caption: "  a caption  ",
    });
    expect(trimmed.success).toBe(true);
    if (trimmed.success && trimmed.data.type === "submit_caption") {
      expect(trimmed.data.caption).toBe("a caption");
    }
    expect(
      DoodleDriftActionSchema.safeParse({ type: "submit_caption", caption: "   " })
        .success,
    ).toBe(false);
    expect(
      DoodleDriftActionSchema.safeParse({
        type: "submit_caption",
        caption: "x".repeat(101),
      }).success,
    ).toBe(false);

    expect(
      DoodleDriftActionSchema.safeParse({ type: "submit_guess", choiceIndex: 2 }).success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({ type: "submit_guess", choiceIndex: 3 }).success,
    ).toBe(false);
    expect(
      DoodleDriftActionSchema.safeParse({ type: "submit_guess", choiceIndex: -1 }).success,
    ).toBe(false);

    expect(
      DoodleDriftActionSchema.safeParse({ type: "vote_favorite", chainId: "chain-1" })
        .success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({ type: "vote_favorite", chainId: "" }).success,
    ).toBe(false);

    expect(
      DoodleDriftActionSchema.safeParse({
        type: "gm_hide_entry",
        chainId: "chain-1",
        entryIndex: 5,
        hidden: true,
      }).success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({
        type: "gm_hide_entry",
        chainId: "chain-1",
        entryIndex: 6,
      }).success,
    ).toBe(false);
    expect(DoodleDriftActionSchema.safeParse({ type: "gm_dance" }).success).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Solo relay topology (3P and 4–12 players)                               */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · solo relay topology", () => {
  it("uses 3 steps (draw → interpret → identify) for a 3-player match with zero self-review", () => {
    const { state } = newGame({ participants: [modGm, p1, p2, p3] });
    expect(state.phase).toBe("briefing");
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);
    expect(state.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(state.chains).toHaveLength(3);

    for (const chain of state.chains) {
      expect(chain.assignments).toHaveLength(3);
      // Zero self-review: no player appears twice on the same chain.
      expect(new Set(chain.assignments).size).toBe(3);
      expect(chain.assignments[0]).toBe(chain.ownerId);
      for (let step = 1; step < chain.assignments.length; step += 1) {
        expect(chain.assignments[step]).not.toBe(chain.ownerId);
        expect(chain.assignments[step]).not.toBe(chain.assignments[step - 1]);
      }
    }
  });

  it("assigns every 3P player exactly one distinct chain per step", () => {
    const { state } = newGame({ participants: [modGm, p1, p2, p3] });
    const playersIds = ["p1", "p2", "p3"];

    for (let step = 0; step < state.relaySteps.length; step += 1) {
      const assigned = state.chains.map((chain) => chain.assignments[step]);
      expect([...assigned].sort()).toEqual([...playersIds].sort());
      expect(new Set(assigned).size).toBe(3);
    }

    for (const playerId of playersIds) {
      const chainIds = new Set<string>();
      for (let step = 0; step < state.relaySteps.length; step += 1) {
        const chain = assignedChain(state, step, playerId);
        chainIds.add(chain.chainId);
      }
      expect(chainIds.size).toBe(3);
    }
  });

  it("uses 4 steps (draw → interpret → redraw → identify) for 4, 6 and 12 player matches", () => {
    for (const count of [4, 6, 12]) {
      const players = playersDraft(count);
      const { state } = newGame({ participants: [modGm, ...players] });
      expect(state.relaySteps, `${count}P steps`).toEqual([
        "draw",
        "interpret",
        "redraw",
        "identify",
      ]);
      expect(state.playerOrder).toHaveLength(count);
      expect(state.chains).toHaveLength(count);

      for (let step = 0; step < 4; step += 1) {
        const assigned = state.chains.map((chain) => chain.assignments[step]);
        expect([...assigned].sort(), `${count}P step ${step} assignment`).toEqual(
          [...state.playerOrder].sort(),
        );
        expect(new Set(assigned).size).toBe(count);
      }

      for (const chain of state.chains) {
        expect(chain.assignments).toHaveLength(4);
        expect(new Set(chain.assignments).size).toBe(4);
        expect(chain.assignments[0]).toBe(chain.ownerId);
        for (let step = 1; step < 4; step += 1) {
          expect(chain.assignments[step]).not.toBe(chain.ownerId);
        }
      }

      for (const playerId of state.playerOrder) {
        const chainIds = new Set<string>();
        for (let step = 0; step < 4; step += 1) {
          chainIds.add(assignedChain(state, step, playerId).chainId);
        }
        expect(chainIds.size, `${count}P player ${playerId} chain variety`).toBe(4);
      }
    }
  });

  it("falls back to 2 steps (draw → identify) for a 2-player boundary match", () => {
    const { state } = newGame({ participants: [modGm, p1, p2] });
    expect(state.relaySteps).toEqual(["draw", "identify"]);
    expect(state.chains).toHaveLength(2);
    for (const chain of state.chains) {
      expect(chain.assignments).toHaveLength(2);
      expect(new Set(chain.assignments).size).toBe(2);
      expect(chain.assignments[0]).toBe(chain.ownerId);
    }
  });

  it("assigns unique prompts and valid 3-option guesses to every chain", () => {
    const players = playersDraft(12);
    const { state } = newGame({ participants: [modGm, ...players] });
    const promptIds = new Set(state.chains.map((chain) => chain.promptId));
    expect(promptIds.size).toBe(12);

    for (const chain of state.chains) {
      expect(chain.options).toHaveLength(3);
      expect(new Set(chain.options).size).toBe(3);
      expect(chain.options[chain.correctOptionIndex]).toBe(chain.originalPrompt);
      for (const option of chain.options) {
        expect(option.trim().length).toBeGreaterThan(0);
      }
      expect(chain.entries).toEqual([]);
      expect(chain.survived).toBe(false);
    }
  });

  it("exposes the briefing projection before the match starts", () => {
    const { state } = newGame({ participants: [modGm, p1, p2, p3] });
    const view = pView(state, p1);
    expect(view.phase).toBe("briefing");
    expect(view.paused).toBe(false);
    expect(view.mode).toBe("solo");
    expect(view.relaySteps).toEqual(["draw", "interpret", "identify"]);
    expect(view.currentStepIndex).toBe(-1);
    expect(view.totalSteps).toBe(3);
    expect(view.myTask).toBeNull();
    expect(view.premiere).toBeNull();
    expect(view.modPreviews).toBeNull();
    expect(view.activeTimerId).toBeNull();
    expect(view.myPlayerId).toBe("p1");
    expect(view.isSpectator).toBe(false);
    expect(view.players.map((player) => player.id)).toEqual(["p1", "p2", "p3"]);
    expect(view.players.map((player) => player.id)).not.toContain("gm");
    expect(view.teams).toEqual([]);
    expect(view.submittedCount).toBe(0);
    expect(view.expectedCount).toBe(0);
    expect(view.rematchNumber).toBe(0);
    expect(view.podiumRecaps).toEqual([]);
    expect(view.featuredChain).toBeNull();
    expect(view.awards).toEqual([]);
    expect(view.winnerIds).toEqual([]);
  });

  it("tolerates malformed config input by falling back cleanly", () => {
    const ctx = makeContext({ participants: [modGm, p1, p2, p3] });
    const created = doodleDriftServerModule.createInitialState(ctx, {
      mode: "nonsense",
      teamCount: 99,
    } as unknown as DoodleDriftConfig);
    expect(created.error).toBeUndefined();
    expect(created.state.config.mode).toBe("solo");
    expect(created.state.config.teamCount).toBe(2);
    expect(created.state.chains).toHaveLength(3);

    // Sanitizable config: bad teamAssignments value is dropped while good values survive.
    const created2 = doodleDriftServerModule.createInitialState(ctx, {
      mode: "teams",
      teamAssignments: { p1: 1, p2: true, p3: "team-1" },
    } as unknown as DoodleDriftConfig);
    expect(created2.error).toBeUndefined();
    expect(created2.state.config.mode).toBe("teams");
    expect(created2.state.config.teamAssignments).toEqual({ p1: 1, p3: "team-1" });
    expect(playerOf(created2.state, "p1").teamIndex).toBe(1);
    expect(playerOf(created2.state, "p3").teamIndex).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Full match progression & scoring                                        */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · full match flow & scoring", () => {
  it("advances briefing → draw → interpret → identify → premiere → podium for 3P", () => {
    const { ctx, state: briefing } = newGame({ participants: [modGm, p1, p2, p3] });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" });
    expect(started.state.phase).toBe("draw");
    expect(started.state.currentStepIndex).toBe(0);
    expect(started.state.stepStartedAt).toBe(1_000);
    expect(soundCues(started.effects)).toContain("turn_start");
    const startTimer = scheduledTimer(started.effects);
    expect(startTimer).toBeDefined();
    expect(startTimer?.timerId).toBe(DOODLEDRIFT_STEP_TIMER_ID);
    expect(startTimer?.durationMs).toBe(25_000);
    expect(startTimer?.label).toBe("Sketch it!");
    expect(effectsOfType(started.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
    ]);

    // Draw step
    let state = started.state;
    for (const player of [p1, p2, p3]) {
      const res = submitCurrentStep(state, ctx, [player]);
      state = res.state;
      if (player !== p3) {
        expect(state.phase).toBe("draw");
        expect(res.effects).toEqual([]);
      } else {
        expect(state.phase).toBe("interpret");
        expect(state.currentStepIndex).toBe(1);
        expect(scheduledTimer(res.effects)?.durationMs).toBe(14_000);
        expect(scheduledTimer(res.effects)?.label).toBe("Caption it!");
      }
    }
    for (const chain of state.chains) {
      expect(chain.entries).toHaveLength(1);
      expect(chain.entries[0]?.kind).toBe("draw");
      expect(chain.entries[0]?.timedOut).toBe(false);
      expect(chain.entries[0]?.authorId).toBe(chain.ownerId);
    }

    // Interpret step
    let res = submitCurrentStep(state, ctx, [p1, p2, p3]);
    state = res.state;
    expect(state.phase).toBe("identify");
    expect(state.currentStepIndex).toBe(2);
    expect(scheduledTimer(res.effects)?.durationMs).toBe(12_000);
    expect(scheduledTimer(res.effects)?.label).toBe("Spot the prompt!");
    for (const chain of state.chains) {
      expect(chain.entries).toHaveLength(2);
      expect(chain.entries[1]?.kind).toBe("interpret");
      expect(chain.entries[1]?.timedOut).toBe(false);
    }

    // Identify step (all correct)
    res = submitCurrentStep(state, ctx, [p1, p2, p3], { correct: true });
    state = res.state;
    expect(state.phase).toBe("premiere");
    expect(state.currentStepIndex).toBe(-1);
    expect(state.scored).toBe(true);
    expect(state.premiereChainIndex).toBe(0);
    expect(state.premiereRevealStep).toBe(0);
    expect(scheduledTimer(res.effects)?.timerId).toBe(DOODLEDRIFT_PREMIERE_TIMER_ID);
    expect(scheduledTimer(res.effects)?.durationMs).toBe(5_000);
    expect(state.chains.every((chain) => chain.entries.length === 3)).toBe(true);

    for (const chain of state.chains) {
      expect(chain.survived).toBe(true);
      expect(chain.entries).toHaveLength(3);
      expect(chain.entries[2]?.kind).toBe("identify");
      expect(chain.entries[2]?.guessCorrect).toBe(true);
    }

    // Premiere in the view
    let view = pView(state, p1);
    expect(view.phase).toBe("premiere");
    expect(view.myTask).toBeNull();
    expect(view.premiere).not.toBeNull();
    expect(view.activeTimerId).toBe(DOODLEDRIFT_PREMIERE_TIMER_ID);

    // Walk every beat to the podium
    const finished = runPremiereToPodium(state, ctx);
    state = finished.state;
    expect(state.phase).toBe("podium");
    expect(doodleDriftServerModule.isFinished(state)).toBe(true);
    expect(commitResults(finished.effects)).toHaveLength(1);
    expect(soundCues(finished.effects)).toContain("fanfare");
    expect(effectsOfType(finished.effects, "clear_all_timers")).toHaveLength(1);

    view = pView(state, p1);
    expect(view.phase).toBe("podium");
    expect(view.premiere).toBeNull();
    expect(view.activeTimerId).toBeNull();
    expect(view.podiumRecaps).toHaveLength(3);
    expect(view.featuredChain).not.toBeNull();
    expect(view.winnerIds).toEqual(["p1", "p2", "p3"]);
  });

  it("awards +2 to the identifier and +1 to each upstream contributor when a chain survives", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });

    // All three chains survive: chain-1 [p1,p2,p3], chain-2 [p2,p3,p1], chain-3 [p3,p1,p2].
    expect(chainOf(premiere, "chain-1").pointsAwarded).toEqual({ p3: 2, p1: 1, p2: 1 });
    expect(chainOf(premiere, "chain-2").pointsAwarded).toEqual({ p1: 2, p2: 1, p3: 1 });
    expect(chainOf(premiere, "chain-3").pointsAwarded).toEqual({ p2: 2, p3: 1, p1: 1 });

    for (const id of ["p1", "p2", "p3"]) {
      const player = playerOf(premiere, id);
      expect(player.score, `${id} score`).toBe(4);
      expect(player.correctGuesses, `${id} correct guesses`).toBe(1);
      expect(player.survivedCount, `${id} survived count`).toBe(3);
    }

    // Finishing to podium adds no extra points when no favorite votes exist.
    const finished = runPremiereToPodium(premiere, ctx);
    expect(playerOf(finished.state, "p1").score).toBe(4);
    expect(playerOf(finished.state, "p2").score).toBe(4);
    expect(playerOf(finished.state, "p3").score).toBe(4);
  });

  it("awards 0 points and marks the chain drifted when the identifier guesses wrong", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: false });

    for (const chain of premiere.chains) {
      expect(chain.survived).toBe(false);
      expect(chain.pointsAwarded).toEqual({});
      expect(chain.finalGuessText).not.toBeNull();
      expect(chain.finalGuessText).not.toBe(chain.originalPrompt);
      expect(chain.finalGuessText).toBe(
        chain.options[(chain.correctOptionIndex + 1) % 3],
      );
      const identifyEntry = chain.entries[2];
      expect(identifyEntry?.timedOut).toBe(false);
      expect(identifyEntry?.guessCorrect).toBe(false);
    }

    for (const id of ["p1", "p2", "p3"]) {
      const player = playerOf(premiere, id);
      expect(player.score).toBe(0);
      expect(player.correctGuesses).toBe(0);
      expect(player.survivedCount).toBe(0);
    }

    const finished = runPremiereToPodium(premiere, ctx);
    expect(finished.state.phase).toBe("podium");
    // All tied at 0 — every player is a co-winner.
    expect([...finished.state.winnerIds].sort()).toEqual(["p1", "p2", "p3"]);
    expect(awardByKey(finished.state.awards, "mind_reader")).toBeUndefined();
    expect(awardByKey(finished.state.awards, "chaos_agent")).toBeDefined();
  });

  it("scores mixed results exactly per chain (surviving chains only)", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    // Draw + interpret normally.
    let state = started;
    let res = submitCurrentStep(state, ctx, [p1, p2, p3]);
    state = res.state;
    expect(state.phase).toBe("interpret");
    res = submitCurrentStep(state, ctx, [p1, p2, p3]);
    state = res.state;
    expect(state.phase).toBe("identify");

    // Identify: p3 (chain-1) correct, p1 (chain-2) wrong, p2 (chain-3) correct.
    for (const player of [p1, p2, p3]) {
      const chain = assignedChain(state, 2, player.id);
      const correct = chain.chainId !== "chain-2";
      const choice = correct
        ? chain.correctOptionIndex
        : (chain.correctOptionIndex + 1) % 3;
      res = apply(state, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: choice,
      });
      state = res.state;
    }

    expect(state.phase).toBe("premiere");

    // chain-1 survived: p3 +2, p1 +1 (draw), p2 +1 (interpret)
    expect(chainOf(state, "chain-1").survived).toBe(true);
    expect(chainOf(state, "chain-1").pointsAwarded).toEqual({ p3: 2, p1: 1, p2: 1 });
    // chain-2 drifted: no points
    expect(chainOf(state, "chain-2").survived).toBe(false);
    expect(chainOf(state, "chain-2").pointsAwarded).toEqual({});
    // chain-3 survived: p2 +2, p3 +1 (draw), p1 +1 (interpret)
    expect(chainOf(state, "chain-3").survived).toBe(true);
    expect(chainOf(state, "chain-3").pointsAwarded).toEqual({ p2: 2, p3: 1, p1: 1 });

    expect(playerOf(state, "p1").score).toBe(2);
    expect(playerOf(state, "p2").score).toBe(3);
    expect(playerOf(state, "p3").score).toBe(3);
    expect(playerOf(state, "p1").correctGuesses).toBe(0);
    expect(playerOf(state, "p2").correctGuesses).toBe(1);
    expect(playerOf(state, "p3").correctGuesses).toBe(1);
    expect(playerOf(state, "p1").survivedCount).toBe(2);
    expect(playerOf(state, "p2").survivedCount).toBe(2);
    expect(playerOf(state, "p3").survivedCount).toBe(2);
  });

  it("runs a 4-player, 4-step relay through redraw and scores all four upstream contributors", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    expect(started.relaySteps).toEqual(["draw", "interpret", "redraw", "identify"]);

    let state = started;
    let res = submitCurrentStep(state, ctx, [p1, p2, p3, p4]);
    state = res.state;
    expect(state.phase).toBe("interpret");
    res = submitCurrentStep(state, ctx, [p1, p2, p3, p4]);
    state = res.state;
    expect(state.phase).toBe("redraw");
    expect(scheduledTimer(res.effects)?.durationMs).toBe(25_000); // redraw uses drawSeconds
    res = submitCurrentStep(state, ctx, [p1, p2, p3, p4]);
    state = res.state;
    expect(state.phase).toBe("identify");
    res = submitCurrentStep(state, ctx, [p1, p2, p3, p4], { correct: true });
    state = res.state;
    expect(state.phase).toBe("premiere");

    for (const chain of state.chains) {
      expect(chain.entries.map((entry) => entry.kind)).toEqual([
        "draw",
        "interpret",
        "redraw",
        "identify",
      ]);
      expect(chain.survived).toBe(true);
      const identifierId = chain.entries[3]?.authorId;
      expect(chain.identifierId).toBe(identifierId);
      expect(chain.pointsAwarded[required(identifierId, "identifier")]).toBe(2);
      for (let i = 0; i < 3; i += 1) {
        const authorId = chain.entries[i]?.authorId;
        expect(chain.pointsAwarded[required(authorId, "author")]).toBe(1);
      }
      expect(Object.values(chain.pointsAwarded)).toHaveLength(4);
    }

    // Each player identifies one chain (+2) and is upstream on the other three (+1×3).
    for (const id of ["p1", "p2", "p3", "p4"]) {
      expect(playerOf(state, id).score).toBe(5);
      expect(playerOf(state, id).correctGuesses).toBe(1);
      expect(playerOf(state, id).survivedCount).toBe(4);
    }

    const finished = runPremiereToPodium(state, ctx);
    expect(finished.state.phase).toBe("podium");
    expect(finished.state.winnerIds).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("does not award upstream survival points to a hidden entry", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    // During draw, p1 submits chain-1's drawing, then GM hides that submission.
    const p1Drawing = drawingFor(seedFor("p1", 0));
    let state = apply(started, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 0,
    }).state;
    expect(state.stepSubmissions["chain-1"]?.hiddenByMod).toBe(true);

    // Complete the rest of the relay with correct guesses.
    state = submitCurrentStep(state, ctx, [p2, p3]).state;
    expect(state.phase).toBe("interpret");
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state;
    state = submitCurrentStep(state, ctx, [p1, p2, p3], { correct: true }).state;
    expect(state.phase).toBe("premiere");

    // chain-1 draw entry preserved the hidden flag from the submission.
    const hiddenDraw = entryOf(state, "chain-1", 0);
    expect(hiddenDraw.hiddenByMod).toBe(true);
    expect(hiddenDraw.timedOut).toBe(false);

    // chain-1 survived: identifier p3 +2, interpret p2 +1, hidden draw p1 gets nothing.
    expect(chainOf(state, "chain-1").pointsAwarded).toEqual({ p3: 2, p2: 1 });
    // Other chains still award p1 (identify on chain-2, interpret on chain-3).
    expect(chainOf(state, "chain-2").pointsAwarded).toEqual({ p1: 2, p2: 1, p3: 1 });
    expect(chainOf(state, "chain-3").pointsAwarded).toEqual({ p2: 2, p3: 1, p1: 1 });
    // p1: +2 (chain-2 identify) + 1 (chain-3 interpret) = 3 (missed only chain-1's +1).
    expect(playerOf(state, "p1").score).toBe(3);
    expect(playerOf(state, "p2").score).toBe(4);
    expect(playerOf(state, "p3").score).toBe(4);
  });

  it("does not award upstream survival points to a timed-out entry", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    // p2 and p3 submit draws, p1 never does — timer expiry finalizes with a timed-out draw.
    let state = submitCurrentStep(started, ctx, [p2, p3]).state;
    expect(state.phase).toBe("draw");
    state = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID).state;
    expect(state.phase).toBe("interpret");
    expect(entryOf(state, "chain-1", 0).timedOut).toBe(true);
    expect(entryOf(state, "chain-1", 0).drawing).toEqual({ strokes: [] });

    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state;
    state = submitCurrentStep(state, ctx, [p1, p2, p3], { correct: true }).state;
    expect(state.phase).toBe("premiere");

    // chain-1: identifier p3 +2, interpret p2 +1, timed-out draw p1 gets nothing.
    expect(chainOf(state, "chain-1").pointsAwarded).toEqual({ p3: 2, p2: 1 });
    expect(playerOf(state, "p1").survivedCount).toBe(2);
  });

  it("reveals premiere beats in order and never projects more than one chain at a time", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4, correct: true });
    const chain1 = chainOf(premiere, "chain-1");
    const chain2Prompt = chainOf(premiere, "chain-2").originalPrompt;
    const interpretAuthor = required(chain1.entries[1]?.authorId, "interpret author");
    const redrawAuthor = required(chain1.entries[2]?.authorId, "redraw author");
    const interpretCaption = required(chain1.entries[1]?.caption, "interpret caption");
    const redrawDrawing = required(chain1.entries[2]?.drawing, "redraw drawing");
    const drawDrawing = required(chain1.entries[0]?.drawing, "draw drawing");

    let state = premiere;
    // Beat 0: original prompt only.
    let view = stageView(state);
    expect(view.premiere).not.toBeNull();
    expect(view.premiere?.chainId).toBe("chain-1");
    expect(view.premiere?.chainNumber).toBe(1);
    expect(view.premiere?.totalChains).toBe(4);
    expect(view.premiere?.originalPrompt).toBe(chain1.originalPrompt);
    expect(view.premiere?.entries).toEqual([]);
    expect(view.premiere?.revealedBeat).toBe(0);
    expect(view.premiere?.totalBeats).toBe(5);
    expect(view.premiere?.survived).toBe(false);
    expect(view.premiere?.finalGuessText).toBeNull();
    expect(view.premiere?.identifierId).toBeNull();
    expect(view.premiere?.identifierName).toBeNull();
    expect(view.premiere?.pointsAwarded).toEqual({});
    expect(viewJson(view)).not.toContain(chain2Prompt);

    // Beat 1: draw entry appears.
    state = nextBeat(state, ctx).state;
    view = stageView(state);
    expect(view.premiere?.revealedBeat).toBe(1);
    expect(view.premiere?.entries.map((entry) => entry.kind)).toEqual(["draw"]);
    expect(view.premiere?.entries[0]?.drawing).toEqual(drawDrawing);
    expect(viewJson(view)).not.toContain(interpretCaption);
    expect(containsStrokes(viewJson(view), redrawDrawing)).toBe(false);
    expect(view.premiere?.survived).toBe(false);
    expect(view.premiere?.finalGuessText).toBeNull();
    expect(view.premiere?.pointsAwarded).toEqual({});

    // Beat 2: interpret caption appears, redraw drawing still hidden.
    state = nextBeat(state, ctx).state;
    view = stageView(state);
    expect(view.premiere?.revealedBeat).toBe(2);
    expect(view.premiere?.entries.map((entry) => entry.kind)).toEqual([
      "draw",
      "interpret",
    ]);
    expect(view.premiere?.entries[1]?.caption).toBe(interpretCaption);
    expect(view.premiere?.entries[1]?.authorId).toBe(interpretAuthor);
    expect(viewJson(view)).toContain(interpretCaption);
    expect(containsStrokes(viewJson(view), redrawDrawing)).toBe(false);
    expect(view.premiere?.survived).toBe(false);
    expect(view.premiere?.finalGuessText).toBeNull();
    expect(view.premiere?.pointsAwarded).toEqual({});

    // Beat 3: redraw drawing appears, identify + verdict still hidden.
    state = nextBeat(state, ctx).state;
    view = stageView(state);
    expect(view.premiere?.revealedBeat).toBe(3);
    expect(view.premiere?.entries.map((entry) => entry.kind)).toEqual([
      "draw",
      "interpret",
      "redraw",
    ]);
    expect(view.premiere?.entries[2]?.drawing).toEqual(redrawDrawing);
    expect(view.premiere?.entries[2]?.authorId).toBe(redrawAuthor);
    expect(containsStrokes(viewJson(view), redrawDrawing)).toBe(true);
    expect(view.premiere?.survived).toBe(false);
    expect(view.premiere?.finalGuessText).toBeNull();
    expect(view.premiere?.identifierId).toBeNull();
    expect(view.premiere?.pointsAwarded).toEqual({});
    for (const entry of view.premiere?.entries ?? []) {
      expect(entry.kind).not.toBe("identify");
      expect("guessCorrect" in entry).toBe(false);
    }
    expect(view.premiere?.entries).toHaveLength(3);

    // Beat 4 (final): identify entry + verdict all appear.
    state = nextBeat(state, ctx).state;
    view = stageView(state);
    expect(view.premiere?.revealedBeat).toBe(4);
    expect(view.premiere?.entries.map((entry) => entry.kind)).toEqual([
      "draw",
      "interpret",
      "redraw",
      "identify",
    ]);
    expect(view.premiere?.entries).toHaveLength(4);
    const identifyView = view.premiere?.entries[3];
    expect(identifyView?.guessText).toBe(chain1.originalPrompt);
    expect(identifyView?.guessCorrect).toBe(true);
    expect(view.premiere?.survived).toBe(true);
    expect(view.premiere?.identifierId).toBe(identifyView?.authorId);
    expect(view.premiere?.finalGuessText).toBe(chain1.originalPrompt);
    expect(view.premiere?.pointsAwarded).toEqual(chain1.pointsAwarded);
    expect(Object.keys(view.premiere?.pointsAwarded ?? {})).toHaveLength(4);
    // Only one chain projected at a time.
    expect(viewJson(view)).not.toContain(chain2Prompt);

    // Beat 5: moves to chain 2 with revealedBeat reset.
    state = nextBeat(state, ctx).state;
    view = stageView(state);
    expect(view.premiere?.chainId).toBe("chain-2");
    expect(view.premiere?.chainNumber).toBe(2);
    expect(view.premiere?.revealedBeat).toBe(0);
    expect(view.premiere?.entries).toEqual([]);
    expect(viewJson(view)).not.toContain(chain1.originalPrompt);
    expect(viewJson(view)).toContain(chain2Prompt);
  });

  it("keeps drifted-chain verdicts hidden until the final beat", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: false });
    const chain1 = chainOf(premiere, "chain-1");
    const wrongGuess = required(chain1.finalGuessText, "wrong guess text");
    expect(wrongGuess).not.toBe(chain1.originalPrompt);

    // Advance only one beat (draw): finalGuessText must remain null.
    let state = nextBeat(premiere, ctx).state;
    let view = pView(state, p1);
    expect(view.premiere?.revealedBeat).toBe(1);
    expect(view.premiere?.finalGuessText).toBeNull();
    expect(view.premiere?.survived).toBe(false);

    // Advance through beats 2 and 3 (final): wrong guess + false verdict now visible.
    state = nextBeat(state, ctx).state;
    state = nextBeat(state, ctx).state;
    view = pView(state, p1);
    expect(view.premiere?.revealedBeat).toBe(3);
    expect(view.premiere?.survived).toBe(false);
    expect(view.premiere?.finalGuessText).toBe(wrongGuess);
    expect(view.premiere?.pointsAwarded).toEqual({});
    expect(view.premiere?.identifierId).not.toBeNull();
    expect(view.premiere?.entries[2]?.guessCorrect).toBe(false);
    expect(view.premiere?.entries[2]?.guessText).toBe(wrongGuess);
  });

  it("computes awards and final results once the podium is reached", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4 });
    // Before premiere completion, awards are empty.
    expect(premiere.awards).toEqual([]);
    expect(premiere.winnerIds).toEqual([]);

    const finished = runPremiereToPodium(premiere, ctx);
    const state = finished.state;
    expect(state.phase).toBe("podium");

    const awardKeys = state.awards.map((award) => award.key);
    expect(awardKeys).toContain("mind_reader");
    expect(awardKeys).toContain("speed_sketcher");
    expect(state.awards.length).toBeLessThanOrEqual(4);
    expect(new Set(awardKeys).size).toBe(state.awards.length);

    const commits = commitResults(finished.effects);
    expect(commits).toHaveLength(1);
    const result = commits[0]?.result as GameFinalResult;
    expect(result.gameId).toBe("doodledrift");
    expect(result.standings).toHaveLength(4);
    expect(result.standings?.every((row) => row.rank === 1)).toBe(true);
    expect(result.standings?.every((row) => row.rawScore === 5)).toBe(true);
    expect(result.summary).toContain("Doodle Drift crown with 5 pts");
    expect(result.highlights?.some((row) => row.label === "Chains survived")).toBe(true);
    expect(result.highlights?.some((row) => row.label === "Mind Reader")).toBe(true);
    expect(result.highlights?.find((row) => row.label === "Chains survived")?.value).toBe(
      "4 / 4",
    );

    const view = pView(state, p1);
    expect(view.awards).toHaveLength(state.awards.length);
    expect(view.podiumRecaps).toHaveLength(4);
    for (const recap of view.podiumRecaps) {
      expect(recap.survived).toBe(true);
      expect(recap.firstCaption).not.toBeNull();
      expect(recap.contributorNames).toHaveLength(4);
    }
  });

  it("marks the match finished only on the podium and exposes phase-aware leaderboards", () => {
    const { ctx, state: briefing } = newGame({ participants: [modGm, p1, p2, p3] });
    expect(doodleDriftServerModule.isFinished(briefing)).toBe(false);
    const briefingBoard = doodleDriftServerModule.getLeaderboard(briefing);
    expect(briefingBoard?.title).toBe("Doodle Drift Standings");
    expect(briefingBoard?.subtitle).toBe("Waiting to start");
    expect(briefingBoard?.unit).toBe("pts");
    expect(briefingBoard?.mode).toBe("individual");
    expect(briefingBoard?.entries).toHaveLength(3);
    expect(briefingBoard?.entries[0]?.badge).toBe("0 survived · 0 exact");

    let state = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    expect(doodleDriftServerModule.isFinished(state)).toBe(false);
    const drawBoard = doodleDriftServerModule.getLeaderboard(state);
    expect(drawBoard?.subtitle).toBe("Step 1 of 3");

    const relayed = playRelay(state, ctx, [p1, p2, p3], { correct: true });
    state = relayed.state;
    expect(state.phase).toBe("premiere");
    expect(doodleDriftServerModule.isFinished(state)).toBe(false);
    const premiereBoard = doodleDriftServerModule.getLeaderboard(state);
    expect(premiereBoard?.subtitle).toBe("Premiere");

    const finished = runPremiereToPodium(state, ctx);
    state = finished.state;
    expect(doodleDriftServerModule.isFinished(state)).toBe(true);
    const podiumBoard = doodleDriftServerModule.getLeaderboard(state);
    expect(podiumBoard?.subtitle).toBe("Final results");
    expect(podiumBoard?.entries).toHaveLength(3);
    for (const row of podiumBoard?.entries ?? []) {
      expect(row.score).toBe(4);
      expect(row.rank).toBe(1);
      expect(row.badge).toBe("3 survived · 1 exact");
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Squad / team mode & normalization                                       */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · squad (team) mode", () => {
  it("routes 2v2 chains within squads over 2 steps (draw → identify)", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });
    expect(state.relaySteps).toEqual(["draw", "identify"]);
    expect(state.teams).toHaveLength(2);
    expect(state.teams[0]?.name).toBe("Sharks");
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p2"]);
    expect(state.teams[1]?.name).toBe("Eagles");
    expect(state.teams[1]?.memberIds).toEqual(["p3", "p4"]);
    expect(playerOf(state, "p1").teamIndex).toBe(0);
    expect(playerOf(state, "p2").teamIndex).toBe(0);
    expect(playerOf(state, "p3").teamIndex).toBe(1);
    expect(playerOf(state, "p4").teamIndex).toBe(1);

    expect(state.chains).toHaveLength(4);
    for (const chain of state.chains) {
      const owner = playerOf(state, chain.ownerId);
      expect(chain.teamIndex).toBe(owner.teamIndex);
      expect(chain.assignments).toHaveLength(2);
      expect(chain.assignments[0]).toBe(chain.ownerId);
      expect(chain.assignments[1]).not.toBe(chain.ownerId);
      // Every assignment stays inside the owner's squad.
      const squad = state.teams[owner.teamIndex ?? 0]?.memberIds ?? [];
      for (const assignee of chain.assignments) {
        expect(squad).toContain(assignee);
      }
    }

    // Each player gets one chain per step and the two chains differ.
    for (const id of ["p1", "p2", "p3", "p4"]) {
      const first = assignedChain(state, 0, id).chainId;
      const second = assignedChain(state, 1, id).chainId;
      expect(first).not.toBe(second);
      expect(playerOf(state, id).teamIndex).not.toBeNull();
    }

    const view = pView(state, p1);
    expect(view.teams).toHaveLength(2);
    const sharks = required(
      view.teams.find((team) => team.name === "Sharks"),
      "missing Sharks standing",
    );
    const eagles = required(
      view.teams.find((team) => team.name === "Eagles"),
      "missing Eagles standing",
    );
    expect(sharks.colorHex).toBe(TEAM_PRESETS[0]?.hex);
    expect(eagles.colorHex).toBe(TEAM_PRESETS[1]?.hex);
    expect(sharks.memberIds).toEqual(["p1", "p2"]);
    expect(eagles.memberIds).toEqual(["p3", "p4"]);
    expect(sharks.chainsTotal).toBe(2);
    expect(eagles.chainsTotal).toBe(2);
    expect(sharks.chainsRecovered).toBe(0);
    expect(eagles.chainsRecovered).toBe(0);
    expect(view.players.every((player) => player.teamIndex !== null)).toBe(true);
  });

  it("runs 3v3 squads over 3 steps with in-squad routing", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3, p4, p5, p6],
      config: {
        mode: "teams",
        teamCount: 2,
        teamAssignments: {
          p1: 0,
          p2: 0,
          p3: 0,
          p4: 1,
          p5: 1,
          p6: 1,
        },
      },
    });
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);
    expect(state.chains).toHaveLength(6);
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p2", "p3"]);
    expect(state.teams[1]?.memberIds).toEqual(["p4", "p5", "p6"]);

    for (const chain of state.chains) {
      const owner = playerOf(state, chain.ownerId);
      const squad = state.teams[owner.teamIndex ?? 0]?.memberIds ?? [];
      expect(chain.assignments).toHaveLength(3);
      expect(new Set(chain.assignments).size).toBe(3);
      expect([...chain.assignments].sort()).toEqual([...squad].sort());
      expect(chain.assignments[0]).toBe(chain.ownerId);
      expect(chain.teamIndex).toBe(owner.teamIndex);
    }

    for (const id of ["p1", "p2", "p3", "p4", "p5", "p6"]) {
      const chainIds = new Set<string>();
      for (let step = 0; step < 3; step += 1) {
        chainIds.add(assignedChain(state, step, id).chainId);
      }
      expect(chainIds.size).toBe(3);
    }
  });

  it("runs 4v4 squads over all 4 steps with in-squad routing", () => {
    const { state } = newGame({
      participants: [modGm, ...playersDraft(8)],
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
      },
    });
    expect(state.relaySteps).toEqual(["draw", "interpret", "redraw", "identify"]);
    expect(state.chains).toHaveLength(8);

    for (const chain of state.chains) {
      const owner = playerOf(state, chain.ownerId);
      const squad = state.teams[owner.teamIndex ?? 0]?.memberIds ?? [];
      expect(chain.assignments).toHaveLength(4);
      expect(new Set(chain.assignments).size).toBe(4);
      expect([...chain.assignments].sort()).toEqual([...squad].sort());
      expect(chain.teamIndex).toBe(owner.teamIndex);
    }
    for (const id of ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]) {
      const chainIds = new Set<string>();
      for (let step = 0; step < 4; step += 1) {
        chainIds.add(assignedChain(state, step, id).chainId);
      }
      expect(chainIds.size).toBe(4);
    }
  });

  it("routes uneven 3v4 squads over 3 steps with one task per player per step", () => {
    const { state } = newGame({
      participants: [modGm, ...playersDraft(7)],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: {
          p1: "Sharks",
          p2: "Sharks",
          p3: "Sharks",
          p4: "Eagles",
          p5: "Eagles",
          p6: "Eagles",
          p7: "Eagles",
        },
      },
    });
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);
    expect(state.chains).toHaveLength(7);

    const sharks = ["p1", "p2", "p3"];
    const eagles = ["p4", "p5", "p6", "p7"];

    // Every step assigns each player exactly one chain, and every assignment stays in-squad.
    for (let step = 0; step < 3; step += 1) {
      const assigned = state.chains.map((chain) => chain.assignments[step]);
      expect([...assigned].sort()).toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
      expect(new Set(assigned).size).toBe(7);
    }
    for (const chain of state.chains) {
      const owner = playerOf(state, chain.ownerId);
      const squad = owner.teamIndex === 0 ? sharks : eagles;
      for (const assignee of chain.assignments) {
        expect(squad).toContain(assignee);
      }
      expect(chain.assignments[0]).toBe(chain.ownerId);
    }

    // Both squads cycle members through 3 distinct chains.
    for (const id of [...sharks, ...eagles]) {
      const chainIds = new Set<string>();
      for (let step = 0; step < 3; step += 1) {
        chainIds.add(assignedChain(state, step, id).chainId);
      }
      expect(chainIds.size).toBe(3);
    }
  });

  it("normalizes uneven squad raw points by minSquadSize / squadSize", () => {
    const { state } = newGame({
      participants: [modGm, ...playersDraft(7)],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: {
          p1: "Sharks",
          p2: "Sharks",
          p3: "Sharks",
          p4: "Eagles",
          p5: "Eagles",
          p6: "Eagles",
          p7: "Eagles",
        },
      },
    });

    // Direct scoring scenario: Sharks (3 members) raw 9 → 9; Eagles (4 members) raw 20 → 15.
    const scoredPlayers = {
      ...state.players,
      p1: { ...playerOf(state, "p1"), score: 3 },
      p2: { ...playerOf(state, "p2"), score: 3 },
      p3: { ...playerOf(state, "p3"), score: 3 },
      p4: { ...playerOf(state, "p4"), score: 5 },
      p5: { ...playerOf(state, "p5"), score: 5 },
      p6: { ...playerOf(state, "p6"), score: 5 },
      p7: { ...playerOf(state, "p7"), score: 5 },
    };
    const patched: DoodleDriftState = { ...state, players: scoredPlayers };
    const view = pView(patched, p1);
    const sharks = required(
      view.teams.find((team) => team.name === "Sharks"),
      "missing Sharks standing",
    );
    const eagles = required(
      view.teams.find((team) => team.name === "Eagles"),
      "missing Eagles standing",
    );
    expect(sharks.rawPoints).toBe(9);
    expect(sharks.score).toBe(9); // 9 * (3 / 3)
    expect(eagles.rawPoints).toBe(20);
    expect(eagles.score).toBe(15); // round(20 * 3 / 4)
    expect(view.teams.map((team) => team.name)).toEqual(["Eagles", "Sharks"]);

    // Equal raw totals normalize downward for the larger squad.
    const tiePlayers = {
      ...state.players,
      p1: { ...playerOf(state, "p1"), score: 4 },
      p2: { ...playerOf(state, "p2"), score: 4 },
      p3: { ...playerOf(state, "p3"), score: 4 },
      p4: { ...playerOf(state, "p4"), score: 3 },
      p5: { ...playerOf(state, "p5"), score: 3 },
      p6: { ...playerOf(state, "p6"), score: 3 },
      p7: { ...playerOf(state, "p7"), score: 3 },
    };
    const tieView = pView({ ...state, players: tiePlayers }, p1);
    const tieSharks = required(
      tieView.teams.find((team) => team.name === "Sharks"),
      "missing Sharks standing",
    );
    const tieEagles = required(
      tieView.teams.find((team) => team.name === "Eagles"),
      "missing Eagles standing",
    );
    expect(tieSharks.rawPoints).toBe(12);
    expect(tieSharks.score).toBe(12);
    expect(tieEagles.rawPoints).toBe(12);
    expect(tieEagles.score).toBe(9); // round(12 * 3 / 4)
  });

  it("normalizes a full 3v4 match end-to-end (both teams finish on 12 normalized pts)", () => {
    const { ctx, state: briefing } = newGame({
      participants: [modGm, ...playersDraft(7)],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: {
          p1: "Sharks",
          p2: "Sharks",
          p3: "Sharks",
          p4: "Eagles",
          p5: "Eagles",
          p6: "Eagles",
          p7: "Eagles",
        },
      },
    });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(started, ctx, playersDraft(7), { correct: true });
    expect(relayed.state.phase).toBe("premiere");

    // Per-player scores are 4 for everyone (each chain is worth 2 + 1 + 1 = 4).
    for (const id of ["p1", "p2", "p3", "p4", "p5", "p6", "p7"]) {
      expect(playerOf(relayed.state, id).score, `${id} score`).toBe(4);
    }

    const finished = runPremiereToPodium(relayed.state, ctx);
    const state = finished.state;
    expect(state.phase).toBe("podium");

    const view = pView(state, p1);
    const sharks = required(
      view.teams.find((team) => team.name === "Sharks"),
      "missing Sharks standing",
    );
    const eagles = required(
      view.teams.find((team) => team.name === "Eagles"),
      "missing Eagles standing",
    );
    expect(sharks.rawPoints).toBe(12); // 3 members × 4
    expect(sharks.score).toBe(12);
    expect(eagles.rawPoints).toBe(16); // 4 members × 4
    expect(eagles.score).toBe(12); // round(16 × 3 / 4)
    expect(sharks.chainsTotal).toBe(3);
    expect(sharks.chainsRecovered).toBe(3);
    expect(eagles.chainsTotal).toBe(4);
    expect(eagles.chainsRecovered).toBe(4);

    const commits = commitResults(finished.effects);
    expect(commits).toHaveLength(1);
    const result = required(commits[0], "missing commit result").result;
    expect(result.summary).toBe("Eagles take the Doodle Drift crown with 12 pts!");
    expect(result.standings).toHaveLength(7);
    // Ranked tie breaks on playerOrder: p1 (Sharks) first, p4 (Eagles) carries the Eagles team.
    expect(result.standings?.[0]?.teamId).toBe(TEAM_PRESETS[0]?.id);
    const p4Standing = result.standings?.find((row) => row.participantId === "p4");
    expect(p4Standing?.teamId).toBe(TEAM_PRESETS[1]?.id);
    expect(p4Standing?.teamName).toBe("Eagles");
    // Normalized tie → raw points tie-break favours the 4-member Eagles squad.
    expect(view.winningTeamIndex).toBe(1);
    expect([...view.winnerIds].sort()).toEqual(["p4", "p5", "p6", "p7"]);
  });

  it("honors custom teamNames and teamAssignments across slot formats", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "team-2", p2: "Sharks" },
      },
    });
    // "team-2" → slot 1; "Sharks" → slot 0; remaining players balanced into smallest squad.
    expect(state.teams[0]?.name).toBe("Sharks");
    expect(state.teams[0]?.memberIds).toEqual(["p2", "p3"]);
    expect(state.teams[1]?.name).toBe("Eagles");
    expect(state.teams[1]?.memberIds).toEqual(["p1", "p4"]);
    expect(state.teams[0]?.colorHex).toBe(TEAM_PRESETS[0]?.hex);
    expect(state.teams[1]?.colorHex).toBe(TEAM_PRESETS[1]?.hex);
    expect(state.teams[0]?.teamId).toBe(TEAM_PRESETS[0]?.id);
    expect(state.teams[1]?.teamId).toBe(TEAM_PRESETS[1]?.id);

    // Preset ids, preset names, numeric slots and invalid values.
    const second = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamAssignments: {
          p1: TEAM_PRESETS[1].id,
          p2: TEAM_PRESETS[0].name,
          p3: "not-a-team",
          p4: 2,
        },
      },
    }).state;
    expect(second.teams[0]?.name).toBe(TEAM_PRESETS[0].name);
    expect(second.teams[1]?.name).toBe(TEAM_PRESETS[1].name);
    expect(second.teams[1]?.memberIds).toContain("p1");
    // Invalid/unassignable refs are ignored and balanced into the smallest squad.
    expect(second.teams[0]?.memberIds).toContain("p2");
    expect(second.teams[0]?.memberIds).toContain("p3");
    expect(second.teams[1]?.memberIds).toContain("p4");

    // Room-team style string slot numbers ("0"/"1") are honored too.
    const third = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamAssignments: { p1: "1", p2: "0", p3: "team-1", p4: "team-2" },
      },
    }).state;
    expect(third.teams[0]?.memberIds).toEqual(["p2", "p3"]);
    expect(third.teams[1]?.memberIds).toEqual(["p1", "p4"]);
  });

  it("balances unassigned players automatically and supports 3–4 squads with preset fallback names", () => {
    // Default assignment alternates across the smallest squad.
    const balanced = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: { mode: "teams", teamCount: 2 },
    }).state;
    expect(balanced.teams[0]?.memberIds).toEqual(["p1", "p3"]);
    expect(balanced.teams[1]?.memberIds).toEqual(["p2", "p4"]);
    expect(balanced.teams[0]?.name).toBe(DOODLEDRIFT_DEFAULT_TEAM_NAMES[0]);
    expect(balanced.teams[1]?.name).toBe(DOODLEDRIFT_DEFAULT_TEAM_NAMES[1]);

    // Three squads with only two custom names: third falls back to the preset name.
    const three = newGame({
      participants: [modGm, ...playersDraft(6)],
      config: {
        mode: "teams",
        teamCount: 3,
        teamNames: ["Red", "Blue"],
      },
    }).state;
    expect(three.teams).toHaveLength(3);
    expect(three.teams.map((team) => team.name)).toEqual([
      "Red",
      "Blue",
      TEAM_PRESETS[2]?.name,
    ]);
    expect(three.teams.map((team) => team.memberIds.length)).toEqual([2, 2, 2]);
    // 2v2v2 squads → minimum squad size is 2, so the relay is draw → identify.
    expect(three.relaySteps).toEqual(["draw", "identify"]);

    // Four squads fully customised.
    const four = newGame({
      participants: [modGm, ...playersDraft(8)],
      config: {
        mode: "teams",
        teamCount: 4,
        teamNames: ["North", "South", "East", "West"],
      },
    }).state;
    expect(four.teams).toHaveLength(4);
    expect(four.teams.map((team) => team.name)).toEqual([
      "North",
      "South",
      "East",
      "West",
    ]);
    expect(four.teams.every((team) => team.memberIds.length === 2)).toBe(true);
    expect(four.relaySteps).toEqual(["draw", "identify"]);
  });

  it("falls back to global cyclic routing when a squad has fewer than 2 members", () => {
    const { state } = newGame({
      participants: [modGm, p1, p2, p3],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Duo", "Solo"],
        teamAssignments: { p1: "Duo", p2: "Duo", p3: "Solo" },
      },
    });
    expect(state.teams[0]?.memberIds).toEqual(["p1", "p2"]);
    expect(state.teams[1]?.memberIds).toEqual(["p3"]);
    // min squad size 1 < 2 → squad routing is disabled; global 3P rotation kicks in.
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);
    const p3Chain = chainOwnedBy(state, "p3");
    expect(p3Chain.assignments).toEqual(["p3", "p1", "p2"]);
    expect(p3Chain.teamIndex).toBe(1);
    const p1Chain = chainOwnedBy(state, "p1");
    expect(p1Chain.assignments).toEqual(["p1", "p2", "p3"]);
    expect(p1Chain.teamIndex).toBe(0);
  });

  it("exposes team standings and rewards the winning squad on the podium", () => {
    const { ctx, state: briefing } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(started, ctx, [p1, p2, p3, p4], { correct: true });
    expect(relayed.state.phase).toBe("premiere");

    // 2v2 all correct: each chain pays 2 + 1 = 3 → each player 3, each squad 6 raw.
    for (const id of ["p1", "p2", "p3", "p4"]) {
      expect(playerOf(relayed.state, id).score).toBe(3);
    }

    const finished = runPremiereToPodium(relayed.state, ctx);
    const state = finished.state;
    expect(state.phase).toBe("podium");

    const view = pView(state, p1);
    const sharks = required(
      view.teams.find((team) => team.name === "Sharks"),
      "missing Sharks standing",
    );
    const eagles = required(
      view.teams.find((team) => team.name === "Eagles"),
      "missing Eagles standing",
    );
    expect(sharks.rawPoints).toBe(6);
    expect(sharks.score).toBe(6);
    expect(eagles.rawPoints).toBe(6);
    expect(eagles.score).toBe(6);
    // Tie on score & raw → co-champions, all tied members are winners.
    expect(view.winningTeamIndex).toBeNull();
    expect([...view.winnerIds].sort()).toEqual(["p1", "p2", "p3", "p4"]);

    const commits = commitResults(finished.effects);
    expect(commits).toHaveLength(1);
    const result = required(commits[0], "missing commit result").result;
    expect(result.summary).toBe(
      "Sharks & Eagles share the Doodle Drift crown with 6 pts!",
    );
    expect(result.highlights?.[0]).toEqual({
      label: "Winning squad",
      value: "Sharks · 6 pts",
    });
    for (const participantId of ["p1", "p2", "p3", "p4"]) {
      const row = required(
        result.standings?.find((entry) => entry.participantId === participantId),
        `missing standing for ${participantId}`,
      );
      const isShark = participantId === "p1" || participantId === "p2";
      expect(row.teamName).toBe(isShark ? "Sharks" : "Eagles");
      expect(row.teamId).toBe(isShark ? TEAM_PRESETS[0]?.id : TEAM_PRESETS[1]?.id);
    }

    const board = doodleDriftServerModule.getLeaderboard(state);
    expect(board?.entries.every((entry) => entry.teamName !== undefined)).toBe(true);
    expect(board?.entries[0]?.teamColor).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Strict secret-safe projections                                          */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · secret-safe projections during relay steps", () => {
  it("shows a regular player only their own myTask and never other prompts, drawings or captions", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = started;

    // Draw step: p1 submits, others haven't.
    const p1Chain = assignedChain(state, 0, "p1");
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;

    const p1DrawView = pView(state, p1);
    expect(p1DrawView.myTask).not.toBeNull();
    expect(p1DrawView.myTask?.kind).toBe("draw");
    if (p1DrawView.myTask?.kind === "draw") {
      expect(p1DrawView.myTask.chainId).toBe(p1Chain.chainId);
      expect(p1DrawView.myTask.prompt).toBe(p1Chain.originalPrompt);
      expect(p1DrawView.myTask.stepNumber).toBe(1);
      expect(p1DrawView.myTask.totalSteps).toBe(4);
      expect(p1DrawView.myTask.submitted).toBe(true);
      expect(p1DrawView.myTask.submittedDrawing).toEqual(p1Drawing);
      if (p1Chain.tag !== undefined) {
        expect(p1DrawView.myTask.tag).toBe(p1Chain.tag);
      }
    }
    expect(p1DrawView.premiere).toBeNull();
    expect(p1DrawView.modPreviews).toBeNull();

    const p2DrawView = pView(state, p2);
    expect(p2DrawView.myTask?.kind).toBe("draw");
    if (p2DrawView.myTask?.kind === "draw") {
      expect(p2DrawView.myTask.submitted).toBe(false);
      expect(p2DrawView.myTask.submittedDrawing).toBeNull();
    }
    expect(p2DrawView.modPreviews).toBeNull();
    const p2Json = viewJson(p2DrawView);
    const p2ChainId = assignedChain(state, 0, "p2").chainId;
    expect(p2Json).toContain(assignedChain(state, 0, "p2").originalPrompt);
    for (const chain of state.chains) {
      if (chain.chainId === p2ChainId) continue;
      expect(p2Json).not.toContain(chain.originalPrompt);
    }
    expect(containsStrokes(p2Json, p1Drawing)).toBe(false);
    expect(p2Json).not.toContain(p1Chain.chainId);

    // Interpret step: all players have drawn; p1 is interpreting another chain.
    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("interpret");
    const p1InterpretChain = assignedChain(state, 1, "p1");
    const expectedSourceDrawing = required(
      p1InterpretChain.entries[0]?.drawing,
      "missing draw entry",
    );
    const p1InterpretView = pView(state, p1);
    expect(p1InterpretView.myTask?.kind).toBe("interpret");
    if (p1InterpretView.myTask?.kind === "interpret") {
      expect(p1InterpretView.myTask.drawing).toEqual(expectedSourceDrawing);
      expect(p1InterpretView.myTask.timedOutBlank).toBe(false);
      expect(p1InterpretView.myTask.hiddenByMod).toBe(false);
      expect(p1InterpretView.myTask.submitted).toBe(false);
      expect(p1InterpretView.myTask.submittedCaption).toBeNull();
    }
    const p1InterpretJson = viewJson(p1InterpretView);
    for (const chain of state.chains) {
      expect(p1InterpretJson).not.toContain(chain.originalPrompt);
    }
    for (const chain of state.chains) {
      if (chain.chainId === p1InterpretChain.chainId) continue;
      const otherDrawing = required(chain.entries[0]?.drawing, "missing drawing");
      expect(containsStrokes(p1InterpretJson, otherDrawing)).toBe(false);
    }
    expect(containsStrokes(p1InterpretJson, expectedSourceDrawing)).toBe(true);

    // Redraw step: captions written on interpret; each player only sees their own assigned caption.
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    expect(state.phase).toBe("redraw");
    const p1RedrawChain = assignedChain(state, 2, "p1");
    const expectedCaption = required(
      p1RedrawChain.entries[1]?.caption,
      "missing interpret caption",
    );
    const p1RedrawView = pView(state, p1);
    expect(p1RedrawView.myTask?.kind).toBe("redraw");
    if (p1RedrawView.myTask?.kind === "redraw") {
      expect(p1RedrawView.myTask.caption).toBe(expectedCaption);
      expect(p1RedrawView.myTask.timedOutBlank).toBe(false);
      expect(p1RedrawView.myTask.hiddenByMod).toBe(false);
      expect(p1RedrawView.myTask.submittedDrawing).toBeNull();
    }
    const p1RedrawJson = viewJson(p1RedrawView);
    for (const chain of state.chains) {
      const caption = required(chain.entries[1]?.caption, "missing caption");
      if (chain.chainId === p1RedrawChain.chainId) {
        expect(p1RedrawJson).toContain(caption);
      } else {
        expect(p1RedrawJson).not.toContain(caption);
      }
      expect(p1RedrawJson).not.toContain(chain.originalPrompt);
    }

    // Identify step: player sees the most recent drawing and 3 options for their chain only.
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    expect(state.phase).toBe("identify");
    const p1IdentifyChain = assignedChain(state, 3, "p1");
    const redrawEntry = required(p1IdentifyChain.entries[2], "missing redraw entry");
    const p1IdentifyView = pView(state, p1);
    expect(p1IdentifyView.myTask?.kind).toBe("identify");
    if (p1IdentifyView.myTask?.kind === "identify") {
      expect(p1IdentifyView.myTask.chainId).toBe(p1IdentifyChain.chainId);
      expect(p1IdentifyView.myTask.drawing).toEqual(redrawEntry.drawing);
      expect(p1IdentifyView.myTask.timedOutBlank).toBe(false);
      expect(p1IdentifyView.myTask.hiddenByMod).toBe(false);
      expect(p1IdentifyView.myTask.options).toEqual(p1IdentifyChain.options);
      expect(p1IdentifyView.myTask.options).toHaveLength(3);
      expect(p1IdentifyView.myTask.options).toContain(p1IdentifyChain.originalPrompt);
      expect(p1IdentifyView.myTask.selectedChoiceIndex).toBeNull();
    }
    const p1IdentifyJson = viewJson(p1IdentifyView);
    for (const chain of state.chains) {
      if (chain.chainId === p1IdentifyChain.chainId) continue;
      expect(p1IdentifyJson).not.toContain(chain.originalPrompt);
      const otherDrawing = required(
        chain.entries[2]?.drawing ?? chain.entries[0]?.drawing,
        "missing drawing",
      );
      expect(containsStrokes(p1IdentifyJson, otherDrawing)).toBe(false);
    }
  });

  it("echoes submitted captions, drawings and guess choices back to their own author", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = started;

    // Draw echo
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;
    let view = pView(state, p1);
    expect(view.myTask?.submitted).toBe(true);
    if (view.myTask?.kind === "draw") {
      expect(view.myTask.submittedDrawing).toEqual(p1Drawing);
    }
    expect(view.players.find((player) => player.id === "p1")?.submittedCurrentStep).toBe(
      true,
    );
    expect(view.players.find((player) => player.id === "p2")?.submittedCurrentStep).toBe(
      false,
    );
    expect(view.submittedCount).toBe(1);
    expect(view.expectedCount).toBe(4);

    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("interpret");

    // Interpret echo
    const p1InterpretChain = assignedChain(state, 1, "p1");
    const caption = captionFor("ECHO", "p1", p1InterpretChain.chainId);
    state = apply(state, ctx, actorFor(p1), { type: "submit_caption", caption }).state;
    view = pView(state, p1);
    expect(view.myTask?.kind).toBe("interpret");
    if (view.myTask?.kind === "interpret") {
      expect(view.myTask.submitted).toBe(true);
      expect(view.myTask.submittedCaption).toBe(caption);
    }

    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("redraw");

    // Redraw echo
    const p1RedrawDrawing = drawingFor(seedFor("p1", 2, 5));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1RedrawDrawing,
    }).state;
    view = pView(state, p1);
    expect(view.myTask?.kind).toBe("redraw");
    if (view.myTask?.kind === "redraw") {
      expect(view.myTask.submitted).toBe(true);
      expect(view.myTask.submittedDrawing).toEqual(p1RedrawDrawing);
    }

    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("identify");

    // Identify echo + duplicate submission rejection
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_guess",
      choiceIndex: 1,
    }).state;
    view = pView(state, p1);
    expect(view.myTask?.kind).toBe("identify");
    if (view.myTask?.kind === "identify") {
      expect(view.myTask.submitted).toBe(true);
      expect(view.myTask.selectedChoiceIndex).toBe(1);
    }
    expectError(state, ctx, actorFor(p1), { type: "submit_guess", choiceIndex: 0 });
    expect(view.submittedCount).toBe(1);
    expect(view.expectedCount).toBe(4);
  });

  it("gives a playing GM the exact same secret-stripped projection as a regular player", () => {
    const { ctx, state: started, effects } = startMatch({
      participants: [modGm, playingGm, p1, p2, p3],
    });
    expect(soundCues(effects)).toContain("turn_start");
    expect(started.playerOrder).toEqual(["pgm", "p1", "p2", "p3"]);
    expect(started.relaySteps).toEqual(["draw", "interpret", "redraw", "identify"]);

    const compareViews = (state: DoodleDriftState): DoodleDriftView => {
      const asPlayingGm = viewFor(state, playingGmViewerFor(playingGm));
      const asRegular = viewFor(state, regularViewerFor(playingGm));
      expect(asPlayingGm).toEqual(asRegular);
      expect(asPlayingGm.modPreviews).toBeNull();
      return asPlayingGm;
    };

    // Draw step, mid-submission
    let state = started;
    const gmDrawing = drawingFor(seedFor("pgm", 0));
    state = apply(state, ctx, actorFor(playingGm), {
      type: "submit_drawing",
      drawing: gmDrawing,
    }).state;
    let view = compareViews(state);
    expect(view.myTask?.kind).toBe("draw");
    expect(view.myTask?.submitted).toBe(true);
    expect(view.myTask?.chainId).toBe(assignedChain(state, 0, "pgm").chainId);
    if (view.myTask?.kind === "draw") {
      expect(view.myTask.prompt).toBe(assignedChain(state, 0, "pgm").originalPrompt);
    }
    const drawJson = viewJson(view);
    for (const chain of state.chains) {
      if (chain.chainId === view.myTask?.chainId) continue;
      expect(drawJson).not.toContain(chain.originalPrompt);
    }

    // Complete draw → interpret
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state;
    expect(state.phase).toBe("interpret");
    view = compareViews(state);
    expect(view.myTask?.kind).toBe("interpret");
    expect(view.modPreviews).toBeNull();

    // Interpret all → redraw
    state = submitCurrentStep(state, ctx, [playingGm, p1, p2, p3]).state;
    expect(state.phase).toBe("redraw");
    view = compareViews(state);
    expect(view.myTask?.kind).toBe("redraw");
    expect(view.modPreviews).toBeNull();

    // Redraw all → identify
    state = submitCurrentStep(state, ctx, [playingGm, p1, p2, p3]).state;
    expect(state.phase).toBe("identify");
    view = compareViews(state);
    expect(view.myTask?.kind).toBe("identify");
    expect(view.modPreviews).toBeNull();

    // Identify all → premiere; playing GM still gets no moderator previews.
    state = submitCurrentStep(state, ctx, [playingGm, p1, p2, p3], { correct: true }).state;
    expect(state.phase).toBe("premiere");
    view = compareViews(state);
    expect(view.premiere).not.toBeNull();
    expect(view.myTask).toBeNull();

    // Playing GM scored like everyone else and is a real competitor.
    expect(playerOf(state, "pgm").score).toBe(5);
    expect(playerOf(state, "pgm").correctGuesses).toBe(1);
    expect(state.playerOrder).toContain("pgm");
  });

  it("projects an entirely secret-free view for the stage during relay steps", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;

    let view = stageView(state);
    expect(view.phase).toBe("draw");
    expect(view.myTask).toBeNull();
    expect(view.premiere).toBeNull();
    expect(view.modPreviews).toBeNull();
    expect(view.myPlayerId).toBeNull();
    expect(view.isSpectator).toBe(true);
    expect(view.activeTimerId).toBe(DOODLEDRIFT_STEP_TIMER_ID);
    expect(view.submittedCount).toBe(1);
    expect(view.expectedCount).toBe(3);

    let json = viewJson(view);
    for (const chain of state.chains) {
      expect(json).not.toContain(chain.originalPrompt);
      for (const option of chain.options) {
        expect(json).not.toContain(option);
      }
    }
    expect(containsStrokes(json, p1Drawing)).toBe(false);

    // Finish draw → interpret, submit captions, and inspect stage again.
    state = submitCurrentStep(state, ctx, [p2, p3]).state;
    expect(state.phase).toBe("interpret");
    const drawEntries = state.chains.map((chain) =>
      required(chain.entries[0]?.drawing, "missing drawing"),
    );
    const firstCaption = captionFor("STAGE", "p1", assignedChain(state, 1, "p1").chainId);
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_caption",
      caption: firstCaption,
    }).state;

    view = stageView(state);
    expect(view.myTask).toBeNull();
    expect(view.premiere).toBeNull();
    expect(view.modPreviews).toBeNull();
    json = viewJson(view);
    expect(json).not.toContain(firstCaption);
    for (const chain of state.chains) {
      expect(json).not.toContain(chain.originalPrompt);
    }
    for (const drawing of drawEntries) {
      expect(containsStrokes(json, drawing)).toBe(false);
    }

    // Identify phase: stage must not leak options or drawings.
    state = submitCurrentStep(state, ctx, [p2, p3]).state;
    expect(state.phase).toBe("identify");
    state = apply(state, ctx, actorFor(p2), { type: "submit_guess", choiceIndex: 2 }).state;
    view = stageView(state);
    expect(view.myTask).toBeNull();
    expect(view.modPreviews).toBeNull();
    expect(view.premiere).toBeNull();
    json = viewJson(view);
    for (const chain of state.chains) {
      expect(json).not.toContain(chain.originalPrompt);
    }
    const interpretCaption = captionFor("STAGE", "p1", "chain-3");
    expect(json).not.toContain(interpretCaption);
  });

  it("populates modPreviews only for the moderating GM and excludes identify submissions", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = started;

    // Draw step: empty array initially (non-null).
    let modView = pView(state, modGm);
    expect(modView.myTask).toBeNull();
    expect(modView.myPlayerId).toBeNull();
    expect(modView.isSpectator).toBe(true);
    expect(modView.modPreviews).toEqual([]);

    // After p1 submits, their draw appears in modPreviews.
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;
    modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(1);
    expect(modView.modPreviews?.[0]).toEqual({
      chainId: "chain-1",
      entryIndex: 0,
      kind: "draw",
      authorName: "Ada",
      drawing: p1Drawing,
      hiddenByMod: false,
    });
    // Regular players never receive modPreviews.
    expect(pView(state, p2).modPreviews).toBeNull();
    expect(stageView(state).modPreviews).toBeNull();

    // Complete draw → interpret: all four finalized draws are previewed.
    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("interpret");
    modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(4);
    expect(modView.modPreviews?.every((preview) => preview.kind === "draw")).toBe(true);
    expect(modView.modPreviews?.map((preview) => preview.chainId)).toEqual([
      "chain-1",
      "chain-2",
      "chain-3",
      "chain-4",
    ]);

    // One interpret submission appends a caption preview.
    const interpretChain = assignedChain(state, 1, "p1");
    const caption = captionFor("MOD", "p1", interpretChain.chainId);
    state = apply(state, ctx, actorFor(p1), { type: "submit_caption", caption }).state;
    modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(5);
    const captionPreview = modView.modPreviews?.find(
      (preview) => preview.kind === "interpret",
    );
    expect(captionPreview?.caption).toBe(caption);
    expect(captionPreview?.authorName).toBe("Ada");
    expect(captionPreview?.chainId).toBe(interpretChain.chainId);

    // Complete interpret → redraw: previous step (interpret) entries are previewed.
    state = submitCurrentStep(state, ctx, [p2, p3, p4]).state;
    expect(state.phase).toBe("redraw");
    modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(4);
    expect(modView.modPreviews?.every((preview) => preview.kind === "interpret")).toBe(
      true,
    );

    // Complete redraw → identify: redraw entries previewed, identify submissions ignored.
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    expect(state.phase).toBe("identify");
    state = apply(state, ctx, actorFor(p1), { type: "submit_guess", choiceIndex: 0 }).state;
    modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(4);
    expect(modView.modPreviews?.every((preview) => preview.kind === "redraw")).toBe(true);
    expect(modView.modPreviews?.every((preview) => preview.entryIndex === 2)).toBe(true);
  });

  it("keeps premiere reveals secret-safe for stage and playing GMs while moderators see previews", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4, correct: true });
    const chain1 = chainOf(premiere, "chain-1");
    const caption = required(chain1.entries[1]?.caption, "missing caption");
    const redrawDrawing = required(chain1.entries[2]?.drawing, "missing redraw drawing");

    // Move to beat 2 (draw + interpret visible).
    let state = nextBeat(nextBeat(premiere, ctx).state, ctx).state;
    expect(state.premiereRevealStep).toBe(2);

    // Stage vs regular player: identical public premiere payload.
    const stage = stageView(state);
    const player = pView(state, p1);
    const playingGm = viewFor(state, playingGmViewerFor(p1));
    expect(stage.myTask).toBeNull();
    expect(stage.modPreviews).toBeNull();
    expect(stage.premiere).toEqual(player.premiere);
    expect(playingGm.premiere).toEqual(player.premiere);
    expect(playingGm.modPreviews).toBeNull();
    expect(player.premiere?.entries).toHaveLength(2);
    expect(player.premiere?.entries[1]?.caption).toBe(caption);
    expect(containsStrokes(viewJson(player), redrawDrawing)).toBe(false);
    expect(player.premiere?.survived).toBe(false);
    expect(player.premiere?.finalGuessText).toBeNull();

    // Moderating GM gets modPreviews for revealed non-identify entries of the current chain.
    const modView = pView(state, modGm);
    expect(modView.modPreviews).toHaveLength(2);
    expect(modView.modPreviews?.map((preview) => preview.kind)).toEqual([
      "draw",
      "interpret",
    ]);
    expect(modView.modPreviews?.[1]?.caption).toBe(caption);
    // Moderating GM also gets the same premiere payload as players.
    expect(modView.premiere).toEqual(player.premiere);

    // At the final beat, moderating GM previews include redraw but still skip identify.
    state = nextBeat(nextBeat(state, ctx).state, ctx).state;
    expect(state.premiereRevealStep).toBe(4);
    const finalMod = pView(state, modGm);
    expect(finalMod.modPreviews?.map((preview) => preview.kind)).toEqual([
      "draw",
      "interpret",
      "redraw",
    ]);
    expect(stageView(state).modPreviews).toBeNull();
    expect(viewFor(state, playingGmViewerFor(p1)).modPreviews).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Moderation, favorite votes & awards                                     */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · moderation tools, favorite votes & awards", () => {
  it("strips hidden premiere entries for players, playing GMs and stage while keeping them for moderating GMs", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    // Walk chain-1 to its final beat so all 3 entries are visible.
    let state = nextBeat(nextBeat(nextBeat(premiere, ctx).state, ctx).state, ctx).state;
    expect(state.premiereChainIndex).toBe(0);
    expect(state.premiereRevealStep).toBe(3);

    const chain1 = chainOf(state, "chain-1");
    const drawDrawing = required(chain1.entries[0]?.drawing, "missing draw");
    const interpretCaption = required(chain1.entries[1]?.caption, "missing caption");

    // Sanity: everything visible before hiding.
    expect(containsStrokes(viewJson(stageView(state)), drawDrawing)).toBe(true);

    // Hide the draw entry.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 0,
    }).state;

    const playerView = pView(state, p1);
    const stage = stageView(state);
    const playingView = viewFor(state, playingGmViewerFor(p1));
    const modView = pView(state, modGm);

    expect(playerView.premiere?.entries[0]?.hiddenByMod).toBe(true);
    expect(playerView.premiere?.entries[0]?.drawing).toEqual({ strokes: [] });
    expect(stage.premiere?.entries[0]?.hiddenByMod).toBe(true);
    expect(stage.premiere?.entries[0]?.drawing).toEqual({ strokes: [] });
    expect(playingView.premiere?.entries[0]?.drawing).toEqual({ strokes: [] });
    expect(containsStrokes(viewJson(playerView), drawDrawing)).toBe(false);
    expect(containsStrokes(viewJson(stage), drawDrawing)).toBe(false);
    expect(containsStrokes(viewJson(playingView), drawDrawing)).toBe(false);

    // Moderating GM still sees the original drawing + preview entry.
    expect(modView.premiere?.entries[0]?.hiddenByMod).toBe(true);
    expect(modView.premiere?.entries[0]?.drawing).toEqual(drawDrawing);
    expect(containsStrokes(viewJson(modView), drawDrawing)).toBe(true);
    const drawPreview = modView.modPreviews?.find(
      (preview) => preview.chainId === "chain-1" && preview.entryIndex === 0,
    );
    expect(drawPreview?.hiddenByMod).toBe(true);
    expect(drawPreview?.drawing).toEqual(drawDrawing);

    // Explicit un-hide restores the drawing.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 0,
      hidden: false,
    }).state;
    const restored = pView(state, p1);
    expect(restored.premiere?.entries[0]?.hiddenByMod).toBe(false);
    expect(restored.premiere?.entries[0]?.drawing).toEqual(drawDrawing);
    expect(containsStrokes(viewJson(restored), drawDrawing)).toBe(true);

    // Hide the interpret caption.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 1,
    }).state;
    expect(pView(state, p1).premiere?.entries[1]?.caption).toBe("");
    expect(pView(state, p1).premiere?.entries[1]?.hiddenByMod).toBe(true);
    expect(stageView(state).premiere?.entries[1]?.caption).toBe("");
    expect(viewFor(state, playingGmViewerFor(p1)).premiere?.entries[1]?.caption).toBe("");
    expect(viewJson(pView(state, p1))).not.toContain(interpretCaption);
    expect(pView(state, modGm).premiere?.entries[1]?.caption).toBe(interpretCaption);

    // Hide the identify entry: guess text & correctness stripped for non-moderators.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 2,
    }).state;
    const hiddenIdentify = pView(state, p1).premiere?.entries[2];
    expect(hiddenIdentify?.hiddenByMod).toBe(true);
    expect(hiddenIdentify?.guessText).toBeUndefined();
    expect(hiddenIdentify?.guessCorrect).toBeUndefined();
    expect(stageView(state).premiere?.entries[2]?.guessText).toBeUndefined();
    const modIdentify = pView(state, modGm).premiere?.entries[2];
    expect(modIdentify?.hiddenByMod).toBe(true);
    expect(modIdentify?.guessText).toBe(chain1.originalPrompt);
    expect(modIdentify?.guessCorrect).toBe(true);
  });

  it("hides a current-step submission so the next relay task receives a blank round", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;

    // Hide p1's in-flight draw submission (entryIndex === currentStepIndex).
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 0,
    }).state;
    expect(state.stepSubmissions["chain-1"]?.hiddenByMod).toBe(true);
    const modPreviews = pView(state, modGm).modPreviews ?? [];
    const chain1Preview = modPreviews.find((preview) => preview.chainId === "chain-1");
    expect(chain1Preview?.hiddenByMod).toBe(true);
    expect(chain1Preview?.drawing).toEqual(p1Drawing);

    // Finish draw: p2 interprets chain-1 next and receives a blanked drawing.
    state = submitCurrentStep(state, ctx, [p2, p3]).state;
    expect(state.phase).toBe("interpret");
    const p2Task = pView(state, p2).myTask;
    expect(p2Task?.kind).toBe("interpret");
    if (p2Task?.kind === "interpret") {
      expect(p2Task.chainId).toBe("chain-1");
      expect(p2Task.hiddenByMod).toBe(true);
      expect(p2Task.timedOutBlank).toBe(false);
      expect(p2Task.drawing).toEqual({ strokes: [] });
    }
    expect(containsStrokes(viewJson(pView(state, p2)), p1Drawing)).toBe(false);

    // Un-hide the finalized entry: the task now shows the original drawing again.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 0,
      hidden: false,
    }).state;
    const restored = pView(state, p2).myTask;
    if (restored?.kind === "interpret") {
      expect(restored.hiddenByMod).toBe(false);
      expect(restored.drawing).toEqual(p1Drawing);
    }
  });

  it("rejects gm_hide_entry for unknown chains and out-of-range entries", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    expect(
      expectError(started, ctx, actorFor(modGm), {
        type: "gm_hide_entry",
        chainId: "chain-404",
        entryIndex: 0,
      }),
    ).toBe("Chain not found.");
    expect(
      expectError(started, ctx, actorFor(modGm), {
        type: "gm_hide_entry",
        chainId: "chain-1",
        entryIndex: 1,
      }),
    ).toBe("Entry not found.");
    expect(
      expectError(started, ctx, actorFor(modGm), {
        type: "gm_hide_entry",
        chainId: "chain-1",
        entryIndex: 0,
      }),
    ).toBe("Entry not found.");
  });

  it("rejects favorite votes outside the premiere, for unknown chains and for unshown chains", () => {
    const { ctx, state: briefing } = newGame({ participants: [modGm, p1, p2, p3] });
    expect(
      expectError(briefing, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-1",
      }),
    ).toBe("Voting is only open during the premiere.");

    let state = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-1",
      }),
    ).toBe("Voting is only open during the premiere.");

    const relayed = playRelay(state, ctx, [p1, p2, p3], { correct: true });
    state = relayed.state;
    expect(state.phase).toBe("premiere");

    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-404",
      }),
    ).toBe("That chain doesn't exist.");
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-2",
      }),
    ).toBe("That chain hasn't been shown yet.");
    const stranger: GameActor = {
      participantId: "stranger",
      isGm: false,
      gmMode: "playing",
    };
    expect(
      expectError(state, ctx, stranger, { type: "vote_favorite", chainId: "chain-1" }),
    ).toBe("Only room participants can vote.");

    // Current chain is votable.
    const voted = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    expect(voted.favoriteVotes["p1"]).toBe("chain-1");
    expect(pView(voted, p1).myFavoriteChainId).toBe("chain-1");
    expect(pView(voted, p1).premiere?.favoriteVoteCount).toBe(1);

    // After advancing to chain 2, chain-3 is still rejected.
    const chain2 = nextChain(state, ctx).state;
    expect(chain2.premiereChainIndex).toBe(1);
    expect(
      expectError(chain2, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-3",
      }),
    ).toBe("That chain hasn't been shown yet.");
    expect(
      apply(chain2, ctx, actorFor(p1), { type: "vote_favorite", chainId: "chain-2" })
        .state.favoriteVotes["p1"],
    ).toBe("chain-2");

    // At the podium voting is closed.
    const podium = skipToPodium(chain2, ctx).state;
    expect(
      expectError(podium, ctx, actorFor(p1), {
        type: "vote_favorite",
        chainId: "chain-1",
      }),
    ).toBe("Voting is only open during the premiere.");
  });

  it("updates voted favorites cleanly when a participant switches their vote", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = apply(state, ctx, actorFor(p2), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    expect(pView(state, p1).premiere?.favoriteVoteCount).toBe(2);

    // Move to chain-2, then p1 switches their vote from chain-1 to chain-2.
    state = nextChain(state, ctx).state;
    expect(pView(state, p1).premiere?.favoriteVoteCount).toBe(0);
    state = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    expect(state.favoriteVotes["p1"]).toBe("chain-2");
    expect(pView(state, p1).myFavoriteChainId).toBe("chain-2");
    expect(pView(state, p1).premiere?.favoriteVoteCount).toBe(1);
    // p2's earlier vote is untouched.
    expect(state.favoriteVotes["p2"]).toBe("chain-1");

    // p2 also switches to chain-2 → chain-2 has 2 votes.
    state = apply(state, ctx, actorFor(p2), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    expect(state.favoriteVotes["p2"]).toBe("chain-2");
    expect(pView(state, p2).premiere?.favoriteVoteCount).toBe(2);
    expect(
      Object.values(state.favoriteVotes).filter((chainId) => chainId === "chain-1"),
    ).toHaveLength(0);
    expect(
      Object.values(state.favoriteVotes).filter((chainId) => chainId === "chain-2"),
    ).toHaveLength(2);

    // Moderating GM can also vote during the premiere.
    state = apply(state, ctx, actorFor(modGm), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    expect(pView(state, p2).premiere?.favoriteVoteCount).toBe(3);
    expect(pView(state, modGm).myFavoriteChainId).toBe("chain-2");
  });

  it("awards the +1 Crowd Favorite bonus to top-chain contributors on entering the podium", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    // p1 votes chain-1; p2, p3 and modGm vote chain-2 once it is shown.
    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = nextChain(state, ctx).state;
    expect(state.premiereChainIndex).toBe(1);
    state = apply(state, ctx, actorFor(p2), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    state = apply(state, ctx, actorFor(p3), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    state = apply(state, ctx, actorFor(modGm), {
      type: "vote_favorite",
      chainId: "chain-2",
    }).state;
    expect(pView(state, p2).premiere?.favoriteVoteCount).toBe(3);

    const before = {
      p1: playerOf(state, "p1").score,
      p2: playerOf(state, "p2").score,
      p3: playerOf(state, "p3").score,
    };
    expect(before).toEqual({ p1: 4, p2: 4, p3: 4 });

    const finished = skipToPodium(state, ctx);
    state = finished.state;
    expect(state.phase).toBe("podium");

    // chain-2 contributors: [p2 (draw), p3 (interpret), p1 (identify)] → all +1.
    const chain2 = chainOf(state, "chain-2");
    expect(chain2.pointsAwarded).toEqual({ p1: 3, p2: 2, p3: 2 });
    expect(playerOf(state, "p1").score).toBe(5);
    expect(playerOf(state, "p2").score).toBe(5);
    expect(playerOf(state, "p3").score).toBe(5);

    // Votes-received attributed to chain owners: p2 owns chain-2 (3 votes), p1 owns chain-1 (1 vote).
    expect(playerOf(state, "p1").favoriteVotesReceived).toBe(1);
    expect(playerOf(state, "p2").favoriteVotesReceived).toBe(3);
    expect(playerOf(state, "p3").favoriteVotesReceived).toBe(0);

    const view = pView(state, p1);
    const crowdFavorite = awardByKey(state.awards, "crowd_favorite");
    expect(crowdFavorite).toBeDefined();
    expect(crowdFavorite?.winnerId).toBe("p2");
    expect(crowdFavorite?.winnerName).toBe("Grace");
    expect(crowdFavorite?.stat).toBe("3 votes");
    const recap1 = view.podiumRecaps.find((recap) => recap.chainId === "chain-1");
    const recap2 = view.podiumRecaps.find((recap) => recap.chainId === "chain-2");
    expect(recap1?.favoriteVoteCount).toBe(1);
    expect(recap2?.favoriteVoteCount).toBe(3);
    expect(view.players.find((player) => player.id === "p2")?.favoriteVotesReceived).toBe(
      3,
    );

    // Featured chain should be the most-voted chain (chain-2).
    expect(view.featuredChain?.chainId).toBe("chain-2");
    expect(view.featuredChain?.favoriteVoteCount).toBe(3);
  });

  it("excludes hidden or timed-out entries from Crowd Favorite bonuses and podium recaps", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    const chain1 = chainOf(premiere, "chain-1");
    const interpretAuthor = required(chain1.entries[1]?.authorId, "interpret author");
    const interpretAuthorName = required(
      stateNickname(premiere, interpretAuthor),
      "missing author name",
    );
    const firstCaption = required(chain1.entries[1]?.caption, "missing caption");

    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    // Hide the interpret entry before the podium.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 1,
    }).state;
    // Also hide the identify entry on chain-1 to test podium recap nulling.
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 2,
    }).state;

    const finished = skipToPodium(state, ctx);
    state = finished.state;
    expect(state.phase).toBe("podium");

    // chain-1 bonus: only the visible draw author p1 gets +1; hidden interpret & identify authors get nothing.
    const preBonus: Record<string, number> = { p3: 2, p1: 1, p2: 1 };
    const chain1Points = chainOf(state, "chain-1").pointsAwarded;
    expect(chain1Points[interpretAuthor]).toBe(preBonus[interpretAuthor]);
    expect(chain1Points["p1"]).toBe(2);
    expect(chain1Points["p3"]).toBe(preBonus["p3"]);
    expect(playerOf(state, interpretAuthor).score).toBe(4);
    expect(playerOf(state, "p1").score).toBe(5);
    expect(playerOf(state, "p3").score).toBe(4);

    // Regular players see recaps with stripped hidden data and no hidden contributors.
    const view = pView(state, p1);
    const recap = required(
      view.podiumRecaps.find((entry) => entry.chainId === "chain-1"),
      "missing recap",
    );
    expect(recap.firstCaption).toBeNull();
    expect(recap.finalGuessText).toBeNull();
    expect(recap.contributorNames).toEqual(["Ada"]);
    expect(recap.contributorNames).not.toContain(interpretAuthorName);
    expect(recap.contributorNames).not.toContain("Tobi");
    expect(view.featuredChain?.chainId).toBe("chain-1");
    expect(view.featuredChain?.entries[1]?.caption).toBe("");
    expect(view.featuredChain?.entries[2]?.guessText).toBeUndefined();

    // Moderating GM sees the full recap including hidden contributors.
    const modView = pView(state, modGm);
    const modRecap = required(
      modView.podiumRecaps.find((entry) => entry.chainId === "chain-1"),
      "missing mod recap",
    );
    expect(modRecap.firstCaption).toBe(firstCaption);
    expect(modRecap.finalGuessText).toBe(chain1.originalPrompt);
    expect(modRecap.contributorNames).toEqual(["Ada", "Grace", "Tobi"]);
    expect(modView.featuredChain?.entries[1]?.caption).toBe(firstCaption);
    expect(modView.featuredChain?.entries[2]?.guessText).toBe(chain1.originalPrompt);
  });

  it("blocks non-GMs from executing any gm_* action", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    const gmActions: DoodleDriftAction[] = [
      { type: "gm_start" },
      { type: "gm_advance_step" },
      { type: "gm_next_beat" },
      { type: "gm_next_chain" },
      { type: "gm_skip_to_podium" },
      { type: "gm_toggle_pause" },
      { type: "gm_end_match" },
      { type: "gm_rematch" },
      { type: "gm_hide_entry", chainId: "chain-1", entryIndex: 0 },
    ];
    for (const action of gmActions) {
      expect(expectError(started, ctx, actorFor(p1), action)).toBe(
        "Only the game master can do that.",
      );
      expect(expectError(started, ctx, actorFor(p2), action)).toBe(
        "Only the game master can do that.",
      );
    }

    // And during a premiere too.
    const { ctx: c2, state: premiere } = fullMatchToPremiere({ count: 3 });
    for (const action of gmActions) {
      expect(expectError(premiere, c2, actorFor(p3), action)).toBe(
        "Only the game master can do that.",
      );
    }
  });

  it("awards Mind Reader to the player with the most correct guesses", () => {
    const { ctx, state: started } = startMatch({ participants: [modGm, p1, p2, p3] });
    let state = started;
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state; // draw
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state; // interpret
    // Only chain-3's identifier (p2) guesses correctly.
    const p2Chain = assignedChain(state, 2, "p2");
    expect(p2Chain.chainId).toBe("chain-3");
    for (const player of [p1, p2, p3]) {
      const chain = assignedChain(state, 2, player.id);
      const correct = chain.chainId === "chain-3";
      const choice = correct
        ? chain.correctOptionIndex
        : (chain.correctOptionIndex + 1) % 3;
      state = apply(state, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: choice,
      }).state;
    }
    expect(state.phase).toBe("premiere");
    const finished = runPremiereToPodium(state, ctx);
    const mindReader = awardByKey(finished.state.awards, "mind_reader");
    expect(mindReader).toBeDefined();
    expect(mindReader?.winnerId).toBe("p2");
    expect(mindReader?.winnerName).toBe("Grace");
    expect(mindReader?.stat).toBe("1 exact hit");
    expect(playerOf(finished.state, "p1").correctGuesses).toBe(0);
    expect(playerOf(finished.state, "p2").correctGuesses).toBe(1);
    expect(playerOf(finished.state, "p3").correctGuesses).toBe(0);
  });

  it("awards Speed Sketcher to the fastest average sketcher", () => {
    const { ctx, state: created } = newGame({ participants: [modGm, p1, p2, p3] });
    ctx.now = 1_000;
    let state = apply(created, ctx, actorFor(modGm), { type: "gm_start" }).state;
    expect(state.phase).toBe("draw");

    // p1 finishes in 1s, p2 in 4s, p3 in 8s.
    ctx.now = 2_000;
    state = submitCurrentStep(state, ctx, [p1]).state;
    ctx.now = 5_000;
    state = submitCurrentStep(state, ctx, [p2]).state;
    ctx.now = 9_000;
    state = submitCurrentStep(state, ctx, [p3]).state;
    expect(state.phase).toBe("interpret");

    // Remaining steps at constant time (durations don't count for interpret/identify).
    const relayed = playRelay(state, ctx, [p1, p2, p3], { correct: true });
    expect(relayed.state.phase).toBe("premiere");
    const finished = runPremiereToPodium(relayed.state, ctx);
    const speed = awardByKey(finished.state.awards, "speed_sketcher");
    expect(speed).toBeDefined();
    expect(speed?.winnerId).toBe("p1");
    expect(speed?.winnerName).toBe("Ada");
    expect(speed?.stat).toBe("1.0s avg sketch");
    expect(entryOf(finished.state, "chain-1", 0).durationMs).toBe(1_000);
    expect(entryOf(finished.state, "chain-2", 0).durationMs).toBe(4_000);
    expect(entryOf(finished.state, "chain-3", 0).durationMs).toBe(8_000);
  });

  it("caps awards at four and surfaces all four categories in a rich 4P match", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = started;
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state;
    expect(state.phase).toBe("identify");

    // chain-1's identifier (p4) guesses wrong; the other three chains survive.
    for (const player of [p1, p2, p3, p4]) {
      const chain = assignedChain(state, 3, player.id);
      const correct = chain.chainId !== "chain-1";
      const choice = correct
        ? chain.correctOptionIndex
        : (chain.correctOptionIndex + 1) % 3;
      state = apply(state, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: choice,
      }).state;
    }
    expect(state.phase).toBe("premiere");

    // Vote on chain-3 during the premiere.
    state = nextChain(nextChain(state, ctx).state, ctx).state;
    expect(state.premiereChainIndex).toBe(2);
    state = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-3",
    }).state;

    const finished = runPremiereToPodium(state, ctx);
    const awards = finished.state.awards;
    expect(awards).toHaveLength(4);
    expect(awards.map((award) => award.key)).toEqual([
      "mind_reader",
      "crowd_favorite",
      "chaos_agent",
      "speed_sketcher",
    ]);
    expect(awardByKey(awards, "mind_reader")?.winnerId).toBe("p1");
    expect(awardByKey(awards, "crowd_favorite")?.winnerId).toBe("p3");
    expect(awardByKey(awards, "chaos_agent")?.winnerId).toBe("p2");
    expect(awardByKey(awards, "chaos_agent")?.stat).toContain("Guessed");
    expect(awardByKey(awards, "speed_sketcher")?.winnerId).toBe("p1");

    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect(
      result.highlights?.some(
        (row) => row.label === "Chains survived" && row.value === "3 / 4",
      ),
    ).toBe(true);
    for (const award of awards) {
      expect(result.highlights?.some((row) => row.label === award.title)).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Timers, disconnects, pause, end match & rematch                         */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · timers, disconnects, pause, end match & rematch", () => {
  it("validates gm_start preconditions and fails cleanly", () => {
    const soloStart = newGame({ participants: [modGm, p1] });
    expect(
      expectError(soloStart.state, soloStart.ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("Need at least 2 connected players to start.");

    const oneOffline = newGame({
      participants: [modGm, p1, makeParticipant("p2", "Grace", { connected: false })],
    });
    expect(
      expectError(oneOffline.state, oneOffline.ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("Need at least 2 connected players to start.");

    const ok = startMatch({ participants: [modGm, p1, p2, p3] });
    expect(
      expectError(ok.state, ok.ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("The match has already started.");

    const podiumState = skipToPodium(ok.state, ok.ctx).state;
    expect(
      expectError(podiumState, ok.ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("The match has ended — start a rematch.");
  });

  it("fills unsubmitted players with timedOut entries when the step timer expires", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    const p1Drawing = drawingFor(seedFor("p1", 0));
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_drawing",
      drawing: p1Drawing,
    }).state;

    const expired = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID);
    state = expired.state;
    expect(state.phase).toBe("interpret");
    expect(state.currentStepIndex).toBe(1);
    expect(state.stepSubmissions).toEqual({});
    const timer = scheduledTimer(expired.effects);
    expect(timer?.timerId).toBe(DOODLEDRIFT_STEP_TIMER_ID);
    expect(timer?.durationMs).toBe(14_000);
    expect(timer?.label).toBe("Caption it!");

    const submittedEntry = entryOf(state, "chain-1", 0);
    expect(submittedEntry.authorId).toBe("p1");
    expect(submittedEntry.timedOut).toBe(false);
    expect(submittedEntry.drawing).toEqual(p1Drawing);

    for (const [chainId, authorId] of [
      ["chain-2", "p2"],
      ["chain-3", "p3"],
    ] as const) {
      const entry = entryOf(state, chainId, 0);
      expect(entry.authorId).toBe(authorId);
      expect(entry.kind).toBe("draw");
      expect(entry.timedOut).toBe(true);
      expect(entry.drawing).toEqual({ strokes: [] });
    }

    // Interpret timeout → blank captions
    const interpretExpired = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID);
    state = interpretExpired.state;
    expect(state.phase).toBe("identify");
    for (const chain of state.chains) {
      const entry = chain.entries[1];
      expect(entry?.kind).toBe("interpret");
      expect(entry?.timedOut).toBe(true);
      expect(entry?.caption).toBe("");
    }
    expect(scheduledTimer(interpretExpired.effects)?.durationMs).toBe(12_000);

    // Identify timeout → null choice, guessCorrect false, drifted chain, premiere
    const identifyExpired = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID);
    state = identifyExpired.state;
    expect(state.phase).toBe("premiere");
    expect(state.scored).toBe(true);
    expect(scheduledTimer(identifyExpired.effects)?.timerId).toBe(
      DOODLEDRIFT_PREMIERE_TIMER_ID,
    );
    for (const chain of state.chains) {
      const entry = chain.entries[2];
      expect(entry?.kind).toBe("identify");
      expect(entry?.timedOut).toBe(true);
      expect(entry?.choiceIndex).toBeNull();
      expect(entry?.guessCorrect).toBe(false);
      expect(chain.survived).toBe(false);
      expect(chain.finalGuessText).toBeNull();
      expect(chain.identifierId).toBe(entry?.authorId);
      expect(chain.pointsAwarded).toEqual({});
    }
    for (const id of ["p1", "p2", "p3"]) {
      expect(playerOf(state, id).score).toBe(0);
      expect(playerOf(state, id).survivedCount).toBe(0);
      expect(playerOf(state, id).correctGuesses).toBe(0);
    }
  });

  it("treats a timed-out redraw as blank for the subsequent identify task", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = started;
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state; // draw
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4]).state; // interpret
    expect(state.phase).toBe("redraw");

    const expired = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID);
    state = expired.state;
    expect(state.phase).toBe("identify");
    for (const chain of state.chains) {
      const redrawEntry = chain.entries[2];
      expect(redrawEntry?.kind).toBe("redraw");
      expect(redrawEntry?.timedOut).toBe(true);
      expect(redrawEntry?.drawing).toEqual({ strokes: [] });
    }

    const p1Task = pView(state, p1).myTask;
    expect(p1Task?.kind).toBe("identify");
    if (p1Task?.kind === "identify") {
      expect(p1Task.drawing).toEqual({ strokes: [] });
      expect(p1Task.timedOutBlank).toBe(true);
      expect(p1Task.hiddenByMod).toBe(false);
      expect(p1Task.options).toContain(assignedChain(state, 3, "p1").originalPrompt);
    }

    // Identifying after a blank redraw can still succeed; the timed-out redraw earns nothing.
    state = submitCurrentStep(state, ctx, [p1, p2, p3, p4], { correct: true }).state;
    expect(state.phase).toBe("premiere");
    for (const chain of state.chains) {
      expect(chain.survived).toBe(true);
      const identifierId = required(chain.entries[3]?.authorId, "identifier");
      const drawAuthor = required(chain.entries[0]?.authorId, "draw author");
      const interpretAuthor = required(chain.entries[1]?.authorId, "interpret author");
      const redrawAuthor = required(chain.entries[2]?.authorId, "redraw author");
      expect(chain.pointsAwarded[identifierId]).toBe(2);
      expect(chain.pointsAwarded[drawAuthor]).toBe(1);
      expect(chain.pointsAwarded[interpretAuthor]).toBe(1);
      expect(chain.pointsAwarded[redrawAuthor]).toBeUndefined();
      expect(Object.keys(chain.pointsAwarded)).toHaveLength(3);
    }
  });

  it("auto-advances immediately when every connected active player has submitted", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    state = submitCurrentStep(state, ctx, [p1]).state;
    expect(state.phase).toBe("draw");

    const afterSecond = submitCurrentStep(state, ctx, [p2]);
    expect(afterSecond.state.phase).toBe("draw");
    expect(afterSecond.effects).toEqual([]);
    expect(Object.keys(afterSecond.state.stepSubmissions)).toHaveLength(2);
    expect(pView(afterSecond.state, p1).submittedCount).toBe(2);
    expect(pView(afterSecond.state, p1).expectedCount).toBe(3);

    const afterThird = submitCurrentStep(afterSecond.state, ctx, [p3]);
    state = afterThird.state;
    expect(state.phase).toBe("interpret");
    expect(state.currentStepIndex).toBe(1);
    expect(state.stepSubmissions).toEqual({});
    const timer = scheduledTimer(afterThird.effects);
    expect(timer).toBeDefined();
    expect(timer?.timerId).toBe(DOODLEDRIFT_STEP_TIMER_ID);
    expect(timer?.durationMs).toBe(14_000);
    expect(timer?.label).toBe("Caption it!");
    expect(effectsOfType(afterThird.effects, "clear_timer")).toEqual([
      { type: "clear_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
    ]);
    expect(pView(state, p1).submittedCount).toBe(0);
    expect(pView(state, p1).expectedCount).toBe(3);
    expect(
      pView(state, p1).players.every((player) => !player.submittedCurrentStep),
    ).toBe(true);
  });

  it("rejects duplicate and out-of-phase submissions with clear errors", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;

    // Wrong phase: caption during draw, guess during draw.
    expect(
      expectError(state, ctx, actorFor(p1), { type: "submit_caption", caption: "Hi" }),
    ).toBe("That submission isn't open during this step.");
    expect(
      expectError(state, ctx, actorFor(p1), { type: "submit_guess", choiceIndex: 0 }),
    ).toBe("That submission isn't open during this step.");

    // Invalid drawing payload.
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "submit_drawing",
        drawing: { strokes: [{ c: 0, w: 0, p: [1, 2, 3] }] },
      }),
    ).toBe("Invalid drawing data.");

    // Moderating GM and non-players cannot submit.
    expect(
      expectError(state, ctx, actorFor(modGm), {
        type: "submit_drawing",
        drawing: drawingFor(1),
      }),
    ).toBe("Moderating hosts can't submit entries.");
    const stranger: GameActor = {
      participantId: "stranger",
      isGm: false,
      gmMode: "playing",
    };
    expect(
      expectError(state, ctx, stranger, {
        type: "submit_drawing",
        drawing: drawingFor(1),
      }),
    ).toBe("Only active players can submit this step.");

    // Valid submission then duplicate.
    state = submitCurrentStep(state, ctx, [p1]).state;
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "submit_drawing",
        drawing: drawingFor(2),
      }),
    ).toBe("You already submitted this step.");

    // Caption validation during interpret.
    state = submitCurrentStep(state, ctx, [p2, p3]).state;
    expect(state.phase).toBe("interpret");
    expect(
      expectError(state, ctx, actorFor(p1), { type: "submit_caption", caption: "   " }),
    ).toBe("Caption must be between 1 and 100 characters.");
    // Zero-width-only captions render blank, so they must be rejected too (P3-7).
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "submit_caption",
        caption: "\u200B\u200C\u200D\u2060\uFEFF",
      }),
    ).toBe("Caption must be between 1 and 100 characters.");
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "submit_caption",
        caption: "x".repeat(101),
      }),
    ).toBe("Caption must be between 1 and 100 characters.");

    // Guess validation during identify.
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state;
    expect(state.phase).toBe("identify");
    expect(
      expectError(state, ctx, actorFor(p1), { type: "submit_guess", choiceIndex: 5 }),
    ).toBe("Pick one of the three options.");
  });

  it("strips zero-width characters from captions before storing them (P3-7)", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = submitCurrentStep(started, ctx, [p1, p2, p3]).state;
    expect(state.phase).toBe("interpret");

    const res = apply(state, ctx, actorFor(p1), {
      type: "submit_caption",
      caption: "\u200B Bold\u200B take \u2060",
    });
    const entry = Object.values(res.state.stepSubmissions).find(
      (item) => item.kind === "interpret" && item.authorId === "p1",
    );
    expect(entry?.caption).toBe("Bold take");
  });

  it("auto-advances when the last unsubmitted player disconnects mid-step", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    // p1 (chain-1) and p3 (chain-3) submit; p2 has not.
    state = submitCurrentStep(state, ctx, [p1]).state;
    state = submitCurrentStep(state, ctx, [p3]).state;
    expect(state.phase).toBe("draw");
    expect(state.stepSubmissions["chain-2"]).toBeUndefined();
    expect(pView(state, p1).submittedCount).toBe(2);
    expect(pView(state, p1).expectedCount).toBe(3);

    const afterDisconnect = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: "p2",
    });
    state = afterDisconnect.state;
    expect(state.phase).toBe("interpret");
    expect(state.currentStepIndex).toBe(1);
    expect(playerOf(state, "p2").connected).toBe(false);
    // p2's chain still received a timed-out entry.
    const p2Entry = entryOf(state, "chain-2", 0);
    expect(p2Entry.authorId).toBe("p2");
    expect(p2Entry.timedOut).toBe(true);
    expect(p2Entry.drawing).toEqual({ strokes: [] });
    // Submitted chains kept their drawings.
    expect(entryOf(state, "chain-1", 0).timedOut).toBe(false);
    expect(entryOf(state, "chain-3", 0).timedOut).toBe(false);
    const timer = scheduledTimer(afterDisconnect.effects);
    expect(timer?.durationMs).toBe(14_000);

    // Disconnected players are dropped from eligible counts in the new step.
    const nextView = pView(state, p1);
    expect(nextView.expectedCount).toBe(2);
    expect(nextView.players.find((player) => player.id === "p2")?.connected).toBe(false);
  });

  it("does not advance early when an already-submitted player disconnects while another is pending", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;
    state = submitCurrentStep(state, ctx, [p1]).state;
    state = submitCurrentStep(state, ctx, [p2]).state;
    // p1 (submitted) disconnects: p3 hasn't submitted, so the step must not finalize.
    state = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: "p1",
    }).state;
    expect(state.phase).toBe("draw");
    expect(state.stepSubmissions["chain-1"]?.authorId).toBe("p1");
    // p1's submitted entry still counts as submitted for the step view.
    expect(
      pView(state, p2).players.find((player) => player.id === "p1")
        ?.submittedCurrentStep,
    ).toBe(true);
    // Eligible players are now only p2 (submitted) and p3 (pending): 1 of 2.
    const view = pView(state, p2);
    expect(view.expectedCount).toBe(2);
    expect(view.submittedCount).toBe(1);

    // p3 submits → auto-advance; p1's submission is still preserved in the finalized entry.
    state = submitCurrentStep(state, ctx, [p3]).state;
    expect(state.phase).toBe("interpret");
    expect(entryOf(state, "chain-1", 0).timedOut).toBe(false);
    expect(entryOf(state, "chain-1", 0).drawing).toEqual(drawingFor(seedFor("p1", 0)));
  });

  it("tracks disconnects, reconnects, leaves and briefing joins cleanly", () => {
    const { ctx, state: briefing } = newGame({
      participants: [modGm, p1, p2],
    });
    expect(briefing.playerOrder).toEqual(["p1", "p2"]);
    expect(briefing.relaySteps).toEqual(["draw", "identify"]);

    // A competing player joins during briefing → lobby rebuilds with 3P steps.
    const joined = changeParticipant(briefing, ctx, { type: "joined", participant: p3 }).state;
    expect(joined.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(joined.chains).toHaveLength(3);
    expect(joined.relaySteps).toEqual(["draw", "interpret", "identify"]);

    // A non-competing moderating GM joining does not add a player.
    const extraGm = makeParticipant("gm2", "Co-Host", {
      isGm: true,
      gmMode: "moderating",
    });
    const modJoined = changeParticipant(joined, ctx, {
      type: "joined",
      participant: extraGm,
    }).state;
    expect(modJoined.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(modJoined.players["gm2"]).toBeUndefined();

    // Start match, disconnect p2, then reconnect p2.
    let state = apply(modJoined, ctx, actorFor(modGm), { type: "gm_start" }).state;
    state = changeParticipant(state, ctx, {
      type: "disconnected",
      participantId: "p2",
    }).state;
    expect(playerOf(state, "p2").connected).toBe(false);
    expect(pView(state, p1).players.find((player) => player.id === "p2")?.connected).toBe(
      false,
    );
    expect(
      expectError(state, ctx, actorFor(p2), {
        type: "submit_drawing",
        drawing: drawingFor(1),
      }),
    ).toBe("Reconnect before submitting.");

    state = changeParticipant(state, ctx, {
      type: "reconnected",
      participantId: "p2",
    }).state;
    expect(playerOf(state, "p2").connected).toBe(true);
    expect(pView(state, p1).players.find((player) => player.id === "p2")?.connected).toBe(
      true,
    );

    // Leaving marks the player departed and removes them from the roster.
    state = changeParticipant(state, ctx, { type: "left", participantId: "p2" }).state;
    expect(state.roster["p2"]).toBeUndefined();
    expect(playerOf(state, "p2").departed).toBe(true);
    expect(pView(state, p1).isSpectator).toBe(false);
    // Departed player is a spectator from their own view.
    expect(
      viewFor(state, {
        kind: "participant",
        participantId: "p2",
        isGm: false,
        gmMode: "playing",
      }).isSpectator,
    ).toBe(true);
  });

  it("pauses and resumes the step timer, blocking timers and submissions while paused", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = started;

    const paused = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    state = paused.state;
    expect(state.paused).toBe(true);
    expect(paused.effects).toEqual([
      { type: "pause_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
    ]);
    expect(pView(state, p1).paused).toBe(true);
    expect(pView(state, p1).activeTimerId).toBe(DOODLEDRIFT_STEP_TIMER_ID);

    // Timer firing while paused is a no-op.
    const ignored = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID);
    expect(ignored.state).toBe(state);
    expect(ignored.effects).toEqual([]);

    // Submissions and GM actions are blocked while paused.
    expect(
      expectError(state, ctx, actorFor(p1), {
        type: "submit_drawing",
        drawing: drawingFor(1),
      }),
    ).toBe("Game is paused — resume first.");
    expect(
      expectError(state, ctx, actorFor(modGm), { type: "gm_advance_step" }),
    ).toBe("Game is paused — resume first.");
    expect(
      expectError(state, ctx, actorFor(modGm), { type: "gm_start" }),
    ).toBe("Game is paused — resume first.");

    // Resume emits resume_timer and restores normal play.
    const resumed = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    state = resumed.state;
    expect(state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
    ]);
    expect(pView(state, p1).paused).toBe(false);

    // Timer now fires normally.
    state = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID).state;
    expect(state.phase).toBe("interpret");

    // Pause is rejected during briefing and podium.
    const fresh = newGame({ participants: [modGm, p1, p2, p3] });
    expect(
      expectError(fresh.state, fresh.ctx, actorFor(modGm), { type: "gm_toggle_pause" }),
    ).toBe("Pause is only available during a round or premiere.");

    const podium = skipToPodium(state, ctx).state;
    expect(
      expectError(podium, ctx, actorFor(modGm), { type: "gm_toggle_pause" }),
    ).toBe("Pause is only available during a round or premiere.");
  });

  it("pauses the premiere timer and rejects manual-premiere pausing", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3 });
    const pausing = apply(premiere, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    let state = pausing.state;
    expect(state.paused).toBe(true);
    expect(pausing.effects).toEqual([
      { type: "pause_timer", timerId: DOODLEDRIFT_PREMIERE_TIMER_ID },
    ]);
    expect(pView(state, p1).activeTimerId).toBe(DOODLEDRIFT_PREMIERE_TIMER_ID);

    // Premiere timer + GM beat controls are blocked while paused.
    const ignored = useTimer(state, ctx, DOODLEDRIFT_PREMIERE_TIMER_ID);
    expect(ignored.state).toBe(state);
    expect(ignored.effects).toEqual([]);
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_next_beat" })).toBe(
      "Game is paused — resume first.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_next_chain" })).toBe(
      "Game is paused — resume first.",
    );

    // Resume emits resume_timer.
    const resumed = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    state = resumed.state;
    expect(state.paused).toBe(false);
    expect(resumed.effects).toEqual([
      { type: "resume_timer", timerId: DOODLEDRIFT_PREMIERE_TIMER_ID },
    ]);

    // Manual premiere: no timer scheduled, pause is rejected.
    const manual = fullMatchToPremiere({
      count: 3,
      config: { autoAdvancePremiere: false },
    });
    expect(pView(manual.state, p1).activeTimerId).toBeNull();
    expect(
      expectError(manual.state, manual.ctx, actorFor(modGm), { type: "gm_toggle_pause" }),
    ).toBe("Premiere is manual — nothing to pause.");
    // GM beats still work on a manual premiere.
    const advanced = nextBeat(manual.state, manual.ctx);
    expect(advanced.state.premiereRevealStep).toBe(1);
  });

  it("ends the match safely to the podium and commits results exactly once", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    // Some progress first so scoring has something to evaluate.
    let state = submitCurrentStep(started, ctx, [p1]).state;
    expect(state.phase).toBe("draw");

    const ended = apply(state, ctx, actorFor(modGm), { type: "gm_end_match" });
    state = ended.state;
    expect(state.phase).toBe("podium");
    expect(state.resultCommitted).toBe(true);
    expect(state.paused).toBe(false);
    expect(state.currentStepIndex).toBe(-1);
    expect(state.stepSubmissions).toEqual({});
    expect(doodleDriftServerModule.isFinished(state)).toBe(true);
    expect(effectsOfType(ended.effects, "clear_all_timers")).toHaveLength(1);
    expect(commitResults(ended.effects)).toHaveLength(1);
    expect(soundCues(ended.effects)).toContain("fanfare");

    // Second attempts must error and never re-commit.
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_end_match" })).toBe(
      "The match has already ended.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_skip_to_podium" })).toBe(
      "The match has already ended.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_next_beat" })).toBe(
      "The match has already ended.",
    );
    expect(expectError(state, ctx, actorFor(modGm), { type: "gm_next_chain" })).toBe(
      "The match has already ended.",
    );

    const view = pView(state, p1);
    expect(view.phase).toBe("podium");
    expect(view.activeTimerId).toBeNull();
    expect(view.premiere).toBeNull();
    expect(view.podiumRecaps).toHaveLength(3);
  });

  it("emits commit_result exactly once across an entire normally played match", () => {
    const { ctx, state: briefing } = newGame({ participants: [modGm, p1, p2, p3] });
    let state = briefing;
    let commits = 0;
    const run = (result: { state: DoodleDriftState; effects: GameEffect[] }): void => {
      state = result.state;
      commits += commitResults(result.effects).length;
    };

    run(apply(state, ctx, actorFor(modGm), { type: "gm_start" }));
    let guard = 0;
    while (isActiveStepPhase(state.phase) && guard < 12) {
      run(submitCurrentStep(state, ctx, [p1, p2, p3], { correct: true }));
      guard += 1;
    }
    expect(state.phase).toBe("premiere");
    guard = 0;
    while (state.phase === "premiere" && guard < 200) {
      run(nextBeat(state, ctx));
      guard += 1;
    }
    expect(state.phase).toBe("podium");
    expect(commits).toBe(1);
  });

  it("skips directly to the podium from the premiere and commits once", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3 });
    // Cast a vote first so the podium reflects it.
    const state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    const skipped = skipToPodium(state, ctx);
    expect(skipped.state.phase).toBe("podium");
    expect(commitResults(skipped.effects)).toHaveLength(1);
    expect(skipped.state.favoriteVotes["p1"]).toBe("chain-1");
    expect(playerOf(skipped.state, "p1").favoriteVotesReceived).toBe(1);
    expect(awardByKey(skipped.state.awards, "crowd_favorite")?.winnerId).toBe("p1");
  });

  it("resets the match cleanly on rematch and pulls fresh non-repeating prompts", () => {
    const { ctx, state: briefing } = newGame({ participants: [modGm, p1, p2, p3] });
    const firstPromptIds = briefing.chains.map((chain) => chain.promptId);
    expect(new Set(firstPromptIds).size).toBe(3);
    expect(briefing.promptCursor).toBe(3);
    expect(briefing.promptPool.length).toBe(DOODLEDRIFT_MAX_PROMPT_POOL);

    let state = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(state, ctx, [p1, p2, p3], { correct: true });
    state = relayed.state;
    // Vote before finishing to ensure rematch clears votes.
    state = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    const finished = runPremiereToPodium(state, ctx);
    state = finished.state;
    expect(state.phase).toBe("podium");
    expect(state.rematchNumber).toBe(0);
    expect(state.resultCommitted).toBe(true);

    // Rematch is only available at the podium.
    const fresh = newGame({ participants: [modGm, p1, p2, p3] });
    expect(
      expectError(fresh.state, fresh.ctx, actorFor(modGm), { type: "gm_rematch" }),
    ).toBe("A rematch is only available after the match ends.");
    const mid = startMatch({ participants: [modGm, p1, p2, p3] });
    expect(
      expectError(mid.state, mid.ctx, actorFor(modGm), { type: "gm_rematch" }),
    ).toBe("A rematch is only available after the match ends.");

    const rematched = apply(state, ctx, actorFor(modGm), { type: "gm_rematch" });
    state = rematched.state;
    expect(rematched.effects).toEqual([{ type: "clear_all_timers" }]);
    expect(state.phase).toBe("briefing");
    expect(state.paused).toBe(false);
    expect(state.currentStepIndex).toBe(-1);
    expect(state.stepSubmissions).toEqual({});
    expect(state.favoriteVotes).toEqual({});
    expect(state.awards).toEqual([]);
    expect(state.winnerIds).toEqual([]);
    expect(state.winningTeamIndex).toBeNull();
    expect(state.resultCommitted).toBe(false);
    expect(state.scored).toBe(false);
    expect(state.favoriteBonusApplied).toBe(false);
    expect(state.rematchNumber).toBe(1);
    expect(state.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(state.chains).toHaveLength(3);
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);

    for (const id of ["p1", "p2", "p3"]) {
      const player = playerOf(state, id);
      expect(player.score).toBe(0);
      expect(player.survivedCount).toBe(0);
      expect(player.correctGuesses).toBe(0);
      expect(player.favoriteVotesReceived).toBe(0);
    }

    // Prompts for match 2 never repeat match 1's prompts.
    const secondPromptIds = state.chains.map((chain) => chain.promptId);
    expect(new Set(secondPromptIds).size).toBe(3);
    for (const promptId of secondPromptIds) {
      expect(firstPromptIds).not.toContain(promptId);
    }
    expect(state.promptCursor).toBe(6);

    // A fresh match can start normally after a rematch.
    const startedAgain = apply(state, ctx, actorFor(modGm), { type: "gm_start" });
    expect(startedAgain.state.phase).toBe("draw");
    expect(startedAgain.state.currentStepIndex).toBe(0);
    expect(startedAgain.state.rematchNumber).toBe(1);

    // Finishing the second match and rematching again advances prompts further.
    const secondRelayed = playRelay(startedAgain.state, ctx, [p1, p2, p3], {
      correct: false,
    });
    expect(secondRelayed.state.phase).toBe("premiere");
    const secondPodium = runPremiereToPodium(secondRelayed.state, ctx).state;
    expect(secondPodium.phase).toBe("podium");
    const third = apply(secondPodium, ctx, actorFor(modGm), { type: "gm_rematch" }).state;
    expect(third.rematchNumber).toBe(2);
    expect(third.phase).toBe("briefing");
    const thirdPromptIds = third.chains.map((chain) => chain.promptId);
    for (const promptId of thirdPromptIds) {
      expect(secondPromptIds).not.toContain(promptId);
      expect(firstPromptIds).not.toContain(promptId);
    }
    expect(third.promptCursor).toBe(9);
  });

  it("requires manifest minPlayers connected for a rematch and drops departed players", () => {
    const players = playersDraft(4);
    const { ctx, state: briefing } = newGame({ participants: [modGm, ...players] });
    let state = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    state = playRelay(state, ctx, players, { correct: true }).state;
    state = skipToPodium(state, ctx).state;
    expect(state.phase).toBe("podium");

    // Disconnect p2, p3 and p4: only p1 remains connected → rematch rejected.
    let disconnected = state;
    for (const id of ["p2", "p3", "p4"]) {
      disconnected = changeParticipant(disconnected, ctx, {
        type: "disconnected",
        participantId: id,
      }).state;
    }
    expect(
      expectError(disconnected, ctx, actorFor(modGm), { type: "gm_rematch" }),
    ).toBe("Need at least 3 connected players for a rematch.");

    // Reconnect p2 + p3 and have p4 leave: 3 remain connected, p4 is dropped.
    let recovered = changeParticipant(disconnected, ctx, {
      type: "reconnected",
      participantId: "p2",
    }).state;
    recovered = changeParticipant(recovered, ctx, {
      type: "reconnected",
      participantId: "p3",
    }).state;
    recovered = changeParticipant(recovered, ctx, {
      type: "left",
      participantId: "p4",
    }).state;
    expect(playerOf(recovered, "p4").departed).toBe(true);
    const rematched = apply(recovered, ctx, actorFor(modGm), { type: "gm_rematch" });
    state = rematched.state;
    expect(state.phase).toBe("briefing");
    expect(state.playerOrder).toEqual(["p1", "p2", "p3"]);
    expect(state.chains).toHaveLength(3);
    expect(state.relaySteps).toEqual(["draw", "interpret", "identify"]);
    expect(state.players["p4"]).toBeUndefined();
  });

  it("loads custom packs, caps the prompt pool at 60 and skips invalid pack items", () => {
    const customItems = Array.from({ length: 65 }, (_, index) => makePromptItem(index));
    const customPack = makeCustomPack("custom-pack", customItems);
    const created = newGame({
      participants: [modGm, p1, p2, p3],
      packs: [customPack],
      config: { packIds: ["custom-pack"] },
    });
    expect(created.effects).toEqual([]);
    expect(created.state.promptPool).toHaveLength(DOODLEDRIFT_MAX_PROMPT_POOL);
    for (const prompt of created.state.promptPool) {
      expect(prompt.id.startsWith("custom-prompt-")).toBe(true);
    }
    expect(created.state.chains).toHaveLength(3);

    // Invalid items in a pack are skipped silently.
    const mixedPack = makeCustomPack("mixed-pack", [
      makePromptItem(1),
      { id: "broken", prompt: "x", decoys: [] },
      makePromptItem(2),
      "not-an-object",
    ]);
    const mixed = newGame({
      participants: [modGm, p1, p2, p3],
      packs: [mixedPack],
      config: { packIds: ["mixed-pack"] },
    });
    expect(mixed.effects).toEqual([]);
    expect(mixed.state.promptPool).toHaveLength(2);
    expect(mixed.state.promptPool.map((item) => item.id).sort()).toEqual([
      "custom-prompt-1",
      "custom-prompt-2",
    ]);

    // Missing requested pack → warning toast + fallback to built-in prompts.
    const missing = newGame({
      participants: [modGm, p1, p2, p3],
      config: { packIds: ["does-not-exist"] },
    });
    expect(missing.state.promptPool).toHaveLength(60);
    const toast = missing.effects.find(
      (effect): effect is Extract<GameEffect, { type: "toast" }> => effect.type === "toast",
    );
    expect(toast?.level).toBe("warning");
    expect(toast?.message).toContain("Selected pack unavailable");

    // Requesting a built-in pack id resolves even when the provider has no packs.
    const naijaOnly = newGame({
      participants: [modGm, p1, p2, p3],
      config: { packIds: [NAIJA_PROMPTS_PACK.id] },
    });
    expect(naijaOnly.effects).toEqual([]);
    expect(naijaOnly.state.promptPool).toHaveLength(30);
    expect(
      naijaOnly.state.promptPool.every((item) => item.id.startsWith("dd-ng-")),
    ).toBe(true);
  });

  it("wraps around gracefully when a rematch runs past a small prompt pool", () => {
    const smallPack = makeCustomPack(
      "small-pack",
      [makePromptItem(1), makePromptItem(2), makePromptItem(3)],
      { itemCount: 3 },
    );
    const { ctx, state: briefing } = newGame({
      participants: [modGm, p1, p2, p3],
      packs: [smallPack],
      config: { packIds: ["small-pack"] },
    });
    expect(briefing.promptPool).toHaveLength(3);
    const firstIds = briefing.chains.map((chain) => chain.promptId);
    expect(new Set(firstIds).size).toBe(3);
    expect(briefing.promptCursor).toBe(3);

    let state = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    state = playRelay(state, ctx, [p1, p2, p3], { correct: true }).state;
    state = skipToPodium(state, ctx).state;

    // Rematch wraps the cursor and still builds 3 valid chains from the 3-prompt pool.
    const rematched = apply(state, ctx, actorFor(modGm), { type: "gm_rematch" }).state;
    expect(rematched.phase).toBe("briefing");
    expect(rematched.chains).toHaveLength(3);
    expect(rematched.promptPool).toHaveLength(3);
    const secondIds = rematched.chains.map((chain) => chain.promptId);
    expect(new Set(secondIds).size).toBe(3);
    for (const chain of rematched.chains) {
      expect(chain.options).toHaveLength(3);
      expect(chain.options[chain.correctOptionIndex]).toBe(chain.originalPrompt);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Cloudflare DO hibernation safety (JSON round-trip)                      */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · JSON serialization round-trip (DO hibernation safety)", () => {
  it("round-trips the briefing state losslessly through JSON", () => {
    const { state } = newGame({ participants: [modGm, p1, p2, p3] });
    const clone = jsonClone(state);
    expect(clone).toEqual(state);
    expect(JSON.stringify(clone)).toBe(JSON.stringify(state));
    expect(pView(clone, p1)).toEqual(pView(state, p1));
    expect(stageView(clone)).toEqual(stageView(state));
  });

  it("round-trips mid-step states with submissions and timers losslessly", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3, p4],
    });
    let state = submitCurrentStep(started, ctx, [p1, p2]).state;
    expect(state.phase).toBe("draw");
    expect(Object.keys(state.stepSubmissions)).toHaveLength(2);

    let clone = jsonClone(state);
    expect(clone).toEqual(state);
    expect(pView(clone, p1)).toEqual(pView(state, p1));
    expect(pView(clone, modGm)).toEqual(pView(state, modGm));
    // Continuing from the clone yields identical results.
    expect(useTimer(clone, ctx, DOODLEDRIFT_STEP_TIMER_ID)).toEqual(
      useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID),
    );

    // Advance to interpret and add a caption submission before round-tripping again.
    state = submitCurrentStep(state, ctx, [p3, p4]).state;
    expect(state.phase).toBe("interpret");
    state = submitCurrentStep(state, ctx, [p1]).state;
    clone = jsonClone(state);
    expect(clone).toEqual(state);
    expect(viewFor(clone, STAGE_VIEWER)).toEqual(viewFor(state, STAGE_VIEWER));
    expect(apply(clone, ctx, actorFor(modGm), { type: "gm_toggle_pause" })).toEqual(
      apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" }),
    );
  });

  it("round-trips premiere states with votes and pause flags losslessly", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4 });
    let state = nextBeat(premiere, ctx).state;
    state = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = apply(state, ctx, actorFor(p2), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" }).state;
    expect(state.paused).toBe(true);

    const clone = jsonClone(state);
    expect(clone).toEqual(state);
    expect(pView(clone, p1)).toEqual(pView(state, p1));
    expect(pView(clone, modGm)).toEqual(pView(state, modGm));
    expect(useTimer(clone, ctx, DOODLEDRIFT_PREMIERE_TIMER_ID)).toEqual(
      useTimer(state, ctx, DOODLEDRIFT_PREMIERE_TIMER_ID),
    );
    const resumedClone = apply(clone, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    const resumedState = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" });
    expect(resumedClone).toEqual(resumedState);
  });

  it("round-trips the podium state with awards, votes and recaps losslessly", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3 });
    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-2",
      entryIndex: 1,
    }).state;
    state = runPremiereToPodium(state, ctx).state;
    expect(state.phase).toBe("podium");
    expect(state.awards.length).toBeGreaterThan(0);

    const clone = jsonClone(state);
    expect(clone).toEqual(state);
    expect(JSON.stringify(clone)).toBe(JSON.stringify(state));
    expect(pView(clone, p1)).toEqual(pView(state, p1));
    expect(pView(clone, modGm)).toEqual(pView(state, modGm));
    expect(stageView(clone)).toEqual(stageView(state));
    expect(doodleDriftServerModule.getLeaderboard(clone)).toEqual(
      doodleDriftServerModule.getLeaderboard(state),
    );
    expect(doodleDriftServerModule.isFinished(clone)).toBe(true);
    // Rematch from the clone behaves identically.
    expect(apply(clone, ctx, actorFor(modGm), { type: "gm_rematch" })).toEqual(
      apply(state, ctx, actorFor(modGm), { type: "gm_rematch" }),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Adversarial regression fixes                                            */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · adversarial regression fixes", () => {
  it("keeps kicked (departed) players out of solo victories and final standings", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = submitCurrentStep(started, ctx, [p1, p2, p3]).state; // draw
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state; // interpret
    // Only p1 (chain-2 identifier) guesses correctly: p1 = 2, p2 = 1, p3 = 1.
    for (const player of [p1, p2, p3]) {
      const chain = assignedChain(state, 2, player.id);
      const correct = player.id === "p1";
      const choice = correct
        ? chain.correctOptionIndex
        : (chain.correctOptionIndex + 1) % 3;
      state = apply(state, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: choice,
      }).state;
    }
    expect(state.phase).toBe("premiere");
    expect(playerOf(state, "p1").score).toBe(2);
    expect(playerOf(state, "p2").score).toBe(1);
    expect(playerOf(state, "p3").score).toBe(1);

    // p1 leaves (is kicked) before the podium.
    state = changeParticipant(state, ctx, { type: "left", participantId: "p1" }).state;
    const finished = skipToPodium(state, ctx);
    state = finished.state;
    expect(state.phase).toBe("podium");
    expect([...state.winnerIds].sort()).toEqual(["p2", "p3"]);
    expect(state.winnerIds).not.toContain("p1");

    const result = required(commitResults(finished.effects)[0], "missing result").result;
    const standingIds = (result.standings ?? []).map((row) => row.participantId);
    expect([...standingIds].sort()).toEqual(["p2", "p3"]);
    expect(result.standings?.every((row) => row.rank === 1)).toBe(true);
    expect(result.summary).toContain("Grace & Tobi share the Doodle Drift crown");
  });

  it("keeps final standings non-empty when every solo player has departed", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    let state = premiere;
    for (const id of ["p1", "p2", "p3"]) {
      state = changeParticipant(state, ctx, { type: "left", participantId: id }).state;
    }
    const finished = skipToPodium(state, ctx);
    expect(finished.state.phase).toBe("podium");
    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect(result.standings).toHaveLength(3);
  });

  it("removes a kicked player's favorite vote on leave", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    expect(state.favoriteVotes["p1"]).toBe("chain-1");

    state = changeParticipant(state, ctx, { type: "left", participantId: "p1" }).state;
    expect(state.favoriteVotes["p1"]).toBeUndefined();
    expect(pView(state, p2).premiere?.favoriteVoteCount).toBe(0);

    const finished = skipToPodium(state, ctx);
    expect(awardByKey(finished.state.awards, "crowd_favorite")).toBeUndefined();
  });

  it("never pays Crowd Favorite or crowns an all-hidden chain, and features a visible chain", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    let state = apply(premiere, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    state = apply(state, ctx, actorFor(p2), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    for (const entryIndex of [0, 1, 2]) {
      state = apply(state, ctx, actorFor(modGm), {
        type: "gm_hide_entry",
        chainId: "chain-1",
        entryIndex,
      }).state;
    }
    const chain1Before = { ...chainOf(state, "chain-1").pointsAwarded };
    expect(chain1Before).toEqual({ p3: 2, p1: 1, p2: 1 });

    const finished = skipToPodium(state, ctx);
    state = finished.state;
    expect(chainOf(state, "chain-1").pointsAwarded).toEqual(chain1Before);
    for (const id of ["p1", "p2", "p3"]) {
      expect(playerOf(state, id).score).toBe(4);
    }
    expect(awardByKey(state.awards, "crowd_favorite")).toBeUndefined();

    const view = pView(state, p1);
    expect(view.featuredChain?.chainId).not.toBe("chain-1");
    expect(view.featuredChain?.chainId).toBe("chain-2");
  });

  it("never pays Crowd Favorite or crowns an all-timed-out chain, and skips empty Chaos Agent", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = useTimer(started, ctx, DOODLEDRIFT_STEP_TIMER_ID).state; // draw
    state = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID).state; // interpret
    state = useTimer(state, ctx, DOODLEDRIFT_STEP_TIMER_ID).state; // identify
    expect(state.phase).toBe("premiere");
    expect(
      state.chains.every((chain) => chain.entries.every((entry) => entry.timedOut)),
    ).toBe(true);

    state = apply(state, ctx, actorFor(p1), {
      type: "vote_favorite",
      chainId: "chain-1",
    }).state;
    const finished = skipToPodium(state, ctx);
    state = finished.state;

    for (const chain of state.chains) {
      expect(chain.pointsAwarded).toEqual({});
    }
    for (const id of ["p1", "p2", "p3"]) {
      expect(playerOf(state, id).score).toBe(0);
    }
    expect(awardByKey(state.awards, "crowd_favorite")).toBeUndefined();
    expect(awardByKey(state.awards, "chaos_agent")).toBeUndefined();
    expect(state.awards).toEqual([]);
  });

  it("respects hiddenByMod on identify entries when scoring survivor points", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    let state = submitCurrentStep(started, ctx, [p1, p2, p3]).state; // draw
    state = submitCurrentStep(state, ctx, [p1, p2, p3]).state; // interpret
    const p1Chain = assignedChain(state, 2, "p1");
    state = apply(state, ctx, actorFor(p1), {
      type: "submit_guess",
      choiceIndex: p1Chain.correctOptionIndex,
    }).state;
    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: p1Chain.chainId,
      entryIndex: 2,
    }).state;
    expect(state.stepSubmissions[p1Chain.chainId]?.hiddenByMod).toBe(true);

    for (const player of [p2, p3]) {
      const chain = assignedChain(state, 2, player.id);
      state = apply(state, ctx, actorFor(player), {
        type: "submit_guess",
        choiceIndex: chain.correctOptionIndex,
      }).state;
    }
    expect(state.phase).toBe("premiere");

    const hiddenChain = chainOf(state, p1Chain.chainId);
    expect(hiddenChain.entries[2]?.hiddenByMod).toBe(true);
    expect(hiddenChain.survived).toBe(false);
    expect(hiddenChain.pointsAwarded).toEqual({});
    expect(playerOf(state, "p1").correctGuesses).toBe(0);
    // p1 only receives upstream +1 on the two surviving chains.
    expect(playerOf(state, "p1").score).toBe(2);
  });

  it("keeps team podium ties consistent across winningTeamIndex, winnerIds and summary", () => {
    const { ctx, state: briefing } = newGame({
      participants: [modGm, p1, p2, p3, p4],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(started, ctx, [p1, p2, p3, p4], { correct: true });
    const finished = runPremiereToPodium(relayed.state, ctx);
    const view = pView(finished.state, p1);
    expect(view.winningTeamIndex).toBeNull();
    expect([...view.winnerIds].sort()).toEqual(["p1", "p2", "p3", "p4"]);
    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect(result.summary).toBe("Sharks & Eagles share the Doodle Drift crown with 6 pts!");
  });

  it("announces the single tiebreak winner and only their members on uneven team ties", () => {
    const participants = playersDraft(7);
    const { ctx, state: briefing } = newGame({
      participants: [modGm, ...participants],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: {
          p1: "Sharks",
          p2: "Sharks",
          p3: "Sharks",
          p4: "Eagles",
          p5: "Eagles",
          p6: "Eagles",
          p7: "Eagles",
        },
      },
    });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(started, ctx, participants, { correct: true });
    const finished = runPremiereToPodium(relayed.state, ctx);
    const view = pView(finished.state, p1);
    expect(view.winningTeamIndex).toBe(1);
    expect([...view.winnerIds].sort()).toEqual(["p4", "p5", "p6", "p7"]);
    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect(result.summary).toBe("Eagles take the Doodle Drift crown with 12 pts!");
  });

  it("excludes paused time from draw durationMs and Speed Sketcher averages", () => {
    const { ctx, state: created } = newGame({ participants: [modGm, p1, p2, p3] });
    ctx.now = 1_000;
    let state = apply(created, ctx, actorFor(modGm), { type: "gm_start" }).state;

    ctx.now = 2_000;
    state = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" }).state;
    ctx.now = 12_000;
    state = apply(state, ctx, actorFor(modGm), { type: "gm_toggle_pause" }).state;
    expect(state.stepPausedMs).toBe(10_000);

    ctx.now = 13_000;
    state = submitCurrentStep(state, ctx, [p1]).state; // 2s excluding pause
    ctx.now = 15_000;
    state = submitCurrentStep(state, ctx, [p2]).state; // 4s excluding pause
    ctx.now = 17_000;
    state = submitCurrentStep(state, ctx, [p3]).state; // 6s excluding pause
    expect(state.phase).toBe("interpret");

    const relayed = playRelay(state, ctx, [p1, p2, p3], { correct: true });
    const finished = runPremiereToPodium(relayed.state, ctx);
    expect(entryOf(finished.state, "chain-1", 0).durationMs).toBe(2_000);
    expect(entryOf(finished.state, "chain-2", 0).durationMs).toBe(4_000);
    expect(entryOf(finished.state, "chain-3", 0).durationMs).toBe(6_000);
    const speed = awardByKey(finished.state.awards, "speed_sketcher");
    expect(speed?.winnerId).toBe("p1");
    expect(speed?.stat).toBe("2.0s avg sketch");
  });

  it("returns null modPreviews on the podium while still projecting featuredChain", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    const finished = runPremiereToPodium(premiere, ctx);
    expect(finished.state.phase).toBe("podium");
    const modView = pView(finished.state, modGm);
    expect(modView.modPreviews).toBeNull();
    expect(modView.featuredChain).not.toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Novel QA regression fixes                                              */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · novel QA regression fixes", () => {
  it("accepts optional co-GM guard fields on the action schema", () => {
    expect(
      DoodleDriftActionSchema.safeParse({ type: "gm_advance_step", expectedStepIndex: 0 })
        .success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({ type: "gm_advance_step", expectedStepIndex: 6 })
        .success,
    ).toBe(false);
    expect(
      DoodleDriftActionSchema.safeParse({
        type: "gm_next_beat",
        expectedChainIndex: 1,
        expectedBeat: 2,
      }).success,
    ).toBe(true);
    expect(
      DoodleDriftActionSchema.safeParse({ type: "gm_next_chain", expectedChainIndex: 0 })
        .success,
    ).toBe(true);
  });

  it("no-ops stale co-GM guard clicks on gm_advance_step, gm_next_beat and gm_next_chain", () => {
    const { ctx, state: started } = startMatch({ participants: [modGm, p1, p2, p3] });
    expect(started.currentStepIndex).toBe(0);

    const staleAdvance = attempt(started, ctx, actorFor(modGm), {
      type: "gm_advance_step",
      expectedStepIndex: 1,
    });
    expect(staleAdvance.error).toBeUndefined();
    expect(staleAdvance.state).toBe(started);

    const advanced = apply(started, ctx, actorFor(modGm), {
      type: "gm_advance_step",
      expectedStepIndex: 0,
    }).state;
    expect(advanced.currentStepIndex).toBe(1);

    // Double-tap replay of the old guard must not skip the next step.
    const advanceReplay = attempt(advanced, ctx, actorFor(modGm), {
      type: "gm_advance_step",
      expectedStepIndex: 0,
    });
    expect(advanceReplay.error).toBeUndefined();
    expect(advanceReplay.state).toBe(advanced);
    expect(advanced.currentStepIndex).toBe(1);

    const { ctx: premiereCtx, state: premiere } = fullMatchToPremiere({
      count: 3,
      correct: true,
    });
    expect(premiere.premiereChainIndex).toBe(0);
    expect(premiere.premiereRevealStep).toBe(0);

    const staleBeat = attempt(premiere, premiereCtx, actorFor(modGm), {
      type: "gm_next_beat",
      expectedChainIndex: 0,
      expectedBeat: 1,
    });
    expect(staleBeat.error).toBeUndefined();
    expect(staleBeat.state).toBe(premiere);

    const staleChainBeat = attempt(premiere, premiereCtx, actorFor(modGm), {
      type: "gm_next_beat",
      expectedChainIndex: 1,
      expectedBeat: 0,
    });
    expect(staleChainBeat.error).toBeUndefined();
    expect(staleChainBeat.state).toBe(premiere);

    const staleNextChain = attempt(premiere, premiereCtx, actorFor(modGm), {
      type: "gm_next_chain",
      expectedChainIndex: 1,
    });
    expect(staleNextChain.error).toBeUndefined();
    expect(staleNextChain.state).toBe(premiere);

    const beat1 = apply(premiere, premiereCtx, actorFor(modGm), {
      type: "gm_next_beat",
      expectedChainIndex: 0,
      expectedBeat: 0,
    }).state;
    expect(beat1.premiereRevealStep).toBe(1);

    const beatReplay = attempt(beat1, premiereCtx, actorFor(modGm), {
      type: "gm_next_beat",
      expectedChainIndex: 0,
      expectedBeat: 0,
    });
    expect(beatReplay.error).toBeUndefined();
    expect(beatReplay.state).toBe(beat1);
    expect(beat1.premiereRevealStep).toBe(1);

    const chain1 = apply(premiere, premiereCtx, actorFor(modGm), {
      type: "gm_next_chain",
      expectedChainIndex: 0,
    }).state;
    expect(chain1.premiereChainIndex).toBe(1);

    const chainReplay = attempt(chain1, premiereCtx, actorFor(modGm), {
      type: "gm_next_chain",
      expectedChainIndex: 0,
    });
    expect(chainReplay.error).toBeUndefined();
    expect(chainReplay.state).toBe(chain1);
  });

  it("publishes a Squad Standings team leaderboard and team-ranked final standings", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({
      count: 4,
      correct: true,
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });

    // Both squads finish on 4 normalized pts while individual scores differ.
    const tiedPlayers = {
      ...premiere.players,
      p1: { ...playerOf(premiere, "p1"), score: 3 },
      p2: { ...playerOf(premiere, "p2"), score: 1 },
      p3: { ...playerOf(premiere, "p3"), score: 2 },
      p4: { ...playerOf(premiere, "p4"), score: 2 },
    };
    const tied = { ...premiere, players: tiedPlayers };
    const board = doodleDriftServerModule.getLeaderboard({
      ...tied,
      phase: "podium" as const,
    });
    expect(board?.mode).toBe("team");
    expect(board?.title).toBe("Squad Standings");
    expect(board?.unit).toBe("pts");
    expect(board?.entries).toHaveLength(2);
    for (const entry of board?.entries ?? []) {
      expect(entry.rank).toBe(1);
      expect(entry.score).toBe(4);
      expect(entry.teamId).toBeTruthy();
      expect(entry.label).toBe(entry.teamName);
      expect(entry.teamColor).toBeTruthy();
      expect(entry.avatarColor).toBeTruthy();
      expect(entry.badge).toBe("2/2 survived");
      expect(entry.memberIds).toHaveLength(2);
    }

    const finishedTie = skipToPodium(tied, ctx);
    const tieResult = required(
      commitResults(finishedTie.effects)[0],
      "missing tie result",
    ).result;
    for (const id of ["p1", "p2", "p3", "p4"]) {
      const row = required(
        tieResult.standings?.find((entry) => entry.participantId === id),
        `missing standing for ${id}`,
      );
      expect(row.rank).toBe(1);
      expect(row.teamName).toBe(id === "p1" || id === "p2" ? "Sharks" : "Eagles");
    }

    // Uneven squad scores: every member inherits their squad's shared team rank.
    const unevenPlayers = {
      ...premiere.players,
      p1: { ...playerOf(premiere, "p1"), score: 4 },
      p2: { ...playerOf(premiere, "p2"), score: 2 },
      p3: { ...playerOf(premiere, "p3"), score: 2 },
      p4: { ...playerOf(premiere, "p4"), score: 1 },
    };
    const uneven = { ...premiere, players: unevenPlayers };
    const unevenBoard = doodleDriftServerModule.getLeaderboard({
      ...uneven,
      phase: "podium" as const,
    });
    expect(unevenBoard?.entries.map((entry) => [entry.teamName, entry.rank])).toEqual([
      ["Sharks", 1],
      ["Eagles", 2],
    ]);

    const finishedUneven = skipToPodium(uneven, ctx);
    const unevenResult = required(
      commitResults(finishedUneven.effects)[0],
      "missing uneven result",
    ).result;
    const ranksById = Object.fromEntries(
      (unevenResult.standings ?? []).map((row) => [row.participantId, row.rank]),
    );
    expect(ranksById).toEqual({ p1: 1, p2: 1, p3: 2, p4: 2 });
  });

  it("redacts finalGuessText and the Chaos Agent stat when the identify entry is hidden", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: false });
    let state = premiere;
    state = nextBeat(state, ctx).state;
    state = nextBeat(state, ctx).state;
    state = nextBeat(state, ctx).state;
    expect(state.premiereChainIndex).toBe(0);
    expect(state.premiereRevealStep).toBe(3);

    const chain1 = chainOf(state, "chain-1");
    const guessText = required(chain1.finalGuessText, "missing final guess text");
    expect(guessText.length).toBeGreaterThan(0);

    expect(pView(state, p1).premiere?.finalGuessText).toBe(guessText);
    expect(stageView(state).premiere?.finalGuessText).toBe(guessText);
    expect(viewFor(state, playingGmViewerFor(p1)).premiere?.finalGuessText).toBe(
      guessText,
    );

    state = apply(state, ctx, actorFor(modGm), {
      type: "gm_hide_entry",
      chainId: "chain-1",
      entryIndex: 2,
    }).state;

    expect(pView(state, p1).premiere?.finalGuessText).toBeNull();
    expect(stageView(state).premiere?.finalGuessText).toBeNull();
    expect(viewFor(state, playingGmViewerFor(p1)).premiere?.finalGuessText).toBeNull();
    expect(pView(state, p1).premiere?.identifyHidden).toBe(true);
    expect(stageView(state).premiere?.identifyHidden).toBe(true);
    expect(pView(state, modGm).premiere?.identifyHidden).toBe(true);
    expect(pView(state, modGm).premiere?.finalGuessText).toBe(guessText);

    const finished = skipToPodium(state, ctx);
    const chaos = required(
      awardByKey(finished.state.awards, "chaos_agent"),
      "missing chaos_agent award",
    );
    expect(chaos.stat).toBe("Totally derailed");
    expect(chaos.stat).not.toContain(guessText);
  });

  it("excludes kicked players from getLeaderboard entries with an all-departed fallback", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: true });
    let state = skipToPodium(premiere, ctx).state;
    expect(state.phase).toBe("podium");
    state = changeParticipant(state, ctx, {
      type: "left",
      participantId: "p1",
    }).state;

    const board = doodleDriftServerModule.getLeaderboard(state);
    expect(board?.mode).toBe("individual");
    expect(board?.entries.map((entry) => entry.id)).toEqual(["p2", "p3"]);
    expect(board?.entries.every((entry) => entry.rank === 1)).toBe(true);
    expect(board?.entries.every((entry) => entry.score === 4)).toBe(true);

    state = changeParticipant(state, ctx, { type: "left", participantId: "p2" }).state;
    state = changeParticipant(state, ctx, { type: "left", participantId: "p3" }).state;
    const fallbackBoard = doodleDriftServerModule.getLeaderboard(state);
    expect(fallbackBoard?.entries).toHaveLength(3);
  });

  it("DD-1: leaks zero unrevealed points during the premiere and reveals verdicts progressively", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({
      count: 4,
      correct: true,
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });
    expect(premiere.phase).toBe("premiere");
    expect(premiere.premiereRevealStep).toBe(0);

    // Internal state contains finalized scores, but Beat 0 must not leak any of them.
    for (const id of ["p1", "p2", "p3", "p4"]) {
      expect(playerOf(premiere, id).score).toBeGreaterThan(0);
    }

    const beatZeroView = pView(premiere, p1);
    expect(beatZeroView.players.every((player) => player.score === 0)).toBe(true);
    expect(beatZeroView.players.every((player) => player.survivedCount === 0)).toBe(true);
    expect(beatZeroView.players.every((player) => player.correctGuesses === 0)).toBe(true);
    expect(
      beatZeroView.players.every((player) => player.favoriteVotesReceived === 0),
    ).toBe(true);
    expect(
      beatZeroView.teams.every(
        (team) => team.score === 0 && team.rawPoints === 0 && team.chainsRecovered === 0,
      ),
    ).toBe(true);

    const beatZeroBoard = doodleDriftServerModule.getLeaderboard(premiere);
    expect(beatZeroBoard?.mode).toBe("team");
    expect(beatZeroBoard?.entries.every((entry) => entry.score === 0)).toBe(true);
    expect(
      beatZeroBoard?.entries.every((entry) => entry.badge === "0/2 survived"),
    ).toBe(true);

    // Reveal chain 1 beat by beat; only its verdict counts once the final beat lands.
    let state = premiere;
    const chain1 = chainOf(premiere, "chain-1");
    const totalBeats = chain1.entries.length;
    for (let beat = 1; beat <= totalBeats; beat += 1) {
      state = nextBeat(state, ctx).state;
      const view = pView(state, p1);
      const revealed = beat >= totalBeats;
      for (const id of ["p1", "p2", "p3", "p4"]) {
        const expected = revealed ? (chain1.pointsAwarded[id] ?? 0) : 0;
        expect(
          view.players.find((player) => player.id === id)?.score,
          `${id} beat ${beat}`,
        ).toBe(expected);
      }
      const board = doodleDriftServerModule.getLeaderboard(state);
      const sharksBoard = board?.entries.find((entry) => entry.teamName === "Sharks");
      const eaglesBoard = board?.entries.find((entry) => entry.teamName === "Eagles");
      const ownerTeam = chain1.ownerId === "p1" || chain1.ownerId === "p2" ? "Sharks" : "Eagles";
      const ownerEntry = ownerTeam === "Sharks" ? sharksBoard : eaglesBoard;
      expect(ownerEntry?.score, `owner team beat ${beat}`).toBe(
        revealed ? Object.values(chain1.pointsAwarded).reduce((a, b) => a + b, 0) : 0,
      );
    }

    // Revealing chain 2 accumulates chain 1 + chain 2.
    const chain2 = chainOf(premiere, "chain-2");
    let revealGuard = 0;
    while (
      state.premiereChainIndex !== 1 ||
      state.premiereRevealStep < chain2.entries.length
    ) {
      state = nextBeat(state, ctx).state;
      revealGuard += 1;
      if (revealGuard > 20) throw new Error("Premiere failed to reveal chain 2");
    }
    const afterTwo = pView(state, p1);
    for (const id of ["p1", "p2", "p3", "p4"]) {
      const expected =
        (chain1.pointsAwarded[id] ?? 0) + (chain2.pointsAwarded[id] ?? 0);
      expect(afterTwo.players.find((player) => player.id === id)?.score).toBe(expected);
    }

    // Full finalized scores appear on the podium.
    const finished = runPremiereToPodium(premiere, ctx).state;
    const podiumView = pView(finished, p1);
    for (const id of ["p1", "p2", "p3", "p4"]) {
      expect(podiumView.players.find((player) => player.id === id)?.score).toBe(
        playerOf(finished, id).score,
      );
    }
  });

  it("DD-2: getLeaderboard only shares squad ranks when both score and rawPoints tie", () => {
    const participants = playersDraft(7);
    const { ctx, state: briefing } = newGame({
      participants: [modGm, ...participants],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: {
          p1: "Sharks",
          p2: "Sharks",
          p3: "Sharks",
          p4: "Eagles",
          p5: "Eagles",
          p6: "Eagles",
          p7: "Eagles",
        },
      },
    });
    const started = apply(briefing, ctx, actorFor(modGm), { type: "gm_start" }).state;
    const relayed = playRelay(started, ctx, participants, { correct: true });
    const finished = runPremiereToPodium(relayed.state, ctx).state;
    // 3v4 all-correct: Sharks 12 normalized / 12 raw, Eagles 12 normalized / 16 raw.
    const board = doodleDriftServerModule.getLeaderboard(finished);
    expect(board?.entries.map((entry) => [entry.teamName, entry.score, entry.rank])).toEqual(
      [
        ["Eagles", 12, 1],
        ["Sharks", 12, 2],
      ],
    );
    const result = required(
      commitResults(runPremiereToPodium(relayed.state, ctx).effects)[0],
      "missing result",
    ).result;
    const ranksById = Object.fromEntries(
      (result.standings ?? []).map((row) => [row.participantId, row.rank]),
    );
    expect(ranksById).toEqual({ p1: 2, p2: 2, p3: 2, p4: 1, p5: 1, p6: 1, p7: 1 });
  });

  it("DD-3: excludes departed players from podium standings, leaderboard and awards", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4, correct: true });
    const departedPlayer = playerOf(premiere, "p1");
    const p1Chain = chainOwnedBy(premiere, "p1");
    const patched: DoodleDriftState = {
      ...premiere,
      players: {
        ...premiere.players,
        p1: {
          ...departedPlayer,
          score: 99,
          correctGuesses: 5,
          survivedCount: 9,
          departed: true,
        },
      },
      favoriteVotes: { p2: p1Chain.chainId },
    };
    const finished = skipToPodium(patched, ctx);
    const state = finished.state;
    expect(state.phase).toBe("podium");
    expect(state.awards.every((award) => award.winnerId !== "p1")).toBe(true);
    expect(awardByKey(state.awards, "crowd_favorite")).toBeUndefined();

    const view = pView(state, p2);
    // Departed players are filtered out of the projected roster, but chain
    // attribution names below still resolve from state.players.
    expect(view.players.find((player) => player.id === "p1")).toBeUndefined();
    expect(view.winnerIds).not.toContain("p1");
    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect(result.standings?.some((row) => row.participantId === "p1")).toBe(false);
    // Premiere chain attribution names still resolve departed players.
    const recapWithP1 = view.podiumRecaps.find((recap) =>
      recap.contributorNames.includes(departedPlayer.nickname),
    );
    expect(recapWithP1).toBeDefined();
  });

  it("dedupes prompts and decoys after NFC normalization", () => {
    const nfcItem = {
      id: "nfc-prompt",
      prompt: "Caf\u00E9 rescue",
      decoys: ["Cafe\u0301 rescue", "Cafe rescue", "A rainy bus stop"],
      difficulty: "medium",
    };
    const pack = makeCustomPack("nfc-pack", [nfcItem]);
    const { state } = startMatch({
      participants: [modGm, p1, p2],
      packs: [pack],
      config: { packIds: ["nfc-pack"] },
    });
    const chain = required(state.chains[0], "missing chain");
    const normalizedKeys = chain.options.map((option) =>
      option.trim().toLowerCase().normalize("NFC"),
    );
    expect(new Set(normalizedKeys).size).toBe(3);
    expect(normalizedKeys).toContain("caf\u00E9 rescue");
    expect(chain.options.some((option) => option.includes("\u0301"))).toBe(false);
    expect(chain.originalPrompt).toBe("Caf\u00E9 rescue");
  });


  it("DD-GHOST: omits a 0-score moderating GM from players on TV Relay and podium views", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, playingGm, p1, p2],
    });
    expect(started.players[playingGm.id]).toBeDefined();
    const moderated = changeParticipant(started, ctx, {
      type: "gm_changed",
      participantId: playingGm.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderated.players[playingGm.id]?.score).toBe(0);

    const relayTv = stageView(moderated);
    expect(relayTv.players.map((player) => player.id)).not.toContain(playingGm.id);
    expect([...relayTv.players.map((player) => player.id)].sort()).toEqual(["p1", "p2"]);

    const finished = skipToPodium(moderated, ctx).state;
    expect(finished.phase).toBe("podium");
    const podiumTv = stageView(finished);
    expect(podiumTv.players.map((player) => player.id)).not.toContain(playingGm.id);
    expect(pView(finished, p1).players.map((player) => player.id)).not.toContain(
      playingGm.id,
    );
  });

  it("DD-STALE-WINNERS: kicking a podium champion recomputes winnerIds and awards", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 4, correct: true });
    const p1Chain = chainOwnedBy(premiere, "p1");
    const patched: DoodleDriftState = {
      ...premiere,
      players: {
        ...premiere.players,
        p1: { ...playerOf(premiere, "p1"), score: 99, correctGuesses: 5, survivedCount: 9 },
        p2: { ...playerOf(premiere, "p2"), score: 10, correctGuesses: 1, survivedCount: 1 },
        p3: { ...playerOf(premiere, "p3"), score: 1, correctGuesses: 0, survivedCount: 0 },
        p4: { ...playerOf(premiere, "p4"), score: 1, correctGuesses: 0, survivedCount: 0 },
      },
      favoriteVotes: { p2: p1Chain.chainId },
    };
    const finished = skipToPodium(patched, ctx).state;
    expect(finished.phase).toBe("podium");
    expect(finished.winnerIds).toEqual(["p1"]);
    expect(awardByKey(finished.awards, "mind_reader")?.winnerId).toBe("p1");
    expect(awardByKey(finished.awards, "crowd_favorite")?.winnerId).toBe("p1");

    const kicked = changeParticipant(finished, ctx, {
      type: "left",
      participantId: "p1",
    }).state;
    expect(kicked.phase).toBe("podium");
    expect(kicked.winnerIds).toEqual(["p2"]);
    expect(kicked.winnerIds).not.toContain("p1");
    for (const award of kicked.awards) {
      expect(award.winnerId).not.toBe("p1");
    }
    expect(awardByKey(kicked.awards, "mind_reader")?.winnerId).toBe("p2");
    expect(awardByKey(kicked.awards, "crowd_favorite")).toBeUndefined();

    const view = pView(kicked, p2);
    expect(view.winnerIds).toEqual(["p2"]);
    expect(view.awards.every((award) => award.winnerId !== "p1")).toBe(true);
  });

  it("DD-MOD0: excludes a 0-score moderating GM from squad size normalization", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({
      count: 4,
      correct: false,
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles", p4: "Eagles" },
      },
    });
    const patched: DoodleDriftState = {
      ...premiere,
      players: {
        ...premiere.players,
        p1: { ...playerOf(premiere, "p1"), score: 4 },
        p2: { ...playerOf(premiere, "p2"), score: 0 },
        p3: { ...playerOf(premiere, "p3"), score: 3 },
        p4: { ...playerOf(premiere, "p4"), score: 3 },
      },
    };
    const moderated = changeParticipant(patched, ctx, {
      type: "gm_changed",
      participantId: "p2",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const finished = skipToPodium(moderated, ctx);
    const podium = finished.state;
    expect(podium.phase).toBe("podium");

    const board = doodleDriftServerModule.getLeaderboard(podium);
    expect(board?.entries.map((entry) => [entry.teamName, entry.score, entry.rank])).toEqual(
      [
        ["Sharks", 4, 1],
        ["Eagles", 3, 2],
      ],
    );
    expect(board?.entries.find((entry) => entry.teamName === "Sharks")?.memberIds).toEqual([
      "p1",
    ]);
    expect(podium.winnerIds).toEqual(["p1"]);
    expect(podium.winningTeamIndex).toBe(0);

    const result = required(commitResults(finished.effects)[0], "missing result").result;
    const byId = Object.fromEntries(
      (result.standings ?? []).map((row) => [row.participantId, row]),
    );
    expect(byId.p2).toBeUndefined();
    expect(byId.p1).toMatchObject({ rank: 1, rawScore: 4 });
    expect(byId.p3).toMatchObject({ rank: 2, rawScore: 3 });
    expect(byId.p4).toMatchObject({ rank: 2, rawScore: 3 });
  });

  it("DD-MOD0: excludes a 0-score moderating GM from winnerIds, leaderboard and final standings", () => {
    const { ctx, state: premiere } = fullMatchToPremiere({ count: 3, correct: false });
    expect(playerOf(premiere, "p1").score).toBe(0);
    const moderated = changeParticipant(premiere, ctx, {
      type: "gm_changed",
      participantId: "p1",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const finished = skipToPodium(moderated, ctx);
    const podium = finished.state;
    expect(podium.phase).toBe("podium");
    expect([...podium.winnerIds].sort()).toEqual(["p2", "p3"]);
    expect(podium.winnerIds).not.toContain("p1");

    const view = pView(podium, p2);
    expect([...view.winnerIds].sort()).toEqual(["p2", "p3"]);
    const board = doodleDriftServerModule.getLeaderboard(podium);
    expect(board?.entries.map((entry) => entry.id).sort()).toEqual(["p2", "p3"]);
    expect(board?.entries.every((entry) => entry.rank === 1)).toBe(true);

    const result = required(commitResults(finished.effects)[0], "missing result").result;
    expect((result.standings ?? []).map((row) => row.participantId).sort()).toEqual([
      "p2",
      "p3",
    ]);
    expect(result.standings?.every((row) => row.rank === 1)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 9 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Doodle Drift · Round 9 regressions", () => {
  it("DD-ALLZERO-RESULT: omits champion highlights and reports nobody scored when all scores are zero", () => {
    const { ctx, state: started } = startMatch({
      participants: [modGm, p1, p2, p3],
    });
    const ended = apply(started, ctx, actorFor(modGm), { type: "gm_end_match" });
    expect(ended.state.phase).toBe("podium");
    const result = required(commitResults(ended.effects)[0], "missing result").result;
    expect(result.summary).toBe("Doodle Drift complete — nobody scored!");
    expect(
      (result.highlights ?? []).some(
        (highlight) => highlight.label === "Champion" || highlight.label === "Winning squad",
      ),
    ).toBe(false);
    expect((result.highlights ?? []).some((h) => h.label === "Chains survived")).toBe(true);

    const teams = startMatch({
      participants: [modGm, p1, p2, p3],
      config: {
        mode: "teams",
        teamCount: 2,
        teamNames: ["Sharks", "Eagles"],
        teamAssignments: { p1: "Sharks", p2: "Sharks", p3: "Eagles" },
      },
    });
    const teamsEnded = apply(teams.state, teams.ctx, actorFor(modGm), {
      type: "gm_end_match",
    });
    const teamsResult = required(
      commitResults(teamsEnded.effects)[0],
      "missing result",
    ).result;
    expect(teamsResult.summary).toBe("Doodle Drift complete — nobody scored!");
    expect(
      (teamsResult.highlights ?? []).some(
        (highlight) => highlight.label === "Champion" || highlight.label === "Winning squad",
      ),
    ).toBe(false);
    expect(
      (teamsResult.highlights ?? []).some((h) => h.label === "Chains survived"),
    ).toBe(true);
  });

  it("DD-REMATCH-GATE: exposes canRematch matching the engine gate when a scored GM moderates", () => {
    const players = [playingGm, p1, p2];
    const { ctx, state: started } = startMatch({
      participants: [modGm, ...players],
    });
    const relayed = playRelay(started, ctx, players, { correct: true });
    const podium = skipToPodium(relayed.state, ctx).state;
    expect(podium.phase).toBe("podium");
    expect(playerOf(podium, "pgm").score).toBeGreaterThan(0);
    expect(pView(podium, p1).canRematch).toBe(true);

    const moderated = changeParticipant(podium, ctx, {
      type: "gm_changed",
      participantId: "pgm",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const view = pView(moderated, p1);
    // The scored moderating GM still appears in players but cannot count toward
    // the rematch gate.
    expect(view.players.some((player) => player.id === "pgm")).toBe(true);
    expect(view.canRematch).toBe(false);
    expect(
      expectError(moderated, ctx, actorFor(modGm), { type: "gm_rematch" }),
    ).toBe("Need at least 3 connected players for a rematch.");
  });
});
