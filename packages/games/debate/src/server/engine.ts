import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  DebateTopic,
  Difficulty,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  TeamPreset,
} from "@raucous/shared";
import { DEFAULT_AVATAR_ICON_ID, DebateTopicSchema, TEAM_PRESETS } from "@raucous/shared";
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
  DEBATE_GAME_ID,
  DEBATE_MANIFEST,
  DebateActionSchema,
  DebateConfigSchema,
  DEFAULT_DEBATE_CONFIG,
} from "../shared/index.js";
import type {
  DebateAction,
  DebateConfig,
  DebateEntitySummary,
  DebateModeratorTally,
  DebateModeratorVoteEntry,
  DebatePhase,
  DebatePodiumView,
  DebateQueueEntry,
  DebateRoomSplit,
  DebateRoundMvp,
  DebateStance,
  DebateStancePickPublic,
  DebateTeamPublic,
  DebateTopicPublic,
  DebateVerdictPublic,
  DebateVerdictVote,
  DebateView,
  DebateVoterRecord,
} from "../shared/index.js";
import { DEBATE_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const DEBATE_SPEAKING_TIMER_ID = "speaking";
export const DEBATE_JUDGING_TIMER_ID = "judging";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface DebateRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
  /** Team the participant competed on before switching to moderating mid-game. */
  formerTeamId?: string;
  /** True only when that former squad already had points when they stepped out. */
  formerTeamScored?: boolean;
}

export interface DebateTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastDelta: number;
}

export interface DebateTopicInternal {
  id: string;
  motion: string;
  category: string;
  difficulty: Difficulty;
  context?: string;
}

export interface DebateTopicPoolState {
  packId: string;
  title: string;
  deck: DebateTopicInternal[];
  discard: DebateTopicInternal[];
}

export interface DebateVoteRecord {
  voterId: string;
  vote: DebateVerdictVote;
}

export interface DebateSpeakerResult {
  entityId: string;
  speakerParticipantId: string;
  kind: "player" | "team";
  stance: DebateStance;
  /** Display metadata snapshotted when the verdict finalized. */
  entityName: string;
  speakerName: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
  validCount: number;
  invalidCount: number;
  totalVotes: number;
  eligibleVoterCount: number;
  validPercent: number;
  passed: boolean;
  unanimous: boolean;
  pointsAwarded: number;
  votes: DebateVoteRecord[];
}

export interface DebateState {
  phase: DebatePhase;
  config: DebateConfig;
  packTitles: string[];
  roster: DebateRosterEntry[];
  teams: DebateTeamState[];
  /** Participants who actually competed during this match (incl. 0-pt players). */
  playedParticipantIds: string[];
  topicPools: DebateTopicPoolState[];
  packCursor: number;
  currentTopic: DebateTopicInternal | null;
  /** Pack id of the pool that supplied the current topic (for clean recycling). */
  currentTopicPoolId: string | null;
  roundIndex: number;
  totalRounds: number;
  /** Entity id -> stance (participant id in solo, team id in teams mode). */
  stances: Record<string, DebateStance>;
  /** Entity id -> participant id who last locked that entity's stance. */
  stancePickerByEntityId: Record<string, string>;
  /** Designated spokesperson per team for the current round. */
  teamSpokespeople: Record<string, string>;
  speakerQueue: string[];
  speakerIndex: number;
  currentSpeakerEntityId: string | null;
  currentVotes: Record<string, DebateVerdictVote>;
  roundResults: DebateSpeakerResult[];
  allResults: DebateSpeakerResult[];
  paused: boolean;
  /** Debounces rapid duplicate gm_skip_topic dispatches within the same phase. */
  lastSkipTopicAt?: number;
  lastSkipTopicPhase?: DebatePhase;
  entityScores: Record<string, number>;
  participantScores: Record<string, number>;
  previousRanks: Record<string, number>;
  entityLastDeltas: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  invalidVotesByParticipant: Record<string, number>;
  roundMvpEntityId: string | null;
  roundMvpPoints: number;
  podium: DebatePodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: DebateConfig): DebateConfig {
  const parsed = DebateConfigSchema.safeParse(input);
  if (parsed.success) {
    return {
      ...parsed.data,
      packIds: [...parsed.data.packIds],
      ...(parsed.data.teamNames ? { teamNames: [...parsed.data.teamNames] } : {}),
      ...(parsed.data.teamAssignments
        ? { teamAssignments: { ...parsed.data.teamAssignments } }
        : {}),
    };
  }
  return {
    ...DEFAULT_DEBATE_CONFIG,
    packIds: [...DEFAULT_DEBATE_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): DebateRosterEntry {
  return {
    id: p.id,
    nickname: p.nickname,
    avatarColor: p.avatarColor,
    avatarIcon: p.avatarIcon,
    isGm: p.isGm,
    gmMode: p.gmMode,
    competing: isCompetingParticipant(p),
    connected: p.connected,
  };
}

function cloneSpeakerResult(result: DebateSpeakerResult): DebateSpeakerResult {
  return {
    ...result,
    votes: result.votes.map((vote) => ({ ...vote })),
  };
}

function cloneState(state: DebateState): DebateState {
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
    topicPools: state.topicPools.map((pool) => ({
      ...pool,
      deck: pool.deck.map((t) => ({ ...t })),
      discard: pool.discard.map((t) => ({ ...t })),
    })),
    currentTopic: state.currentTopic ? { ...state.currentTopic } : null,
    currentTopicPoolId: state.currentTopicPoolId,
    stances: { ...state.stances },
    stancePickerByEntityId: { ...state.stancePickerByEntityId },
    teamSpokespeople: { ...state.teamSpokespeople },
    speakerQueue: [...state.speakerQueue],
    currentVotes: { ...state.currentVotes },
    roundResults: state.roundResults.map(cloneSpeakerResult),
    allResults: state.allResults.map(cloneSpeakerResult),
    entityScores: { ...state.entityScores },
    participantScores: { ...state.participantScores },
    previousRanks: { ...state.previousRanks },
    entityLastDeltas: { ...state.entityLastDeltas },
    participantLastDeltas: { ...state.participantLastDeltas },
    invalidVotesByParticipant: { ...state.invalidVotesByParticipant },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null,
  };
}

function findRosterEntry(state: DebateState, id: string): DebateRosterEntry | undefined {
  return state.roster.find((p) => p.id === id);
}

function findTeam(state: DebateState, id: string): DebateTeamState | undefined {
  return state.teams.find((t) => t.id === id);
}

/**
 * True when an emptied squad still has a former member in the room who
 * already earned points on it before switching to moderating. Kicked/left
 * players are removed from the roster, so 0-roster ghost squads are never
 * preserved (R4); moderating GMs who never earned points never keep a squad.
 */
function teamHasRetainedScoredMember(state: DebateState, teamId: string): boolean {
  return state.roster.some(
    (p) =>
      !p.competing &&
      p.formerTeamId === teamId &&
      p.formerTeamScored === true,
  );
}

function isRetainedScoredTeam(state: DebateState, team: DebateTeamState): boolean {
  if (team.memberIds.length > 0) return false;
  const score = state.entityScores[team.id] ?? team.score;
  return score > 0 && teamHasRetainedScoredMember(state, team.id);
}

function teamFromPreset(
  config: DebateConfig,
  preset: TeamPreset,
  index: number,
): DebateTeamState {
  const customName = config.teamNames?.[index]?.trim();
  return {
    id: preset.id,
    name: customName && customName.length > 0 ? customName : preset.name,
    colorId: preset.colorId,
    hex: preset.hex,
    memberIds: [],
    score: 0,
    lastDelta: 0,
  };
}

function teamPresetIndex(teamId: string): number {
  return TEAM_PRESETS.findIndex((preset) => preset.id === teamId);
}

function clearFormerTeamHistory(entry: DebateRosterEntry): void {
  delete entry.formerTeamId;
  entry.formerTeamScored = false;
}

/**
 * Wipe stale team-keyed history and former-member links whenever a fresh,
 * rebuilt, or restored squad claims a preset id.
 */
function clearStaleTeamHistory(
  state: DebateState,
  teamId: string,
  exceptParticipantId?: string,
): void {
  delete state.entityScores[teamId];
  delete state.entityLastDeltas[teamId];
  delete state.previousRanks[teamId];
  for (const entry of state.roster) {
    if (entry.id === exceptParticipantId) continue;
    if (entry.formerTeamId === teamId) clearFormerTeamHistory(entry);
  }
}

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshTeam(state: DebateState): DebateTeamState | null {
  const usedIds = new Set(state.teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let fresh: DebateTeamState | null = null;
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
  // A stale score keyed under a reused preset id must never revive on a fresh
  // squad.
  clearStaleTeamHistory(state, fresh.id);
  return fresh;
}

/**
 * Give a competing participant a squad. Prefer the squad they left; recreate
 * it when it was pruned while empty (up to the configured squad count) rather
 * than merging them into a rival squad (R2-01).
 */
function placeCompetingParticipant(
  state: DebateState,
  participantId: string,
  formerTeamId: string | undefined,
  isReturning = false,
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
      (team) => teamCompetingMemberCount(state, team) > 0,
    ).length;
    if (preset && activeTeamCount < targetTeamCount) {
      const restored = teamFromPreset(state.config, preset, presetIndex);
      restored.memberIds.push(participantId);
      state.teams.push(restored);
      state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      // A pruned squad's leftover score belongs to departed players; never
      // revive it for the freshly recreated squad.
      clearStaleTeamHistory(state, restored.id, participantId);
      return;
    }
  }
  if (isReturning || state.phase === "podium") {
    // Returning from a pruned 0-pt squad (whether formerTeamId was a synthetic
    // `squad-N`, full active slots, OR cleared by `clearStaleTeamHistory` when a
    // fresh/restored squad reused its preset id): never merge into a rival squad
    // that already has points — join a 0-pt squad if mid-game, or mint a fresh
    // 0-pt squad (and on podium, always mint a fresh 0-pt squad).
    if (state.phase !== "podium") {
      const zeroScoreSquads = state.teams.filter(
        (team) => (state.entityScores[team.id] ?? team.score) === 0,
      );
      if (zeroScoreSquads.length > 0) {
        let smallest = zeroScoreSquads[0]!;
        for (const team of zeroScoreSquads) {
          if (teamCompetingMemberCount(state, team) < teamCompetingMemberCount(state, smallest)) {
            smallest = team;
          }
        }
        smallest.memberIds.push(participantId);
        return;
      }
    }
    const fresh = createFreshTeam(state);
    if (fresh) {
      fresh.memberIds.push(participantId);
      state.teams.push(fresh);
      if (teamPresetIndex(fresh.id) >= 0) {
        state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      }
      return;
    }
  }
  if (state.teams.length === 0) {
    state.teams = buildTeams(
      state.config,
      state.roster.filter((p) => p.competing).map((p) => p.id),
    );
    for (const team of state.teams) {
      clearStaleTeamHistory(state, team.id, participantId);
    }
    return;
  }
  // Never auto-balance a newcomer onto a retained score-only squad (no
  // competing members but carried points) — they would inherit prior points
  // (R5-05). Freshly created empty squads stay eligible for normal balancing.
  const eligible = state.teams.filter(
    (team) =>
      !(
        teamCompetingMemberCount(state, team) === 0 &&
        (state.entityScores[team.id] ?? team.score) > 0
      ),
  );
  let candidates = eligible;
  if (candidates.length === 0) {
    const fresh = createFreshTeam(state);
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
    const count = teamCompetingMemberCount(state, team);
    const smallestCount = teamCompetingMemberCount(state, smallest);
    if (
      count < smallestCount ||
      (count === smallestCount && team.memberIds.length < smallest.memberIds.length)
    ) {
      smallest = team;
    }
  }
  smallest.memberIds.push(participantId);
}

