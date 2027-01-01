import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  Difficulty,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  TabooCard,
  TeamPreset,
} from "@raucous/shared";
import { TabooCardSchema, TEAM_PRESETS } from "@raucous/shared";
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
  isAnyGm,
  isCompetingParticipant,
  isModeratingGm,
  rankScoreEntries,
  shuffleArray,
} from "@raucous/game-sdk";

import {
  DEFAULT_TABOO_CONFIG,
  summarizeTurnCards,
  TABOO_GAME_ID,
  TABOO_MANIFEST,
  TabooActionSchema,
  TabooConfigSchema,
} from "../shared/index.js";
import type {
  TabooAction,
  TabooCardOutcome,
  TabooCardView,
  TabooClueGiverPublic,
  TabooConfig,
  TabooLastBuzzPublic,
  TabooPhase,
  TabooPlayerPublic,
  TabooPodiumView,
  TabooTeamPublic,
  TabooTurnCardRecordPublic,
  TabooView,
  TabooViewerRole,
} from "../shared/index.js";
import {
  getBuiltinTabooPack,
  isPlayableTabooCard,
  TABOO_BUILTIN_PACKS,
} from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const TABOO_TURN_TIMER_ID = "turn";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface TabooRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
  /** Squad the participant competed on before switching to moderating mid-game. */
  formerTeamId?: string;
  /** True only when that former squad already had points when they stepped out. */
  formerTeamScored?: boolean;
}

export interface TabooTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastTurnDelta: number;
}

export interface TabooTurnCardRecord {
  cardId: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  outcome: TabooCardOutcome;
  buzzedByParticipantId?: string;
  buzzedByName?: string;
  pointsDelta: number;
}

