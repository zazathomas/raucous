import type {
  ContentPackFull,
  ContentPackMeta,
  WavelengthSpectrum,
} from "@raucous/shared";
import { TEAM_PRESETS, WavelengthSpectrumSchema } from "@raucous/shared";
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
import type { WavelengthAction, WavelengthConfig, WavelengthView } from "../shared/index.js";
import {
  DEFAULT_WAVELENGTH_CONFIG,
  WAVELENGTH_BUILTIN_PACK_IDS,
  WAVELENGTH_DEFAULT_PACK_IDS,
  WAVELENGTH_MANIFEST,
  WavelengthActionSchema,
  WavelengthConfigSchema,
  wavelengthActionLatchKey,
  wavelengthActiveTeamChipLabel,
  wavelengthCanFireLatch,
  wavelengthPointsForTier,
  wavelengthRoleLabel,
  wavelengthTierForDistance,
  wavelengthTierLabel,
} from "../shared/index.js";
import {
  createInitialState,
  getBuiltinWavelengthPack,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  isPlayableWavelengthSpectrum,
  projectState,
  WAVELENGTH_BUILTIN_PACKS,
  WAVELENGTH_TIMER_ID,
  wavelengthServerModule,
} from "../server/index.js";
import type { WavelengthState } from "../server/index.js";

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
const EVE = participant("eve", { nickname: "Eve", avatarColor: "rust", avatarIcon: "op_blitz" });
const FIN = participant("fin", { nickname: "Fin", avatarColor: "plum", avatarIcon: "op_chill" });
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
  const allPacks = options.packs ?? WAVELENGTH_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "WAVE",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<WavelengthConfig> = {}): WavelengthConfig {
  return WavelengthConfigSchema.parse({ ...DEFAULT_WAVELENGTH_CONFIG, ...partial });
}