function teamCompetingMemberCount(state: DebateState, team: DebateTeamState): number {
  let count = 0;
  for (const id of team.memberIds) {
    const entry = state.roster.find((p) => p.id === id);
    if (entry !== undefined && entry.competing) count += 1;
  }
  return count;
}

function buildTeams(config: DebateConfig, competingIds: readonly string[]): DebateTeamState[] {
  if (config.mode !== "teams" || competingIds.length === 0) {
    return [];
  }

  const targetCount = Math.max(
    1,
    Math.min(config.teamCount, competingIds.length, TEAM_PRESETS.length),
  );
  const presets = TEAM_PRESETS.slice(0, targetCount);

  const teams: DebateTeamState[] = presets.map((preset, index) =>
    teamFromPreset(config, preset, index),
  );

  if (teams.length === 0) return [];

  const teamById = new Map(teams.map((t) => [t.id, t] as const));
  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  for (const participantId of competingIds) {
    const targetId = assignments[participantId];
    if (!targetId) continue;
    const team = teamById.get(targetId);
    if (!team) continue;
    if (assigned.has(participantId)) continue;
    team.memberIds.push(participantId);
    assigned.add(participantId);
  }

  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    let smallest = teams[0];
    if (!smallest) continue;
    for (const team of teams) {
      if (team.memberIds.length < smallest.memberIds.length) {
        smallest = team;
      }
    }
    smallest.memberIds.push(participantId);
    assigned.add(participantId);
  }

  return teams.filter((team) => team.memberIds.length > 0);
}

/* -------------------------------------------------------------------------- */
/* Topic pools (balanced round-robin across selected decks)                   */
/* -------------------------------------------------------------------------- */

interface LoadedPool {
  packId: string;
  title: string;
  topics: DebateTopicInternal[];
}

function toInternalTopic(item: DebateTopic): DebateTopicInternal {
  return {
    id: item.id,
    motion: item.motion,
    category: item.category,
    difficulty: item.difficulty,
    ...(item.context ? { context: item.context } : {}),
  };
}

function builtinFallbackTopics(packId?: string): DebateTopicInternal[] {
  const pack: ContentPackFull<DebateTopic> | undefined =
    (packId ? DEBATE_BUILTIN_PACKS.find((p) => p.id === packId) : undefined) ??
    DEBATE_BUILTIN_PACKS[0];
  if (!pack) return [];
  return pack.items.map(toInternalTopic);
}

