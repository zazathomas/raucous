import {
  LastPeekArenaItemSchema,
  TEAM_PRESETS,
  type AvatarColorId,
  type AvatarIconId,
  type ContentPackFull,
  type LastPeekArenaItem,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type SoundCue,
} from "@raucous/shared";
import {
  defineServerGameModule,
  isCompetingParticipant,
  isModeratingGm,
  shuffleArray,
  type GameActor,
  type GameContext,
  type GameEffect,
  type GameFinalResult,
  type GameParticipant,
  type GameStandingResult,
  type ParticipantEvent,
  type StateViewer,
  type TransitionResult,
} from "@raucous/game-sdk";
import type { ZodType } from "zod";

import {
  LASTPEEK_AIM_TIMER_ID,
  LASTPEEK_DEFAULT_CONFIG,
  LASTPEEK_GAME_ID,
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
  type LastPeekFormatLabel,
  type LastPeekHighlight,
  type LastPeekModeratorIntel,
  type LastPeekMode,
  type LastPeekMyChoice,
  type LastPeekPhase,
  type LastPeekPlayerPublic,
  type LastPeekShotOutcome,
  type LastPeekTeamStanding,
  type LastPeekView,
  type LastPeekSideIndex,
  type WindowIndex,
} from "../shared";
export type { LastPeekSideIndex } from "../shared";
import { DEFAULT_FALLBACK_ARENA, LASTPEEK_BUILTIN_PACKS } from "./packs";

/* -------------------------------------------------------------------------- */
/* Constants & internal state                                                 */
/* -------------------------------------------------------------------------- */

export const LASTPEEK_MAX_ARENA_POOL = 32;

/** Sound cue requested by the game brief. */
const CUE_ROUND_START: SoundCue = "turn_start";



export interface LastPeekPlayerRecord {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  teamId: string | null;
  score: number;
  hits: number;
  misses: number;
  dodges: number;
  hotSurvivals: number;
  overchargeUsed: boolean;
  overchargeHits: number;
  hitStreak: number;
  bestStreak: number;
  lastPeekWindow: WindowIndex | null;
  overheatedWindow: WindowIndex | null;
  hotWindow: WindowIndex | null;
  recentPeeks: WindowIndex[];
  /** True when a player permanently left/kicked but is kept for final standings. */
  departed: boolean;
}

export interface LastPeekTeamRecord {
  teamId: string;
  sideIndex: LastPeekSideIndex;
  name: string;
  color: string;
  colorId: AvatarColorId;
  /** Normalized score used for standings (raw points scaled for uneven squads). */
  score: number;
  rawPoints: number;
  hits: number;
  dodges: number;
  memberIds: string[];
}

export interface LastPeekState {
  phase: LastPeekPhase;
  config: LastPeekConfig;
  formatLabel: LastPeekFormatLabel;
  exchangeNumber: number;
  exchangesCompleted: number;
  paused: boolean;
  arenaPool: LastPeekArenaItem[];
  arenaIndex: number;
  arena: LastPeekArenaItem;
  playerOrder: string[];
  players: Record<string, LastPeekPlayerRecord>;
  teams: LastPeekTeamRecord[];
  /** Current room participants, including moderating GMs. */
  roster: Record<string, GameParticipant>;
  sightlines: Record<string, string[]>;
  pendingChoices: Record<string, LastPeekMyChoice>;
  peekBlockedIds: string[];
  lastResolution: LastPeekExchangeResolution | null;
  previousHighlight: LastPeekHighlight | null;
  awards: LastPeekAward[];
  resultCommitted: boolean;
}

interface PlannedShot {
  attackerId: string;
  targetId: string;
  peekWindow: WindowIndex;
  aimWindow: WindowIndex;
  overcharge: boolean;
}

interface EvaluatedShot extends PlannedShot {
  targetActualWindow: WindowIndex;
  hit: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small utilities                                                            */
/* -------------------------------------------------------------------------- */

function mod(n: number, m: number): number {
  if (m <= 0) return 0;
  return ((n % m) + m) % m;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function computeFormatLabel(mode: LastPeekMode, competingCount: number): LastPeekFormatLabel {
  if (mode === "teams") return "Squad Battle";
  return competingCount <= 2 ? "1v1 Duel" : "Free-for-All";
}

function nonCompetingParticipantIds(state: LastPeekState): string[] {
  return Object.values(state.roster)
    .filter((participant) => !isCompetingParticipant(participant))
    .map((participant) => participant.id);
}

/**
 * Format label for the exchange currently in progress. Newly-benched
 * mid-exchange joiners/rejoiners have an empty sightline and sit the current
 * exchange out, so they must not flip a 1v1 Duel into Free-for-All mid-clock.
 */
function formatLabelForState(state: LastPeekState): LastPeekFormatLabel {
  const active = activeCompetingIds(state);
  let count = active.length;
  if (state.phase === "aiming" || state.phase === "reveal") {
    const inExchange = active.filter((id) => (state.sightlines[id]?.length ?? 0) > 0);
    if (inExchange.length > 0) count = inExchange.length;
  }
  return computeFormatLabel(state.config.mode, count);
}

/* -------------------------------------------------------------------------- */
/* Config normalization                                                       */
/* -------------------------------------------------------------------------- */

function parseLastPeekConfig(raw: unknown): LastPeekConfig {
  if (!isRecord(raw)) return LastPeekConfigSchema.parse({});
  const parsed = LastPeekConfigSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const sanitized: Record<string, unknown> = { ...raw };
  if (isRecord(raw.teamAssignments)) {
    const assignments: Record<string, string | number> = {};
    for (const [participantId, ref] of Object.entries(raw.teamAssignments)) {
      if (typeof ref === "string") assignments[participantId] = ref;
      else if (typeof ref === "number" && Number.isInteger(ref)) assignments[participantId] = ref;
    }
    sanitized.teamAssignments = assignments;
  }
  const retry = LastPeekConfigSchema.safeParse(sanitized);
  if (retry.success) return retry.data;
  const fallback = LastPeekConfigSchema.safeParse({ ...sanitized, teamAssignments: {} });
  if (fallback.success) return fallback.data;
  return LastPeekConfigSchema.parse({ ...LASTPEEK_DEFAULT_CONFIG });
}

/* -------------------------------------------------------------------------- */
/* Pack loading (bounded arena pool stored directly in state)                 */
/* -------------------------------------------------------------------------- */

function collectArenas(packs: readonly ContentPackFull[]): LastPeekArenaItem[] {
  const arenas: LastPeekArenaItem[] = [];
  const seen = new Set<string>();
  for (const pack of packs) {
    for (const raw of pack.items) {
      const parsed = LastPeekArenaItemSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      arenas.push(item);
    }
  }
  return arenas;
}

function loadArenaPool(
  ctx: GameContext,
  config: LastPeekConfig,
): { arenaPool: LastPeekArenaItem[]; usedFallback: boolean } {
  const resolvedPacks: ContentPackFull[] = [];
  const seenPackIds = new Set<string>();
  let requestedResolved = 0;
  let usedFallback = false;

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId && pack.gameId !== LASTPEEK_GAME_ID) return false;
    if (seenPackIds.has(pack.id)) return false;
    seenPackIds.add(pack.id);
    resolvedPacks.push(pack);
    return true;
  };

  const builtinById = new Map(
    LASTPEEK_BUILTIN_PACKS.map((pack) => [pack.id, pack] as const),
  );

  if (config.packIds.length > 0) {
    for (const packId of config.packIds) {
      if (seenPackIds.has(packId)) continue;
      let fromProvider: ContentPackFull | null = null;
      try {
        fromProvider = ctx.packs.getPack(packId);
      } catch {
        fromProvider = null;
      }
      let added = addPack(fromProvider);
      if (!added) {
        const builtin = builtinById.get(packId);
        if (builtin) added = addPack(builtin);
      }
      if (added) requestedResolved += 1;
    }
    if (requestedResolved === 0) usedFallback = true;
  } else {
    let metas: ReturnType<GameContext["packs"]["listPacks"]> = [];
    try {
      metas = ctx.packs.listPacks(LASTPEEK_GAME_ID) ?? [];
    } catch {
      metas = [];
    }
    for (const meta of metas) {
      let pack: ContentPackFull | null = null;
      try {
        pack = ctx.packs.getPack(meta.id);
      } catch {
        pack = null;
      }
      addPack(pack);
    }
  }

  let arenas = collectArenas(resolvedPacks);
  if (arenas.length === 0) {
    if (config.packIds.length > 0) usedFallback = true;
    arenas = collectArenas(LASTPEEK_BUILTIN_PACKS);
  }
  if (arenas.length === 0) {
    arenas = [DEFAULT_FALLBACK_ARENA];
    usedFallback = true;
  }

  const shuffled = shuffleArray(arenas, ctx.random);
  const arenaPool = shuffled.slice(0, LASTPEEK_MAX_ARENA_POOL);
  if (arenaPool.length === 0) arenaPool.push(DEFAULT_FALLBACK_ARENA);
  return { arenaPool, usedFallback };
}

/* -------------------------------------------------------------------------- */
/* Squads (2–4 squads in teams mode)                                          */
/* -------------------------------------------------------------------------- */

interface SquadIdentity {
  teamId: string;
  name: string;
  color: string;
  colorId: AvatarColorId;
}

function resolveTeamSlotRef(
  ref: unknown,
  sourceNames: readonly string[],
): number | null {
  if (
    typeof ref === "number" &&
    Number.isInteger(ref) &&
    ref >= 0 &&
    ref < TEAM_PRESETS.length
  ) {
    return ref;
  }
  if (typeof ref !== "string") return null;
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const teamMatch = /^team-(\d+)$/i.exec(trimmed);
  if (teamMatch) {
    const num = Number(teamMatch[1]);
    if (num === 0) return 0;
    if (num >= 1 && num <= TEAM_PRESETS.length) return num - 1;
  }
  const sideMatch = /^side-(\d+)$/i.exec(trimmed);
  if (sideMatch) {
    const num = Number(sideMatch[1]);
    if (num >= 0 && num < TEAM_PRESETS.length) return num;
  }
  const lower = trimmed.toLowerCase();
  const presetIdIdx = TEAM_PRESETS.findIndex((preset) => preset.id === trimmed);
  if (presetIdIdx >= 0) return presetIdIdx;
  const presetIdLowerIdx = TEAM_PRESETS.findIndex(
    (preset) => preset.id.toLowerCase() === lower,
  );
  if (presetIdLowerIdx >= 0) return presetIdLowerIdx;
  const presetNameIdx = TEAM_PRESETS.findIndex(
    (preset) => preset.name.toLowerCase() === lower,
  );
  if (presetNameIdx >= 0) return presetNameIdx;
  const customIdx = sourceNames.findIndex((name) => name.trim().toLowerCase() === lower);
  if (customIdx >= 0) return customIdx;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (parsed >= 0 && parsed < TEAM_PRESETS.length) return parsed;
  }
  return null;
}

