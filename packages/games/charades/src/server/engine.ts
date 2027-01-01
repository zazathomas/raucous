import type {
  AvatarColorId,
  AvatarIconId,
  CharadesPrompt,
  ContentPackFull,
  Difficulty,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  TeamPreset,
} from "@raucous/shared";
import { CharadesPromptSchema, TEAM_PRESETS } from "@raucous/shared";
import type { z } from "zod";
import type {
  GameActor,
  GameContext,
  GameEffect,
  GameFinalResult,
  GameParticipant,
  GameStandingResult,
  ParticipantEvent,
  ServerGameModule,
  StateViewer,
  TransitionResult,
} from "@raucous/game-sdk";
import {
  defineServerGameModule,
  getCompetingParticipants,
  isAnyGm,
  isCompetingParticipant,
  isModeratingGm,
  rankScoreEntries,
  shuffleArray,
} from "@raucous/game-sdk";

import {
  CHARADES_GAME_ID,
  CHARADES_MANIFEST,
  CharadesActionSchema,
  CharadesConfigSchema,
  DEFAULT_CHARADES_CONFIG,
  summarizeTurnHistory,
} from "../shared/index.js";
import type {
  CharadesAction,
  CharadesActorPublic,
  CharadesConfig,
  CharadesPhase,
  CharadesPodiumView,
  CharadesSoloGuesserOption,
  CharadesTeamPublic,
  CharadesView,
  TurnWordRecord,
} from "../shared/index.js";
import { CHARADES_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const CHARADES_TURN_TIMER_ID = "turn";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface CharadesRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  /** Squad the participant competed on before switching to moderating mid-game. */
  formerTeamId?: string;
  /** True only when that former squad already had points when they stepped out. */
  formerTeamScored?: boolean;
}

export interface CharadesTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastTurnDelta: number;
}

export interface CharadesDeckPrompt {
  id: string;
  text: string;
  category: string;
  difficulty: Difficulty;
  hint?: string;
}