function loadTopicPools(
  ctx: GameContext,
  config: DebateConfig,
): { pools: DebateTopicPoolState[]; packTitles: string[] } {
  const seenIds = new Set<string>();
  const loaded: LoadedPool[] = [];
  const titles: string[] = [];

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== DEBATE_GAME_ID) return false;
    const topics: DebateTopicInternal[] = [];
    for (const raw of pack.items) {
      const parsed = DebateTopicSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      topics.push(toInternalTopic(item));
    }
    if (topics.length === 0) return false;
    loaded.push({ packId: pack.id, title: pack.title, topics });
    if (!titles.includes(pack.title)) {
      titles.push(pack.title);
    }
    return true;
  };

  for (const packId of config.packIds) {
    addPack(ctx.packs.getPack(packId));
  }

  if (loaded.length === 0) {
    for (const meta of ctx.packs.listPacks(DEBATE_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (loaded.length === 0) {
    for (const packId of config.packIds) {
      const builtin = DEBATE_BUILTIN_PACKS.find((p) => p.id === packId);
      if (builtin && addPack(builtin)) break;
    }
  }

  if (loaded.length === 0) {
    addPack(DEBATE_BUILTIN_PACKS[0]);
  }

  let filteredPools = loaded;
  if (config.difficultyFilter !== "all") {
    let totalMatching = 0;
    for (const pool of loaded) {
      totalMatching += pool.topics.filter((t) => t.difficulty === config.difficultyFilter).length;
    }
    if (totalMatching >= 4) {
      filteredPools = loaded
        .map((pool) => ({
          ...pool,
          topics: pool.topics.filter((t) => t.difficulty === config.difficultyFilter),
        }))
        .filter((pool) => pool.topics.length > 0);
    }
  }

  const pools: DebateTopicPoolState[] = filteredPools.map((pool) => ({
    packId: pool.packId,
    title: pool.title,
    deck: shuffleArray(pool.topics, ctx.random),
    discard: [],
  }));

  return { pools, packTitles: titles };
}

function buildFallbackPool(state: DebateState, ctx: GameContext): DebateTopicPoolState | null {
  const topics = builtinFallbackTopics(state.config.packIds[0]);
  if (topics.length === 0) return null;
  const pack = DEBATE_BUILTIN_PACKS[0];
  return {
    packId: pack?.id ?? "builtin-debate-controversial",
    title: pack?.title ?? "Debate Topics",
    deck: shuffleArray(topics, ctx.random),
    discard: [],
  };
}

/** Draws the next topic in balanced round-robin order across packs. */
function drawTopicFrom(state: DebateState, ctx: GameContext): DebateTopicInternal | null {
  if (state.topicPools.length === 0) {
    const fallbackPool = buildFallbackPool(state, ctx);
    if (!fallbackPool) return null;
    state.topicPools = [fallbackPool];
  }

  const poolCount = state.topicPools.length;
  if (poolCount === 0) return null;

  // Recycle the current topic back into the pool that supplied it before
  // checking for refills, so tiny custom packs never fall back to built-ins.
  if (state.currentTopic) {
    const originPool =
      (state.currentTopicPoolId
        ? state.topicPools.find((pool) => pool.packId === state.currentTopicPoolId)
        : undefined) ?? state.topicPools[0];
    originPool?.discard.push({ ...state.currentTopic });
  }

  const refill = (pool: DebateTopicPoolState): void => {
    if (pool.deck.length === 0 && pool.discard.length > 0) {
      pool.deck = shuffleArray(pool.discard, ctx.random);
      pool.discard = [];
    }
  };

  let chosenIndex = -1;
  for (let offset = 0; offset < poolCount; offset += 1) {
    const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
    const pool = state.topicPools[idx];
    if (!pool) continue;
    refill(pool);
    if (pool.deck.length > 0) {
      chosenIndex = idx;
      break;
    }
  }

  if (chosenIndex === -1) {
    // Every deck is dry: refill all pools from their discard piles.
    for (const pool of state.topicPools) {
      if (pool.discard.length > 0) {
        pool.deck = shuffleArray([...pool.deck, ...pool.discard], ctx.random);
        pool.discard = [];
      }
    }
    for (let offset = 0; offset < poolCount; offset += 1) {
      const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
      const pool = state.topicPools[idx];
      if (pool && pool.deck.length > 0) {
        chosenIndex = idx;
        break;
      }
    }
  }

  // No built-in fallback here: custom packs must only ever draw their own motions.
  if (chosenIndex === -1) return null;

  const pool = state.topicPools[chosenIndex];
  if (!pool) return null;
  const topic = pool.deck.shift();
  if (!topic) return null;

  state.currentTopic = { ...topic };
  state.currentTopicPoolId = pool.packId;
  state.packCursor = (chosenIndex + 1) % poolCount;
  return state.currentTopic;
}

/* -------------------------------------------------------------------------- */
/* Entity helpers                                                             */
/* -------------------------------------------------------------------------- */

function getEntityIds(state: DebateState): string[] {
  if (state.config.mode === "teams") {
    return state.teams.filter((team) => team.memberIds.length > 0).map((team) => team.id);
  }
  return state.roster.filter((p) => p.competing).map((p) => p.id);
}

function resolveEntityForParticipant(state: DebateState, participantId: string): string | null {
  if (state.config.mode === "teams") {
    const team = state.teams.find((t) => t.memberIds.includes(participantId));
    return team ? team.id : null;
  }
  const entry = findRosterEntry(state, participantId);
  return entry && entry.competing ? entry.id : null;
}

function assignRoundSpokespeople(state: DebateState): void {
  const next: Record<string, string> = {};
  if (state.config.mode === "teams") {
    for (const team of state.teams) {
      const members = team.memberIds.filter((id) => {
        const entry = findRosterEntry(state, id);
        return entry !== undefined && entry.competing;
      });
      if (members.length === 0) continue;
      const chosen = members[state.roundIndex % members.length] ?? members[0];
      if (chosen) next[team.id] = chosen;
    }
  }
  state.teamSpokespeople = next;
}

function ensureTeamSpokespeople(state: DebateState): void {
  if (state.config.mode !== "teams") return;
  for (const team of state.teams) {
    const current = state.teamSpokespeople[team.id];
    if (current && team.memberIds.includes(current)) continue;
    const replacement = team.memberIds.find((id) => {
      const entry = findRosterEntry(state, id);
      return entry !== undefined && entry.competing;
    });
    if (replacement) state.teamSpokespeople[team.id] = replacement;
  }
}

function resolveSpokesperson(state: DebateState, entityId: string): string | null {
  if (state.config.mode === "solo") {
    const entry = findRosterEntry(state, entityId);
    return entry && entry.competing ? entry.id : null;
  }
  const team = findTeam(state, entityId);
  if (!team) return null;
  const designated = state.teamSpokespeople[team.id];
  if (designated && team.memberIds.includes(designated)) {
    const entry = findRosterEntry(state, designated);
    if (entry && entry.competing) return entry.id;
  }
  const fallback = team.memberIds.find((id) => {
    const entry = findRosterEntry(state, id);
    return entry !== undefined && entry.competing;
  });
  return fallback ?? null;
}

interface SpeakerInfo {
  entityId: string;
  kind: "player" | "team";
  label: string;
  speakerParticipantId: string;
  speakerNickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  teamId?: string;
  teamName?: string;
  teamColor?: string;
}

function buildSpeakerInfo(
  state: DebateState,
  entityId: string,
  speakerOverrideId?: string,
): SpeakerInfo | null {
  if (state.config.mode === "solo") {
    const entry = findRosterEntry(state, entityId);
    if (!entry) return null;
    if (!entry.competing && speakerOverrideId !== entry.id) return null;
    return {
      entityId,
      kind: "player",
      label: entry.nickname,
      speakerParticipantId: entry.id,
      speakerNickname: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
    };
  }
  const team = findTeam(state, entityId);
  if (!team) return null;
  // A completed result remembers who actually spoke; resolve that roster entry
  // directly so a mid-game GM -> moderating switch never re-credits the speech
  // to a teammate via the live spokesperson pointer.
  const overrideSpeaker = speakerOverrideId ? findRosterEntry(state, speakerOverrideId) : undefined;
  const speakerId = overrideSpeaker?.id ?? resolveSpokesperson(state, entityId);
  if (!speakerId) return null;
  const speaker = overrideSpeaker ?? findRosterEntry(state, speakerId);
  return {
    entityId: team.id,
    kind: "team",
    label: team.name,
    speakerParticipantId: speakerId,
    speakerNickname: speaker?.nickname ?? team.name,
    avatarColor: speaker?.avatarColor ?? team.colorId,
    avatarIcon: speaker?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
    teamId: team.id,
    teamName: team.name,
    teamColor: team.hex,
  };
}

function entityLabel(state: DebateState, entityId: string): string {
  if (state.config.mode === "teams") {
    return findTeam(state, entityId)?.name ?? entityId;
  }
  return findRosterEntry(state, entityId)?.nickname ?? entityId;
}

function entityIsConnected(state: DebateState, entityId: string): boolean {
  if (state.config.mode === "teams") {
    const team = findTeam(state, entityId);
    if (!team) return false;
    return team.memberIds.some((id) => findRosterEntry(state, id)?.connected === true);
  }
  return findRosterEntry(state, entityId)?.connected === true;
}

function connectedEntityIds(state: DebateState): string[] {
  return getEntityIds(state).filter((id) => entityIsConnected(state, id));
}

function allConnectedStancesLocked(state: DebateState): boolean {
  const connected = connectedEntityIds(state);
  if (connected.length === 0) return false;
  return connected.every((id) => state.stances[id] !== undefined);
}

function getSpeakingEntityMembers(state: DebateState): string[] {
  if (state.config.mode !== "teams" || !state.currentSpeakerEntityId) return [];
  const team = findTeam(state, state.currentSpeakerEntityId);
  return team ? [...team.memberIds] : [];
}

function getEligibleVoters(state: DebateState): DebateRosterEntry[] {
  const speakerParticipantId = state.currentSpeakerEntityId
    ? resolveSpokesperson(state, state.currentSpeakerEntityId)
    : null;
  const speakingTeamMembers = new Set(getSpeakingEntityMembers(state));

  return state.roster.filter((entry) => {
    if (!entry.competing || !entry.connected) return false;
    if (state.config.mode === "teams") {
      if (speakingTeamMembers.has(entry.id)) return false;
      return true;
    }
    if (entry.id === state.currentSpeakerEntityId) return false;
    if (speakerParticipantId !== null && entry.id === speakerParticipantId) return false;
    return true;
  });
}

function allEligibleVotersVoted(state: DebateState): boolean {
  const eligible = getEligibleVoters(state);
  if (eligible.length === 0) return false;
  return eligible.every((entry) => state.currentVotes[entry.id] !== undefined);
}

function computeEntityRanks(state: DebateState): Record<string, number> {
  const entries = getEntityIds(state).map((id) => ({
    id,
    score: state.entityScores[id] ?? 0,
  }));
  const ranked = rankScoreEntries(entries);
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

function syncTeamScores(state: DebateState): void {
  for (const team of state.teams) {
    team.score = state.entityScores[team.id] ?? 0;
    team.lastDelta = state.entityLastDeltas[team.id] ?? 0;
  }
}

function awardPoints(state: DebateState, result: DebateSpeakerResult): void {
  const { entityId, speakerParticipantId, pointsAwarded } = result;
  state.entityScores[entityId] = (state.entityScores[entityId] ?? 0) + pointsAwarded;
  state.entityLastDeltas[entityId] = (state.entityLastDeltas[entityId] ?? 0) + pointsAwarded;

  if (speakerParticipantId) {
    state.participantScores[speakerParticipantId] =
      (state.participantScores[speakerParticipantId] ?? 0) + pointsAwarded;
    state.participantLastDeltas[speakerParticipantId] =
      (state.participantLastDeltas[speakerParticipantId] ?? 0) + pointsAwarded;
  }

  syncTeamScores(state);
}

/* -------------------------------------------------------------------------- */
/* Phase transitions                                                          */
/* -------------------------------------------------------------------------- */

function startRound(state: DebateState, ctx: GameContext, advanceRound: boolean): void {
  if (advanceRound) {
    state.roundIndex += 1;
  }
  state.phase = "stance";
  state.paused = false;
  state.stances = {};
  state.stancePickerByEntityId = {};
  state.speakerQueue = [];
  state.speakerIndex = -1;
  state.currentSpeakerEntityId = null;
  state.currentVotes = {};
  state.roundResults = [];
  state.roundMvpEntityId = null;
  state.roundMvpPoints = 0;
  state.previousRanks = computeEntityRanks(state);
  state.entityLastDeltas = {};
  state.participantLastDeltas = {};
  assignRoundSpokespeople(state);
  drawTopicFrom(state, ctx);
  syncTeamScores(state);
}

function enterRoundSummary(state: DebateState, effects: GameEffect[]): void {
  state.phase = "round_summary";
  state.paused = false;
  state.currentSpeakerEntityId = null;
  state.currentVotes = {};

  let bestEntity: string | null = null;
  let bestPoints = 0;
  for (const result of state.roundResults) {
    if (result.pointsAwarded > bestPoints) {
      bestPoints = result.pointsAwarded;
      bestEntity = result.entityId;
    }
  }
  state.roundMvpEntityId = bestEntity;
  state.roundMvpPoints = bestPoints;

  effects.push({ type: "clear_all_timers" });
}

function defaultStances(state: DebateState, entityIds: readonly string[], random: () => number): void {
  let agreeCount = 0;
  let disagreeCount = 0;
  for (const id of entityIds) {
    const stance = state.stances[id];
    if (stance === "agree") agreeCount += 1;
    else if (stance === "disagree") disagreeCount += 1;
  }

  for (const id of entityIds) {
    if (state.stances[id] !== undefined) continue;
    let chosen: DebateStance;
    if (agreeCount < disagreeCount) {
      chosen = "agree";
    } else if (disagreeCount < agreeCount) {
      chosen = "disagree";
    } else {
      chosen = random() < 0.5 ? "agree" : "disagree";
    }
    state.stances[id] = chosen;
    if (chosen === "agree") agreeCount += 1;
    else disagreeCount += 1;
  }
}

function startSpeaking(state: DebateState, ctx: GameContext, effects: GameEffect[]): void {
  const entityIds = getEntityIds(state).filter((id) => buildSpeakerInfo(state, id) !== null);
  if (entityIds.length === 0) {
    state.speakerQueue = [];
    state.speakerIndex = -1;
    state.currentSpeakerEntityId = null;
    enterRoundSummary(state, effects);
    return;
  }

  defaultStances(state, entityIds, ctx.random);

  const agree: string[] = [];
  const disagree: string[] = [];
  for (const id of entityIds) {
    if (state.stances[id] === "disagree") disagree.push(id);
    else agree.push(id);
  }
  const shuffledAgree = shuffleArray(agree, ctx.random);
  const shuffledDisagree = shuffleArray(disagree, ctx.random);

  const queue: string[] = [];
  const maxLen = Math.max(shuffledAgree.length, shuffledDisagree.length);
  for (let i = 0; i < maxLen; i += 1) {
    const agreeId = shuffledAgree[i];
    const disagreeId = shuffledDisagree[i];
    if (agreeId) queue.push(agreeId);
    if (disagreeId) queue.push(disagreeId);
  }

  state.speakerQueue = queue;
  state.speakerIndex = 0;
  state.currentSpeakerEntityId = queue[0] ?? null;
  state.currentVotes = {};
  state.roundResults = [];
  state.paused = false;
  state.phase = "speaking";

  if (state.config.speakDurationSec > 0) {
    effects.push({
      type: "schedule_timer",
      timerId: DEBATE_SPEAKING_TIMER_ID,
      durationMs: state.config.speakDurationSec * 1000,
      label: "Speaking timer",
    });
  }
  effects.push({ type: "cue_sound", cue: "turn_start" });
}

function openJudging(state: DebateState, effects: GameEffect[]): void {
  state.phase = "judging";
  state.paused = false;
  state.currentVotes = {};

  effects.push({ type: "clear_timer", timerId: DEBATE_SPEAKING_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: DEBATE_JUDGING_TIMER_ID,
    durationMs: state.config.judgeDurationSec * 1000,
    label: "Judging timer",
  });
}

function closeJudging(state: DebateState, effects: GameEffect[]): void {
  const entityId = state.currentSpeakerEntityId;
  if (!entityId) return;
  const info = buildSpeakerInfo(state, entityId);
  if (!info) return;

  const stance = state.stances[entityId] ?? "agree";

  let validCount = 0;
  let invalidCount = 0;
  const votes: DebateVoteRecord[] = [];
  for (const [voterId, vote] of Object.entries(state.currentVotes)) {
    votes.push({ voterId, vote });
    if (vote === "valid") {
      validCount += 1;
    } else {
      invalidCount += 1;
      state.invalidVotesByParticipant[voterId] =
        (state.invalidVotesByParticipant[voterId] ?? 0) + 1;
    }
  }

  const totalVotes = validCount + invalidCount;
  const eligibleVoterCount = getEligibleVoters(state).length;
  const validPercent = totalVotes > 0 ? Math.round((validCount / totalVotes) * 100) : 0;
  const passed = totalVotes > 0 && validCount * 2 > totalVotes;
  const unanimous = totalVotes >= 2 && validCount === totalVotes;

  let pointsAwarded = 0;
  if (totalVotes > 0) {
    const base = Math.round((validCount / totalVotes) * 1000);
    const bonus = unanimous ? 200 : passed ? 100 : 0;
    pointsAwarded = base + bonus;
  }

  const result: DebateSpeakerResult = {
    entityId,
    speakerParticipantId: info.speakerParticipantId,
    kind: info.kind,
    stance,
    entityName: info.label,
    speakerName: info.speakerNickname,
    avatarColor: info.avatarColor,
    avatarIcon: info.avatarIcon,
    ...(info.teamId
      ? { teamId: info.teamId, teamName: info.teamName, teamColor: info.teamColor }
      : {}),
    validCount,
    invalidCount,
    totalVotes,
    eligibleVoterCount,
    validPercent,
    passed,
    unanimous,
    pointsAwarded,
    votes,
  };

  state.roundResults = [...state.roundResults, result];
  state.allResults = [
    ...state.allResults,
    { ...result, votes: result.votes.map((vote) => ({ ...vote })) },
  ];
  awardPoints(state, result);
  state.phase = "verdict";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: DEBATE_JUDGING_TIMER_ID });
  effects.push({ type: "cue_sound", cue: passed ? "correct" : "wrong" });
}

function advanceSpeakerOrSummary(state: DebateState, effects: GameEffect[]): void {
  let nextIndex = state.speakerIndex + 1;
  while (nextIndex < state.speakerQueue.length) {
    const candidate = state.speakerQueue[nextIndex];
    if (candidate && buildSpeakerInfo(state, candidate) !== null) break;
    nextIndex += 1;
  }

  if (nextIndex < state.speakerQueue.length) {
    const wasPaused = state.paused;
    state.speakerIndex = nextIndex;
    state.currentSpeakerEntityId = state.speakerQueue[nextIndex] ?? null;
    state.currentVotes = {};
    state.phase = "speaking";
    state.paused = wasPaused;

    effects.push({ type: "clear_timer", timerId: DEBATE_JUDGING_TIMER_ID });
    if (state.config.speakDurationSec > 0) {
      effects.push({
        type: "schedule_timer",
        timerId: DEBATE_SPEAKING_TIMER_ID,
        durationMs: state.config.speakDurationSec * 1000,
        label: "Speaking timer",
      });
    }
    if (wasPaused) {
      effects.push({ type: "pause_timer", timerId: DEBATE_SPEAKING_TIMER_ID });
    }
    effects.push({ type: "cue_sound", cue: "turn_start" });
    return;
  }

  enterRoundSummary(state, effects);
}

interface PodiumOutcome {
  podium: DebatePodiumView;
  result: GameFinalResult;
}

/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedDebateMatch(state: DebateState, participantId: string): boolean {
  if (state.playedParticipantIds.includes(participantId)) return true;
  if ((state.participantScores[participantId] ?? 0) > 0) return true;
  if ((state.entityScores[participantId] ?? 0) > 0) return true;
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return true;
  const entry = state.roster.find((p) => p.id === participantId);
  // A stale/cleared former link (or an unscored ex-member) never counts as
  // having played a recreated squad.
  return entry?.formerTeamId !== undefined && entry.formerTeamScored === true;
}

function rememberPlayedParticipant(state: DebateState, participantId: string): void {
  if (state.phase === "podium") return;
  if (!state.playedParticipantIds.includes(participantId)) {
    state.playedParticipantIds.push(participantId);
  }
}

function computePodiumOutcome(state: DebateState): PodiumOutcome {
  const competing = state.roster.filter((p) => p.competing);
  const standings: GameStandingResult[] = [];
  const highlights: Array<{ label: string; value: string }> = [];

  let winnerLabel: string;
  let summary: string;

  if (state.config.mode === "teams" && state.teams.length > 0) {
    const rankedTeams = rankScoreEntries(
      state.teams.map((team) => ({
        id: team.id,
        score: state.entityScores[team.id] ?? team.score,
        team,
      })),
    );

    for (const row of rankedTeams) {
      const memberIds = row.team.memberIds.filter((id) =>
        state.roster.some((p) => p.id === id && p.competing),
      );
      // Preserve standings for players who competed earlier then switched to moderating.
      const formerMemberIds = state.roster
        .filter(
          (p) =>
            !p.competing &&
            p.formerTeamId === row.team.id &&
            p.formerTeamScored === true,
        )
        .map((p) => p.id);
      for (const memberId of [...memberIds, ...formerMemberIds]) {
        standings.push({
          participantId: memberId,
          rawScore: row.score,
          rank: row.rank,
          teamId: row.team.id,
          teamName: row.team.name,
        });
      }
    }

    const winners = rankedTeams.filter((row) => row.rank === 1);
    const winnerNames = winners.map((row) => row.team.name);
    const topScore = winners[0]?.score ?? 0;
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "No one competed in this game.";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "No points were scored this debate.";
    } else if (winnerNames.length === 1) {
      winnerLabel = winnerNames[0] ?? "No winner";
      summary = `${winnerLabel} won with ${topScore} ${topScore === 1 ? "point" : "points"}!`;
    } else {
      winnerLabel = `${winnerNames.join(" & ")} tie`;
      summary = `${winnerNames.join(" & ")} tied at ${topScore} ${
        topScore === 1 ? "point" : "points"
      }!`;
    }
  } else {
    const rankedCandidates = state.roster.filter(
      (p) =>
        p.competing ||
        (state.entityScores[p.id] ?? state.participantScores[p.id] ?? 0) > 0,
    );
    const rankedPlayers = rankScoreEntries(
      rankedCandidates.map((p) => ({
        id: p.id,
        name: p.nickname,
        score: state.entityScores[p.id] ?? state.participantScores[p.id] ?? 0,
      })),
    );

    for (const row of rankedPlayers) {
      standings.push({
        participantId: row.id,
        rawScore: row.score,
        rank: row.rank,
      });
    }

    const winners = rankedPlayers.filter((row) => row.rank === 1);
    const winnerNames = winners.map((row) => row.name);
    const topScore = winners[0]?.score ?? 0;
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "No one competed in this game.";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "No points were scored this debate.";
    } else if (winnerNames.length === 1) {
      winnerLabel = winnerNames[0] ?? "No winner";
      summary = `${winnerLabel} took the crown with ${topScore} ${
        topScore === 1 ? "point" : "points"
      }!`;
    } else {
      winnerLabel = `${winnerNames.join(" & ")} tie`;
      summary = `${winnerNames.join(" & ")} tied at ${topScore}!`;
    }
  }

  // Most Persuasive: highest total score among competing entities.
  const candidateEntities =
    state.config.mode === "teams" && state.teams.length > 0
      ? state.teams.map((team) => ({ id: team.id, label: team.name }))
      : competing.map((p) => ({ id: p.id, label: p.nickname }));
  let topEntity: { label: string; score: number } | null = null;
  for (const candidate of candidateEntities) {
    const score = state.entityScores[candidate.id] ?? 0;
    if (score > 0 && (topEntity === null || score > topEntity.score)) {
      topEntity = { label: candidate.label, score };
    }
  }
  highlights.push({
    label: "Most Persuasive",
    value: topEntity ? `${topEntity.label} (${topEntity.score} pts)` : "No clear winner",
  });

  const unanimousCalls = state.allResults.filter((r) => r.unanimous).length;
  highlights.push({
    label: "Unanimous Mic-Drops",
    value:
      unanimousCalls === 0
        ? "No clean sweeps"
        : `${unanimousCalls} unanimous ${unanimousCalls === 1 ? "call" : "calls"}`,
  });

  let toughestCritic: { name: string; count: number } | null = null;
  for (const entry of competing) {
    const count = state.invalidVotesByParticipant[entry.id] ?? 0;
    if (count > 0 && (toughestCritic === null || count > toughestCritic.count)) {
      toughestCritic = { name: entry.nickname, count };
    }
  }
  highlights.push({
    label: "Toughest Critic",
    value: toughestCritic
      ? `${toughestCritic.name} (${toughestCritic.count} ${
          toughestCritic.count === 1 ? "veto" : "vetoes"
        })`
      : "Easy crowd",
  });

  highlights.push({
    label: "Rounds Played",
    value: String(state.roundIndex + 1),
  });

  const podium: DebatePodiumView = { winnerLabel, summary, highlights };
  const result: GameFinalResult = {
    gameId: DEBATE_GAME_ID,
    standings,
    summary,
    highlights,
  };

  return { podium, result };
}