export interface TabooState {
  phase: TabooPhase;
  config: TabooConfig;
  packTitles: string[];
  roster: TabooRosterEntry[];
  teams: TabooTeamState[];
  /** Participants who actually competed during this match (incl. 0-pt players). */
  playedParticipantIds: string[];
  /** Team ids, one per scheduled turn (rounds × teams). */
  turnQueue: string[];
  turnIndex: number;
  /** Turns that actually ran to completion (never counts skipped dead slots). */
  completedTurns: number;
  currentTeamId: string | null;
  currentClueGiverId: string | null;
  /** How many turns each team has entered, used to rotate clue-givers. */
  teamTurnCursors: Record<string, number>;
  /** Monotonic counter bumped whenever a card is drawn or resolved. */
  cardSequence: number;
  deck: TabooCard[];
  discard: TabooCard[];
  currentCard: TabooCard | null;
  paused: boolean;
  turnHistory: TabooTurnCardRecord[];
  lastBuzz: TabooLastBuzzPublic | null;
  buzzCounts: Record<string, number>;
  totalGotIt: number;
  totalTaboo: number;
  totalPassed: number;
  bestTurnPoints: number;
  bestTurnTeamId: string | null;
  /** Best single-turn delta recorded per team id, cleared when a squad retires. */
  bestTurnByTeam: Record<string, number>;
  turnStartScores: Record<string, number>;
  previousRanks: Record<string, number>;
  lastDeltas: Record<string, number>;
  podium: TabooPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: TabooConfig): TabooConfig {
  const parsed = TabooConfigSchema.safeParse(input);
  if (parsed.success) {
    return parsed.data;
  }
  return {
    ...DEFAULT_TABOO_CONFIG,
    packIds: [...DEFAULT_TABOO_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): TabooRosterEntry {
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

function cloneCard(card: TabooCard): TabooCard {
  return {
    id: card.id,
    word: card.word,
    forbidden: [...card.forbidden],
    category: card.category,
    difficulty: card.difficulty,
  };
}

function cloneConfig(config: TabooConfig): TabooConfig {
  return {
    ...config,
    packIds: [...config.packIds],
    ...(config.teamNames ? { teamNames: [...config.teamNames] } : {}),
    ...(config.teamAssignments ? { teamAssignments: { ...config.teamAssignments } } : {}),
  };
}

function cloneState(state: TabooState): TabooState {
  return {
    ...state,
    config: cloneConfig(state.config),
    packTitles: [...state.packTitles],
    roster: state.roster.map((p) => ({ ...p })),
    teams: state.teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
    playedParticipantIds: [...state.playedParticipantIds],
    turnQueue: [...state.turnQueue],
    teamTurnCursors: { ...state.teamTurnCursors },
    deck: state.deck.map(cloneCard),
    discard: state.discard.map(cloneCard),
    currentCard: state.currentCard ? cloneCard(state.currentCard) : null,
    turnHistory: state.turnHistory.map((r) => ({ ...r })),
    lastBuzz: state.lastBuzz ? { ...state.lastBuzz } : null,
    buzzCounts: { ...state.buzzCounts },
    bestTurnByTeam: { ...state.bestTurnByTeam },
    turnStartScores: { ...state.turnStartScores },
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

function createTeamFromPreset(
  preset: TeamPreset,
  config: TabooConfig,
  presetIndex: number,
): TabooTeamState {
  const customName = config.teamNames?.[presetIndex]?.trim();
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

function clearFormerTeamHistory(entry: TabooRosterEntry): void {
  delete entry.formerTeamId;
  entry.formerTeamScored = false;
}

/** Keep derived Best Turn fields in sync with the live squads' best-turn map. */
function syncBestTurn(state: TabooState): void {
  let bestPoints = 0;
  let bestTeamId: string | null = null;
  for (const team of state.teams) {
    const points = state.bestTurnByTeam[team.id] ?? 0;
    if (points > bestPoints) {
      bestPoints = points;
      bestTeamId = team.id;
    }
  }
  state.bestTurnPoints = bestPoints;
  state.bestTurnTeamId = bestTeamId;
}

function clearStaleTeamHistory(
  state: TabooState,
  teamId: string,
  exceptParticipantId?: string,
): void {
  delete state.previousRanks[teamId];
  delete state.lastDeltas[teamId];
  delete state.turnStartScores[teamId];
  delete state.bestTurnByTeam[teamId];
  for (const entry of state.roster) {
    if (entry.id === exceptParticipantId) continue;
    if (entry.formerTeamId === teamId) clearFormerTeamHistory(entry);
  }
  if (state.currentTeamId === teamId) {
    state.currentTeamId = null;
  }
  syncBestTurn(state);
}

/**
 * Record a moderator's old squad only once the match has started, and only mark
 * it as scored when that squad actually had points at the moment they stepped
 * out. Intro-only moderators never earn a former-team link.
 */
function recordModeratorFormerTeam(
  state: TabooState,
  entry: TabooRosterEntry,
  prevTeam: TabooTeamState | undefined,
): void {
  if (state.phase === "intro" || !prevTeam) {
    clearFormerTeamHistory(entry);
    return;
  }
  entry.formerTeamId = prevTeam.id;
  entry.formerTeamScored = prevTeam.score > 0;
}

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshSquad(state: TabooState): TabooTeamState | null {
  const usedIds = new Set(state.teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let fresh: TabooTeamState | null = null;
  if (presetIndex >= 0) {
    const preset = TEAM_PRESETS[presetIndex];
    if (preset) fresh = createTeamFromPreset(preset, state.config, presetIndex);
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
      ...createTeamFromPreset(fallback, state.config, 0),
      id,
      name: `${fallback.name} ${suffix}`,
    };
  }
  if (!fresh) return null;
  clearStaleTeamHistory(state, fresh.id);
  return fresh;
}

function buildTeams(
  config: TabooConfig,
  competing: readonly TabooRosterEntry[],
): TabooTeamState[] {
  if (competing.length === 0) return [];

  const targetCount = Math.max(
    1,
    Math.min(config.teamCount, competing.length, TEAM_PRESETS.length),
  );
  const teams: TabooTeamState[] = TEAM_PRESETS.slice(0, targetCount).map((preset, index) =>
    createTeamFromPreset(preset, config, index),
  );
  if (teams.length === 0) return [];

  const teamById = new Map(teams.map((t) => [t.id, t] as const));
  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  // Explicit GM assignments first.
  for (const p of competing) {
    const targetId = assignments[p.id];
    if (!targetId) continue;
    const team = teamById.get(targetId);
    if (!team) continue;
    if (assigned.has(p.id)) continue;
    team.memberIds.push(p.id);
    assigned.add(p.id);
  }

  // Then balance remaining players into the smallest team.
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

  return teams.filter((team) => team.memberIds.length > 0);
}

function buildTurnQueue(teams: readonly TabooTeamState[], roundsPerTeam: number): string[] {
  const queue: string[] = [];
  if (teams.length === 0) return queue;
  const rounds = Math.max(1, roundsPerTeam);
  for (let r = 0; r < rounds; r += 1) {
    for (const team of teams) {
      queue.push(team.id);
    }
  }
  return queue;
}

function assignParticipantToSmallestTeam(state: TabooState, participantId: string): void {
  if (state.teams.length === 0) {
    const competing = state.roster.filter((p) => p.competing);
    state.teams = buildTeams(state.config, competing);
    for (const team of state.teams) {
      clearStaleTeamHistory(state, team.id);
    }
    return;
  }
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return;

  const preferredId = state.config.teamAssignments?.[participantId];
  const preferred = preferredId ? state.teams.find((team) => team.id === preferredId) : undefined;
  if (preferred) {
    preferred.memberIds.push(participantId);
    return;
  }

  // Never auto-balance a newcomer onto a retained score-only squad (no
  // competing members but carried points) — they would inherit prior points
  // (R5-05). Freshly created empty squads stay eligible for normal balancing.
  const eligible = state.teams.filter(
    (team) => !(teamCompetingMemberCount(state, team) === 0 && team.score > 0),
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

function teamCompetingMemberCount(state: TabooState, team: TabooTeamState): number {
  let count = 0;
  for (const id of team.memberIds) {
    const entry = state.roster.find((p) => p.id === id);
    if (entry !== undefined && entry.competing) count += 1;
  }
  return count;
}

/**
 * Give a participant returning from moderating back to playing their original
 * squad. Prefer the squad they left; if it was pruned while empty, recreate it
 * (up to the configured squad count) instead of collapsing two squads into one.
 */
function placeReturningCompetitor(
  state: TabooState,
  participantId: string,
  formerTeamId: string | undefined,
  isReturning = true,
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
      const restored = createTeamFromPreset(preset, state.config, presetIndex);
      restored.memberIds.push(participantId);
      state.teams.push(restored);
      state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      // Clear stale links for OTHER roster entries, never the returning player.
      clearStaleTeamHistory(state, restored.id, participantId);
      return;
    }
  }
  if (isReturning || state.phase === "final_podium") {
    // Returning from a pruned 0-pt squad (whether formerTeamId was a synthetic
    // `squad-N`, full active slots, OR cleared by `clearStaleTeamHistory` when a
    // fresh/restored squad reused its preset id): never merge into a rival squad
    // that already has points — join a 0-pt squad if mid-game, or mint a fresh
    // 0-pt squad (and on final_podium, always mint a fresh 0-pt squad).
    if (state.phase !== "final_podium") {
      const zeroScoreSquads = state.teams.filter((team) => team.score === 0);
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
    const fresh = createFreshSquad(state);
    if (fresh) {
      fresh.memberIds.push(participantId);
      state.teams.push(fresh);
      if (teamPresetIndex(fresh.id) >= 0) {
        state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      }
      return;
    }
  }
  assignParticipantToSmallestTeam(state, participantId);
}

/**
 * True when a still-in-room former member of the squad switched to moderating
 * after the squad earned points, so the scored squad must stay on the board.
 */
function teamHasRetainedScorer(state: TabooState, teamId: string): boolean {
  return state.roster.some(
    (p) =>
      p.formerTeamId === teamId &&
      p.formerTeamScored === true &&
      !p.competing,
  );
}

/** Roster members still credited for a squad's score (R3-01). */
function creditedMemberIdsForTeam(state: TabooState, team: TabooTeamState): string[] {
  const ids = new Set<string>();
  for (const id of team.memberIds) {
    if (state.roster.some((p) => p.id === id)) ids.add(id);
  }
  if (team.score > 0) {
    for (const p of state.roster) {
      if (
        p.formerTeamId === team.id &&
        p.formerTeamScored === true &&
        !p.competing
      ) {
        ids.add(p.id);
      }
    }
  }
  return [...ids];
}

/** Re-expand and rebalance teams against the competing roster (intro/start only). */
function syncTeamsWithRoster(state: TabooState): void {
  for (const team of state.teams) {
    team.memberIds = team.memberIds.filter((id) => {
      const entry = state.roster.find((p) => p.id === id);
      return entry !== undefined && entry.competing;
    });
  }
  const keptTeams: TabooTeamState[] = [];
  for (const team of state.teams) {
    if (
      team.memberIds.length > 0 ||
      (team.score > 0 && teamHasRetainedScorer(state, team.id))
    ) {
      keptTeams.push(team);
    } else {
      delete state.bestTurnByTeam[team.id];
    }
  }
  state.teams = keptTeams;
  syncBestTurn(state);

  const competing = state.roster.filter((p) => p.competing);
  const targetCount = Math.max(
    0,
    Math.min(state.config.teamCount, competing.length, TEAM_PRESETS.length),
  );

  while (state.teams.length < targetCount) {
    const usedIds = new Set(state.teams.map((t) => t.id));
    const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
    if (presetIndex < 0) break;
    const preset = TEAM_PRESETS[presetIndex];
    if (!preset) break;
    clearStaleTeamHistory(state, preset.id);
    state.teams.push(createTeamFromPreset(preset, state.config, presetIndex));
  }

  for (const p of competing) {
    if (state.teams.some((team) => team.memberIds.includes(p.id))) continue;
    assignParticipantToSmallestTeam(state, p.id);
  }

  state.teams = state.teams.filter((team) => team.memberIds.length > 0);
}

function snapshotTeamScores(state: TabooState): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const team of state.teams) {
    scores[team.id] = team.score;
  }
  return scores;
}

function computeRanksFromScores(
  state: TabooState,
  scores: Record<string, number>,
): Record<string, number> {
  const ranked = rankScoreEntries(
    state.teams.map((team) => ({ id: team.id, score: scores[team.id] ?? 0 })),
  );
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

function syncDeltas(state: TabooState): void {
  const deltas: Record<string, number> = {};
  for (const team of state.teams) {
    const start = state.turnStartScores[team.id] ?? team.score;
    const delta = team.score - start;
    team.lastTurnDelta = delta;
    if (delta !== 0) deltas[team.id] = delta;
  }
  state.lastDeltas = deltas;
}

function resetTurnDeltas(state: TabooState): void {
  for (const team of state.teams) {
    team.lastTurnDelta = 0;
  }
  state.lastDeltas = {};
}

function competingTeamMembers(state: TabooState, teamId: string): TabooRosterEntry[] {
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return [];
  const members: TabooRosterEntry[] = [];
  for (const id of team.memberIds) {
    const entry = state.roster.find((p) => p.id === id && p.competing);
    if (entry) members.push(entry);
  }
  return members;
}

function teamHasCompetingMembers(state: TabooState, teamId: string): boolean {
  return competingTeamMembers(state, teamId).length > 0;
}

function findNextValidTurnIndex(state: TabooState, fromIndex: number): number | null {
  for (let i = Math.max(0, fromIndex); i < state.turnQueue.length; i += 1) {
    const teamId = state.turnQueue[i];
    if (!teamId) continue;
    if (teamHasCompetingMembers(state, teamId)) return i;
  }
  return null;
}

function pickReplacementClueGiver(state: TabooState): string | null {
  if (!state.currentTeamId) return null;
  const members = competingTeamMembers(state, state.currentTeamId);
  if (members.length === 0) return null;
  const connected = members.find((m) => m.connected);
  return (connected ?? members[0])?.id ?? null;
}

function enterHandoffSlot(state: TabooState, index: number): boolean {
  const teamId = state.turnQueue[index];
  if (!teamId) return false;
  const members = competingTeamMembers(state, teamId);
  if (members.length === 0) return false;

  const cursor = state.teamTurnCursors[teamId] ?? 0;
  state.teamTurnCursors = { ...state.teamTurnCursors, [teamId]: cursor + 1 };

  const picked = members[cursor % members.length] ?? members[0];
  const connectedPick =
    picked && !picked.connected ? (members.find((m) => m.connected) ?? picked) : picked;

  state.turnIndex = index;
  state.currentTeamId = teamId;
  state.currentClueGiverId = connectedPick?.id ?? null;
  state.phase = "handoff";
  state.currentCard = null;
  state.paused = false;
  state.turnHistory = [];
  state.lastBuzz = null;
  resetTurnDeltas(state);
  return state.currentClueGiverId !== null;
}

function rebuildIntroQueue(state: TabooState): void {
  state.turnQueue = buildTurnQueue(state.teams, state.config.roundsPerTeam);
  state.turnIndex = 0;
  state.completedTurns = 0;
  state.currentTeamId = null;
  state.currentClueGiverId = null;
  state.teamTurnCursors = {};
}

/* -------------------------------------------------------------------------- */
/* Deck loading & drawing                                                     */
/* -------------------------------------------------------------------------- */

function builtinFallbackCards(packId?: string): TabooCard[] {
  const pack: ContentPackFull<TabooCard> | undefined =
    (packId ? getBuiltinTabooPack(packId) : null) ?? TABOO_BUILTIN_PACKS[0];
  if (!pack) return [];
  return pack.items.filter((item) => isPlayableTabooCard(item)).map(cloneCard);
}

/**
 * Cards from the configured pack(s), used to recycle the deck once every card
 * has been played. Built-in fallback cards are only a last resort for an empty
 * custom pack — never injected just because a tiny custom pack ran out.
 */
function configuredPackCards(ctx: GameContext, config: TabooConfig): TabooCard[] {
  const { cards } = loadDeckCards(ctx, config);
  if (cards.length > 0) return cards;
  return builtinFallbackCards(config.packIds[0]);
}

function loadDeckCards(
  ctx: GameContext,
  config: TabooConfig,
): { cards: TabooCard[]; packTitles: string[] } {
  const collected: TabooCard[] = [];
  const titles: string[] = [];
  const seenIds = new Set<string>();

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== TABOO_GAME_ID) return false;
    let addedAny = false;
    for (const raw of pack.items) {
      const parsed = TabooCardSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      const card: TabooCard = {
        id: item.id,
        word: item.word.trim(),
        forbidden: item.forbidden.map((word) => word.trim()),
        category: item.category.trim(),
        difficulty: item.difficulty,
      };
      if (!isPlayableTabooCard(card)) continue;
      if (seenIds.has(card.id)) continue;
      seenIds.add(card.id);
      collected.push(card);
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
    // Fall back to the first playable pack exposed by the provider.
    for (const meta of ctx.packs.listPacks(TABOO_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (collected.length === 0) {
    // Last resort: always guarantee a playable built-in deck.
    addPack(TABOO_BUILTIN_PACKS[0]);
  }

  return { cards: collected, packTitles: titles };
}

/** Draw the opening card for a turn (no active card to discard yet). */
function drawOpeningCard(state: TabooState, ctx: GameContext): TabooCard | null {
  let deck = state.deck;
  let discard = state.discard;

  if (deck.length === 0) {
    if (discard.length > 0) {
      deck = shuffleArray(discard, ctx.random);
      discard = [];
    } else {
      const fallback = configuredPackCards(ctx, state.config);
      if (fallback.length === 0) return null;
      deck = shuffleArray(fallback, ctx.random);
    }
  }

  const card = deck[0];
  if (!card) return null;
  state.deck = deck.slice(1);
  state.discard = discard;
  return cloneCard(card);
}

/**
 * Draw the next card after a card resolves. The just-resolved card only enters
 * the discard pile AFTER the draw so it can never be redrawn immediately.
 */
function drawNextCardAfterResolution(
  state: TabooState,
  ctx: GameContext,
  resolvedCard: TabooCard,
): TabooCard | null {
  let deck = state.deck;
  let discard = state.discard;

  if (deck.length === 0) {
    const hasOtherDiscard = discard.some((card) => card.id !== resolvedCard.id);
    if (hasOtherDiscard) {
      deck = shuffleArray(discard, ctx.random);
      discard = [];
    } else {
      // Deck and discard are empty (or only hold the just-resolved card):
      // recycle the configured pack's cards instead of injecting built-ins.
      const fallback = configuredPackCards(ctx, state.config);
      if (fallback.length === 0) return null;
      deck = shuffleArray(fallback, ctx.random);
      discard = [];
    }
  }

  // Avoid showing the exact same card twice in a row if alternatives exist.
  if (deck.length > 1 && deck[0]?.id === resolvedCard.id) {
    const swapIndex = 1 + Math.floor(ctx.random() * (deck.length - 1));
    const first = deck[0];
    const other = deck[swapIndex];
    if (first && other) {
      deck[0] = other;
      deck[swapIndex] = first;
    }
  } else if (deck.length === 1 && deck[0]?.id === resolvedCard.id) {
    const alternatives = configuredPackCards(ctx, state.config).filter(
      (card) => card.id !== resolvedCard.id,
    );
    if (alternatives.length > 0) {
      const extra = alternatives[Math.floor(ctx.random() * alternatives.length)];
      if (extra) {
        deck = [...deck, cloneCard(extra)];
      }
    }
  }

  const nextCard = deck[0];
  if (!nextCard) return null;
  state.deck = deck.slice(1);
  state.discard = [...discard, cloneCard(resolvedCard)];
  return cloneCard(nextCard);
}

/* -------------------------------------------------------------------------- */
/* Turn summary, podium & finish                                              */
/* -------------------------------------------------------------------------- */

function enterTurnSummary(state: TabooState): void {
  state.phase = "turn_summary";
  state.paused = false;
  state.completedTurns += 1;
  if (state.currentCard) {
    state.discard = [...state.discard, cloneCard(state.currentCard)];
    state.currentCard = null;
  }
  state.previousRanks = computeRanksFromScores(state, state.turnStartScores);
  syncDeltas(state);

  if (state.currentTeamId) {
    const team = state.teams.find((t) => t.id === state.currentTeamId);
    if (team) {
      const delta = team.score - (state.turnStartScores[team.id] ?? 0);
      state.bestTurnByTeam = {
        ...state.bestTurnByTeam,
        [team.id]: Math.max(state.bestTurnByTeam[team.id] ?? 0, delta),
      };
      syncBestTurn(state);
    }
  }
}

interface PodiumOutcome {
  podium: TabooPodiumView;
  result: GameFinalResult;
}

/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedTabooMatch(state: TabooState, participantId: string): boolean {
  if (state.playedParticipantIds.includes(participantId)) return true;
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return true;
  const entry = state.roster.find((p) => p.id === participantId);
  // Only a still-current former link to a squad that actually scored counts;
  // intro-only moderators (even if they buzzed as referee) and cleared/zero-score
  // ex-members never do.
  return entry?.formerTeamId !== undefined && entry.formerTeamScored === true;
}

function computePodiumOutcome(state: TabooState): PodiumOutcome {
  const highlights: Array<{ label: string; value: string }> = [];
  const standings: GameStandingResult[] = [];

  const rankedTeams = rankScoreEntries(
    state.teams.map((team) => ({ id: team.id, score: team.score, team })),
  );

  for (const row of rankedTeams) {
    const team = row.team;
    const memberIds = creditedMemberIdsForTeam(state, team);
    for (const memberId of memberIds) {
      standings.push({
        participantId: memberId,
        rawScore: row.score,
        rank: row.rank,
        teamId: team.id,
        teamName: team.name,
      });
    }
  }

  const winners = rankedTeams.filter((row) => row.rank === 1);
  const winnerNames = winners.map((row) => row.team.name);
  const topScore = winners[0]?.score ?? 0;

  let winnerLabel: string;
  let summary: string;
  if (winnerNames.length === 0) {
    winnerLabel = "No winner";
    summary = "No teams were on the board — rematch time!";
  } else if (topScore <= 0) {
    winnerLabel = "No points scored";
    summary = "No team landed a point this game — rematch time!";
  } else if (winnerNames.length === 1) {
    winnerLabel = winnerNames[0] ?? "No winner";
    summary = `${winnerNames[0] ?? "Nobody"} won with ${topScore} ${topScore === 1 ? "point" : "points"}!`;
  } else {
    winnerLabel = `${winnerNames.join(" & ")} tie`;
    summary = `${winnerNames.join(" & ")} tied at ${topScore}!`;
  }

  highlights.push({ label: "Cards Cleared", value: String(state.totalGotIt) });
  highlights.push({ label: "Taboo Buzzes", value: String(state.totalTaboo) });

  let topBuzzer: { name: string; count: number } | null = null;
  for (const entry of state.roster) {
    const count = state.buzzCounts[entry.id] ?? 0;
    if (count <= 0) continue;
    if (!topBuzzer || count > topBuzzer.count) {
      topBuzzer = { name: entry.nickname, count };
    }
  }
  if (topBuzzer) {
    highlights.push({
      label: "Top Buzzer",
      value: `${topBuzzer.name} (${topBuzzer.count})`,
    });
  }

  let bestTurnTeam: TabooTeamState | undefined;
  let bestTurnPoints = 0;
  for (const team of state.teams) {
    const points = state.bestTurnByTeam[team.id] ?? 0;
    if (points > bestTurnPoints) {
      bestTurnPoints = points;
      bestTurnTeam = team;
    }
  }
  if (bestTurnTeam && bestTurnPoints > 0) {
    highlights.push({
      label: "Best Turn",
      value: `${bestTurnTeam.name} (+${bestTurnPoints})`,
    });
  }

  highlights.push({
    label: "Teams",
    value: `${state.teams.length} ${state.teams.length === 1 ? "squad" : "squads"}`,
  });

  const podium: TabooPodiumView = { winnerLabel, summary, highlights };
  const result: GameFinalResult = {
    gameId: TABOO_GAME_ID,
    standings,
    summary,
    highlights,
  };

  return { podium, result };
}

function finishGame(state: TabooState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "final_podium";
  state.podium = podium;
  state.currentCard = null;
  state.paused = false;
  state.turnHistory = [];
  state.lastBuzz = null;
  state.currentTeamId = null;
  state.currentClueGiverId = null;
  if (!state.committed) {
    state.committed = true;
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "cue_sound", cue: "fanfare" });
}

/* -------------------------------------------------------------------------- */
/* Roster / team event helpers                                                */
/* -------------------------------------------------------------------------- */

function rememberPlayedParticipant(state: TabooState, participantId: string): void {
  if (state.phase === "intro" || state.phase === "final_podium") return;
  if (!state.playedParticipantIds.includes(participantId)) {
    state.playedParticipantIds.push(participantId);
  }
}

function addCompetingParticipant(state: TabooState, participantId: string): void {
  // Brand-new late joiners and never-competing moderators never enter the
  // finished match, but a real played competitor restored on the podium keeps
  // their squad membership and credited standings (R8-02).
  if (state.phase === "final_podium" && !hasPlayedTabooMatch(state, participantId)) {
    return;
  }
  const entry = state.roster.find((p) => p.id === participantId);
  const formerTeamId = entry?.formerTeamId;
  const isReturning =
    Boolean(formerTeamId) || state.playedParticipantIds.includes(participantId);
  if (entry) clearFormerTeamHistory(entry);

  if (state.phase === "intro") {
    if (formerTeamId) {
      placeReturningCompetitor(state, participantId, formerTeamId, true);
    }
    syncTeamsWithRoster(state);
    rebuildIntroQueue(state);
    return;
  }

  if (!state.teams.some((team) => team.memberIds.includes(participantId))) {
    placeReturningCompetitor(state, participantId, formerTeamId, isReturning);
  }
  if (
    state.phase === "handoff" &&
    state.currentClueGiverId === null &&
    state.currentTeamId !== null
  ) {
    state.currentClueGiverId = pickReplacementClueGiver(state);
  }
}

/** Remove a participant's team membership and keep turn state coherent. */
function removeCompetitorFromGame(
  state: TabooState,
  participantId: string,
): { effects: GameEffect[] } {
  const effects: GameEffect[] = [];

  for (const team of state.teams) {
    team.memberIds = team.memberIds.filter((id) => id !== participantId);
  }
  const keptTeams: TabooTeamState[] = [];
  for (const team of state.teams) {
    if (
      team.memberIds.length > 0 ||
      (team.score > 0 && teamHasRetainedScorer(state, team.id))
    ) {
      keptTeams.push(team);
    } else {
      delete state.bestTurnByTeam[team.id];
    }
  }
  state.teams = keptTeams;
  syncBestTurn(state);

  if (state.phase === "intro") {
    rebuildIntroQueue(state);
    return { effects };
  }

  const wasClueGiver = state.currentClueGiverId === participantId;
  const handoffTeamInvalid =
    state.phase === "handoff" &&
    (state.currentTeamId === null ||
      !state.teams.some((team) => team.id === state.currentTeamId));
  if (!wasClueGiver && !handoffTeamInvalid) {
    if (state.phase === "turn_summary" && state.currentTeamId) {
      const teamStillExists = state.teams.some((team) => team.id === state.currentTeamId);
      if (!teamStillExists) state.currentTeamId = null;
    }
    return { effects };
  }
  if (!wasClueGiver && handoffTeamInvalid) {
    const replacement = pickReplacementClueGiver(state);
    if (replacement) {
      state.currentClueGiverId = replacement;
      return { effects };
    }
    const nextIndex = findNextValidTurnIndex(state, state.turnIndex + 1);
    if (nextIndex !== null && enterHandoffSlot(state, nextIndex)) {
      return { effects };
    }
    finishGame(state, effects);
    return { effects };
  }

  if (state.phase === "turn") {
    enterTurnSummary(state);
    state.currentClueGiverId = null;
    if (
      state.currentTeamId &&
      !state.teams.some((team) => team.id === state.currentTeamId)
    ) {
      state.currentTeamId = null;
    }
    effects.push({ type: "clear_timer", timerId: TABOO_TURN_TIMER_ID });
    effects.push({ type: "cue_sound", cue: "buzz" });
    return { effects };
  }

  if (state.phase === "handoff") {
    const replacement = pickReplacementClueGiver(state);
    if (replacement) {
      state.currentClueGiverId = replacement;
      return { effects };
    }
    const nextIndex = findNextValidTurnIndex(state, state.turnIndex + 1);
    if (nextIndex !== null && enterHandoffSlot(state, nextIndex)) {
      return { effects };
    }
    // No playable turns remain — finish cleanly instead of stranding handoff.
    finishGame(state, effects);
    return { effects };
  }

  if (state.phase === "turn_summary") {
    state.currentClueGiverId = null;
    if (
      state.currentTeamId &&
      !state.teams.some((team) => team.id === state.currentTeamId)
    ) {
      state.currentTeamId = null;
    }
  }
  return { effects };
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: TabooConfig,
): TransitionResult<TabooState> {
  const config = normalizeConfig(configInput);
  const { cards, packTitles } = loadDeckCards(ctx, config);
  const deck = shuffleArray(cards, ctx.random);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const competing = roster.filter((p) => p.competing);
  const teams = buildTeams(config, competing);
  const turnQueue = buildTurnQueue(teams, config.roundsPerTeam);

  const state: TabooState = {
    phase: "intro",
    config,
    packTitles,
    roster,
    teams,
    playedParticipantIds: [],
    turnQueue,
    turnIndex: 0,
    completedTurns: 0,
    currentTeamId: null,
    currentClueGiverId: null,
    teamTurnCursors: {},
    cardSequence: 0,
    deck,
    discard: [],
    currentCard: null,
    paused: false,
    turnHistory: [],
    lastBuzz: null,
    buzzCounts: {},
    totalGotIt: 0,
    totalTaboo: 0,
    totalPassed: 0,
    bestTurnPoints: 0,
    bestTurnTeamId: null,
    bestTurnByTeam: {},
    turnStartScores: {},
    previousRanks: {},
    lastDeltas: {},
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
  state: TabooState,
  actor: GameActor,
  action: TabooAction,
): TransitionResult<TabooState> {
  switch (action.type) {
    case "start_game":
      return handleStartGame(state, actor, action.expectedPhase);
    case "start_turn":
      return handleStartTurn(ctx, state, actor, action.expectedPhase);
    case "got_it":
      return handleGotIt(ctx, state, actor, action);
    case "buzz_taboo":
      return handleBuzzTaboo(ctx, state, actor, action);
    case "pass":
      return handlePass(ctx, state, actor, action);
    case "pause_timer":
      return handlePauseTimer(state, actor);
    case "resume_timer":
      return handleResumeTimer(state, actor);
    case "end_turn":
      return handleEndTurn(state, actor, action.expectedPhase);
    case "next_turn":
      return handleNextTurn(state, actor, action.expectedPhase, action.expectedTurnIndex);
    case "end_game":
      return handleEndGame(state, actor);
    case "gm_shuffle_teams":
      return handleGmShuffleTeams(ctx, state, actor);
    case "gm_assign_team":
      return handleGmAssignTeam(state, actor, action.participantId, action.teamId);
    default:
      return { state, error: "Unknown taboo action." };
  }
}

function handleStartGame(
  state: TabooState,
  actor: GameActor,
  expectedPhase?: TabooPhase,
): TransitionResult<TabooState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    // Stale tap or timer race — drop it quietly.
    return { state };
  }
  if (state.phase !== "intro") {
    return { state, error: "The game has already started." };
  }
  const next = cloneState(state);
  syncTeamsWithRoster(next);
  if (next.teams.length === 0) {
    return { state, error: "At least one competing player is needed to start." };
  }

  next.turnQueue = buildTurnQueue(next.teams, next.config.roundsPerTeam);
  next.turnIndex = 0;
  next.completedTurns = 0;
  next.teamTurnCursors = {};
  next.currentTeamId = null;
  next.currentClueGiverId = null;

  const firstIndex = findNextValidTurnIndex(next, 0);
  if (firstIndex === null) {
    return { state, error: "At least one competing player is needed to start." };
  }

  const firstTeamId = next.turnQueue[firstIndex];
  const firstMembers = firstTeamId ? competingTeamMembers(next, firstTeamId) : [];
  const pickedFirst = firstMembers[0];
  const firstClueGiver =
    pickedFirst && !pickedFirst.connected
      ? (firstMembers.find((m) => m.connected) ?? pickedFirst)
      : pickedFirst;

  const actorEntry = next.roster.find((p) => p.id === actor.participantId);
  if (!actor.isGm) {
    if (actor.participantId !== firstClueGiver?.id) {
      return { state, error: "Only the GM or the first clue-giver can start the game." };
    }
    if (actorEntry && !actorEntry.competing) {
      return { state, error: "Only the GM or a competing player can start the game." };
    }
  }

  if (!enterHandoffSlot(next, firstIndex)) {
    return { state, error: "At least one competing player is needed to start." };
  }

  next.playedParticipantIds = next.roster
    .filter((p) => p.competing)
    .map((p) => p.id);

  return { state: next };
}

function handleStartTurn(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
  expectedPhase?: TabooPhase,
): TransitionResult<TabooState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase === "turn") {
    return { state, error: "The turn is already in progress." };
  }
  if (state.phase !== "handoff") {
    return { state, error: "The turn is not waiting to start." };
  }
  const clueGiver = state.currentClueGiverId
    ? state.roster.find((p) => p.id === state.currentClueGiverId)
    : undefined;
  if (!state.currentClueGiverId || !clueGiver || !clueGiver.competing) {
    return { state, error: "No clue-giver is assigned for this turn." };
  }
  if (!clueGiver.connected) {
    return {
      state,
      error: "Wait for the clue-giver to reconnect or skip to the next team.",
    };
  }
  if (actor.participantId !== state.currentClueGiverId && !actor.isGm) {
    return { state, error: "Only the clue-giver or a GM can start this turn." };
  }

  const next = cloneState(state);
  const card = drawOpeningCard(next, ctx);
  if (!card) {
    return { state, error: "No cards are available for this turn." };
  }

  next.phase = "turn";
  next.currentCard = card;
  next.cardSequence = state.cardSequence + 1;
  next.turnHistory = [];
  next.paused = false;
  next.lastBuzz = null;
  next.turnStartScores = snapshotTeamScores(next);
  resetTurnDeltas(next);

  return {
    state: next,
    effects: [
      {
        type: "schedule_timer",
        timerId: TABOO_TURN_TIMER_ID,
        durationMs: next.config.turnSeconds * 1000,
        label: "Turn timer",
      },
      { type: "cue_sound", cue: "turn_start" },
    ],
  };
}

type TabooCardGuardedAction = {
  expectedCardSequence?: number;
  expectedCardId?: string;
};

/** Reject stale in-flight card actions that target a card already resolved. */
function checkCardGuard(
  state: TabooState,
  action: TabooCardGuardedAction,
): TransitionResult<TabooState> | null {
  if (
    action.expectedCardSequence !== undefined &&
    action.expectedCardSequence !== state.cardSequence
  ) {
    return { state, error: "That card was already resolved." };
  }
  if (
    action.expectedCardId !== undefined &&
    action.expectedCardId !== state.currentCard?.id
  ) {
    return { state, error: "That card was already resolved." };
  }
  return null;
}

function handleGotIt(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
  action: Extract<TabooAction, { type: "got_it" }>,
): TransitionResult<TabooState> {
  if (state.phase !== "turn" || !state.currentCard) {
    return { state, error: "There is no active card to score." };
  }
  if (state.paused) {
    return { state, error: "The turn is paused — resume before scoring." };
  }
  const stale = checkCardGuard(state, action);
  if (stale) return stale;
  if (actor.participantId !== state.currentClueGiverId && !isModeratingActor(actor)) {
    return { state, error: "Only the clue-giver or a moderating GM can mark Got It." };
  }

  const team = state.currentTeamId
    ? state.teams.find((t) => t.id === state.currentTeamId)
    : undefined;
  if (!team) {
    return { state, error: "No active team for this turn." };
  }

  const next = cloneState(state);
  const card = next.currentCard;
  if (!card) {
    return { state, error: "There is no active card to score." };
  }
  const nextTeam = next.teams.find((t) => t.id === next.currentTeamId);
  if (!nextTeam) {
    return { state, error: "No active team for this turn." };
  }

  nextTeam.score += 1;
  next.totalGotIt += 1;
  next.cardSequence = state.cardSequence + 1;
  next.turnHistory = [
    ...next.turnHistory,
    {
      cardId: card.id,
      word: card.word,
      category: card.category,
      difficulty: card.difficulty,
      outcome: "got_it",
      pointsDelta: 1,
    },
  ];
  syncDeltas(next);

  const drawn = drawNextCardAfterResolution(next, ctx, card);
  if (!drawn) {
    next.currentCard = null;
    enterTurnSummary(next);
    return {
      state: next,
      effects: [
        { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
        { type: "cue_sound", cue: "buzz" },
      ],
    };
  }
  next.currentCard = drawn;
  return { state: next, effects: [{ type: "cue_sound", cue: "correct" }] };
}

function handlePass(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
  action: Extract<TabooAction, { type: "pass" }>,
): TransitionResult<TabooState> {
  if (state.phase !== "turn" || !state.currentCard) {
    return { state, error: "There is no active card to pass." };
  }
  if (state.paused) {
    return { state, error: "The turn is paused — resume before passing." };
  }
  const stale = checkCardGuard(state, action);
  if (stale) return stale;
  if (actor.participantId !== state.currentClueGiverId && !isModeratingActor(actor)) {
    return { state, error: "Only the clue-giver or a moderating GM can pass." };
  }

  const passesUsed = summarizeTurnCards(state.turnHistory).passed;
  if (state.config.passLimit >= 0 && passesUsed >= state.config.passLimit) {
    return { state, error: "No passes remaining this turn." };
  }

  const next = cloneState(state);
  const card = next.currentCard;
  if (!card) {
    return { state, error: "There is no active card to pass." };
  }

  next.totalPassed += 1;
  next.cardSequence = state.cardSequence + 1;
  next.turnHistory = [
    ...next.turnHistory,
    {
      cardId: card.id,
      word: card.word,
      category: card.category,
      difficulty: card.difficulty,
      outcome: "passed",
      pointsDelta: 0,
    },
  ];

  const drawn = drawNextCardAfterResolution(next, ctx, card);
  if (!drawn) {
    next.currentCard = null;
    enterTurnSummary(next);
    return {
      state: next,
      effects: [
        { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
        { type: "cue_sound", cue: "buzz" },
      ],
    };
  }
  next.currentCard = drawn;
  return { state: next, effects: [{ type: "cue_sound", cue: "skip" }] };
}

function handleBuzzTaboo(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
  action: Extract<TabooAction, { type: "buzz_taboo" }>,
): TransitionResult<TabooState> {
  if (state.phase !== "turn" || !state.currentCard) {
    return { state, error: "There is no active card to buzz." };
  }
  if (state.paused) {
    return { state, error: "The turn is paused — resume before buzzing." };
  }
  const stale = checkCardGuard(state, action);
  if (stale) return stale;

  const moderating = isModeratingActor(actor);
  const actorEntry = state.roster.find((p) => p.id === actor.participantId);
  if (!moderating) {
    if (!actorEntry || !actorEntry.competing) {
      return { state, error: "Only the opposing team can buzz TABOO!" };
    }
    const actorTeam = state.teams.find((team) => team.memberIds.includes(actor.participantId));
    const actorTeamId = actorTeam?.id ?? null;
    if (state.currentTeamId === null || actorTeamId === state.currentTeamId) {
      return { state, error: "Only the opposing team can buzz TABOO!" };
    }
  }

  const team = state.currentTeamId
    ? state.teams.find((t) => t.id === state.currentTeamId)
    : undefined;
  if (!team) {
    return { state, error: "No active team for this turn." };
  }

  const next = cloneState(state);
  const card = next.currentCard;
  if (!card) {
    return { state, error: "There is no active card to buzz." };
  }
  const nextTeam = next.teams.find((t) => t.id === next.currentTeamId);
  if (!nextTeam) {
    return { state, error: "No active team for this turn." };
  }

  const penalty = next.config.tabooPenalty;
  const prevScore = nextTeam.score;
  if (penalty > 0) {
    nextTeam.score = Math.max(0, nextTeam.score - penalty);
  }
  const actualDelta = nextTeam.score - prevScore;

  const buzzerName = actorEntry?.nickname ?? "Referee";
  const record: TabooTurnCardRecord = {
    cardId: card.id,
    word: card.word,
    category: card.category,
    difficulty: card.difficulty,
    outcome: "taboo",
    buzzedByParticipantId: actor.participantId,
    buzzedByName: buzzerName,
    pointsDelta: actualDelta,
  };

  next.totalTaboo += 1;
  next.cardSequence = state.cardSequence + 1;
  next.buzzCounts = {
    ...next.buzzCounts,
    [actor.participantId]: (next.buzzCounts[actor.participantId] ?? 0) + 1,
  };
  next.lastBuzz = {
    buzzerId: actor.participantId,
    buzzerName,
    at: ctx.now,
  };
  next.turnHistory = [...next.turnHistory, record];
  syncDeltas(next);

  const message =
    actualDelta < 0
      ? `TABOO! ${buzzerName} buzzed ${nextTeam.name} (${actualDelta})`
      : penalty > 0
        ? `TABOO! ${buzzerName} buzzed ${nextTeam.name} (floored at 0)`
        : `TABOO! ${buzzerName} buzzed ${nextTeam.name}`;

  const effects: GameEffect[] = [
    { type: "cue_sound", cue: "buzz" },
    { type: "toast", message, level: "warning", audience: "all" },
  ];

  const drawn = drawNextCardAfterResolution(next, ctx, card);
  if (!drawn) {
    next.currentCard = null;
    enterTurnSummary(next);
    effects.push({ type: "clear_timer", timerId: TABOO_TURN_TIMER_ID });
    effects.push({ type: "cue_sound", cue: "buzz" });
    return { state: next, effects };
  }
  next.currentCard = drawn;
  return { state: next, effects };
}

function handlePauseTimer(state: TabooState, actor: GameActor): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause the timer." };
  }
  if (state.phase !== "turn") {
    return { state, error: "There is no active turn to pause." };
  }
  if (state.paused) {
    return { state, error: "The timer is already paused." };
  }
  const next = cloneState(state);
  next.paused = true;
  return { state: next, effects: [{ type: "pause_timer", timerId: TABOO_TURN_TIMER_ID }] };
}

function handleResumeTimer(state: TabooState, actor: GameActor): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can resume the timer." };
  }
  if (state.phase !== "turn") {
    return { state, error: "There is no active turn to resume." };
  }
  if (!state.paused) {
    return { state, error: "The timer is not paused." };
  }
  const next = cloneState(state);
  next.paused = false;
  const clueGiver = next.currentClueGiverId
    ? next.roster.find((p) => p.id === next.currentClueGiverId)
    : undefined;
  if (!clueGiver || !clueGiver.connected) {
    // The clue-giver went offline while the turn was paused — close it cleanly
    // instead of resuming a turn nobody can lead.
    enterTurnSummary(next);
    next.currentClueGiverId = null;
    return {
      state: next,
      effects: [
        { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
        { type: "cue_sound", cue: "buzz" },
      ],
    };
  }
  return { state: next, effects: [{ type: "resume_timer", timerId: TABOO_TURN_TIMER_ID }] };
}

function handleEndTurn(
  state: TabooState,
  actor: GameActor,
  expectedPhase?: TabooPhase,
): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can end the turn." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase !== "turn") {
    return { state, error: "There is no active turn to end." };
  }
  const next = cloneState(state);
  enterTurnSummary(next);
  return {
    state: next,
    effects: [
      { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
      { type: "cue_sound", cue: "buzz" },
    ],
  };
}

function handleNextTurn(
  state: TabooState,
  actor: GameActor,
  expectedPhase?: TabooPhase,
  expectedTurnIndex?: number,
): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (expectedTurnIndex !== undefined && expectedTurnIndex !== state.turnIndex) {
    // Stale double-tap from an earlier turn — drop it quietly.
    return { state };
  }
  if (state.phase === "final_podium") {
    return { state, error: "The game is already finished." };
  }
  if (state.phase !== "turn_summary" && state.phase !== "handoff") {
    return { state, error: "Finish the current turn before continuing." };
  }
  if (expectedTurnIndex === undefined && state.phase === "handoff") {
    // Legacy callers without a turn-index guard may only skip a handoff whose
    // clue-giver is offline, never an active connected clue-giver.
    const clueGiver = state.currentClueGiverId
      ? state.roster.find((p) => p.id === state.currentClueGiverId)
      : undefined;
    if (clueGiver?.connected) {
      return {
        state,
        error: "The clue-giver is connected — wait for them to start the turn.",
      };
    }
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];
  const nextIndex = findNextValidTurnIndex(next, next.turnIndex + 1);
  if (nextIndex === null) {
    finishGame(next, effects);
    return { state: next, effects };
  }
  if (!enterHandoffSlot(next, nextIndex)) {
    finishGame(next, effects);
    return { state: next, effects };
  }
  return { state: next, effects };
}

function handleEndGame(state: TabooState, actor: GameActor): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can end the game." };
  }
  if (state.phase === "final_podium") {
    return { state, error: "The game is already finished." };
  }
  const next = cloneState(state);
  const effects: GameEffect[] = [];
  if (next.phase === "turn") {
    effects.push({ type: "clear_timer", timerId: TABOO_TURN_TIMER_ID });
  }
  finishGame(next, effects);
  return { state: next, effects };
}