function resolveSquadIdentities(config: LastPeekConfig): {
  sourceNames: string[];
  squads: SquadIdentity[];
} {
  const rawNames = Array.isArray(config.teamNames) ? config.teamNames : [];
  const candidateNames: string[] = [];
  for (let i = 0; i < TEAM_PRESETS.length; i += 1) {
    const preset = TEAM_PRESETS[i] ?? TEAM_PRESETS[0];
    const custom = rawNames[i]?.trim();
    candidateNames.push(
      custom && custom.length > 0 ? custom : preset ? preset.name : `Squad ${i + 1}`,
    );
  }

  // Respect teamCount as the authoritative squad cap: stale assignments to
  // higher slots (e.g. left over from a 4-squad draft) must never spawn hidden squads.
  const squadCount = Math.max(
    2,
    Math.min(TEAM_PRESETS.length, Math.round(config.teamCount ?? 2)),
  );
  const sourceNames = candidateNames.slice(0, squadCount);
  const squads: SquadIdentity[] = [];
  for (let i = 0; i < squadCount; i += 1) {
    const preset = TEAM_PRESETS[i] ?? TEAM_PRESETS[0];
    const custom = rawNames[i]?.trim();
    squads.push({
      teamId: preset ? preset.id : `squad-${i}`,
      name:
        custom && custom.length > 0
          ? custom
          : preset
            ? preset.name
            : sourceNames[i] ?? `Squad ${i + 1}`,
      color: preset ? preset.hex : "#E05A3A",
      colorId: preset ? (preset.colorId as AvatarColorId) : "terracotta",
    });
  }
  return { sourceNames, squads };
}

function makeTeamRecord(squad: SquadIdentity, sideIndex: LastPeekSideIndex): LastPeekTeamRecord {
  return {
    teamId: squad.teamId,
    sideIndex,
    name: squad.name,
    color: squad.color,
    colorId: squad.colorId,
    score: 0,
    rawPoints: 0,
    hits: 0,
    dodges: 0,
    memberIds: [],
  };
}

function buildTeamSides(
  config: LastPeekConfig,
  competingIds: readonly string[],
): { teams: LastPeekTeamRecord[]; sideByPlayer: Record<string, string> } {
  if (config.mode !== "teams") return { teams: [], sideByPlayer: {} };
  const { sourceNames, squads } = resolveSquadIdentities(config);
  const teams: LastPeekTeamRecord[] = squads.map((squad, index) =>
    makeTeamRecord(squad, index as LastPeekSideIndex),
  );
  const assigned = new Set<string>();

  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    const ref = config.teamAssignments?.[participantId];
    const slot = resolveTeamSlotRef(ref, sourceNames);
    if (slot === null) continue;
    const team = teams[slot];
    if (!team) continue;
    if (!team.memberIds.includes(participantId)) team.memberIds.push(participantId);
    assigned.add(participantId);
  }

  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    let target = teams[0];
    if (!target) break;
    for (const team of teams) {
      if (team.memberIds.length < target.memberIds.length) target = team;
    }
    target.memberIds.push(participantId);
    assigned.add(participantId);
  }

  // Never leave fewer than two active squads when a real battle is possible.
  if (competingIds.length >= 2) {
    const nonEmpty = teams.filter((team) => team.memberIds.length > 0);
    if (nonEmpty.length < 2) {
      const populated = teams.find((team) => team.memberIds.length > 1);
      if (populated) {
        const moved = populated.memberIds.pop();
        const empty = teams.find((team) => team.memberIds.length === 0);
        if (moved && empty) empty.memberIds.push(moved);
      }
    }
  }

  // Drop trailing empty squads when the headcount cannot fill every squad slot.
  if (competingIds.length > 0) {
    while (teams.length > 2 && (teams[teams.length - 1]?.memberIds.length ?? 0) === 0) {
      teams.pop();
    }
  }

  const sideByPlayer: Record<string, string> = {};
  for (const team of teams) {
    for (const participantId of team.memberIds) {
      sideByPlayer[participantId] = team.teamId;
    }
  }
  return { teams, sideByPlayer };
}

function addPlayerToTeams(
  teams: readonly LastPeekTeamRecord[],
  participantId: string,
  config: LastPeekConfig,
): { teams: LastPeekTeamRecord[]; teamId: string | null } {
  const cloned = teams.map((team) => ({ ...team, memberIds: [...team.memberIds] }));
  if (cloned.length === 0) return { teams: cloned, teamId: null };
  const existing = cloned.find((team) => team.memberIds.includes(participantId));
  if (existing) return { teams: cloned, teamId: existing.teamId };

  const { sourceNames, squads } = resolveSquadIdentities(config);
  const slot = resolveTeamSlotRef(config.teamAssignments?.[participantId], sourceNames);
  let target =
    slot !== null ? cloned.find((team) => team.sideIndex === slot) : undefined;
  if (!target && slot !== null && slot >= 0 && slot < squads.length) {
    const squad = squads[slot];
    if (squad) {
      // The trailing squad may have been trimmed during initial seating (for
      // example when its only member was a moderating GM). Materialize it cleanly
      // from the resolved squad identities instead of reassigning the player.
      cloned.push(makeTeamRecord(squad, slot as LastPeekSideIndex));
      cloned.sort((a, b) => a.sideIndex - b.sideIndex);
      target = cloned.find((team) => team.sideIndex === slot);
    }
  }
  if (!target) {
    target = cloned[0]!;
    for (const team of cloned) {
      if (team.memberIds.length < target.memberIds.length) target = team;
    }
  }
  target.memberIds.push(participantId);
  return { teams: cloned, teamId: target.teamId };
}

function removePlayerFromTeams(
  teams: readonly LastPeekTeamRecord[],
  participantId: string,
): LastPeekTeamRecord[] {
  let changed = false;
  const next = teams.map((team) => {
    if (!team.memberIds.includes(participantId)) return team;
    changed = true;
    return { ...team, memberIds: team.memberIds.filter((id) => id !== participantId) };
  });
  return changed ? next : teams.map((team) => ({ ...team, memberIds: [...team.memberIds] }));
}

function findTeamForPlayer(
  teams: readonly LastPeekTeamRecord[],
  player: LastPeekPlayerRecord,
): LastPeekTeamRecord | undefined {
  if (player.teamId) {
    const byId = teams.find((team) => team.teamId === player.teamId);
    if (byId) return byId;
  }
  return teams.find((team) => team.memberIds.includes(player.id));
}

/**
 * Canonical active-in-standings invariant: a player counts in standings/awards/
 * leaderboards while still in the room (not departed) and either currently
 * competing or having earned points before switching to moderating.
 */
function isActiveInStandingsRecord(
  player: LastPeekPlayerRecord | undefined,
  participant: GameParticipant | undefined,
): boolean {
  if (!player || player.departed || !participant) return false;
  return isCompetingParticipant(participant) || player.score > 0;
}

function isActiveInStandings(state: LastPeekState, participantId: string): boolean {
  return isActiveInStandingsRecord(state.players[participantId], state.roster[participantId]);
}

function activeStandingTeams(state: LastPeekState): LastPeekTeamRecord[] {
  const active: LastPeekTeamRecord[] = [];
  for (const team of state.teams) {
    const memberIds = team.memberIds.filter((id) => isActiveInStandings(state, id));
    if (memberIds.length === 0) continue;
    active.push({ ...team, memberIds });
  }
  return active;
}

function effectiveTeamSize(
  team: LastPeekTeamRecord,
  players: Record<string, LastPeekPlayerRecord>,
  roster: Record<string, GameParticipant>,
): number {
  let size = 0;
  for (const id of team.memberIds) {
    if (isActiveInStandingsRecord(players[id], roster[id])) size += 1;
  }
  return size;
}

function recomputeTeamScores(
  teams: readonly LastPeekTeamRecord[],
  players: Record<string, LastPeekPlayerRecord>,
  roster: Record<string, GameParticipant>,
): LastPeekTeamRecord[] {
  if (teams.length === 0) return [];
  const sizes = teams.map((team) => effectiveTeamSize(team, players, roster));
  const positiveSizes = sizes.filter((size) => size > 0);
  const minSize = positiveSizes.length > 0 ? Math.min(...positiveSizes) : 0;
  const maxSize = positiveSizes.length > 0 ? Math.max(...positiveSizes) : 0;
  const equalSizes = minSize === maxSize;
  return teams.map((team, index) => {
    const size = sizes[index] ?? 0;
    const score =
      size === 0
        ? 0
        : !equalSizes && minSize > 0
          ? Math.round(team.rawPoints * (minSize / size))
          : team.rawPoints;
    return { ...team, score };
  });
}

/* -------------------------------------------------------------------------- */
/* Player helpers                                                             */
/* -------------------------------------------------------------------------- */

function makePlayerRecord(
  participant: GameParticipant,
  teamId: string | null,
): LastPeekPlayerRecord {
  return {
    id: participant.id,
    nickname: participant.nickname,
    avatarColor: participant.avatarColor,
    avatarIcon: participant.avatarIcon,
    connected: participant.connected,
    teamId,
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
    hotWindow: null,
    recentPeeks: [],
    departed: false,
  };
}

function playerHasPlayed(player: LastPeekPlayerRecord): boolean {
  return (
    player.score > 0 ||
    player.hits > 0 ||
    player.misses > 0 ||
    player.dodges > 0 ||
    player.hotSurvivals > 0 ||
    player.overchargeUsed ||
    player.overchargeHits > 0
  );
}

function isActiveCompetitor(state: LastPeekState, participantId: string): boolean {
  const player = state.players[participantId];
  if (!player || player.departed) return false;
  const participant = state.roster[participantId];
  return participant !== undefined && isCompetingParticipant(participant);
}

function teamHasActiveCompetitor(
  state: LastPeekState,
  team: LastPeekTeamRecord,
): boolean {
  return team.memberIds.some((id) => isActiveCompetitor(state, id));
}

function activeCompetingIds(state: LastPeekState): string[] {
  return state.playerOrder.filter((id) => isActiveCompetitor(state, id));
}

/**
 * True when `targetId` is an active, non-departed competing rival the attacker
 * may legally aim at (never self, never a teammate in Squad Battle).
 */
function isActiveCrossTeamRival(
  state: LastPeekState,
  attackerId: string,
  targetId: string,
): boolean {
  if (targetId === attackerId) return false;
  if (!isActiveCompetitor(state, targetId)) return false;
  if (state.config.mode !== "teams") return true;
  const attacker = state.players[attackerId];
  const target = state.players[targetId];
  if (!attacker || !target) return false;
  const attackerTeam = findTeamForPlayer(state.teams, attacker);
  const targetTeam = findTeamForPlayer(state.teams, target);
  if (!targetTeam) return false;
  if (!attackerTeam) return true;
  return attackerTeam.teamId !== targetTeam.teamId;
}

