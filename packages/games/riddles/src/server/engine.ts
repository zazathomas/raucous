import {
  RiddleItemSchema,
  TEAM_PRESETS,
  type AvatarColorId,
  type ContentPackFull,
  type Difficulty,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type RiddleItem,
} from "@raucous/shared";
import {
  defineServerGameModule,
  isCompetingParticipant,
  isModeratingGm,
  rankScoreEntries,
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
  RIDDLES_DEFAULT_CONFIG,
  RIDDLES_GAME_ID,
  RIDDLES_MANIFEST,
  RIDDLES_MODE_LABELS,
  RiddlesActionSchema,
  RiddlesConfigSchema,
  computeRiddlePoints,
  matchRiddleAnswer,
  normalizeRiddleText,
  synthesizeRiddleHint,
  type RiddlePointsBreakdown,
  type RiddlesAction,
  type RiddlesAttemptView,
  type RiddlesAwardView,
  type RiddlesCardView,
  type RiddlesConfig,
  type RiddlesModeratorSecret,
  type RiddlesOutcome,
  type RiddlesParticipantSummary,
  type RiddlesPhase,
  type RiddlesPlayerView,
  type RiddlesRevealView,
  type RiddlesStageView,
  type RiddlesTeamView,
  type RiddlesTurnHolderView,
} from "../shared";
import { RIDDLES_BUILTIN_PACKS } from "./packs";

export const RIDDLES_TIMER_ID = "riddle";
export const FFA_MAX_GUESSES = 12;

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface RiddleRecord {
  id: string;
  riddle: string;
  answer: string;
  aliases: string[];
  hint: string;
  explanation: string | null;
  category: string;
  difficulty: Difficulty;
}

export interface RiddlesAttempt {
  id: string;
  participantId: string;
  participantName: string;
  teamIndex: number | null;
  guess: string;
  kind: "wrong" | "pass" | "timeout" | "correct" | "override";
  isSteal: boolean;
  submittedAt: number;
}

export interface RiddlesPlayerRecord {
  participantId: string;
  score: number;
  solves: number;
  steals: number;
  streak: number;
  bestStreak: number;
}

export interface RiddlesTeamRecord {
  index: number;
  id: string;
  name: string;
  colorId: AvatarColorId;
  color: string;
  memberIds: string[];
  score: number;
  solves: number;
  steals: number;
  streak: number;
}

export interface RiddlesRevealState {
  outcome: RiddlesOutcome;
  winnerParticipantId: string | null;
  winnerTeamIndex: number | null;
  winningGuess: string | null;
  pointsAwarded: number;
  breakdown: RiddlePointsBreakdown | null;
  isSteal: boolean;
  hintUsed: boolean;
  overriddenByGm: boolean;
}

export interface RiddlesState {
  phase: RiddlesPhase;
  config: RiddlesConfig;
  packTitles: string[];
  riddles: RiddleRecord[];
  riddleIndex: number;
  totalRiddles: number;
  paused: boolean;
  pausedAt: number | null;
  timerStartedAt: number | null;
  timerEndsAt: number | null;
  timerTotalSeconds: number | null;
  remainingMsWhenPaused: number | null;
  hintRevealed: boolean;
  baseTurnIndex: number;
  activeParticipantId: string | null;
  activeTeamIndex: number | null;
  isSteal: boolean;
  stealStep: number;
  triedParticipantIds: string[];
  triedTeamIndices: number[];
  attempts: RiddlesAttempt[];
  attemptSeq: number;
  reveal: RiddlesRevealState | null;
  /** Participants who were moderating GMs at some point during the active riddle. */
  riddleModeratedByIds: string[];
  players: Record<string, RiddlesPlayerRecord>;
  teams: RiddlesTeamRecord[];
  roster: Record<string, GameParticipant>;
  previousRanks: Record<string, number>;
  awards: RiddlesAwardView[];
  summaryText: string | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Config normalization (handles Room Teams string team IDs)                  */
/* -------------------------------------------------------------------------- */

/** Zero-width format characters render blank but slip past trim/length checks (P3-7). */
const ZERO_WIDTH_CHARS = /[\u200B-\u200D\u2060\uFEFF]/g;

function stripZeroWidth(value: string): string {
  return value.replace(ZERO_WIDTH_CHARS, "");
}

function resolveTeamIndexRef(ref: unknown, rawTeamNames?: unknown): number | null {
  if (typeof ref === "number" && Number.isInteger(ref) && ref >= 0 && ref < TEAM_PRESETS.length) {
    return ref;
  }
  if (typeof ref === "string") {
    const trimmed = ref.trim();
    if (!trimmed) return null;
    const teamMatch = /^team-(\d+)$/i.exec(trimmed);
    if (teamMatch) {
      const index = Number(teamMatch[1]) - 1;
      if (index >= 0 && index < TEAM_PRESETS.length) return index;
    }
    const presetIdx = TEAM_PRESETS.findIndex((preset) => preset.id === trimmed);
    if (presetIdx >= 0) return presetIdx;
    const lower = trimmed.toLowerCase();
    const presetNameIdx = TEAM_PRESETS.findIndex((preset) => preset.name.toLowerCase() === lower);
    if (presetNameIdx >= 0) return presetNameIdx;
    if (Array.isArray(rawTeamNames)) {
      const nameIdx = rawTeamNames.findIndex(
        (name) => typeof name === "string" && name.trim().toLowerCase() === lower,
      );
      if (nameIdx >= 0 && nameIdx < TEAM_PRESETS.length) return nameIdx;
    }
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (parsed >= 0 && parsed < TEAM_PRESETS.length) return parsed;
    }
  }
  return null;
}

function parseRiddlesConfig(raw: unknown): RiddlesConfig {
  if (!raw || typeof raw !== "object") return RiddlesConfigSchema.parse({});
  const record = raw as Record<string, unknown>;
  const sanitized: Record<string, unknown> = { ...record };
  if (
    record.teamAssignments &&
    typeof record.teamAssignments === "object" &&
    !Array.isArray(record.teamAssignments)
  ) {
    const assignments: Record<string, number> = {};
    for (const [participantId, ref] of Object.entries(
      record.teamAssignments as Record<string, unknown>,
    )) {
      const index = resolveTeamIndexRef(ref, record.teamNames);
      if (index !== null) assignments[participantId] = index;
    }
    sanitized.teamAssignments = assignments;
  }
  const parsed = RiddlesConfigSchema.safeParse(sanitized);
  if (parsed.success) return parsed.data;
  const fallback = RiddlesConfigSchema.safeParse({ ...sanitized, teamAssignments: undefined });
  if (fallback.success) return fallback.data;
  return RiddlesConfigSchema.parse({});
}

/* -------------------------------------------------------------------------- */
/* Pack loading                                                               */
/* -------------------------------------------------------------------------- */

function collectPackRecords(packs: readonly ContentPackFull[]): RiddleRecord[] {
  const records: RiddleRecord[] = [];
  const seenIds = new Set<string>();
  const seenAnswers = new Set<string>();
  for (const pack of packs) {
    for (const raw of pack.items) {
      const parsed = RiddleItemSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item: RiddleItem = parsed.data;
      if (seenIds.has(item.id)) continue;
      const answerKey = normalizeRiddleText(item.answer);
      if (!answerKey || seenAnswers.has(answerKey)) continue;
      seenIds.add(item.id);
      seenAnswers.add(answerKey);
      records.push({
        id: item.id,
        riddle: item.riddle,
        answer: item.answer,
        aliases: [...item.aliases],
        hint: synthesizeRiddleHint(item.answer, item.hint),
        explanation: item.explanation ?? null,
        category: item.category,
        difficulty: item.difficulty,
      });
    }
  }
  return records;
}

function loadRiddles(
  ctx: GameContext,
  config: RiddlesConfig,
): { riddles: RiddleRecord[]; packTitles: string[]; usedFallback: boolean } {
  const resolvedPacks: ContentPackFull[] = [];
  const seenPacks = new Set<string>();
  let resolvedRequestedCount = 0;
  const addPack = (pack: ContentPackFull | null | undefined): void => {
    if (!pack || seenPacks.has(pack.id)) return;
    if (pack.gameId && pack.gameId !== RIDDLES_GAME_ID) return;
    seenPacks.add(pack.id);
    resolvedPacks.push(pack);
  };

  if (config.packIds.length > 0) {
    for (const packId of config.packIds) {
      if (seenPacks.has(packId)) continue;
      const before = resolvedPacks.length;
      const fromProvider = ctx.packs.getPack(packId);
      addPack(fromProvider);
      if (!seenPacks.has(packId)) {
        addPack(RIDDLES_BUILTIN_PACKS.find((pack) => pack.id === packId));
      }
      if (resolvedPacks.length > before) resolvedRequestedCount += 1;
    }
  }
  const usedFallback =
    config.packIds.length > 0 && resolvedRequestedCount === 0;
  if (resolvedPacks.length === 0) {
    for (const pack of RIDDLES_BUILTIN_PACKS) addPack(pack);
  }

  const packTitles = resolvedPacks.map((pack) => pack.title);
  let records = collectPackRecords(resolvedPacks);
  if (records.length === 0) {
    for (const pack of RIDDLES_BUILTIN_PACKS) {
      if (!seenPacks.has(pack.id)) addPack(pack);
    }
    records = collectPackRecords(resolvedPacks);
  }
  if (records.length === 0) {
    records = collectPackRecords(RIDDLES_BUILTIN_PACKS);
  }

  const filtered =
    config.difficulty === "all"
      ? records
      : records.filter((record) => record.difficulty === config.difficulty);
  const pool = filtered.length > 0 ? filtered : records;
  const shuffled = shuffleArray(pool, ctx.random);
  const target = Math.max(1, config.riddleCount);
  return { riddles: shuffled.slice(0, target), packTitles, usedFallback };
}

/* -------------------------------------------------------------------------- */
/* Roster, player & team helpers                                              */
/* -------------------------------------------------------------------------- */

function buildRoster(participants: readonly GameParticipant[]): Record<string, GameParticipant> {
  const roster: Record<string, GameParticipant> = {};
  for (const participant of participants) {
    roster[participant.id] = { ...participant };
  }
  return roster;
}

function competingIdsFromRoster(roster: Record<string, GameParticipant>): string[] {
  return Object.values(roster)
    .filter((participant) => isCompetingParticipant(participant))
    .map((participant) => participant.id);
}

function createEmptyPlayer(participantId: string): RiddlesPlayerRecord {
  return {
    participantId,
    score: 0,
    solves: 0,
    steals: 0,
    streak: 0,
    bestStreak: 0,
  };
}