function finishGame(state: DebateState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "podium";
  state.podium = podium;
  state.currentSpeakerEntityId = null;
  state.currentVotes = {};
  state.stances = {};
  state.speakerQueue = [];
  state.speakerIndex = -1;
  state.roundResults = [];
  state.roundMvpEntityId = null;
  state.roundMvpPoints = 0;
  state.paused = false;

  if (!state.committed) {
    state.committed = true;
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "clear_all_timers" });
  effects.push({ type: "cue_sound", cue: "fanfare" });
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: DebateConfig,
): TransitionResult<DebateState> {
  const config = normalizeConfig(configInput);
  const { pools, packTitles } = loadTopicPools(ctx, config);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const competing = getCompetingParticipants([...ctx.participants]);
  const teams = buildTeams(
    config,
    competing.map((p) => p.id),
  );

  const state: DebateState = {
    phase: "stance",
    config,
    packTitles,
    roster,
    teams,
    playedParticipantIds: competing.map((p) => p.id),
    topicPools: pools,
    packCursor: 0,
    currentTopic: null,
    currentTopicPoolId: null,
    roundIndex: 0,
    totalRounds: config.roundCount,
    stances: {},
    stancePickerByEntityId: {},
    teamSpokespeople: {},
    speakerQueue: [],
    speakerIndex: -1,
    currentSpeakerEntityId: null,
    currentVotes: {},
    roundResults: [],
    allResults: [],
    paused: false,
    entityScores: {},
    participantScores: {},
    previousRanks: {},
    entityLastDeltas: {},
    participantLastDeltas: {},
    invalidVotesByParticipant: {},
    roundMvpEntityId: null,
    roundMvpPoints: 0,
    podium: null,
    committed: false,
  };

  startRound(state, ctx, false);
  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
  action: DebateAction,
): TransitionResult<DebateState> {
  switch (action.type) {
    case "pick_stance":
      return handlePickStance(ctx, state, actor, action.stance);
    case "finish_speaking":
      return handleFinishSpeaking(state, actor);
    case "submit_verdict":
      return handleSubmitVerdict(ctx, state, actor, action.vote);
    case "gm_flip_stance":
      return handleGmFlipStance(ctx, state, actor, action.targetId);
    case "gm_next":
      return handleGmNext(ctx, state, actor, action.expectedPhase);
    case "gm_pause_toggle":
      return handleGmPauseToggle(ctx, state, actor);
    case "gm_skip_topic":
      return handleGmSkipTopic(ctx, state, actor);
    default:
      return { state, error: "Unknown debate action." };
  }
}

