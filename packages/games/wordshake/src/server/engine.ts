import {
  TEAM_PRESETS,
  WordShakeWordSchema,
  type AvatarColorId,
  type ContentPackFull,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
} from "@raucous/shared";
import {
  defineServerGameModule,
  getCompetingParticipants,
  isCompetingParticipant,
  isModeratingGm,
  rankScoreEntries,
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
  DEFAULT_WORDSHAKE_CONFIG,
  WORDSHAKE_GAME_ID,
  WORDSHAKE_MANIFEST,
  WORDSHAKE_ROUND_TIMER_ID,
  WORDSHAKE_THEME_BONUS,
  WordShakeActionSchema,
  WordShakeConfigSchema,
  findWordPathOnBoard,
  normalizeWordShakeWord,
  validatePathOnBoard,
  wordshakeBasePoints,
  wordshakePraiseForWord,
  type WordShakeAction,
  type WordShakeConfig,
  type WordShakeDuplicateGroup,
  type WordShakeGridSize,
  type WordShakeLengthBucket,
  type WordShakeMatchAwards,
  type WordShakeMissedWord,
  type WordShakeModeratorFeedEntry,
  type WordShakeModeratorSpoiler,
  type WordShakePhase,
  type WordShakePlayerStanding,
  type WordShakeRoundRevealView,
  type WordShakeSubmittedWordView,
  type WordShakeTeamStanding,
  type WordShakeThemeWordReveal,
  type WordShakeView,
} from "../shared/index.js";
import {
  generateWordShakeBoard,
  isCommonEnglishWord,
  isValidDictionaryWord,
  type BoardSolveResult,
  type ThemeWordCandidate,
} from "./dictionary.js";
import { WORDSHAKE_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface WordShakeSubmission {
  word: string;
  participantId: string;
  teamId: string | null;
  basePoints: number;
  bonusPoints: number;
  points: number;
  isThemeBonus: boolean;
  isRareWord: boolean;
  praise: string;
  submittedAt: number;
}

export interface WordShakePlayerRecord {
  participantId: string;
  totalScore: number;
  uniqueWordCount: number;
  cancelledWordCount: number;
  bestWord: { word: string; points: number } | null;
  longestWord: { word: string; points: number } | null;
}

export interface WordShakeTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  totalScore: number;
  uniqueWordCount: number;
  cancelledWordCount: number;
  bestWord: { word: string; points: number } | null;
  longestWord: { word: string; points: number } | null;
}

export interface WordShakeWordMeta {
  cancelled: boolean;
  ownerKeys: string[];
  ownerNames: string[];
}

export interface WordShakeState {
  phase: WordShakePhase;
  config: WordShakeConfig;
  packTitles: string[];
  extraThemeWords: string[];
  themeHints: Record<string, string>;
  themeCandidates: ThemeWordCandidate[];
  roundIndex: number;
  totalRounds: number;
  roundVersion: number;
  board: string[];
  gridSize: WordShakeGridSize;
  themeSeedWords: ThemeWordCandidate[];
  usedThemeWords: string[];
  solved: BoardSolveResult | null;
  paused: boolean;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  pausedAt: number | null;
  /** Keyed by participantId — each player's own submissions for the current/last round. */
  roundSubmissions: Record<string, WordShakeSubmission[]>;
  lastRoundWordMeta: Record<string, WordShakeWordMeta>;
  lastRoundDeltas: Record<string, number>;
  players: Record<string, WordShakePlayerRecord>;
  teams: WordShakeTeamState[];
  roster: Record<string, GameParticipant>;
  previousRanks: Record<string, number>;
  reveal: WordShakeRoundRevealView | null;
  awards: WordShakeMatchAwards | null;
  matchUniqueWordCount: number;
  matchCancelledWordCount: number;
  matchLongestWord: { word: string; points: number; ownerName: string; ownerId: string } | null;
  matchBestWord: { word: string; points: number; ownerName: string; ownerId: string } | null;
  roundsScored: number;
  /** Participants who were moderating GMs at some point during the active round. */
  roundModeratedByIds: string[];
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Pack loading                                                               */
/* -------------------------------------------------------------------------- */

interface LoadedThemePacks {
  packTitles: string[];
  extraThemeWords: string[];
  themeHints: Record<string, string>;
  themeCandidates: ThemeWordCandidate[];
}

function loadThemePacks(ctx: GameContext, config: WordShakeConfig): LoadedThemePacks {
  const packTitles: string[] = [];
  const wordSet = new Set<string>();
  const themeHints: Record<string, string> = {};
  const themeCandidates: ThemeWordCandidate[] = [];
  const seenPacks = new Set<string>();

  for (const packId of config.packIds) {
    if (seenPacks.has(packId)) continue;
    seenPacks.add(packId);
    const fromProvider: ContentPackFull | null = ctx.packs.getPack(packId);
    const pack: ContentPackFull | null =
      fromProvider ?? WORDSHAKE_BUILTIN_PACKS.find((entry) => entry.id === packId) ?? null;
    if (!pack) continue;
    if (pack.gameId && pack.gameId !== WORDSHAKE_GAME_ID) continue;
    packTitles.push(pack.title);
    for (const raw of pack.items) {
      const parsed = WordShakeWordSchema.safeParse(raw);
      if (!parsed.success) continue;
      const clean = normalizeWordShakeWord(parsed.data.word);
      if (clean.length < 3) continue;
      if (!wordSet.has(clean)) {
        wordSet.add(clean);
        themeCandidates.push({
          word: clean,
          ...(parsed.data.hint ? { hint: parsed.data.hint } : {}),
        });
      }
      if (parsed.data.hint && !themeHints[clean]) {
        themeHints[clean] = parsed.data.hint;
      }
    }
  }

  return {
    packTitles,
    extraThemeWords: [...wordSet].sort(),
    themeHints,
    themeCandidates,
  };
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

function createEmptyPlayer(participantId: string): WordShakePlayerRecord {
  return {
    participantId,
    totalScore: 0,
    uniqueWordCount: 0,
    cancelledWordCount: 0,
    bestWord: null,
    longestWord: null,
  };
}

function hasEarnedStats(player: WordShakePlayerRecord): boolean {
  return (
    player.totalScore > 0 ||
    player.uniqueWordCount > 0 ||
    player.cancelledWordCount > 0 ||
    player.bestWord !== null ||
    player.longestWord !== null
  );
}

function syncPlayers(
  players: Record<string, WordShakePlayerRecord>,
  roster: Record<string, GameParticipant>,
): Record<string, WordShakePlayerRecord> {
  const next: Record<string, WordShakePlayerRecord> = {};
  let changed = false;

  for (const [id, player] of Object.entries(players)) {
    const participant = roster[id];
    if (participant && (isCompetingParticipant(participant) || hasEarnedStats(player))) {
      next[id] = player;
    } else {
      changed = true;
    }
  }

  for (const participant of Object.values(roster)) {
    if (!isCompetingParticipant(participant)) continue;
    if (!next[participant.id]) {
      next[participant.id] = createEmptyPlayer(participant.id);
      changed = true;
    }
  }

  return changed ? next : players;
}

function resolveTeamByRef(
  teams: readonly WordShakeTeamState[],
  rawId: string | undefined,
): WordShakeTeamState | undefined {
  if (!rawId) return undefined;
  const exact = teams.find((team) => team.id === rawId);
  if (exact) return exact;
  const match = /^team-(\d+)$/i.exec(rawId);
  if (match) {
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < teams.length) return teams[index];
  }
  return undefined;
}

function buildTeams(config: WordShakeConfig, competingIds: readonly string[]): WordShakeTeamState[] {
  if (config.mode !== "teams") return [];
  const targetCount = Math.max(1, Math.min(config.teamCount ?? 2, TEAM_PRESETS.length));
  const teams: WordShakeTeamState[] = TEAM_PRESETS.slice(0, targetCount).map((preset, index) => {
    const customName = config.teamNames?.[index]?.trim();
    return {
      id: preset.id,
      name: customName && customName.length > 0 ? customName : preset.name,
      colorId: preset.colorId,
      hex: preset.hex,
      memberIds: [],
      totalScore: 0,
      uniqueWordCount: 0,
      cancelledWordCount: 0,
      bestWord: null,
      longestWord: null,
    };
  });
  if (teams.length === 0) return [];

  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    const team = resolveTeamByRef(teams, assignments[participantId]);
    if (!team) continue;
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

  return teams;
}

/** Drop stale rank/delta history for team ids that were just freshly created. */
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
  team: WordShakeTeamState,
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
  teams: readonly WordShakeTeamState[],
  config: WordShakeConfig,
): WordShakeTeamState | null {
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
    id,
    name: presetIndex >= 0 ? baseName : `${preset.name} ${id.replace(/^squad-/, "")}`,
    colorId: preset.colorId,
    hex: preset.hex,
    memberIds: [],
    totalScore: 0,
    uniqueWordCount: 0,
    cancelledWordCount: 0,
    bestWord: null,
    longestWord: null,
  };
}