function setup(
  participants: readonly GameParticipant[],
  configPartial: Partial<WavelengthConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; config: WavelengthConfig; initial: WavelengthState; effects: GameEffect[] } {
  const ctx = makeCtx(participants, options);
  const config = parseConfig(configPartial);
  const result = createInitialState(ctx, config);
  return { ctx, config, initial: result.state, effects: result.effects ?? [] };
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

function parseAction(action: WavelengthAction): WavelengthAction {
  return WavelengthActionSchema.parse(action);
}

function tryAct(
  ctx: GameContext,
  state: WavelengthState,
  actor: GameActor,
  action: WavelengthAction,
) {
  return handleAction(ctx, state, actor, parseAction(action));
}

function act(
  ctx: GameContext,
  state: WavelengthState,
  actor: GameActor,
  action: WavelengthAction,
): { state: WavelengthState; effects: GameEffect[] } {
  const result = handleAction(ctx, state, actor, parseAction(action));
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return { state: result.state, effects: result.effects ?? [] };
}

function view(
  state: WavelengthState,
  viewer: StateViewer,
): WavelengthView {
  return projectState(state, viewer);
}

function cueCues(effects: readonly GameEffect[]): string[] {
  return effects
    .filter((e): e is Extract<GameEffect, { type: "cue_sound" }> => e.type === "cue_sound")
    .map((e) => e.cue);
}

/** A position at a fixed distance away from target that stays inside 0..100. */
function offsetPosition(target: number, delta: number): number {
  const offset = Math.abs(delta);
  const direction = delta < 0 ? -1 : 1;
  const forward = target + direction * offset;
  if (forward >= 0 && forward <= 100) return forward;
  return target - direction * offset;
}

function guessPos(target: number, distance: number): number {
  const forward = target + distance;
  if (forward <= 100) return forward;
  return target - distance;
}

const TEAM_CONFIG = {
  mode: "teams" as const,
  totalRounds: 2,
  teamCount: 2,
  useRoomTeams: false,
  enableStealBet: true,
  teamAssignments: {
    ada: TEAM_PRESETS[0].id,
    ben: TEAM_PRESETS[0].id,
    cy: TEAM_PRESETS[1].id,
    dee: TEAM_PRESETS[1].id,
  },
};

/* -------------------------------------------------------------------------- */
/* 1. Manifest, schemas & packs                                               */
/* -------------------------------------------------------------------------- */

describe("manifest, config & built-in packs", () => {
  it("exposes the exact On The Dial manifest", () => {
    expect(WAVELENGTH_MANIFEST.id).toBe("wavelength");
    expect(WAVELENGTH_MANIFEST.name).toBe("On The Dial");
    expect(WAVELENGTH_MANIFEST.tagline).toBe("Give one clue. Read the room. Hit the bullseye.");
    expect(WAVELENGTH_MANIFEST.description).toBe(
      "One psychic sees the secret spot on an outrageous spectrum and gives a single clue. Everyone else slides their dial to match their mind — then the shutter sweeps open for bullseye glory.",
    );
    expect(WAVELENGTH_MANIFEST.icon).toBe("gauge");
    expect(WAVELENGTH_MANIFEST.accentColor).toBe("#E05A47");
    expect(WAVELENGTH_MANIFEST.minPlayers).toBe(2);
    expect(WAVELENGTH_MANIFEST.maxPlayers).toBe(16);
    expect(WAVELENGTH_MANIFEST.supportsLeaderboard).toBe(true);
    expect(WAVELENGTH_MANIFEST.supportsTeams).toBe(true);
    expect(WAVELENGTH_MANIFEST.supportsBigScreen).toBe(true);
    expect(WAVELENGTH_MANIFEST.supportsPlayingGm).toBe(true);
    expect(WAVELENGTH_MANIFEST.rules).toHaveLength(3);
    expect(WAVELENGTH_MANIFEST.rules?.[0]).toContain("Psychic");
    expect((rootExports as Record<string, unknown>).WAVELENGTH_MANIFEST).toBeDefined();
  });

  it("validates config and action schemas with spec defaults", () => {
    const parsed = WavelengthConfigSchema.parse({});
    expect(parsed.mode).toBe("solo");
    expect(parsed.useRoomTeams).toBe(true);
    expect(parsed.totalRounds).toBe(6);
    expect(parsed.clueTimeSec).toBe(45);
    expect(parsed.guessTimeSec).toBe(35);
    expect(parsed.betTimeSec).toBe(20);
    expect(parsed.enableStealBet).toBe(true);
    expect(parsed.packIds).toEqual([]);
    expect(parsed.teamCount).toBe(2);

    expect(DEFAULT_WAVELENGTH_CONFIG.packIds).toEqual([...WAVELENGTH_DEFAULT_PACK_IDS]);

    expect(WavelengthConfigSchema.safeParse({ totalRounds: 1 }).success).toBe(false);
    expect(WavelengthConfigSchema.safeParse({ totalRounds: 17 }).success).toBe(false);
    expect(WavelengthConfigSchema.safeParse({ clueTimeSec: 10 }).success).toBe(false);
    expect(WavelengthConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);

    expect(WavelengthActionSchema.safeParse({ type: "submit_clue", clue: "" }).success).toBe(false);
    expect(
      WavelengthActionSchema.safeParse({ type: "submit_clue", clue: "a".repeat(101) }).success,
    ).toBe(false);
    expect(
      WavelengthActionSchema.safeParse({ type: "set_guess", position: 101 }).success,
    ).toBe(false);
    expect(
      WavelengthActionSchema.safeParse({ type: "set_guess", position: 50, locked: true }).success,
    ).toBe(true);
    expect(
      WavelengthActionSchema.safeParse({ type: "submit_bet", side: "middle" }).success,
    ).toBe(false);
    expect(WavelengthActionSchema.safeParse({ type: "submit_bet", side: "left" }).success).toBe(
      true,
    );
    expect(WavelengthActionSchema.safeParse({ type: "next_round" }).success).toBe(true);
    expect(WavelengthActionSchema.safeParse({ type: "skip_psychic" }).success).toBe(true);
    expect(WavelengthActionSchema.safeParse({ type: "force_reveal" }).success).toBe(true);
  });

  it("ships 5 enriched built-in packs with 164 unique spectra", () => {
    expect(WAVELENGTH_BUILTIN_PACKS).toHaveLength(5);
    expect(WAVELENGTH_BUILTIN_PACK_IDS).toHaveLength(5);

    const seenIds = new Set<string>();
    let total = 0;
    const categories: Record<string, number> = {};

    for (const pack of WAVELENGTH_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("wavelength");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items.length).toBeGreaterThanOrEqual(32);
      expect(pack.items.length).toBeLessThanOrEqual(34);
      expect(pack.itemCount).toBe(pack.items.length);
      categories[pack.category] = (categories[pack.category] ?? 0) + 1;
      total += pack.items.length;

      for (const item of pack.items) {
        expect(WavelengthSpectrumSchema.safeParse(item).success).toBe(true);
        expect(isPlayableWavelengthSpectrum(item)).toBe(true);
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);
        expect(item.leftLabel.toLowerCase()).not.toBe(item.rightLabel.toLowerCase());
      }
    }

    expect(total).toBe(164);
    expect(categories["Naija Edition"]).toBe(2);
    expect(categories["Global"]).toBe(2);
    expect(categories["After Dark"]).toBe(1);

    const hasPair = (packId: string, left: string, right: string) =>
      getBuiltinWavelengthPack(packId)?.items.some(
        (item) => item.leftLabel === left && item.rightLabel === right,
      ) ?? false;

    expect(hasPair("wavelength-naija-culture", "Lagos Mainland", "VI / Ikoyi")).toBe(true);
    expect(hasPair("wavelength-naija-culture", "Sapa", "Soft Life")).toBe(true);
    expect(hasPair("wavelength-global-vibes", "Cold", "Hot")).toBe(true);
    expect(hasPair("wavelength-dating-radar", "Green Flag", "Instant Block")).toBe(true);
    expect(hasPair("wavelength-food-pop", "Midnight Snack", "5-Star Feast")).toBe(true);
    expect(hasPair("wavelength-after-dark", "Acceptable at 9am", "Only at 2am")).toBe(true);
    expect(getBuiltinWavelengthPack("nope")).toBeNull();
  });

  it("keeps every spectrum pole unique across all packs and legible on TV and phone", () => {
    const seenPairKeys = new Map<string, string>();
    const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

    for (const pack of WAVELENGTH_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const left = item.leftLabel.trim();
        const right = item.rightLabel.trim();
        expect(left.length).toBeGreaterThan(0);
        expect(right.length).toBeGreaterThan(0);
        expect(left.length).toBeLessThanOrEqual(26);
        expect(right.length).toBeLessThanOrEqual(26);

        // Order-insensitive key catches both duplicate and reversed-duplicate pairs.
        const key = [normalize(left), normalize(right)].sort().join(" || ");
        const existing = seenPairKeys.get(key);
        expect(existing, `duplicate spectrum pair: ${item.id} (${left} / ${right})`).toBeUndefined();
        seenPairKeys.set(key, item.id);
      }
    }
  });

  it("scores exact tier thresholds and labels", () => {
    expect(wavelengthTierForDistance(0)).toBe("bullseye");
    expect(wavelengthTierForDistance(4.5)).toBe("bullseye");
    expect(wavelengthTierForDistance(4.6)).toBe("close");
    expect(wavelengthTierForDistance(11.5)).toBe("close");
    expect(wavelengthTierForDistance(11.6)).toBe("near");
    expect(wavelengthTierForDistance(19.5)).toBe("near");
    expect(wavelengthTierForDistance(19.6)).toBe("miss");
    expect(wavelengthPointsForTier("bullseye")).toBe(4);
    expect(wavelengthPointsForTier("close")).toBe(3);
    expect(wavelengthPointsForTier("near")).toBe(2);
    expect(wavelengthPointsForTier("miss")).toBe(0);
    expect(wavelengthTierLabel("bullseye")).toBe("Bullseye");
    expect(wavelengthTierLabel("miss")).toBe("Miss");
  });

  it("rejects degenerate spectra", () => {
    expect(
      isPlayableWavelengthSpectrum({
        id: "bad",
        leftLabel: "Cold",
        rightLabel: "cold",
        category: "Global",
        difficulty: "easy",
      }),
    ).toBe(false);
    expect(
      isPlayableWavelengthSpectrum({
        id: "bad2",
        leftLabel: " ",
        rightLabel: "Hot",
        category: "Global",
        difficulty: "easy",
      }),
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Solo full loop                                                          */
/* -------------------------------------------------------------------------- */

describe("solo mode full loop", () => {
  it("plays two solos through reveal, scoring, synergy and podium", () => {
    const { ctx, initial, effects } = setup([ADA, BEN, CY, DEE, MOD_GM], {
      mode: "solo",
      totalRounds: 2,
    });

    expect(initial.phase).toBe("clue");
    expect(initial.soloPsychicCursor).toBe(1);
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.targetPos).not.toBeNull();
    expect(initial.targetPos!).toBeGreaterThanOrEqual(12);
    expect(initial.targetPos!).toBeLessThanOrEqual(88);
    expect(effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 45000,
      label: "Clue timer",
    });
    expect(cueCues(effects)).toEqual(["turn_start"]);

    const target1 = initial.targetPos!;

    // Strict secret projection during clue.
    expect(view(initial, viewerOf(ADA)).targetPos).toBe(target1);
    expect(view(initial, viewerOf(ADA)).canSubmitClue).toBe(true);
    expect(view(initial, viewerOf(BEN)).targetPos).toBeNull();
    expect(view(initial, viewerOf(BEN)).canSubmitClue).toBe(false);
    expect(view(initial, viewerOf(MOD_GM)).targetPos).toBe(target1);
    expect(view(initial, STAGE_VIEWER).targetPos).toBeNull();

    // Only the Psychic can submit the clue.
    expect(tryAct(ctx, initial, actorOf(BEN), { type: "submit_clue", clue: "nope" }).error).toBeDefined();

    const clue = act(ctx, initial, actorOf(ADA), {
      type: "submit_clue",
      clue: "  Sunday morning after payday  ",
    });
    expect(clue.state.phase).toBe("guess");
    expect(clue.state.clue).toBe("Sunday morning after payday");
    expect(clue.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 35000,
      label: "Guess timer",
    });
    expect(cueCues(clue.effects)).toEqual(["tick"]);

    // Psychic cannot guess their own clue.
    expect(
      tryAct(ctx, clue.state, actorOf(ADA), { type: "set_guess", position: target1 }).error,
    ).toBeDefined();

    const s1 = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: false,
    });
    expect(s1.state.phase).toBe("guess");
    expect(view(s1.state, viewerOf(BEN)).myGuessPosition).toBe(target1);
    expect(view(s1.state, viewerOf(ADA)).myGuessPosition).toBeNull();
    const benWhileGuessing = view(s1.state, viewerOf(BEN));
    expect(benWhileGuessing.targetPos).toBeNull();
    expect(benWhileGuessing.guessers).toHaveLength(3);
    for (const guessDraft of benWhileGuessing.guessers) {
      expect("position" in guessDraft).toBe(false);
    }
    expect(benWhileGuessing.guessers.find((g) => g.participantId === "ben")?.locked).toBe(false);

    const s2 = act(ctx, s1.state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    expect(s2.state.phase).toBe("guess");

    const s3 = act(ctx, s2.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target1, 8),
      locked: true,
    });
    expect(s3.state.phase).toBe("guess");

    const s4 = act(ctx, s3.state, actorOf(DEE), {
      type: "set_guess",
      position: guessPos(target1, 15),
      locked: true,
    });
    expect(s4.state.phase).toBe("reveal");
    expect(s4.effects).toContainEqual({
      type: "clear_timer",
      timerId: WAVELENGTH_TIMER_ID,
    });
    expect(cueCues(s4.effects)).toEqual(["shutter_reveal", "fanfare"]);

    const result = s4.state.roundResult!;
    expect(result.roundNumber).toBe(1);
    expect(result.tier).toBe("bullseye");
    expect(result.guessPoints).toBe(9);
    expect(result.synergyPoints).toBe(3);
    expect(result.guesses).toHaveLength(3);
    expect(result.guesses.find((g) => g.participantId === "ben")?.tier).toBe("bullseye");
    expect(result.guesses.find((g) => g.participantId === "cy")?.tier).toBe("close");
    expect(result.guesses.find((g) => g.participantId === "dee")?.tier).toBe("near");
    expect(s4.state.participantScores).toEqual({ ada: 3, ben: 4, cy: 3, dee: 2 });

    // Reveal leaks target + results to everyone (including the stage).
    const stageReveal = view(s4.state, STAGE_VIEWER);
    expect(stageReveal.targetPos).toBe(target1);
    expect(stageReveal.roundResult?.guesses).toHaveLength(3);
    expect(view(s4.state, viewerOf(BEN)).roundResult?.tier).toBe("bullseye");
    expect(view(s4.state, viewerOf(BEN)).canNextRound).toBe(false);
    expect(view(s4.state, viewerOf(ADA)).canNextRound).toBe(true);
    expect(view(s4.state, viewerOf(MOD_GM)).canNextRound).toBe(true);

    const leaderboard = getLeaderboard(s4.state)!;
    expect(leaderboard.mode).toBe("individual");
    expect(leaderboard.entries.map((e) => e.label)).toEqual(["Ben", "Ada", "Cy", "Dee"]);
    expect(leaderboard.entries.map((e) => e.score)).toEqual([4, 3, 3, 2]);
    expect(leaderboard.entries[0]?.delta).toBe(4);

    // Only the Psychic or a GM can advance.
    expect(tryAct(ctx, s4.state, actorOf(BEN), { type: "next_round" }).error).toBeDefined();

    const r2 = act(ctx, s4.state, actorOf(ADA), { type: "next_round" });
    expect(r2.state.phase).toBe("clue");
    expect(r2.state.roundIndex).toBe(1);
    expect(r2.state.currentPsychicId).toBe("ben");
    expect(r2.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 45000,
      label: "Clue timer",
    });
    expect(cueCues(r2.effects)).toEqual(["turn_start"]);

    const target2 = r2.state.targetPos!;
    const clue2 = act(ctx, r2.state, actorOf(BEN), {
      type: "submit_clue",
      clue: "Payday Friday",
    });
    const g1 = act(ctx, clue2.state, actorOf(ADA), {
      type: "set_guess",
      position: target2,
      locked: true,
    });
    const g2 = act(ctx, g1.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target2, 8),
      locked: true,
    });
    const g3 = act(ctx, g2.state, actorOf(DEE), {
      type: "set_guess",
      position: guessPos(target2, 15),
      locked: true,
    });
    expect(g3.state.phase).toBe("reveal");
    expect(g3.state.roundResult?.roundNumber).toBe(2);

    const finished = act(ctx, g3.state, actorOf(BEN), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    expect(isFinished(finished.state)).toBe(true);
    expect(cueCues(finished.effects)).toContain("fanfare");
    const commit = finished.effects.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("wavelength");
      expect(commit.result.standings).toHaveLength(4);
      expect(commit.result.standings.map((s) => s.participantId)).toContain("ada");
    }

    const podiumView = view(finished.state, STAGE_VIEWER);
    expect(podiumView.podium?.winnerLabel).toContain("tie");
    expect(podiumView.targetPos).toBe(target2);
    expect(podiumView.roundResult?.roundNumber).toBe(2);
    expect(getLeaderboard(finished.state)?.entries[0]?.score).toBe(7);
    expect(wavelengthServerModule.isFinished(finished.state)).toBe(true);
  });

  it("awards partial synergy for close hits and zero for all-miss rounds", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE], {
      mode: "solo",
      totalRounds: 2,
    });
    const target1 = initial.targetPos!;

    const clue1 = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Tuesday" });
    const b1 = act(ctx, clue1.state, actorOf(BEN), {
      type: "set_guess",
      position: guessPos(target1, 8),
      locked: true,
    });
    const c1 = act(ctx, b1.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target1, 30),
      locked: true,
    });
    const d1 = act(ctx, c1.state, actorOf(DEE), {
      type: "set_guess",
      position: guessPos(target1, 35),
      locked: true,
    });
    expect(d1.state.phase).toBe("reveal");
    expect(d1.state.roundResult?.tier).toBe("close");
    expect(d1.state.roundResult?.synergyPoints).toBe(1);
    expect(d1.state.participantScores).toEqual({ ada: 1, ben: 3 });
    expect(cueCues(d1.effects)).toEqual(["shutter_reveal", "correct"]);

    const r2 = act(ctx, d1.state, actorOf(ADA), { type: "next_round" });
    const target2 = r2.state.targetPos!;
    const clue2 = act(ctx, r2.state, actorOf(BEN), { type: "submit_clue", clue: "Blah" });
    const a2 = act(ctx, clue2.state, actorOf(ADA), {
      type: "set_guess",
      position: guessPos(target2, 30),
      locked: true,
    });
    const c2 = act(ctx, a2.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target2, 35),
      locked: true,
    });
    const d2 = act(ctx, c2.state, actorOf(DEE), {
      type: "set_guess",
      position: guessPos(target2, 40),
      locked: true,
    });
    expect(d2.state.phase).toBe("reveal");
    expect(d2.state.roundResult?.tier).toBe("miss");
    expect(d2.state.roundResult?.synergyPoints).toBe(0);
    expect(d2.state.participantScores).toEqual({ ada: 1, ben: 3 });
    expect(cueCues(d2.effects)).toEqual(["shutter_reveal", "wrong"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Team mode + steal bet + bullseye block                                  */
/* -------------------------------------------------------------------------- */

describe("teams mode full loop + steal bets", () => {
  it("runs teams, shared needle, steal bet, and bullseye steal block", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);

    expect(initial.phase).toBe("clue");
    expect(initial.activeTeamId).toBe(TEAM_PRESETS[0].id);
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.fallbackGuess).toBe(false);
    expect(initial.teams.map((t) => t.memberIds)).toEqual([
      ["ada", "ben"],
      ["cy", "dee"],
    ]);

    const target1 = initial.targetPos!;

    const clueViewAda = view(initial, viewerOf(ADA));
    expect(clueViewAda.targetPos).toBe(target1);
    expect(clueViewAda.activeTeamHasTeammates).toBe(true);
    const clueViewBen = view(initial, viewerOf(BEN));
    expect(clueViewBen.targetPos).toBeNull();
    expect(clueViewBen.teamGuessPosition).toBeNull();
    expect(clueViewBen.fallbackGuess).toBe(false);
    expect(view(initial, viewerOf(CY)).targetPos).toBeNull();
    expect(view(initial, viewerOf(CY)).isMyTeamActive).toBe(false);
    expect(view(initial, STAGE_VIEWER).targetPos).toBeNull();

    expect(tryAct(ctx, initial, actorOf(BEN), { type: "submit_clue", clue: "no" }).error).toBeDefined();
    const clue = act(ctx, initial, actorOf(ADA), {
      type: "submit_clue",
      clue: "Payday weekend",
    });
    expect(clue.state.phase).toBe("guess");
    expect(clue.state.fallbackGuess).toBe(false);
    expect(cueCues(clue.effects)).toEqual(["tick"]);

    const benGuessView = view(clue.state, viewerOf(BEN));
    expect(benGuessView.canSetGuess).toBe(true);
    expect(benGuessView.teamGuessPosition).toBe(50);
    expect(benGuessView.targetPos).toBeNull();
    expect(benGuessView.guessers.map((g) => g.participantId)).toEqual(["ben"]);
    expect(view(clue.state, viewerOf(CY)).canSetGuess).toBe(false);
    expect(view(clue.state, viewerOf(CY)).targetPos).toBeNull();
    expect(view(clue.state, STAGE_VIEWER).targetPos).toBeNull();

    // Opponent cannot move the active team's needle.
    expect(
      tryAct(ctx, clue.state, actorOf(CY), { type: "set_guess", position: 60 }).error,
    ).toBeDefined();

    const needle = guessPos(target1, 8);
    const draft = act(ctx, clue.state, actorOf(BEN), { type: "set_guess", position: needle });
    expect(draft.state.phase).toBe("guess");
    expect(draft.state.teamDraftPos).toBe(needle);
    // Rivals must NOT see the live shared needle while the active team is still dialing.
    expect(view(draft.state, viewerOf(CY)).teamGuessPosition).toBeNull();
    expect(view(draft.state, viewerOf(DEE)).teamGuessPosition).toBeNull();
    expect(view(draft.state, viewerOf(BEN)).teamGuessPosition).toBe(needle);
    expect(view(draft.state, viewerOf(MOD_GM)).teamGuessPosition).toBe(needle);
    expect(view(draft.state, STAGE_VIEWER).teamGuessPosition).toBe(needle);

    const locked = act(ctx, draft.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(locked.state.phase).toBe("bet");
    expect(locked.state.teamGuessPos).toBe(needle);
    expect(locked.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 20000,
      label: "Steal bet timer",
    });

    // Bet phase secret checks.
    expect(view(locked.state, viewerOf(CY)).targetPos).toBeNull();
    expect(view(locked.state, viewerOf(BEN)).targetPos).toBeNull();
    expect(view(locked.state, STAGE_VIEWER).targetPos).toBeNull();
    expect(view(locked.state, viewerOf(ADA)).targetPos).toBe(target1);
    expect(view(locked.state, viewerOf(MOD_GM)).targetPos).toBe(target1);
    expect(view(locked.state, STAGE_VIEWER).teamGuessPosition).toBe(needle);
    // Once the bet opens, rivals receive the locked needle.
    expect(view(locked.state, viewerOf(CY)).teamGuessPosition).toBe(needle);
    expect(view(locked.state, viewerOf(DEE)).teamGuessPosition).toBe(needle);
    expect(view(locked.state, STAGE_VIEWER).opposingBetStatus).toEqual([
      { teamId: TEAM_PRESETS[1].id, teamName: TEAM_PRESETS[1].name, teamColor: TEAM_PRESETS[1].hex, hasBet: false },
    ]);
    expect(view(locked.state, viewerOf(ADA)).opposingBetStatus).toEqual([
      { teamId: TEAM_PRESETS[1].id, teamName: TEAM_PRESETS[1].name, teamColor: TEAM_PRESETS[1].hex, hasBet: false },
    ]);
    // Rival bettors see only other rival teams — never their own squad.
    expect(view(locked.state, viewerOf(CY)).opposingBetStatus).toEqual([]);
    expect(view(locked.state, viewerOf(DEE)).opposingBetStatus).toEqual([]);
    expect(view(locked.state, viewerOf(CY)).canSubmitBet).toBe(true);
    expect(view(locked.state, viewerOf(CY)).myTeamBet).toBeNull();
    expect(view(locked.state, viewerOf(ADA)).canSubmitBet).toBe(false);
    expect(tryAct(ctx, locked.state, actorOf(ADA), { type: "submit_bet", side: "left" }).error).toBeDefined();
    expect(tryAct(ctx, locked.state, actorOf(MOD_GM), { type: "submit_bet", side: "left" }).error).toBeDefined();

    // Target sits left of the needle (needle = target + 8).
    const bet = act(ctx, locked.state, actorOf(CY), { type: "submit_bet", side: "left" });
    expect(bet.state.phase).toBe("reveal");
    expect(cueCues(bet.effects)).toEqual(["shutter_reveal", "correct"]);
    const result1 = bet.state.roundResult!;
    expect(result1.tier).toBe("close");
    expect(result1.guessPoints).toBe(3);
    expect(result1.stealResults).toHaveLength(1);
    expect(result1.stealResults[0]).toMatchObject({
      teamId: TEAM_PRESETS[1].id,
      side: "left",
      correct: true,
      blocked: false,
      points: 1,
    });
    expect(bet.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(3);
    expect(bet.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(1);
    expect(view(bet.state, STAGE_VIEWER).targetPos).toBe(target1);
    expect(view(bet.state, STAGE_VIEWER).roundResult?.stealResults).toHaveLength(1);

    expect(tryAct(ctx, bet.state, actorOf(CY), { type: "next_round" }).error).toBeDefined();
    const r2 = act(ctx, bet.state, actorOf(MOD_GM), { type: "next_round" });
    expect(r2.state.phase).toBe("clue");
    expect(r2.state.activeTeamId).toBe(TEAM_PRESETS[1].id);
    expect(r2.state.currentPsychicId).toBe("cy");
    expect(r2.state.fallbackGuess).toBe(false);

    const target2 = r2.state.targetPos!;
    const clue2 = act(ctx, r2.state, actorOf(CY), { type: "submit_clue", clue: "Midnight snack" });
    const bullseyeLock = act(ctx, clue2.state, actorOf(DEE), {
      type: "set_guess",
      position: target2,
      locked: true,
    });
    expect(bullseyeLock.state.phase).toBe("bet");
    expect(bullseyeLock.state.teamGuessPos).toBe(target2);

    // Correct side (right because target === needle) is blocked by the Bullseye.
    const blocked = act(ctx, bullseyeLock.state, actorOf(ADA), {
      type: "submit_bet",
      side: "right",
    });
    expect(blocked.state.phase).toBe("reveal");
    expect(cueCues(blocked.effects)).toEqual(["shutter_reveal", "fanfare"]);
    const result2 = blocked.state.roundResult!;
    expect(result2.tier).toBe("bullseye");
    expect(result2.guessPoints).toBe(4);
    expect(result2.stealResults[0]).toMatchObject({
      teamId: TEAM_PRESETS[0].id,
      side: "right",
      correct: true,
      blocked: true,
      points: 0,
    });
    expect(blocked.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(3);
    expect(blocked.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(5);

    const finished = act(ctx, blocked.state, actorOf(CY), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    expect(isFinished(finished.state)).toBe(true);
    expect(finished.effects.some((e) => e.type === "commit_result")).toBe(true);
    expect(cueCues(finished.effects)).toContain("fanfare");

    const podiumView = view(finished.state, STAGE_VIEWER);
    expect(podiumView.podium?.winnerLabel).toBe(TEAM_PRESETS[1].name);
    expect(podiumView.podium?.summary).toContain("5");
    expect(podiumView.podium?.highlights.some((h) => h.label === "Steals Landed")).toBe(true);
    expect(podiumView.roundResult?.roundNumber).toBe(2);

    const teamBoard = getLeaderboard(finished.state)!;
    expect(teamBoard.mode).toBe("team");
    expect(teamBoard.entries.map((e) => e.label)).toEqual([
      TEAM_PRESETS[1].name,
      TEAM_PRESETS[0].name,
    ]);
    expect(teamBoard.entries.map((e) => e.score)).toEqual([5, 3]);
    expect(teamBoard.secondaryEntries?.length).toBe(4);
  });

  it("falls back cleanly when the active team has only its Psychic", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: true,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
        cy: TEAM_PRESETS[1].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], config);
    expect(initial.activeTeamId).toBe(TEAM_PRESETS[0].id);
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.fallbackGuess).toBe(true);
    expect(view(initial, viewerOf(ADA)).activeTeamHasTeammates).toBe(false);

    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Lonely" });
    expect(clue.state.phase).toBe("guess");
    expect(clue.state.fallbackGuess).toBe(true);
    expect(view(clue.state, viewerOf(ADA)).canSetGuess).toBe(false);
    expect(view(clue.state, viewerOf(BEN)).canSetGuess).toBe(true);
    expect(view(clue.state, viewerOf(BEN)).targetPos).toBeNull();
    expect(view(clue.state, viewerOf(BEN)).guessers.map((g) => g.participantId)).toEqual([
      "ben",
      "cy",
    ]);

    const b = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(b.state.phase).toBe("guess");
    const c = act(ctx, b.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target, 30),
      locked: true,
    });
    expect(c.state.phase).toBe("reveal");
    expect(cueCues(c.effects)).toEqual(["shutter_reveal", "fanfare"]);
    expect(c.effects.some((e) => e.type === "schedule_timer" && e.label === "Steal bet timer")).toBe(
      false,
    );
    const result = c.state.roundResult!;
    expect(result.fallbackGuess).toBe(true);
    expect(result.guesses).toHaveLength(2);
    expect(result.tier).toBe("bullseye");
    expect(result.guessPoints).toBe(4);
    expect(result.stealResults).toEqual([]);
    expect(c.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(4);
    expect(c.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(0);
  });

  it("force reveal during a multi-team bet only counts placed bets", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 3,
      useRoomTeams: false,
      enableStealBet: true,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[0].id,
        cy: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
        eve: TEAM_PRESETS[2].id,
        fin: TEAM_PRESETS[2].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, EVE, FIN, MOD_GM], config);
    expect(initial.teams).toHaveLength(3);
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Three way" });
    const needle = guessPos(target, 8);
    const lock = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(lock.state.phase).toBe("bet");

    // One rival team bets; the other has not yet, so the phase stays open.
    const cyBet = act(ctx, lock.state, actorOf(CY), { type: "submit_bet", side: "left" });
    expect(cyBet.state.phase).toBe("bet");
    expect(cyBet.state.bets[TEAM_PRESETS[1].id]).toBe("left");

    expect(tryAct(ctx, cyBet.state, actorOf(CY), { type: "force_reveal" }).error).toBeDefined();
    const forced = act(ctx, cyBet.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(forced.state.phase).toBe("reveal");
    expect(cueCues(forced.effects)).toEqual(["shutter_reveal", "correct"]);
    const result = forced.state.roundResult!;
    expect(result.stealResults).toHaveLength(1);
    expect(result.stealResults[0]?.teamId).toBe(TEAM_PRESETS[1].id);
    expect(result.stealResults[0]?.points).toBe(1);
    expect(forced.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(3);
    expect(forced.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(1);
    expect(forced.state.teams.find((t) => t.id === TEAM_PRESETS[2].id)?.score).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Strict secret projection                                                */
/* -------------------------------------------------------------------------- */

describe("strict secret projection", () => {
  it("never leaks target or needle positions to playing GM, players or stage pre-reveal", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, PLAY_GM, MOD_GM], {
      mode: "solo",
      totalRounds: 2,
    });
    const target = initial.targetPos!;
    expect(initial.currentPsychicId).toBe("ada");

    // Clue phase.
    expect(view(initial, viewerOf(ADA)).targetPos).toBe(target);
    expect(view(initial, viewerOf(BEN)).targetPos).toBeNull();
    expect(view(initial, viewerOf(CY)).targetPos).toBeNull();
    expect(view(initial, viewerOf(PLAY_GM)).targetPos).toBeNull();
    expect(view(initial, viewerOf(MOD_GM)).targetPos).toBe(target);
    expect(view(initial, STAGE_VIEWER).targetPos).toBeNull();

    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Secret" });
    expect(clue.state.phase).toBe("guess");

    const benDraft = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: 61,
      locked: false,
    });

    // Guess phase: secret target still hidden from everyone but Psychic/Mod.
    const benView = view(benDraft.state, viewerOf(BEN));
    expect(benView.targetPos).toBeNull();
    expect(benView.myGuessPosition).toBe(61);
    expect(view(benDraft.state, viewerOf(CY)).myGuessPosition).toBeNull();
    expect(view(benDraft.state, viewerOf(PLAY_GM)).targetPos).toBeNull();
    expect(view(benDraft.state, viewerOf(PLAY_GM)).myGuessPosition).toBeNull();
    expect(view(benDraft.state, viewerOf(ADA)).targetPos).toBe(target);
    expect(view(benDraft.state, viewerOf(ADA)).myGuessPosition).toBeNull();
    expect(view(benDraft.state, viewerOf(MOD_GM)).targetPos).toBe(target);
    expect(view(benDraft.state, STAGE_VIEWER).targetPos).toBeNull();

    // Lock in the remaining guessers (BEN, CY, PLAY_GM).
    const l1 = act(ctx, benDraft.state, actorOf(BEN), {
      type: "set_guess",
      position: 61,
      locked: true,
    });
    const l2 = act(ctx, l1.state, actorOf(CY), {
      type: "set_guess",
      position: 70,
      locked: true,
    });
    const l3 = act(ctx, l2.state, actorOf(PLAY_GM), {
      type: "set_guess",
      position: 80,
      locked: true,
    });
    expect(l3.state.phase).toBe("reveal");

    // Reveal opens everything to everyone, stage included.
    for (const viewer of [
      viewerOf(BEN),
      viewerOf(CY),
      viewerOf(PLAY_GM),
      viewerOf(ADA),
      viewerOf(MOD_GM),
      STAGE_VIEWER,
    ]) {
      const revealView = view(l3.state, viewer);
      expect(revealView.targetPos).toBe(target);
      expect(revealView.roundResult?.guesses.length).toBe(3);
    }

    expect(view(l3.state, STAGE_VIEWER).viewerRole).toBe("stage");
    expect(view(l3.state, viewerOf(MOD_GM)).viewerRole).toBe("moderator");
    expect(view(l3.state, viewerOf(ADA)).viewerRole).toBe("psychic");
    expect(view(l3.state, viewerOf(PLAY_GM)).viewerRole).toBe("guesser");
  });

  it("lets a Playing GM who is the active Psychic see the target", () => {
    const { initial } = setup([PLAY_GM, BEN], { mode: "solo", totalRounds: 2 });
    expect(initial.currentPsychicId).toBe(PLAY_GM.id);
    expect(view(initial, viewerOf(PLAY_GM)).targetPos).toBe(initial.targetPos);
    expect(view(initial, viewerOf(PLAY_GM)).canSubmitClue).toBe(true);
    expect(view(initial, viewerOf(BEN)).targetPos).toBeNull();
    expect(view(initial, STAGE_VIEWER).targetPos).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Timers                                                                  */
/* -------------------------------------------------------------------------- */

describe("timer expiry", () => {
  it("skips the round on clue timeout and reveals without scoring", () => {
    const { ctx, initial } = setup([ADA, BEN], { mode: "solo", totalRounds: 2 });
    const target = initial.targetPos!;

    const wrongTimer = handleTimer(ctx, initial, "not-a-timer");
    expect(wrongTimer.state.phase).toBe("clue");
    expect(wrongTimer.effects).toBeUndefined();

    const timedOut = handleTimer(ctx, initial, WAVELENGTH_TIMER_ID);
    expect(timedOut.state.phase).toBe("reveal");
    expect(timedOut.state.roundResult?.skipped).toBe(true);
    expect(timedOut.state.roundResult?.tier).toBe("miss");
    expect(timedOut.state.roundResult?.targetPos).toBe(target);
    expect(cueCues(timedOut.effects ?? [])).toEqual(["shutter_reveal", "wrong"]);
    expect((timedOut.effects ?? []).some((e) => e.type === "toast")).toBe(true);
    expect(timedOut.state.participantScores).toEqual({});
    expect(view(timedOut.state, STAGE_VIEWER).targetPos).toBe(target);
    expect(view(timedOut.state, STAGE_VIEWER).roundResult?.skipped).toBe(true);
  });

  it("locks unlocked drafts at their draft or center on guess timeout", () => {
    const { ctx, initial } = setup([ADA, BEN, CY], { mode: "solo", totalRounds: 2 });
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Timer" });
    const draft = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: false,
    });
    const timedOut = handleTimer(ctx, draft.state, WAVELENGTH_TIMER_ID);
    expect(timedOut.state.phase).toBe("reveal");
    const guesses = timedOut.state.roundResult?.guesses ?? [];
    expect(guesses.find((g) => g.participantId === "ben")?.position).toBe(target);
    expect(guesses.find((g) => g.participantId === "ben")?.tier).toBe("bullseye");
    expect(guesses.find((g) => g.participantId === "cy")?.position).toBe(50);
    expect(timedOut.state.participantScores.ben).toBe(4);
  });

  it("advances teams from guess timeout into bet, then reveals on bet timeout", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Late" });
    const needle = guessPos(target, 8);
    const draft = act(ctx, clue.state, actorOf(BEN), { type: "set_guess", position: needle });

    const guessTimeout = handleTimer(ctx, draft.state, WAVELENGTH_TIMER_ID);
    expect(guessTimeout.state.phase).toBe("bet");
    expect(guessTimeout.state.teamGuessPos).toBe(needle);
    expect(guessTimeout.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 20000,
      label: "Steal bet timer",
    });

    const betTimeout = handleTimer(ctx, guessTimeout.state, WAVELENGTH_TIMER_ID);
    expect(betTimeout.state.phase).toBe("reveal");
    expect(betTimeout.state.roundResult?.tier).toBe("close");
    expect(betTimeout.state.roundResult?.stealResults).toEqual([]);
    expect(betTimeout.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(3);
    expect(betTimeout.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(0);
    expect(cueCues(betTimeout.effects ?? [])).toEqual(["shutter_reveal", "correct"]);

    const alreadyRevealed = handleTimer(ctx, betTimeout.state, WAVELENGTH_TIMER_ID);
    expect(alreadyRevealed.state).toBe(betTimeout.state);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Disconnects & roster changes                                            */
/* -------------------------------------------------------------------------- */

describe("disconnects and roster changes", () => {
  it("swaps in a replacement Psychic when the Psychic disconnects during clue", () => {
    const { ctx, initial } = setup([ADA, BEN, CY], { mode: "solo", totalRounds: 2 });
    expect(initial.currentPsychicId).toBe("ada");

    const result = handleParticipantChange(ctx, initial, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(result.state.phase).toBe("clue");
    expect(result.state.currentPsychicId).toBe("ben");
    expect(result.state.clue).toBeNull();
    expect(result.state.targetPos).not.toBeNull();
    expect(result.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 45000,
      label: "Clue timer",
    });
    expect(cueCues(result.effects ?? [])).toEqual(["skip"]);
    expect((result.effects ?? []).some((e) => e.type === "toast")).toBe(true);
    expect(view(result.state, viewerOf(BEN)).targetPos).toBe(result.state.targetPos);
    expect(view(result.state, viewerOf(BEN)).isPsychic).toBe(true);
    expect(view(result.state, viewerOf(ADA)).targetPos).toBeNull();
  });

  it("skips the round when the lone team Psychic disconnects with no replacement", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], config);
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.fallbackGuess).toBe(true);

    const result = handleParticipantChange(ctx, initial, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(result.state.phase).toBe("reveal");
    expect(result.state.roundResult?.skipped).toBe(true);
    expect(cueCues(result.effects ?? [])).toEqual(["shutter_reveal", "wrong"]);
    expect((result.effects ?? []).some((e) => e.type === "toast")).toBe(true);
  });

  it("auto-advances guess phase when the last unlocked guesser disconnects", () => {
    const { ctx, initial } = setup([ADA, BEN, CY], { mode: "solo", totalRounds: 2 });
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Bye" });
    const locked = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(locked.state.phase).toBe("guess");

    const result = handleParticipantChange(ctx, locked.state, {
      type: "disconnected",
      participantId: "cy",
    });
    expect(result.state.phase).toBe("reveal");
    expect(result.state.roundResult?.guesses.map((g) => g.participantId)).toEqual(["ben"]);
    expect(result.state.roundResult?.tier).toBe("bullseye");
    expect(cueCues(result.effects ?? [])).toEqual(["shutter_reveal", "fanfare"]);
  });

  it("auto-reveals bet phase when all connected opponents drop", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Drop" });
    const needle = guessPos(target, 8);
    const lock = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(lock.state.phase).toBe("bet");

    const d1 = handleParticipantChange(ctx, lock.state, {
      type: "disconnected",
      participantId: "cy",
    });
    expect(d1.state.phase).toBe("bet");
    const d2 = handleParticipantChange(ctx, d1.state, {
      type: "disconnected",
      participantId: "dee",
    });
    expect(d2.state.phase).toBe("reveal");
    expect(d2.state.roundResult?.stealResults).toEqual([]);
    expect(d2.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(3);

    const reconnected = handleParticipantChange(ctx, d2.state, {
      type: "reconnected",
      participantId: "cy",
    });
    expect(reconnected.state.roster.find((p) => p.id === "cy")?.connected).toBe(true);

    const left = handleParticipantChange(ctx, reconnected.state, {
      type: "left",
      participantId: "ben",
    });
    expect(left.state.roster.some((p) => p.id === "ben")).toBe(false);
    expect(left.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.memberIds).toEqual(["ada"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. skip_psychic & force_reveal                                             */
/* -------------------------------------------------------------------------- */

describe("GM controls: skip_psychic & force_reveal", () => {
  it("hides the live team needle from rival players during guess, then reveals it once bet starts", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Live wire" });
    expect(clue.state.phase).toBe("guess");

    const needle = guessPos(target, 8);
    const draft = act(ctx, clue.state, actorOf(BEN), { type: "set_guess", position: needle });

    // Rival team players see null while the active team dials.
    expect(view(draft.state, viewerOf(CY)).teamGuessPosition).toBeNull();
    expect(view(draft.state, viewerOf(DEE)).teamGuessPosition).toBeNull();
    // Active-team members, the moderating GM and the stage still get the live needle.
    expect(view(draft.state, viewerOf(BEN)).teamGuessPosition).toBe(needle);
    expect(view(draft.state, viewerOf(MOD_GM)).teamGuessPosition).toBe(needle);
    expect(view(draft.state, STAGE_VIEWER).teamGuessPosition).toBe(needle);

    const locked = act(ctx, draft.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(locked.state.phase).toBe("bet");
    expect(view(locked.state, viewerOf(CY)).teamGuessPosition).toBe(needle);
    expect(view(locked.state, viewerOf(DEE)).teamGuessPosition).toBe(needle);
  });

  it("skips the Psychic to a replacement, then force-reveals a skipped round", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], { mode: "solo", totalRounds: 2 });
    expect(initial.currentPsychicId).toBe("ada");

    expect(tryAct(ctx, initial, actorOf(BEN), { type: "skip_psychic" }).error).toBeDefined();
    expect(tryAct(ctx, initial, actorOf(BEN), { type: "force_reveal" }).error).toBeDefined();

    const skipped = act(ctx, initial, actorOf(MOD_GM), { type: "skip_psychic" });
    expect(skipped.state.phase).toBe("clue");
    expect(skipped.state.currentPsychicId).toBe("ben");
    expect(skipped.state.clue).toBeNull();
    expect(skipped.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 45000,
      label: "Clue timer",
    });
    expect(cueCues(skipped.effects)).toEqual(["skip"]);
    expect(
      skipped.effects.some((e) => e.type === "toast" && e.message.includes("Ben")),
    ).toBe(true);

    const forced = act(ctx, skipped.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(forced.state.phase).toBe("reveal");
    expect(forced.state.roundResult?.skipped).toBe(true);
    expect(cueCues(forced.effects)).toEqual(["shutter_reveal", "wrong"]);
  });

  it("swaps the team Psychic mid-guess and regenerates the target", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Swap" });
    const draft = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: guessPos(initial.targetPos!, 8),
    });
    expect(draft.state.phase).toBe("guess");

    const swapped = act(ctx, draft.state, actorOf(MOD_GM), { type: "skip_psychic" });
    expect(swapped.state.phase).toBe("clue");
    expect(swapped.state.currentPsychicId).toBe("ben");
    expect(swapped.state.clue).toBeNull();
    expect(swapped.state.guesses).toEqual({});
    expect(swapped.state.teamDraftPos).toBe(50);
    expect(swapped.state.teamGuessPos).toBeNull();
    expect(swapped.state.fallbackGuess).toBe(false);
    expect(swapped.state.targetPos).not.toBeNull();
    expect(swapped.effects).toContainEqual({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: 45000,
      label: "Clue timer",
    });
    expect(view(swapped.state, viewerOf(BEN)).targetPos).toBe(swapped.state.targetPos);
    expect(view(swapped.state, viewerOf(ADA)).targetPos).toBeNull();
  });

  it("skips the round when no replacement Psychic exists", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], config);
    const skipped = act(ctx, initial, actorOf(MOD_GM), { type: "skip_psychic" });
    expect(skipped.state.phase).toBe("reveal");
    expect(skipped.state.roundResult?.skipped).toBe(true);
    expect(cueCues(skipped.effects)).toEqual(["shutter_reveal", "wrong"]);
    expect((skipped.effects ?? []).some((e) => e.type === "toast")).toBe(true);
  });

  it("ignores a stale expectedPhase on next_round, force_reveal and skip_psychic", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], { mode: "solo", totalRounds: 2 });
    expect(initial.phase).toBe("clue");

    const staleSkip = tryAct(ctx, initial, actorOf(MOD_GM), {
      type: "skip_psychic",
      expectedPhase: "guess",
    });
    expect(staleSkip.error).toBeUndefined();
    expect(staleSkip.state).toBe(initial);

    const staleReveal = tryAct(ctx, initial, actorOf(MOD_GM), {
      type: "force_reveal",
      expectedPhase: "reveal",
    });
    expect(staleReveal.error).toBeUndefined();
    expect(staleReveal.state).toBe(initial);

    const staleNext = tryAct(ctx, initial, actorOf(MOD_GM), {
      type: "next_round",
      expectedPhase: "reveal",
    });
    expect(staleNext.error).toBeUndefined();
    expect(staleNext.state).toBe(initial);

    const forced = tryAct(ctx, initial, actorOf(MOD_GM), {
      type: "force_reveal",
      expectedPhase: "clue",
    });
    expect(forced.error).toBeUndefined();
    expect(forced.state.phase).toBe("reveal");

    // A double-tapped force_reveal from the old clue phase is now a no-op.
    const replayReveal = tryAct(ctx, forced.state, actorOf(MOD_GM), {
      type: "force_reveal",
      expectedPhase: "clue",
    });
    expect(replayReveal.error).toBeUndefined();
    expect(replayReveal.state).toBe(forced.state);

    const next = tryAct(ctx, forced.state, actorOf(MOD_GM), {
      type: "next_round",
      expectedPhase: "reveal",
    });
    expect(next.error).toBeUndefined();
    expect(next.state.phase).toBe("clue");

    // A double-tapped next_round from reveal cannot advance the new round.
    const staleNextReplay = tryAct(ctx, next.state, actorOf(MOD_GM), {
      type: "next_round",
      expectedPhase: "reveal",
    });
    expect(staleNextReplay.error).toBeUndefined();
    expect(staleNextReplay.state).toBe(next.state);
  });

  it("force reveal during guess scores current drafts", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], { mode: "solo", totalRounds: 2 });
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Draft" });
    const draft = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: guessPos(target, 8),
      locked: false,
    });
    const forced = act(ctx, draft.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(forced.state.phase).toBe("reveal");
    const benGuess = forced.state.roundResult?.guesses.find((g) => g.participantId === "ben");
    expect(benGuess?.position).toBe(guessPos(target, 8));
    expect(benGuess?.tier).toBe("close");
    expect(benGuess?.points).toBe(3);
    expect(cueCues(forced.effects)[0]).toBe("shutter_reveal");
    expect(forced.effects.some((e) => e.type === "clear_timer")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Regression fixes                                                           */
/* -------------------------------------------------------------------------- */

describe("On The Dial regression fixes", () => {
  it("does not lock a phantom 50 when the only active-team guesser transiently disconnects", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Hold on" });
    expect(clue.state.phase).toBe("guess");
    expect(clue.state.teamDraftTouched).toBe(false);

    const dropped = handleParticipantChange(ctx, clue.state, {
      type: "disconnected",
      participantId: "ben",
    });
    expect(dropped.state.phase).toBe("guess");
    expect(dropped.state.teamGuessPos).toBeNull();
    expect(dropped.state.teamDraftPos).toBe(50);
    expect(dropped.state.fallbackGuess).toBe(false);
    expect(dropped.state.participantScores).toEqual({});

    // Reconnecting resumes the untouched shared needle.
    const back = handleParticipantChange(ctx, dropped.state, {
      type: "reconnected",
      participantId: "ben",
    });
    const needle = guessPos(initial.targetPos!, 8);
    const moved = act(ctx, back.state, actorOf(BEN), { type: "set_guess", position: needle });
    expect(moved.state.teamDraftTouched).toBe(true);
    expect(moved.state.teamDraftPos).toBe(needle);

    // A touched draft is still locked at its real position on disconnect.
    const droppedTouched = handleParticipantChange(ctx, moved.state, {
      type: "disconnected",
      participantId: "ben",
    });
    expect(droppedTouched.state.phase).toBe("bet");
    expect(droppedTouched.state.teamGuessPos).toBe(needle);
  });

  it("switches to room fallback when the active squad's last guesser leaves untouched", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Alone" });

    const left = handleParticipantChange(ctx, clue.state, {
      type: "left",
      participantId: "ben",
    });
    expect(left.state.phase).toBe("guess");
    expect(left.state.fallbackGuess).toBe(true);
    expect(left.state.teamGuessPos).toBeNull();
    expect(left.state.teamDraftTouched).toBe(false);
    expect(left.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.memberIds).toEqual(["ada"]);
    expect(left.state.participantScores).toEqual({});
    expect((left.effects ?? []).some((e) => e.type === "toast")).toBe(true);

    // Rival players become room guessers (not "Rival").
    const cyView = view(left.state, viewerOf(CY));
    expect(cyView.viewerRole).toBe("guesser");
    expect(cyView.canSetGuess).toBe(true);
    expect(wavelengthRoleLabel(cyView.viewerRole, true)).toBe("Room Guesser");
    expect(wavelengthActiveTeamChipLabel(true)).toBe("ROOM ON DIAL");

    const target = left.state.targetPos!;
    const cyGuess = act(ctx, left.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target, 30),
      locked: true,
    });
    const deeGuess = act(ctx, cyGuess.state, actorOf(DEE), {
      type: "set_guess",
      position: guessPos(target, 32),
      locked: true,
    });
    expect(deeGuess.state.phase).toBe("reveal");
    expect(deeGuess.state.roundResult?.fallbackGuess).toBe(true);
    expect(deeGuess.state.roundResult?.tier).toBe("miss");
    expect(deeGuess.state.participantScores).toEqual({});
    expect(deeGuess.state.teams.every((t) => t.score === 0)).toBe(true);
  });

  it("switches to room fallback when the last guesser becomes a GM mid-guess", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Promoted" });
    const changed = handleParticipantChange(ctx, clue.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect(changed.state.phase).toBe("guess");
    expect(changed.state.fallbackGuess).toBe(true);
    expect(changed.state.teamGuessPos).toBeNull();
    expect(changed.state.teamDraftTouched).toBe(false);
  });

  it("cleanly skips the round when the active squad loses its last guesser with no rivals", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: true,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[0].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], config);
    expect(initial.fallbackGuess).toBe(false);
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Solo squad" });
    const left = handleParticipantChange(ctx, clue.state, {
      type: "left",
      participantId: "ben",
    });
    expect(left.state.phase).toBe("reveal");
    expect(left.state.skippedRound).toBe(true);
    expect(left.state.teamGuessPos).toBeNull();
    expect(left.state.roundResult?.skipped).toBe(true);
    expect(left.state.roundResult?.tier).toBe("miss");
    expect(left.state.participantScores).toEqual({});
    expect((left.effects ?? []).some((e) => e.type === "toast")).toBe(true);
  });

  it("never crowns or lists an emptied 0-member squad", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const target1 = initial.targetPos!;
    const clue1 = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "First" });
    const guess1 = act(ctx, clue1.state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    const reveal1 = act(ctx, guess1.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(reveal1.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.score).toBe(4);

    const r2 = act(ctx, reveal1.state, actorOf(MOD_GM), { type: "next_round" });
    const target2 = r2.state.targetPos!;
    const clue2 = act(ctx, r2.state, actorOf(CY), { type: "submit_clue", clue: "Second" });
    const guess2 = act(ctx, clue2.state, actorOf(DEE), {
      type: "set_guess",
      position: target2,
      locked: true,
    });
    const reveal2 = act(ctx, guess2.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(reveal2.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.score).toBe(4);

    // Both rival players leave: the squad is a ghost with 4 points still attached.
    const leftCy = handleParticipantChange(ctx, reveal2.state, {
      type: "left",
      participantId: "cy",
    });
    const leftDee = handleParticipantChange(ctx, leftCy.state, {
      type: "left",
      participantId: "dee",
    });
    expect(leftDee.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.memberIds).toEqual([]);

    const finished = act(ctx, leftDee.state, actorOf(MOD_GM), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    expect(finished.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    expect(finished.state.podium?.summary).not.toContain("tie");

    const board = getLeaderboard(finished.state)!;
    expect(board.entries).toHaveLength(1);
    expect(board.entries[0]?.label).toBe(TEAM_PRESETS[0].name);
    expect(board.secondaryEntries?.map((e) => e.id)).toEqual(["ada", "ben"]);

    const commit = (finished.effects ?? []).find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.map((s) => s.teamId)).toEqual([
        TEAM_PRESETS[0].id,
        TEAM_PRESETS[0].id,
      ]);
    }
  });

  it("uses No winner / Nobody scored copy when every round is scoreless", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], { mode: "solo", totalRounds: 2 });
    const r1 = handleTimer(ctx, initial, WAVELENGTH_TIMER_ID);
    const r2 = act(ctx, r1.state, actorOf(MOD_GM), { type: "next_round" });
    const r2done = handleTimer(ctx, r2.state, WAVELENGTH_TIMER_ID);
    const finished = act(ctx, r2done.state, actorOf(MOD_GM), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    expect(finished.state.podium?.winnerLabel).toBe("No winner");
    expect(finished.state.podium?.summary).toBe("Nobody scored a point this game.");

    const teamGame = setup([ADA, BEN, CY, DEE, MOD_GM], TEAM_CONFIG);
    const t1 = handleTimer(ctx, teamGame.initial, WAVELENGTH_TIMER_ID);
    const t2 = act(ctx, t1.state, actorOf(MOD_GM), { type: "next_round" });
    const t2done = handleTimer(ctx, t2.state, WAVELENGTH_TIMER_ID);
    const teamFinished = act(ctx, t2done.state, actorOf(MOD_GM), { type: "next_round" });
    expect(teamFinished.state.phase).toBe("podium");
    expect(teamFinished.state.podium?.winnerLabel).toBe("No winner");
    expect(teamFinished.state.podium?.summary).toBe("Nobody scored a point this game.");
  });

  it("sits out a moderating GM who switches to Playing mid-round, then rejoin next round", () => {
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], { mode: "solo", totalRounds: 2 });
    const target1 = initial.targetPos!;
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.roundModeratedByIds).toContain("gm-mod");
    // Moderating GM can see this round's target while moderating.
    expect(view(initial, viewerOf(MOD_GM)).targetPos).toBe(target1);

    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Cloudy" });
    expect(clue.state.phase).toBe("guess");

    const modPlaying = participant("gm-mod", { isGm: true, gmMode: "playing" });
    const changed = handleParticipantChange(ctx, clue.state, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect(changed.state.phase).toBe("guess");
    expect(changed.state.roundModeratedByIds).toContain("gm-mod");
    expect(changed.state.roster.find((p) => p.id === "gm-mod")?.competing).toBe(true);

    const modView = view(changed.state, viewerOf(modPlaying));
    expect(modView.satOutThisRound).toBe(true);
    expect(modView.canSetGuess).toBe(false);
    expect(modView.canSubmitBet).toBe(false);
    expect(modView.targetPos).toBeNull();
    expect(modView.viewerRole).toBe("spectator");
    expect(modView.guessersTotal).toBe(1);
    expect(modView.guessers.map((g) => g.participantId)).toEqual(["ben"]);
    // Other players also don't wait on the sat-out former moderator.
    expect(view(changed.state, viewerOf(BEN)).guessersTotal).toBe(1);

    const blocked = tryAct(ctx, changed.state, actorOf(modPlaying), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    expect(blocked.error).toBe(
      "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    );
    expect(blocked.state.guesses["gm-mod"]).toBeUndefined();

    // Ben locking auto-advances the phase without the sat-out player.
    const benLock = act(ctx, changed.state, actorOf(BEN), {
      type: "set_guess",
      position: guessPos(target1, 8),
      locked: true,
    });
    expect(benLock.state.phase).toBe("reveal");
    expect(benLock.state.roundResult?.guesses.map((g) => g.participantId)).toEqual(["ben"]);
    expect(benLock.state.participantScores["gm-mod"] ?? 0).toBe(0);

    // Next round clears tracking so the former moderator competes normally.
    const r2 = act(ctx, benLock.state, actorOf(modPlaying), { type: "next_round" });
    expect(r2.state.phase).toBe("clue");
    expect(r2.state.roundIndex).toBe(1);
    expect(r2.state.roundModeratedByIds).toEqual([]);
    expect(r2.state.currentPsychicId).toBe("ben");
    const target2 = r2.state.targetPos!;
    const clue2 = act(ctx, r2.state, actorOf(BEN), { type: "submit_clue", clue: "Sunrise" });
    const modRound2 = view(clue2.state, viewerOf(modPlaying));
    expect(modRound2.satOutThisRound).toBe(false);
    expect(modRound2.canSetGuess).toBe(true);
    expect(modRound2.guessersTotal).toBe(2);

    const modGuess = act(ctx, clue2.state, actorOf(modPlaying), {
      type: "set_guess",
      position: target2,
      locked: true,
    });
    expect(modGuess.state.guesses["gm-mod"]?.locked).toBe(true);
    const revealed = act(ctx, modGuess.state, actorOf(modPlaying), { type: "force_reveal" });
    expect(revealed.state.phase).toBe("reveal");
    expect(revealed.state.roundResult?.guesses.some((g) => g.participantId === "gm-mod")).toBe(true);
    expect(revealed.state.participantScores["gm-mod"]).toBe(4);
  });

  it("sits out a playing GM promoted to Co-GM then demoted within the same round", () => {
    const { ctx, initial } = setup([ADA, BEN, PLAY_GM], { mode: "solo", totalRounds: 2 });
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.roundModeratedByIds).toEqual([]);
    const target1 = initial.targetPos!;

    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Velvet" });
    expect(clue.state.phase).toBe("guess");

    // Promotion mid-round while the round is active records the moderator.
    const promoted = handleParticipantChange(ctx, clue.state, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    });
    expect(promoted.state.roundModeratedByIds).toContain("gm-play");
    const promotedViewer = participant("gm-play", { isGm: true, gmMode: "moderating" });
    expect(view(promoted.state, viewerOf(promotedViewer)).targetPos).toBe(target1);

    // Demoted back to a regular player in the same round -> sat out.
    const demoted = handleParticipantChange(ctx, promoted.state, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: false,
      gmMode: "playing",
    });
    expect(demoted.state.phase).toBe("guess");
    expect(demoted.state.roundModeratedByIds).toContain("gm-play");
    const demotedPlayer = participant("gm-play", { isGm: false, gmMode: "playing" });
    const demotedView = view(demoted.state, viewerOf(demotedPlayer));
    expect(demotedView.satOutThisRound).toBe(true);
    expect(demotedView.canSetGuess).toBe(false);
    expect(demotedView.guessersTotal).toBe(1);

    const blocked = tryAct(ctx, demoted.state, actorOf(demotedPlayer), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    expect(blocked.error).toBe(
      "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    );
    expect(view(demoted.state, viewerOf(BEN)).guessersTotal).toBe(1);

    const benLock = act(ctx, demoted.state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    expect(benLock.state.phase).toBe("reveal");
    expect(benLock.state.roundResult?.guesses.map((g) => g.participantId)).toEqual(["ben"]);
    expect(benLock.state.participantScores["gm-play"] ?? 0).toBe(0);
  });

  it("keeps a sat-out former moderator off the active team's shared needle in Teams mode", () => {
    const config = {
      ...TEAM_CONFIG,
      totalRounds: 2,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[0].id,
        cy: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
        "gm-mod": TEAM_PRESETS[0].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM], config);
    const target1 = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Road trip" });
    expect(clue.state.phase).toBe("guess");
    expect(clue.state.fallbackGuess).toBe(false);

    const modPlaying = participant("gm-mod", { isGm: true, gmMode: "playing" });
    const changed = handleParticipantChange(ctx, clue.state, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect(changed.state.phase).toBe("guess");
    expect(changed.state.fallbackGuess).toBe(false);
    expect(changed.state.roundModeratedByIds).toContain("gm-mod");
    expect(changed.state.teams.find((t) => t.id === TEAM_PRESETS[0].id)?.memberIds).toContain(
      "gm-mod",
    );

    const modView = view(changed.state, viewerOf(modPlaying));
    expect(modView.satOutThisRound).toBe(true);
    expect(modView.canSetGuess).toBe(false);
    expect(modView.guessersTotal).toBe(1);
    expect(modView.guessers.map((g) => g.participantId)).toEqual(["ben"]);

    const blocked = tryAct(ctx, changed.state, actorOf(modPlaying), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    expect(blocked.error).toBe(
      "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    );
    expect(blocked.state.teamGuessPos).toBeNull();
    expect(blocked.state.teamDraftTouched).toBe(false);

    // The real active teammate can still move and lock the shared needle.
    const needle = guessPos(target1, 6);
    const locked = act(ctx, changed.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(locked.state.teamGuessPos).toBe(needle);
    expect(locked.state.phase).toBe("bet");
  });

  it("rejects steal bets from a sat-out former moderator and excludes them from bet auto-advance", () => {
    const config = {
      mode: "teams" as const,
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: true,
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[0].id,
        cy: TEAM_PRESETS[1].id,
        "gm-mod": TEAM_PRESETS[1].id,
      },
    };
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], config);
    const target1 = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Late night" });
    const needle = guessPos(target1, 8);
    const locked = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: needle,
      locked: true,
    });
    expect(locked.state.phase).toBe("bet");

    const modPlaying = participant("gm-mod", { isGm: true, gmMode: "playing" });
    const changed = handleParticipantChange(ctx, locked.state, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect(changed.state.phase).toBe("bet");
    expect(changed.state.roundModeratedByIds).toContain("gm-mod");
    expect(changed.state.teams.find((t) => t.id === TEAM_PRESETS[1].id)?.memberIds).toEqual([
      "cy",
      "gm-mod",
    ]);

    const modView = view(changed.state, viewerOf(modPlaying));
    expect(modView.satOutThisRound).toBe(true);
    expect(modView.canSubmitBet).toBe(false);

    const blocked = tryAct(ctx, changed.state, actorOf(modPlaying), {
      type: "submit_bet",
      side: "left",
    });
    expect(blocked.error).toBe(
      "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    );
    expect(blocked.state.bets).toEqual({});

    // Rival cy leaves: the sat-out teammate must not hold the bet phase open.
    const cyLeft = handleParticipantChange(ctx, changed.state, {
      type: "left",
      participantId: "cy",
    });
    expect(cyLeft.state.phase).toBe("reveal");
    expect(cyLeft.state.roundResult).not.toBeNull();
    expect(cyLeft.state.roundResult?.stealResults).toEqual([]);
  });

  it("latches one-shot clue/needle dispatches until phase, round or psychic changes", () => {
    const clueKey = wavelengthActionLatchKey("clue", 1, "ada");
    expect(wavelengthCanFireLatch(null, clueKey)).toBe(true);
    expect(wavelengthCanFireLatch(clueKey, clueKey)).toBe(false);
    const nextRoundKey = wavelengthActionLatchKey("clue", 2, "ada");
    expect(wavelengthCanFireLatch(clueKey, nextRoundKey)).toBe(true);
    const guessKey = wavelengthActionLatchKey("guess", 2, "ben");
    expect(wavelengthCanFireLatch(clueKey, guessKey)).toBe(true);
  });
});