function handlePickStance(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
  stance: DebateStance,
): TransitionResult<DebateState> {
  if (state.phase !== "stance") {
    return { state, error: "Stances are locked once the debate begins." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing debaters can pick a stance." };
  }
  const entityId = resolveEntityForParticipant(state, actor.participantId);
  if (!entityId) {
    return { state, error: "You are not assigned to a debating side." };
  }

  const next = cloneState(state);
  const previousStance = state.stances[entityId];
  next.stances = { ...next.stances, [entityId]: stance };
  next.stancePickerByEntityId = {
    ...next.stancePickerByEntityId,
    [entityId]: actor.participantId,
  };
  const effects: GameEffect[] = [];

  if (
    next.config.mode === "teams" &&
    previousStance !== undefined &&
    previousStance !== stance
  ) {
    const team = findTeam(next, entityId);
    if (team) {
      const stanceLabel = stance === "agree" ? "Agree" : "Disagree";
      const message = `${actorEntry.nickname} switched ${team.name} to ${stanceLabel}`;
      for (const memberId of team.memberIds) {
        if (memberId === actor.participantId) continue;
        effects.push({
          type: "toast",
          message,
          level: "info",
          audience: { participantId: memberId },
        });
      }
    }
  }

  if (next.config.autoAdvanceOnAllStances && allConnectedStancesLocked(next)) {
    startSpeaking(next, ctx, effects);
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleFinishSpeaking(
  state: DebateState,
  actor: GameActor,
): TransitionResult<DebateState> {
  if (state.phase !== "speaking") {
    return { state, error: "No debate speech is in progress right now." };
  }
  if (state.paused) {
    return { state, error: "The round is paused." };
  }
  const actorEntityId = resolveEntityForParticipant(state, actor.participantId);
  const isOnActiveSide =
    actorEntityId !== null && actorEntityId === state.currentSpeakerEntityId;
  if (!isOnActiveSide && !actor.isGm) {
    return { state, error: "Only the active speaker, their team, or a GM can end the speech." };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];
  openJudging(next, effects);
  return { state: next, effects };
}

function handleSubmitVerdict(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
  vote: DebateVerdictVote,
): TransitionResult<DebateState> {
  void ctx;
  if (state.phase !== "judging") {
    return { state, error: "Voting is not open right now." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can judge arguments." };
  }
  if (!actorEntry.connected) {
    return { state, error: "Reconnect before casting your verdict." };
  }

  if (state.config.mode === "teams") {
    const speakingTeam = findTeam(state, state.currentSpeakerEntityId ?? "");
    if (speakingTeam && speakingTeam.memberIds.includes(actor.participantId)) {
      return { state, error: "You cannot judge your own team's argument." };
    }
  } else {
    const speakerId = state.currentSpeakerEntityId;
    if (
      speakerId === actor.participantId ||
      state.currentSpeakerEntityId === actor.participantId ||
      buildSpeakerInfo(state, speakerId ?? "")?.speakerParticipantId === actor.participantId
    ) {
      return { state, error: "You cannot judge your own argument." };
    }
  }

  if (state.currentVotes[actor.participantId] !== undefined) {
    return { state, error: "You already voted on this argument." };
  }

  const eligibleIds = new Set(getEligibleVoters(state).map((entry) => entry.id));
  if (!eligibleIds.has(actor.participantId)) {
    return { state, error: "You are not eligible to judge this argument." };
  }

  const next = cloneState(state);
  next.currentVotes = { ...next.currentVotes, [actor.participantId]: vote };
  const effects: GameEffect[] = [];

  if (next.config.autoAdvanceOnAllJudged && allEligibleVotersVoted(next)) {
    closeJudging(next, effects);
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleGmFlipStance(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
  targetId: string,
): TransitionResult<DebateState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can flip a stance." };
  }
  if (state.phase !== "stance" && state.phase !== "speaking") {
    return { state, error: "Stances can only be flipped before judging begins." };
  }
  if (!getEntityIds(state).includes(targetId)) {
    return { state, error: "That debater is not in this debate." };
  }
  if (state.phase === "speaking" && state.roundResults.some((r) => r.entityId === targetId)) {
    return { state, error: "That side already finished speaking this round." };
  }

  const current = state.stances[targetId];
  const nextStance: DebateStance =
    current === "agree" ? "disagree" : current === "disagree" ? "agree" : "disagree";

  const next = cloneState(state);
  next.stances = { ...next.stances, [targetId]: nextStance };
  delete next.stancePickerByEntityId[targetId];
  const effects: GameEffect[] = [{ type: "cue_sound", cue: "buzz" }];
  maybeAutoAdvanceFromStance(ctx, next, effects);
  return { state: next, effects };
}

function handleGmPauseToggle(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
): TransitionResult<DebateState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume timers." };
  }
  if (state.phase === "speaking") {
    if (state.config.speakDurationSec <= 0) {
      return { state, error: "Speaking is untimed — there is no timer to pause." };
    }
    const next = cloneState(state);
    next.paused = !next.paused;
    return {
      state: next,
      effects: [
        {
          type: next.paused ? "pause_timer" : "resume_timer",
          timerId: DEBATE_SPEAKING_TIMER_ID,
        },
      ],
    };
  }
  if (state.phase === "judging") {
    void ctx;
    const next = cloneState(state);
    next.paused = !next.paused;
    const effects: GameEffect[] = [];
    if (next.paused) {
      effects.push({ type: "pause_timer", timerId: DEBATE_JUDGING_TIMER_ID });
    } else {
      // Resuming must honour autoAdvanceOnAllJudged when every connected voter
      // already locked in their verdict while the timer was paused (R4-01).
      maybeAutoCloseJudging(next, effects);
      if (next.phase === "judging") {
        effects.push({ type: "resume_timer", timerId: DEBATE_JUDGING_TIMER_ID });
      }
    }
    return { state: next, effects };
  }
  return { state, error: "There is no active timer to pause right now." };
}

function handleGmNext(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
  expectedPhase?: DebatePhase,
): TransitionResult<DebateState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    // Stale tap or timer race — drop it quietly instead of skipping a phase.
    return { state };
  }

  switch (state.phase) {
    case "stance": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      startSpeaking(next, ctx, effects);
      return { state: next, effects };
    }
    case "speaking": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      openJudging(next, effects);
      return { state: next, effects };
    }
    case "judging": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      closeJudging(next, effects);
      return { state: next, effects };
    }
    case "verdict": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      advanceSpeakerOrSummary(next, effects);
      return { state: next, effects };
    }
    case "round_summary": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      if (next.roundIndex + 1 < next.totalRounds) {
        startRound(next, ctx, true);
        return { state: next, effects };
      }
      finishGame(next, effects);
      return { state: next, effects };
    }
    case "podium":
      return { state, error: "The game is already finished." };
    default:
      return { state, error: "Unknown game phase." };
  }
}