function addParticipantToTeams(
  teams: WordShakeTeamState[],
  participantId: string,
  config: WordShakeConfig,
  roster: Record<string, GameParticipant>,
  onFreshTeam?: (teamId: string) => void,
): WordShakeTeamState[] {
  if (teams.length === 0) return teams;
  if (teams.some((team) => team.memberIds.includes(participantId))) return teams;

  const preferred = resolveTeamByRef(teams, config.teamAssignments?.[participantId]);
  if (preferred) {
    return teams.map((team) =>
      team.id === preferred.id
        ? { ...team, memberIds: [...team.memberIds, participantId] }
        : team,
    );
  }

  // Never auto-balance a newcomer onto a retained score-only squad (no
  // competing members but carried points) — they would inherit prior points
  // (R9-01). Freshly created empty squads stay eligible for normal balancing.
  const eligible = teams.filter(
    (team) => !(teamCompetingMemberCount(team, roster) === 0 && team.totalScore > 0),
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
    team.id === smallest.id
      ? { ...team, memberIds: [...team.memberIds, participantId] }
      : team,
  );
}

function removeParticipantFromTeams(
  teams: WordShakeTeamState[],
  participantId: string,
): WordShakeTeamState[] {
  let changed = false;
  const next = teams.map((team) => {
    if (!team.memberIds.includes(participantId)) return team;
    changed = true;
    return { ...team, memberIds: team.memberIds.filter((id) => id !== participantId) };
  });
  return changed ? next : teams;
}

function findTeamForParticipant(
  teams: readonly WordShakeTeamState[],
  participantId: string,
): WordShakeTeamState | undefined {
  return teams.find((team) => team.memberIds.includes(participantId));
}

/**
 * Unified Squad & Moderator Invariant:
 * A squad member counts only while still in the room AND either actively
 * competing or already holding earned words/points from before switching to
 * Moderating. Departed (kicked/left) members never count, and a 0-score
 * moderating GM never keeps a squad alive or wins team points/crowns.
 */
function isActiveInStandings(state: WordShakeState, participantId: string): boolean {
  const participant = state.roster[participantId];
  if (!participant) return false;
  if (isCompetingParticipant(participant)) return true;
  const record = state.players[participantId];
  return (record?.totalScore ?? 0) > 0 || (record?.uniqueWordCount ?? 0) > 0;
}

function isTeamMemberActive(state: WordShakeState, participantId: string): boolean {
  return isActiveInStandings(state, participantId);
}

function activeTeamMemberIds(
  state: WordShakeState,
  team: WordShakeTeamState,
): string[] {
  return team.memberIds.filter((id) => isTeamMemberActive(state, id));
}

function teamsWithCompetingMembers(state: WordShakeState): WordShakeTeamState[] {
  return state.teams.filter((team) => activeTeamMemberIds(state, team).length > 0);
}

function isParticipantCompeting(
  state: WordShakeState,
  participantId: string,
): boolean {
  const participant = state.roster[participantId];
  return participant !== undefined && isCompetingParticipant(participant);
}

function isMatchAwardOwnerActive(
  state: WordShakeState,
  ownerId: string,
  isTeams: boolean,
): boolean {
  if (isTeams) {
    return teamsWithCompetingMembers(state).some((team) => team.id === ownerId);
  }
  return isActiveInStandings(state, ownerId);
}

/* -------------------------------------------------------------------------- */
/* Scoring helpers                                                            */
/* -------------------------------------------------------------------------- */

function pickBetterWord(
  current: { word: string; points: number } | null,
  word: string,
  points: number,
): { word: string; points: number } {
  if (!current) return { word, points };
  if (points > current.points) return { word, points };
  if (points === current.points && word.length > current.word.length) {
    return { word, points };
  }
  return current;
}

function pickLongerWord(
  current: { word: string; points: number } | null,
  word: string,
  points: number,
): { word: string; points: number } {
  if (!current) return { word, points };
  if (word.length > current.word.length) return { word, points };
  if (word.length === current.word.length && points > current.points) {
    return { word, points };
  }
  return current;
}

function submissionOwnerName(state: WordShakeState, sub: WordShakeSubmission): string {
  if (state.config.mode === "teams" && sub.teamId) {
    const team = state.teams.find((entry) => entry.id === sub.teamId);
    if (team) return team.name;
  }
  return state.roster[sub.participantId]?.nickname ?? "Player";
}

function submissionOwnerKey(state: WordShakeState, sub: WordShakeSubmission): string {
  if (state.config.mode === "teams" && sub.teamId) return sub.teamId;
  return sub.participantId;
}

function toSubmittedWordView(
  sub: WordShakeSubmission,
  meta: WordShakeWordMeta | undefined,
): WordShakeSubmittedWordView {
  const cancelled = meta?.cancelled === true;
  const view: WordShakeSubmittedWordView = {
    word: sub.word,
    basePoints: sub.basePoints,
    bonusPoints: sub.bonusPoints,
    points: sub.points,
    isThemeBonus: sub.isThemeBonus,
    isRareWord: sub.isRareWord,
    praise: sub.praise,
    submittedAt: sub.submittedAt,
  };
  if (cancelled) {
    view.cancelled = true;
    view.duplicateOwners = meta ? [...meta.ownerNames] : [];
  }
  return view;
}