export interface CharadesState {
  phase: CharadesPhase;
  config: CharadesConfig;
  packTitles: string[];
  roster: CharadesRosterEntry[];
  teams: CharadesTeamState[];
  /** Participants who actually competed during this match (incl. 0-pt players). */
  playedParticipantIds: string[];
  turnQueue: string[];
  turnIndex: number;
  currentActorId: string | null;
  /** Teams mode: the actor's squad snapshotted when the turn began. */
  turnTeamId: string | null;
  deck: CharadesDeckPrompt[];
  discard: CharadesDeckPrompt[];
  activePrompt: CharadesDeckPrompt | null;
  /** Bumped every time a prompt is drawn or cleared to reject stale taps. */
  cardSequence: number;
  paused: boolean;
  turnHistory: TurnWordRecord[];
  /** Team actor MVP tallies in teams mode; individual points in solo mode. */
  participantScores: Record<string, number>;
  /** Scores captured the moment the current turn began acting. */
  turnStartScores: Record<string, number>;
  /** Per-turn final guessed counts by actor (used for Best Turn highlights). */
  turnResults: Array<{ actorId: string; guessed: number }>;
  previousRanks: Record<string, number>;
  lastDeltas: Record<string, number>;
  totalGuessed: number;
  bestTurnCount: number;
  bestTurnActorId: string | null;
  podium: CharadesPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: CharadesConfig): CharadesConfig {
  const parsed = CharadesConfigSchema.safeParse(input);
  if (parsed.success) {
    return parsed.data;
  }
  return {
    ...DEFAULT_CHARADES_CONFIG,
    packIds: [...DEFAULT_CHARADES_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): CharadesRosterEntry {
  return {
    id: p.id,
    nickname: p.nickname,
    avatarColor: p.avatarColor,
    avatarIcon: p.avatarIcon,
    isGm: p.isGm,
    gmMode: p.gmMode,
    competing: isCompetingParticipant(p),
  };
}

function cloneState(state: CharadesState): CharadesState {
  return {
    ...state,
    config: {
      ...state.config,
      packIds: [...state.config.packIds],
      teamNames: state.config.teamNames ? [...state.config.teamNames] : undefined,
      teamAssignments: state.config.teamAssignments
        ? { ...state.config.teamAssignments }
        : undefined,
    },
    packTitles: [...state.packTitles],
    roster: state.roster.map((p) => ({ ...p })),
    teams: state.teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
    playedParticipantIds: [...state.playedParticipantIds],
    turnQueue: [...state.turnQueue],
    deck: [...state.deck],
    discard: [...state.discard],
    activePrompt: state.activePrompt ? { ...state.activePrompt } : null,
    turnHistory: state.turnHistory.map((h) => ({ ...h })),
    participantScores: { ...state.participantScores },
    turnStartScores: { ...state.turnStartScores },
    turnResults: state.turnResults.map((result) => ({ ...result })),
    previousRanks: { ...state.previousRanks },
    lastDeltas: { ...state.lastDeltas },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null,
  };
}

function isModeratingActor(actor: GameActor): boolean {
  return actor.isGm && actor.gmMode === "moderating";
}

function builtinFallbackPrompts(packId?: string): CharadesDeckPrompt[] {
  const pack: ContentPackFull<CharadesPrompt> | undefined =
    (packId ? CHARADES_BUILTIN_PACKS.find((p) => p.id === packId) : undefined) ??
    CHARADES_BUILTIN_PACKS[0];
  if (!pack) return [];
  return pack.items.map((item) => ({
    id: item.id,
    text: item.text,
    category: item.category,
    difficulty: item.difficulty,
    ...(item.hint ? { hint: item.hint } : {}),
  }));
}

function loadDeckPrompts(
  ctx: GameContext,
  config: CharadesConfig,
): { prompts: CharadesDeckPrompt[]; packTitles: string[] } {
  const collected: CharadesDeckPrompt[] = [];
  const titles: string[] = [];
  const seenIds = new Set<string>();

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== CHARADES_GAME_ID) return false;
    let addedAny = false;
    for (const raw of pack.items) {
      const parsed = CharadesPromptSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      collected.push({
        id: item.id,
        text: item.text,
        category: item.category,
        difficulty: item.difficulty,
        ...(item.hint ? { hint: item.hint } : {}),
      });
      addedAny = true;
    }
    if (addedAny && !titles.includes(pack.title)) {
      titles.push(pack.title);
    }
    return addedAny;
  };

  for (const packId of config.packIds) {
    addPack(ctx.packs.getPack(packId));
  }

  if (collected.length === 0) {
    // Fall back to the first available charades pack from the provider.
    for (const meta of ctx.packs.listPacks(CHARADES_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (collected.length === 0) {
    // Last resort: always guarantee a playable built-in deck.
    addPack(CHARADES_BUILTIN_PACKS[0]);
  }

  let filtered = collected;
  if (config.difficultyFilter !== "all") {
    const matching = collected.filter((p) => p.difficulty === config.difficultyFilter);
    if (matching.length >= 5) {
      filtered = matching;
    }
  }

  return { prompts: filtered, packTitles: titles };
}

function teamFromPreset(
  config: CharadesConfig,
  preset: TeamPreset,
  index: number,
): CharadesTeamState {
  const customName = config.teamNames?.[index]?.trim();
  return {
    id: preset.id,
    name: customName && customName.length > 0 ? customName : preset.name,
    colorId: preset.colorId,
    hex: preset.hex,
    memberIds: [],
    score: 0,
    lastTurnDelta: 0,
  };
}

function teamPresetIndex(teamId: string): number {
  return TEAM_PRESETS.findIndex((preset) => preset.id === teamId);
}

function clearFormerTeamHistory(entry: CharadesRosterEntry): void {
  delete entry.formerTeamId;
  entry.formerTeamScored = false;
}

/**
 * Wipe stale team-keyed history and former-member links whenever a fresh,
 * rebuilt, or restored squad claims a preset id.
 */
function clearStaleTeamHistory(
  state: CharadesState,
  teamId: string,
  exceptParticipantId?: string,
): void {
  delete state.previousRanks[teamId];
  delete state.lastDeltas[teamId];
  delete state.turnStartScores[teamId];
  for (const entry of state.roster) {
    if (entry.id === exceptParticipantId) continue;
    if (entry.formerTeamId === teamId) clearFormerTeamHistory(entry);
  }
}

function buildTeams(
  config: CharadesConfig,
  competing: readonly { readonly id: string }[],
): CharadesTeamState[] {
  if (config.mode !== "teams" || competing.length === 0) {
    return [];
  }

  const targetCount = Math.max(
    1,
    Math.min(config.teamCount, competing.length, TEAM_PRESETS.length),
  );
  const presets: readonly TeamPreset[] = TEAM_PRESETS.slice(0, targetCount);

  const teams: CharadesTeamState[] = presets.map((preset, index) =>
    teamFromPreset(config, preset, index),
  );

  if (teams.length === 0) return [];

  const teamById = new Map(teams.map((t) => [t.id, t] as const));
  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  // First apply explicit GM assignments.
  for (const p of competing) {
    const targetId = assignments[p.id];
    if (!targetId) continue;
    const team = teamById.get(targetId);
    if (!team) continue;
    if (assigned.has(p.id)) continue;
    team.memberIds.push(p.id);
    assigned.add(p.id);
  }

  // Then balance the remaining players into the smallest team, round-robin.
  for (const p of competing) {
    if (assigned.has(p.id)) continue;
    let smallest = teams[0];
    if (!smallest) continue;
    for (const team of teams) {
      if (team.memberIds.length < smallest.memberIds.length) {
        smallest = team;
      }
    }
    smallest.memberIds.push(p.id);
    assigned.add(p.id);
  }

  // Never keep an empty team around.
  return teams.filter((team) => team.memberIds.length > 0);
}

function competingMemberCount(state: CharadesState, team: CharadesTeamState): number {
  let count = 0;
  for (const id of team.memberIds) {
    if (state.roster.some((p) => p.id === id && p.competing)) count += 1;
  }
  return count;
}

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshSquad(state: CharadesState): CharadesTeamState | null {
  const usedIds = new Set(state.teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let fresh: CharadesTeamState | null = null;
  if (presetIndex >= 0) {
    const preset = TEAM_PRESETS[presetIndex];
    if (preset) fresh = teamFromPreset(state.config, preset, presetIndex);
  } else {
    const fallback = TEAM_PRESETS[0];
    if (!fallback) return null;
    let suffix = state.teams.length + 1;
    let id = `squad-${suffix}`;
    while (usedIds.has(id)) {
      suffix += 1;
      id = `squad-${suffix}`;
    }
    fresh = {
      ...teamFromPreset(state.config, fallback, 0),
      id,
      name: `${fallback.name} ${suffix}`,
    };
  }
  if (!fresh) return null;
  clearStaleTeamHistory(state, fresh.id);
  return fresh;
}

function assignToSmallestTeam(state: CharadesState, participantId: string): void {
  if (state.teams.length === 0) {
    // Every squad was retired — rebuild squads for the current competing
    // roster so a late joiner still gets seated (R9-02).
    state.teams = buildTeams(
      state.config,
      state.roster.filter((p) => p.competing),
    );
    for (const team of state.teams) {
      clearStaleTeamHistory(state, team.id, participantId);
    }
  }
  const teams = state.teams;
  if (teams.length === 0) return;
  if (teams.some((team) => team.memberIds.includes(participantId))) return;
  // Never place a newcomer onto a retained score-only squad (no competing
  // members but carried points) — they would inherit prior points (R5-05).
  // Freshly created empty squads stay eligible for normal balancing.
  const eligible = teams.filter(
    (team) => !(competingMemberCount(state, team) === 0 && team.score > 0),
  );
  let candidates = eligible;
  if (candidates.length === 0) {
    const fresh = createFreshSquad(state);
    if (fresh) {
      state.teams.push(fresh);
      if (teamPresetIndex(fresh.id) >= 0) {
        state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      }
      candidates = [fresh];
    }
  }
  let smallest = candidates[0];
  if (!smallest) return;
  for (const team of candidates) {
    const count = competingMemberCount(state, team);
    const smallestCount = competingMemberCount(state, smallest);
    if (
      count < smallestCount ||
      (count === smallestCount && team.memberIds.length < smallest.memberIds.length)
    ) {
      smallest = team;
    }
  }
  smallest.memberIds.push(participantId);
}

/**
 * Give a participant returning from moderating back to playing a squad. Prefer
 * the squad they left; if it was pruned while empty, recreate it (up to the
 * configured squad count) instead of merging them into a rival squad (R2-01).
 */
function placeReturningCompetitor(
  state: CharadesState,
  participantId: string,
  formerTeamId: string | undefined,
): void {
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return;
  if (formerTeamId) {
    const existing = state.teams.find((team) => team.id === formerTeamId);
    if (existing) {
      existing.memberIds.push(participantId);
      return;
    }
    const competingCount = state.roster.filter((p) => p.competing).length;
    const targetTeamCount = Math.max(
      1,
      Math.min(state.config.teamCount, competingCount, TEAM_PRESETS.length),
    );
    const presetIndex = teamPresetIndex(formerTeamId);
    const preset = presetIndex >= 0 ? TEAM_PRESETS[presetIndex] : undefined;
    // Retained score-only squads must not consume a slot against a returning
    // competitor restoring their own pruned squad (R9-01).
    const activeTeamCount = state.teams.filter(
      (team) => competingMemberCount(state, team) > 0,
    ).length;
    if (preset && activeTeamCount < targetTeamCount) {
      const restored = teamFromPreset(state.config, preset, presetIndex);
      restored.memberIds.push(participantId);
      state.teams.push(restored);
      state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      clearStaleTeamHistory(state, restored.id, participantId);
      return;
    }
  }
  // Returning from a pruned 0-pt squad (whether formerTeamId was a synthetic
  // `squad-N`, full active slots, OR cleared by `clearStaleTeamHistory` when a
  // fresh/restored squad reused its preset id): never merge into a rival squad
  // that already has points — join a 0-pt squad if mid-game, or mint a fresh
  // 0-pt squad (and on podium, always mint a fresh 0-pt squad).
  if (state.phase !== "podium") {
    const zeroScoreSquads = state.teams.filter((team) => team.score === 0);
    if (zeroScoreSquads.length > 0) {
      let smallest = zeroScoreSquads[0]!;
      for (const team of zeroScoreSquads) {
        if (competingMemberCount(state, team) < competingMemberCount(state, smallest)) {
          smallest = team;
        }
      }
      smallest.memberIds.push(participantId);
      return;
    }
  }
  const fresh = createFreshSquad(state);
  if (fresh) {
    fresh.memberIds.push(participantId);
    state.teams.push(fresh);
    if (teamPresetIndex(fresh.id) >= 0) {
      state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
    }
    return;
  }
  assignToSmallestTeam(state, participantId);
}

function removeParticipantFromTeams(teams: CharadesTeamState[], participantId: string): void {
  for (const team of teams) {
    if (team.memberIds.includes(participantId)) {
      team.memberIds = team.memberIds.filter((id) => id !== participantId);
    }
  }
}

function findTeamForParticipant(
  state: CharadesState,
  participantId: string,
): CharadesTeamState | undefined {
  return state.teams.find((team) => team.memberIds.includes(participantId));
}

function teamHasRetainedScorer(state: CharadesState, teamId: string): boolean {
  return state.roster.some(
    (p) =>
      p.formerTeamId === teamId &&
      p.formerTeamScored === true &&
      !p.competing,
  );
}

/**
 * Squads still eligible for standings: active competing squads, plus squads
 * kept alive by a still-in-room former member who already earned points before
 * switching to moderating. Kicked/left members are gone from the roster, so a
 * 0-roster ghost squad is never revived (R4).
 */
/**
 * True when a participant actually took part in the match that just finished,
 * so a post-podium role switch can restore a real competitor's standing while
 * never inserting a brand-new late joiner / moderator into the podium (QA7-02).
 */
function hasPlayedCharadesMatch(state: CharadesState, participantId: string): boolean {
  if (state.playedParticipantIds.includes(participantId)) return true;
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return true;
  if ((state.participantScores[participantId] ?? 0) > 0) return true;
  const entry = state.roster.find((p) => p.id === participantId);
  // A stale/cleared former link (or an unscored ex-member) never counts as
  // having played a recreated squad.
  return entry?.formerTeamId !== undefined && entry.formerTeamScored === true;
}

function rememberPlayedParticipant(state: CharadesState, participantId: string): void {
  if (state.phase === "podium") return;
  if (!state.playedParticipantIds.includes(participantId)) {
    state.playedParticipantIds.push(participantId);
  }
}

function teamsWithActiveEntries(state: CharadesState): CharadesTeamState[] {
  return state.teams.filter(
    (team) =>
      team.memberIds.some((id) => state.roster.some((p) => p.id === id && p.competing)) ||
      (team.score > 0 && teamHasRetainedScorer(state, team.id)),
  );
}

function creditedMemberIdsForTeam(state: CharadesState, team: CharadesTeamState): string[] {
  const ids = new Set<string>();
  for (const id of team.memberIds) {
    if (state.roster.some((p) => p.id === id && p.competing)) ids.add(id);
  }
  for (const p of state.roster) {
    if (
      p.formerTeamId === team.id &&
      p.formerTeamScored === true &&
      !p.competing
    ) {
      ids.add(p.id);
    }
  }
  return [...ids];
}

/** Drop future turn slots whose actor has left or stopped competing. */
function pruneNonCompetingFutureTurns(state: CharadesState): void {
  const competingById = new Map(
    state.roster.filter((p) => p.competing).map((p) => [p.id, true] as const),
  );
  state.turnQueue = state.turnQueue.filter(
    (id, index) => index <= state.turnIndex || competingById.has(id),
  );
}

interface SwapActorPlan {
  targetIndex: number;
  futureIndex: number | null;
  reject: boolean;
}

/**
 * Plan a GM actor swap without mutating state. In Teams mode, swapping to a
 * player with no turn left in the queue must preserve each squad's turn count
 * (by moving the outgoing actor into a future slot on the target's squad) or
 * be rejected when no such slot exists.
 */
function planGmSwapActor(state: CharadesState, participantId: string): SwapActorPlan {
  const inQueueRange = state.turnIndex >= 0 && state.turnIndex < state.turnQueue.length;
  if (!inQueueRange) {
    return { targetIndex: -1, futureIndex: null, reject: false };
  }
  const targetIndex = state.turnQueue.indexOf(participantId, state.turnIndex);
  if (targetIndex !== -1) {
    return { targetIndex, futureIndex: null, reject: false };
  }
  if (state.config.mode !== "teams") {
    return { targetIndex: -1, futureIndex: null, reject: false };
  }
  const outgoingId = state.turnQueue[state.turnIndex] ?? state.currentActorId;
  const targetTeam = findTeamForParticipant(state, participantId);
  const outgoingTeam = outgoingId ? findTeamForParticipant(state, outgoingId) : undefined;
  if (!targetTeam || !outgoingTeam || targetTeam.id === outgoingTeam.id) {
    return { targetIndex: -1, futureIndex: null, reject: false };
  }
  for (let i = state.turnIndex + 1; i < state.turnQueue.length; i += 1) {
    const id = state.turnQueue[i];
    if (!id) continue;
    if (findTeamForParticipant(state, id)?.id === targetTeam.id) {
      return { targetIndex: -1, futureIndex: i, reject: false };
    }
  }
  return { targetIndex: -1, futureIndex: null, reject: true };
}

function buildTurnQueue(
  config: CharadesConfig,
  competing: readonly GameParticipant[],
  teams: readonly CharadesTeamState[],
  random: () => number,
): string[] {
  const queue: string[] = [];

  if (config.mode === "teams") {
    if (teams.length === 0) return [];
    const rounds = Math.max(1, Math.ceil(competing.length / teams.length));
    const rotations = rounds * config.turnsPerPlayer;
    for (let r = 0; r < rotations; r += 1) {
      for (const team of teams) {
        if (team.memberIds.length === 0) continue;
        const member = team.memberIds[r % team.memberIds.length];
        if (member) queue.push(member);
      }
    }
    return queue;
  }

  const shuffled = shuffleArray(
    competing.map((p) => p.id),
    random,
  );
  if (shuffled.length === 0) return [];
  for (let t = 0; t < config.turnsPerPlayer; t += 1) {
    queue.push(...shuffled);
  }
  return queue;
}

function snapshotScores(state: CharadesState): Record<string, number> {
  const scores: Record<string, number> = {};
  if (state.config.mode === "teams") {
    for (const team of state.teams) {
      scores[team.id] = team.score;
    }
  } else {
    for (const entry of state.roster) {
      if (!entry.competing) continue;
      scores[entry.id] = state.participantScores[entry.id] ?? 0;
    }
  }
  return scores;
}

function computeRanksFromScores(
  state: CharadesState,
  scores: Record<string, number>,
): Record<string, number> {
  const entries =
    state.config.mode === "teams"
      ? state.teams.map((team) => ({ id: team.id, score: scores[team.id] ?? 0 }))
      : state.roster
          .filter((p) => p.competing)
          .map((p) => ({ id: p.id, score: scores[p.id] ?? 0 }));

  const ranked = rankScoreEntries(entries);
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

function syncDeltas(state: CharadesState): void {
  const deltas: Record<string, number> = {};
  if (state.config.mode === "teams") {
    for (const team of state.teams) {
      const delta = team.score - (state.turnStartScores[team.id] ?? 0);
      team.lastTurnDelta = delta;
      deltas[team.id] = delta;
    }
  } else {
    for (const entry of state.roster) {
      if (!entry.competing) continue;
      const delta =
        (state.participantScores[entry.id] ?? 0) - (state.turnStartScores[entry.id] ?? 0);
      if (delta !== 0) deltas[entry.id] = delta;
    }
  }
  state.lastDeltas = deltas;
}

function resetTurnDeltas(state: CharadesState): void {
  for (const team of state.teams) {
    team.lastTurnDelta = 0;
  }
  state.lastDeltas = {};
}

function findNextValidTurnIndex(state: CharadesState, fromIndex: number): number | null {
  for (let i = Math.max(0, fromIndex); i < state.turnQueue.length; i += 1) {
    const id = state.turnQueue[i];
    if (!id) continue;
    const entry = state.roster.find((p) => p.id === id);
    if (entry && entry.competing) {
      return i;
    }
  }
  return null;
}

function isPlayableReadyActor(state: CharadesState, participantId: string | null): boolean {
  if (!participantId) return false;
  const entry = state.roster.find((p) => p.id === participantId);
  return entry !== undefined && entry.competing;
}

/**
 * Guarantees a `ready` turn always has a valid competing actor. Searches the
 * turn queue from the current turnIndex first (never silently eating the
 * scheduled slot), then falls back to any remaining competing player, and
 * finally finishes the game cleanly when nobody can act.
 */
function repairReadyActor(state: CharadesState, effects: GameEffect[]): boolean {
  if (isPlayableReadyActor(state, state.currentActorId)) return true;

  const replacementIndex = findNextValidTurnIndex(state, state.turnIndex);
  if (replacementIndex !== null) {
    advanceToNextTurn(state, replacementIndex);
    return true;
  }

  const fallback = state.roster.find((p) => p.competing);
  if (fallback) {
    if (state.turnIndex >= 0 && state.turnIndex < state.turnQueue.length) {
      state.turnQueue[state.turnIndex] = fallback.id;
    } else if (state.turnIndex >= state.turnQueue.length) {
      state.turnIndex = state.turnQueue.length;
      state.turnQueue.push(fallback.id);
    } else {
      state.turnIndex = 0;
      state.turnQueue[0] = fallback.id;
    }
    state.currentActorId = fallback.id;
    state.phase = "ready";
    return true;
  }

  finishGame(state, effects);
  return false;
}

function drawPromptFrom(
  state: CharadesState,
  ctx: GameContext,
): { prompt: CharadesDeckPrompt; deck: CharadesDeckPrompt[]; discard: CharadesDeckPrompt[] } | null {
  let deck = [...state.deck];
  let discard = [...state.discard];
  let recycledActive = false;

  if (deck.length === 0) {
    if (discard.length > 0) {
      deck = shuffleArray(discard, ctx.random);
      discard = [];
    } else if (state.activePrompt) {
      // Single-prompt custom deck: recycle the active card instead of falling back to built-in packs.
      deck = [state.activePrompt];
      discard = [];
      recycledActive = true;
    } else {
      // Guarantee a game never crashes when the deck runs dry.
      deck = shuffleArray(builtinFallbackPrompts(state.config.packIds[0]), ctx.random);
    }
  }

  const prompt = deck[0];
  if (!prompt) return null;

  deck = deck.slice(1);
  if (state.activePrompt && !recycledActive) {
    discard = [...discard, state.activePrompt];
  }
  return { prompt, deck, discard };
}

function applyWordCredit(
  state: CharadesState,
  actorId: string,
  record: TurnWordRecord,
  sign: 1 | -1,
): void {
  if (state.config.mode === "teams") {
    // Prefer the squad snapshotted at turn start so recapping after the actor
    // left still adjusts the right squad's score.
    const team =
      (state.turnTeamId ? state.teams.find((t) => t.id === state.turnTeamId) : undefined) ??
      state.teams.find((t) => t.memberIds.includes(actorId));
    if (team) {
      team.score = Math.max(0, team.score + sign);
    }
    state.participantScores[actorId] = Math.max(0, (state.participantScores[actorId] ?? 0) + sign);
  } else {
    state.participantScores[actorId] = Math.max(0, (state.participantScores[actorId] ?? 0) + sign);
    if (record.guesserId && record.guesserId !== actorId) {
      state.participantScores[record.guesserId] = Math.max(
        0,
        (state.participantScores[record.guesserId] ?? 0) + sign,
      );
    }
  }
  syncDeltas(state);
}

function recomputeBestTurn(state: CharadesState): void {
  let bestCount = 0;
  let bestActorId: string | null = null;
  for (const result of state.turnResults) {
    if (result.guessed > bestCount) {
      bestCount = result.guessed;
      bestActorId = result.actorId;
    }
  }
  state.bestTurnCount = bestCount;
  state.bestTurnActorId = bestActorId;
}

function enterTurnSummary(state: CharadesState): void {
  state.phase = "turn_summary";
  state.paused = false;
  if (state.activePrompt) {
    state.discard = [...state.discard, state.activePrompt];
    state.activePrompt = null;
  }
  state.previousRanks = computeRanksFromScores(state, state.turnStartScores);
  syncDeltas(state);

  const guessedThisTurn = summarizeTurnHistory(state.turnHistory).guessed;
  const actorId = state.currentActorId;
  if (actorId) {
    state.turnResults = [...state.turnResults, { actorId, guessed: guessedThisTurn }];
    recomputeBestTurn(state);
  }
}

function advanceToNextTurn(state: CharadesState, nextIndex: number): void {
  state.turnIndex = nextIndex;
  state.currentActorId = state.turnQueue[nextIndex] ?? null;
  state.phase = "ready";
  state.turnHistory = [];
  state.paused = false;
  state.activePrompt = null;
  state.turnTeamId = null;
  resetTurnDeltas(state);
}

interface PodiumOutcome {
  podium: CharadesPodiumView;
  result: GameFinalResult;
}

function computePodiumOutcome(state: CharadesState): PodiumOutcome {
  const highlights: Array<{ label: string; value: string }> = [];
  const standings: GameStandingResult[] = [];

  const competingRoster = state.roster.filter((p) => p.competing);
  const rankedRoster = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const actorRanked = rankScoreEntries(
    rankedRoster.map((p) => ({
      id: p.id,
      name: p.nickname,
      score: state.participantScores[p.id] ?? 0,
    })),
  );
  const topActor = actorRanked[0];

  let winnerLabel: string;
  let summary: string;

  const competingTeams = state.config.mode === "teams" ? teamsWithActiveEntries(state) : [];
  if (state.config.mode === "teams") {
    const rankedTeams = rankScoreEntries(
      competingTeams.map((team) => ({ id: team.id, score: team.score, team })),
    );

    for (const row of rankedTeams) {
      const memberIds = creditedMemberIdsForTeam(state, row.team);
      for (const memberId of memberIds) {
        standings.push({
          participantId: memberId,
          rawScore: row.team.score,
          rank: row.rank,
          teamId: row.team.id,
          teamName: row.team.name,
        });
      }
    }

    const winners = rankedTeams.filter((row) => row.rank === 1);
    const winnerNames = winners.map((row) => row.team.name);
    const topScore = winners[0]?.team.score ?? 0;
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "No one competed in this game.";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "No points were scored this game.";
    } else {
      winnerLabel =
        winnerNames.length <= 1
          ? (winnerNames[0] ?? "No winner")
          : `${winnerNames.join(" & ")} tie`;
      summary =
        winnerNames.length <= 1
          ? `${winnerNames[0] ?? "Nobody"} won with ${topScore} ${topScore === 1 ? "word" : "words"}!`
          : `${winnerNames.join(" & ")} tied at ${topScore}!`;
    }

    highlights.push({ label: "Words Acted Out", value: String(state.totalGuessed) });
    highlights.push({
      label: "Top Actor",
      value:
        topActor && topActor.score > 0
          ? `${topActor.name} (${topActor.score})`
          : "Everyone chipped in",
    });
    if (state.bestTurnCount > 0) {
      const bestActor = state.bestTurnActorId
        ? state.roster.find((p) => p.id === state.bestTurnActorId)
        : undefined;
      highlights.push({
        label: "Best Turn",
        value: bestActor
          ? `${state.bestTurnCount} ${state.bestTurnCount === 1 ? "word" : "words"} by ${bestActor.nickname}`
          : `${state.bestTurnCount} ${state.bestTurnCount === 1 ? "word" : "words"}`,
      });
    }
    highlights.push({ label: "Teams", value: `${competingTeams.length} squads` });
  } else {
    for (const row of actorRanked) {
      standings.push({
        participantId: row.id,
        rawScore: row.score,
        rank: row.rank,
      });
    }

    const winners = actorRanked.filter((row) => row.rank === 1);
    const winnerNames = winners.map((row) => row.name);
    const topScore = winners[0]?.score ?? 0;
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "No one competed in this game.";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "No points were scored this game.";
    } else {
      winnerLabel =
        winnerNames.length <= 1
          ? (winnerNames[0] ?? "No winner")
          : `${winnerNames.join(" & ")} tie`;
      summary =
        winnerNames.length <= 1
          ? `${winnerNames[0] ?? "Nobody"} took the crown with ${topScore} ${topScore === 1 ? "point" : "points"}!`
          : `${winnerNames.join(" & ")} tied at ${topScore}!`;
    }

    highlights.push({ label: "Words Acted Out", value: String(state.totalGuessed) });
    highlights.push({
      label: "Top Guesser",
      value:
        topActor && topActor.score > 0
          ? `${topActor.name} (${topActor.score})`
          : "No points scored",
    });
    if (state.bestTurnCount > 0) {
      const bestActor = state.bestTurnActorId
        ? state.roster.find((p) => p.id === state.bestTurnActorId)
        : undefined;
      highlights.push({
        label: "Best Turn",
        value: bestActor
          ? `${state.bestTurnCount} ${state.bestTurnCount === 1 ? "word" : "words"} by ${bestActor.nickname}`
          : `${state.bestTurnCount} ${state.bestTurnCount === 1 ? "word" : "words"}`,
      });
    }
    highlights.push({ label: "Players", value: `${competingRoster.length} solo stars` });
  }

  const podium: CharadesPodiumView = { winnerLabel, summary, highlights };
  const result: GameFinalResult = {
    gameId: CHARADES_GAME_ID,
    standings,
    summary,
    highlights,
  };

  return { podium, result };
}

function finishGame(
  state: CharadesState,
  effects: GameEffect[],
): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "podium";
  state.podium = podium;
  state.turnHistory = [];
  state.activePrompt = null;
  state.paused = false;
  if (!state.committed) {
    state.committed = true;
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "cue_sound", cue: "fanfare" });
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: CharadesConfig,
): TransitionResult<CharadesState> {
  const config = normalizeConfig(configInput);
  const { prompts, packTitles } = loadDeckPrompts(ctx, config);
  const deck = shuffleArray(prompts, ctx.random);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const competing = getCompetingParticipants([...ctx.participants]);
  const teams = buildTeams(config, competing);
  const turnQueue = buildTurnQueue(config, competing, teams, ctx.random);
  const currentActorId = turnQueue[0] ?? null;
  const playedParticipantIds = competing.map((p) => p.id);

  const state: CharadesState = {
    phase: "ready",
    config,
    packTitles,
    roster,
    teams,
    playedParticipantIds,
    turnQueue,
    turnIndex: 0,
    currentActorId,
    turnTeamId: null,
    deck,
    discard: [],
    activePrompt: null,
    cardSequence: 0,
    paused: false,
    turnHistory: [],
    participantScores: {},
    turnStartScores: {},
    turnResults: [],
    previousRanks: {},
    lastDeltas: {},
    totalGuessed: 0,
    bestTurnCount: 0,
    bestTurnActorId: null,
    podium: null,
    committed: false,
  };

  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor,
  action: CharadesAction,
): TransitionResult<CharadesState> {
  let effectiveState = state;
  if (state.phase === "ready" && !isPlayableReadyActor(state, state.currentActorId)) {
    const repaired = cloneState(state);
    const repairEffects: GameEffect[] = [];
    if (!repairReadyActor(repaired, repairEffects)) {
      return { state: repaired, effects: repairEffects };
    }
    effectiveState = repaired;
  }
  switch (action.type) {
    case "actor_ready":
      return handleActorReady(ctx, effectiveState, actor);
    case "mark_got_it":
      return handleMarkGotIt(ctx, effectiveState, actor, action);
    case "mark_skip":
      return handleMarkSkip(ctx, effectiveState, actor, action);
    case "gm_pause_toggle":
      return handleGmPauseToggle(effectiveState, actor);
    case "gm_toggle_word_result":
      return handleGmToggleWordResult(effectiveState, actor, action.wordIndex);
    case "gm_next":
      return handleGmNext(effectiveState, actor, action.expectedPhase);
    case "gm_show_leaderboard":
      return handleGmShowLeaderboard(effectiveState, actor, action.expectedPhase);
    case "gm_swap_actor":
      return handleGmSwapActor(effectiveState, actor, action.participantId);
    default:
      return { state: effectiveState, error: "Unknown charades action." };
  }
}

function handleActorReady(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor,
): TransitionResult<CharadesState> {
  if (state.phase !== "ready") {
    return { state, error: "The turn is not waiting to start." };
  }
  if (!state.currentActorId) {
    return { state, error: "No actor is assigned for this turn." };
  }
  const actorEntry = state.roster.find((p) => p.id === state.currentActorId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "The scheduled actor is not competing." };
  }
  if (actor.participantId !== state.currentActorId && !actor.isGm) {
    return { state, error: "Only the actor or a GM can start this turn." };
  }

  const next = cloneState(state);
  const drawn = drawPromptFrom(next, ctx);
  if (!drawn) {
    return { state, error: "No prompts are available for this turn." };
  }

  next.phase = "acting";
  next.activePrompt = drawn.prompt;
  next.cardSequence = state.cardSequence + 1;
  next.deck = drawn.deck;
  next.discard = drawn.discard;
  next.turnHistory = [];
  next.paused = false;
  next.turnStartScores = snapshotScores(next);
  next.turnTeamId =
    next.config.mode === "teams" && next.currentActorId
      ? (findTeamForParticipant(next, next.currentActorId)?.id ?? null)
      : null;

  const effects: GameEffect[] = [
    {
      type: "schedule_timer",
      timerId: CHARADES_TURN_TIMER_ID,
      durationMs: next.config.turnDurationSec * 1000,
      label: "Turn timer",
    },
    { type: "cue_sound", cue: "turn_start" },
  ];

  return { state: next, effects };
}