function handleGmSkipTopic(
  ctx: GameContext,
  state: DebateState,
  actor: GameActor,
): TransitionResult<DebateState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can skip the debate topic." };
  }
  if (state.phase !== "stance" && state.phase !== "speaking") {
    return { state, error: "Topics can only be skipped before judging begins." };
  }
  if (
    state.lastSkipTopicAt !== undefined &&
    state.lastSkipTopicPhase === state.phase &&
    ctx.now - state.lastSkipTopicAt < 300
  ) {
    return { state };
  }

  const next = cloneState(state);
  const drawn = drawTopicFrom(next, ctx);
  if (!drawn) {
    return { state, error: "No debate topics are available." };
  }
  if (next.phase === "stance") {
    next.stances = {};
    next.stancePickerByEntityId = {};
  }
  next.lastSkipTopicAt = ctx.now;
  next.lastSkipTopicPhase = next.phase;
  return {
    state: next,
    effects: [{ type: "cue_sound", cue: "skip" }],
  };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  state: DebateState,
  timerId: string,
): TransitionResult<DebateState> {
  if (timerId === DEBATE_SPEAKING_TIMER_ID) {
    if (state.phase !== "speaking" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    openJudging(next, effects);
    return { state: next, effects };
  }
  if (timerId === DEBATE_JUDGING_TIMER_ID) {
    if (state.phase !== "judging" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    closeJudging(next, effects);
    return { state: next, effects };
  }
  return { state };
}

function maybeAutoAdvanceFromStance(
  ctx: GameContext,
  next: DebateState,
  effects: GameEffect[],
): void {
  if (next.phase !== "stance") return;
  if (next.config.autoAdvanceOnAllStances && allConnectedStancesLocked(next)) {
    startSpeaking(next, ctx, effects);
  }
}

function maybeAutoCloseJudging(next: DebateState, effects: GameEffect[]): void {
  if (next.phase !== "judging") return;
  if (next.paused) return;
  if (!next.config.autoAdvanceOnAllJudged) return;
  if (!next.currentSpeakerEntityId) return;
  if (buildSpeakerInfo(next, next.currentSpeakerEntityId) === null) return;
  if (allEligibleVotersVoted(next)) {
    closeJudging(next, effects);
  }
}

function cleanupMissingSpeaker(next: DebateState, effects: GameEffect[]): void {
  if (
    (next.phase === "speaking" || next.phase === "judging") &&
    next.currentSpeakerEntityId !== null &&
    buildSpeakerInfo(next, next.currentSpeakerEntityId) === null
  ) {
    advanceSpeakerOrSummary(next, effects);
  }
}

export function handleParticipantChange(
  ctx: GameContext,
  state: DebateState,
  event: ParticipantEvent,
): TransitionResult<DebateState> {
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
        if (entry.competing && next.config.mode === "teams" && next.phase !== "podium") {
          placeCompetingParticipant(next, entry.id, undefined);
          ensureTeamSpokespeople(next);
          syncTeamScores(next);
        }
      }
      if (entry.competing) rememberPlayedParticipant(next, entry.id);
      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next };
    }

    case "reconnected":
    case "disconnected": {
      const next = cloneState(state);
      const entry = next.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state: next };
      entry.connected = event.type === "reconnected";
      const effects: GameEffect[] = [];
      if (event.type === "disconnected") {
        maybeAutoCloseJudging(next, effects);
        maybeAutoAdvanceFromStance(ctx, next, effects);
      } else if (next.phase === "stance") {
        maybeAutoAdvanceFromStance(ctx, next, effects);
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "gm_changed": {
      const next = cloneState(state);
      const entry = next.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state: next };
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
        !hasPlayedDebateMatch(state, entry.id)
          ? false
          : desiredCompeting;
      if (entry.competing) rememberPlayedParticipant(next, entry.id);
      const effects: GameEffect[] = [];

      if (wasCompeting && !entry.competing) {
        delete next.stances[entry.id];
        delete next.stancePickerByEntityId[entry.id];
        delete next.currentVotes[entry.id];
        if (next.config.mode === "teams") {
          const currentTeam = next.teams.find((team) => team.memberIds.includes(entry.id));
          for (const team of next.teams) {
            if (!team.memberIds.includes(entry.id)) continue;
            team.memberIds = team.memberIds.filter((id) => id !== entry.id);
            if (next.teamSpokespeople[team.id] === entry.id) {
              const replacement = team.memberIds.find((id) => {
                const candidate = findRosterEntry(next, id);
                return candidate !== undefined && candidate.competing;
              });
              if (replacement) next.teamSpokespeople[team.id] = replacement;
              else delete next.teamSpokespeople[team.id];
            }
          }
          if (currentTeam) {
            entry.formerTeamId = currentTeam.id;
            entry.formerTeamScored =
              (next.entityScores[currentTeam.id] ?? currentTeam.score) > 0;
          } else {
            clearFormerTeamHistory(entry);
          }
          const removedTeamIds = next.teams
            .filter(
              (team) =>
                team.memberIds.length === 0 && !isRetainedScoredTeam(next, team),
            )
            .map((team) => team.id);
          if (removedTeamIds.length > 0) {
            const removedSet = new Set(removedTeamIds);
            next.teams = next.teams.filter((team) => !removedSet.has(team.id));
            for (const id of removedTeamIds) {
              delete next.stances[id];
              delete next.stancePickerByEntityId[id];
              delete next.teamSpokespeople[id];
            }
          }
        }
        cleanupMissingSpeaker(next, effects);
        maybeAutoAdvanceFromStance(ctx, next, effects);
        maybeAutoCloseJudging(next, effects);
      } else if (!wasCompeting && entry.competing) {
        const formerTeamId = entry.formerTeamId;
        clearFormerTeamHistory(entry);
        if (
          next.config.mode === "teams" &&
          (next.phase !== "podium" || hasPlayedDebateMatch(state, entry.id))
        ) {
          placeCompetingParticipant(next, entry.id, formerTeamId, true);
          ensureTeamSpokespeople(next);
          syncTeamScores(next);
        }
        maybeAutoAdvanceFromStance(ctx, next, effects);
      }

      void wasCompeting;
      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      const next = cloneState(state);
      const participantId = event.participantId;
      const speakingTeam = findTeam(next, next.currentSpeakerEntityId ?? "");
      const wasOnSpeakingTeam =
        next.config.mode === "teams" &&
        speakingTeam !== undefined &&
        speakingTeam.memberIds.includes(participantId);

      next.roster = next.roster.filter((p) => p.id !== participantId);
      delete next.currentVotes[participantId];

      if (next.config.mode === "solo") {
        delete next.stances[participantId];
        delete next.stancePickerByEntityId[participantId];
      } else {
        for (const team of next.teams) {
          if (!team.memberIds.includes(participantId)) continue;
          team.memberIds = team.memberIds.filter((id) => id !== participantId);
          if (next.teamSpokespeople[team.id] === participantId) {
            const replacement = team.memberIds.find((id) => {
              const candidate = findRosterEntry(next, id);
              return candidate !== undefined && candidate.competing;
            });
            if (replacement) next.teamSpokespeople[team.id] = replacement;
            else delete next.teamSpokespeople[team.id];
          }
        }
        const removedTeamIds = next.teams
          .filter(
            (team) => team.memberIds.length === 0 && !isRetainedScoredTeam(next, team),
          )
          .map((team) => team.id);
        if (removedTeamIds.length > 0) {
          const removedSet = new Set(removedTeamIds);
          next.teams = next.teams.filter((team) => !removedSet.has(team.id));
          for (const id of removedTeamIds) {
            delete next.stances[id];
            delete next.stancePickerByEntityId[id];
            delete next.teamSpokespeople[id];
          }
        }
      }

      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }

      const effects: GameEffect[] = [];
      void wasOnSpeakingTeam;
      cleanupMissingSpeaker(next, effects);
      maybeAutoAdvanceFromStance(ctx, next, effects);
      maybeAutoCloseJudging(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret stance & vote isolation)                         */