function buildStandings(state: WordShakeState): {
  players: WordShakePlayerStanding[];
  teams: WordShakeTeamStanding[];
} {
  const isTeams = state.config.mode === "teams";
  const revealMode = state.phase === "round_reveal";
  const keepAll = state.config.scoringMode === "keep_all";

  const players: WordShakePlayerStanding[] = [];
  for (const [participantId, record] of Object.entries(state.players)) {
    const participant = state.roster[participantId];
    if (!participant || !isActiveInStandings(state, participantId)) continue;
    const team = isTeams ? findTeamForParticipant(state.teams, participantId) : undefined;
    const subs = state.roundSubmissions[participantId] ?? [];
    const livePoints = subs.reduce((sum, sub) => sum + sub.points, 0);

    let totalScore = record.totalScore;
    let roundScore: number | null;
    if (state.phase === "playing") {
      if (keepAll) {
        totalScore = record.totalScore + livePoints;
        roundScore = livePoints;
      } else {
        roundScore = null;
      }
    } else if (state.phase === "round_reveal" || state.phase === "final_podium") {
      roundScore = state.lastRoundDeltas[participantId] ?? 0;
    } else {
      roundScore = 0;
    }

    const standing: WordShakePlayerStanding = {
      participantId,
      nickname: participant.nickname,
      avatarColor: participant.avatarColor,
      avatarIcon: participant.avatarIcon,
      connected: participant.connected,
      isGm: participant.isGm,
      ...(team ? { teamId: team.id, teamName: team.name, teamColor: team.hex } : {}),
      totalScore,
      roundWordCount: state.phase === "ready" ? 0 : subs.length,
      roundScore,
      uniqueWordCount: record.uniqueWordCount,
      cancelledWordCount: record.cancelledWordCount,
      bestWord: record.bestWord ? { ...record.bestWord } : null,
    };
    if (revealMode) {
      standing.words = subs.map((sub) =>
        toSubmittedWordView(sub, state.lastRoundWordMeta[sub.word]),
      );
    }
    players.push(standing);
  }
  players.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0) ||
      a.nickname.localeCompare(b.nickname),
  );

  const teams: WordShakeTeamStanding[] = [];
  if (isTeams) {
    for (const team of teamsWithCompetingMembers(state)) {
      const memberIds = activeTeamMemberIds(state, team);
      if (memberIds.length === 0) continue;
      const memberNames = memberIds.map((id) => state.roster[id]?.nickname ?? "Player");
      const pool: WordShakeSubmission[] = [];
      for (const id of memberIds) {
        const subs = state.roundSubmissions[id];
        if (subs) pool.push(...subs);
      }
      const livePoints = pool.reduce((sum, sub) => sum + sub.points, 0);

      let totalScore = team.totalScore;
      let roundScore: number | null;
      if (state.phase === "playing") {
        if (keepAll) {
          totalScore = team.totalScore + livePoints;
          roundScore = livePoints;
        } else {
          roundScore = null;
        }
      } else if (state.phase === "round_reveal" || state.phase === "final_podium") {
        roundScore = state.lastRoundDeltas[team.id] ?? 0;
      } else {
        roundScore = 0;
      }

      const standing: WordShakeTeamStanding = {
        teamId: team.id,
        teamName: team.name,
        color: team.hex,
        memberIds,
        memberNames,
        totalScore,
        roundWordCount: state.phase === "ready" ? 0 : pool.length,
        roundScore,
        uniqueWordCount: team.uniqueWordCount,
        cancelledWordCount: team.cancelledWordCount,
        bestWord: team.bestWord ? { ...team.bestWord } : null,
      };
      if (revealMode) {
        standing.words = pool.map((sub) =>
          toSubmittedWordView(sub, state.lastRoundWordMeta[sub.word]),
        );
      }
      teams.push(standing);
    }
    teams.sort(
      (a, b) =>
        b.totalScore - a.totalScore ||
        (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0) ||
        a.teamName.localeCompare(b.teamName),
    );
  }

  return { players, teams };
}

/* -------------------------------------------------------------------------- */
/* Round scoring & reveal                                                     */
/* -------------------------------------------------------------------------- */

function buildReveal(state: WordShakeState): WordShakeRoundRevealView {
  const meta = state.lastRoundWordMeta;
  const { players: standings, teams: teamStandings } = buildStandings(state);

  const allSubs: WordShakeSubmission[] = [];
  for (const list of Object.values(state.roundSubmissions)) {
    for (const sub of list) allSubs.push(sub);
  }
  const foundWords = new Set(allSubs.map((sub) => sub.word));

  const cancelledDuplicates: WordShakeDuplicateGroup[] = [];
  for (const [word, info] of Object.entries(meta)) {
    if (!info.cancelled) continue;
    const sub = allSubs.find((entry) => entry.word === word);
    if (!sub) continue;
    cancelledDuplicates.push({
      word,
      basePoints: sub.basePoints,
      isThemeBonus: sub.isThemeBonus,
      foundBy: [...info.ownerNames],
    });
  }
  cancelledDuplicates.sort(
    (a, b) =>
      b.basePoints +
        (b.isThemeBonus ? WORDSHAKE_THEME_BONUS : 0) -
        (a.basePoints + (a.isThemeBonus ? WORDSHAKE_THEME_BONUS : 0)) ||
      b.word.length - a.word.length ||
      a.word.localeCompare(b.word),
  );

  let longestWordFound: WordShakeRoundRevealView["longestWordFound"] = null;
  let highestScoringWord: WordShakeRoundRevealView["highestScoringWord"] = null;
  for (const sub of allSubs) {
    if (meta[sub.word]?.cancelled) continue;
    const ownerName = submissionOwnerName(state, sub);
    if (
      !longestWordFound ||
      sub.word.length > longestWordFound.word.length ||
      (sub.word.length === longestWordFound.word.length &&
        sub.points > longestWordFound.points)
    ) {
      longestWordFound = { word: sub.word, points: sub.points, ownerName };
    }
    if (
      !highestScoringWord ||
      sub.points > highestScoringWord.points ||
      (sub.points === highestScoringWord.points &&
        sub.word.length > highestScoringWord.word.length)
    ) {
      highestScoringWord = { word: sub.word, points: sub.points, ownerName };
    }
  }

  const themeWordsOnBoard: WordShakeThemeWordReveal[] = state.themeSeedWords.map((seed) => {
    const word = normalizeWordShakeWord(seed.word);
    const info = meta[word];
    const hint = seed.hint ?? state.themeHints[word];
    return {
      word,
      ...(hint ? { hint } : {}),
      foundBy: info ? [...info.ownerNames] : [],
    };
  });

  const missedTopWords: WordShakeMissedWord[] = [];
  for (const entry of state.solved?.topWords ?? []) {
    if (foundWords.has(entry.word)) continue;
    const hint = state.themeHints[entry.word];
    missedTopWords.push({
      word: entry.word,
      points: entry.points,
      isThemeBonus: entry.isThemeBonus,
      ...(hint ? { hint } : {}),
    });
    if (missedTopWords.length >= 10) break;
  }

  return {
    roundNumber: state.roundIndex + 1,
    scoringMode: state.config.scoringMode,
    totalBoardWords: state.solved?.totalCommonCount ?? 0,
    longestWordFound,
    highestScoringWord,
    themeWordsOnBoard,
    cancelledDuplicates,
    missedTopWords,
    standings,
    teamStandings,
  };
}

/**
 * Scores the current round's submissions into `round_reveal`, applying
 * cancellation rules, updating cumulative records and building the reveal.
 */