function handleGmShuffleTeams(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can shuffle teams." };
  }
  if (state.phase !== "intro") {
    return { state, error: "Teams can only be shuffled during the intro." };
  }

  const next = cloneState(state);
  const competingIds = next.roster.filter((p) => p.competing).map((p) => p.id);
  if (competingIds.length === 0) {
    syncTeamsWithRoster(next);
    rebuildIntroQueue(next);
    return { state: next };
  }

  const targetCount = Math.max(
    1,
    Math.min(next.config.teamCount, competingIds.length, TEAM_PRESETS.length),
  );
  const usedIds = new Set(next.teams.map((team) => team.id));
  const teams = [...next.teams];
  // Re-expand configured team slots if prior assignments collapsed them.
  while (teams.length < targetCount) {
    const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
    if (presetIndex < 0) break;
    const preset = TEAM_PRESETS[presetIndex];
    if (!preset) break;
    clearStaleTeamHistory(next, preset.id);
    teams.push(createTeamFromPreset(preset, next.config, presetIndex));
    usedIds.add(preset.id);
  }
  if (teams.length === 0) {
    return { state, error: "No teams are available to shuffle." };
  }

  for (const team of teams) {
    team.memberIds = [];
  }
  const shuffled = shuffleArray(competingIds, ctx.random);
  shuffled.forEach((id, index) => {
    const team = teams[index % teams.length];
    if (team) team.memberIds.push(id);
  });
  next.teams = teams.filter((team) => team.memberIds.length > 0);
  rebuildIntroQueue(next);
  return { state: next };
}