function isPlayerConnected(state: LastPeekState, participantId: string): boolean {
  const player = state.players[participantId];
  if (!player || player.departed) return false;
  const participant = state.roster[participantId];
  if (!participant) return false;
  return player.connected && participant.connected;
}

function connectedCompetingIds(state: LastPeekState): string[] {
  return activeCompetingIds(state).filter((id) => isPlayerConnected(state, id));
}

function eligibleShooterIds(state: LastPeekState): string[] {
  return connectedCompetingIds(state).filter((id) => {
    if (state.peekBlockedIds.includes(id)) return false;
    // Mid-exchange joiners/rejoiners hold an empty sightline and sit the current
    // exchange out so they cannot snipe locked players who cannot see them.
    if (state.phase === "aiming" && (state.sightlines[id]?.length ?? 0) === 0) {
      return false;
    }
    return true;
  });
}

/**
 * True only when the match can no longer be contested by the players who are
 * permanently in it: fewer than two active (non-departed, competing) players
 * remain, or in Squad Battle fewer than two squads still have active
 * competitors (a 3- or 4-squad match keeps playing when one squad empties, and
 * finishes cleanly once only one active squad remains). Transient disconnects
 * never deplete a match.
 */
function matchIsDepleted(state: LastPeekState): boolean {
  const active = activeCompetingIds(state);
  if (active.length < 2) return true;
  if (state.config.mode === "teams") {
    const activeSquads = state.teams.filter((team) =>
      teamHasActiveCompetitor(state, team),
    ).length;
    if (activeSquads < 2) return true;
  }
  return false;
}

/**
 * True when the exchange may auto-resolve: at least two connected shooters are
 * in it AND every one of them has locked in. A transient disconnect must not
 * collapse an exchange into a solo resolve.
 */
function allConnectedShootersLocked(state: LastPeekState): boolean {
  const shooters = eligibleShooterIds(state);
  if (shooters.length < 2) return false;
  return shooters.every((id) => state.pendingChoices[id] !== undefined);
}

/* -------------------------------------------------------------------------- */
/* Window & sightline computation                                             */
/* -------------------------------------------------------------------------- */

function pickRandomNonOverheatedWindow(
  overheated: WindowIndex | null,
  random: () => number,
): WindowIndex {
  const available = ([0, 1, 2] as WindowIndex[]).filter((window) => window !== overheated);
  if (available.length === 0) return 0;
  const raw = Math.floor(random() * available.length);
  const index = Math.max(0, Math.min(available.length - 1, raw));
  return available[index] ?? 0;
}

function applyHotWindows(state: LastPeekState, random: () => number): LastPeekState {
  const active = new Set(activeCompetingIds(state));
  const nextPlayers: Record<string, LastPeekPlayerRecord> = {};
  for (const [id, player] of Object.entries(state.players)) {
    if (!active.has(id) || !state.config.hotWindowEnabled) {
      nextPlayers[id] = { ...player, hotWindow: null };
      continue;
    }
    nextPlayers[id] = {
      ...player,
      hotWindow: pickRandomNonOverheatedWindow(player.overheatedWindow, random),
    };
  }
  return { ...state, players: nextPlayers };
}