function scoreCurrentRound(
  state: WordShakeState,
  silent = false,
): { state: WordShakeState; effects: GameEffect[] } {
  const isTeams = state.config.mode === "teams";
  const scoringMode = state.config.scoringMode;

  const previousRanks: Record<string, number> = {};
  if (isTeams) {
    const rows = teamsWithCompetingMembers(state).map((team) => ({
      id: team.id,
      score: team.totalScore,
    }));
    for (const row of rankScoreEntries(rows)) previousRanks[row.id] = row.rank;
  } else {
    const rows = Object.values(state.players)
      .filter((player) => isActiveInStandings(state, player.participantId))
      .map((player) => ({ id: player.participantId, score: player.totalScore }));
    for (const row of rankScoreEntries(rows)) previousRanks[row.id] = row.rank;
  }

  const players: Record<string, WordShakePlayerRecord> = {};
  for (const [id, player] of Object.entries(state.players)) {
    players[id] = {
      ...player,
      bestWord: player.bestWord ? { ...player.bestWord } : null,
      longestWord: player.longestWord ? { ...player.longestWord } : null,
    };
  }
  let teams = state.teams.map((team) => ({
    ...team,
    memberIds: [...team.memberIds],
    bestWord: team.bestWord ? { ...team.bestWord } : null,
    longestWord: team.longestWord ? { ...team.longestWord } : null,
  }));

  const lastRoundDeltas: Record<string, number> = {};
  const addDelta = (key: string, points: number): void => {
    lastRoundDeltas[key] = (lastRoundDeltas[key] ?? 0) + points;
  };
  const lastRoundWordMeta: Record<string, WordShakeWordMeta> = {};

  const allSubs: WordShakeSubmission[] = [];
  for (const list of Object.values(state.roundSubmissions)) {
    for (const sub of list) allSubs.push(sub);
  }

  const groups = new Map<string, WordShakeSubmission[]>();
  for (const sub of allSubs) {
    const existing = groups.get(sub.word);
    if (existing) existing.push(sub);
    else groups.set(sub.word, [sub]);
  }

  const teamName = (teamId: string | null): string | undefined =>
    teamId ? teams.find((team) => team.id === teamId)?.name : undefined;

  let matchUniqueWordCount = state.matchUniqueWordCount;
  let matchCancelledWordCount = state.matchCancelledWordCount;
  let matchLongestWord = state.matchLongestWord ? { ...state.matchLongestWord } : null;
  let matchBestWord = state.matchBestWord ? { ...state.matchBestWord } : null;

  for (const [word, subs] of groups) {
    const ownerKeys: string[] = [];
    const ownerNames: string[] = [];
    for (const sub of subs) {
      const key = isTeams ? (sub.teamId ?? `player:${sub.participantId}`) : sub.participantId;
      if (ownerKeys.includes(key)) continue;
      ownerKeys.push(key);
      const name =
        isTeams && sub.teamId
          ? (teamName(sub.teamId) ?? state.roster[sub.participantId]?.nickname ?? "Team")
          : (state.roster[sub.participantId]?.nickname ?? "Player");
      ownerNames.push(name);
    }

    const cancelled = scoringMode === "unique_only" && ownerKeys.length >= 2;
    lastRoundWordMeta[word] = {
      cancelled,
      ownerKeys: [...ownerKeys],
      ownerNames: [...ownerNames],
    };

    if (cancelled) {
      matchCancelledWordCount += 1;
      for (const sub of subs) {
        const player = players[sub.participantId];
        if (player) {
          player.cancelledWordCount += 1;
        }
        if (isTeams && sub.teamId) {
          teams = teams.map((team) =>
            team.id === sub.teamId
              ? { ...team, cancelledWordCount: team.cancelledWordCount + 1 }
              : team,
          );
        }
      }
      continue;
    }

    matchUniqueWordCount += 1;
    for (const sub of subs) {
      if (!players[sub.participantId]) {
        players[sub.participantId] = createEmptyPlayer(sub.participantId);
      }
      const player = players[sub.participantId]!;
      player.totalScore += sub.points;
      player.uniqueWordCount += 1;
      player.bestWord = pickBetterWord(player.bestWord, sub.word, sub.points);
      player.longestWord = pickLongerWord(player.longestWord, sub.word, sub.points);
      addDelta(sub.participantId, sub.points);

      if (isTeams && sub.teamId) {
        teams = teams.map((team) => {
          if (team.id !== sub.teamId) return team;
          return {
            ...team,
            totalScore: team.totalScore + sub.points,
            uniqueWordCount: team.uniqueWordCount + 1,
            bestWord: pickBetterWord(team.bestWord, sub.word, sub.points),
            longestWord: pickLongerWord(team.longestWord, sub.word, sub.points),
          };
        });
        addDelta(sub.teamId, sub.points);
      }

      const ownerKey = isTeams ? (sub.teamId ?? sub.participantId) : sub.participantId;
      const ownerName =
        isTeams && sub.teamId
          ? (teamName(sub.teamId) ?? state.roster[sub.participantId]?.nickname ?? "Team")
          : (state.roster[sub.participantId]?.nickname ?? "Player");

      if (
        !matchLongestWord ||
        sub.word.length > matchLongestWord.word.length ||
        (sub.word.length === matchLongestWord.word.length &&
          sub.points > matchLongestWord.points)
      ) {
        matchLongestWord = { word: sub.word, points: sub.points, ownerName, ownerId: ownerKey };
      }
      if (
        !matchBestWord ||
        sub.points > matchBestWord.points ||
        (sub.points === matchBestWord.points &&
          sub.word.length > matchBestWord.word.length)
      ) {
        matchBestWord = { word: sub.word, points: sub.points, ownerName, ownerId: ownerKey };
      }
    }
  }

  const revealBase: WordShakeState = {
    ...state,
    phase: "round_reveal",
    paused: false,
    pausedAt: null,
    roundStartedAt: null,
    roundEndsAt: null,
    players,
    teams,
    previousRanks,
    lastRoundDeltas,
    lastRoundWordMeta,
    matchUniqueWordCount,
    matchCancelledWordCount,
    matchLongestWord,
    matchBestWord,
    roundsScored: state.roundsScored + 1,
  };
  const reveal = buildReveal(revealBase);
  const next: WordShakeState = { ...revealBase, reveal };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: WORDSHAKE_ROUND_TIMER_ID },
  ];
  if (!silent) {
    effects.push({ type: "cue_sound", cue: "buzz", audience: "all" });
  }
  return { state: next, effects };
}

/* -------------------------------------------------------------------------- */
/* Round lifecycle                                                            */
/* -------------------------------------------------------------------------- */

function startRound(
  ctx: GameContext,
  state: WordShakeState,
  roundIndex: number,
): TransitionResult<WordShakeState> {
  const config = state.config;
  const extraSet = new Set(state.extraThemeWords);

  let players = syncPlayers(state.players, state.roster);
  let teams = state.teams;
  const freshTeamIds: string[] = [];
  if (config.mode === "teams") {
    for (const participant of Object.values(state.roster)) {
      if (isCompetingParticipant(participant)) {
        teams = addParticipantToTeams(
          teams,
          participant.id,
          config,
          state.roster,
          (teamId) => freshTeamIds.push(teamId),
        );
      }
    }
  }

  const generated = generateWordShakeBoard({
    gridSize: config.gridSize,
    minWordLength: config.minWordLength,
    random: ctx.random,
    themeCandidates: state.themeCandidates,
    extraThemeWords: extraSet,
    usedThemeWords: new Set(state.usedThemeWords),
  });

  const used = new Set(state.usedThemeWords);
  for (const seed of generated.seededThemeWords) {
    used.add(normalizeWordShakeWord(seed.word));
  }

  const durationMs = config.roundSeconds * 1000;
  const next: WordShakeState = {
    ...state,
    phase: "playing",
    roundIndex,
    roundVersion: state.roundVersion + 1,
    gridSize: config.gridSize,
    board: generated.board,
    solved: generated.solved,
    themeSeedWords: generated.seededThemeWords,
    usedThemeWords: [...used],
    paused: false,
    pausedAt: null,
    roundStartedAt: ctx.now,
    roundEndsAt: ctx.now + durationMs,
    roundSubmissions: {},
    lastRoundWordMeta: {},
    lastRoundDeltas: {},
    previousRanks: withoutTeamHistory(state.previousRanks, freshTeamIds),
    players,
    teams,
    reveal: null,
    awards: null,
    roundModeratedByIds: Object.values(state.roster)
      .filter((participant) => !isCompetingParticipant(participant))
      .map((participant) => participant.id),
  };

  const effects: GameEffect[] = [
    {
      type: "schedule_timer",
      timerId: WORDSHAKE_ROUND_TIMER_ID,
      durationMs,
      label: "Find words!",
    },
    { type: "cue_sound", cue: "turn_start", audience: "all" },
  ];
  return { state: next, effects };
}

function advanceFromReveal(
  ctx: GameContext,
  state: WordShakeState,
): TransitionResult<WordShakeState> {
  if (state.roundIndex + 1 < state.totalRounds) {
    return startRound(ctx, state, state.roundIndex + 1);
  }
  return finishGame(ctx, state);
}