function handleGmAssignTeam(
  state: TabooState,
  actor: GameActor,
  participantId: string,
  teamId: string,
): TransitionResult<TabooState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can move players between teams." };
  }
  if (state.phase !== "intro") {
    return { state, error: "Teams can only be changed during the intro." };
  }
  const entry = state.roster.find((p) => p.id === participantId);
  if (!entry) {
    return { state, error: "Participant not found." };
  }
  if (!entry.competing) {
    return { state, error: "That participant is not competing." };
  }
  const target = state.teams.find((team) => team.id === teamId);
  if (!target) {
    return { state, error: "Team not found." };
  }

  const next = cloneState(state);
  const nextTarget = next.teams.find((team) => team.id === teamId);
  if (!nextTarget) {
    return { state, error: "Team not found." };
  }
  const currentTeam = next.teams.find((team) => team.memberIds.includes(participantId));
  if (currentTeam?.id === teamId) {
    return { state: next };
  }

  for (const team of next.teams) {
    team.memberIds = team.memberIds.filter((id) => id !== participantId);
  }
  nextTarget.memberIds.push(participantId);
  next.teams = next.teams.filter((team) => team.memberIds.length > 0);
  rebuildIntroQueue(next);
  return { state: next };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  state: TabooState,
  timerId: string,
): TransitionResult<TabooState> {
  if (timerId !== TABOO_TURN_TIMER_ID) {
    return { state };
  }
  if (state.phase !== "turn") {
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
      { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
      { type: "cue_sound", cue: "buzz" },
    ],
  };
}