function buildTeams(config: RiddlesConfig, competingIds: readonly string[]): RiddlesTeamRecord[] {
  if (config.mode !== "teams") return [];
  const targetCount = Math.max(2, Math.min(config.teamCount ?? 2, TEAM_PRESETS.length));
  const teams: RiddlesTeamRecord[] = TEAM_PRESETS.slice(0, targetCount).map((preset, index) => {
    const customName = config.teamNames?.[index]?.trim();
    return {
      index,
      id: preset.id,
      name: customName && customName.length > 0 ? customName : preset.name,
      colorId: preset.colorId as AvatarColorId,
      color: preset.hex,
      memberIds: [],
      score: 0,
      solves: 0,
      steals: 0,
      streak: 0,
    };
  });
  if (teams.length === 0) return [];

  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();
  for (const participantId of competingIds) {
    const index = assignments[participantId];
    if (typeof index === "number" && index >= 0 && index < teams.length) {
      teams[index]?.memberIds.push(participantId);
      assigned.add(participantId);
    }
  }
  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    let smallest = teams[0];
    if (!smallest) continue;
    for (const team of teams) {
      if (team.memberIds.length < smallest.memberIds.length) smallest = team;
    }
    smallest.memberIds.push(participantId);
    assigned.add(participantId);
  }
  return teams;
}

/** Drop stale rank history for team ids that were just freshly created. */
function withoutTeamHistory<T>(
  map: Record<string, T>,
  teamIds: readonly string[],
): Record<string, T> {
  if (teamIds.length === 0) return map;
  let changed = false;
  for (const id of teamIds) {
    if (map[id] !== undefined) {
      changed = true;
      break;
    }
  }
  if (!changed) return map;
  const next = { ...map };
  for (const id of teamIds) delete next[id];
  return next;
}

function teamCompetingMemberCount(
  team: RiddlesTeamRecord,
  roster: Record<string, GameParticipant>,
): number {
  let count = 0;
  for (const id of team.memberIds) {
    const participant = roster[id];
    if (participant !== undefined && isCompetingParticipant(participant)) count += 1;
  }
  return count;
}

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshTeam(
  teams: readonly RiddlesTeamRecord[],
  config: RiddlesConfig,
): RiddlesTeamRecord | null {
  const usedIds = new Set(teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let preset: (typeof TEAM_PRESETS)[number] | undefined;
  let id: string;
  let nameIndex: number;
  if (presetIndex >= 0) {
    preset = TEAM_PRESETS[presetIndex];
    if (!preset) return null;
    id = preset.id;
    nameIndex = presetIndex;
  } else {
    const fallback = TEAM_PRESETS[0];
    if (!fallback) return null;
    let suffix = teams.length + 1;
    id = `squad-${suffix}`;
    while (usedIds.has(id)) {
      suffix += 1;
      id = `squad-${suffix}`;
    }
    preset = fallback;
    nameIndex = 0;
  }
  const customName = config.teamNames?.[nameIndex]?.trim();
  const baseName = customName && customName.length > 0 ? customName : preset.name;
  return {
    index: teams.length,
    id,
    name: presetIndex >= 0 ? baseName : `${preset.name} ${id.replace(/^squad-/, "")}`,
    colorId: preset.colorId as AvatarColorId,
    color: preset.hex,
    memberIds: [],
    score: 0,
    solves: 0,
    steals: 0,
    streak: 0,
  };
}

function addParticipantToTeams(
  teams: RiddlesTeamRecord[],
  participantId: string,
  config: RiddlesConfig,
  roster: Record<string, GameParticipant>,
  onFreshTeam?: (teamId: string) => void,
): RiddlesTeamRecord[] {
  if (teams.length === 0) return teams;
  if (teams.some((team) => team.memberIds.includes(participantId))) return teams;
  const preferredIdx = config.teamAssignments?.[participantId];
  if (typeof preferredIdx === "number" && preferredIdx >= 0 && preferredIdx < teams.length) {
    return teams.map((team) =>
      team.index === preferredIdx
        ? { ...team, memberIds: [...team.memberIds, participantId] }
        : team,
    );
  }
  // Never auto-balance a newcomer onto a retained score-only squad (no
  // competing members but carried points) — they would inherit prior points
  // (R9-01). Freshly created empty squads stay eligible for normal balancing.
  const eligible = teams.filter(
    (team) => !(teamCompetingMemberCount(team, roster) === 0 && team.score > 0),
  );
  let candidates = eligible;
  if (candidates.length === 0) {
    const fresh = createFreshTeam(teams, config);
    if (fresh) {
      onFreshTeam?.(fresh.id);
      teams = [...teams, fresh];
      candidates = [fresh];
    }
  }
  let smallest = candidates[0];
  if (!smallest) return teams;
  for (const team of candidates) {
    if (
      teamCompetingMemberCount(team, roster) <
        teamCompetingMemberCount(smallest, roster) ||
      (teamCompetingMemberCount(team, roster) ===
        teamCompetingMemberCount(smallest, roster) &&
        team.memberIds.length < smallest.memberIds.length)
    ) {
      smallest = team;
    }
  }
  return teams.map((team) =>
    team.index === smallest.index
      ? { ...team, memberIds: [...team.memberIds, participantId] }
      : team,
  );
}

function removeParticipantFromTeams(
  teams: RiddlesTeamRecord[],
  participantId: string,
): RiddlesTeamRecord[] {
  let changed = false;
  const next = teams.map((team) => {
    if (!team.memberIds.includes(participantId)) return team;
    changed = true;
    return { ...team, memberIds: team.memberIds.filter((id) => id !== participantId) };
  });
  return changed ? next : teams;
}

function findTeamForParticipant(
  teams: readonly RiddlesTeamRecord[],
  participantId: string,
): RiddlesTeamRecord | undefined {
  return teams.find((team) => team.memberIds.includes(participantId));
}

function teamHasConnectedMember(state: RiddlesState, teamIndex: number): boolean {
  const team = state.teams[teamIndex];
  if (!team) return false;
  return team.memberIds.some((id) => {
    const participant = state.roster[id];
    return participant !== undefined && isCompetingParticipant(participant) && participant.connected;
  });
}

/**
 * Unified Squad & Moderator Invariant:
 * A participant counts toward standings, summaries, squads, and awards only
 * while still in the room AND either actively competing or already holding
 * earned points from before switching to Moderating. Departed (kicked/left)
 * players never count, and a 0-score moderating GM never counts.
 */
function isActivePlayerInStandings(state: RiddlesState, participantId: string): boolean {
  const participant = state.roster[participantId];
  if (!participant) return false;
  if (isCompetingParticipant(participant)) return true;
  const record = state.players[participantId];
  return (record?.score ?? 0) > 0;
}

function activeTeamMemberIds(state: RiddlesState, team: RiddlesTeamRecord): string[] {
  return team.memberIds.filter((id) => isActivePlayerInStandings(state, id));
}

function isActiveTeam(state: RiddlesState, team: RiddlesTeamRecord): boolean {
  return activeTeamMemberIds(state, team).length > 0;
}

/* -------------------------------------------------------------------------- */
/* Turn selection                                                             */
/* -------------------------------------------------------------------------- */

function selectInitialHolder(state: RiddlesState): {
  activeParticipantId: string | null;
  activeTeamIndex: number | null;
} {
  const mode = state.config.mode;
  const competing = competingIdsFromRoster(state.roster);

  if (mode === "solo") {
    const connected = competing.find((id) => state.roster[id]?.connected);
    return { activeParticipantId: connected ?? competing[0] ?? null, activeTeamIndex: null };
  }

  if (mode === "turn_based") {
    if (competing.length === 0) return { activeParticipantId: null, activeTeamIndex: null };
    const start = ((state.baseTurnIndex % competing.length) + competing.length) % competing.length;
    const firstCandidate = competing[start] ?? null;
    let connectedPick: string | null = null;
    for (let offset = 0; offset < competing.length; offset += 1) {
      const id = competing[(start + offset) % competing.length];
      if (!id) continue;
      if (state.roster[id]?.connected) {
        connectedPick = id;
        break;
      }
    }
    return { activeParticipantId: connectedPick ?? firstCandidate, activeTeamIndex: null };
  }

  if (mode === "teams") {
    if (state.teams.length === 0) return { activeParticipantId: null, activeTeamIndex: null };
    const start =
      ((state.baseTurnIndex % state.teams.length) + state.teams.length) % state.teams.length;
    for (let offset = 0; offset < state.teams.length; offset += 1) {
      const idx = (start + offset) % state.teams.length;
      if (teamHasConnectedMember(state, idx)) {
        return { activeParticipantId: null, activeTeamIndex: idx };
      }
    }
    return { activeParticipantId: null, activeTeamIndex: start };
  }

  return { activeParticipantId: null, activeTeamIndex: null };
}

function findNextStealHolder(
  state: RiddlesState,
): { kind: "player"; participantId: string } | { kind: "team"; teamIndex: number } | null {
  const mode = state.config.mode;
  if (mode === "turn_based") {
    const order = competingIdsFromRoster(state.roster);
    if (order.length === 0) return null;
    const currentIdx = state.activeParticipantId ? order.indexOf(state.activeParticipantId) : -1;
    for (let step = 1; step <= order.length; step += 1) {
      const idx = (currentIdx + step + order.length) % order.length;
      const id = order[idx];
      if (!id) continue;
      if (state.triedParticipantIds.includes(id)) continue;
      const participant = state.roster[id];
      if (!participant || !isCompetingParticipant(participant) || !participant.connected) continue;
      return { kind: "player", participantId: id };
    }
    return null;
  }
  if (mode === "teams") {
    if (state.teams.length === 0) return null;
    const currentIdx = state.activeTeamIndex ?? -1;
    for (let step = 1; step <= state.teams.length; step += 1) {
      const idx = (currentIdx + step + state.teams.length) % state.teams.length;
      if (state.triedTeamIndices.includes(idx)) continue;
      if (!teamHasConnectedMember(state, idx)) continue;
      return { kind: "team", teamIndex: idx };
    }
    return null;
  }
  return null;
}

function computeUpNextNames(state: RiddlesState): string[] {
  const mode = state.config.mode;
  if (mode === "turn_based") {
    const order = competingIdsFromRoster(state.roster);
    const startIdx = state.activeParticipantId ? order.indexOf(state.activeParticipantId) : -1;
    const names: string[] = [];
    for (let step = 1; step <= order.length; step += 1) {
      const idx = (startIdx + step + order.length) % order.length;
      const id = order[idx];
      if (!id) continue;
      if (id === state.activeParticipantId) continue;
      if (state.triedParticipantIds.includes(id)) continue;
      const participant = state.roster[id];
      if (!participant || !isCompetingParticipant(participant) || !participant.connected) continue;
      names.push(participant.nickname);
    }
    return names;
  }
  if (mode === "teams") {
    if (state.teams.length === 0) return [];
    const startIdx = state.activeTeamIndex ?? -1;
    const names: string[] = [];
    for (let step = 1; step <= state.teams.length; step += 1) {
      const idx = (startIdx + step + state.teams.length) % state.teams.length;
      if (idx === state.activeTeamIndex) continue;
      if (state.triedTeamIndices.includes(idx)) continue;
      const team = state.teams[idx];
      if (!team) continue;
      if (!teamHasConnectedMember(state, idx)) continue;
      names.push(team.name);
    }
    return names;
  }
  return [];
}

/* -------------------------------------------------------------------------- */
/* Riddle lifecycle                                                           */
/* -------------------------------------------------------------------------- */

function startRiddle(
  ctx: GameContext,
  state: RiddlesState,
  riddleIndex: number,
): TransitionResult<RiddlesState> {
  const riddle = state.riddles[riddleIndex];
  if (!riddle) return finishGame(ctx, state, []);
  const baseTurnIndex = state.phase === "intro" ? 0 : state.baseTurnIndex + 1;
  const timerSeconds = state.config.turnSeconds;
  const base: RiddlesState = {
    ...state,
    phase: "answering",
    riddleIndex,
    baseTurnIndex,
    paused: false,
    pausedAt: null,
    timerStartedAt: ctx.now,
    timerEndsAt: ctx.now + timerSeconds * 1000,
    timerTotalSeconds: timerSeconds,
    remainingMsWhenPaused: null,
    hintRevealed: false,
    isSteal: false,
    stealStep: 0,
    triedParticipantIds: [],
    triedTeamIndices: [],
    attempts: [],
    reveal: null,
    riddleModeratedByIds: Object.values(state.roster)
      .filter((participant) => !isCompetingParticipant(participant))
      .map((participant) => participant.id),
  };
  const holder = selectInitialHolder(base);
  const nextState: RiddlesState = { ...base, ...holder };
  const effects: GameEffect[] = [
    { type: "schedule_timer", timerId: RIDDLES_TIMER_ID, durationMs: timerSeconds * 1000 },
    { type: "cue_sound", cue: "turn_start", audience: "all" },
  ];
  return { state: nextState, effects };
}

function revealUnsolved(
  ctx: GameContext,
  state: RiddlesState,
  extraEffects: GameEffect[] = [],
): TransitionResult<RiddlesState> {
  void ctx;
  const nextPlayers: Record<string, RiddlesPlayerRecord> = { ...state.players };
  let playersChanged = false;
  const attemptedIds = new Set(
    state.attempts.map((attempt) => attempt.participantId).filter((id) => id.length > 0),
  );
  for (const id of attemptedIds) {
    const record = nextPlayers[id];
    if (record && record.streak !== 0) {
      nextPlayers[id] = { ...record, streak: 0 };
      playersChanged = true;
    }
  }

  let teams = state.teams;
  if (state.config.mode === "teams" && state.teams.length > 0) {
    const resetSet = new Set<number>(state.triedTeamIndices);
    if (state.activeTeamIndex !== null) resetSet.add(state.activeTeamIndex);
    let teamChanged = false;
    const nextTeams = state.teams.map((team) => {
      if (!resetSet.has(team.index) || team.streak === 0) return team;
      teamChanged = true;
      return { ...team, streak: 0 };
    });
    if (teamChanged) teams = nextTeams;
  }

  const reveal: RiddlesRevealState = {
    outcome: "unsolved",
    winnerParticipantId: null,
    winnerTeamIndex: null,
    winningGuess: null,
    pointsAwarded: 0,
    breakdown: null,
    isSteal: state.isSteal,
    hintUsed: state.hintRevealed,
    overriddenByGm: false,
  };

  const nextState: RiddlesState = {
    ...state,
    phase: "reveal",
    paused: false,
    pausedAt: null,
    timerStartedAt: null,
    timerEndsAt: null,
    timerTotalSeconds: null,
    remainingMsWhenPaused: null,
    players: playersChanged ? nextPlayers : state.players,
    teams,
    reveal,
  };

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_timer", timerId: RIDDLES_TIMER_ID },
    { type: "cue_sound", cue: "wrong", audience: "all" },
  ];
  return { state: nextState, effects };
}