function computeSightlines(
  state: LastPeekState,
  exchangeNumber: number,
): Record<string, string[]> {
  const active = activeCompetingIds(state);
  const result: Record<string, string[]> = {};
  if (active.length < 2) {
    for (const id of active) result[id] = [];
    return result;
  }

  if (state.config.mode === "teams") {
    for (const id of active) {
      const player = state.players[id];
      if (!player) {
        result[id] = [];
        continue;
      }
      const myTeam = findTeamForPlayer(state.teams, player);
      const opponentsAll = active.filter((other) => {
        if (other === id) return false;
        const otherPlayer = state.players[other];
        if (!otherPlayer) return false;
        const otherTeam = findTeamForPlayer(state.teams, otherPlayer);
        return (
          (myTeam !== undefined && otherTeam !== undefined && otherTeam.teamId !== myTeam.teamId) ||
          (myTeam === undefined && otherTeam !== undefined)
        );
      });
      let targets: string[];
      if (opponentsAll.length <= 3) {
        targets = [...opponentsAll];
      } else {
        const connectedOpponents = opponentsAll.filter((other) =>
          isPlayerConnected(state, other),
        );
        const pool = connectedOpponents.length > 0 ? connectedOpponents : opponentsAll;
        const playerIndex = state.playerOrder.indexOf(id);
        const start = mod(playerIndex + exchangeNumber, pool.length);
        const take = Math.min(3, pool.length);
        targets = [];
        for (let step = 0; step < take; step += 1) {
          const candidate = pool[mod(start + step, pool.length)];
          if (candidate && candidate !== id && !targets.includes(candidate)) {
            targets.push(candidate);
          }
        }
      }
      result[id] = targets.filter((target) => target !== id);
    }
    return result;
  }

  if (active.length === 2) {
    const first = active[0];
    const second = active[1];
    if (first && second) {
      result[first] = [second];
      result[second] = [first];
    }
    return result;
  }

  if (active.length === 3) {
    for (const id of active) {
      result[id] = active.filter((other) => other !== id);
    }
    return result;
  }

  // 4-12 FFA: rotate two rivals each exchange, prioritizing connected players.
  for (const id of active) {
    const allRivals = active.filter((other) => other !== id);
    const connectedRivals = allRivals
      .filter((other) => isPlayerConnected(state, other))
      .sort((a, b) => state.playerOrder.indexOf(a) - state.playerOrder.indexOf(b));
    let targets: string[] = [];

    if (connectedRivals.length >= 2) {
      const playerIndex = state.playerOrder.indexOf(id);
      const shift = mod(playerIndex + exchangeNumber, connectedRivals.length);
      const first = connectedRivals[shift];
      const second = connectedRivals[(shift + 1) % connectedRivals.length];
      if (first) targets.push(first);
      if (second && second !== first) targets.push(second);
    } else {
      targets = [...connectedRivals];
      const disconnectedRivals = allRivals
        .filter((other) => !isPlayerConnected(state, other))
        .sort((a, b) => state.playerOrder.indexOf(a) - state.playerOrder.indexOf(b));
      let cursor = mod(
        state.playerOrder.indexOf(id) + exchangeNumber,
        Math.max(1, disconnectedRivals.length),
      );
      let guard = 0;
      while (
        targets.length < 2 &&
        disconnectedRivals.length > 0 &&
        guard < disconnectedRivals.length * 2 + 2
      ) {
        const candidate = disconnectedRivals[cursor % disconnectedRivals.length];
        if (candidate && candidate !== id && !targets.includes(candidate)) {
          targets.push(candidate);
        }
        cursor += 1;
        guard += 1;
      }
    }

    result[id] = targets.filter((target) => target !== id).slice(0, 2);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Standings, awards & final result                                           */
/* -------------------------------------------------------------------------- */

interface RankedPlayerRow {
  player: LastPeekPlayerRecord;
  rank: number;
}

function rankedPlayers(state: LastPeekState): RankedPlayerRow[] {
  const rows: LastPeekPlayerRecord[] = [];
  const seen = new Set<string>();
  for (const id of state.playerOrder) {
    const player = state.players[id];
    if (player && !seen.has(id) && isActiveInStandings(state, id)) {
      rows.push(player);
      seen.add(id);
    }
  }
  for (const [id, player] of Object.entries(state.players)) {
    if (!seen.has(id) && isActiveInStandings(state, id)) {
      rows.push(player);
      seen.add(id);
    }
  }
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.hits - a.hits ||
      b.dodges - a.dodges ||
      a.nickname.localeCompare(b.nickname),
  );
  const ranked: RankedPlayerRow[] = [];
  let previous: LastPeekPlayerRecord | null = null;
  let previousRank = 1;
  rows.forEach((player, index) => {
    const tied =
      previous !== null &&
      player.score === previous.score &&
      player.hits === previous.hits &&
      player.dodges === previous.dodges;
    const rank = tied ? previousRank : index + 1;
    ranked.push({ player, rank });
    previous = player;
    previousRank = rank;
  });
  return ranked;
}

function rankTeams(teams: readonly LastPeekTeamRecord[]): Map<string, number> {
  const sorted = [...teams].sort(
    (a, b) =>
      b.score - a.score ||
      b.rawPoints - a.rawPoints ||
      b.hits - a.hits ||
      a.name.localeCompare(b.name),
  );
  const ranks = new Map<string, number>();
  let previousScore: number | null = null;
  let previousRank = 1;
  sorted.forEach((team, index) => {
    const rank =
      previousScore !== null && team.score === previousScore ? previousRank : index + 1;
    ranks.set(team.teamId, rank);
    previousScore = team.score;
    previousRank = rank;
  });
  return ranks;
}

function computeAwards(state: LastPeekState): LastPeekAward[] {
  const entries = Object.values(state.players).filter((player) =>
    isActiveInStandings(state, player.id),
  );
  if (entries.length === 0) return [];
  const awards: LastPeekAward[] = [];

  const deadeye = [...entries].sort(
    (a, b) =>
      b.hits - a.hits ||
      b.score - a.score ||
      b.overchargeHits - a.overchargeHits ||
      a.nickname.localeCompare(b.nickname),
  )[0];
  if (deadeye && deadeye.hits > 0) {
    awards.push({
      id: "deadeye",
      title: "Deadeye",
      subtitle: "Most shots landed",
      participantId: deadeye.id,
      nickname: deadeye.nickname,
      stat: `${deadeye.hits} hit${deadeye.hits === 1 ? "" : "s"}`,
    });
  }

  const ghost = [...entries].sort(
    (a, b) =>
      b.dodges - a.dodges ||
      b.score - a.score ||
      a.nickname.localeCompare(b.nickname),
  )[0];
  if (ghost && ghost.dodges > 0) {
    awards.push({
      id: "ghost",
      title: "Ghost",
      subtitle: "Slipped every incoming shot",
      participantId: ghost.id,
      nickname: ghost.nickname,
      stat: `${ghost.dodges} dodge${ghost.dodges === 1 ? "" : "s"}`,
    });
  }

  const daredevil = [...entries].sort(
    (a, b) =>
      b.hotSurvivals * 2 + b.overchargeHits - (a.hotSurvivals * 2 + a.overchargeHits) ||
      b.score - a.score ||
      a.nickname.localeCompare(b.nickname),
  )[0];
  if (daredevil && (daredevil.hotSurvivals > 0 || daredevil.overchargeHits > 0)) {
    const parts: string[] = [];
    if (daredevil.hotSurvivals > 0) {
      parts.push(
        `${daredevil.hotSurvivals} hot survive${daredevil.hotSurvivals === 1 ? "" : "s"}`,
      );
    }
    if (daredevil.overchargeHits > 0) {
      parts.push(
        `${daredevil.overchargeHits} overcharge hit${daredevil.overchargeHits === 1 ? "" : "s"}`,
      );
    }
    awards.push({
      id: "daredevil",
      title: "Daredevil",
      subtitle: "Lived dangerously on the Hot Window",
      participantId: daredevil.id,
      nickname: daredevil.nickname,
      stat: parts.join(" · "),
    });
  }

  const clutch = [...entries].sort(
    (a, b) =>
      b.bestStreak - a.bestStreak ||
      b.score - a.score ||
      a.nickname.localeCompare(b.nickname),
  )[0];
  if (clutch && clutch.bestStreak >= 2) {
    awards.push({
      id: "clutch-shot",
      title: "Clutch Shot",
      subtitle: "Longest hit streak",
      participantId: clutch.id,
      nickname: clutch.nickname,
      stat: `${clutch.bestStreak} in a row`,
    });
  }

  return awards;
}

function buildSummaryText(
  state: LastPeekState,
  ranked: readonly RankedPlayerRow[],
): string {
  const standingTeams = activeStandingTeams(state);
  if (state.config.mode === "teams" && standingTeams.length > 0) {
    const sortedTeams = [...standingTeams].sort(
      (a, b) =>
        b.score - a.score ||
        b.rawPoints - a.rawPoints ||
        a.name.localeCompare(b.name),
    );
    const top = sortedTeams[0];
    if (top) {
      if (top.score <= 0) return "Last Peek complete — nobody scored!";
      const tied = sortedTeams.filter((team) => team.score === top.score);
      if (tied.length > 1) {
        return `${tied.map((team) => team.name).join(" & ")} share the Last Peek crown at ${top.score} points!`;
      }
      return `${top.name} claim the Last Peek crown with ${top.score} points!`;
    }
  }
  const first = ranked[0];
  if (!first) return "Last Peek complete — nobody scored!";
  if (first.player.score <= 0) return "Last Peek complete — nobody scored!";
  const tied = ranked.filter(
    (row) =>
      row.player.score === first.player.score &&
      row.player.hits === first.player.hits &&
      row.player.dodges === first.player.dodges,
  );
  if (tied.length > 1) {
    return `${tied.map((row) => row.player.nickname).join(" & ")} share the Last Peek crown with ${first.player.score} points!`;
  }
  return `${first.player.nickname} takes the Last Peek crown with ${first.player.score} points!`;
}

function buildFinalResult(
  state: LastPeekState,
  awards: readonly LastPeekAward[],
): GameFinalResult {
  const ranked = rankedPlayers(state);
  const standingTeams = activeStandingTeams(state);
  const teamRanks =
    state.config.mode === "teams" && standingTeams.length > 0
      ? rankTeams(standingTeams)
      : null;
  const standings: GameStandingResult[] = ranked.map(({ player, rank }) => {
    const team =
      state.config.mode === "teams" ? findTeamForPlayer(state.teams, player) : undefined;
    const resolvedRank =
      team && !player.departed && teamRanks
        ? (teamRanks.get(team.teamId) ?? rank)
        : rank;
    const row: GameStandingResult = {
      participantId: player.id,
      rawScore: player.score,
      rank: resolvedRank,
    };
    if (team) {
      row.teamId = team.teamId;
      row.teamName = team.name;
    } else if (player.teamId) {
      row.teamId = player.teamId;
    }
    return row;
  });

  const highlights: Array<{ label: string; value: string }> = [];
  const topTeam =
    state.config.mode === "teams" && standingTeams.length > 0
      ? [...standingTeams].sort(
          (a, b) =>
            b.score - a.score ||
            b.rawPoints - a.rawPoints ||
            a.name.localeCompare(b.name),
        )[0]
      : undefined;
  const topPlayerRow = ranked[0];
  if (topTeam) {
    if (topTeam.score > 0) {
      highlights.push({
        label: "Winning squad",
        value: `${topTeam.name} · ${topTeam.score} pts`,
      });
    }
  } else if (topPlayerRow && topPlayerRow.player.score > 0) {
    highlights.push({
      label: "Champion",
      value: `${topPlayerRow.player.nickname} · ${topPlayerRow.player.score} pts`,
    });
  }
  for (const award of awards) {
    highlights.push({ label: award.title, value: `${award.nickname} · ${award.stat}` });
  }
  highlights.push({ label: "Arena", value: `${state.arena.name} · ${state.arena.location}` });
  highlights.push({ label: "Exchanges", value: String(state.exchangesCompleted) });

  return {
    gameId: LASTPEEK_GAME_ID,
    standings,
    summary: buildSummaryText(state, ranked),
    highlights,
  };
}

/* -------------------------------------------------------------------------- */
/* Highlight selection                                                        */
/* -------------------------------------------------------------------------- */

function buildHighlight(
  shots: readonly LastPeekShotOutcome[],
  escapes: readonly LastPeekEscapeOutcome[],
): LastPeekHighlight {
  const overchargeHit = shots.find((shot) => shot.hit && shot.overcharged);
  if (overchargeHit) {
    return {
      kind: "overcharge_hit",
      headline: `${overchargeHit.attackerName} GOES OVERCHARGE!`,
      subline: `Direct hit on ${overchargeHit.targetName} for +${overchargeHit.pointsAwarded}.`,
      focusParticipantId: overchargeHit.attackerId,
      involvedIds: [overchargeHit.attackerId, overchargeHit.targetId],
    };
  }

  const crossfire = shots.find((shot) => shot.mutualCrossfire);
  if (crossfire) {
    return {
      kind: "crossfire",
      headline: "MUTUAL CROSSFIRE!",
      subline: `${crossfire.attackerName} and ${crossfire.targetName} traded hits in the same instant!`,
      focusParticipantId: crossfire.attackerId,
      involvedIds: [crossfire.attackerId, crossfire.targetId],
    };
  }

  const cleanEscape = escapes.find((escape) => escape.cleanEscape);
  if (cleanEscape) {
    return {
      kind: "clean_escape",
      headline: "CLEAN ESCAPE!",
      subline: `${cleanEscape.nickname} dodged ${cleanEscape.incomingShots} shot${cleanEscape.incomingShots === 1 ? "" : "s"} on a Hot Window!`,
      focusParticipantId: cleanEscape.participantId,
      involvedIds: [cleanEscape.participantId],
    };
  }

  const streakShot = shots.find((shot) => shot.streakBonus > 0);
  if (streakShot) {
    return {
      kind: "streak",
      headline: `${streakShot.attackerName} IS ON FIRE!`,
      subline: `Streak hit on ${streakShot.targetName} for +${streakShot.pointsAwarded}.`,
      focusParticipantId: streakShot.attackerId,
      involvedIds: [streakShot.attackerId, streakShot.targetId],
    };
  }

  const hits = shots.filter((shot) => shot.hit);
  if (hits.length >= 2) {
    const firstHit = hits[0]!;
    const involved: string[] = [];
    for (const shot of hits) {
      if (!involved.includes(shot.attackerId)) involved.push(shot.attackerId);
      if (!involved.includes(shot.targetId)) involved.push(shot.targetId);
    }
    return {
      kind: "multi_hit",
      headline: "MULTI-HIT MAYHEM!",
      subline: `${hits.length} shots landed in one exchange!`,
      focusParticipantId: firstHit.attackerId,
      involvedIds: involved,
    };
  }

  const whiff = shots.find((shot) => shot.overcharged && !shot.hit);
  if (whiff) {
    return {
      kind: "whiff",
      headline: "OVERCHARGE WHIFF!",
      subline: `${whiff.attackerName} burned Overcharge and missed ${whiff.targetName}.`,
      focusParticipantId: whiff.attackerId,
      involvedIds: [whiff.attackerId, whiff.targetId],
    };
  }

  return {
    kind: "standoff",
    headline: "STANDOFF!",
    subline: "Everyone kept their heads down.",
    focusParticipantId: null,
    involvedIds: [],
  };
}

/* -------------------------------------------------------------------------- */
/* Exchange resolution                                                        */
/* -------------------------------------------------------------------------- */

function resolveExchange(
  ctx: GameContext,
  state: LastPeekState,
): TransitionResult<LastPeekState> {
  const activeIds = activeCompetingIds(state);
  const eligibleSet = new Set(eligibleShooterIds(state));

  const nextPlayers: Record<string, LastPeekPlayerRecord> = {};
  for (const [id, player] of Object.entries(state.players)) {
    nextPlayers[id] = { ...player, recentPeeks: [...player.recentPeeks] };
  }

  /**
   * A shot is only valid while its target is still an active, non-departed
   * competitor — and in Squad Battle never a teammate. Targets that left or
   * flipped to moderating GM mid-exchange cannot be hit.
   */
  const canBeTargeted = (attackerId: string, targetId: string): boolean => {
    if (!nextPlayers[attackerId] || !nextPlayers[targetId]) return false;
    return isActiveCrossTeamRival(state, attackerId, targetId);
  };

  // Actual peek window for every active competitor. Players who did not lock in
  // (or dropped out) roll a random legal window from ctx.random so nobody can
  // farm a predictable AFK peek.
  const actualPeek: Record<string, WindowIndex> = {};
  for (const id of activeIds) {
    const player = nextPlayers[id];
    if (!player) continue;
    const pending = eligibleSet.has(id) ? state.pendingChoices[id] : undefined;
    if (pending) {
      actualPeek[id] = pending.peekWindow;
    } else {
      actualPeek[id] = pickRandomNonOverheatedWindow(player.overheatedWindow, ctx.random);
    }
  }

  const getActualWindow = (id: string): WindowIndex => {
    const known = actualPeek[id];
    if (known !== undefined) return known;
    const record = nextPlayers[id];
    const fallback = pickRandomNonOverheatedWindow(
      record?.overheatedWindow ?? null,
      ctx.random,
    );
    actualPeek[id] = fallback;
    return fallback;
  };

  const planned: PlannedShot[] = [];
    for (const attackerId of eligibleShooterIds(state)) {
    const attacker = nextPlayers[attackerId];
    if (!attacker) continue;
    const pending = state.pendingChoices[attackerId];

    if (pending) {
      // Target left or flipped to moderating GM before resolution: drop the
      // invalidated shot and leave Overcharge unspent (refunded cleanly).
      if (!canBeTargeted(attackerId, pending.targetId)) continue;
      planned.push({
        attackerId,
        targetId: pending.targetId,
        peekWindow: actualPeek[attackerId] ?? pending.peekWindow,
        aimWindow: pending.aimWindow,
        overcharge:
          pending.overcharge && state.config.overchargeEnabled && !attacker.overchargeUsed,
      });
      continue;
    }

    // AFK auto-fire: only ever at a valid target (cross-team in Squad Battle),
    // never at a departed/moderating player or a teammate.
    const sightline = state.sightlines[attackerId] ?? [];
    const validTarget =
      sightline.find((targetId) => canBeTargeted(attackerId, targetId)) ??
      activeIds.find((targetId) => canBeTargeted(attackerId, targetId));
    if (!validTarget) continue;

    const targetOverheated = nextPlayers[validTarget]?.overheatedWindow ?? null;
    planned.push({
      attackerId,
      targetId: validTarget,
      peekWindow:
        actualPeek[attackerId] ??
        pickRandomNonOverheatedWindow(attacker.overheatedWindow, ctx.random),
      aimWindow: pickRandomNonOverheatedWindow(targetOverheated, ctx.random),
      overcharge: false,
    });
  }

  const evaluated: EvaluatedShot[] = planned.map((shot) => {
    const targetActualWindow = getActualWindow(shot.targetId);
    return {
      ...shot,
      targetActualWindow,
      hit: shot.aimWindow === targetActualWindow,
    };
  });

  const hitPairs = new Set<string>();
  for (const shot of evaluated) {
    if (shot.hit) hitPairs.add(`${shot.attackerId}->${shot.targetId}`);
  }

  const scoreDeltas: Record<string, number> = {};
  for (const id of activeIds) scoreDeltas[id] = 0;

  const shotsOut: LastPeekShotOutcome[] = [];
  const teamHits: Record<string, number> = {};
  let anyHit = false;

  for (const shot of evaluated) {
    const attacker = nextPlayers[shot.attackerId];
    const target = nextPlayers[shot.targetId];
    const overcharged = shot.overcharge;
    const hit = shot.hit;

    if (overcharged && attacker) attacker.overchargeUsed = true;

    const basePoints = hit
      ? overcharged
        ? LASTPEEK_SCORING.OVERCHARGE_HIT
        : LASTPEEK_SCORING.HIT
      : 0;
    let streakBonus = 0;

    if (attacker) {
      if (hit) {
        attacker.hits += 1;
        attacker.hitStreak += 1;
        attacker.bestStreak = Math.max(attacker.bestStreak, attacker.hitStreak);
        if (attacker.hitStreak >= LASTPEEK_SCORING.STREAK_THRESHOLD) {
          streakBonus = LASTPEEK_SCORING.STREAK_BONUS;
        }
        if (overcharged) attacker.overchargeHits += 1;
      } else {
        attacker.misses += 1;
        attacker.hitStreak = 0;
      }
    }

    const pointsAwarded = basePoints + streakBonus;
    scoreDeltas[shot.attackerId] = (scoreDeltas[shot.attackerId] ?? 0) + pointsAwarded;
    if (hit) {
      anyHit = true;
      if (attacker) {
        const team = findTeamForPlayer(state.teams, attacker);
        if (team) teamHits[team.teamId] = (teamHits[team.teamId] ?? 0) + 1;
      }
    }

    const mutualCrossfire =
      hit &&
      shot.targetId !== shot.attackerId &&
      hitPairs.has(`${shot.targetId}->${shot.attackerId}`);

    shotsOut.push({
      attackerId: shot.attackerId,
      attackerName: attacker?.nickname ?? "Player",
      targetId: shot.targetId,
      targetName: target?.nickname ?? "Rival",
      attackerPeekWindow: shot.peekWindow,
      aimWindow: shot.aimWindow,
      targetActualWindow: shot.targetActualWindow,
      hit,
      overcharged,
      pointsAwarded,
      streakBonus,
      mutualCrossfire,
    });
  }

  const escapesOut: LastPeekEscapeOutcome[] = [];
  const teamDodges: Record<string, number> = {};
  let anyCleanEscape = false;

  for (const id of activeIds) {
    const player = nextPlayers[id];
    if (!player) continue;
    const actualWindow = actualPeek[id] ?? 0;
    const incoming = evaluated.filter((shot) => shot.targetId === id);
    const incomingShots = incoming.length;
    const wasHit = incoming.some((shot) => shot.hit);
    // Disconnected players earn nothing passively: an AFK phone must not collect
    // free dodges or Hot Survival points while its owner is offline.
    const present = isPlayerConnected(state, id);

    if (present && incomingShots > 0 && !wasHit) {
      player.dodges += incomingShots;
      const team = findTeamForPlayer(state.teams, player);
      if (team) {
        teamDodges[team.teamId] = (teamDodges[team.teamId] ?? 0) + incomingShots;
      }
    }

    const onHot =
      state.config.hotWindowEnabled &&
      player.hotWindow !== null &&
      player.hotWindow === actualWindow;
    const cleanEscape = present && onHot && incomingShots > 0 && !wasHit;
    const bonusPoints =
      present && !wasHit
        ? cleanEscape
          ? LASTPEEK_SCORING.CLEAN_ESCAPE
          : onHot
            ? LASTPEEK_SCORING.HOT_SURVIVE
            : 0
        : 0;
    if (present && onHot && !wasHit) player.hotSurvivals += 1;
    if (cleanEscape) anyCleanEscape = true;
    scoreDeltas[id] = (scoreDeltas[id] ?? 0) + bonusPoints;

    escapesOut.push({
      participantId: id,
      nickname: player.nickname,
      peekWindow: actualWindow,
      hotWindow: onHot,
      incomingShots,
      cleanEscape,
      bonusPoints,
    });

    player.lastPeekWindow = actualWindow;
    player.overheatedWindow = actualWindow;
    player.recentPeeks = [...player.recentPeeks, actualWindow].slice(-4);
  }

  for (const [participantId, delta] of Object.entries(scoreDeltas)) {
    const record = nextPlayers[participantId];
    if (record && delta !== 0) record.score += delta;
  }

  let nextTeams = state.teams.map((team) => ({ ...team, memberIds: [...team.memberIds] }));
  const teamScoreDeltas: Record<string, number> = {};
  if (state.config.mode === "teams" && nextTeams.length > 0) {
    const previousScores: Record<string, number> = {};
    const rawDeltas: Record<string, number> = {};
    for (const team of nextTeams) {
      previousScores[team.teamId] = team.score;
      rawDeltas[team.teamId] = 0;
    }
    for (const [participantId, delta] of Object.entries(scoreDeltas)) {
      if (delta === 0) continue;
      const record = nextPlayers[participantId];
      if (!record) continue;
      const team = findTeamForPlayer(nextTeams, record);
      if (team) rawDeltas[team.teamId] = (rawDeltas[team.teamId] ?? 0) + delta;
    }
    for (const team of nextTeams) {
      team.rawPoints += rawDeltas[team.teamId] ?? 0;
      team.hits += teamHits[team.teamId] ?? 0;
      team.dodges += teamDodges[team.teamId] ?? 0;
    }
    nextTeams = recomputeTeamScores(nextTeams, nextPlayers, state.roster);
    for (const team of nextTeams) {
      teamScoreDeltas[team.teamId] = team.score - (previousScores[team.teamId] ?? 0);
    }
  }

  const highlight = buildHighlight(shotsOut, escapesOut);
  const resolution: LastPeekExchangeResolution = {
    exchangeNumber: state.exchangeNumber,
    shots: shotsOut,
    escapes: escapesOut,
    highlight,
    scoreDeltas,
    teamScoreDeltas,
  };

  const nextState: LastPeekState = {
    ...state,
    phase: "reveal",
    paused: false,
    exchangesCompleted: Math.max(state.exchangesCompleted, state.exchangeNumber),
    players: nextPlayers,
    teams: nextTeams,
    lastResolution: resolution,
    pendingChoices: {},
    peekBlockedIds: [],
  };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: LASTPEEK_AIM_TIMER_ID },
  ];
  if (state.config.autoAdvance) {
    effects.push({
      type: "schedule_timer",
      timerId: LASTPEEK_REVEAL_TIMER_ID,
      durationMs: state.config.revealSeconds * 1000,
    });
  }
  effects.push({
    type: "cue_sound",
    cue: anyHit || anyCleanEscape ? "correct" : "buzz",
    audience: "all",
  });

  return { state: nextState, effects };
}