type CharadesPromptGuardedAction = {
  expectedCardSequence?: number;
  expectedPromptId?: string;
};

/** Stale taps (duplicate or cross-device race) are ignored idempotently. */
function isStalePromptAction(
  state: CharadesState,
  action: CharadesPromptGuardedAction,
): boolean {
  if (
    action.expectedCardSequence !== undefined &&
    action.expectedCardSequence !== state.cardSequence
  ) {
    return true;
  }
  if (
    action.expectedPromptId !== undefined &&
    action.expectedPromptId !== state.activePrompt?.id
  ) {
    return true;
  }
  return false;
}

function handleMarkGotIt(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor,
  action: Extract<CharadesAction, { type: "mark_got_it" }>,
): TransitionResult<CharadesState> {
  if (state.phase !== "acting" || !state.activePrompt) {
    return { state, error: "There is no active prompt to score." };
  }
  if (state.paused) {
    return { state, error: "The turn is paused — resume before scoring." };
  }
  if (actor.participantId !== state.currentActorId && !isModeratingActor(actor)) {
    return { state, error: "Only the actor or a moderating GM can record a guess." };
  }
  if (isStalePromptAction(state, action)) {
    return { state };
  }
  const actorId = state.currentActorId;
  if (!actorId) {
    return { state, error: "No active actor." };
  }
  const guesserIdInput = action.guesserId;

  const prompt = state.activePrompt;
  const next = cloneState(state);
  const record: TurnWordRecord = {
    promptId: prompt.id,
    text: prompt.text,
    category: prompt.category,
    difficulty: prompt.difficulty,
    status: "guessed",
  };

  if (
    next.config.mode === "solo" &&
    typeof guesserIdInput === "string" &&
    guesserIdInput.length > 0
  ) {
    const guesser = next.roster.find((p) => p.id === guesserIdInput && p.competing);
    if (guesser && guesser.id !== actorId) {
      record.guesserId = guesser.id;
      record.guesserName = guesser.nickname;
    }
  }

  const drawn = drawPromptFrom(next, ctx);
  if (!drawn) {
    return { state, error: "No prompts are available." };
  }

  next.turnHistory = [...next.turnHistory, record];
  next.totalGuessed += 1;
  applyWordCredit(next, actorId, record, 1);
  next.activePrompt = drawn.prompt;
  next.cardSequence = state.cardSequence + 1;
  next.deck = drawn.deck;
  next.discard = drawn.discard;

  return { state: next, effects: [{ type: "cue_sound", cue: "correct" }] };
}