function buildAwards(
  state: WordShakeState,
): Omit<WordShakeMatchAwards, "winnerLabel" | "summary"> {
  const isTeams = state.config.mode === "teams";
  const longestWord =
    state.matchLongestWord &&
    isMatchAwardOwnerActive(state, state.matchLongestWord.ownerId, isTeams)
      ? {
          word: state.matchLongestWord.word,
          points: state.matchLongestWord.points,
          ownerName: state.matchLongestWord.ownerName,
        }
      : null;
  const bestWord =
    state.matchBestWord &&
    isMatchAwardOwnerActive(state, state.matchBestWord.ownerId, isTeams)
      ? {
          word: state.matchBestWord.word,
          points: state.matchBestWord.points,
          ownerName: state.matchBestWord.ownerName,
        }
      : null;

  let mostUniqueWords: { count: number; ownerName: string } | null = null;
  let mostCancelledWords: { count: number; ownerName: string } | null = null;

  if (isTeams) {
    for (const team of teamsWithCompetingMembers(state)) {
      if (
        team.uniqueWordCount > 0 &&
        (!mostUniqueWords || team.uniqueWordCount > mostUniqueWords.count)
      ) {
        mostUniqueWords = { count: team.uniqueWordCount, ownerName: team.name };
      }
      if (
        team.cancelledWordCount > 0 &&
        (!mostCancelledWords || team.cancelledWordCount > mostCancelledWords.count)
      ) {
        mostCancelledWords = { count: team.cancelledWordCount, ownerName: team.name };
      }
    }
  } else {
    for (const [participantId, record] of Object.entries(state.players)) {
      const participant = state.roster[participantId];
      if (!participant || !isActiveInStandings(state, participantId)) continue;
      if (
        record.uniqueWordCount > 0 &&
        (!mostUniqueWords || record.uniqueWordCount > mostUniqueWords.count)
      ) {
        mostUniqueWords = { count: record.uniqueWordCount, ownerName: participant.nickname };
      }
      if (
        record.cancelledWordCount > 0 &&
        (!mostCancelledWords || record.cancelledWordCount > mostCancelledWords.count)
      ) {
        mostCancelledWords = {
          count: record.cancelledWordCount,
          ownerName: participant.nickname,
        };
      }
    }
  }

  return { longestWord, bestWord, mostUniqueWords, mostCancelledWords };
}