describe("On The Dial Round 4 regressions", () => {
  it("rejects zero-width-space-only clues and stores stripped text (R2-6)", () => {
    const { ctx, initial } = setup([ADA, BEN, CY], { mode: "solo", totalRounds: 2 });
    expect(initial.phase).toBe("clue");

    const rejected = tryAct(ctx, initial, actorOf(ADA), {
      type: "submit_clue",
      clue: "\u200B\u200C\u200D\u2060",
    });
    expect(rejected.error).toBe("Clue cannot be empty.");
    expect(rejected.state.phase).toBe("clue");
    expect(rejected.state.clue).toBeNull();

    const accepted = tryAct(ctx, initial, actorOf(ADA), {
      type: "submit_clue",
      clue: "  Tu\u200Bes\u2060day  ",
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.state.clue).toBe("Tuesday");
    expect(accepted.state.phase).toBe("guess");
  });
});

describe("On The Dial Round 5 regressions", () => {
  it("keeps a scored solo player who switches to moderating on leaderboard and podium (R3-03)", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], { mode: "solo", totalRounds: 2 });
    expect(initial.phase).toBe("clue");
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Warm" });
    const benGuess = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    const cyGuess = act(ctx, benGuess.state, actorOf(CY), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(cyGuess.state.phase).toBe("reveal");
    expect(cyGuess.state.participantScores["ben"]).toBe(4);

    const switched = handleParticipantChange(ctx, cyGuess.state, {
      type: "gm_changed",
      participantId: BEN.id,
      isGm: true,
      gmMode: "moderating",
    }).state;

    const board = getLeaderboard(switched)!;
    expect(board.mode).toBe("individual");
    expect(board.entries.find((entry) => entry.id === "ben")).toMatchObject({
      score: 4,
      rank: 1,
      badge: "Leading",
    });
    // Zero-score moderating GM stays off the leaderboard.
    expect(board.entries.some((entry) => entry.id === MOD_GM.id)).toBe(false);

    // Round 2 is skipped, then the game finishes on the podium.
    let current = act(ctx, switched, actorOf(MOD_GM), { type: "next_round" }).state;
    expect(current.phase).toBe("clue");
    current = act(ctx, current, actorOf(MOD_GM), { type: "force_reveal" }).state;
    expect(current.phase).toBe("reveal");
    const finish = act(ctx, current, actorOf(MOD_GM), { type: "next_round" });
    expect(finish.state.phase).toBe("podium");
    const commit = finish.effects.find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ben")).toMatchObject({
      rawScore: 4,
      rank: 1,
    });
  });

  it("keeps a scored squad whose sole member switches to moderating on leaderboard and podium (R3-03)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], {
      mode: "teams",
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: false,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(initial.phase).toBe("clue");
    expect(initial.currentPsychicId).toBe("ada");
    expect(initial.fallbackGuess).toBe(true);
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Solo squad" });
    const guess = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(guess.state.phase).toBe("reveal");
    expect(guess.state.teams.find((t) => t.id === teamAId)?.score).toBe(4);

    const switched = handleParticipantChange(ctx, guess.state, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(switched.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(switched.teams.find((t) => t.id === teamAId)?.score).toBe(4);

    const board = getLeaderboard(switched)!;
    expect(board.mode).toBe("team");
    expect(board.entries.find((entry) => entry.id === teamAId)).toMatchObject({
      score: 4,
      rank: 1,
      badge: "Leading",
    });
    expect(board.secondaryEntries?.find((entry) => entry.id === "ada")?.score).toBe(4);

    // Restoring the returning player puts them back on their scored squad.
    const back = handleParticipantChange(ctx, switched, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(back.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);
    // Flip to moderating again for the podium check.
    const remoderated = handleParticipantChange(ctx, back, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "moderating",
    }).state;

    // Round 2 is skipped, then the game finishes on the podium.
    let current = act(ctx, remoderated, actorOf(MOD_GM), { type: "next_round" }).state;
    expect(current.phase).toBe("clue");
    current = act(ctx, current, actorOf(MOD_GM), { type: "force_reveal" }).state;
    expect(current.phase).toBe("reveal");
    const finish = act(ctx, current, actorOf(MOD_GM), { type: "next_round" });
    expect(finish.state.phase).toBe("podium");
    expect(finish.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    const commit = finish.effects.find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
      rawScore: 4,
      rank: 1,
      teamId: teamAId,
    });
    expect(commit.result.standings.some((s) => s.participantId === "gm-mod")).toBe(false);
  });
});