function handleMarkSkip(
  ctx: GameContext,
  state: CharadesState,
  actor: GameActor,
  action: Extract<CharadesAction, { type: "mark_skip" }>,
): TransitionResult<CharadesState> {
  if (state.phase !== "acting" || !state.activePrompt) {
    return { state, error: "There is no active prompt to skip." };
  }
  if (state.paused) {
    return { state, error: "The turn is paused — resume before skipping." };
  }
  if (actor.participantId !== state.currentActorId && !isModeratingActor(actor)) {
    return { state, error: "Only the actor or a moderating GM can skip." };
  }
  if (isStalePromptAction(state, action)) {
    return { state };
  }
  const { skipped } = summarizeTurnHistory(state.turnHistory);
  if (skipped >= state.config.maxSkipsPerTurn) {
    return { state, error: "No skips remaining this turn." };
  }

  const prompt = state.activePrompt;
  const next = cloneState(state);
  const drawn = drawPromptFrom(next, ctx);
  if (!drawn) {
    return { state, error: "No prompts are available." };
  }

  const record: TurnWordRecord = {
    promptId: prompt.id,
    text: prompt.text,
    category: prompt.category,
    difficulty: prompt.difficulty,
    status: "skipped",
  };
  next.turnHistory = [...next.turnHistory, record];
  next.activePrompt = drawn.prompt;
  next.cardSequence = state.cardSequence + 1;
  next.deck = drawn.deck;
  next.discard = drawn.discard;

  return { state: next, effects: [{ type: "cue_sound", cue: "skip" }] };
}