function revealSkipped(ctx: GameContext, state: RiddlesState): TransitionResult<RiddlesState> {
  void ctx;
  const reveal: RiddlesRevealState = {
    outcome: "skipped",
    winnerParticipantId: null,
    winnerTeamIndex: null,
    winningGuess: null,
    pointsAwarded: 0,
    breakdown: null,
    isSteal: state.isSteal,
    hintUsed: state.hintRevealed,
    overriddenByGm: false,
  };
  const nextState: RiddlesState = {
    ...state,
    phase: "reveal",
    paused: false,
    pausedAt: null,
    timerStartedAt: null,
    timerEndsAt: null,
    timerTotalSeconds: null,
    remainingMsWhenPaused: null,
    reveal,
  };
  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: RIDDLES_TIMER_ID },
    { type: "cue_sound", cue: "skip", audience: "all" },
  ];
  return { state: nextState, effects };
}

function advanceAfterMiss(
  ctx: GameContext,
  state: RiddlesState,
  miss: {
    participantId: string;
    participantName: string;
    teamIndex: number | null;
    guess: string;
    kind: "wrong" | "pass" | "timeout";
  },
  extraEffects: GameEffect[] = [],
): TransitionResult<RiddlesState> {
  const seq = state.attemptSeq + 1;
  const attempt: RiddlesAttempt = {
    id: `att-${seq}`,
    participantId: miss.participantId,
    participantName: miss.participantName,
    teamIndex: miss.teamIndex,
    guess: miss.guess,
    kind: miss.kind,
    isSteal: state.isSteal,
    submittedAt: ctx.now,
  };
  const attempts = [...state.attempts, attempt];
  const triedParticipantIds = [...state.triedParticipantIds];
  const triedTeamIndices = [...state.triedTeamIndices];
  if (
    miss.participantId.length > 0 &&
    !triedParticipantIds.includes(miss.participantId)
  ) {
    triedParticipantIds.push(miss.participantId);
  }
  if (miss.teamIndex !== null && !triedTeamIndices.includes(miss.teamIndex)) {
    triedTeamIndices.push(miss.teamIndex);
  }

  let players = state.players;
  const misser = miss.participantId ? players[miss.participantId] : undefined;
  if (misser && misser.streak !== 0) {
    players = { ...players, [miss.participantId]: { ...misser, streak: 0 } };
  }
  let teams = state.teams;
  if (
    miss.teamIndex !== null &&
    teams[miss.teamIndex] &&
    teams[miss.teamIndex]!.streak !== 0
  ) {
    teams = teams.map((team) =>
      team.index === miss.teamIndex ? { ...team, streak: 0 } : team,
    );
  }

  const working: RiddlesState = {
    ...state,
    attempts,
    attemptSeq: seq,
    triedParticipantIds,
    triedTeamIndices,
    players,
    teams,
  };

  if (state.config.mode === "solo" || state.config.mode === "free_for_all") {
    return revealUnsolved(ctx, working, extraEffects);
  }

  const next = findNextStealHolder(working);
  if (!next) {
    return revealUnsolved(ctx, working, extraEffects);
  }

  const stealSeconds = working.config.stealSeconds;
  const nextState: RiddlesState = {
    ...working,
    activeParticipantId: next.kind === "player" ? next.participantId : null,
    activeTeamIndex: next.kind === "team" ? next.teamIndex : null,
    isSteal: true,
    stealStep: working.stealStep + 1,
    paused: false,
    pausedAt: null,
    timerStartedAt: ctx.now,
    timerEndsAt: ctx.now + stealSeconds * 1000,
    timerTotalSeconds: stealSeconds,
    remainingMsWhenPaused: null,
  };

  const holderName =
    next.kind === "player"
      ? nextState.roster[next.participantId]?.nickname ?? "Next player"
      : nextState.teams[next.teamIndex]?.name ?? "Next team";

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_timer", timerId: RIDDLES_TIMER_ID },
    { type: "schedule_timer", timerId: RIDDLES_TIMER_ID, durationMs: stealSeconds * 1000 },
    { type: "cue_sound", cue: "tick", audience: "all" },
    {
      type: "toast",
      message: `Steal chance for ${holderName}!`,
      level: "warning",
      audience: "all",
    },
  ];
  return { state: nextState, effects };
}

function ffaRemainingFraction(state: RiddlesState, now: number): number {
  if (state.timerEndsAt === null || !state.timerTotalSeconds || state.timerTotalSeconds <= 0) {
    return 0;
  }
  const totalMs = state.timerTotalSeconds * 1000;
  return Math.max(0, Math.min(1, (state.timerEndsAt - now) / totalMs));
}

/**
 * Snapshots the current standings right before a score mutation so
 * `getLeaderboard` can report `previousRank` after ranks shift.
 */
function snapshotPreviousRanks(state: RiddlesState): Record<string, number> {
  const ranks: Record<string, number> = {};
  if (state.config.mode === "teams") {
    const rows = state.teams
      .filter((team) => isActiveTeam(state, team))
      .map((team) => ({ id: team.id, score: team.score }));
    for (const row of rankScoreEntries(rows)) ranks[row.id] = row.rank;
    return ranks;
  }
  const rows = Object.values(state.players)
    .filter((player) => isActivePlayerInStandings(state, player.participantId))
    .map((player) => ({ id: player.participantId, score: player.score }));
  for (const row of rankScoreEntries(rows)) ranks[row.id] = row.rank;
  return ranks;
}