describe("On The Dial Round 6 regressions", () => {
  it("R6-06: refreshes the stored podium when a podium player is kicked or changes role", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], {
      mode: "solo",
      totalRounds: 2,
      enableStealBet: false,
    });
    let state = initial;
    expect(state.currentPsychicId).toBe("ada");
    const target1 = state.targetPos!;
    state = act(ctx, state, actorOf(ADA), { type: "submit_clue", clue: "Sunday morning" }).state;
    state = act(ctx, state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: true,
    }).state;
    state = act(ctx, state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target1, 30),
      locked: true,
    }).state;
    expect(state.phase).toBe("reveal");
    expect(state.participantScores.ben ?? 0).toBeGreaterThan(0);
    expect(state.participantScores.cy ?? 0).toBe(0);

    // Round 2: Ben psychics, both guessers miss.
    state = act(ctx, state, actorOf(ADA), { type: "next_round" }).state;
    expect(state.currentPsychicId).toBe("ben");
    const target2 = state.targetPos!;
    state = act(ctx, state, actorOf(BEN), { type: "submit_clue", clue: "Payday Friday" }).state;
    state = act(ctx, state, actorOf(ADA), {
      type: "set_guess",
      position: guessPos(target2, 30),
      locked: true,
    }).state;
    state = act(ctx, state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target2, 30),
      locked: true,
    }).state;
    expect(state.phase).toBe("reveal");
    const finished = act(ctx, state, actorOf(MOD_GM), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    const podiumBefore = view(finished.state, STAGE_VIEWER).podium!;
    expect(podiumBefore.winnerLabel).toContain("Ben");

    // Kick the champion while the podium is showing.
    const kicked = handleParticipantChange(ctx, finished.state, {
      type: "left",
      participantId: "ben",
    });
    expect(kicked.state.phase).toBe("podium");
    expect(
      (kicked.effects ?? []).some((effect) => effect.type === "commit_result"),
    ).toBe(false);
    const podiumAfter = view(kicked.state, STAGE_VIEWER).podium!;
    expect(podiumAfter.winnerLabel).toBe("Ada");
    expect(podiumAfter.summary).toContain("Ada");
    expect(JSON.stringify(podiumAfter)).not.toContain("Ben");

    // A 0-score player switching to moderating refreshes without re-committing.
    const gmChanged = handleParticipantChange(ctx, kicked.state, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    });
    expect(
      (gmChanged.effects ?? []).some((effect) => effect.type === "commit_result"),
    ).toBe(false);
    expect(gmChanged.state.phase).toBe("podium");
    expect(view(gmChanged.state, STAGE_VIEWER).podium?.winnerLabel).toBe("Ada");
    expect(getLeaderboard(gmChanged.state)?.entries.some((entry) => entry.id === "cy")).toBe(false);
  });
});