function handleGmPauseToggle(
  state: CharadesState,
  actor: GameActor,
): TransitionResult<CharadesState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume the turn." };
  }
  if (state.phase !== "acting") {
    return { state, error: "There is no active turn to pause." };
  }
  const next = cloneState(state);
  next.paused = !next.paused;
  const effect: GameEffect = next.paused
    ? { type: "pause_timer", timerId: CHARADES_TURN_TIMER_ID }
    : { type: "resume_timer", timerId: CHARADES_TURN_TIMER_ID };
  return { state: next, effects: [effect] };
}

function handleGmToggleWordResult(
  state: CharadesState,
  actor: GameActor,
  wordIndex: number,
): TransitionResult<CharadesState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can adjust turn results." };
  }
  if (state.phase !== "turn_summary") {
    return { state, error: "Word results can only be adjusted during the turn recap." };
  }
  if (!Number.isInteger(wordIndex) || wordIndex < 0 || wordIndex >= state.turnHistory.length) {
    return { state, error: "Invalid word index." };
  }
  const actorId = state.currentActorId;
  if (!actorId) {
    return { state, error: "No actor is associated with this turn." };
  }

  const next = cloneState(state);
  const record = next.turnHistory[wordIndex];
  if (!record) {
    return { state, error: "Invalid word index." };
  }
  const wasGuessed = record.status === "guessed";
  record.status = wasGuessed ? "skipped" : "guessed";
  applyWordCredit(next, actorId, record, wasGuessed ? -1 : 1);
  next.totalGuessed = Math.max(0, next.totalGuessed + (wasGuessed ? -1 : 1));

  const guessedThisTurn = summarizeTurnHistory(next.turnHistory).guessed;
  const lastResultIndex = next.turnResults.length - 1;
  if (lastResultIndex >= 0 && next.turnResults[lastResultIndex]?.actorId === actorId) {
    next.turnResults[lastResultIndex] = { actorId, guessed: guessedThisTurn };
  } else {
    next.turnResults = [...next.turnResults, { actorId, guessed: guessedThisTurn }];
  }
  recomputeBestTurn(next);

  return { state: next };
}