function buildFinalStandings(state: WordShakeState): GameStandingResult[] {
  const isTeams = state.config.mode === "teams";

  if (isTeams) {
    const teamRows = teamsWithCompetingMembers(state)
      .map((team) => ({
        id: team.id,
        name: team.name,
        score: team.totalScore,
        unique: team.uniqueWordCount,
        memberIds: activeTeamMemberIds(state, team),
      }))
      .sort(
        (a, b) =>
          b.score - a.score || b.unique - a.unique || a.name.localeCompare(b.name),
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
    .filter((player) => isActiveInStandings(state, player.participantId))
    .map((player) => ({
      id: player.participantId,
      name: state.roster[player.participantId]?.nickname ?? "Player",
      score: player.totalScore,
      unique: player.uniqueWordCount,
    }))
    .sort(
      (a, b) =>
        b.score - a.score || b.unique - a.unique || a.name.localeCompare(b.name),
    );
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

function joinNames(names: readonly string[]): string {
  if (names.length === 0) return "Nobody";
  if (names.length === 1) return names[0] ?? "Nobody";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/**
 * Builds the match awards + highlights (champion label included) from the live
 * roster so a player kicked or demoted while the podium is showing is never
 * left crowned or named as an award winner.
 */
function computeFinalAwardsOutcome(state: WordShakeState): {
  awards: WordShakeMatchAwards;
  highlights: Array<{ label: string; value: string }>;
} {
  const awardsCore = buildAwards(state);
  const isTeams = state.config.mode === "teams";

  const topRows = (
    isTeams
      ? teamsWithCompetingMembers(state).map((team) => ({
          id: team.id,
          score: team.totalScore,
          unique: team.uniqueWordCount,
          name: team.name,
        }))
      : Object.values(state.players)
          .filter((player) => isActiveInStandings(state, player.participantId))
          .map((player) => ({
            id: player.participantId,
            score: player.totalScore,
            unique: player.uniqueWordCount,
            name: state.roster[player.participantId]?.nickname ?? "Player",
          }))
  ).sort(
    (a, b) => b.score - a.score || b.unique - a.unique || a.name.localeCompare(b.name),
  );
  const rankedTop = rankScoreEntries(
    topRows.map((row) => ({ id: row.id, score: row.score })),
    state.previousRanks,
  );
  const rankById = new Map(rankedTop.map((row) => [row.id, row.rank] as const));
  const champions = topRows.filter((row) => (rankById.get(row.id) ?? 1) === 1);
  const championNames = joinNames(champions.map((row) => row.name));
  const topScore = champions[0]?.score ?? 0;
  const hasScoredRounds = state.roundsScored > 0;
  const hasWinner = hasScoredRounds && topScore > 0;

  let winnerLabel: string;
  let summary: string;
  if (!hasScoredRounds) {
    winnerLabel = "No winner";
    summary = "No rounds were completed.";
  } else if (!hasWinner) {
    winnerLabel = "No winner";
    summary = "No words were scored this game.";
  } else {
    winnerLabel = champions.length > 1 ? `${championNames} tie` : championNames;
    summary = `${championNames} ${champions.length > 1 ? "share" : "takes"} the crown with ${topScore} points!`;
  }

  const awards: WordShakeMatchAwards = {
    ...awardsCore,
    winnerLabel,
    summary,
  };

  const highlights: Array<{ label: string; value: string }> = [];
  if (hasWinner && champions.length > 0) {
    highlights.push({
      label:
        champions.length > 1
          ? isTeams
            ? "Joint team champions"
            : "Joint champions"
          : isTeams
            ? "Winning team"
            : "Champion",
      value: `${championNames} · ${topScore} pts`,
    });
  }
  if (awards.longestWord) {
    highlights.push({
      label: "Longest word",
      value: `${awards.longestWord.word.toUpperCase()} · ${awards.longestWord.points} pts (${awards.longestWord.ownerName})`,
    });
  }
  if (awards.bestWord) {
    highlights.push({
      label: "Best word",
      value: `${awards.bestWord.word.toUpperCase()} · ${awards.bestWord.points} pts (${awards.bestWord.ownerName})`,
    });
  }
  if (awards.mostUniqueWords) {
    highlights.push({
      label: "Most unique words",
      value: `${awards.mostUniqueWords.ownerName} · ${awards.mostUniqueWords.count}`,
    });
  }
  highlights.push({ label: "Rounds played", value: String(state.roundsScored) });

  return { awards, highlights };
}

/**
 * Recomputes the stored podium awards from the current active roster when
 * someone leaves or changes role during the final podium. Never re-emits
 * commit_result.
 */
function refreshPodiumOutcomes(state: WordShakeState): WordShakeState {
  if (state.phase !== "final_podium") return state;
  const { awards } = computeFinalAwardsOutcome(state);
  return { ...state, awards };
}

function finishGame(
  ctx: GameContext,
  state: WordShakeState,
  extraEffects: GameEffect[] = [],
): TransitionResult<WordShakeState> {
  void ctx;
  const { awards, highlights } = computeFinalAwardsOutcome(state);
  const { summary } = awards;
  const standings = buildFinalStandings(state);
  const hasScoredRounds = state.roundsScored > 0;

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_all_timers" },
    { type: "cue_sound", cue: "fanfare", audience: "all" },
  ];
  if (!state.committed && hasScoredRounds) {
    const result: GameFinalResult = {
      gameId: WORDSHAKE_GAME_ID,
      standings,
      summary,
      highlights,
    };
    effects.push({ type: "commit_result", result });
  }

  const next: WordShakeState = {
    ...state,
    phase: "final_podium",
    paused: false,
    pausedAt: null,
    roundStartedAt: null,
    roundEndsAt: null,
    reveal: null,
    awards,
    roundSubmissions: {},
    lastRoundWordMeta: {},
    committed: true,
  };
  return { state: next, effects };
}

/* -------------------------------------------------------------------------- */
/* Projection helpers                                                         */
/* -------------------------------------------------------------------------- */

function buildMyWords(
  state: WordShakeState,
  viewerParticipantId: string | null,
  moderating: boolean,
): WordShakeSubmittedWordView[] {
  if (!viewerParticipantId || moderating) return [];
  if (state.phase !== "playing" && state.phase !== "round_reveal") return [];

  let subs: WordShakeSubmission[] = [];
  if (state.config.mode === "teams") {
    const team = findTeamForParticipant(state.teams, viewerParticipantId);
    if (team) {
      for (const memberId of team.memberIds) {
        const list = state.roundSubmissions[memberId];
        if (list) subs.push(...list);
      }
    }
  } else {
    subs = state.roundSubmissions[viewerParticipantId] ?? [];
  }

  return [...subs]
    .sort((a, b) => a.submittedAt - b.submittedAt)
    .map((sub) =>
      toSubmittedWordView(
        sub,
        state.phase === "round_reveal" ? state.lastRoundWordMeta[sub.word] : undefined,
      ),
    );
}

function buildModeratorSpoiler(state: WordShakeState): WordShakeModeratorSpoiler {
  const feed: WordShakeModeratorFeedEntry[] = [];
  for (const [participantId, list] of Object.entries(state.roundSubmissions)) {
    const participant = state.roster[participantId];
    if (participant && !isCompetingParticipant(participant)) continue;
    for (const sub of list) {
      const team = sub.teamId
        ? state.teams.find((entry) => entry.id === sub.teamId)
        : undefined;
      feed.push({
        word: sub.word,
        points: sub.points,
        isThemeBonus: sub.isThemeBonus,
        ownerId: participantId,
        ownerName: participant?.nickname ?? "Player",
        ...(team ? { teamName: team.name } : {}),
        submittedAt: sub.submittedAt,
      });
    }
  }
  feed.sort((a, b) => b.submittedAt - a.submittedAt || a.word.localeCompare(b.word));

  return {
    feed,
    seededThemeWords: state.themeSeedWords.map((seed) => ({
      word: normalizeWordShakeWord(seed.word),
      ...(seed.hint ? { hint: seed.hint } : {}),
    })),
    topBoardWords: (state.solved?.topWords ?? [])
      .slice(0, 10)
      .map((entry) => ({ word: entry.word, points: entry.points })),
  };
}

function buildLengthBuckets(
  state: WordShakeState,
  myWords: readonly WordShakeSubmittedWordView[],
): WordShakeLengthBucket[] {
  if (state.phase === "ready") return [];
  return ([3, 4, 5, 6, 7] as const).map((bucket) => {
    const label = bucket === 7 ? "7+" : `${bucket}L`;
    const totalPossible = state.solved?.bucketTotals[bucket] ?? 0;
    const myFound = myWords.filter((entry) => {
      const len = entry.word.length;
      return (len >= 7 ? 7 : len) === bucket;
    }).length;
    return { length: bucket, label, totalPossible, myFound };
  });
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const wordshakeServerModule = defineServerGameModule<
  WordShakeConfig,
  WordShakeState,
  WordShakeAction,
  WordShakeView
>({
  manifest: WORDSHAKE_MANIFEST,
  configSchema: WordShakeConfigSchema as unknown as ZodType<WordShakeConfig>,
  defaultConfig: DEFAULT_WORDSHAKE_CONFIG,
  actionSchema: WordShakeActionSchema,

  createInitialState(ctx, rawConfig) {
    const config = WordShakeConfigSchema.parse(rawConfig ?? {});
    const loaded = loadThemePacks(ctx, config);
    const roster = buildRoster(ctx.participants);
    const competing = getCompetingParticipants(Object.values(roster));
    const players: Record<string, WordShakePlayerRecord> = {};
    for (const participant of competing) {
      players[participant.id] = createEmptyPlayer(participant.id);
    }
    const teams = buildTeams(
      config,
      competing.map((participant) => participant.id),
    );

    const state: WordShakeState = {
      phase: "ready",
      config,
      packTitles: loaded.packTitles,
      extraThemeWords: loaded.extraThemeWords,
      themeHints: loaded.themeHints,
      themeCandidates: loaded.themeCandidates,
      roundIndex: 0,
      totalRounds: config.roundCount,
      roundVersion: 0,
      board: [],
      gridSize: config.gridSize,
      themeSeedWords: [],
      usedThemeWords: [],
      solved: null,
      paused: false,
      roundStartedAt: null,
      roundEndsAt: null,
      pausedAt: null,
      roundSubmissions: {},
      lastRoundWordMeta: {},
      lastRoundDeltas: {},
      players,
      teams,
      roster,
      previousRanks: {},
      reveal: null,
      awards: null,
      matchUniqueWordCount: 0,
      matchCancelledWordCount: 0,
      matchLongestWord: null,
      matchBestWord: null,
      roundsScored: 0,
      roundModeratedByIds: [],
      committed: false,
    };

    return { state };
  },

  handleAction(ctx, state, actor: GameActor, action) {
    /* ------------------------------ submit_word --------------------------- */
    if (action.type === "submit_word") {
      if (state.phase !== "playing") {
        return { state, error: "No round is open right now." };
      }
      if (state.paused) {
        return { state, error: "The round is paused — wait for the host to resume." };
      }
      const participant = state.roster[actor.participantId];
      if (!participant || !isCompetingParticipant(participant)) {
        return { state, error: "Only competing players can submit words." };
      }
      if (!participant.connected) {
        return { state, error: "Reconnect before submitting words." };
      }
      if (state.roundModeratedByIds.includes(actor.participantId)) {
        return {
          state,
          error: "You moderated this round — you'll rejoin on the next round.",
        };
      }

      const word = normalizeWordShakeWord(action.word);
      if (word.length < state.config.minWordLength) {
        return {
          state,
          error: `Words must be at least ${state.config.minWordLength} letters.`,
        };
      }

      let traceable: boolean;
      if (action.path && action.path.length > 0) {
        traceable = validatePathOnBoard(
          state.board,
          state.config.gridSize,
          action.path,
          word,
        );
      } else {
        traceable = findWordPathOnBoard(state.board, state.config.gridSize, word) !== null;
      }
      if (!traceable) {
        return { state, error: "Word cannot be traced on this board." };
      }

      const extraSet = new Set(state.extraThemeWords);
      if (!isValidDictionaryWord(word, extraSet)) {
        return { state, error: "Not in the Word Shake dictionary." };
      }

      const isTeams = state.config.mode === "teams";
      const team = isTeams
        ? findTeamForParticipant(state.teams, actor.participantId)
        : undefined;
      if (isTeams && !team) {
        return { state, error: "You are not assigned to a squad yet." };
      }

      const myList = state.roundSubmissions[actor.participantId] ?? [];
      if (myList.some((sub) => sub.word === word)) {
        return { state, error: "Already found!" };
      }
      if (isTeams && team) {
        for (const memberId of team.memberIds) {
          if (memberId === actor.participantId) continue;
          const list = state.roundSubmissions[memberId];
          if (list?.some((sub) => sub.word === word)) {
            return { state, error: "Your squad already found that word!" };
          }
        }
      }

      const basePoints = wordshakeBasePoints(word);
      const isThemeBonus = extraSet.has(word);
      const bonusPoints = isThemeBonus ? WORDSHAKE_THEME_BONUS : 0;
      const points = basePoints + bonusPoints;
      const isRareWord = !isThemeBonus && !isCommonEnglishWord(word);
      const praise = wordshakePraiseForWord(word, isThemeBonus);

      const submission: WordShakeSubmission = {
        word,
        participantId: actor.participantId,
        teamId: team?.id ?? null,
        basePoints,
        bonusPoints,
        points,
        isThemeBonus,
        isRareWord,
        praise,
        submittedAt: ctx.now,
      };

      const nextState: WordShakeState = {
        ...state,
        roundSubmissions: {
          ...state.roundSubmissions,
          [actor.participantId]: [...myList, submission],
        },
      };
      const effects: GameEffect[] = [
        { type: "cue_sound", cue: "correct", audience: { participantId: actor.participantId } },
      ];
      return { state: nextState, effects };
    }

    if (!actor.isGm) {
      return { state, error: "Only the game master can do that." };
    }

    switch (action.type) {
      case "gm_start_round": {
        if (action.expectedPhase !== undefined && action.expectedPhase !== state.phase) {
          return { state };
        }
        if (state.phase === "ready") {
          return startRound(ctx, state, 0);
        }
        if (state.phase === "round_reveal") {
          return advanceFromReveal(ctx, state);
        }
        if (state.phase === "playing") {
          return { state, error: "A round is already in progress." };
        }
        return { state, error: "The game has already finished." };
      }

      case "gm_next": {
        if (action.expectedPhase !== undefined && action.expectedPhase !== state.phase) {
          return { state };
        }
        if (state.phase === "ready") {
          return startRound(ctx, state, 0);
        }
        if (state.phase === "playing") {
          const scored = scoreCurrentRound(state);
          return { state: scored.state, effects: scored.effects };
        }
        if (state.phase === "round_reveal") {
          return advanceFromReveal(ctx, state);
        }
        return { state, error: "The game has already finished." };
      }

      case "gm_pause_toggle": {
        if (state.phase !== "playing") {
          return { state, error: "You can only pause during a round." };
        }
        if (!state.paused) {
          const nextState: WordShakeState = {
            ...state,
            paused: true,
            pausedAt: ctx.now,
          };
          return {
            state: nextState,
            effects: [{ type: "pause_timer", timerId: WORDSHAKE_ROUND_TIMER_ID }],
          };
        }
        const pausedAt = state.pausedAt ?? ctx.now;
        const shift = Math.max(0, ctx.now - pausedAt);
        const shiftedSubmissions: Record<string, WordShakeSubmission[]> = {};
        for (const [participantId, list] of Object.entries(state.roundSubmissions)) {
          shiftedSubmissions[participantId] = list.map((sub) => ({
            ...sub,
            submittedAt: sub.submittedAt + shift,
          }));
        }
        const nextState: WordShakeState = {
          ...state,
          paused: false,
          pausedAt: null,
          roundStartedAt: (state.roundStartedAt ?? ctx.now) + shift,
          roundEndsAt: (state.roundEndsAt ?? ctx.now) + shift,
          roundSubmissions: shiftedSubmissions,
        };
        return {
          state: nextState,
          effects: [{ type: "resume_timer", timerId: WORDSHAKE_ROUND_TIMER_ID }],
        };
      }

      case "gm_end_round": {
        if (action.expectedPhase !== undefined && action.expectedPhase !== state.phase) {
          return { state };
        }
        if (state.phase !== "playing") {
          return { state, error: "No round is in progress." };
        }
        const scored = scoreCurrentRound(state);
        return { state: scored.state, effects: scored.effects };
      }

      case "gm_rematch": {
        if (state.phase !== "final_podium") {
          return { state, error: "Rematch is only available after the final podium." };
        }
        const players: Record<string, WordShakePlayerRecord> = {};
        for (const participant of Object.values(state.roster)) {
          if (isCompetingParticipant(participant)) {
            players[participant.id] = createEmptyPlayer(participant.id);
          }
        }
        let teams: WordShakeTeamState[] = state.teams.map((team) => ({
          ...team,
          memberIds: team.memberIds.filter((id) => isParticipantCompeting(state, id)),
          totalScore: 0,
          uniqueWordCount: 0,
          cancelledWordCount: 0,
          bestWord: null,
          longestWord: null,
        }));
        // Roster members who joined during the podium were never seated on a
        // squad; seat them now so a fresh rematch includes everyone (QA7-02).
        for (const participant of Object.values(state.roster)) {
          if (!isCompetingParticipant(participant)) continue;
          if (!players[participant.id]) {
            players[participant.id] = createEmptyPlayer(participant.id);
          }
          if (
            state.config.mode === "teams" &&
            !teams.some((team) => team.memberIds.includes(participant.id))
          ) {
            teams = addParticipantToTeams(teams, participant.id, state.config, state.roster);
          }
        }
        const nextState: WordShakeState = {
          ...state,
          phase: "ready",
          board: [],
          gridSize: state.config.gridSize,
          solved: null,
          themeSeedWords: [],
          roundIndex: 0,
          roundVersion: state.roundVersion + 1,
          usedThemeWords: [],
          paused: false,
          pausedAt: null,
          roundStartedAt: null,
          roundEndsAt: null,
          roundSubmissions: {},
          lastRoundWordMeta: {},
          lastRoundDeltas: {},
          previousRanks: {},
          players,
          teams,
          reveal: null,
          awards: null,
          matchUniqueWordCount: 0,
          matchCancelledWordCount: 0,
          matchLongestWord: null,
          matchBestWord: null,
          roundsScored: 0,
          roundModeratedByIds: [],
          committed: false,
        };
        return { state: nextState, effects: [{ type: "clear_all_timers" }] };
      }

      case "end_game": {
        if (state.phase === "final_podium") {
          return { state, error: "The game has already finished." };
        }
        let working = state;
        const effects: GameEffect[] = [];
        if (working.phase === "playing") {
          const scored = scoreCurrentRound(working, true);
          working = scored.state;
          effects.push(...scored.effects);
        }
        return finishGame(ctx, working, effects);
      }

      default:
        return { state, error: "Unknown action." };
    }
  },

  handleTimer(ctx, state, timerId) {
    void ctx;
    if (timerId !== WORDSHAKE_ROUND_TIMER_ID) {
      return { state };
    }
    if (state.phase !== "playing" || state.paused) {
      return { state };
    }
    const scored = scoreCurrentRound(state);
    return { state: scored.state, effects: scored.effects };
  },

  handleParticipantChange(ctx, state, event: ParticipantEvent) {
    void ctx;
    const isTeams = state.config.mode === "teams";
    let roster = state.roster;
    let players = state.players;
    let teams = state.teams;
    let roundSubmissions = state.roundSubmissions;
    let roundModeratedByIds = state.roundModeratedByIds;
    const effects: GameEffect[] = [];
    const freshTeamIds: string[] = [];
    const noteFreshTeam = (teamId: string): void => {
      freshTeamIds.push(teamId);
    };

    switch (event.type) {
      case "joined":
      case "profile_updated": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (isCompetingParticipant(event.participant) && state.phase !== "final_podium") {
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
        if (roundSubmissions[event.participantId]) {
          const { [event.participantId]: _removedSubs, ...restSubs } = roundSubmissions;
          void _removedSubs;
          roundSubmissions = restSubs;
        }
        if (isTeams) {
          teams = removeParticipantFromTeams(teams, event.participantId);
        }
        roundModeratedByIds = roundModeratedByIds.filter(
          (id) => id !== event.participantId,
        );
        break;
      }
      case "gm_changed": {
        const existing = roster[event.participantId];
        if (existing) {
          const wasCompeting = isCompetingParticipant(existing);
          const updated: GameParticipant = {
            ...existing,
            isGm: event.isGm,
            gmMode: event.gmMode,
          };
          roster = { ...roster, [event.participantId]: updated };
          if (isCompetingParticipant(updated)) {
            if (state.phase !== "final_podium") {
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
          } else {
            // Never delete players[event.participantId] — preserve prior-round
            // score/stats cleanly if they later switch back to Playing.
            if (state.phase === "playing") {
              if (!roundModeratedByIds.includes(event.participantId)) {
                roundModeratedByIds = [...roundModeratedByIds, event.participantId];
              }
              if (wasCompeting) {
                if (roundSubmissions[event.participantId]) {
                  const { [event.participantId]: _removedSubs, ...restSubs } =
                    roundSubmissions;
                  void _removedSubs;
                  roundSubmissions = restSubs;
                }
                effects.push({
                  type: "toast",
                  message: "Switched to Moderating — sitting out this round.",
                  level: "info",
                  audience: "all",
                });
              }
            }
          }
        }
        break;
      }
      default:
        break;
    }

    let nextState: WordShakeState = {
      ...state,
      roster,
      players,
      teams,
      roundSubmissions,
      roundModeratedByIds,
    };
    if (freshTeamIds.length > 0) {
      nextState = {
        ...nextState,
        previousRanks: withoutTeamHistory(nextState.previousRanks, freshTeamIds),
        lastRoundDeltas: withoutTeamHistory(nextState.lastRoundDeltas, freshTeamIds),
      };
    }

    if (event.type === "left") {
      // Drop match superlatives owned by a departed player/team so awards
      // never credit someone who is no longer in the room.
      if (
        nextState.matchLongestWord &&
        !isMatchAwardOwnerActive(
          nextState,
          nextState.matchLongestWord.ownerId,
          isTeams,
        )
      ) {
        nextState = { ...nextState, matchLongestWord: null };
      }
      if (
        nextState.matchBestWord &&
        !isMatchAwardOwnerActive(nextState, nextState.matchBestWord.ownerId, isTeams)
      ) {
        nextState = { ...nextState, matchBestWord: null };
      }

      if (nextState.phase === "round_reveal" && nextState.reveal) {
        const activeOwnerKeys = new Set<string>();
        for (const participant of Object.values(nextState.roster)) {
          if (!isCompetingParticipant(participant)) continue;
          activeOwnerKeys.add(participant.id);
          activeOwnerKeys.add(`player:${participant.id}`);
        }
        if (isTeams) {
          for (const team of teamsWithCompetingMembers(nextState)) {
            activeOwnerKeys.add(team.id);
          }
        }
        const prunedMeta: Record<string, WordShakeWordMeta> = {};
        for (const [word, info] of Object.entries(nextState.lastRoundWordMeta)) {
          const ownerKeys: string[] = [];
          const ownerNames: string[] = [];
          for (let i = 0; i < info.ownerKeys.length; i += 1) {
            const key = info.ownerKeys[i];
            if (!key || !activeOwnerKeys.has(key)) continue;
            ownerKeys.push(key);
            ownerNames.push(info.ownerNames[i] ?? "Player");
          }
          if (ownerKeys.length === 0) continue;
          prunedMeta[word] = {
            cancelled: info.cancelled,
            ownerKeys,
            ownerNames,
          };
        }
        const { [event.participantId]: _removedDelta, ...restDeltas } =
          nextState.lastRoundDeltas;
        void _removedDelta;
        const revealBase: WordShakeState = {
          ...nextState,
          lastRoundWordMeta: prunedMeta,
          lastRoundDeltas: restDeltas,
        };
        nextState = { ...revealBase, reveal: buildReveal(revealBase) };
      }
    }

    if (
      nextState.phase === "final_podium" &&
      (event.type === "left" ||
        event.type === "gm_changed" ||
        event.type === "profile_updated")
    ) {
      nextState = refreshPodiumOutcomes(nextState);
    }

    return effects.length > 0 ? { state: nextState, effects } : { state: nextState };
  },

  projectState(state, viewer: StateViewer): WordShakeView {
    const moderating = isModeratingGm(viewer);
    const viewerParticipantId =
      viewer.kind === "participant" ? viewer.participantId : null;
    const me = viewerParticipantId ? state.roster[viewerParticipantId] : undefined;
    const isCompeting = viewerParticipantId
      ? me
        ? isCompetingParticipant(me)
        : state.players[viewerParticipantId] !== undefined
      : false;
    const canActAsGm = viewer.kind === "participant" && viewer.isGm;
    const isTeams = state.config.mode === "teams";
    const myTeam =
      isTeams && viewerParticipantId
        ? findTeamForParticipant(state.teams, viewerParticipantId)
        : undefined;

    const { players, teams } = buildStandings(state);
    const myWords = buildMyWords(state, viewerParticipantId, moderating);
    const myTentativePoints = myWords.reduce((sum, entry) => {
      if (state.phase === "round_reveal" && entry.cancelled) return sum;
      return sum + entry.points;
    }, 0);

    const canSubmit =
      state.phase === "playing" &&
      !state.paused &&
      isCompeting &&
      me !== undefined &&
      me.connected &&
      !(viewerParticipantId && state.roundModeratedByIds.includes(viewerParticipantId));

    const view: WordShakeView = {
      phase: state.phase,
      config: state.config,
      packTitles: state.packTitles,
      roundNumber: Math.min(state.roundIndex + 1, state.totalRounds),
      totalRounds: state.totalRounds,
      roundVersion: state.roundVersion,
      paused: state.paused,
      board: state.phase === "ready" ? [] : [...state.board],
      gridSize: state.gridSize,
      lengthBuckets: buildLengthBuckets(state, myWords),
      themeWordCountOnBoard:
        state.phase === "ready" ? 0 : state.themeSeedWords.length,
      myWords,
      myTentativePoints,
      myTeamId: myTeam?.id ?? null,
      myTeamName: myTeam?.name ?? null,
      isCompeting,
      canSubmit,
      players,
      teams,
      reveal: state.phase === "round_reveal" ? state.reveal : null,
      awards: state.phase === "final_podium" ? state.awards : null,
      moderatorSpoiler: moderating ? buildModeratorSpoiler(state) : null,
      canActAsGm,
      isModerating: moderating,
    };
    return view;
  },

  getLeaderboard(state): LeaderboardSnapshot | null {
    const subtitle =
      state.phase === "final_podium"
        ? "Final results"
        : `Round ${Math.min(state.roundIndex + 1, state.totalRounds)} of ${state.totalRounds}`;
    const keepAll = state.config.scoringMode === "keep_all";
    const livePlaying = state.phase === "playing" && keepAll;

    if (state.config.mode === "teams") {
      const baseRows = teamsWithCompetingMembers(state)
        .map((team) => {
          const memberIds = activeTeamMemberIds(state, team);
          const pool: WordShakeSubmission[] = [];
          for (const id of memberIds) {
            const subs = state.roundSubmissions[id];
            if (subs) pool.push(...subs);
          }
          const live = pool.reduce((sum, sub) => sum + sub.points, 0);
          return {
            id: team.id,
            label: team.name,
            teamId: team.id,
            teamName: team.name,
            teamColor: team.hex,
            memberIds,
            memberCount: memberIds.length,
            score: team.totalScore + (livePlaying ? live : 0),
            delta: livePlaying ? live : (state.lastRoundDeltas[team.id] ?? 0),
            unique: team.uniqueWordCount,
            cancelled: team.cancelledWordCount,
          };
        })
        .sort(
          (a, b) =>
            b.score - a.score ||
            b.unique - a.unique ||
            a.label.localeCompare(b.label),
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
        delta: row.delta,
        rank: row.rank,
        ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
        meta: {
          uniqueWords: row.unique,
          cancelledWords: row.cancelled,
          memberCount: row.memberCount,
        },
      }));
      return {
        title: "Team Standings",
        subtitle,
        unit: "pts",
        mode: "team",
        entries,
      };
    }

    const baseRows = Object.values(state.players)
      .map((player) => {
        const participant = state.roster[player.participantId];
        if (!participant || !isActiveInStandings(state, player.participantId)) return null;
        const subs = state.roundSubmissions[player.participantId] ?? [];
        const live = subs.reduce((sum, sub) => sum + sub.points, 0);
        return {
          id: player.participantId,
          label: participant.nickname,
          avatarColor: participant.avatarColor,
          avatarIcon: participant.avatarIcon,
          score: player.totalScore + (livePlaying ? live : 0),
          delta: livePlaying ? live : (state.lastRoundDeltas[player.participantId] ?? 0),
          unique: player.uniqueWordCount,
          cancelled: player.cancelledWordCount,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.unique - a.unique ||
          a.label.localeCompare(b.label),
      );
    const ranked = rankScoreEntries(baseRows, state.previousRanks);
    const entries: LeaderboardEntry[] = ranked.map((row) => ({
      id: row.id,
      label: row.label,
      avatarColor: row.avatarColor,
      avatarIcon: row.avatarIcon,
      score: row.score,
      delta: row.delta,
      rank: row.rank,
      ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
      meta: { uniqueWords: row.unique, cancelledWords: row.cancelled },
    }));
    return {
      title: "Word Shake Standings",
      subtitle,
      unit: "pts",
      mode: "individual",
      entries,
    };
  },

  isFinished(state) {
    return state.phase === "final_podium";
  },
});