function resolveCorrect(
  ctx: GameContext,
  state: RiddlesState,
  params: {
    participantId: string;
    participantName: string;
    teamIndex: number | null;
    guess: string;
    isSteal: boolean;
    remainingFraction: number;
  },
): TransitionResult<RiddlesState> {
  const riddle = state.riddles[state.riddleIndex];
  if (!riddle) return { state };
  const isTeams = state.config.mode === "teams";
  const player = state.players[params.participantId];
  const team = isTeams && params.teamIndex !== null ? state.teams[params.teamIndex] : undefined;

  const streakAfter = isTeams ? (team?.streak ?? 0) + 1 : (player?.streak ?? 0) + 1;
  const breakdown = computeRiddlePoints({
    difficulty: riddle.difficulty,
    mode: state.config.mode,
    isSteal: params.isSteal,
    hintUsed: state.hintRevealed,
    streakAfterSolve: streakAfter,
    remainingFraction: params.remainingFraction,
  });
  const totalPoints = breakdown.totalPoints;

  const nextPlayers: Record<string, RiddlesPlayerRecord> = { ...state.players };
  const currentPlayer = nextPlayers[params.participantId];
  if (currentPlayer) {
    nextPlayers[params.participantId] = {
      ...currentPlayer,
      score: currentPlayer.score + totalPoints,
      solves: currentPlayer.solves + 1,
      steals: currentPlayer.steals + (params.isSteal ? 1 : 0),
      streak: currentPlayer.streak + 1,
      bestStreak: Math.max(currentPlayer.bestStreak, currentPlayer.streak + 1),
    };
  } else {
    nextPlayers[params.participantId] = {
      participantId: params.participantId,
      score: totalPoints,
      solves: 1,
      steals: params.isSteal ? 1 : 0,
      streak: 1,
      bestStreak: 1,
    };
  }

  let nextTeams = state.teams;
  if (team) {
    nextTeams = state.teams.map((entry) =>
      entry.index === team.index
        ? {
            ...entry,
            score: entry.score + totalPoints,
            solves: entry.solves + 1,
            steals: entry.steals + (params.isSteal ? 1 : 0),
            streak: entry.streak + 1,
          }
        : entry,
    );
  }

  const seq = state.attemptSeq + 1;
  const attempt: RiddlesAttempt = {
    id: `att-${seq}`,
    participantId: params.participantId,
    participantName: params.participantName,
    teamIndex: params.teamIndex,
    guess: params.guess,
    kind: "correct",
    isSteal: params.isSteal,
    submittedAt: ctx.now,
  };

  const reveal: RiddlesRevealState = {
    outcome: params.isSteal ? "stolen" : "solved",
    winnerParticipantId: params.participantId,
    winnerTeamIndex: isTeams ? params.teamIndex : null,
    winningGuess: params.guess,
    pointsAwarded: totalPoints,
    breakdown,
    isSteal: params.isSteal,
    hintUsed: state.hintRevealed,
    overriddenByGm: false,
  };

  const nextState: RiddlesState = {
    ...state,
    phase: "reveal",
    paused: false,
    pausedAt: null,
    timerStartedAt: null,
    timerEndsAt: null,
    timerTotalSeconds: null,
    remainingMsWhenPaused: null,
    attempts: [...state.attempts, attempt],
    attemptSeq: seq,
    previousRanks: snapshotPreviousRanks(state),
    players: nextPlayers,
    teams: nextTeams,
    reveal,
  };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: RIDDLES_TIMER_ID },
    { type: "cue_sound", cue: "correct", audience: "all" },
  ];
  return { state: nextState, effects };
}

/* -------------------------------------------------------------------------- */
/* Awards, summaries & standings                                              */
/* -------------------------------------------------------------------------- */

function buildAwards(state: RiddlesState): RiddlesAwardView[] {
  const awards: RiddlesAwardView[] = [];
  const entries = Object.values(state.players)
    .filter((player) => isActivePlayerInStandings(state, player.participantId))
    .map((player) => ({
      player,
      name: state.roster[player.participantId]?.nickname ?? "Player",
    }));

  const topSolver = [...entries].sort(
    (a, b) =>
      b.player.solves - a.player.solves ||
      b.player.score - a.player.score ||
      a.name.localeCompare(b.name),
  )[0];
  if (topSolver && topSolver.player.solves > 0) {
    awards.push({
      id: "riddle-master",
      title: "Riddle Master",
      winnerName: topSolver.name,
      detail: `${topSolver.player.solves} riddle${topSolver.player.solves === 1 ? "" : "s"} solved`,
    });
  }

  const topThief = [...entries].sort(
    (a, b) =>
      b.player.steals - a.player.steals ||
      b.player.score - a.player.score ||
      a.name.localeCompare(b.name),
  )[0];
  if (topThief && topThief.player.steals > 0) {
    awards.push({
      id: "master-thief",
      title: "Master Thief",
      winnerName: topThief.name,
      detail: `${topThief.player.steals} steal${topThief.player.steals === 1 ? "" : "s"} pulled off`,
    });
  }

  const topStreak = [...entries].sort(
    (a, b) =>
      b.player.bestStreak - a.player.bestStreak ||
      b.player.score - a.player.score ||
      a.name.localeCompare(b.name),
  )[0];
  if (topStreak && topStreak.player.bestStreak >= 2) {
    awards.push({
      id: "streak-wizard",
      title: "Streak Wizard",
      winnerName: topStreak.name,
      detail: `${topStreak.player.bestStreak} in a row`,
    });
  }

  return awards;
}

function joinNames(names: readonly string[]): string {
  if (names.length === 0) return "Nobody";
  if (names.length === 1) return names[0] ?? "Nobody";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

function buildStandings(state: RiddlesState): GameStandingResult[] {
  const isTeams = state.config.mode === "teams";
  if (isTeams) {
    const teamRows = state.teams
      .filter((team) => isActiveTeam(state, team))
      .map((team) => ({
        id: team.id,
        name: team.name,
        score: team.score,
        solves: team.solves,
        memberIds: activeTeamMemberIds(state, team),
      }))
      .sort(
        (a, b) => b.score - a.score || b.solves - a.solves || a.name.localeCompare(b.name),
      );
    const ranked = rankScoreEntries(
      teamRows.map((row) => ({ id: row.id, score: row.score })),
      state.previousRanks,
    );
    const rankById = new Map(ranked.map((row) => [row.id, row.rank] as const));
    const standings: GameStandingResult[] = [];
    for (const row of teamRows) {
      const rank = rankById.get(row.id) ?? 1;
      for (const participantId of row.memberIds) {
        standings.push({
          participantId,
          rawScore: row.score,
          rank,
          teamId: row.id,
          teamName: row.name,
        });
      }
    }
    return standings;
  }

  const playerRows = Object.values(state.players)
    .filter((player) => isActivePlayerInStandings(state, player.participantId))
    .map((player) => ({
      id: player.participantId,
      name: state.roster[player.participantId]?.nickname ?? "Player",
      score: player.score,
      solves: player.solves,
    }))
    .sort((a, b) => b.score - a.score || b.solves - a.solves || a.name.localeCompare(b.name));
  const ranked = rankScoreEntries(
    playerRows.map((row) => ({ id: row.id, score: row.score })),
    state.previousRanks,
  );
  const rankById = new Map(ranked.map((row) => [row.id, row.rank] as const));
  return playerRows.map((row) => ({
    participantId: row.id,
    rawScore: row.score,
    rank: rankById.get(row.id) ?? 1,
  }));
}

function buildSummaryText(state: RiddlesState): string {
  const isTeams = state.config.mode === "teams";
  const topRows = (
    isTeams
      ? state.teams
          .filter((team) => isActiveTeam(state, team))
          .map((team) => ({
            id: team.id,
            name: team.name,
            score: team.score,
            solves: team.solves,
          }))
      : Object.values(state.players)
          .filter((player) => isActivePlayerInStandings(state, player.participantId))
          .map((player) => ({
            id: player.participantId,
            name: state.roster[player.participantId]?.nickname ?? "Player",
            score: player.score,
            solves: player.solves,
          }))
  ).sort((a, b) => b.score - a.score || b.solves - a.solves || a.name.localeCompare(b.name));

  const ranked = rankScoreEntries(
    topRows.map((row) => ({ id: row.id, score: row.score })),
    state.previousRanks,
  );
  const rankById = new Map(ranked.map((row) => [row.id, row.rank] as const));
  const champions = topRows.filter((row) => (rankById.get(row.id) ?? 1) === 1);
  if (champions.length === 0 || (champions[0]?.score ?? 0) <= 0) {
    return "Riddle Me This complete — nobody cracked the board!";
  }
  const championNames = joinNames(champions.map((row) => row.name));
  const topScore = champions[0]?.score ?? 0;
  if (isTeams) {
    return champions.length > 1
      ? `${championNames} share the squad crown with ${topScore} points!`
      : `${championNames} take the squad crown with ${topScore} points!`;
  }
  return champions.length > 1
    ? `${championNames} share the crown with ${topScore} points!`
    : `${championNames} takes the crown with ${topScore} points!`;
}

/**
 * Recomputes the stored podium awards + summary from the current active roster
 * so a player kicked or demoted while the podium is showing is never left
 * crowned or named as an award winner. Never re-emits commit_result.
 */
function refreshPodiumOutcomes(state: RiddlesState): RiddlesState {
  if (state.phase !== "finished") return state;
  return {
    ...state,
    awards: buildAwards(state),
    summaryText: buildSummaryText(state),
  };
}

function finishGame(
  ctx: GameContext,
  state: RiddlesState,
  extraEffects: GameEffect[] = [],
): TransitionResult<RiddlesState> {
  void ctx;
  const awards = buildAwards(state);
  const summary = buildSummaryText(state);
  const standings = buildStandings(state);
  const isTeams = state.config.mode === "teams";

  const highlights: Array<{ label: string; value: string }> = [];
  const topChampion = standings.find((row) => row.rank === 1);
  if (topChampion) {
    const championName = isTeams
      ? topChampion.teamName ?? "Team"
      : state.roster[topChampion.participantId]?.nickname ?? "Champion";
    highlights.push({
      label: isTeams ? "Winning squad" : "Champion",
      value: `${championName} · ${topChampion.rawScore} pts`,
    });
  }
  for (const award of awards) {
    highlights.push({ label: award.title, value: `${award.winnerName} · ${award.detail}` });
  }
  highlights.push({ label: "Riddles played", value: String(state.riddles.length) });

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_all_timers" },
    { type: "cue_sound", cue: "fanfare", audience: "all" },
  ];
  if (!state.committed) {
    const result: GameFinalResult = {
      gameId: RIDDLES_GAME_ID,
      standings,
      summary,
      highlights,
    };
    effects.push({ type: "commit_result", result });
  }

  const nextState: RiddlesState = {
    ...state,
    phase: "finished",
    paused: false,
    pausedAt: null,
    timerStartedAt: null,
    timerEndsAt: null,
    timerTotalSeconds: null,
    remainingMsWhenPaused: null,
    reveal: null,
    activeParticipantId: null,
    activeTeamIndex: null,
    awards,
    summaryText: summary,
    committed: true,
  };
  return { state: nextState, effects };
}

/* -------------------------------------------------------------------------- */
/* Projection helpers                                                         */
/* -------------------------------------------------------------------------- */