/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("On The Dial post-podium roster guards", () => {
  function playSoloToPodium() {
    const { ctx, initial } = setup([ADA, BEN, CY, MOD_GM], {
      mode: "solo",
      totalRounds: 2,
    });
    const target1 = initial.targetPos!;
    const clue1 = act(ctx, initial, actorOf(ADA), {
      type: "submit_clue",
      clue: "Sunday morning",
    });
    const g1 = act(ctx, clue1.state, actorOf(BEN), {
      type: "set_guess",
      position: target1,
      locked: true,
    });
    const g2 = act(ctx, g1.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target1, 8),
      locked: true,
    });
    expect(g2.state.phase).toBe("reveal");
    const round2 = act(ctx, g2.state, actorOf(ADA), { type: "next_round" });
    const target2 = round2.state.targetPos!;
    const clue2 = act(ctx, round2.state, actorOf(BEN), {
      type: "submit_clue",
      clue: "Payday Friday",
    });
    const g3 = act(ctx, clue2.state, actorOf(ADA), {
      type: "set_guess",
      position: target2,
      locked: true,
    });
    const g4 = act(ctx, g3.state, actorOf(CY), {
      type: "set_guess",
      position: guessPos(target2, 15),
      locked: true,
    });
    expect(g4.state.phase).toBe("reveal");
    const finished = act(ctx, g4.state, actorOf(BEN), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    return { ctx, state: finished.state };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playSoloToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(getLeaderboard(joined)?.entries.map((e) => e.id)).not.toContain("late");

    const updated = handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: participant("late2", { nickname: "Late Two" }),
    }).state;
    expect(getLeaderboard(updated)?.entries.map((e) => e.id)).not.toContain("late2");

    const gmPlaying = handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(getLeaderboard(gmPlaying)?.entries.map((e) => e.id)).not.toContain("gm-mod");
  });

  it("refreshes stored podium on profile_updated and gm_changed without re-committing (R7-02)", () => {
    const { ctx, state } = playSoloToPodium();
    const winnerId = getLeaderboard(state)?.entries.find((e) => e.rank === 1)?.id;
    if (!winnerId) throw new Error("missing winner");
    const winnerEntry = state.roster.find((p) => p.id === winnerId);
    if (!winnerEntry) throw new Error("missing winner entry");

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: {
        id: winnerEntry.id,
        nickname: "Fresh Winner",
        avatarColor: winnerEntry.avatarColor,
        avatarIcon: winnerEntry.avatarIcon,
        isGm: winnerEntry.isGm,
        gmMode: winnerEntry.gmMode,
        connected: winnerEntry.connected,
        clubProfileId: null,
      },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.winnerLabel).toContain("Fresh Winner");

    const tampered = {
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
    expect(gmSwitched.state.podium?.winnerLabel).toContain("GM Refresh Winner");
  });

  it("returns a played competitor to their scored squad through Playing -> Moderating -> Playing at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], {
      mode: "teams",
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: false,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(initial.phase).toBe("clue");
    const target = initial.targetPos!;
    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Solo squad" });
    const guess = act(ctx, clue.state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(guess.state.phase).toBe("reveal");
    const round2 = act(ctx, guess.state, actorOf(MOD_GM), { type: "next_round" });
    expect(round2.state.phase).toBe("clue");
    const skipped = act(ctx, round2.state, actorOf(MOD_GM), { type: "force_reveal" });
    expect(skipped.state.phase).toBe("reveal");
    const finished = act(ctx, skipped.state, actorOf(MOD_GM), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    expect(finished.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);

    const moderating = handleParticipantChange(ctx, finished.state, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "moderating",
    }).state;
    const restored = handleParticipantChange(ctx, moderating, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);
    expect(restored.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    expect(view(restored, viewerOf(ADA)).myTeamId).toBe(teamAId);
    expect(getLeaderboard(restored)?.entries[0]).toMatchObject({ id: teamAId, score: 4 });
  });
});