export function handleParticipantChange(
  state: TabooState,
  event: ParticipantEvent,
): TransitionResult<TabooState> {
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const entry = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((p) => p.id === entry.id);
      if (existingIndex >= 0) {
        const previous = next.roster[existingIndex];
        const currentTeam = next.teams.find((team) => team.memberIds.includes(entry.id));
        if (!entry.competing) {
          if (currentTeam) {
            recordModeratorFormerTeam(next, entry, currentTeam);
          } else if (previous?.formerTeamId) {
            entry.formerTeamId = previous.formerTeamId;
            entry.formerTeamScored = previous.formerTeamScored === true;
          }
        } else if (previous?.formerTeamId) {
          entry.formerTeamId = previous.formerTeamId;
          entry.formerTeamScored = previous.formerTeamScored === true;
        }
        if (next.phase === "final_podium" && previous) {
          entry.competing = previous.competing;
        }
        next.roster[existingIndex] = entry;
        if (previous && previous.competing && !entry.competing) {
          const { effects } = removeCompetitorFromGame(next, entry.id);
          if (next.phase === "final_podium") {
            next.podium = computePodiumOutcome(next).podium;
          }
          return { state: next, effects: effects.length > 0 ? effects : undefined };
        }
        if (previous && !previous.competing && entry.competing) {
          addCompetingParticipant(next, entry.id);
        }
        if (entry.competing) rememberPlayedParticipant(next, entry.id);
      } else {
        if (next.phase === "final_podium") entry.competing = false;
        next.roster.push(entry);
        if (entry.competing) {
          addCompetingParticipant(next, entry.id);
          rememberPlayedParticipant(next, entry.id);
        }
      }
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next };
    }

    case "reconnected": {
      const entry = state.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state };
      const next = cloneState(state);
      const nextEntry = next.roster.find((p) => p.id === event.participantId);
      if (nextEntry) nextEntry.connected = true;
      return { state: next };
    }

    case "disconnected": {
      const entry = state.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state };
      const next = cloneState(state);
      const nextEntry = next.roster.find((p) => p.id === event.participantId);
      if (nextEntry) nextEntry.connected = false;

      if (next.currentClueGiverId === event.participantId) {
        if (next.phase === "turn") {
          if (next.paused) {
            // GM-paused turn: leave it intact so the host decides how to proceed;
            // resuming with an offline clue-giver closes it gracefully.
            return { state: next };
          }
          enterTurnSummary(next);
          return {
            state: next,
            effects: [
              { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
              { type: "cue_sound", cue: "buzz" },
            ],
          };
        }
        if (next.phase === "handoff" && next.currentTeamId) {
          const members = competingTeamMembers(next, next.currentTeamId).filter(
            (m) => m.connected && m.id !== event.participantId,
          );
          const replacement = members[0];
          if (replacement) {
            next.currentClueGiverId = replacement.id;
          }
        }
      }
      return { state: next };
    }

    case "gm_changed": {
      const entry = state.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state };
      const next = cloneState(state);
      const nextEntry = next.roster.find((p) => p.id === event.participantId);
      if (!nextEntry) return { state };
      const wasCompeting = nextEntry.competing;
      nextEntry.isGm = event.isGm;
      nextEntry.gmMode = event.gmMode;
      const desiredCompeting = isCompetingParticipant({
        isGm: event.isGm,
        gmMode: event.gmMode,
      });
      nextEntry.competing =
        next.phase === "final_podium" &&
        desiredCompeting &&
        !wasCompeting &&
        !hasPlayedTabooMatch(state, nextEntry.id)
          ? false
          : desiredCompeting;

      if (nextEntry.competing) rememberPlayedParticipant(next, nextEntry.id);

      if (wasCompeting && !nextEntry.competing) {
        const currentTeam = next.teams.find((team) => team.memberIds.includes(nextEntry.id));
        recordModeratorFormerTeam(next, nextEntry, currentTeam);
        const { effects } = removeCompetitorFromGame(next, nextEntry.id);
        if (next.phase === "final_podium") {
          next.podium = computePodiumOutcome(next).podium;
        }
        return { state: next, effects: effects.length > 0 ? effects : undefined };
      }
      if (!wasCompeting && nextEntry.competing) {
        addCompetingParticipant(next, nextEntry.id);
      }
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next };
    }

    case "left": {
      const participantId = event.participantId;
      const existed = state.roster.some((p) => p.id === participantId);
      const next = cloneState(state);
      next.roster = next.roster.filter((p) => p.id !== participantId);
      if (!existed && !next.teams.some((team) => team.memberIds.includes(participantId))) {
        return { state: next };
      }
      const { effects } = removeCompetitorFromGame(next, participantId);
      if (next.phase === "turn_summary" && next.currentClueGiverId === participantId) {
        next.currentClueGiverId = null;
      }
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret-card isolation)                                  */
/* -------------------------------------------------------------------------- */