function handleGmNext(
  state: CharadesState,
  actor: GameActor,
  expectedPhase?: CharadesPhase,
): TransitionResult<CharadesState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }

  switch (state.phase) {
    case "acting": {
      const next = cloneState(state);
      enterTurnSummary(next);
      return {
        state: next,
        effects: [
          { type: "clear_timer", timerId: CHARADES_TURN_TIMER_ID },
          { type: "cue_sound", cue: "buzz" },
        ],
      };
    }

    case "turn_summary": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      const nextIndex = findNextValidTurnIndex(next, next.turnIndex + 1);

      if (nextIndex === null) {
        finishGame(next, effects);
        return { state: next, effects };
      }

      advanceToNextTurn(next, nextIndex);
      return { state: next, effects };
    }

    case "leaderboard": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      const nextIndex = findNextValidTurnIndex(next, next.turnIndex + 1);
      if (nextIndex === null) {
        finishGame(next, effects);
        return { state: next, effects };
      }
      advanceToNextTurn(next, nextIndex);
      return { state: next, effects };
    }

    case "ready": {
      if (!isPlayableReadyActor(state, state.currentActorId)) {
        const next = cloneState(state);
        const effects: GameEffect[] = [];
        repairReadyActor(next, effects);
        return effects.length > 0 ? { state: next, effects } : { state: next };
      }
      return { state, error: "The turn has not started yet." };
    }

    case "podium":
      return { state, error: "The game is already finished." };

    default:
      return { state, error: "Unknown game phase." };
  }
}

function handleGmShowLeaderboard(
  state: CharadesState,
  actor: GameActor,
  expectedPhase?: CharadesPhase,
): TransitionResult<CharadesState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can open the standings." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase !== "turn_summary") {
    return { state, error: "Standings can only be opened after a turn recap." };
  }
  const nextIndex = findNextValidTurnIndex(state, state.turnIndex + 1);
  if (nextIndex === null) {
    return { state, error: "No more turns remain." };
  }
  const next = cloneState(state);
  next.turnHistory = [];
  next.activePrompt = null;
  next.paused = false;
  next.phase = "leaderboard";
  return { state: next };
}