/* -------------------------------------------------------------------------- */

function projectTopic(topic: DebateTopicInternal | null): DebateTopicPublic | null {
  if (!topic) return null;
  return {
    id: topic.id,
    motion: topic.motion,
    category: topic.category,
    difficulty: topic.difficulty,
    ...(topic.context ? { context: topic.context } : {}),
  };
}

function projectVoterRecord(state: DebateState, record: DebateVoteRecord): DebateVoterRecord | null {
  const entry = findRosterEntry(state, record.voterId);
  if (!entry) return null;
  let teamId: string | undefined;
  let teamName: string | undefined;
  let teamColor: string | undefined;
  if (state.config.mode === "teams") {
    const team = state.teams.find((t) => t.memberIds.includes(entry.id));
    if (team) {
      teamId = team.id;
      teamName = team.name;
      teamColor = team.hex;
    }
  }
  return {
    voterId: entry.id,
    voterNickname: entry.nickname,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
    vote: record.vote,
    ...(teamId ? { teamId, teamName, teamColor } : {}),
  };
}

function projectVerdict(state: DebateState, result: DebateSpeakerResult): DebateVerdictPublic {
  const live = buildSpeakerInfo(state, result.entityId, result.speakerParticipantId);
  const liveMatches = live !== null && live.speakerParticipantId === result.speakerParticipantId;
  const base = liveMatches
    ? {
        entityId: live.entityId,
        kind: live.kind,
        label: live.label,
        speakerNickname: live.speakerNickname,
        avatarColor: live.avatarColor,
        avatarIcon: live.avatarIcon,
        ...(live.teamId
          ? { teamId: live.teamId, teamName: live.teamName, teamColor: live.teamColor }
          : {}),
      }
    : {
        entityId: result.entityId,
        kind: result.kind,
        label: result.entityName,
        speakerNickname: result.speakerName,
        avatarColor: result.avatarColor,
        avatarIcon: result.avatarIcon,
        ...(result.teamId
          ? { teamId: result.teamId, teamName: result.teamName, teamColor: result.teamColor }
          : {}),
      };
  const voters: DebateVoterRecord[] = [];
  for (const voteRecord of result.votes) {
    const projected = projectVoterRecord(state, voteRecord);
    if (projected) voters.push(projected);
  }
  return {
    entityId: result.entityId,
    kind: base.kind,
    label: base.label,
    speakerParticipantId: result.speakerParticipantId,
    speakerNickname: base.speakerNickname,
    avatarColor: base.avatarColor,
    avatarIcon: base.avatarIcon,
    ...(base.teamId
      ? { teamId: base.teamId, teamName: base.teamName, teamColor: base.teamColor }
      : {}),
    stance: result.stance,
    validCount: result.validCount,
    invalidCount: result.invalidCount,
    totalVotes: result.totalVotes,
    eligibleVoterCount: result.eligibleVoterCount,
    validPercent: result.validPercent,
    passed: result.passed,
    unanimous: result.unanimous,
    pointsAwarded: result.pointsAwarded,
    voters,
  };
}

function projectEntities(
  state: DebateState,
  viewer: StateViewer,
  myEntityId: string | null,
  moderating: boolean,
): DebateEntitySummary[] {
  const entities: DebateEntitySummary[] = [];
  const entityIds = getEntityIds(state);

  for (const entityId of entityIds) {
    if (state.config.mode === "teams") {
      const team = findTeam(state, entityId);
      if (!team) continue;
      const spokespersonId = resolveSpokesperson(state, team.id);
      const spokesperson = spokespersonId ? findRosterEntry(state, spokespersonId) : undefined;
      let stance: DebateStance | null = null;
      if (state.phase === "stance") {
        if (moderating) stance = state.stances[entityId] ?? null;
        else if (myEntityId === entityId) stance = state.stances[entityId] ?? null;
      } else if (state.phase !== "podium") {
        stance = state.stances[entityId] ?? null;
      }
      let stanceLockedById: string | null = null;
      let stanceLockedByName: string | null = null;
      if (stance !== null) {
        const pickerId = state.stancePickerByEntityId[team.id];
        const picker = pickerId ? findRosterEntry(state, pickerId) : undefined;
        if (picker) {
          stanceLockedById = picker.id;
          stanceLockedByName = picker.nickname;
        }
      }
      entities.push({
        entityId: team.id,
        kind: "team",
        label: team.name,
        avatarColor: team.colorId,
        avatarIcon: spokesperson?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.hex,
        memberIds: [...team.memberIds],
        spokespersonId,
        spokespersonName: spokesperson?.nickname ?? null,
        score: state.entityScores[team.id] ?? team.score,
        lastDelta: state.entityLastDeltas[team.id] ?? 0,
        stance,
        stanceLockedById,
        stanceLockedByName,
      });
    } else {
      const entry = findRosterEntry(state, entityId);
      if (!entry || !entry.competing) continue;
      let stance: DebateStance | null = null;
      if (state.phase === "stance") {
        if (moderating) stance = state.stances[entityId] ?? null;
        else if (myEntityId === entityId) stance = state.stances[entityId] ?? null;
      } else if (state.phase !== "podium") {
        stance = state.stances[entityId] ?? null;
      }
      entities.push({
        entityId: entry.id,
        kind: "player",
        label: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        spokespersonId: null,
        spokespersonName: null,
        score: state.entityScores[entry.id] ?? state.participantScores[entry.id] ?? 0,
        lastDelta: state.entityLastDeltas[entry.id] ?? 0,
        stance,
        stanceLockedById: null,
        stanceLockedByName: null,
      });
    }
  }

  void viewer;
  return entities;
}

function buildSpeakerQueue(state: DebateState): DebateQueueEntry[] {
  if (
    state.phase !== "speaking" &&
    state.phase !== "judging" &&
    state.phase !== "verdict" &&
    state.phase !== "round_summary"
  ) {
    return [];
  }

  const queue: DebateQueueEntry[] = [];
  state.speakerQueue.forEach((entityId, index) => {
    const info = buildSpeakerInfo(state, entityId);
    if (!info) return;
    const stance = state.stances[entityId] ?? "agree";
    let status: DebateQueueEntry["status"] = "pending";
    if (state.phase === "round_summary") {
      status = "judged";
    } else if (state.phase === "verdict") {
      status = index <= state.speakerIndex ? "judged" : "pending";
    } else if (state.phase === "speaking" || state.phase === "judging") {
      if (index < state.speakerIndex) status = "judged";
      else if (index === state.speakerIndex) status = "speaking";
      else status = "pending";
    }
    queue.push({
      entityId: info.entityId,
      kind: info.kind,
      label: info.label,
      stance,
      speakerParticipantId: info.speakerParticipantId,
      speakerNickname: info.speakerNickname,
      avatarColor: info.avatarColor,
      avatarIcon: info.avatarIcon,
      ...(info.teamId
        ? { teamId: info.teamId, teamName: info.teamName, teamColor: info.teamColor }
        : {}),
      status,
    });
  });
  return queue;
}

function computeRoomSplitFromResults(results: readonly DebateSpeakerResult[]): DebateRoomSplit | null {
  if (results.length === 0) return null;
  let agreeCount = 0;
  let disagreeCount = 0;
  for (const result of results) {
    if (result.stance === "agree") agreeCount += 1;
    else disagreeCount += 1;
  }
  const total = agreeCount + disagreeCount;
  return {
    agreeCount,
    disagreeCount,
    total,
    agreePercent: total > 0 ? Math.round((agreeCount / total) * 100) : 0,
  };
}