export function projectState(state: TabooState, viewer: StateViewer): TabooView {
  const isParticipant = viewer.kind === "participant";
  const stage = viewer.kind === "stage";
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

  const myTeam = isParticipant
    ? state.teams.find((team) => team.memberIds.includes(viewer.participantId))
    : undefined;
  const myTeamId = myTeam?.id ?? null;

  const isCurrentClueGiver =
    isParticipant &&
    state.currentClueGiverId !== null &&
    viewer.participantId === state.currentClueGiverId;

  // Buzzer Police: any competing player whose team is NOT the active team.
  const isBuzzerPolice =
    isParticipant &&
    !moderating &&
    isCompeting &&
    state.currentTeamId !== null &&
    myTeamId !== state.currentTeamId;

  let viewerRole: TabooViewerRole;
  if (stage) viewerRole = "stage";
  else if (moderating) viewerRole = "moderator";
  else if (isCurrentClueGiver) viewerRole = "clue_giver";
  else if (isBuzzerPolice) viewerRole = "buzzer_police";
  else viewerRole = "guesser";

  // SECURITY INVARIANT:
  // currentCard is ONLY exposed during `turn` to the clue-giver, opposing-team
  // buzzer police, or a MODERATING GM. Never to own teammates or the Big Screen.
  const canSeeCard =
    !stage &&
    state.phase === "turn" &&
    state.currentCard !== null &&
    (moderating || isCurrentClueGiver || isBuzzerPolice);

  const currentCard: TabooCardView | null =
    canSeeCard && state.currentCard
      ? {
          id: state.currentCard.id,
          word: state.currentCard.word,
          forbidden: [...state.currentCard.forbidden],
          category: state.currentCard.category,
          difficulty: state.currentCard.difficulty,
        }
      : null;

  const counts = summarizeTurnCards(state.turnHistory);
  const passesUsed = counts.passed;
  const passesRemaining =
    state.config.passLimit < 0 ? null : Math.max(0, state.config.passLimit - passesUsed);

  const canSeeHistory =
    state.phase === "turn_summary" ||
    (state.phase === "turn" && !stage && (moderating || isCurrentClueGiver));
  const turnHistory: TabooTurnCardRecordPublic[] = canSeeHistory
    ? state.turnHistory.map((record) => ({ ...record }))
    : [];

  const canAwardGotIt =
    !stage &&
    state.phase === "turn" &&
    !state.paused &&
    state.currentCard !== null &&
    (moderating || isCurrentClueGiver);
  const canPass = canAwardGotIt && (passesRemaining === null || passesRemaining > 0);
  const canBuzzTaboo =
    !stage &&
    state.phase === "turn" &&
    !state.paused &&
    state.currentCard !== null &&
    (moderating || isBuzzerPolice);
  const clueGiverEntry = state.currentClueGiverId
    ? state.roster.find((p) => p.id === state.currentClueGiverId)
    : undefined;
  const clueGiverConnected = clueGiverEntry?.connected === true;
  const canStartTurn =
    !stage &&
    state.phase === "handoff" &&
    clueGiverConnected &&
    (anyGm || isCurrentClueGiver);

  let activeClueGiver: TabooClueGiverPublic | null = null;
  if (clueGiverEntry) {
    const team = state.teams.find((t) => t.memberIds.includes(clueGiverEntry.id));
    activeClueGiver = {
      id: clueGiverEntry.id,
      nickname: clueGiverEntry.nickname,
      avatarColor: clueGiverEntry.avatarColor,
      avatarIcon: clueGiverEntry.avatarIcon,
      ...(team ? { teamId: team.id, teamName: team.name, teamColor: team.hex } : {}),
    };
  }

  const teams: TabooTeamPublic[] = state.teams.map((team) => ({
    id: team.id,
    name: team.name,
    colorId: team.colorId,
    hex: team.hex,
    memberIds: [...team.memberIds],
    score: team.score,
    lastTurnDelta: team.lastTurnDelta,
  }));

  const players: TabooPlayerPublic[] = state.roster.map((p) => {
    const team = state.teams.find((t) => t.memberIds.includes(p.id));
    return {
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
      teamId: team?.id ?? null,
      teamName: team?.name ?? null,
      teamColor: team?.hex ?? null,
      isCompeting: p.competing,
      isGm: p.isGm,
      isModerating: p.isGm && p.gmMode === "moderating",
      connected: p.connected,
    };
  });

  const currentTeam = state.currentTeamId
    ? state.teams.find((t) => t.id === state.currentTeamId)
    : undefined;

  const queueLength = state.turnQueue.length;
  // Count only turns whose team still has competing members so eliminated
  // teams don't leave stale totals or a bogus "Next Team's Turn" CTA.
  const playableIndices: number[] = [];
  for (let i = 0; i < state.turnQueue.length; i += 1) {
    const teamId = state.turnQueue[i];
    if (teamId && teamHasCompetingMembers(state, teamId)) playableIndices.push(i);
  }
  const playableSet = new Set(playableIndices);
  const remainingPlayableAfterCurrent = playableIndices.filter(
    (i) => i > state.turnIndex,
  ).length;
  // completedTurns is monotonic (incremented only when a turn truly wraps), so
  // skipped empty-team slots never inflate the total or jump the turn number.
  const completedTurns = Math.max(0, state.completedTurns);
  const currentSlotIsPlayable = playableSet.has(state.turnIndex);
  let turnNumber: number;
  let totalTurns: number;
  if (state.phase === "turn_summary" || state.phase === "final_podium") {
    turnNumber = Math.max(1, completedTurns);
    totalTurns = Math.max(1, completedTurns + remainingPlayableAfterCurrent);
  } else {
    // handoff / turn / intro / letter: current slot is the turn being played.
    const currentCounts = currentSlotIsPlayable ? 1 : 0;
    totalTurns = Math.max(1, completedTurns + currentCounts + remainingPlayableAfterCurrent);
    turnNumber = Math.min(totalTurns, completedTurns + 1);
  }
  turnNumber = Math.max(1, turnNumber);
  const hasNextPlayableTurn =
    findNextValidTurnIndex(state, state.turnIndex + 1) !== null;
  const totalRounds = Math.max(1, state.config.roundsPerTeam);
  const perRound =
    queueLength > 0 ? Math.max(1, Math.round(queueLength / totalRounds)) : 1;
  const roundNumber = Math.min(totalRounds, Math.floor(state.turnIndex / perRound) + 1);

  return {
    phase: state.phase,
    viewerRole,
    config: cloneConfig(state.config),
    packTitles: [...state.packTitles],
    roundNumber,
    totalRounds,
    turnIndex: state.turnIndex,
    turnNumber,
    totalTurns,
    hasNextPlayableTurn,
    paused: state.paused,
    teams,
    players,
    currentTeamId: state.currentTeamId,
    currentTeamName: currentTeam?.name ?? null,
    currentTeamColor: currentTeam?.hex ?? null,
    activeClueGiver,
    isCurrentClueGiver,
    currentCard,
    cardSequence: state.cardSequence,
    turnGotItCount: counts.gotIt,
    turnTabooCount: counts.taboo,
    turnPassedCount: counts.passed,
    passesUsed,
    passesRemaining,
    canPass,
    canBuzzTaboo,
    canAwardGotIt,
    canStartTurn,
    turnHistory,
    lastBuzz: state.lastBuzz ? { ...state.lastBuzz } : null,
    myTeamId,
    myTeamName: myTeam?.name ?? null,
    myTeamColor: myTeam?.hex ?? null,
    isCompeting,
    isModerating: moderating,
    canActAsGm: anyGm,
    podium:
      state.phase === "final_podium" && state.podium
        ? {
            winnerLabel: state.podium.winnerLabel,
            summary: state.podium.summary,
            highlights: state.podium.highlights.map((h) => ({ ...h })),
          }
        : null,
    totalGotIt: state.totalGotIt,
    totalTaboo: state.totalTaboo,
    totalPassed: state.totalPassed,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: TabooState): LeaderboardSnapshot {
  const rankedTeams = rankScoreEntries(
    state.teams.map((team) => ({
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

  // Every player on a team gets their team's score, rank and team details,
  // including a still-in-room former member who scored before moderating.
  const secondaryEntries: LeaderboardEntry[] = [];
  for (const row of rankedTeams) {
    const team = state.teams.find((t) => t.id === row.id);
    if (!team) continue;
    for (const memberId of creditedMemberIdsForTeam(state, team)) {
      const entry = state.roster.find((p) => p.id === memberId);
      if (!entry) continue;
      secondaryEntries.push({
        id: entry.id,
        label: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.hex,
        score: team.score,
        delta: state.lastDeltas[team.id] ?? team.lastTurnDelta ?? 0,
        rank: row.rank,
        ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
        ...(row.rank === 1 && row.score > 0 ? { badge: "Winner" } : {}),
      });
    }
  }

  return {
    title: "Team Standings",
    subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
    unit: "pts",
    mode: "team",
    entries,
    secondaryTitle: "Team Players",
    secondaryEntries,
  };
}

export function isFinished(state: TabooState): boolean {
  return state.phase === "final_podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const tabooServerModule: ServerGameModule<
  TabooConfig,
  TabooState,
  TabooAction,
  TabooView
> = defineServerGameModule({
  manifest: TABOO_MANIFEST,
  configSchema: TabooConfigSchema as unknown as z.ZodType<TabooConfig>,
  defaultConfig: DEFAULT_TABOO_CONFIG,
  actionSchema: TabooActionSchema,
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