function handleGmSwapActor(
  state: CharadesState,
  actor: GameActor,
  participantId: string,
): TransitionResult<CharadesState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can swap the actor." };
  }
  if (state.phase !== "ready") {
    return { state, error: "Actors can only be swapped before the turn starts." };
  }
  const entry = state.roster.find((p) => p.id === participantId);
  if (!entry) {
    return { state, error: "Participant not found." };
  }
  if (!entry.competing) {
    return { state, error: "That participant is not competing." };
  }

  const plan = planGmSwapActor(state, entry.id);
  if (plan.reject) {
    return { state, error: "That player has no turns remaining for their squad." };
  }

  const next = cloneState(state);
  next.currentActorId = entry.id;
  if (next.turnIndex >= 0 && next.turnIndex < next.turnQueue.length) {
    const outgoingId = next.turnQueue[next.turnIndex];
    if (plan.targetIndex !== -1) {
      if (plan.targetIndex !== next.turnIndex) {
        next.turnQueue[next.turnIndex] = entry.id;
        next.turnQueue[plan.targetIndex] = outgoingId ?? entry.id;
      }
    } else if (plan.futureIndex !== null) {
      next.turnQueue[next.turnIndex] = entry.id;
      next.turnQueue[plan.futureIndex] = outgoingId ?? entry.id;
    } else {
      next.turnQueue[next.turnIndex] = entry.id;
    }
  }
  return { state: next };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  state: CharadesState,
  timerId: string,
): TransitionResult<CharadesState> {
  if (timerId !== CHARADES_TURN_TIMER_ID) {
    return { state };
  }
  if (state.phase !== "acting") {
    return { state };
  }
  if (state.paused) {
    return { state };
  }
  const next = cloneState(state);
  enterTurnSummary(next);
  return {
    state: next,
    effects: [
      { type: "clear_timer", timerId: CHARADES_TURN_TIMER_ID },
      { type: "cue_sound", cue: "buzz" },
    ],
  };
}

export function handleParticipantChange(
  state: CharadesState,
  event: ParticipantEvent,
): TransitionResult<CharadesState> {
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const entry = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((p) => p.id === entry.id);
      if (existingIndex >= 0) {
        const previous = next.roster[existingIndex];
        if (previous?.formerTeamId && !entry.competing) {
          entry.formerTeamId = previous.formerTeamId;
          entry.formerTeamScored = previous.formerTeamScored === true;
        }
        if (next.phase === "podium" && previous) {
          entry.competing = previous.competing;
        }
        next.roster[existingIndex] = entry;
      } else {
        if (next.phase === "podium") entry.competing = false;
        next.roster.push(entry);
      }
      if (
        existingIndex < 0 &&
        entry.competing &&
        next.config.mode === "teams" &&
        next.phase !== "podium" &&
        !next.teams.some((t) => t.memberIds.includes(entry.id))
      ) {
        assignToSmallestTeam(next, entry.id);
      }
      if (entry.competing) rememberPlayedParticipant(next, entry.id);
      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next };
    }

    case "reconnected":
    case "disconnected":
      return { state };

    case "gm_changed": {
      const next = cloneState(state);
      const entry = next.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state };
      const wasCompeting = entry.competing;
      entry.isGm = event.isGm;
      entry.gmMode = event.gmMode;
      const desiredCompeting = isCompetingParticipant({
        isGm: event.isGm,
        gmMode: event.gmMode,
      });
      entry.competing =
        next.phase === "podium" &&
        desiredCompeting &&
        !wasCompeting &&
        !hasPlayedCharadesMatch(state, entry.id)
          ? false
          : desiredCompeting;
      if (entry.competing) rememberPlayedParticipant(next, entry.id);

      if (next.config.mode === "teams") {
        if (entry.competing) {
          const formerTeamId = entry.formerTeamId;
          clearFormerTeamHistory(entry);
          // Referee -> Playing mid-game (or a real played competitor restoring
          // on the podium): restore their original squad (recreating it if it
          // was pruned while empty) so two squads never collapse into one and
          // a retained podium squad keeps its squad membership (R8-01).
          const canRestoreSquad =
            next.phase !== "podium" || hasPlayedCharadesMatch(state, entry.id);
          if (
            canRestoreSquad &&
            !next.teams.some((team) => team.memberIds.includes(entry.id))
          ) {
            placeReturningCompetitor(next, entry.id, formerTeamId);
          }
        } else {
          // Moderating referees must not stay on a squad roster or collect wins,
          // but remember their squad if they already earned points so the scored
          // squad stays alive while they remain in the room.
          if (wasCompeting) {
            const currentTeam = next.teams.find((team) => team.memberIds.includes(entry.id));
            if (currentTeam) {
              entry.formerTeamId = currentTeam.id;
              entry.formerTeamScored = currentTeam.score > 0;
            } else {
              clearFormerTeamHistory(entry);
            }
          }
          removeParticipantFromTeams(next.teams, entry.id);
          next.teams = next.teams.filter(
            (team) =>
              team.memberIds.length > 0 ||
              (team.score > 0 && teamHasRetainedScorer(next, team.id)),
          );
        }
      }

      pruneNonCompetingFutureTurns(next);

      const effects: GameEffect[] = [];
      if (next.phase === "ready" && !isPlayableReadyActor(next, next.currentActorId)) {
        repairReadyActor(next, effects);
      }
      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return effects.length > 0 ? { state: next, effects } : { state: next };
    }

    case "left": {
      const next = cloneState(state);
      const wasCurrentActor = next.currentActorId === event.participantId;
      next.roster = next.roster.filter((p) => p.id !== event.participantId);
      for (const team of next.teams) {
        team.memberIds = team.memberIds.filter((id) => id !== event.participantId);
      }
      if (next.config.mode === "teams") {
        next.teams = next.teams.filter(
          (team) =>
            team.memberIds.length > 0 ||
            (team.score > 0 && teamHasRetainedScorer(next, team.id)),
        );
      }
      pruneNonCompetingFutureTurns(next);

      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }

      if (wasCurrentActor) {
        if (next.phase === "acting") {
          enterTurnSummary(next);
          return {
            state: next,
            effects: [
              { type: "clear_timer", timerId: CHARADES_TURN_TIMER_ID },
              { type: "cue_sound", cue: "buzz" },
            ],
          };
        }
        if (next.phase === "ready") {
          const effects: GameEffect[] = [];
          repairReadyActor(next, effects);
          if (effects.length > 0) {
            return { state: next, effects };
          }
          return { state: next };
        }
      }
      return { state: next };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret-prompt isolation)                                */
/* -------------------------------------------------------------------------- */