export function projectState(state: DebateState, viewer: StateViewer): DebateView {
  const isParticipant = viewer.kind === "participant";
  const moderating = isModeratingGm(viewer);
  const anyGm = isAnyGm(viewer);
  const viewerEntry = isParticipant ? findRosterEntry(state, viewer.participantId) : undefined;
  const isCompeting = isParticipant
    ? viewerEntry
      ? viewerEntry.competing
      : isCompetingParticipant({ isGm: viewer.isGm, gmMode: viewer.gmMode })
    : false;

  const myEntityId =
    isParticipant && isCompeting
      ? resolveEntityForParticipant(state, viewer.participantId)
      : null;
  const myStance = myEntityId ? (state.stances[myEntityId] ?? null) : null;

  const entities = projectEntities(state, viewer, myEntityId, moderating);
  const entityIds = entities.map((entity) => entity.entityId);

  const lockedEntityIds = entityIds.filter((id) => state.stances[id] !== undefined);
  const allStancesLocked =
    entityIds.length > 0 && lockedEntityIds.length === entityIds.length;

  const moderatorStances: DebateStancePickPublic[] | null =
    moderating && state.phase === "stance"
      ? entities.map((entity) => ({
          entityId: entity.entityId,
          label: entity.label,
          avatarColor: entity.avatarColor,
          avatarIcon: entity.avatarIcon,
          ...(entity.teamId
            ? { teamId: entity.teamId, teamName: entity.teamName, teamColor: entity.teamColor }
            : {}),
          stance: state.stances[entity.entityId] ?? null,
        }))
      : null;

  const teams: DebateTeamPublic[] =
    state.config.mode === "teams"
      ? state.teams.map((team) => {
          const spokespersonId = resolveSpokesperson(state, team.id);
          const spokesperson = spokespersonId ? findRosterEntry(state, spokespersonId) : undefined;
          return {
            id: team.id,
            name: team.name,
            colorId: team.colorId,
            hex: team.hex,
            memberIds: [...team.memberIds],
            score: state.entityScores[team.id] ?? team.score,
            lastDelta: state.entityLastDeltas[team.id] ?? 0,
            spokespersonId,
            spokespersonName: spokesperson?.nickname ?? null,
          };
        })
      : [];

  const speakerQueue = buildSpeakerQueue(state);

  // Projected queue omits removed entities; keep currentSpeakerIndex aligned
  // with that filtered array instead of the raw internal queue index.
  const projectedSpeakerIndex = (() => {
    if (state.currentSpeakerEntityId !== null) {
      const idx = speakerQueue.findIndex(
        (entry) => entry.entityId === state.currentSpeakerEntityId,
      );
      if (idx >= 0) return idx;
    }
    return Math.max(0, Math.min(state.speakerIndex, Math.max(0, speakerQueue.length - 1)));
  })();

  const hasNextSpeaker =
    state.phase === "verdict" && speakerQueue.some((entry) => entry.status === "pending");

  const currentSpeakerEntry =
    state.currentSpeakerEntityId !== null
      ? (speakerQueue.find((entry) => entry.entityId === state.currentSpeakerEntityId) ?? null)
      : null;

  const currentSpeakerVisible =
    (state.phase === "speaking" || state.phase === "judging" || state.phase === "verdict") &&
    currentSpeakerEntry !== null;

  const currentSpeaker = currentSpeakerVisible ? currentSpeakerEntry : null;

  const isOnActiveSide =
    isParticipant &&
    isCompeting &&
    state.currentSpeakerEntityId !== null &&
    myEntityId !== null &&
    myEntityId === state.currentSpeakerEntityId;
  const isCurrentSpeaker =
    isParticipant &&
    isCompeting &&
    currentSpeaker !== null &&
    viewer.participantId === currentSpeaker.speakerParticipantId;

  const canFinishSpeaking =
    state.phase === "speaking" && !state.paused && (anyGm || isOnActiveSide);

  const eligibleVoters = state.phase === "judging" ? getEligibleVoters(state) : [];
  const eligibleVoterIds = eligibleVoters.map((entry) => entry.id);
  const votedParticipantIds =
    state.phase === "judging" ? Object.keys(state.currentVotes) : [];
  const myVote =
    isParticipant && state.phase === "judging"
      ? (state.currentVotes[viewer.participantId] ?? null)
      : null;
  const canVote =
    state.phase === "judging" &&
    !state.paused &&
    isParticipant &&
    eligibleVoterIds.includes(viewer.participantId) &&
    state.currentVotes[viewer.participantId] === undefined;

  const moderatorTally: DebateModeratorTally | null =
    moderating && state.phase === "judging"
      ? (() => {
          let validVotes = 0;
          let invalidVotes = 0;
          const votes: DebateModeratorVoteEntry[] = [];
          for (const [voterId, vote] of Object.entries(state.currentVotes)) {
            const entry = findRosterEntry(state, voterId);
            if (!entry) continue;
            if (vote === "valid") validVotes += 1;
            else invalidVotes += 1;
            const team =
              state.config.mode === "teams"
                ? state.teams.find((t) => t.memberIds.includes(voterId))
                : undefined;
            votes.push({
              voterId: entry.id,
              voterNickname: entry.nickname,
              vote,
              ...(team ? { teamId: team.id, teamName: team.name } : {}),
            });
          }
          return {
            validCount: validVotes,
            invalidCount: invalidVotes,
            totalVotes: validVotes + invalidVotes,
            votes,
          };
        })()
      : null;

  const roundResultsPublic =
    state.phase === "verdict" || state.phase === "round_summary"
      ? state.roundResults.map((result) => projectVerdict(state, result))
      : [];

  // Pin the verdict to the just-finalized result (never regress to an earlier
  // speaker or null if that speaker/team was removed mid-verdict).
  const pinnedVerdictResult = state.roundResults[state.roundResults.length - 1] ?? null;
  const verdict =
    state.phase === "verdict" && pinnedVerdictResult !== null
      ? projectVerdict(state, pinnedVerdictResult)
      : null;

  let roomSplit: DebateRoomSplit | null = null;
  if (state.phase === "verdict") {
    roomSplit = computeRoomSplitFromResults(state.roundResults);
  } else if (state.phase === "round_summary") {
    roomSplit = computeRoomSplitFromResults(state.roundResults);
  } else if (state.phase === "podium") {
    roomSplit = computeRoomSplitFromResults(state.allResults);
  }

  let roundMvp: DebateRoundMvp | null = null;
  if (state.phase === "round_summary" && state.roundMvpEntityId) {
    const entityId = state.roundMvpEntityId;
    const mvpResult =
      state.roundResults.find(
        (result) => result.entityId === entityId && result.pointsAwarded === state.roundMvpPoints,
      ) ?? state.roundResults.find((result) => result.entityId === entityId);
    const info = buildSpeakerInfo(state, entityId, mvpResult?.speakerParticipantId);
    if (
      mvpResult &&
      (!info || info.speakerParticipantId !== mvpResult.speakerParticipantId)
    ) {
      roundMvp = {
        entityId,
        label: mvpResult.entityName,
        speakerNickname: mvpResult.speakerName,
        points: state.roundMvpPoints,
      };
    } else if (info) {
      roundMvp = {
        entityId,
        label: info.label,
        speakerNickname: info.speakerNickname,
        points: state.roundMvpPoints,
      };
    }
  }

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
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    paused: state.paused,
    topic: state.phase === "podium" ? null : projectTopic(state.currentTopic),
    entities,
    teams,
    myEntityId,
    myStance,
    isCompeting,
    isOnActiveSide,
    isCurrentSpeaker,
    canFinishSpeaking,
    canVote,
    myVote,
    lockedEntityIds,
    lockedCount: lockedEntityIds.length,
    totalEntities: entityIds.length,
    allStancesLocked,
    moderatorStances,
    speakerQueue,
    currentSpeakerIndex: projectedSpeakerIndex,
    currentSpeaker,
    hasNextSpeaker,
    eligibleVoterIds,
    eligibleVoterCount: eligibleVoterIds.length,
    votedParticipantIds,
    votedCount: votedParticipantIds.length,
    moderatorTally,
    verdict,
    roundResults: roundResultsPublic,
    roomSplit,
    roundMvp,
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
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: DebateState): LeaderboardSnapshot {
  if (state.config.mode === "teams") {
    const rankedTeams = rankScoreEntries(
      state.teams.map((team) => ({
        id: team.id,
        label: team.name,
        score: state.entityScores[team.id] ?? team.score,
        delta: state.entityLastDeltas[team.id] ?? team.lastDelta ?? 0,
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

    const rankedPlayers = rankScoreEntries(
      state.roster
        .filter((p) => p.competing || (state.participantScores[p.id] ?? 0) > 0)
        .map((p) => ({
          id: p.id,
          label: p.nickname,
          avatarColor: p.avatarColor,
          avatarIcon: p.avatarIcon,
          score: state.participantScores[p.id] ?? 0,
          delta: state.participantLastDeltas[p.id] ?? 0,
        })),
    );

    const secondaryEntries: LeaderboardEntry[] = rankedPlayers.map((row) => ({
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
      unit: "pts",
      mode: "team",
      entries,
      secondaryTitle: "Top Debaters",
      secondaryEntries,
    };
  }

  const rankedPlayers = rankScoreEntries(
    state.roster
      .filter(
        (p) => p.competing || (state.entityScores[p.id] ?? state.participantScores[p.id] ?? 0) > 0,
      )
      .map((p) => ({
        id: p.id,
        label: p.nickname,
        avatarColor: p.avatarColor,
        avatarIcon: p.avatarIcon,
        score: state.entityScores[p.id] ?? state.participantScores[p.id] ?? 0,
        delta: state.entityLastDeltas[p.id] ?? 0,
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

export function isFinished(state: DebateState): boolean {
  return state.phase === "podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const debateServerModule: ServerGameModule<
  DebateConfig,
  DebateState,
  DebateAction,
  DebateView
> = defineServerGameModule({
  manifest: DEBATE_MANIFEST,
  configSchema: DebateConfigSchema as unknown as z.ZodType<DebateConfig>,
  defaultConfig: DEFAULT_DEBATE_CONFIG,
  actionSchema: DebateActionSchema,
  createInitialState,
  handleAction: (ctx, state, actor, action) => handleAction(ctx, state, actor, action),
  handleTimer: (ctx, state, timerId) => {
    void ctx;
    return handleTimer(state, timerId);
  },
  handleParticipantChange: (ctx, state, event) => handleParticipantChange(ctx, state, event),
  projectState: (state, viewer) => projectState(state, viewer),
  getLeaderboard: (state) => getLeaderboard(state),
  isFinished: (state) => isFinished(state),
});