/* -------------------------------------------------------------------------- */
/* Finish / advance / rematch helpers                                         */
/* -------------------------------------------------------------------------- */

/**
 * Recomputes the stored podium awards from the current active roster so a
 * player kicked or demoted while the podium is showing is never left named as
 * an award winner. Never re-emits commit_result.
 */
function refreshPodiumOutcomes(state: LastPeekState): LastPeekState {
  if (state.phase !== "podium") return state;
  return { ...state, awards: computeAwards(state) };
}

function finishMatch(
  ctx: GameContext,
  state: LastPeekState,
  extraEffects: GameEffect[] = [],
): TransitionResult<LastPeekState> {
  void ctx;
  const awards = computeAwards(state);
  const effects: GameEffect[] = [...extraEffects, { type: "clear_all_timers" }];
  let resultCommitted = state.resultCommitted;

  if (state.exchangesCompleted > 0) {
    effects.push({ type: "cue_sound", cue: "fanfare", audience: "all" });
  }
  if (!resultCommitted && state.exchangesCompleted > 0) {
    effects.push({ type: "commit_result", result: buildFinalResult(state, awards) });
    resultCommitted = true;
  }

  const nextState: LastPeekState = {
    ...state,
    phase: "podium",
    paused: false,
    pendingChoices: {},
    peekBlockedIds: [],
    sightlines: {},
    awards,
    resultCommitted,
  };
  return { state: nextState, effects };
}

function advanceFromReveal(
  ctx: GameContext,
  state: LastPeekState,
): TransitionResult<LastPeekState> {
  // Only a permanently depleted roster ends the match. A transient disconnect
  // during reveal keeps the match alive so the player can reconnect.
  if (
    state.exchangeNumber >= state.config.exchangeCount ||
    matchIsDepleted(state)
  ) {
    return finishMatch(ctx, state);
  }

  const nextExchange = state.exchangeNumber + 1;
  const previousHighlight =
    state.lastResolution?.highlight ?? state.previousHighlight ?? null;
  let nextState: LastPeekState = {
    ...state,
    phase: "aiming",
    exchangeNumber: nextExchange,
    paused: false,
    previousHighlight,
    pendingChoices: {},
    peekBlockedIds: nonCompetingParticipantIds(state),
  };
  nextState = {
    ...nextState,
    sightlines: computeSightlines(nextState, nextExchange),
  };
  nextState = applyHotWindows(nextState, ctx.random);
  nextState = { ...nextState, formatLabel: formatLabelForState(nextState) };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: LASTPEEK_REVEAL_TIMER_ID },
    {
      type: "schedule_timer",
      timerId: LASTPEEK_AIM_TIMER_ID,
      durationMs: state.config.aimSeconds * 1000,
    },
  ];
  return { state: nextState, effects };
}