export function projectState(state: CharadesState, viewer: StateViewer): CharadesView {
  const isParticipant = viewer.kind === "participant";
  const isCurrentActor =
    isParticipant && state.currentActorId !== null && viewer.participantId === state.currentActorId;
  const moderating = isModeratingGm(viewer);
  const anyGm = isAnyGm(viewer);
  const viewerEntry = isParticipant
    ? state.roster.find((p) => p.id === viewer.participantId)
    : undefined;
  const isCompeting = isParticipant
    ? viewerEntry
      ? viewerEntry.competing
      : isCompetingParticipant({ isGm: viewer.isGm, gmMode: viewer.gmMode })
    : false;

  // SECURITY INVARIANT:
  // - phase "ready": never expose activePrompt to anyone.
  // - phase "acting": only to the current actor or a MODERATING GM.
  //   Playing GMs who are not acting, guessers and stage viewers get null.
  const canSeePrompt =
    state.phase === "acting" && isParticipant && (isCurrentActor || moderating);
  const activePrompt =
    canSeePrompt && state.activePrompt
      ? {
          id: state.activePrompt.id,
          text: state.activePrompt.text,
          category: state.activePrompt.category,
          difficulty: state.activePrompt.difficulty,
          ...(state.activePrompt.hint ? { hint: state.activePrompt.hint } : {}),
        }
      : null;

  const activePromptMeta =
    state.phase === "acting" && state.activePrompt
      ? {
          category: state.activePrompt.category,
          difficulty: state.activePrompt.difficulty,
        }
      : null;

  const counts = summarizeTurnHistory(state.turnHistory);
  const skipsRemaining = Math.max(0, state.config.maxSkipsPerTurn - counts.skipped);

  const canSeeHistory =
    state.phase === "turn_summary" ||
    (state.phase === "acting" && isParticipant && (isCurrentActor || moderating));
  const turnHistory = canSeeHistory ? state.turnHistory.map((record) => ({ ...record })) : [];

  let currentActor: CharadesActorPublic | null = null;
  if (state.currentActorId) {
    const actorEntry = state.roster.find((p) => p.id === state.currentActorId);
    if (actorEntry) {
      const team =
        state.config.mode === "teams"
          ? state.teams.find((t) => t.memberIds.includes(actorEntry.id))
          : undefined;
      currentActor = {
        id: actorEntry.id,
        nickname: actorEntry.nickname,
        avatarColor: actorEntry.avatarColor,
        avatarIcon: actorEntry.avatarIcon,
        ...(team ? { teamId: team.id, teamName: team.name, teamColor: team.hex } : {}),
      };
    }
  }

  const teams: CharadesTeamPublic[] =
    state.config.mode === "teams"
      ? teamsWithActiveEntries(state).map((team) => ({
          id: team.id,
          name: team.name,
          colorId: team.colorId,
          hex: team.hex,
          memberIds: [...team.memberIds],
          score: team.score,
          lastTurnDelta: team.lastTurnDelta,
        }))
      : [];

  const soloGuesserOptions: CharadesSoloGuesserOption[] =
    state.config.mode === "solo"
      ? state.roster
          .filter((p) => p.competing && p.id !== state.currentActorId)
          .map((p) => ({
            id: p.id,
            nickname: p.nickname,
            avatarColor: p.avatarColor,
            avatarIcon: p.avatarIcon,
          }))
      : [];

  const swapCandidateIds =
    state.phase === "ready"
      ? state.roster
          .filter((p) => p.competing && !planGmSwapActor(state, p.id).reject)
          .map((p) => p.id)
      : [];

  return {
    phase: state.phase,
    config: {
      ...state.config,
      packIds: [...state.config.packIds],
      ...(state.config.teamNames ? { teamNames: [...state.config.teamNames] } : {}),
      ...(state.config.teamAssignments
        ? { teamAssignments: { ...state.config.teamAssignments } }
        : {}),
    },
    packTitles: [...state.packTitles],
    turnNumber: state.turnIndex + 1,
    totalTurns: Math.max(state.turnIndex + 1, state.turnQueue.length),
    swapCandidateIds,
    paused: state.paused,
    teams,
    currentActor,
    isCurrentActor,
    activePrompt,
    activePromptMeta,
    cardSequence: state.cardSequence,
    turnGuessedCount: counts.guessed,
    turnSkippedCount: counts.skipped,
    skipsRemaining,
    turnHistory,
    soloGuesserOptions,
    podium:
      state.phase === "podium" && state.podium
        ? {
            winnerLabel: state.podium.winnerLabel,
            summary: state.podium.summary,
            highlights: state.podium.highlights.map((h) => ({ ...h })),
          }
        : null,
    canActAsGm: anyGm,
    isModerating: moderating,
    isCompeting,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: CharadesState): LeaderboardSnapshot {
  if (state.config.mode === "teams") {
    const rankedTeams = rankScoreEntries(
      teamsWithActiveEntries(state).map((team) => ({
        id: team.id,
        label: team.name,
        score: team.score,
        delta: state.lastDeltas[team.id] ?? team.lastTurnDelta ?? 0,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.hex,
        memberIds: [...team.memberIds],
      })),
      state.previousRanks,
    );

    const entries: LeaderboardEntry[] = rankedTeams.map((row) => ({
      id: row.id,
      label: row.label,
      teamId: row.teamId,
      teamName: row.teamName,
      teamColor: row.teamColor,
      score: row.score,
      delta: row.delta,
      rank: row.rank,
      ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
      memberIds: row.memberIds,
      ...(row.rank === 1 && row.score > 0 ? { badge: "Leading" } : {}),
    }));

    const rankedActors = rankScoreEntries(
      state.roster
        .filter((p) => p.competing || (state.participantScores[p.id] ?? 0) > 0)
        .map((p) => ({
          id: p.id,
          label: p.nickname,
          avatarColor: p.avatarColor,
          avatarIcon: p.avatarIcon,
          score: state.participantScores[p.id] ?? 0,
          delta: 0,
        })),
    );

    const secondaryEntries: LeaderboardEntry[] = rankedActors.map((row) => ({
      id: row.id,
      label: row.label,
      avatarColor: row.avatarColor,
      avatarIcon: row.avatarIcon,
      score: row.score,
      delta: row.delta,
      rank: row.rank,
      ...(row.rank === 1 && row.score > 0 ? { badge: "MVP" } : {}),
    }));

    return {
      title: "Team Standings",
      subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
      unit: "words",
      mode: "team",
      entries,
      secondaryTitle: "Top Actors",
      secondaryEntries,
    };
  }

  const rankedPlayers = rankScoreEntries(
    state.roster
      .filter((p) => p.competing || (state.participantScores[p.id] ?? 0) > 0)
      .map((p) => ({
        id: p.id,
        label: p.nickname,
        avatarColor: p.avatarColor,
        avatarIcon: p.avatarIcon,
        score: state.participantScores[p.id] ?? 0,
        delta: state.lastDeltas[p.id] ?? 0,
      })),
    state.previousRanks,
  );

  const entries: LeaderboardEntry[] = rankedPlayers.map((row) => ({
    id: row.id,
    label: row.label,
    avatarColor: row.avatarColor,
    avatarIcon: row.avatarIcon,
    score: row.score,
    delta: row.delta,
    rank: row.rank,
    ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
    ...(row.rank === 1 && row.score > 0 ? { badge: "Leading" } : {}),
  }));

  return {
    title: "Solo Standings",
    subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: CharadesState): boolean {
  return state.phase === "podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const charadesServerModule: ServerGameModule<
  CharadesConfig,
  CharadesState,
  CharadesAction,
  CharadesView
> = defineServerGameModule({
  manifest: CHARADES_MANIFEST,
  configSchema: CharadesConfigSchema as unknown as z.ZodType<CharadesConfig>,
  defaultConfig: DEFAULT_CHARADES_CONFIG,
  actionSchema: CharadesActionSchema,
  createInitialState,
  handleAction: (ctx, state, actor, action) => handleAction(ctx, state, actor, action),
  handleTimer: (ctx, state, timerId) => {
    void ctx;
    return handleTimer(state, timerId);
  },
  handleParticipantChange: (ctx, state, event) => {
    void ctx;
    return handleParticipantChange(state, event);
  },
  projectState: (state, viewer) => projectState(state, viewer),
  getLeaderboard: (state) => getLeaderboard(state),
  isFinished: (state) => isFinished(state),
});