/* -------------------------------------------------------------------------- */
/* Round 13 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("On The Dial Round 13 regressions", () => {
  it("R13-A: old ex-member of a 0-point squad is never credited after moderating", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], {
      mode: "teams",
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: false,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(initial.phase).toBe("clue");
    expect(initial.currentPsychicId).toBe("ada");
    const target = initial.targetPos!;

    const clue = act(ctx, initial, actorOf(ADA), { type: "submit_clue", clue: "Solo start" });
    expect(clue.state.phase).toBe("guess");

    // Ada moderates before her 0-point squad scores.
    let state = handleParticipantChange(ctx, clue.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(state.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: false,
    });

    // Eve joins the emptied 0-score squad.
    const eve = participant("eve", {
      nickname: "Eve",
      avatarColor: "rust",
      avatarIcon: "op_blitz",
    });
    state = handleParticipantChange(ctx, state, { type: "joined", participant: eve }).state;
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["eve"]);

    // Opposing player Ben lands the fallback guess -> Team A scores 4.
    const guess = act(ctx, state, actorOf(BEN), {
      type: "set_guess",
      position: target,
      locked: true,
    });
    expect(guess.state.phase).toBe("reveal");
    expect(guess.state.teams.find((t) => t.id === teamAId)?.score).toBe(4);

    const board = getLeaderboard(guess.state)!;
    expect(board.secondaryEntries?.some((e) => e.id === "eve")).toBe(true);
    expect(board.secondaryEntries?.some((e) => e.id === "ada")).toBe(false);

    // Finish the match: Ada stays off the committed podium standings.
    let current = act(ctx, guess.state, actorOf(MOD_GM), { type: "next_round" }).state;
    expect(current.phase).toBe("clue");
    current = act(ctx, current, actorOf(MOD_GM), { type: "force_reveal" }).state;
    const finished = act(ctx, current, actorOf(MOD_GM), { type: "next_round" });
    expect(finished.state.phase).toBe("podium");
    const commit = (finished.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
    expect(commit.result.standings.some((s) => s.participantId === "eve")).toBe(true);

    // Podium toggle for the old ex-member stays blocked.
    const toggled = handleParticipantChange(ctx, finished.state, {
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

describe("On The Dial Round 14 regressions", () => {
  it("R14-02: a real 0-point competitor survives Playing -> Moderating -> Playing at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], {
      mode: "teams",
      totalRounds: 2,
      teamCount: 2,
      useRoomTeams: false,
      enableStealBet: false,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(initial.phase).toBe("clue");
    expect(initial.currentPsychicId).toBe("ada");

    // Skipped 0-point round, then Ada moderates before her squad scores.
    let current = act(ctx, initial, actorOf(MOD_GM), { type: "force_reveal" }).state;
    expect(current.phase).toBe("reveal");
    let state = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(state.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: false,
    });
    expect(state.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(state.teams.find((t) => t.id === teamAId)?.score).toBe(0);

    // Skip/reveal the second 0-point round to the podium.
    current = act(ctx, state, actorOf(MOD_GM), { type: "next_round" }).state;
    expect(current.phase).toBe("clue");
    current = act(ctx, current, actorOf(MOD_GM), { type: "force_reveal" }).state;
    expect(current.phase).toBe("reveal");
    const finished = act(ctx, current, actorOf(MOD_GM), { type: "next_round" });
    current = finished.state;
    expect(current.phase).toBe("podium");

    // Real 0-pt competitor toggles back to Playing -> Team A restored at 0.
    const toggled = handleParticipantChange(ctx, current, {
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
    const board = getLeaderboard(toggled)!;
    expect(board.entries.some((e) => e.id === teamAId && e.score === 0)).toBe(true);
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
    expect(getLeaderboard(late)!.secondaryEntries?.some((e) => e.id === "eve")).toBe(false);
    expect(getLeaderboard(late)!.secondaryEntries?.some((e) => e.id === "ada")).toBe(true);
  });
});
