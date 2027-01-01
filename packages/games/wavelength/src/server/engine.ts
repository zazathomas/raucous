import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  Difficulty,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  TeamPreset,
  WavelengthSpectrum,
} from "@raucous/shared";
import { TEAM_PRESETS, WavelengthSpectrumSchema } from "@raucous/shared";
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
  DEFAULT_WAVELENGTH_CONFIG,
  WAVELENGTH_BULLSEYE_RADIUS,
  WAVELENGTH_CLOSE_RADIUS,
  WAVELENGTH_DEFAULT_PACK_IDS,
  WAVELENGTH_GAME_ID,
  WAVELENGTH_MANIFEST,
  WAVELENGTH_NEAR_RADIUS,
  WAVELENGTH_TARGET_MAX,
  WAVELENGTH_TARGET_MIN,
  WavelengthActionSchema,
  WavelengthConfigSchema,
  wavelengthPointsForTier,
  wavelengthTierForDistance,
  wavelengthTierLabel,
} from "../shared/index.js";
import type {
  WavelengthAction,
  WavelengthBetSide,
  WavelengthConfig,
  WavelengthGuessDraftView,
  WavelengthGuessView,
  WavelengthOpposingBetStatus,
  WavelengthPhase,
  WavelengthPlayerPublic,
  WavelengthPodiumView,
  WavelengthPsychicPublic,
  WavelengthRoundResult,
  WavelengthSpectrumPublic,
  WavelengthStealResult,
  WavelengthTeamPublic,
  WavelengthTier,
  WavelengthView,
  WavelengthViewerRole,
} from "../shared/index.js";
import {
  getBuiltinWavelengthPack,
  isPlayableWavelengthSpectrum,
  WAVELENGTH_BUILTIN_PACKS,
} from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const WAVELENGTH_TIMER_ID = "round";

const TIER_RANK: Record<WavelengthTier, number> = {
  miss: 0,
  near: 1,
  close: 2,
  bullseye: 3,
};

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface WavelengthRosterEntry {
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

export interface WavelengthTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  lastRoundDelta: number;
}

export interface WavelengthGuessState {
  position: number | null;
  locked: boolean;
}