function maybeAimingContinuity(
  ctx: GameContext,
  state: LastPeekState,
): TransitionResult<LastPeekState> | null {
  if (state.phase !== "aiming" || state.paused) return null;
  // A transient disconnect must never end the match; only permanent departures
  // (or a whole squad emptying out in Squad Battle) finish it.
  if (matchIsDepleted(state)) {
    return finishMatch(ctx, state);
  }
  if (allConnectedShootersLocked(state)) {
    return resolveExchange(ctx, state);
  }
  return null;
}

function prepareAimingExchange(
  state: LastPeekState,
  random: () => number,
  exchangeNumber: number,
): LastPeekState {
  let nextState: LastPeekState = {
    ...state,
    sightlines: computeSightlines(state, exchangeNumber),
  };
  nextState = applyHotWindows(nextState, random);
  return { ...nextState, formatLabel: formatLabelForState(nextState) };
}

/* -------------------------------------------------------------------------- */
/* Projection helpers                                                         */
/* -------------------------------------------------------------------------- */

function buildPublicPlayer(
  state: LastPeekState,
  player: LastPeekPlayerRecord,
): LastPeekPlayerPublic {
  const team =
    state.config.mode === "teams" ? findTeamForPlayer(state.teams, player) : undefined;
  return {
    id: player.id,
    nickname: player.nickname,
    avatarColor: player.avatarColor,
    avatarIcon: player.avatarIcon,
    connected: player.connected,
    teamId: team ? team.teamId : null,
    teamName: team ? team.name : null,
    teamColor: team ? team.color : null,
    score: player.score,
    hits: player.hits,
    misses: player.misses,
    dodges: player.dodges,
    hotSurvivals: player.hotSurvivals,
    overchargeUsed: player.overchargeUsed,
    overchargeHits: player.overchargeHits,
    hitStreak: player.hitStreak,
    bestStreak: player.bestStreak,
    lastPeekWindow: player.lastPeekWindow,
    overheatedWindow: player.overheatedWindow,
    hotWindow: player.hotWindow,
    recentPeeks: [...player.recentPeeks],
    hasLocked: state.phase === "aiming" && state.pendingChoices[player.id] !== undefined,
  };
}

function buildTeamStandings(state: LastPeekState): LastPeekTeamStanding[] {
  if (state.config.mode !== "teams" || state.teams.length === 0) return [];
  const rows = activeStandingTeams(state).map((team) => ({
    teamId: team.teamId,
    name: team.name,
    color: team.color,
    score: team.score,
    rawPoints: team.rawPoints,
    hits: team.hits,
    dodges: team.dodges,
    memberIds: team.memberIds,
    rank: 1,
  }));
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      b.rawPoints - a.rawPoints ||
      b.hits - a.hits ||
      a.name.localeCompare(b.name),
  );
  let previousScore: number | null = null;
  let previousRank = 1;
  return rows.map((row, index) => {
    const rank =
      previousScore !== null && row.score === previousScore ? previousRank : index + 1;
    previousScore = row.score;
    previousRank = rank;
    return { ...row, rank };
  });
}