function buildPlayerSummaries(state: RiddlesState): RiddlesParticipantSummary[] {
  const teams = state.teams;
  return Object.values(state.players)
    .filter((player) => isActivePlayerInStandings(state, player.participantId))
    .map((player) => {
      const participant = state.roster[player.participantId];
      if (!participant) return null;
      const team = state.config.mode === "teams" ? findTeamForParticipant(teams, player.participantId) : undefined;
      return {
        participantId: player.participantId,
        name: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        connected: participant.connected,
        teamIndex: team?.index ?? null,
        score: player.score,
        solves: player.solves,
        steals: player.steals,
        streak: player.streak,
        bestStreak: player.bestStreak,
      } satisfies RiddlesParticipantSummary;
    })
    .filter((row): row is RiddlesParticipantSummary => row !== null)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.solves - a.solves ||
        a.name.localeCompare(b.name),
    );
}

function buildTeamViews(state: RiddlesState): RiddlesTeamView[] {
  if (state.config.mode !== "teams") return [];
  return state.teams
    .filter((team) => isActiveTeam(state, team))
    .map((team) => {
    const memberIds = activeTeamMemberIds(state, team);
    const memberNames = memberIds.map((id) => state.roster[id]?.nickname ?? "Player");
    const connectedCount = memberIds.filter((id) => {
      const p = state.roster[id];
      return p !== undefined && p.connected && isCompetingParticipant(p);
    }).length;
    return {
      index: team.index,
      id: team.id,
      name: team.name,
      color: team.color,
      score: team.score,
      solves: team.solves,
      steals: team.steals,
      streak: team.streak,
      memberIds,
      memberNames,
      connectedCount,
    };
  });
}

function buildTurnHolderView(
  state: RiddlesState,
  viewerId: string | null,
): RiddlesTurnHolderView | null {
  if (state.phase !== "answering") return null;
  const mode = state.config.mode;
  const upNextNames = computeUpNextNames(state);

  if (mode === "free_for_all") {
    return {
      kind: "all",
      participantId: null,
      participantName: null,
      teamIndex: null,
      teamName: null,
      teamColor: null,
      isSteal: false,
      stealStep: 0,
      upNextNames,
    };
  }

  if (mode === "teams") {
    const team = state.activeTeamIndex !== null ? state.teams[state.activeTeamIndex] : undefined;
    return {
      kind: "team",
      participantId: null,
      participantName: null,
      teamIndex: team?.index ?? state.activeTeamIndex,
      teamName: team?.name ?? null,
      teamColor: team?.color ?? null,
      isSteal: state.isSteal,
      stealStep: state.stealStep,
      upNextNames,
    };
  }

  void viewerId;
  const participant = state.activeParticipantId
    ? state.roster[state.activeParticipantId]
    : undefined;
  return {
    kind: "player",
    participantId: state.activeParticipantId,
    participantName: participant?.nickname ?? null,
    teamIndex: null,
    teamName: null,
    teamColor: null,
    isSteal: state.isSteal,
    stealStep: state.stealStep,
    upNextNames,
  };
}

function buildAttemptViews(
  state: RiddlesState,
  viewerParticipantId: string | null,
): RiddlesAttemptView[] {
  const mode = state.config.mode;
  const hideFfaGuesses = mode === "free_for_all" && state.phase === "answering";
  return state.attempts
    .filter(
      (attempt) =>
        attempt.participantId.length === 0 ||
        state.roster[attempt.participantId] !== undefined,
    )
    .map((attempt) => {
    const team = state.config.mode === "teams" && attempt.teamIndex !== null
      ? state.teams[attempt.teamIndex]
      : undefined;
    const redactGuess =
      hideFfaGuesses && attempt.participantId !== viewerParticipantId;
    return {
      id: attempt.id,
      participantId: attempt.participantId,
      participantName:
        attempt.participantName || state.roster[attempt.participantId]?.nickname || "Player",
      teamIndex: attempt.teamIndex,
      teamName: team?.name ?? null,
      guess: redactGuess || attempt.guess.length === 0 ? null : attempt.guess,
      kind: attempt.kind,
      isSteal: attempt.isSteal,
      submittedAt: attempt.submittedAt,
    };
  });
}

function buildCardView(state: RiddlesState): RiddlesCardView | null {
  if (state.phase === "intro" || state.phase === "finished") return null;
  const riddle = state.riddles[state.riddleIndex];
  if (!riddle) return null;
  return {
    id: riddle.id,
    riddle: riddle.riddle,
    category: riddle.category,
    difficulty: riddle.difficulty,
    hint: state.hintRevealed ? riddle.hint : null,
  };
}

function buildRevealView(state: RiddlesState): RiddlesRevealView | null {
  if (state.phase !== "reveal" || !state.reveal) return null;
  const riddle = state.riddles[state.riddleIndex];
  if (!riddle) return null;
  const reveal = state.reveal;
  const winner =
    reveal.winnerParticipantId !== null
      ? state.roster[reveal.winnerParticipantId]?.nickname ??
        state.attempts.find((a) => a.participantId === reveal.winnerParticipantId)?.participantName ??
        "Player"
      : null;
  const winnerTeam =
    reveal.winnerTeamIndex !== null ? state.teams[reveal.winnerTeamIndex] ?? null : null;
  return {
    outcome: reveal.outcome,
    answer: riddle.answer,
    aliases: [...riddle.aliases],
    explanation: riddle.explanation,
    winnerParticipantId: reveal.winnerParticipantId,
    winnerName: winner,
    winnerTeamIndex: reveal.winnerTeamIndex,
    winnerTeamName: winnerTeam?.name ?? null,
    winningGuess: reveal.winningGuess,
    pointsAwarded: reveal.pointsAwarded,
    breakdown: reveal.breakdown,
    isSteal: reveal.isSteal,
    hintUsed: reveal.hintUsed,
    overriddenByGm: reveal.overriddenByGm,
  };
}

function buildModeratorSecret(state: RiddlesState): RiddlesModeratorSecret | null {
  // Never expose a riddle's answer/hint/explanation before it is dealt (intro)
  // or after the game has finished.
  if (state.phase === "intro" || state.phase === "finished") return null;
  const riddle = state.riddles[state.riddleIndex];
  if (!riddle) return null;
  return {
    answer: riddle.answer,
    aliases: [...riddle.aliases],
    hint: riddle.hint,
    explanation: riddle.explanation,
  };
}

function viewerCanRequestHint(
  state: RiddlesState,
  viewer: StateViewer,
  viewerId: string | null,
  participant: GameParticipant | undefined,
): boolean {
  if (state.phase !== "answering" || state.paused) return false;
  if (!state.config.hintsEnabled || state.hintRevealed) return false;
  if (viewer.kind !== "participant") return false;
  const mode = state.config.mode;
  if (mode === "free_for_all") {
    return viewer.isGm;
  }
  if (!viewerId || !participant) return false;
  if (!isCompetingParticipant(participant) || !participant.connected) return false;
  if (state.riddleModeratedByIds.includes(viewerId)) return false;
  if (mode === "solo" || mode === "turn_based") {
    return state.activeParticipantId === viewerId;
  }
  const team = findTeamForParticipant(state.teams, viewerId);
  return team !== undefined && team.index === state.activeTeamIndex;
}

function viewerCanAnswerNow(
  state: RiddlesState,
  viewerId: string | null,
  participant: GameParticipant | undefined,
): boolean {
  if (state.phase !== "answering" || state.paused) return false;
  if (!viewerId || !participant) return false;
  if (!isCompetingParticipant(participant) || !participant.connected) return false;
  if (state.riddleModeratedByIds.includes(viewerId)) return false;
  const mode = state.config.mode;
  if (mode === "free_for_all") {
    const wrongCount = state.attempts.filter(
      (attempt) => attempt.participantId === viewerId && attempt.kind === "wrong",
    ).length;
    return wrongCount < FFA_MAX_GUESSES;
  }
  if (mode === "teams") {
    const team = findTeamForParticipant(state.teams, viewerId);
    return team !== undefined && team.index === state.activeTeamIndex;
  }
  return state.activeParticipantId === viewerId;
}

/**
 * Ensures an active riddle's turn/steal holder is still eligible. Shared by
 * participant-change handling and pause-resume so a holder kicked or
 * disconnected while paused never stalls the round on a ghost turn.
 */