export interface WavelengthState {
  phase: WavelengthPhase;
  config: WavelengthConfig;
  packTitles: string[];
  roster: WavelengthRosterEntry[];
  teams: WavelengthTeamState[];
  /** Participants who actually competed during this match (incl. 0-pt players). */
  playedParticipantIds: string[];
  roundIndex: number;
  totalRounds: number;
  activeTeamId: string | null;
  currentPsychicId: string | null;
  soloPsychicCursor: number;
  teamPsychicCursors: Record<string, number>;
  deck: WavelengthSpectrum[];
  discard: WavelengthSpectrum[];
  spectrum: WavelengthSpectrum | null;
  targetPos: number | null;
  clue: string | null;
  /**
   * Participant ids who viewed this round's target as a Moderating GM while the
   * round was active (`clue`, `guess`, or `bet`). Cleared on every new round.
   * Anyone in this list who flips back to Playing (or is demoted from Co-GM) in
   * the same round must sit out the rest of the round — they already saw the
   * secret target.
   */
  roundModeratedByIds: string[];
  /** Solo / fallback personal guesses, keyed by participant id. */
  guesses: Record<string, WavelengthGuessState>;
  /** Teams shared needle draft (0-100). */
  teamDraftPos: number;
  /** True once an active-team guesser has actually moved the shared needle. */
  teamDraftTouched: boolean;
  /** Teams locked final needle (0-100). */
  teamGuessPos: number | null;
  /** Steal bets keyed by opposing team id. */
  bets: Record<string, WavelengthBetSide>;
  fallbackGuess: boolean;
  skippedRound: boolean;
  roundResult: WavelengthRoundResult | null;
  participantScores: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  psychicSynergyTotals: Record<string, number>;
  teamStartScores: Record<string, number>;
  previousRanks: Record<string, number>;
  history: WavelengthRoundResult[];
  podium: WavelengthPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Basic helpers                                                              */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: WavelengthConfig): WavelengthConfig {
  const parsed = WavelengthConfigSchema.safeParse(input);
  if (parsed.success) {
    const data = parsed.data;
    if (data.packIds.length === 0) {
      return { ...data, packIds: [...WAVELENGTH_DEFAULT_PACK_IDS] };
    }
    return data;
  }
  return {
    ...DEFAULT_WAVELENGTH_CONFIG,
    packIds: [...DEFAULT_WAVELENGTH_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): WavelengthRosterEntry {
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

function cloneSpectrum(spectrum: WavelengthSpectrum): WavelengthSpectrum {
  return {
    id: spectrum.id,
    leftLabel: spectrum.leftLabel,
    rightLabel: spectrum.rightLabel,
    category: spectrum.category,
    difficulty: spectrum.difficulty,
    ...(spectrum.hint !== undefined ? { hint: spectrum.hint } : {}),
  };
}

function cloneRoundResult(result: WavelengthRoundResult): WavelengthRoundResult {
  return {
    ...result,
    spectrum: result.spectrum ? cloneSpectrum(result.spectrum) : null,
    guesses: result.guesses.map((g) => ({ ...g })),
    stealResults: result.stealResults.map((s) => ({ ...s })),
  };
}

function cloneConfig(config: WavelengthConfig): WavelengthConfig {
  return {
    ...config,
    packIds: [...config.packIds],
    ...(config.teamNames ? { teamNames: [...config.teamNames] } : {}),
    ...(config.teamAssignments ? { teamAssignments: { ...config.teamAssignments } } : {}),
  };
}

function cloneState(state: WavelengthState): WavelengthState {
  return {
    ...state,
    config: cloneConfig(state.config),
    packTitles: [...state.packTitles],
    roster: state.roster.map((p) => ({ ...p })),
    teams: state.teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
    playedParticipantIds: [...state.playedParticipantIds],
    teamPsychicCursors: { ...state.teamPsychicCursors },
    deck: state.deck.map(cloneSpectrum),
    discard: state.discard.map(cloneSpectrum),
    spectrum: state.spectrum ? cloneSpectrum(state.spectrum) : null,
    roundModeratedByIds: [...state.roundModeratedByIds],
    guesses: Object.fromEntries(
      Object.entries(state.guesses).map(([id, guess]) => [id, { ...guess }]),
    ),
    bets: { ...state.bets },
    roundResult: state.roundResult ? cloneRoundResult(state.roundResult) : null,
    participantScores: { ...state.participantScores },
    participantLastDeltas: { ...state.participantLastDeltas },
    psychicSynergyTotals: { ...state.psychicSynergyTotals },
    teamStartScores: { ...state.teamStartScores },
    previousRanks: { ...state.previousRanks },
    history: state.history.map(cloneRoundResult),
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null,
  };
}

function clampPos(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

function generateTarget(ctx: GameContext): number {
  const raw = ctx.random();
  const clamped = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.5;
  const value = WAVELENGTH_TARGET_MIN + clamped * (WAVELENGTH_TARGET_MAX - WAVELENGTH_TARGET_MIN);
  return Math.min(WAVELENGTH_TARGET_MAX, Math.max(WAVELENGTH_TARGET_MIN, Math.round(value * 10) / 10));
}

function teamPresetName(config: WavelengthConfig, preset: TeamPreset, index: number): string {
  const custom = config.teamNames?.[index]?.trim();
  return custom && custom.length > 0 ? custom : preset.name;
}

function teamPresetIndex(teamId: string): number {
  return TEAM_PRESETS.findIndex((preset) => preset.id === teamId);
}

function clearFormerTeamHistory(entry: WavelengthRosterEntry): void {
  delete entry.formerTeamId;
  entry.formerTeamScored = false;
}

/**
 * Wipe stale team-keyed history and former-member links whenever a fresh,
 * rebuilt, or restored squad claims a preset id.
 */
function clearStaleTeamHistory(
  state: WavelengthState,
  teamId: string,
  exceptParticipantId?: string,
): void {
  delete state.previousRanks[teamId];
  delete state.teamStartScores[teamId];
  for (const entry of state.roster) {
    if (entry.id === exceptParticipantId) continue;
    if (entry.formerTeamId === teamId) clearFormerTeamHistory(entry);
  }
}

function createTeamFromPreset(
  preset: TeamPreset,
  config: WavelengthConfig,
  presetIndex: number,
): WavelengthTeamState {
  return {
    id: preset.id,
    name: teamPresetName(config, preset, presetIndex),
    colorId: preset.colorId,
    hex: preset.hex,
    memberIds: [],
    score: 0,
    lastRoundDelta: 0,
  };
}

function buildTeams(
  config: WavelengthConfig,
  competing: readonly WavelengthRosterEntry[],
): WavelengthTeamState[] {
  if (competing.length === 0) return [];
  const targetCount = Math.max(
    1,
    Math.min(config.teamCount, competing.length, TEAM_PRESETS.length),
  );
  const teams: WavelengthTeamState[] = TEAM_PRESETS.slice(0, targetCount).map((preset, index) =>
    createTeamFromPreset(preset, config, index),
  );
  if (teams.length === 0) return [];

  const teamById = new Map(teams.map((team) => [team.id, team] as const));
  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  for (const p of competing) {
    const targetId = assignments[p.id];
    if (!targetId) continue;
    const team = teamById.get(targetId);
    if (!team) continue;
    if (assigned.has(p.id)) continue;
    team.memberIds.push(p.id);
    assigned.add(p.id);
  }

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

function teamCompetingMemberCount(state: WavelengthState, team: WavelengthTeamState): number {
  let count = 0;
  for (const id of team.memberIds) {
    const entry = state.roster.find((p) => p.id === id);
    if (entry !== undefined && entry.competing) count += 1;
  }
  return count;
}

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshSquad(state: WavelengthState): WavelengthTeamState | null {
  const usedIds = new Set(state.teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let fresh: WavelengthTeamState | null = null;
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

function assignParticipantToSmallestTeam(state: WavelengthState, participantId: string): void {
  if (state.teams.length === 0) {
    state.teams = buildTeams(
      state.config,
      state.roster.filter((p) => p.competing),
    );
    for (const team of state.teams) {
      clearStaleTeamHistory(state, team.id, participantId);
    }
  }
  if (state.teams.length === 0) return;
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return;

  const preferredId = state.config.teamAssignments?.[participantId];
  const preferred = preferredId ? state.teams.find((team) => team.id === preferredId) : undefined;
  if (preferred) {
    if (teamCompetingMemberCount(state, preferred) === 0 && preferred.score === 0) {
      clearStaleTeamHistory(state, preferred.id, participantId);
    }
    preferred.memberIds.push(participantId);
    return;
  }
  // Never auto-balance a newcomer onto a retained score-only squad (no
  // competing members but carried points) — they would inherit prior points
  // (R9-01). Freshly created empty squads stay eligible for normal balancing.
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
  if (teamCompetingMemberCount(state, smallest) === 0 && smallest.score === 0) {
    clearStaleTeamHistory(state, smallest.id, participantId);
  }
  smallest.memberIds.push(participantId);
}

/**
 * Give a participant returning from moderating back to playing their original
 * squad. Prefer the squad they left; if it was pruned while empty, recreate it
 * (up to the configured squad count) instead of collapsing two squads into one.
 */
function placeReturningCompetitor(
  state: WavelengthState,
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
      (team) => teamCompetingMemberCount(state, team) > 0,
    ).length;
    if (preset && activeTeamCount < targetTeamCount) {
      const restored = createTeamFromPreset(preset, state.config, presetIndex);
      restored.memberIds.push(participantId);
      state.teams.push(restored);
      state.teams.sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      clearStaleTeamHistory(state, restored.id, participantId);
      return;
    }
  }
  if (!formerTeamId && state.phase === "podium") {
    // The old squad id was reclaimed by a fresh squad (clearing the stale
    // former-team link). Seat this real 0-pt competitor on their own fresh
    // squad instead of merging them into someone else's scored squad.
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

function getActiveTeam(state: WavelengthState): WavelengthTeamState | undefined {
  if (!state.activeTeamId) return undefined;
  return state.teams.find((team) => team.id === state.activeTeamId);
}

function findRosterEntry(
  state: WavelengthState,
  participantId: string | null,
): WavelengthRosterEntry | undefined {
  if (!participantId) return undefined;
  return state.roster.find((p) => p.id === participantId);
}

function isActiveTeamMember(state: WavelengthState, participantId: string): boolean {
  const active = getActiveTeam(state);
  return active ? active.memberIds.includes(participantId) : false;
}

function isActiveRoundPhase(phase: WavelengthPhase): boolean {
  return phase === "clue" || phase === "guess" || phase === "bet";
}

/**
 * True when a participant moderated this round while it was active and has
 * since returned to Playing (or been demoted from Co-GM). They must sit out
 * the remainder of the round so a memorized target cannot be exploited.
 */
export function isRoundModeratorSittingOut(
  state: WavelengthState,
  participantId: string,
): boolean {
  if (!state.roundModeratedByIds.includes(participantId)) return false;
  const entry = findRosterEntry(state, participantId);
  return entry !== undefined && entry.competing;
}

function trackActiveRoundModerators(state: WavelengthState): void {
  if (!isActiveRoundPhase(state.phase)) return;
  for (const entry of state.roster) {
    if (!entry.isGm || entry.gmMode !== "moderating") continue;
    if (!state.roundModeratedByIds.includes(entry.id)) {
      state.roundModeratedByIds.push(entry.id);
    }
  }
}

function structuralActiveTeammates(state: WavelengthState): WavelengthRosterEntry[] {
  const active = getActiveTeam(state);
  if (!active) return [];
  const out: WavelengthRosterEntry[] = [];
  for (const id of active.memberIds) {
    if (id === state.currentPsychicId) continue;
    const entry = findRosterEntry(state, id);
    if (entry && entry.competing && !isRoundModeratorSittingOut(state, id)) out.push(entry);
  }
  return out;
}

function connectedActiveTeamTeammates(state: WavelengthState): WavelengthRosterEntry[] {
  return structuralActiveTeammates(state).filter((p) => p.connected);
}

function shouldUseFallback(state: WavelengthState): boolean {
  if (state.config.mode !== "teams") return false;
  return connectedActiveTeamTeammates(state).length === 0;
}

function soloGuessers(state: WavelengthState): WavelengthRosterEntry[] {
  return state.roster.filter(
    (p) =>
      p.competing &&
      p.connected &&
      p.id !== state.currentPsychicId &&
      !isRoundModeratorSittingOut(state, p.id),
  );
}

function fallbackGuessers(state: WavelengthState): WavelengthRosterEntry[] {
  const active = getActiveTeam(state);
  return state.roster.filter(
    (p) =>
      p.competing &&
      p.connected &&
      p.id !== state.currentPsychicId &&
      !isRoundModeratorSittingOut(state, p.id) &&
      !(active ? active.memberIds.includes(p.id) : false),
  );
}

/** Who can currently move a needle this phase? */
function currentEligibleGuessers(state: WavelengthState): WavelengthRosterEntry[] {
  if (state.config.mode === "solo") return soloGuessers(state);
  if (state.fallbackGuess) return fallbackGuessers(state);
  return connectedActiveTeamTeammates(state);
}

function allPersonalGuessersLocked(state: WavelengthState): boolean {
  const eligible = currentEligibleGuessers(state);
  if (eligible.length === 0) return true;
  return eligible.every((p) => state.guesses[p.id]?.locked === true);
}

function opposingTeamsWithConnectedMembers(state: WavelengthState): WavelengthTeamState[] {
  return state.teams.filter((team) => {
    if (team.id === state.activeTeamId) return false;
    return team.memberIds.some((id) => {
      const entry = findRosterEntry(state, id);
      return (
        entry !== undefined &&
        entry.competing &&
        entry.connected &&
        !isRoundModeratorSittingOut(state, id)
      );
    });
  });
}

function opposingTeamsWithMembers(state: WavelengthState): WavelengthTeamState[] {
  return state.teams.filter((team) => {
    if (team.id === state.activeTeamId) return false;
    return team.memberIds.some((id) => {
      const entry = findRosterEntry(state, id);
      return entry !== undefined && entry.competing && !isRoundModeratorSittingOut(state, id);
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Deck loading & drawing                                                     */
/* -------------------------------------------------------------------------- */

function loadDeckSpectra(
  ctx: GameContext,
  config: WavelengthConfig,
): { spectra: WavelengthSpectrum[]; packTitles: string[] } {
  const collected: WavelengthSpectrum[] = [];
  const titles: string[] = [];
  const seenIds = new Set<string>();

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== WAVELENGTH_GAME_ID) return false;
    let addedAny = false;
    for (const raw of pack.items) {
      const parsed = WavelengthSpectrumSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      const spectrum: WavelengthSpectrum = {
        id: item.id,
        leftLabel: item.leftLabel.trim(),
        rightLabel: item.rightLabel.trim(),
        category: item.category.trim(),
        difficulty: item.difficulty,
        ...(item.hint !== undefined ? { hint: item.hint.trim() } : {}),
      };
      if (!isPlayableWavelengthSpectrum(spectrum)) continue;
      if (seenIds.has(spectrum.id)) continue;
      seenIds.add(spectrum.id);
      collected.push(spectrum);
      addedAny = true;
    }
    if (addedAny && !titles.includes(pack.title)) {
      titles.push(pack.title);
    }
    return addedAny;
  };

  const requested =
    config.packIds.length > 0 ? config.packIds : [...WAVELENGTH_DEFAULT_PACK_IDS];
  for (const packId of requested) {
    addPack(ctx.packs.getPack(packId));
  }

  if (collected.length === 0) {
    for (const meta of ctx.packs.listPacks(WAVELENGTH_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (collected.length === 0) {
    for (const builtinId of WAVELENGTH_DEFAULT_PACK_IDS) {
      const pack = getBuiltinWavelengthPack(builtinId) ?? WAVELENGTH_BUILTIN_PACKS[0];
      if (addPack(pack)) break;
    }
  }

  if (collected.length === 0) {
    addPack(WAVELENGTH_BUILTIN_PACKS[0]);
  }

  return { spectra: collected, packTitles: titles };
}

function drawSpectrum(state: WavelengthState, ctx: GameContext): WavelengthSpectrum | null {
  let deck = state.deck;
  let discard = state.discard;

  if (deck.length === 0) {
    if (discard.length > 0) {
      deck = shuffleArray(discard, ctx.random);
      discard = [];
    } else {
      const fallbackPack = WAVELENGTH_BUILTIN_PACKS[0];
      if (!fallbackPack) return null;
      deck = shuffleArray(
        fallbackPack.items.filter((item) => isPlayableWavelengthSpectrum(item)),
        ctx.random,
      );
    }
  }

  const spectrum = deck[0];
  if (!spectrum) return null;
  state.deck = deck.slice(1);
  state.discard = discard;
  return cloneSpectrum(spectrum);
}

/* -------------------------------------------------------------------------- */
/* Psychic selection                                                          */
/* -------------------------------------------------------------------------- */

function pickSoloPsychic(state: WavelengthState): string | null {
  const connected = state.roster.filter((p) => p.competing && p.connected);
  const pool = connected.length > 0 ? connected : state.roster.filter((p) => p.competing);
  if (pool.length === 0) return null;
  const cursor = state.soloPsychicCursor % pool.length;
  const picked = pool[cursor];
  state.soloPsychicCursor += 1;
  return picked?.id ?? null;
}

function pickTeamPsychic(state: WavelengthState, teamId: string): string | null {
  const team = state.teams.find((t) => t.id === teamId);
  if (!team) return null;
  const members: WavelengthRosterEntry[] = [];
  for (const id of team.memberIds) {
    const entry = findRosterEntry(state, id);
    if (entry && entry.competing) members.push(entry);
  }
  const connected = members.filter((p) => p.connected);
  const pool = connected.length > 0 ? connected : members;
  if (pool.length === 0) return null;
  const cursor = state.teamPsychicCursors[teamId] ?? 0;
  const picked = pool[cursor % pool.length];
  state.teamPsychicCursors = { ...state.teamPsychicCursors, [teamId]: cursor + 1 };
  return picked?.id ?? null;
}

function findReplacementPsychic(
  state: WavelengthState,
  excludeId: string | null,
): WavelengthRosterEntry | null {
  const active = getActiveTeam(state);
  const pool = state.roster.filter((p) => {
    if (!p.competing || !p.connected) return false;
    if (isRoundModeratorSittingOut(state, p.id)) return false;
    if (excludeId && p.id === excludeId) return false;
    if (state.config.mode === "teams") {
      return active ? active.memberIds.includes(p.id) : false;
    }
    return true;
  });
  return pool[0] ?? null;
}

/**
 * Players eligible for standings: active competitors plus still-in-room players
 * who already scored before switching to moderating (R3-03).
 */
function getScoredRoster(state: WavelengthState): WavelengthRosterEntry[] {
  return state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
}

function computeCurrentRanks(state: WavelengthState): Record<string, number> {
  const rows =
    state.config.mode === "teams"
      ? teamsWithActiveEntries(state).map((team) => ({ id: team.id, score: team.score }))
      : getScoredRoster(state).map((p) => ({
          id: p.id,
          score: state.participantScores[p.id] ?? 0,
        }));
  const ranked = rankScoreEntries(rows);
  const ranks: Record<string, number> = {};
  for (const row of ranked) ranks[row.id] = row.rank;
  return ranks;
}

/* -------------------------------------------------------------------------- */
/* Round lifecycle                                                            */
/* -------------------------------------------------------------------------- */

function startRound(
  ctx: GameContext,
  state: WavelengthState,
  roundIndex: number,
): GameEffect[] {
  const effects: GameEffect[] = [];

  if (state.spectrum) {
    state.discard = [...state.discard, cloneSpectrum(state.spectrum)];
  }

  state.roundIndex = roundIndex;
  state.phase = "clue";
  state.clue = null;
  state.roundModeratedByIds = [];
  state.guesses = {};
  state.teamDraftPos = 50;
  state.teamDraftTouched = false;
  state.teamGuessPos = null;
  state.bets = {};
  state.roundResult = null;
  state.skippedRound = false;

  const spectrum = drawSpectrum(state, ctx);
  state.spectrum = spectrum;
  state.targetPos = spectrum ? generateTarget(ctx) : null;

  for (const team of state.teams) {
    team.lastRoundDelta = 0;
    state.teamStartScores[team.id] = team.score;
  }
  state.participantLastDeltas = {};
  state.previousRanks = computeCurrentRanks(state);

  if (state.config.mode === "teams" && state.teams.length > 0) {
    const rotationTeams = state.teams.filter((team) =>
      team.memberIds.some((id) => {
        const entry = findRosterEntry(state, id);
        return entry !== undefined && entry.competing;
      }),
    );
    const pool = rotationTeams.length > 0 ? rotationTeams : state.teams;
    const active = pool[roundIndex % pool.length];
    state.activeTeamId = active?.id ?? null;
    state.currentPsychicId = active ? pickTeamPsychic(state, active.id) : null;
  } else {
    state.activeTeamId = null;
    state.currentPsychicId = pickSoloPsychic(state);
  }
  state.fallbackGuess = shouldUseFallback(state);
  trackActiveRoundModerators(state);

  effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: WAVELENGTH_TIMER_ID,
    durationMs: state.config.clueTimeSec * 1000,
    label: "Clue timer",
  });
  effects.push({ type: "cue_sound", cue: "turn_start" });

  return effects;
}

function enterBetPhase(state: WavelengthState, effects: GameEffect[]): void {
  state.phase = "bet";
  state.bets = {};
  effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: WAVELENGTH_TIMER_ID,
    durationMs: state.config.betTimeSec * 1000,
    label: "Steal bet timer",
  });
}

function finalizeConnectedGuessDefaults(state: WavelengthState): void {
  if (state.skippedRound) return;
  if (state.config.mode === "teams" && !state.fallbackGuess) return;
  for (const p of currentEligibleGuessers(state)) {
    const rec = state.guesses[p.id];
    if (!rec) {
      state.guesses = { ...state.guesses, [p.id]: { position: 50, locked: false } };
    } else if (rec.position === null) {
      state.guesses = { ...state.guesses, [p.id]: { ...rec, position: 50 } };
    }
  }
}

function finalizePersonalGuessFinals(
  state: WavelengthState,
): Array<{ entry: WavelengthRosterEntry; position: number }> {
  if (state.skippedRound) return [];
  const active = getActiveTeam(state);
  const finals: Array<{ entry: WavelengthRosterEntry; position: number }> = [];
  for (const p of state.roster) {
    if (!p.competing) continue;
    if (isRoundModeratorSittingOut(state, p.id)) continue;
    if (p.id === state.currentPsychicId) continue;
    if (state.config.mode === "teams") {
      if (!state.fallbackGuess) continue;
      if (active && active.memberIds.includes(p.id)) continue;
    }
    const rec = state.guesses[p.id];
    if (!rec && !p.connected) continue;
    const position = clampPos(rec?.position ?? 50);
    finals.push({ entry: p, position });
  }
  return finals;
}

function applyRoundScoring(state: WavelengthState): WavelengthRoundResult {
  const targetPos = state.targetPos ?? 50;
  const spectrum: WavelengthSpectrumPublic | null = state.spectrum
    ? cloneSpectrum(state.spectrum)
    : null;
  const activeTeam = getActiveTeam(state);
  const roundNumber = state.roundIndex + 1;

  if (state.skippedRound) {
    state.participantLastDeltas = {};
    for (const team of state.teams) team.lastRoundDelta = 0;
    return {
      roundNumber,
      spectrum,
      clue: state.clue,
      targetPos: state.targetPos,
      teamGuessPosition: state.teamGuessPos,
      activeTeamId: activeTeam?.id ?? state.activeTeamId,
      activeTeamName: activeTeam?.name ?? null,
      activeTeamColor: activeTeam?.hex ?? null,
      tier: "miss",
      guessPoints: 0,
      synergyPoints: 0,
      guesses: [],
      stealResults: [],
      fallbackGuess: state.fallbackGuess,
      skipped: true,
      summary: "Round skipped — no points awarded.",
    };
  }

  /* ------------------------------ Solo mode ------------------------------ */
  if (state.config.mode === "solo") {
    const finals = finalizePersonalGuessFinals(state);
    const deltas: Record<string, number> = {};
    const guesses: WavelengthGuessView[] = finals.map(({ entry, position }) => {
      const distance = Math.abs(position - targetPos);
      const tier = wavelengthTierForDistance(distance);
      const points = wavelengthPointsForTier(tier);
      if (points > 0) {
        state.participantScores[entry.id] = (state.participantScores[entry.id] ?? 0) + points;
        deltas[entry.id] = (deltas[entry.id] ?? 0) + points;
      }
      return {
        participantId: entry.id,
        nickname: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        position,
        distance,
        tier,
        points,
      };
    });

    let bestTier: WavelengthTier = "miss";
    for (const g of guesses) {
      if (TIER_RANK[g.tier] > TIER_RANK[bestTier]) bestTier = g.tier;
    }
    const guessPoints = guesses.reduce((sum, g) => sum + g.points, 0);

    let synergy = 0;
    if (guesses.length > 0) {
      if (guesses.some((g) => g.tier === "bullseye")) synergy += 2;
      else if (guesses.some((g) => g.tier === "close")) synergy += 1;
      const scoringCount = guesses.filter((g) => g.tier !== "miss").length;
      if (scoringCount > 0 && scoringCount * 2 >= guesses.length) synergy += 1;
      synergy = Math.min(3, synergy);
    }

    if (synergy > 0 && state.currentPsychicId) {
      const psychicEntry = state.roster.find(
        (p) => p.id === state.currentPsychicId && p.competing,
      );
      if (psychicEntry) {
        state.participantScores[psychicEntry.id] =
          (state.participantScores[psychicEntry.id] ?? 0) + synergy;
        deltas[psychicEntry.id] = (deltas[psychicEntry.id] ?? 0) + synergy;
        state.psychicSynergyTotals[psychicEntry.id] =
          (state.psychicSynergyTotals[psychicEntry.id] ?? 0) + synergy;
      }
    }

    state.participantLastDeltas = deltas;
    for (const team of state.teams) team.lastRoundDelta = 0;

    let summary: string;
    if (guesses.length === 0) {
      summary = "No guesses landed — the dial stayed cold.";
    } else if (bestTier === "bullseye") {
      summary = `BULLSEYE! ${guesses.filter((g) => g.tier === "bullseye").length} needle${
        guesses.filter((g) => g.tier === "bullseye").length === 1 ? "" : "s"
      } hit the sweet spot (+4 each).`;
    } else if (bestTier === "close") {
      summary = "Close call! The dial landed just off the bullseye (+3).";
    } else if (bestTier === "near") {
      summary = "Near! The room was in the scoring zone (+2).";
    } else {
      summary = "Way off the dial — nobody landed in a scoring zone.";
    }
    if (synergy > 0) {
      summary += ` Psychic synergy +${synergy}.`;
    }

    return {
      roundNumber,
      spectrum,
      clue: state.clue,
      targetPos: state.targetPos,
      teamGuessPosition: null,
      activeTeamId: null,
      activeTeamName: null,
      activeTeamColor: null,
      tier: bestTier,
      guessPoints,
      synergyPoints: synergy,
      guesses,
      stealResults: [],
      fallbackGuess: false,
      skipped: false,
      summary,
    };
  }

  /* ------------------------------ Teams mode ----------------------------- */
  const team = activeTeam;
  let tier: WavelengthTier = "miss";
  let guessPoints = 0;
  let guesses: WavelengthGuessView[] = [];
  const stealResults: WavelengthStealResult[] = [];

  if (team) {
    if (state.fallbackGuess) {
      const finals = finalizePersonalGuessFinals(state);
      let bestTier: WavelengthTier = "miss";
      guesses = finals.map(({ entry, position }) => {
        const distance = Math.abs(position - targetPos);
        const gTier = wavelengthTierForDistance(distance);
        if (TIER_RANK[gTier] > TIER_RANK[bestTier]) bestTier = gTier;
        return {
          participantId: entry.id,
          nickname: entry.nickname,
          avatarColor: entry.avatarColor,
          avatarIcon: entry.avatarIcon,
          position,
          distance,
          tier: gTier,
          points: wavelengthPointsForTier(gTier),
        };
      });
      tier = bestTier;
      guessPoints = wavelengthPointsForTier(bestTier);
      if (guessPoints > 0) team.score += guessPoints;
    } else {
      const teamPos = clampPos(state.teamGuessPos ?? state.teamDraftPos);
      state.teamGuessPos = teamPos;
      const distance = Math.abs(teamPos - targetPos);
      tier = wavelengthTierForDistance(distance);
      guessPoints = wavelengthPointsForTier(tier);
      if (guessPoints > 0) team.score += guessPoints;

      const blocked = tier === "bullseye";
      for (const [teamId, side] of Object.entries(state.bets)) {
        if (teamId === team.id) continue;
        const betTeam = state.teams.find((t) => t.id === teamId);
        if (!betTeam) continue;
        const correct = side === "left" ? targetPos < teamPos : targetPos >= teamPos;
        const points = correct && !blocked ? 1 : 0;
        if (points > 0) betTeam.score += points;
        stealResults.push({
          teamId,
          teamName: betTeam.name,
          teamColor: betTeam.hex,
          side,
          correct,
          blocked,
          points,
        });
      }
    }
  }

  for (const t of state.teams) {
    const start = state.teamStartScores[t.id] ?? t.score;
    t.lastRoundDelta = t.score - start;
  }
  state.participantLastDeltas = {};

  const teamName = team?.name ?? "No team";
  let summary: string;
  if (!team) {
    summary = "No active team — the dial stayed cold.";
  } else if (tier === "bullseye") {
    const blockedSteals = stealResults.filter((s) => s.blocked && s.correct).length;
    summary = `BULLSEYE! ${teamName} nailed the sweet spot (+${guessPoints}).${
      blockedSteals > 0 ? " Steal bets blocked!" : ""
    }`;
  } else if (state.fallbackGuess) {
    summary = `${teamName}'s lone Psychic leaned on the room — ${wavelengthTierLabel(
      tier,
    )} (${guessPoints > 0 ? `+${guessPoints}` : "0"}).`;
  } else {
    const successful = stealResults.filter((s) => s.points > 0);
    const base = `${teamName} landed ${wavelengthTierLabel(tier)} (${
      guessPoints > 0 ? `+${guessPoints}` : "0"
    }).`;
    summary =
      successful.length > 0
        ? `${base} ${successful.map((s) => s.teamName).join(" & ")} stole +1!`
        : base;
  }

  return {
    roundNumber,
    spectrum,
    clue: state.clue,
    targetPos: state.targetPos,
    teamGuessPosition: state.teamGuessPos,
    activeTeamId: team?.id ?? state.activeTeamId,
    activeTeamName: team?.name ?? null,
    activeTeamColor: team?.hex ?? null,
    tier,
    guessPoints,
    synergyPoints: 0,
    guesses,
    stealResults,
    fallbackGuess: state.fallbackGuess,
    skipped: false,
    summary,
  };
}

function enterRevealPhase(state: WavelengthState, effects: GameEffect[]): void {
  finalizeConnectedGuessDefaults(state);
  if (
    state.config.mode === "teams" &&
    !state.fallbackGuess &&
    !state.skippedRound &&
    state.teamGuessPos === null
  ) {
    state.teamGuessPos = clampPos(state.teamDraftPos);
  }

  const result = applyRoundScoring(state);
  state.roundResult = result;
  state.history = [...state.history, cloneRoundResult(result)];
  state.phase = "reveal";

  effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
  effects.push({ type: "cue_sound", cue: "shutter_reveal" });
  if (result.tier === "bullseye") {
    effects.push({ type: "cue_sound", cue: "fanfare" });
  } else if (result.tier === "close" || result.tier === "near") {
    effects.push({ type: "cue_sound", cue: "correct" });
  } else {
    effects.push({ type: "cue_sound", cue: "wrong" });
  }
}

function advanceFromGuessPhase(state: WavelengthState, effects: GameEffect[]): void {
  if (state.config.mode === "teams" && !state.fallbackGuess) {
    if (state.teamGuessPos === null) {
      state.teamGuessPos = clampPos(state.teamDraftPos);
    }
    const opposing = opposingTeamsWithConnectedMembers(state);
    if (state.config.enableStealBet && opposing.length > 0) {
      enterBetPhase(state, effects);
      return;
    }
  }
  enterRevealPhase(state, effects);
}

/* -------------------------------------------------------------------------- */
/* Podium, leaderboard & finish                                               */
/* -------------------------------------------------------------------------- */

interface PodiumOutcome {
  podium: WavelengthPodiumView;
  result: GameFinalResult;
}

/**
 * True when a still-in-room former member of the squad switched to moderating
 * after the squad earned points, so the scored squad must stay on the board.
 */
function teamHasRetainedScorer(state: WavelengthState, teamId: string): boolean {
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
 * switching to moderating. Kicked/left 0-roster ghost squads stay excluded (R4).
 */
function teamsWithActiveEntries(state: WavelengthState): WavelengthTeamState[] {
  return state.teams.filter(
    (team) =>
      team.memberIds.some((id) => {
        const entry = findRosterEntry(state, id);
        return entry !== undefined && entry.competing;
      }) ||
      (team.score > 0 && teamHasRetainedScorer(state, team.id)),
  );
}

/** Roster members still credited for a squad's score (R3-03). */
function creditedMemberIdsForTeam(
  state: WavelengthState,
  team: WavelengthTeamState,
): string[] {
  const ids = new Set<string>();
  for (const id of team.memberIds) {
    const entry = findRosterEntry(state, id);
    if (entry !== undefined && entry.competing) ids.add(id);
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

function computePodiumOutcome(state: WavelengthState): PodiumOutcome {
  const highlights: Array<{ label: string; value: string }> = [];
  const standings: GameStandingResult[] = [];

  let winnerLabel: string;
  let summary: string;

  if (state.config.mode === "teams") {
    const eligibleTeams = teamsWithActiveEntries(state);
    const rankedTeams = rankScoreEntries(
      eligibleTeams.map((team) => ({ id: team.id, score: team.score, team })),
    );
    for (const row of rankedTeams) {
      const team = row.team;
      for (const memberId of creditedMemberIdsForTeam(state, team)) {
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
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "No squads were on the dial — rematch time!";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "Nobody scored a point this game.";
    } else if (winnerNames.length === 1) {
      winnerLabel = winnerNames[0] ?? "No winner";
      summary = `${winnerNames[0] ?? "Nobody"} tuned in with ${topScore} ${
        topScore === 1 ? "point" : "points"
      }!`;
    } else {
      winnerLabel = `${winnerNames.join(" & ")} tie`;
      summary = `${winnerNames.join(" & ")} tied at ${topScore}!`;
    }
    highlights.push({
      label: "Squads",
      value: `${rankedTeams.length}`,
    });
  } else {
    const scoredRoster = getScoredRoster(state);
    const ranked = rankScoreEntries(
      scoredRoster.map((p) => ({
        id: p.id,
        score: state.participantScores[p.id] ?? 0,
        entry: p,
      })),
    );
    for (const row of ranked) {
      standings.push({
        participantId: row.id,
        rawScore: row.score,
        rank: row.rank,
      });
    }
    const winners = ranked.filter((row) => row.rank === 1);
    const winnerNames = winners.map((row) => row.entry.nickname);
    const topScore = winners[0]?.score ?? 0;
    if (winnerNames.length === 0) {
      winnerLabel = "No winner";
      summary = "Nobody stepped up to the dial — rematch time!";
    } else if (topScore <= 0) {
      winnerLabel = "No winner";
      summary = "Nobody scored a point this game.";
    } else if (winnerNames.length === 1) {
      winnerLabel = winnerNames[0] ?? "No winner";
      summary = `${winnerNames[0] ?? "Nobody"} read the room with ${topScore} ${
        topScore === 1 ? "point" : "points"
      }!`;
    } else {
      winnerLabel = `${winnerNames.join(" & ")} tie`;
      summary = `${winnerNames.join(" & ")} tied at ${topScore}!`;
    }
  }

  const playedRounds = state.history.filter((r) => !r.skipped);
  const bullseyes = playedRounds.filter((r) => r.tier === "bullseye").length;
  const totalSteals = state.history.reduce(
    (sum, r) => sum + r.stealResults.reduce((s, x) => s + x.points, 0),
    0,
  );

  highlights.unshift({ label: "Bullseyes", value: String(bullseyes) });
  highlights.splice(1, 0, { label: "Rounds Played", value: String(playedRounds.length) });
  if (state.config.mode === "teams") {
    highlights.push({ label: "Steals Landed", value: String(totalSteals) });
  }

  let bestPsychic: { name: string; points: number } | null = null;
  for (const [pid, points] of Object.entries(state.psychicSynergyTotals)) {
    const entry = findRosterEntry(state, pid);
    if (!entry) continue;
    if (!bestPsychic || points > bestPsychic.points) {
      bestPsychic = { name: entry.nickname, points };
    }
  }
  if (bestPsychic && bestPsychic.points > 0) {
    highlights.push({
      label: "Best Psychic",
      value: `${bestPsychic.name} (+${bestPsychic.points})`,
    });
  }

  const podium: WavelengthPodiumView = { winnerLabel, summary, highlights };
  const result: GameFinalResult = {
    gameId: WAVELENGTH_GAME_ID,
    standings,
    summary,
    highlights,
  };
  return { podium, result };
}

function finishGame(state: WavelengthState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "podium";
  state.podium = podium;
  if (!state.committed) {
    state.committed = true;
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
  effects.push({ type: "cue_sound", cue: "fanfare" });
}

/* -------------------------------------------------------------------------- */
/* Psychic rescue helpers                                                     */
/* -------------------------------------------------------------------------- */

function resetRoundForNewPsychic(
  ctx: GameContext,
  state: WavelengthState,
  newPsychic: WavelengthRosterEntry,
): void {
  state.currentPsychicId = newPsychic.id;
  state.targetPos = generateTarget(ctx);
  state.phase = "clue";
  state.clue = null;
  state.guesses = {};
  state.teamDraftPos = 50;
  state.teamDraftTouched = false;
  state.teamGuessPos = null;
  state.bets = {};
  state.roundResult = null;
  state.skippedRound = false;
  state.fallbackGuess = shouldUseFallback(state);
}

function replaceOrSkipPsychic(
  ctx: GameContext,
  state: WavelengthState,
  effects: GameEffect[],
  reasonLabel: string,
): void {
  const replacement = findReplacementPsychic(state, state.currentPsychicId);
  if (replacement) {
    resetRoundForNewPsychic(ctx, state, replacement);
    effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
    effects.push({
      type: "schedule_timer",
      timerId: WAVELENGTH_TIMER_ID,
      durationMs: state.config.clueTimeSec * 1000,
      label: "Clue timer",
    });
    effects.push({ type: "cue_sound", cue: "skip" });
    effects.push({
      type: "toast",
      message: `${reasonLabel} New Psychic: ${replacement.nickname}`,
      level: "info",
      audience: "all",
    });
    return;
  }
  state.skippedRound = true;
  state.clue = null;
  state.guesses = {};
  state.teamGuessPos = null;
  state.bets = {};
  enterRevealPhase(state, effects);
  effects.push({
    type: "toast",
    message: `${reasonLabel} No replacement Psychic — round skipped.`,
    level: "warning",
    audience: "all",
  });
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: WavelengthConfig,
): TransitionResult<WavelengthState> {
  const config = normalizeConfig(configInput);
  const { spectra, packTitles } = loadDeckSpectra(ctx, config);
  const deck = shuffleArray(spectra, ctx.random);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const competing = roster.filter((p) => p.competing);
  const teams = config.mode === "teams" ? buildTeams(config, competing) : [];

  const state: WavelengthState = {
    phase: "clue",
    config,
    packTitles,
    roster,
    teams,
    playedParticipantIds: competing.map((p) => p.id),
    roundIndex: 0,
    totalRounds: config.totalRounds,
    activeTeamId: null,
    currentPsychicId: null,
    soloPsychicCursor: 0,
    teamPsychicCursors: {},
    deck,
    discard: [],
    spectrum: null,
    targetPos: null,
    clue: null,
    roundModeratedByIds: [],
    guesses: {},
    teamDraftPos: 50,
    teamDraftTouched: false,
    teamGuessPos: null,
    bets: {},
    fallbackGuess: false,
    skippedRound: false,
    roundResult: null,
    participantScores: {},
    participantLastDeltas: {},
    psychicSynergyTotals: {},
    teamStartScores: {},
    previousRanks: {},
    history: [],
    podium: null,
    committed: false,
  };

  const effects = startRound(ctx, state, 0);
  return { state, effects };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

function handleSubmitClue(
  state: WavelengthState,
  actor: GameActor,
  clueInput: string,
): TransitionResult<WavelengthState> {
  if (state.phase !== "clue") {
    return { state, error: "Clue time is over." };
  }
  if (!state.currentPsychicId || actor.participantId !== state.currentPsychicId) {
    return { state, error: "Only the Psychic can broadcast the clue." };
  }
  // Strip zero-width/format characters before validation so an invisible-only
  // clue is rejected and never stored (R2-6).
  const clue = clueInput.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim();
  if (clue.length === 0) {
    return { state, error: "Clue cannot be empty." };
  }

  const next = cloneState(state);
  next.clue = clue;
  next.phase = "guess";
  next.guesses = {};
  next.teamDraftPos = 50;
  next.teamDraftTouched = false;
  next.teamGuessPos = null;
  next.bets = {};
  next.fallbackGuess = shouldUseFallback(next);

  const effects: GameEffect[] = [];
  const hasGuessers = currentEligibleGuessers(next).length > 0;
  if (!hasGuessers) {
    advanceFromGuessPhase(next, effects);
    return { state: next, effects };
  }

  effects.push({ type: "clear_timer", timerId: WAVELENGTH_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: WAVELENGTH_TIMER_ID,
    durationMs: next.config.guessTimeSec * 1000,
    label: "Guess timer",
  });
  effects.push({ type: "cue_sound", cue: "tick" });

  return { state: next, effects };
}

function handleSetGuess(
  state: WavelengthState,
  actor: GameActor,
  positionInput: number,
  lockedInput: boolean | undefined,
): TransitionResult<WavelengthState> {
  if (state.phase !== "guess") {
    return { state, error: "The needle is not open for guessing right now." };
  }

  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can set a needle." };
  }
  if (isRoundModeratorSittingOut(state, actor.participantId)) {
    return {
      state,
      error: "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    };
  }
  if (actor.participantId === state.currentPsychicId) {
    return { state, error: "The Psychic cannot guess their own clue." };
  }

  const position = clampPos(positionInput);
  const locked = lockedInput === true;

  /* ------------------------------ Solo ----------------------------------- */
  if (state.config.mode === "solo") {
    const prev = state.guesses[actor.participantId];
    if (prev?.locked) {
      return { state, error: "Your needle is already locked in." };
    }
    const next = cloneState(state);
    next.guesses = {
      ...next.guesses,
      [actor.participantId]: { position, locked },
    };
    if (locked && allPersonalGuessersLocked(next)) {
      const effects: GameEffect[] = [];
      advanceFromGuessPhase(next, effects);
      return { state: next, effects };
    }
    return { state: next };
  }

  /* ------------------------------ Teams ---------------------------------- */
  if (state.fallbackGuess) {
    if (isActiveTeamMember(state, actor.participantId)) {
      return { state, error: "Your team's lone Psychic needs the room to guess." };
    }
    const prev = state.guesses[actor.participantId];
    if (prev?.locked) {
      return { state, error: "Your needle is already locked in." };
    }
    const next = cloneState(state);
    next.guesses = {
      ...next.guesses,
      [actor.participantId]: { position, locked },
    };
    if (locked && allPersonalGuessersLocked(next)) {
      const effects: GameEffect[] = [];
      advanceFromGuessPhase(next, effects);
      return { state: next, effects };
    }
    return { state: next };
  }

  // Normal team mode: active team's teammates share one needle.
  if (!isActiveTeamMember(state, actor.participantId)) {
    return { state, error: "Only the active team can move their team needle." };
  }
  if (state.teamGuessPos !== null) {
    return { state, error: "The team needle is already locked in." };
  }

  const next = cloneState(state);
  next.teamDraftPos = position;
  next.teamDraftTouched = true;
  if (locked) {
    next.teamGuessPos = position;
    next.guesses = {
      ...next.guesses,
      [actor.participantId]: { position, locked: true },
    };
    const effects: GameEffect[] = [];
    advanceFromGuessPhase(next, effects);
    return { state: next, effects };
  }
  next.guesses = {
    ...next.guesses,
    [actor.participantId]: { position: null, locked: false },
  };
  return { state: next };
}

function handleSubmitBet(
  state: WavelengthState,
  actor: GameActor,
  side: WavelengthBetSide,
): TransitionResult<WavelengthState> {
  if (state.phase !== "bet") {
    return { state, error: "There is no steal bet open right now." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players on an opposing team can bet." };
  }
  if (isRoundModeratorSittingOut(state, actor.participantId)) {
    return {
      state,
      error: "You viewed this round's target as Moderator — you'll rejoin on the next round.",
    };
  }
  const myTeam = state.teams.find((team) => team.memberIds.includes(actor.participantId));
  if (!myTeam) {
    return { state, error: "You are not on an opposing team." };
  }
  if (myTeam.id === state.activeTeamId) {
    return { state, error: "The active team cannot bet against itself." };
  }

  const next = cloneState(state);
  next.bets = { ...next.bets, [myTeam.id]: side };

  const pendingOpponents = opposingTeamsWithConnectedMembers(next);
  const allPlaced = pendingOpponents.every((team) => next.bets[team.id] !== undefined);
  if (allPlaced) {
    const effects: GameEffect[] = [];
    enterRevealPhase(next, effects);
    return { state: next, effects };
  }
  return { state: next };
}

function handleNextRound(
  ctx: GameContext,
  state: WavelengthState,
  actor: GameActor,
  expectedPhase?: WavelengthPhase,
): TransitionResult<WavelengthState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase !== "reveal") {
    return { state, error: "Finish the reveal before continuing." };
  }
  const isPsychic = actor.participantId === state.currentPsychicId;
  if (!actor.isGm && !isPsychic) {
    return { state, error: "Only the Psychic or a GM can start the next round." };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];
  if (next.roundIndex + 1 >= next.totalRounds) {
    finishGame(next, effects);
    return { state: next, effects };
  }
  const roundEffects = startRound(ctx, next, next.roundIndex + 1);
  effects.push(...roundEffects);
  return { state: next, effects };
}

function handleSkipPsychic(
  ctx: GameContext,
  state: WavelengthState,
  actor: GameActor,
  expectedPhase?: WavelengthPhase,
): TransitionResult<WavelengthState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (!actor.isGm) {
    return { state, error: "Only a GM can skip the Psychic." };
  }
  if (state.phase !== "clue" && state.phase !== "guess" && state.phase !== "bet") {
    return { state, error: "There is no active Psychic to skip." };
  }
  const next = cloneState(state);
  const effects: GameEffect[] = [];
  replaceOrSkipPsychic(ctx, next, effects, "Psychic skipped.");
  return { state: next, effects };
}

function handleForceReveal(
  state: WavelengthState,
  actor: GameActor,
  expectedPhase?: WavelengthPhase,
): TransitionResult<WavelengthState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (!actor.isGm) {
    return { state, error: "Only a GM can force the reveal." };
  }
  if (state.phase !== "clue" && state.phase !== "guess" && state.phase !== "bet") {
    return { state, error: "There is nothing to reveal right now." };
  }
  const next = cloneState(state);
  const effects: GameEffect[] = [];

  if (next.phase === "clue") {
    next.skippedRound = true;
    next.clue = null;
    next.guesses = {};
    next.teamGuessPos = null;
    next.bets = {};
  } else if (next.phase === "guess") {
    finalizeConnectedGuessDefaults(next);
    if (next.config.mode === "teams" && !next.fallbackGuess && next.teamGuessPos === null) {
      next.teamGuessPos = clampPos(next.teamDraftPos);
    }
  }
  enterRevealPhase(next, effects);
  return { state: next, effects };
}

export function handleAction(
  ctx: GameContext,
  state: WavelengthState,
  actor: GameActor,
  action: WavelengthAction,
): TransitionResult<WavelengthState> {
  switch (action.type) {
    case "submit_clue":
      return handleSubmitClue(state, actor, action.clue);
    case "set_guess":
      return handleSetGuess(state, actor, action.position, action.locked);
    case "submit_bet":
      return handleSubmitBet(state, actor, action.side);
    case "next_round":
      return handleNextRound(ctx, state, actor, action.expectedPhase);
    case "skip_psychic":
      return handleSkipPsychic(ctx, state, actor, action.expectedPhase);
    case "force_reveal":
      return handleForceReveal(state, actor, action.expectedPhase);
    default:
      return { state, error: "Unknown On The Dial action." };
  }
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  ctx: GameContext,
  state: WavelengthState,
  timerId: string,
): TransitionResult<WavelengthState> {
  void ctx;
  if (timerId !== WAVELENGTH_TIMER_ID) {
    return { state };
  }
  if (state.phase === "reveal" || state.phase === "podium") {
    return { state };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];

  if (next.phase === "clue") {
    next.skippedRound = true;
    next.clue = null;
    next.guesses = {};
    next.teamGuessPos = null;
    next.bets = {};
    enterRevealPhase(next, effects);
    effects.push({
      type: "toast",
      message: "Clue timer ran out — round skipped.",
      level: "warning",
      audience: "all",
    });
    return { state: next, effects };
  }

  if (next.phase === "guess") {
    if (next.config.mode === "teams" && !next.fallbackGuess && next.teamGuessPos === null) {
      next.teamGuessPos = clampPos(next.teamDraftPos);
    }
    advanceFromGuessPhase(next, effects);
    effects.push({
      type: "toast",
      message: "Guess timer ran out — needles locked as they stood.",
      level: "info",
      audience: "all",
    });
    return { state: next, effects };
  }

  if (next.phase === "bet") {
    enterRevealPhase(next, effects);
    return { state: next, effects };
  }

  return { state };
}

function structuralFallbackGuessers(state: WavelengthState): WavelengthRosterEntry[] {
  const active = getActiveTeam(state);
  return state.roster.filter(
    (p) =>
      p.competing &&
      p.id !== state.currentPsychicId &&
      !isRoundModeratorSittingOut(state, p.id) &&
      !(active ? active.memberIds.includes(p.id) : false),
  );
}

function handleUntouchedTeamGuesserLoss(
  state: WavelengthState,
  effects: GameEffect[],
): void {
  state.teamGuessPos = null;
  state.teamDraftPos = 50;
  state.teamDraftTouched = false;
  state.guesses = {};
  state.bets = {};
  const candidates = structuralFallbackGuessers(state);
  if (candidates.length > 0) {
    state.fallbackGuess = true;
    effects.push({
      type: "toast",
      message: "Active squad has no guesser left — the room guesses for the Psychic.",
      level: "info",
      audience: "all",
    });
    return;
  }
  state.skippedRound = true;
  state.clue = null;
  enterRevealPhase(state, effects);
  effects.push({
    type: "toast",
    message: "Active squad has no guesser left — round skipped.",
    level: "warning",
    audience: "all",
  });
}

function maybeAdvanceGuessAfterRosterChange(
  state: WavelengthState,
  effects: GameEffect[],
  options: { permanent?: boolean } = {},
): void {
  if (state.phase !== "guess") return;
  if (state.config.mode === "teams" && !state.fallbackGuess) {
    const connected = connectedActiveTeamTeammates(state);
    if (connected.length === 0) {
      if (state.teamDraftTouched) {
        state.teamGuessPos = clampPos(state.teamDraftPos);
        advanceFromGuessPhase(state, effects);
        return;
      }
      if (options.permanent) {
        handleUntouchedTeamGuesserLoss(state, effects);
      }
      // Transient disconnect on an untouched needle: let the timer run and
      // give the player a chance to reconnect instead of locking a phantom 50.
    }
    return;
  }
  if (allPersonalGuessersLocked(state)) {
    advanceFromGuessPhase(state, effects);
  }
}

function maybeAdvanceBetAfterRosterChange(
  state: WavelengthState,
  effects: GameEffect[],
): void {
  if (state.phase !== "bet") return;
  const opponents = opposingTeamsWithConnectedMembers(state);
  if (opponents.length === 0) {
    enterRevealPhase(state, effects);
    return;
  }
  if (opponents.every((team) => state.bets[team.id] !== undefined)) {
    enterRevealPhase(state, effects);
  }
}

function stripCompetitorFromGame(state: WavelengthState, participantId: string): void {
  for (const team of state.teams) {
    team.memberIds = team.memberIds.filter((id) => id !== participantId);
  }
}

/**
 * Recomputes the stored podium from the current active roster so a player
 * kicked or demoted while the podium is showing is never left crowned or
 * named as a highlight winner. Never re-emits commit_result.
 */
/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedWavelengthMatch(
  state: WavelengthState,
  participantId: string,
): boolean {
  if (state.playedParticipantIds.includes(participantId)) return true;
  if (state.participantScores[participantId] !== undefined) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.teams.some((team) => team.memberIds.includes(participantId))) return true;
  const entry = state.roster.find((p) => p.id === participantId);
  return entry?.formerTeamId !== undefined && entry.formerTeamScored === true;
}

function refreshPodiumOutcomes(state: WavelengthState): WavelengthState {
  if (state.phase !== "podium") return state;
  const { podium } = computePodiumOutcome(state);
  return { ...state, podium };
}

function rememberPlayedParticipant(state: WavelengthState, participantId: string): void {
  if (state.phase === "podium") return;
  if (!state.playedParticipantIds.includes(participantId)) {
    state.playedParticipantIds.push(participantId);
  }
}

function applyParticipantChange(
  ctx: GameContext,
  state: WavelengthState,
  event: ParticipantEvent,
): TransitionResult<WavelengthState> {
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const entry = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((p) => p.id === entry.id);
      const previous = existingIndex >= 0 ? next.roster[existingIndex] : undefined;
      const currentTeam =
        next.config.mode === "teams"
          ? next.teams.find((team) => team.memberIds.includes(entry.id))
          : undefined;
      if (existingIndex >= 0) {
        if (next.config.mode === "teams") {
          if (!entry.competing) {
            if (currentTeam) {
              entry.formerTeamId = currentTeam.id;
              entry.formerTeamScored = currentTeam.score > 0;
            } else if (previous?.formerTeamId) {
              entry.formerTeamId = previous.formerTeamId;
              entry.formerTeamScored = previous.formerTeamScored === true;
            }
          } else if (previous?.formerTeamId) {
            entry.formerTeamId = previous.formerTeamId;
            entry.formerTeamScored = previous.formerTeamScored === true;
          }
        }
        if (next.phase === "podium" && previous) {
          entry.competing = previous.competing;
        }
        next.roster[existingIndex] = entry;
      } else {
        if (next.phase === "podium") entry.competing = false;
        next.roster.push(entry);
      }
      if (entry.competing) rememberPlayedParticipant(next, entry.id);
      trackActiveRoundModerators(next);

      if (previous && previous.competing && !entry.competing) {
        stripCompetitorFromGame(next, entry.id);
        const effects: GameEffect[] = [];
        if (next.phase === "clue" && next.currentPsychicId === entry.id) {
          replaceOrSkipPsychic(ctx, next, effects, "Psychic stepped away.");
        } else {
          maybeAdvanceGuessAfterRosterChange(next, effects, { permanent: true });
          maybeAdvanceBetAfterRosterChange(next, effects);
        }
        return { state: next, effects: effects.length > 0 ? effects : undefined };
      }

      if (entry.competing && next.phase !== "podium") {
        const formerTeamId = entry.formerTeamId;
        clearFormerTeamHistory(entry);
        if (next.config.mode === "teams") {
          placeReturningCompetitor(next, entry.id, formerTeamId);
        }
      }
      if (entry.competing && isRoundModeratorSittingOut(next, entry.id)) {
        const effects: GameEffect[] = [];
        maybeAdvanceGuessAfterRosterChange(next, effects);
        maybeAdvanceBetAfterRosterChange(next, effects);
        return { state: next, effects: effects.length > 0 ? effects : undefined };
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

      const effects: GameEffect[] = [];
      if (next.phase === "clue" && next.currentPsychicId === event.participantId) {
        replaceOrSkipPsychic(ctx, next, effects, "Psychic disconnected.");
        return { state: next, effects };
      }
      maybeAdvanceGuessAfterRosterChange(next, effects, { permanent: false });
      maybeAdvanceBetAfterRosterChange(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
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
        next.phase === "podium" &&
        desiredCompeting &&
        !wasCompeting &&
        !hasPlayedWavelengthMatch(state, nextEntry.id)
          ? false
          : desiredCompeting;
      if (nextEntry.competing) rememberPlayedParticipant(next, nextEntry.id);

      // Anyone who moderates during an active round has seen this round's
      // target — remember them so flipping back to Playing cannot exploit it.
      trackActiveRoundModerators(next);

      const effects: GameEffect[] = [];
      if (wasCompeting && !nextEntry.competing) {
        if (next.config.mode === "teams") {
          const currentTeam = next.teams.find((team) => team.memberIds.includes(nextEntry.id));
          if (currentTeam) {
            nextEntry.formerTeamId = currentTeam.id;
            nextEntry.formerTeamScored = currentTeam.score > 0;
          } else {
            clearFormerTeamHistory(nextEntry);
          }
        }
        stripCompetitorFromGame(next, nextEntry.id);
        if (next.phase === "clue" && next.currentPsychicId === nextEntry.id) {
          replaceOrSkipPsychic(ctx, next, effects, "Psychic stepped away.");
        } else {
          maybeAdvanceGuessAfterRosterChange(next, effects, { permanent: true });
          maybeAdvanceBetAfterRosterChange(next, effects);
        }
        return { state: next, effects: effects.length > 0 ? effects : undefined };
      }
      if (!wasCompeting && nextEntry.competing) {
        const formerTeamId = nextEntry.formerTeamId;
        clearFormerTeamHistory(nextEntry);
        if (
          next.config.mode === "teams" &&
          (next.phase !== "podium" || hasPlayedWavelengthMatch(state, nextEntry.id))
        ) {
          placeReturningCompetitor(next, nextEntry.id, formerTeamId);
        }
        if (isRoundModeratorSittingOut(next, nextEntry.id)) {
          // Sitting out this round — never block auto-advance on their behalf.
          maybeAdvanceGuessAfterRosterChange(next, effects);
          maybeAdvanceBetAfterRosterChange(next, effects);
        }
        return { state: next, effects: effects.length > 0 ? effects : undefined };
      }
      return { state: next };
    }

    case "left": {
      const participantId = event.participantId;
      const existed = state.roster.some((p) => p.id === participantId);
      const next = cloneState(state);
      next.roster = next.roster.filter((p) => p.id !== participantId);
      stripCompetitorFromGame(next, participantId);
      if (!existed) return { state: next };

      const effects: GameEffect[] = [];
      if (next.phase === "clue" && next.currentPsychicId === participantId) {
        replaceOrSkipPsychic(ctx, next, effects, "Psychic left the room.");
        return { state: next, effects };
      }
      maybeAdvanceGuessAfterRosterChange(next, effects, { permanent: true });
      maybeAdvanceBetAfterRosterChange(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

export function handleParticipantChange(
  ctx: GameContext,
  state: WavelengthState,
  event: ParticipantEvent,
): TransitionResult<WavelengthState> {
  const result = applyParticipantChange(ctx, state, event);
  if (
    event.type !== "left" &&
    event.type !== "gm_changed" &&
    event.type !== "joined" &&
    event.type !== "profile_updated"
  ) {
    return result;
  }
  const next = refreshPodiumOutcomes(result.state);
  return next === result.state ? result : { ...result, state: next };
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret-target isolation)                                */
/* -------------------------------------------------------------------------- */

function teamMemberPublic(
  state: WavelengthState,
  participantId: string,
): {
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
} {
  const team = state.teams.find((t) => t.memberIds.includes(participantId));
  return {
    teamId: team?.id ?? null,
    teamName: team?.name ?? null,
    teamColor: team?.hex ?? null,
  };
}

function buildDraftGuessers(state: WavelengthState): WavelengthGuessDraftView[] {
  if (state.config.mode === "teams" && !state.fallbackGuess) {
    const active = getActiveTeam(state);
    if (!active) return [];
    return connectedActiveTeamTeammates(state).map((p) => {
      const teamInfo = teamMemberPublic(state, p.id);
      return {
        participantId: p.id,
        nickname: p.nickname,
        avatarColor: p.avatarColor,
        avatarIcon: p.avatarIcon,
        teamId: teamInfo.teamId,
        teamName: teamInfo.teamName,
        teamColor: teamInfo.teamColor,
        locked: state.guesses[p.id]?.locked === true,
      };
    });
  }
  const eligible =
    state.config.mode === "solo" ? soloGuessers(state) : fallbackGuessers(state);
  return eligible.map((p) => {
    const teamInfo = teamMemberPublic(state, p.id);
    return {
      participantId: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
      teamId: teamInfo.teamId,
      teamName: teamInfo.teamName,
      teamColor: teamInfo.teamColor,
      locked: state.guesses[p.id]?.locked === true,
    };
  });
}

export function projectState(state: WavelengthState, viewer: StateViewer): WavelengthView {
  const isParticipant = viewer.kind === "participant";
  const stage = viewer.kind === "stage";
  const moderating = isModeratingGm(viewer);
  const anyGm = isAnyGm(viewer);

  const viewerEntry = isParticipant
    ? findRosterEntry(state, viewer.participantId)
    : undefined;
  const isCompeting = isParticipant
    ? viewerEntry
      ? viewerEntry.competing
      : isCompetingParticipant({ isGm: viewer.isGm, gmMode: viewer.gmMode })
    : false;

  const satOut =
    isParticipant &&
    isCompeting &&
    isActiveRoundPhase(state.phase) &&
    isRoundModeratorSittingOut(state, viewer.participantId);

  const myTeam = isParticipant
    ? state.teams.find((team) => team.memberIds.includes(viewer.participantId))
    : undefined;
  const myTeamId = myTeam?.id ?? null;

  const isPsychic =
    isParticipant &&
    state.currentPsychicId !== null &&
    viewer.participantId === state.currentPsychicId;

  let viewerRole: WavelengthViewerRole;
  if (stage) viewerRole = "stage";
  else if (moderating) viewerRole = "moderator";
  else if (isPsychic) viewerRole = "psychic";
  else if (satOut) viewerRole = "spectator";
  else if (isCompeting) {
    if (state.config.mode === "solo") {
      viewerRole = "guesser";
    } else if (state.fallbackGuess) {
      viewerRole =
        myTeamId !== null && myTeamId === state.activeTeamId ? "spectator" : "guesser";
    } else if (myTeamId !== null && myTeamId === state.activeTeamId) {
      viewerRole = "guesser";
    } else if (myTeamId !== null && state.activeTeamId !== null) {
      viewerRole = "opponent";
    } else {
      viewerRole = "spectator";
    }
  } else {
    viewerRole = "spectator";
  }

  const revealPublic = state.phase === "reveal" || state.phase === "podium";
  // SECURITY INVARIANT: the secret target is ONLY visible to the active Psychic
  // and Moderating GMs during clue/guess/bet. Never to the stage, playing GMs,
  // teammates, or opponents. Public once the shutter opens (reveal/podium).
  const canSeeTarget = revealPublic || (!stage && (moderating || isPsychic));
  const targetPos = canSeeTarget ? state.targetPos : null;

  const activeTeam = getActiveTeam(state);
  const activeTeamHasTeammates =
    state.config.mode === "teams" && structuralActiveTeammates(state).length > 0;

  const draftGuessers = buildDraftGuessers(state);
  const guessesLockedCount = draftGuessers.filter((g) => g.locked).length;

  const isPersonalGuesser =
    isParticipant &&
    isCompeting &&
    !stage &&
    !satOut &&
    (state.config.mode === "solo"
      ? viewer.participantId !== state.currentPsychicId
      : state.fallbackGuess
        ? !isActiveTeamMember(state, viewer.participantId) &&
          viewer.participantId !== state.currentPsychicId
        : false);

  const myGuessRec = isPersonalGuesser ? state.guesses[viewer.participantId] : undefined;
  const myGuessPosition =
    state.config.mode === "teams" && !state.fallbackGuess
      ? null
      : (myGuessRec?.position ?? null);
  const myGuessLocked = myGuessRec?.locked === true;

  let teamGuessPosition: number | null = null;
  if (state.config.mode === "teams" && !state.fallbackGuess) {
    if (state.phase === "clue") {
      teamGuessPosition = null;
    } else if (state.phase === "guess") {
      // SECURITY/DRAMA INVARIANT: while the active team is still dialing, rival
      // teams must not see the live shared needle. Only active-team members, the
      // TV stage and moderating GMs get the live position during "guess".
      const canSeeLiveTeamNeedle =
        stage ||
        moderating ||
        (isParticipant && myTeamId !== null && myTeamId === state.activeTeamId);
      teamGuessPosition = canSeeLiveTeamNeedle
        ? (state.teamGuessPos ?? state.teamDraftPos)
        : null;
    } else if (state.phase === "bet") {
      teamGuessPosition = state.teamGuessPos ?? state.teamDraftPos;
    } else if (state.roundResult) {
      teamGuessPosition = state.roundResult.teamGuessPosition;
    }
  }

  let myTeamBet: WavelengthBetSide | null = null;
  if (
    isParticipant &&
    state.phase === "bet" &&
    myTeamId !== null &&
    myTeamId !== state.activeTeamId
  ) {
    myTeamBet = state.bets[myTeamId] ?? null;
  }

  const opposingTeamsForViewer =
    isParticipant && myTeamId !== null && myTeamId !== state.activeTeamId
      ? opposingTeamsWithMembers(state).filter((team) => team.id !== myTeamId)
      : opposingTeamsWithMembers(state);
  const opposingBetStatus: WavelengthOpposingBetStatus[] =
    state.phase === "bet"
      ? opposingTeamsForViewer.map((team) => ({
          teamId: team.id,
          teamName: team.name,
          teamColor: team.hex,
          hasBet: state.bets[team.id] !== undefined,
        }))
      : [];

  let canSetGuess = false;
  if (!stage && isParticipant && state.phase === "guess" && isCompeting && !satOut) {
    if (state.config.mode === "solo") {
      canSetGuess =
        viewer.participantId !== state.currentPsychicId &&
        !state.guesses[viewer.participantId]?.locked;
    } else if (state.fallbackGuess) {
      canSetGuess =
        viewer.participantId !== state.currentPsychicId &&
        !isActiveTeamMember(state, viewer.participantId) &&
        !state.guesses[viewer.participantId]?.locked;
    } else {
      canSetGuess =
        isActiveTeamMember(state, viewer.participantId) &&
        viewer.participantId !== state.currentPsychicId &&
        state.teamGuessPos === null;
    }
  }

  const canSubmitClue = !stage && isParticipant && isPsychic && state.phase === "clue";
  const canSubmitBet =
    !stage &&
    isParticipant &&
    state.phase === "bet" &&
    isCompeting &&
    !satOut &&
    myTeamId !== null &&
    myTeamId !== state.activeTeamId;
  const activePhase = state.phase === "clue" || state.phase === "guess" || state.phase === "bet";
  const canNextRound =
    !stage && state.phase === "reveal" && (anyGm || isPsychic);
  const canForceReveal = !stage && anyGm && activePhase;
  const canSkipPsychic =
    !stage &&
    anyGm &&
    activePhase &&
    state.currentPsychicId !== null &&
    !isPsychic;

  const activePsychicEntry = findRosterEntry(state, state.currentPsychicId);
  let activePsychic: WavelengthPsychicPublic | null = null;
  if (activePsychicEntry) {
    const teamInfo = teamMemberPublic(state, activePsychicEntry.id);
    activePsychic = {
      id: activePsychicEntry.id,
      nickname: activePsychicEntry.nickname,
      avatarColor: activePsychicEntry.avatarColor,
      avatarIcon: activePsychicEntry.avatarIcon,
      ...(teamInfo.teamId
        ? {
            teamId: teamInfo.teamId,
            teamName: teamInfo.teamName ?? undefined,
            teamColor: teamInfo.teamColor ?? undefined,
          }
        : {}),
    };
  }

  const teams: WavelengthTeamPublic[] = state.teams.map((team) => ({
    id: team.id,
    name: team.name,
    colorId: team.colorId,
    hex: team.hex,
    memberIds: [...team.memberIds],
    score: team.score,
    lastRoundDelta: team.lastRoundDelta,
  }));

  const players: WavelengthPlayerPublic[] = state.roster.map((p) => {
    const teamInfo = teamMemberPublic(state, p.id);
    return {
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
      teamId: teamInfo.teamId,
      teamName: teamInfo.teamName,
      teamColor: teamInfo.teamColor,
      isCompeting: p.competing,
      isGm: p.isGm,
      isModerating: p.isGm && p.gmMode === "moderating",
      connected: p.connected,
    };
  });

  const spectrum: WavelengthSpectrumPublic | null = state.spectrum
    ? cloneSpectrum(state.spectrum)
    : null;

  const roundResult =
    revealPublic && state.roundResult ? cloneRoundResult(state.roundResult) : null;

  const podium =
    state.phase === "podium" && state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null;

  return {
    phase: state.phase,
    viewerRole,
    config: cloneConfig(state.config),
    packTitles: [...state.packTitles],
    mode: state.config.mode,
    roundNumber: Math.min(state.totalRounds, state.roundIndex + 1),
    totalRounds: state.totalRounds,
    teams,
    players,
    activeTeamId: state.activeTeamId,
    activeTeamName: activeTeam?.name ?? null,
    activeTeamColor: activeTeam?.hex ?? null,
    activePsychic,
    isPsychic,
    spectrum,
    clue: state.clue,
    targetPos,
    teamGuessPosition,
    activeTeamHasTeammates,
    fallbackGuess: state.fallbackGuess,
    myGuessPosition,
    myGuessLocked,
    myTeamBet,
    guessesLockedCount,
    guessersTotal: draftGuessers.length,
    guessers: draftGuessers,
    opposingBetStatus,
    canSubmitClue,
    canSetGuess,
    canSubmitBet,
    satOutThisRound: satOut,
    canNextRound,
    canForceReveal,
    canSkipPsychic,
    myTeamId,
    myTeamName: myTeam?.name ?? null,
    myTeamColor: myTeam?.hex ?? null,
    isCompeting,
    isModerating: moderating,
    canActAsGm: anyGm,
    isMyTeamActive: myTeamId !== null && myTeamId === state.activeTeamId,
    roundResult,
    podium,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard & finish check                                                 */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: WavelengthState): LeaderboardSnapshot | null {
  if (state.config.mode === "teams") {
    const eligibleTeams = teamsWithActiveEntries(state);
    const rankedTeams = rankScoreEntries(
      eligibleTeams.map((team) => ({
        id: team.id,
        label: team.name,
        score: team.score,
        delta: team.lastRoundDelta,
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

    const secondaryEntries: LeaderboardEntry[] = [];
    for (const row of rankedTeams) {
      const team = eligibleTeams.find((t) => t.id === row.id);
      if (!team) continue;
      for (const memberId of creditedMemberIdsForTeam(state, team)) {
        const entry = findRosterEntry(state, memberId);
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
          delta: team.lastRoundDelta,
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

  const scoredRoster = getScoredRoster(state);
  const ranked = rankScoreEntries(
    scoredRoster.map((p) => ({
      id: p.id,
      label: p.nickname,
      score: state.participantScores[p.id] ?? 0,
      delta: state.participantLastDeltas[p.id] ?? 0,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
    })),
    state.previousRanks,
  );

  const entries: LeaderboardEntry[] = ranked.map((row) => ({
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
    title: "Psychic Standings",
    subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: WavelengthState): boolean {
  return state.phase === "podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const wavelengthServerModule: ServerGameModule<
  WavelengthConfig,
  WavelengthState,
  WavelengthAction,
  WavelengthView
> = defineServerGameModule({
  manifest: WAVELENGTH_MANIFEST,
  configSchema: WavelengthConfigSchema as unknown as z.ZodType<WavelengthConfig>,
  defaultConfig: DEFAULT_WAVELENGTH_CONFIG,
  actionSchema: WavelengthActionSchema,
  createInitialState,
  handleAction: (ctx, state, actor, action) => handleAction(ctx, state, actor, action),
  handleTimer: (ctx, state, timerId) => handleTimer(ctx, state, timerId),
  handleParticipantChange: (ctx, state, event) => handleParticipantChange(ctx, state, event),
  projectState: (state, viewer) => projectState(state, viewer),
  getLeaderboard: (state) => getLeaderboard(state),
  isFinished: (state) => isFinished(state),
});

/* -------------------------------------------------------------------------- */
/* Re-export scoring constants for convenience                                */
/* -------------------------------------------------------------------------- */

export {
  WAVELENGTH_BULLSEYE_RADIUS,
  WAVELENGTH_CLOSE_RADIUS,
  WAVELENGTH_NEAR_RADIUS,
  WAVELENGTH_TARGET_MAX,
  WAVELENGTH_TARGET_MIN,
};