function buildModeratorIntel(state: LastPeekState): LastPeekModeratorIntel {
  const eligible = eligibleShooterIds(state);
  const lockedNames: string[] = [];
  const waitingNames: string[] = [];
  for (const id of eligible) {
    const name = state.players[id]?.nickname ?? state.roster[id]?.nickname ?? "Player";
    if (state.pendingChoices[id] !== undefined) lockedNames.push(name);
    else waitingNames.push(name);
  }
  const exchangeSightlines = activeCompetingIds(state).map((id) => ({
    shooterName: state.players[id]?.nickname ?? "Player",
    targetNames: (state.sightlines[id] ?? [])
      .map(
        (targetId) =>
          state.players[targetId]?.nickname ?? state.roster[targetId]?.nickname,
      )
      .filter((name): name is string => typeof name === "string" && name.length > 0),
  }));
  return { lockedNames, waitingNames, exchangeSightlines };
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const lastpeekServerModule = defineServerGameModule<
  LastPeekConfig,
  LastPeekState,
  LastPeekAction,
  LastPeekView
>({
  manifest: LASTPEEK_MANIFEST,
  configSchema: LastPeekConfigSchema as unknown as ZodType<LastPeekConfig>,
  defaultConfig: LASTPEEK_DEFAULT_CONFIG,
  actionSchema: LastPeekActionSchema as unknown as ZodType<LastPeekAction>,

  createInitialState(ctx, rawConfig) {
    const config = parseLastPeekConfig(rawConfig ?? {});
    const { arenaPool, usedFallback } = loadArenaPool(ctx, config);
    const arenaIndex = 0;
    const arena = arenaPool[arenaIndex] ?? DEFAULT_FALLBACK_ARENA;

    const roster: Record<string, GameParticipant> = {};
    for (const participant of ctx.participants) {
      roster[participant.id] = { ...participant };
    }
    const competing = ctx.participants.filter((participant) =>
      isCompetingParticipant(participant),
    );
    const playerOrder = competing.map((participant) => participant.id);
    const { teams, sideByPlayer } = buildTeamSides(config, playerOrder);

    const players: Record<string, LastPeekPlayerRecord> = {};
    for (const participant of competing) {
      const teamId = config.mode === "teams" ? (sideByPlayer[participant.id] ?? null) : null;
      players[participant.id] = makePlayerRecord(participant, teamId);
    }

    const state: LastPeekState = {
      phase: "briefing",
      config,
      formatLabel: computeFormatLabel(config.mode, competing.length),
      exchangeNumber: 0,
      exchangesCompleted: 0,
      paused: false,
      arenaPool,
      arenaIndex,
      arena,
      playerOrder,
      players,
      teams,
      roster,
      sightlines: {},
      pendingChoices: {},
      peekBlockedIds: [],
      lastResolution: null,
      previousHighlight: null,
      awards: [],
      resultCommitted: false,
    };

    if (usedFallback) {
      return {
        state,
        effects: [
          {
            type: "toast",
            message: "Selected pack unavailable — using built-in Last Peek arenas instead.",
            level: "warning",
            audience: "all",
          },
        ],
      };
    }
    return { state };
  },

  handleAction(ctx, state, actor: GameActor, action) {
    if (action.type === "submit_shot") {
      if (state.phase !== "aiming") {
        return { state, error: "Shots can only be fired during the aiming phase." };
      }
      if (state.paused) {
        return { state, error: "Game is paused — resume first." };
      }
      const player = state.players[actor.participantId];
      const participant = state.roster[actor.participantId];
      if (!player || player.departed) {
        return { state, error: "Only competing players can shoot." };
      }
      if (actor.isGm && actor.gmMode === "moderating") {
        return { state, error: "Moderating hosts can't fire shots." };
      }
      if (!participant || !isCompetingParticipant(participant)) {
        return { state, error: "Only competing players can shoot." };
      }
      if (!player.connected || !participant.connected) {
        return { state, error: "Reconnect before firing." };
      }
      if (state.peekBlockedIds.includes(actor.participantId)) {
        return {
          state,
          error: "You peeked at moderator intel — sit out this exchange.",
        };
      }
      if (
        player.overheatedWindow !== null &&
        action.peekWindow === player.overheatedWindow
      ) {
        return {
          state,
          error: "That window is overheated — pick another window.",
        };
      }
      const sightline = state.sightlines[actor.participantId] ?? [];
      if (
        action.targetId === actor.participantId ||
        !sightline.includes(action.targetId) ||
        !isActiveCrossTeamRival(state, actor.participantId, action.targetId)
      ) {
        return {
          state,
          error: "That rival isn't in your sightline this exchange.",
        };
      }
      const wantsOvercharge = Boolean(action.overcharge);
      if (wantsOvercharge) {
        if (!state.config.overchargeEnabled) {
          return { state, error: "Overcharge is disabled for this match." };
        }
        if (player.overchargeUsed) {
          return { state, error: "Overcharge already used this match." };
        }
      }

      const choice: LastPeekMyChoice = {
        peekWindow: action.peekWindow,
        targetId: action.targetId,
        aimWindow: action.aimWindow,
        overcharge: wantsOvercharge,
        lockedAt: ctx.now,
      };
      const nextState: LastPeekState = {
        ...state,
        pendingChoices: {
          ...state.pendingChoices,
          [actor.participantId]: choice,
        },
      };

      // Never collapse the exchange into a solo resolve because a rival's
      // phone dropped: wait for reconnect, the aim timer, or gm_force_fire.
      if (allConnectedShootersLocked(nextState)) {
        return resolveExchange(ctx, nextState);
      }
      return { state: nextState };
    }

    if (!actor.isGm) {
      return { state, error: "Only the game master can do that." };
    }

    switch (action.type) {
      case "gm_start": {
        if (state.paused) {
          return { state, error: "Game is paused — resume first." };
        }
        if (state.phase === "podium") {
          return { state, error: "The match has ended — start a rematch." };
        }
        if (state.phase !== "briefing") {
          return { state, error: "The match has already started." };
        }
        const connected = connectedCompetingIds(state);
        if (connected.length < 2) {
          return { state, error: "Need at least 2 connected players to start." };
        }

        let startState: LastPeekState = state;
        if (state.config.mode === "teams") {
          const connectedSet = new Set(connected);
          const squadsWithConnected = state.teams.filter((team) =>
            team.memberIds.some((id) => connectedSet.has(id)),
          ).length;
          if (matchIsDepleted(state) || squadsWithConnected < 2) {
            // Re-seat the connected roster so at least two squads have a
            // connected competitor before Exchange 1 opens.
            const { teams: balancedTeams, sideByPlayer } = buildTeamSides(
              state.config,
              connected,
            );
            const teams = balancedTeams.map((team) => ({
              ...team,
              memberIds: [...team.memberIds],
            }));
            const players = { ...state.players };
            for (const id of connected) {
              const record = players[id];
              const teamId = sideByPlayer[id];
              if (record && teamId) players[id] = { ...record, teamId };
            }
            const activeIds = activeCompetingIds(state);
            for (const id of activeIds) {
              if (connectedSet.has(id)) continue;
              let target = teams[0];
              for (const team of teams) {
                if (target && team.memberIds.length < target.memberIds.length) {
                  target = team;
                }
              }
              if (!target) continue;
              target.memberIds.push(id);
              const record = players[id];
              if (record) players[id] = { ...record, teamId: target.teamId };
            }
            startState = {
              ...state,
              players,
              teams: recomputeTeamScores(teams, players, state.roster),
            };
          }
        }

        let nextState: LastPeekState = {
          ...startState,
          phase: "aiming",
          exchangeNumber: 1,
          exchangesCompleted: 0,
          paused: false,
          lastResolution: null,
          previousHighlight: null,
          pendingChoices: {},
          peekBlockedIds: nonCompetingParticipantIds(state),
          awards: [],
          sightlines: {},
        };
        nextState = prepareAimingExchange(nextState, ctx.random, 1);
        const effects: GameEffect[] = [
          {
            type: "schedule_timer",
            timerId: LASTPEEK_AIM_TIMER_ID,
            durationMs: state.config.aimSeconds * 1000,
          },
          { type: "cue_sound", cue: CUE_ROUND_START, audience: "all" },
        ];
        return { state: nextState, effects };
      }

      case "gm_force_fire": {
        if (state.phase !== "aiming") {
          return {
            state,
            error:
              state.phase === "reveal"
                ? "This exchange is already resolved."
                : "There is no exchange to resolve right now.",
          };
        }
        if (
          action.expectedExchange !== undefined &&
          action.expectedExchange !== state.exchangeNumber
        ) {
          return { state, error: "Exchange changed — please try again." };
        }
        if (state.paused) {
          return { state, error: "Game is paused — resume first." };
        }
        return resolveExchange(ctx, state);
      }

      case "gm_next_exchange": {
        if (
          action.expectedExchange !== undefined &&
          action.expectedExchange !== state.exchangeNumber
        ) {
          return { state, error: "Exchange changed — please try again." };
        }
        if (state.phase !== "reveal") {
          return {
            state,
            error:
              state.phase === "podium"
                ? "The match has already ended."
                : "Wait for the reveal before advancing.",
          };
        }
        if (state.paused) {
          return { state, error: "Game is paused — resume first." };
        }
        return advanceFromReveal(ctx, state);
      }

      case "gm_pause_toggle": {
        if (state.phase !== "aiming" && state.phase !== "reveal") {
          return { state, error: "Pause is only available during an exchange." };
        }
        const timerId =
          state.phase === "aiming" ? LASTPEEK_AIM_TIMER_ID : LASTPEEK_REVEAL_TIMER_ID;
        if (!state.paused) {
          return {
            state: { ...state, paused: true },
            effects: [{ type: "pause_timer", timerId }],
          };
        }
        const resumed: LastPeekState = { ...state, paused: false };
        if (resumed.phase === "aiming") {
          const cont = maybeAimingContinuity(ctx, resumed);
          if (cont) return cont;
        }
        return {
          state: resumed,
          effects: [{ type: "resume_timer", timerId }],
        };
      }

      case "gm_end_match": {
        if (state.phase === "podium") {
          return { state, error: "The match has already ended." };
        }
        return finishMatch(ctx, state);
      }

      case "gm_rematch": {
        if (state.phase !== "podium") {
          return { state, error: "A rematch is only available after the match ends." };
        }
        const rosterCompeting = Object.values(state.roster).filter((participant) =>
          isCompetingParticipant(participant),
        );
        const connectedCount = rosterCompeting.filter(
          (participant) => participant.connected,
        ).length;
        if (connectedCount < 2) {
          return { state, error: "Need at least 2 connected players for a rematch." };
        }

        const competingIds = rosterCompeting.map((participant) => participant.id);
        const orderedIds = [
          ...state.playerOrder.filter((id) => competingIds.includes(id)),
          ...competingIds.filter((id) => !state.playerOrder.includes(id)),
        ];
        const { teams, sideByPlayer } = buildTeamSides(state.config, orderedIds);
        const players: Record<string, LastPeekPlayerRecord> = {};
        const playerOrder: string[] = [];
        for (const id of orderedIds) {
          const participant = state.roster[id];
          if (!participant) continue;
          const teamId =
            state.config.mode === "teams" ? (sideByPlayer[id] ?? null) : null;
          players[id] = makePlayerRecord(participant, teamId);
          playerOrder.push(id);
        }

        const nextArenaIndex =
          state.arenaPool.length > 0
            ? (state.arenaIndex + 1) % state.arenaPool.length
            : 0;
        const arena = state.arenaPool[nextArenaIndex] ?? DEFAULT_FALLBACK_ARENA;

        let nextState: LastPeekState = {
          ...state,
          phase: "aiming",
          exchangeNumber: 1,
          exchangesCompleted: 0,
          paused: false,
          arenaIndex: nextArenaIndex,
          arena,
          playerOrder,
          players,
          teams,
          sightlines: {},
          pendingChoices: {},
          peekBlockedIds: nonCompetingParticipantIds(state),
          lastResolution: null,
          previousHighlight: null,
          awards: [],
          resultCommitted: false,
          formatLabel: computeFormatLabel(state.config.mode, playerOrder.length),
        };
        nextState = prepareAimingExchange(nextState, ctx.random, 1);
        const effects: GameEffect[] = [
          { type: "clear_all_timers" },
          {
            type: "schedule_timer",
            timerId: LASTPEEK_AIM_TIMER_ID,
            durationMs: state.config.aimSeconds * 1000,
          },
          { type: "cue_sound", cue: CUE_ROUND_START, audience: "all" },
        ];
        return { state: nextState, effects };
      }

      default:
        return { state, error: "Unknown action." };
    }
  },

  handleTimer(ctx, state, timerId) {
    if (timerId === LASTPEEK_AIM_TIMER_ID) {
      if (state.phase !== "aiming" || state.paused) return { state };
      return resolveExchange(ctx, state);
    }
    if (timerId === LASTPEEK_REVEAL_TIMER_ID) {
      if (state.phase !== "reveal" || state.paused) return { state };
      return advanceFromReveal(ctx, state);
    }
    return { state };
  },

  handleParticipantChange(ctx, state, event: ParticipantEvent) {
    const isTeams = state.config.mode === "teams";
    let roster: Record<string, GameParticipant> = { ...state.roster };
    let players: Record<string, LastPeekPlayerRecord> = { ...state.players };
    let playerOrder = [...state.playerOrder];
    let teams = state.teams.map((team) => ({ ...team, memberIds: [...team.memberIds] }));
    let sightlines: Record<string, string[]> = { ...state.sightlines };
    let pendingChoices: Record<string, LastPeekMyChoice> = { ...state.pendingChoices };
    let peekBlockedIds = [...state.peekBlockedIds];

    const removePendingChoice = (id: string): void => {
      if (pendingChoices[id] === undefined) return;
      const { [id]: _removedChoice, ...rest } = pendingChoices;
      void _removedChoice;
      pendingChoices = rest;
    };

    const removeFromMatch = (id: string): void => {
      const { [id]: _removedPlayer, ...restPlayers } = players;
      void _removedPlayer;
      players = restPlayers;
      playerOrder = playerOrder.filter((entry) => entry !== id);
      teams = teams.map((team) => ({
        ...team,
        memberIds: team.memberIds.filter((entry) => entry !== id),
      }));
      const nextSightlines: Record<string, string[]> = {};
      for (const [key, targets] of Object.entries(sightlines)) {
        if (key === id) continue;
        nextSightlines[key] = targets.filter((target) => target !== id);
      }
      sightlines = nextSightlines;
      removePendingChoice(id);
      peekBlockedIds = peekBlockedIds.filter((entry) => entry !== id);
    };

    const atPodium = state.phase === "podium";
    const syncExistingPlayerProfile = (participant: GameParticipant): void => {
      const existing = players[participant.id];
      if (!existing) return;
      players[participant.id] = {
        ...existing,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        connected: participant.connected,
        departed: false,
      };
    };

    const upsertCompetingPlayer = (participant: GameParticipant): void => {
      const existing = players[participant.id];
      if (existing) {
        players[participant.id] = {
          ...existing,
          nickname: participant.nickname,
          avatarColor: participant.avatarColor,
          avatarIcon: participant.avatarIcon,
          connected: participant.connected,
          departed: false,
        };
      } else {
        let teamId: string | null = null;
        if (isTeams) {
          const added = addPlayerToTeams(teams, participant.id, state.config);
          teams = added.teams;
          teamId = added.teamId;
        }
        players[participant.id] = makePlayerRecord(participant, teamId);
        if (!playerOrder.includes(participant.id)) playerOrder.push(participant.id);
      }

      if (isTeams) {
        const record = players[participant.id];
        if (record) {
          const memberTeam = teams.find((team) => team.memberIds.includes(participant.id));
          if (!memberTeam) {
            const added = addPlayerToTeams(teams, participant.id, state.config);
            teams = added.teams;
            players[participant.id] = { ...record, teamId: added.teamId };
          } else if (record.teamId !== memberTeam.teamId) {
            players[participant.id] = { ...record, teamId: memberTeam.teamId };
          }
        }
      }
    };

    const ensureAimingSetup = (participantId: string): void => {
      if (state.phase !== "aiming") return;
      if (sightlines[participantId] === undefined) {
        // Mid-exchange joiners/rejoiners are added to the roster for the NEXT
        // exchange only: an empty sightline keeps them out of eligibleShooterIds
        // so they cannot one-way snipe locked players who cannot see them.
        sightlines = { ...sightlines, [participantId]: [] };
      }
      const record = players[participantId];
      if (!record) return;
      // Sitting out the current exchange means no Hot Window either — nobody can
      // shoot at them, so they must not bank a free Hot Survival.
      const participating = (sightlines[participantId]?.length ?? 0) > 0;
      if (!state.config.hotWindowEnabled || !participating) {
        if (record.hotWindow !== null) {
          players[participantId] = { ...record, hotWindow: null };
        }
        return;
      }
      if (record.hotWindow === null || record.hotWindow === record.overheatedWindow) {
        players[participantId] = {
          ...record,
          hotWindow: pickRandomNonOverheatedWindow(record.overheatedWindow, ctx.random),
        };
      }
    };

    switch (event.type) {
      case "joined": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (isCompetingParticipant(event.participant)) {
          if (atPodium) {
            syncExistingPlayerProfile(event.participant);
          } else {
            upsertCompetingPlayer(event.participant);
            ensureAimingSetup(event.participant.id);
          }
        } else if (
          state.phase === "aiming" &&
          !peekBlockedIds.includes(event.participant.id)
        ) {
          peekBlockedIds = [...peekBlockedIds, event.participant.id];
        }
        break;
      }

      case "profile_updated": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (isCompetingParticipant(event.participant)) {
          if (atPodium) {
            syncExistingPlayerProfile(event.participant);
          } else {
            upsertCompetingPlayer(event.participant);
            ensureAimingSetup(event.participant.id);
          }
        }
        break;
      }

      case "reconnected": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          roster = {
            ...roster,
            [event.participantId]: { ...existingRoster, connected: true },
          };
        }
        const existingPlayer = players[event.participantId];
        if (existingPlayer) {
          players[event.participantId] = { ...existingPlayer, connected: true };
        }
        if (
          existingRoster &&
          isCompetingParticipant(existingRoster) &&
          players[event.participantId]
        ) {
          ensureAimingSetup(event.participantId);
        }
        break;
      }

      case "disconnected": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          roster = {
            ...roster,
            [event.participantId]: { ...existingRoster, connected: false },
          };
        }
        const existingPlayer = players[event.participantId];
        if (existingPlayer) {
          players[event.participantId] = { ...existingPlayer, connected: false };
        }
        removePendingChoice(event.participantId);
        break;
      }

      case "left": {
        const existingPlayer = players[event.participantId];
        const { [event.participantId]: _removedRoster, ...restRoster } = roster;
        void _removedRoster;
        roster = restRoster;
        removePendingChoice(event.participantId);
        peekBlockedIds = peekBlockedIds.filter((id) => id !== event.participantId);
        const nextSightlines: Record<string, string[]> = {};
        for (const [key, targets] of Object.entries(sightlines)) {
          if (key === event.participantId) continue;
          nextSightlines[key] = targets.filter(
            (target) => target !== event.participantId && players[target] !== undefined,
          );
        }
        sightlines = nextSightlines;
        if (existingPlayer) {
          if (playerHasPlayed(existingPlayer)) {
            players[event.participantId] = {
              ...existingPlayer,
              connected: false,
              departed: true,
            };
          } else {
            removeFromMatch(event.participantId);
          }
          teams = removePlayerFromTeams(teams, event.participantId).map((team) => ({
            ...team,
            score: team.score,
          }));
        }
        break;
      }

      case "gm_changed": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          const updated: GameParticipant = {
            ...existingRoster,
            isGm: event.isGm,
            gmMode: event.gmMode,
          };
          roster = { ...roster, [event.participantId]: updated };
          if (isCompetingParticipant(updated)) {
            // An offline former moderating GM demoted by a GM claim must not
            // materialize a ghost player record, squad slot or sightline.
            // Post-podium role switches also never insert a new competitor
            // into the finished match's standings or squads (QA7-01).
            const offlineDemotedGm =
              !updated.connected && !state.players[event.participantId];
            if (!offlineDemotedGm && !atPodium) {
              upsertCompetingPlayer(updated);
              ensureAimingSetup(event.participantId);
            }
          } else {
            const record = players[event.participantId];
            // On the podium keep a real played competitor's record and squad
            // seat so Playing -> Moderating -> Playing restores them; they are
            // inactive while moderating via the standings invariant (QA parity).
            if (record && record.score <= 0 && !atPodium) {
              removeFromMatch(event.participantId);
            }
            const strippedSightlines: Record<string, string[]> = {};
            for (const [key, targets] of Object.entries(sightlines)) {
              if (key === event.participantId) continue;
              strippedSightlines[key] = targets.filter(
                (target) => target !== event.participantId,
              );
            }
            sightlines = strippedSightlines;
            if (state.phase === "aiming") {
              removePendingChoice(event.participantId);
              if (!peekBlockedIds.includes(event.participantId)) {
                peekBlockedIds = [...peekBlockedIds, event.participantId];
              }
            }
          }
        }
        break;
      }

      default:
        break;
    }

    const baseState: LastPeekState = {
      ...state,
      roster,
      players,
      playerOrder,
      teams,
      sightlines,
      pendingChoices,
      peekBlockedIds,
    };
    let nextState: LastPeekState = {
      ...baseState,
      formatLabel: formatLabelForState(baseState),
    };
    if (isTeams && nextState.phase !== "podium" && nextState.teams.length > 0) {
      nextState = {
        ...nextState,
        teams: recomputeTeamScores(nextState.teams, players, roster),
      };
    }

    if (nextState.phase === "aiming") {
      const continuity = maybeAimingContinuity(ctx, nextState);
      if (continuity) return continuity;
    }
    if (
      nextState.phase === "podium" &&
      (event.type === "left" ||
        event.type === "gm_changed" ||
        event.type === "profile_updated")
    ) {
      nextState = refreshPodiumOutcomes(nextState);
    }
    return { state: nextState };
  },

  projectState(state, viewer: StateViewer): LastPeekView {
    const moderating = isModeratingGm(viewer);
    const viewerId = viewer.kind === "participant" ? viewer.participantId : null;
    const myPlayer = viewerId ? state.players[viewerId] : undefined;
    const myRoster = viewerId ? state.roster[viewerId] : undefined;
    const isCompetingNow =
      viewer.kind === "participant" &&
      !moderating &&
      myPlayer !== undefined &&
      !myPlayer.departed &&
      myRoster !== undefined &&
      isCompetingParticipant(myRoster);
    const peekBlocked =
      viewer.kind === "participant" &&
      state.peekBlockedIds.includes(viewer.participantId);

    const ranked = rankedPlayers(state);
    const publicById = new Map<string, LastPeekPlayerPublic>();
    for (const row of ranked) {
      publicById.set(row.player.id, buildPublicPlayer(state, row.player));
    }

    const orderedPublic: LastPeekPlayerPublic[] = [];
    if (state.phase === "podium") {
      for (const row of ranked) {
        const pub = publicById.get(row.player.id);
        if (pub) orderedPublic.push(pub);
      }
    } else {
      for (const id of state.playerOrder) {
        const pub = publicById.get(id);
        if (pub) orderedPublic.push(pub);
      }
      for (const [id, pub] of publicById) {
        if (!state.playerOrder.includes(id)) orderedPublic.push(pub);
      }
    }

    const standings = ranked
      .map((row) => {
        const pub = publicById.get(row.player.id);
        return pub ? { ...pub, rank: row.rank } : null;
      })
      .filter((row): row is LastPeekPlayerPublic & { rank: number } => row !== null);

    const teamStandings = buildTeamStandings(state);
    const activeShooterIds = eligibleShooterIds(state);
    const activeCount = activeShooterIds.length;
    const lockedCount =
      state.phase === "aiming"
        ? activeShooterIds.filter((id) => state.pendingChoices[id] !== undefined).length
        : 0;

    let sightlineTargetIds: string[] = [];
    if (
      viewer.kind === "participant" &&
      !moderating &&
      (state.phase === "aiming" || state.phase === "reveal")
    ) {
      sightlineTargetIds = (state.sightlines[viewer.participantId] ?? []).filter(
        (targetId) =>
          isActiveCrossTeamRival(state, viewer.participantId, targetId),
      );
    }

    let myChoice: LastPeekMyChoice | null = null;
    if (
      viewer.kind === "participant" &&
      !moderating &&
      state.phase === "aiming"
    ) {
      const choice = state.pendingChoices[viewer.participantId];
      myChoice = choice ? { ...choice } : null;
    }

    const canSubmit =
      state.phase === "aiming" &&
      !state.paused &&
      isCompetingNow &&
      myPlayer !== undefined &&
      myPlayer.connected &&
      !peekBlocked &&
      viewer.kind === "participant" &&
      (state.sightlines[viewer.participantId]?.length ?? 0) > 0;

    const moderatorIntel =
      state.phase === "aiming" &&
      viewer.kind === "participant" &&
      viewer.isGm &&
      viewer.gmMode === "moderating"
        ? buildModeratorIntel(state)
        : null;

    const view: LastPeekView = {
      gameId: LASTPEEK_GAME_ID,
      phase: state.phase,
      formatLabel: formatLabelForState(state),
      mode: state.config.mode,
      exchangeNumber: state.exchangeNumber,
      totalExchanges: state.config.exchangeCount,
      paused: state.paused,
      arena: state.arena,
      config: state.config,
      players: orderedPublic,
      standings,
      teamStandings,
      lockedCount,
      activeCount,
      sightlineTargetIds,
      myId: viewerId,
      myChoice,
      myOverheatedWindow:
        viewer.kind === "participant" && myPlayer
          ? myPlayer.overheatedWindow
          : null,
      myHotWindow:
        viewer.kind === "participant" &&
        myPlayer &&
        (state.phase === "aiming" || state.phase === "reveal")
          ? myPlayer.hotWindow
          : null,
      myOverchargeAvailable:
        isCompetingNow &&
        myPlayer !== undefined &&
        state.config.overchargeEnabled &&
        !myPlayer.overchargeUsed,
      canSubmit,
      peekBlocked,
      isCompeting: isCompetingNow,
      canActAsGm: viewer.kind === "participant" && viewer.isGm,
      isModerating: moderating,
      lastResolution:
        state.phase === "reveal" || state.phase === "podium"
          ? state.lastResolution
          : null,
      previousHighlight: state.previousHighlight ?? null,
      awards: state.awards,
      moderatorIntel,
    };
    return view;
  },

  getLeaderboard(state): LeaderboardSnapshot | null {
    const ranked = rankedPlayers(state);
    const subtitle =
      state.phase === "podium"
        ? "Final results"
        : state.phase === "briefing"
          ? "Waiting to start"
          : `Exchange ${Math.min(
              Math.max(1, state.exchangeNumber),
              Math.max(1, state.config.exchangeCount),
            )} of ${state.config.exchangeCount}`;

    if (state.config.mode === "teams" && state.teams.length > 0) {
      const sortedTeams = [...activeStandingTeams(state)].sort(
        (a, b) =>
          b.score - a.score ||
          b.rawPoints - a.rawPoints ||
          b.hits - a.hits ||
          a.name.localeCompare(b.name),
      );
      let previousScore: number | null = null;
      let previousRank = 1;
      const teamEntries: LeaderboardEntry[] = sortedTeams.map((team, index) => {
        const rank =
          previousScore !== null && team.score === previousScore
            ? previousRank
            : index + 1;
        previousScore = team.score;
        previousRank = rank;
        return {
          id: team.teamId,
          label: team.name,
          avatarColor: team.colorId,
          teamId: team.teamId,
          teamName: team.name,
          teamColor: team.color,
          memberIds: [...team.memberIds],
          score: team.score,
          delta: 0,
          rank,
          badge: `${team.hits} hits`,
        };
      });
      return {
        title: "Squad Standings",
        subtitle,
        unit: "pts",
        mode: "team",
        entries: teamEntries,
      };
    }

    const entries: LeaderboardEntry[] = ranked.map(({ player, rank }) => {
      const team =
        state.config.mode === "teams" ? findTeamForPlayer(state.teams, player) : undefined;
      const detail = `${player.hits} ${player.hits === 1 ? "hit" : "hits"} · ${player.dodges} ${player.dodges === 1 ? "dodge" : "dodges"}`;
      const entry: LeaderboardEntry = {
        id: player.id,
        label: player.nickname,
        avatarColor: player.avatarColor,
        avatarIcon: player.avatarIcon,
        score: player.score,
        delta: 0,
        rank,
        streak: player.hitStreak,
        badge: detail,
        meta: {
          detail,
          hits: player.hits,
          dodges: player.dodges,
          misses: player.misses,
          hotSurvivals: player.hotSurvivals,
          bestStreak: player.bestStreak,
        },
      };
      if (team) {
        entry.teamId = team.teamId;
        entry.teamName = team.name;
        entry.teamColor = team.color;
      }
      return entry;
    });

    return {
      title: "Last Peek Standings",
      subtitle,
      unit: "pts",
      mode: "individual",
      entries,
    };
  },

  isFinished(state) {
    return state.phase === "podium";
  },
});