function revalidateActiveHolder(
  ctx: GameContext,
  state: RiddlesState,
  opts: { revealSoloEmpty?: boolean } = {},
): { state: RiddlesState; effects: GameEffect[] } {
  if (state.phase !== "answering" || state.paused) {
    return { state, effects: [] };
  }
  const mode = state.config.mode;
  let nextState = state;
  const effects: GameEffect[] = [];

  if (mode === "solo") {
    const holderId = nextState.activeParticipantId;
    const holder = holderId ? nextState.roster[holderId] : undefined;
    if (!holder || !isCompetingParticipant(holder)) {
      const replacement = competingIdsFromRoster(nextState.roster).find(
        (id) => nextState.roster[id]?.connected,
      );
      if (replacement) {
        nextState = { ...nextState, activeParticipantId: replacement };
      } else if (opts.revealSoloEmpty) {
        const revealed = revealUnsolved(ctx, nextState, []);
        return { state: revealed.state, effects: revealed.effects ?? [] };
      }
    }
    return { state: nextState, effects };
  }

  if (mode === "turn_based") {
    const holderId = nextState.activeParticipantId;
    const holder = holderId ? nextState.roster[holderId] : undefined;
    const holderEligible =
      holder !== undefined && isCompetingParticipant(holder) && holder.connected;
    if (!holderEligible) {
      const name =
        (holderId ? state.roster[holderId]?.nickname : undefined) ??
        holder?.nickname ??
        "Player";
      const missed = advanceAfterMiss(ctx, nextState, {
        participantId: holderId ?? "",
        participantName: name,
        teamIndex: null,
        guess: "",
        kind: "timeout",
      });
      return { state: missed.state, effects: [...effects, ...(missed.effects ?? [])] };
    }
    return { state: nextState, effects };
  }

  if (mode === "teams") {
    const teamIndex = nextState.activeTeamIndex;
    if (teamIndex === null || !teamHasConnectedMember(nextState, teamIndex)) {
      const team = teamIndex !== null ? nextState.teams[teamIndex] : undefined;
      const memberId =
        team?.memberIds.find((id) => nextState.roster[id]?.connected) ??
        team?.memberIds[0] ??
        "";
      const name =
        (memberId ? state.roster[memberId]?.nickname : undefined) ??
        nextState.roster[memberId]?.nickname ??
        team?.name ??
        "Team";
      const missed = advanceAfterMiss(ctx, nextState, {
        participantId: memberId,
        participantName: name,
        teamIndex,
        guess: "",
        kind: "timeout",
      });
      return { state: missed.state, effects: [...effects, ...(missed.effects ?? [])] };
    }
    return { state: nextState, effects };
  }

  return { state: nextState, effects };
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const riddlesServerModule = defineServerGameModule<
  RiddlesConfig,
  RiddlesState,
  RiddlesAction,
  RiddlesPlayerView | RiddlesStageView
>({
  manifest: RIDDLES_MANIFEST,
  configSchema: RiddlesConfigSchema as unknown as ZodType<RiddlesConfig>,
  defaultConfig: RIDDLES_DEFAULT_CONFIG,
  actionSchema: RiddlesActionSchema,

  createInitialState(ctx, rawConfig) {
    const config = parseRiddlesConfig(rawConfig ?? {});
    const loaded = loadRiddles(ctx, config);
    const roster = buildRoster(ctx.participants);
    const competing = competingIdsFromRoster(roster);
    const players: Record<string, RiddlesPlayerRecord> = {};
    for (const participantId of competing) {
      players[participantId] = createEmptyPlayer(participantId);
    }
    const teams = buildTeams(config, competing);

    const state: RiddlesState = {
      phase: "intro",
      config,
      packTitles: loaded.packTitles,
      riddles: loaded.riddles,
      riddleIndex: 0,
      totalRiddles: loaded.riddles.length,
      paused: false,
      pausedAt: null,
      timerStartedAt: null,
      timerEndsAt: null,
      timerTotalSeconds: null,
      remainingMsWhenPaused: null,
      hintRevealed: false,
      baseTurnIndex: 0,
      activeParticipantId: null,
      activeTeamIndex: null,
      isSteal: false,
      stealStep: 0,
      triedParticipantIds: [],
      triedTeamIndices: [],
      attempts: [],
      attemptSeq: 0,
      reveal: null,
      riddleModeratedByIds: [],
      players,
      teams,
      roster,
      previousRanks: {},
      awards: [],
      summaryText: null,
      committed: false,
    };
    if (loaded.usedFallback) {
      return {
        state,
        effects: [
          {
            type: "toast",
            message: "Selected pack unavailable — using built-in riddles instead.",
            level: "warning",
            audience: "all",
          },
        ],
      };
    }
    return { state };
  },

  handleAction(ctx, state, actor: GameActor, action) {
    /* ------------------------------ submit_answer ------------------------- */
    if (action.type === "submit_answer") {
      if (state.phase !== "answering") {
        return { state, error: "No riddle is open right now." };
      }
      if (state.paused) {
        return { state, error: "Game is paused — resume first." };
      }
      const participant = state.roster[actor.participantId];
      if (!participant || !isCompetingParticipant(participant)) {
        return { state, error: "Only playing participants can answer." };
      }
      if (!participant.connected) {
        return { state, error: "Reconnect before answering." };
      }
      if (state.riddleModeratedByIds.includes(actor.participantId)) {
        return {
          state,
          error: "You moderated this riddle — you'll rejoin on the next riddle.",
        };
      }
      const riddle = state.riddles[state.riddleIndex];
      if (!riddle) return { state, error: "No riddle is available." };
      const guess = stripZeroWidth(action.guess).trim();
      if (!guess) return { state, error: "Type an answer first." };

      const mode = state.config.mode;
      let teamIndex: number | null = null;
      if (mode === "solo" || mode === "turn_based") {
        if (state.activeParticipantId !== actor.participantId) {
          return {
            state,
            error:
              mode === "solo"
                ? "This solo run belongs to the challenger."
                : "Wait for your turn.",
          };
        }
      } else if (mode === "teams") {
        const team = findTeamForParticipant(state.teams, actor.participantId);
        if (!team || team.index !== state.activeTeamIndex) {
          return { state, error: "Only the active squad can answer right now." };
        }
        teamIndex = team.index;
      } else {
        const myWrongCount = state.attempts.filter(
          (attempt) =>
            attempt.participantId === actor.participantId && attempt.kind === "wrong",
        ).length;
        if (myWrongCount >= FFA_MAX_GUESSES) {
          return { state, error: "You've used all 12 guesses on this riddle." };
        }
      }

      const match = matchRiddleAnswer(guess, riddle.answer, riddle.aliases);
      if (match.matched) {
        return resolveCorrect(ctx, state, {
          participantId: actor.participantId,
          participantName: participant.nickname,
          teamIndex,
          guess,
          isSteal: state.isSteal,
          remainingFraction:
            mode === "free_for_all" ? ffaRemainingFraction(state, ctx.now) : 0,
        });
      }

      if (mode === "free_for_all") {
        const seq = state.attemptSeq + 1;
        const attempt: RiddlesAttempt = {
          id: `att-${seq}`,
          participantId: actor.participantId,
          participantName: participant.nickname,
          teamIndex: null,
          guess,
          kind: "wrong",
          isSteal: false,
          submittedAt: ctx.now,
        };
        const nextState: RiddlesState = {
          ...state,
          attempts: [...state.attempts, attempt],
          attemptSeq: seq,
        };
        const effects: GameEffect[] = [
          { type: "cue_sound", cue: "wrong", audience: { participantId: actor.participantId } },
        ];
        return { state: nextState, effects };
      }

      return advanceAfterMiss(ctx, state, {
        participantId: actor.participantId,
        participantName: participant.nickname,
        teamIndex,
        guess,
        kind: "wrong",
      });
    }

    /* ------------------------------ pass_turn ----------------------------- */
    if (action.type === "pass_turn") {
      if (state.phase !== "answering") {
        return { state, error: "No riddle is open right now." };
      }
      if (state.paused) {
        return { state, error: "Game is paused — resume first." };
      }
      const participant = state.roster[actor.participantId];
      if (
        !participant ||
        !isCompetingParticipant(participant) ||
        !participant.connected
      ) {
        return { state, error: "Only connected playing participants can pass." };
      }
      if (state.riddleModeratedByIds.includes(actor.participantId)) {
        return {
          state,
          error: "You moderated this riddle — you'll rejoin on the next riddle.",
        };
      }
      const mode = state.config.mode;
      if (mode === "free_for_all") {
        return { state, error: "Passing is not available in Free-for-All — keep guessing!" };
      }
      let teamIndex: number | null = null;
      if (mode === "solo" || mode === "turn_based") {
        if (state.activeParticipantId !== actor.participantId) {
          return { state, error: "It's not your turn to pass." };
        }
      } else if (mode === "teams") {
        const team = findTeamForParticipant(state.teams, actor.participantId);
        if (!team || team.index !== state.activeTeamIndex) {
          return { state, error: "Only the active squad can pass right now." };
        }
        teamIndex = team.index;
      }
      return advanceAfterMiss(ctx, state, {
        participantId: actor.participantId,
        participantName: participant.nickname,
        teamIndex,
        guess: "",
        kind: "pass",
      });
    }

    /* ------------------------------ use_hint ------------------------------ */
    if (action.type === "use_hint") {
      if (state.phase !== "answering") {
        return { state, error: "No riddle is open right now." };
      }
      if (state.paused) {
        return { state, error: "Game is paused — resume first." };
      }
      if (!state.config.hintsEnabled) {
        return { state, error: "Hints are disabled for this game." };
      }
      if (state.hintRevealed) {
        return { state, error: "The hint is already revealed." };
      }
      const participant = state.roster[actor.participantId];
      if (
        participant !== undefined &&
        isCompetingParticipant(participant) &&
        state.riddleModeratedByIds.includes(actor.participantId)
      ) {
        return {
          state,
          error: "You moderated this riddle — you'll rejoin on the next riddle.",
        };
      }
      const mode = state.config.mode;
      let allowed = false;
      if (mode === "free_for_all") {
        allowed = actor.isGm;
      } else if (mode === "solo" || mode === "turn_based") {
        allowed =
          actor.participantId === state.activeParticipantId &&
          participant !== undefined &&
          isCompetingParticipant(participant) &&
          participant.connected;
      } else {
        const team = findTeamForParticipant(state.teams, actor.participantId);
        allowed =
          team !== undefined &&
          team.index === state.activeTeamIndex &&
          participant !== undefined &&
          isCompetingParticipant(participant) &&
          participant.connected;
      }
      if (!allowed) {
        return { state, error: "You can't reveal the hint right now." };
      }
      const nextState: RiddlesState = { ...state, hintRevealed: true };
      return {
        state: nextState,
        effects: [{ type: "cue_sound", cue: "tick", audience: "all" }],
      };
    }

    if (!actor.isGm) {
      return { state, error: "Only the game master can do that." };
    }

    switch (action.type) {
      case "gm_start": {
        if (state.paused) return { state, error: "Game is paused — resume first." };
        if (action.expectedPhase !== undefined && state.phase !== action.expectedPhase) {
          return { state, error: "Phase changed — please try again." };
        }
        if (state.phase === "finished") {
          return { state, error: "The game has already finished." };
        }
        if (state.phase !== "intro") {
          return { state, error: "The game has already started." };
        }
        if (state.riddles.length === 0) return finishGame(ctx, state, []);
        return startRiddle(ctx, state, 0);
      }

      case "gm_next": {
        if (state.paused) return { state, error: "Game is paused — resume first." };
        if (action.expectedPhase !== undefined && state.phase !== action.expectedPhase) {
          return { state, error: "Phase changed — please try again." };
        }
        if (
          action.expectedRiddleIndex !== undefined &&
          state.riddleIndex !== action.expectedRiddleIndex
        ) {
          return { state, error: "Riddle changed — please try again." };
        }
        if (state.phase === "intro") {
          if (state.riddles.length === 0) return finishGame(ctx, state, []);
          return startRiddle(ctx, state, 0);
        }
        if (state.phase === "answering") {
          return revealSkipped(ctx, state);
        }
        if (state.phase === "reveal") {
          const nextIndex = state.riddleIndex + 1;
          if (nextIndex >= state.riddles.length) return finishGame(ctx, state, []);
          return startRiddle(ctx, state, nextIndex);
        }
        return { state, error: "The game has already finished." };
      }

      case "gm_skip_riddle": {
        if (state.paused) return { state, error: "Game is paused — resume first." };
        if (action.expectedPhase !== undefined && state.phase !== action.expectedPhase) {
          return { state, error: "Phase changed — please try again." };
        }
        if (
          action.expectedRiddleIndex !== undefined &&
          state.riddleIndex !== action.expectedRiddleIndex
        ) {
          return { state, error: "Riddle changed — please try again." };
        }
        if (state.phase === "intro") {
          return { state, error: "Start the game before skipping riddles." };
        }
        if (state.phase === "finished") {
          return { state, error: "The game has already finished." };
        }
        const skipEffects: GameEffect[] = [
          { type: "clear_timer", timerId: RIDDLES_TIMER_ID },
          { type: "cue_sound", cue: "skip", audience: "all" },
        ];
        const nextIndex = state.riddleIndex + 1;
        if (nextIndex >= state.riddles.length) {
          return finishGame(ctx, state, skipEffects);
        }
        const started = startRiddle(ctx, state, nextIndex);
        return { state: started.state, effects: [...skipEffects, ...(started.effects ?? [])] };
      }

      case "gm_override_accept": {
        if (state.paused) return { state, error: "Game is paused — resume first." };
        if (state.phase !== "reveal") {
          return { state, error: "Answers can only be adjusted during the reveal." };
        }
        const reveal = state.reveal;
        const riddle = state.riddles[state.riddleIndex];
        if (!riddle || !reveal) {
          return { state, error: "There is no riddle to adjust." };
        }
        if (reveal.overriddenByGm) {
          return { state, error: "This reveal has already been adjusted." };
        }
        if (reveal.outcome !== "unsolved") {
          return { state, error: "Only an unsolved riddle can be overridden." };
        }
        const attempt = state.attempts.find((entry) => entry.id === action.attemptId);
        if (!attempt) {
          return { state, error: "That attempt was not found on this riddle." };
        }
        if (
          attempt.participantId.length > 0 &&
          state.roster[attempt.participantId] === undefined
        ) {
          return { state, error: "That player is no longer in the room." };
        }
        if (
          attempt.kind !== "wrong" &&
          attempt.kind !== "pass" &&
          attempt.kind !== "timeout"
        ) {
          return { state, error: "That attempt cannot be overridden." };
        }

        const isTeams = state.config.mode === "teams";
        const player = state.players[attempt.participantId];
        const team = isTeams && attempt.teamIndex !== null ? state.teams[attempt.teamIndex] : undefined;
        const streakAfter = isTeams ? (team?.streak ?? 0) + 1 : (player?.streak ?? 0) + 1;
        const breakdown = computeRiddlePoints({
          difficulty: riddle.difficulty,
          mode: state.config.mode,
          isSteal: attempt.isSteal,
          hintUsed: reveal.hintUsed,
          streakAfterSolve: streakAfter,
          remainingFraction: 0,
        });
        const totalPoints = breakdown.totalPoints;
        const playerName =
          attempt.participantName ||
          state.roster[attempt.participantId]?.nickname ||
          "Player";

        const nextPlayers: Record<string, RiddlesPlayerRecord> = { ...state.players };
        if (nextPlayers[attempt.participantId]) {
          const record = nextPlayers[attempt.participantId]!;
          nextPlayers[attempt.participantId] = {
            ...record,
            score: record.score + totalPoints,
            solves: record.solves + 1,
            steals: record.steals + (attempt.isSteal ? 1 : 0),
            streak: record.streak + 1,
            bestStreak: Math.max(record.bestStreak, record.streak + 1),
          };
        } else if (attempt.participantId.length > 0) {
          nextPlayers[attempt.participantId] = {
            participantId: attempt.participantId,
            score: totalPoints,
            solves: 1,
            steals: attempt.isSteal ? 1 : 0,
            streak: 1,
            bestStreak: 1,
          };
        }

        let winnerTeamIndex = attempt.teamIndex;
        if (isTeams && winnerTeamIndex === null) {
          winnerTeamIndex = findTeamForParticipant(state.teams, attempt.participantId)?.index ?? null;
        }
        let nextTeams = state.teams;
        if (isTeams && winnerTeamIndex !== null) {
          nextTeams = state.teams.map((entry) =>
            entry.index === winnerTeamIndex
              ? {
                  ...entry,
                  score: entry.score + totalPoints,
                  solves: entry.solves + 1,
                  steals: entry.steals + (attempt.isSteal ? 1 : 0),
                  streak: entry.streak + 1,
                }
              : entry,
          );
        }

        const updatedAttempts = state.attempts.map((entry) =>
          entry.id === attempt.id
            ? {
                ...entry,
                kind: "override" as const,
                teamIndex: isTeams ? winnerTeamIndex : entry.teamIndex,
              }
            : entry,
        );
        const nextReveal: RiddlesRevealState = {
          outcome: attempt.isSteal ? "stolen" : "solved",
          winnerParticipantId: attempt.participantId.length > 0 ? attempt.participantId : null,
          winnerTeamIndex: isTeams ? winnerTeamIndex : null,
          winningGuess: attempt.guess.length > 0 ? attempt.guess : null,
          pointsAwarded: totalPoints,
          breakdown,
          isSteal: attempt.isSteal,
          hintUsed: reveal.hintUsed,
          overriddenByGm: true,
        };
        const nextState: RiddlesState = {
          ...state,
          previousRanks: snapshotPreviousRanks(state),
          players: nextPlayers,
          teams: nextTeams,
          attempts: updatedAttempts,
          reveal: nextReveal,
        };
        const winnerTeamName =
          isTeams && winnerTeamIndex !== null ? state.teams[winnerTeamIndex]?.name ?? null : null;
        const effects: GameEffect[] = [
          { type: "cue_sound", cue: "correct", audience: "all" },
          {
            type: "toast",
            message: `Host accepted ${playerName}${winnerTeamName ? ` (${winnerTeamName})` : ""}'s answer! +${totalPoints} pts`,
            level: "success",
            audience: "all",
          },
        ];
        return { state: nextState, effects };
      }

      case "gm_pause_toggle": {
        if (state.phase !== "answering") {
          return { state, error: "You can only pause while a riddle is live." };
        }
        if (!state.paused) {
          const remaining =
            state.timerEndsAt !== null ? Math.max(0, state.timerEndsAt - ctx.now) : null;
          const nextState: RiddlesState = {
            ...state,
            paused: true,
            pausedAt: ctx.now,
            remainingMsWhenPaused: remaining,
          };
          return {
            state: nextState,
            effects: [{ type: "pause_timer", timerId: RIDDLES_TIMER_ID }],
          };
        }
        const remaining =
          state.remainingMsWhenPaused ??
          (state.timerEndsAt !== null
            ? Math.max(0, state.timerEndsAt - ctx.now)
            : (state.timerTotalSeconds ?? 0) * 1000);
        const nextState: RiddlesState = {
          ...state,
          paused: false,
          pausedAt: null,
          remainingMsWhenPaused: null,
          timerEndsAt: ctx.now + remaining,
          timerStartedAt:
            state.timerTotalSeconds !== null
              ? ctx.now + remaining - state.timerTotalSeconds * 1000
              : state.timerStartedAt,
        };
        const revalidated = revalidateActiveHolder(ctx, nextState, {
          revealSoloEmpty: true,
        });
        if (revalidated.effects.length > 0 || revalidated.state !== nextState) {
          if (
            revalidated.state.phase === "answering" &&
            revalidated.state.paused === false &&
            revalidated.effects.length === 0
          ) {
            return {
              state: revalidated.state,
              effects: [{ type: "resume_timer", timerId: RIDDLES_TIMER_ID }],
            };
          }
          return { state: revalidated.state, effects: revalidated.effects };
        }
        return {
          state: nextState,
          effects: [{ type: "resume_timer", timerId: RIDDLES_TIMER_ID }],
        };
      }

      case "gm_end_game": {
        if (state.phase === "finished") {
          return { state, error: "The game has already finished." };
        }
        return finishGame(ctx, state, []);
      }

      default:
        return { state, error: "Unknown action." };
    }
  },

  handleTimer(ctx, state, timerId) {
    if (timerId !== RIDDLES_TIMER_ID) return { state };
    if (state.phase !== "answering" || state.paused) return { state };
    const mode = state.config.mode;

    if (mode === "free_for_all") {
      return revealUnsolved(ctx, state, []);
    }

    if (mode === "solo" || mode === "turn_based") {
      const participantId = state.activeParticipantId;
      const participant = participantId ? state.roster[participantId] : undefined;
      if (!participantId || !participant) return revealUnsolved(ctx, state, []);
      return advanceAfterMiss(ctx, state, {
        participantId,
        participantName: participant.nickname,
        teamIndex: null,
        guess: "",
        kind: "timeout",
      });
    }

    const teamIndex = state.activeTeamIndex;
    const team = teamIndex !== null ? state.teams[teamIndex] : undefined;
    if (teamIndex === null || !team) return revealUnsolved(ctx, state, []);
    const memberId =
      team.memberIds.find((id) => state.roster[id]?.connected) ?? team.memberIds[0] ?? "";
    const memberName = state.roster[memberId]?.nickname ?? team.name;
    return advanceAfterMiss(ctx, state, {
      participantId: memberId,
      participantName: memberName,
      teamIndex,
      guess: "",
      kind: "timeout",
    });
  },

  handleParticipantChange(ctx, state, event: ParticipantEvent) {
    const isTeams = state.config.mode === "teams";
    let roster = state.roster;
    let players = state.players;
    let teams = state.teams;
    let attempts = state.attempts;
    let reveal = state.reveal;
    let riddleModeratedByIds = state.riddleModeratedByIds;
    const freshTeamIds: string[] = [];
    const noteFreshTeam = (teamId: string): void => {
      freshTeamIds.push(teamId);
    };

    switch (event.type) {
      case "joined":
      case "profile_updated": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (
          isCompetingParticipant(event.participant) &&
          state.phase !== "finished"
        ) {
          if (!players[event.participant.id]) {
            players = {
              ...players,
              [event.participant.id]: createEmptyPlayer(event.participant.id),
            };
          }
          if (isTeams) {
            teams = addParticipantToTeams(
              teams,
              event.participant.id,
              state.config,
              roster,
              noteFreshTeam,
            );
          }
        }
        break;
      }
      case "reconnected": {
        const existing = roster[event.participantId];
        if (existing) {
          roster = {
            ...roster,
            [event.participantId]: { ...existing, connected: true },
          };
        }
        break;
      }
      case "disconnected": {
        const existing = roster[event.participantId];
        if (existing) {
          roster = {
            ...roster,
            [event.participantId]: { ...existing, connected: false },
          };
        }
        break;
      }
      case "left": {
        const { [event.participantId]: _removedParticipant, ...restRoster } = roster;
        void _removedParticipant;
        roster = restRoster;
        if (players[event.participantId]) {
          const { [event.participantId]: _removedPlayer, ...restPlayers } = players;
          void _removedPlayer;
          players = restPlayers;
        }
        if (isTeams) {
          teams = removeParticipantFromTeams(teams, event.participantId);
        }
        attempts = attempts.filter(
          (attempt) => attempt.participantId !== event.participantId,
        );
        if (reveal?.winnerParticipantId === event.participantId) {
          reveal = { ...reveal, winnerParticipantId: null };
        }
        riddleModeratedByIds = riddleModeratedByIds.filter(
          (id) => id !== event.participantId,
        );
        break;
      }
      case "gm_changed": {
        const existing = roster[event.participantId];
        if (existing) {
          const updated: GameParticipant = {
            ...existing,
            isGm: event.isGm,
            gmMode: event.gmMode,
          };
          roster = { ...roster, [event.participantId]: updated };
          if (isCompetingParticipant(updated)) {
            if (state.phase !== "finished") {
              if (!players[event.participantId]) {
                players = {
                  ...players,
                  [event.participantId]: createEmptyPlayer(event.participantId),
                };
              }
              if (isTeams) {
                teams = addParticipantToTeams(
                  teams,
                  event.participantId,
                  state.config,
                  roster,
                  noteFreshTeam,
                );
              }
            }
            // Solo mode with no other competing players: switching
            // Playing -> Moderating -> Playing cannot be used to cheat, so
            // clear the anti-peek lock instead of trapping the sole player on
            // an unanswerable riddle.
            if (
              state.config.mode === "solo" &&
              competingIdsFromRoster(roster).every(
                (id) => id === event.participantId,
              )
            ) {
              riddleModeratedByIds = riddleModeratedByIds.filter(
                (id) => id !== event.participantId,
              );
            }
          } else {
            if (
              state.phase === "answering" &&
              !riddleModeratedByIds.includes(event.participantId)
            ) {
              riddleModeratedByIds = [...riddleModeratedByIds, event.participantId];
            }
            // Preserve solo player records on moderating so a real competitor's
            // zero-score record survives a Playing -> Moderating -> Playing
            // podium round-trip (inactive while moderating via standings filter).
          }
        }
        break;
      }
      default:
        break;
    }

    let nextState: RiddlesState = {
      ...state,
      roster,
      players,
      teams,
      attempts,
      reveal,
      riddleModeratedByIds,
    };
    if (freshTeamIds.length > 0) {
      nextState = {
        ...nextState,
        previousRanks: withoutTeamHistory(nextState.previousRanks, freshTeamIds),
      };
    }
    const effects: GameEffect[] = [];

    // In solo mode, the sole player switching to Moderating pauses the live
    // riddle instead of ending it as unsolved.
    if (
      event.type === "gm_changed" &&
      nextState.config.mode === "solo" &&
      nextState.phase === "answering" &&
      !nextState.paused
    ) {
      const holderId = nextState.activeParticipantId;
      const holder = holderId ? nextState.roster[holderId] : undefined;
      if (
        holderId === event.participantId &&
        (!holder || !isCompetingParticipant(holder))
      ) {
        const remaining =
          nextState.timerEndsAt !== null
            ? Math.max(0, nextState.timerEndsAt - ctx.now)
            : null;
        nextState = {
          ...nextState,
          paused: true,
          pausedAt: ctx.now,
          remainingMsWhenPaused: remaining,
        };
        return {
          state: nextState,
          effects: [
            { type: "pause_timer", timerId: RIDDLES_TIMER_ID },
            {
              type: "toast",
              message: "Paused — switch back to Playing or advance when ready.",
              level: "info",
              audience: "all",
            },
          ],
        };
      }
    }

    const revalidated = revalidateActiveHolder(ctx, nextState, {
      revealSoloEmpty: event.type === "left" || event.type === "gm_changed",
    });
    nextState = revalidated.state;
    effects.push(...revalidated.effects);

    if (
      nextState.phase === "finished" &&
      (event.type === "left" ||
        event.type === "gm_changed" ||
        event.type === "profile_updated")
    ) {
      nextState = refreshPodiumOutcomes(nextState);
    }

    return effects.length > 0 ? { state: nextState, effects } : { state: nextState };
  },

  projectState(state, viewer: StateViewer): RiddlesPlayerView | RiddlesStageView {
    const moderating = isModeratingGm(viewer);
    const viewerParticipantId = viewer.kind === "participant" ? viewer.participantId : null;
    const me = viewerParticipantId ? state.roster[viewerParticipantId] : undefined;
    const canActAsGm = viewer.kind === "participant" && viewer.isGm;
    const currentRiddle = buildCardView(state);
    const reveal = buildRevealView(state);
    const turnHolder = buildTurnHolderView(state, viewerParticipantId);
    const attempts = buildAttemptViews(state, viewerParticipantId);
    const players = buildPlayerSummaries(state);
    const teams = buildTeamViews(state);
    const riddleNumber = state.riddles.length === 0 ? 0 : Math.min(state.riddleIndex + 1, state.riddles.length);
    const totalRiddles = state.riddles.length;
    const timerEndsAt = state.phase === "answering" ? state.timerEndsAt : null;
    const timerTotalSeconds = state.phase === "answering" ? state.timerTotalSeconds : null;
    const remainingMsWhenPaused = state.paused ? state.remainingMsWhenPaused : null;
    const modeLabel = RIDDLES_MODE_LABELS[state.config.mode];

    if (viewer.kind === "stage") {
      const stageView: RiddlesStageView = {
        phase: state.phase,
        mode: state.config.mode,
        modeLabel,
        riddleIndex: state.riddleIndex,
        riddleNumber,
        totalRiddles,
        paused: state.paused,
        timerEndsAt,
        timerTotalSeconds,
        remainingMsWhenPaused,
        hintsEnabled: state.config.hintsEnabled,
        hintRevealed: state.hintRevealed,
        currentRiddle,
        turnHolder,
        attempts,
        reveal,
        players,
        teams,
        awards: state.awards,
        summaryText: state.summaryText,
      };
      return stageView;
    }

    const isCompeting = viewerParticipantId
      ? me
        ? isCompetingParticipant(me)
        : state.players[viewerParticipantId] !== undefined
      : false;
    const viewerTeamIndex =
      state.config.mode === "teams" && viewerParticipantId
        ? findTeamForParticipant(state.teams, viewerParticipantId)?.index ?? null
        : null;
    const isModerating = moderating;

    const myWrongGuesses =
      state.config.mode === "free_for_all" && viewerParticipantId
        ? state.attempts
            .filter(
              (attempt) =>
                attempt.participantId === viewerParticipantId &&
                attempt.kind === "wrong" &&
                attempt.guess.length > 0,
            )
            .map((attempt) => attempt.guess)
        : [];

    const playerView: RiddlesPlayerView = {
      phase: state.phase,
      mode: state.config.mode,
      modeLabel,
      riddleIndex: state.riddleIndex,
      riddleNumber,
      totalRiddles,
      paused: state.paused,
      timerEndsAt,
      timerTotalSeconds,
      remainingMsWhenPaused,
      hintsEnabled: state.config.hintsEnabled,
      hintRevealed: state.hintRevealed,
      currentRiddle,
      turnHolder,
      attempts,
      reveal,
      viewerId: viewerParticipantId ?? "",
      viewerTeamIndex,
      isGm: viewer.isGm,
      isModerating,
      canActAsGm,
      canAnswerNow: isCompeting && viewerCanAnswerNow(state, viewerParticipantId, me),
      canRequestHint: viewerCanRequestHint(state, viewer, viewerParticipantId, me),
      canPassNow:
        state.config.mode !== "free_for_all" &&
        isCompeting &&
        viewerCanAnswerNow(state, viewerParticipantId, me) &&
        !moderating,
      myWrongGuesses,
      moderatorSecret:
        viewer.kind === "participant" && viewer.isGm && viewer.gmMode === "moderating"
          ? buildModeratorSecret(state)
          : null,
      players,
      teams,
      awards: state.awards,
      summaryText: state.summaryText,
    };
    return playerView;
  },

  getLeaderboard(state): LeaderboardSnapshot | null {
    const subtitle =
      state.phase === "finished"
        ? "Final results"
        : state.phase === "intro"
          ? "Waiting to start"
          : `Riddle ${Math.min(state.riddleIndex + 1, Math.max(1, state.riddles.length))} of ${state.riddles.length}`;

    if (state.config.mode === "teams") {
      const baseRows = state.teams
        .filter((team) => isActiveTeam(state, team))
        .map((team) => {
          const memberIds = activeTeamMemberIds(state, team);
          return {
            id: team.id,
            label: team.name,
            teamId: team.id,
            teamName: team.name,
            teamColor: team.color,
            memberIds,
            memberCount: memberIds.length,
            score: team.score,
            solves: team.solves,
            steals: team.steals,
            streak: team.streak,
          };
        })
        .sort(
          (a, b) =>
            b.score - a.score || b.solves - a.solves || a.label.localeCompare(b.label),
        );
      const ranked = rankScoreEntries(baseRows, state.previousRanks);
      const entries: LeaderboardEntry[] = ranked.map((row) => ({
        id: row.id,
        label: row.label,
        teamId: row.teamId,
        teamName: row.teamName,
        teamColor: row.teamColor,
        memberIds: row.memberIds,
        score: row.score,
        delta: 0,
        rank: row.rank,
        ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
        streak: row.streak,
        meta: {
          solves: row.solves,
          steals: row.steals,
          memberCount: row.memberCount,
        },
      }));
      return {
        title: "Riddle Me This Standings",
        subtitle,
        unit: "pts",
        mode: "team",
        entries,
      };
    }

    const baseRows = Object.values(state.players)
      .filter((player) => isActivePlayerInStandings(state, player.participantId))
      .map((player) => {
        const participant = state.roster[player.participantId];
        if (!participant) return null;
        return {
          id: player.participantId,
          label: participant.nickname,
          avatarColor: participant.avatarColor,
          avatarIcon: participant.avatarIcon,
          score: player.score,
          solves: player.solves,
          steals: player.steals,
          streak: player.streak,
          bestStreak: player.bestStreak,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort(
        (a, b) =>
          b.score - a.score || b.solves - a.solves || a.label.localeCompare(b.label),
      );
    const ranked = rankScoreEntries(baseRows, state.previousRanks);
    const entries: LeaderboardEntry[] = ranked.map((row) => ({
      id: row.id,
      label: row.label,
      avatarColor: row.avatarColor,
      avatarIcon: row.avatarIcon,
      score: row.score,
      delta: 0,
      rank: row.rank,
      ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
      streak: row.streak,
      meta: {
        solves: row.solves,
        steals: row.steals,
        bestStreak: row.bestStreak,
      },
    }));
    return {
      title: "Riddle Me This Standings",
      subtitle,
      unit: "pts",
      mode: "individual",
      entries,
    };
  },

  isFinished(state) {
    return state.phase === "finished";
  },
});
