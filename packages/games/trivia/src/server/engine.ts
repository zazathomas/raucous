import {
  answersMatch,
  DEFAULT_AVATAR_ICON_ID,
  TEAM_PRESETS,
  TriviaQuestionSchema,
  type AvatarColorId,
  type ContentPackFull,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type TriviaQuestion,
} from "@raucous/shared";
import {
  defineServerGameModule,
  getCompetingParticipants,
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

import {
  DEFAULT_TRIVIA_CONFIG,
  TRIVIA_GAME_ID,
  TRIVIA_MANIFEST,
  TriviaActionSchema,
  TriviaConfigSchema,
  clampUnit,
  computeTriviaBasePoints,
  computeTriviaStreakBonus,
  normalizeSubcategory,
  subcategoryKey,
  type TriviaAction,
  type TriviaConfig,
  type TriviaHighlight,
  type TriviaModeratorSubmissionView,
  type TriviaMyRoundResultView,
  type TriviaPhase,
  type TriviaPlayerResult,
  type TriviaPodiumView,
  type TriviaProjectedQuestion,
  type TriviaTeamResult,
  type TriviaTeamView,
  type TriviaView,
} from "../shared";
import type { ZodType } from "zod";
import { TRIVIA_BUILTIN_PACKS } from "./packs";

export const QUESTION_TIMER_ID = "question";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface TriviaSubmission {
  participantId: string;
  optionIndex?: number;
  boolValue?: boolean;
  textAnswer?: string;
  submittedAt: number;
  /** Teams mode: teammate nickname frozen at lock-in time. */
  submittedByNickname?: string;
}

/** A playable question tagged with the subcategory it came from. */
export interface TriviaQuestionRecord extends TriviaQuestion {
  subcategory: string;
}

export interface TriviaPlayerRecord {
  participantId: string;
  score: number;
  streak: number;
  correctCount: number;
  bestStreak: number;
}

export interface TriviaInternalResult {
  participantId: string;
  answered: boolean;
  isCorrect: boolean;
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  pointsAwarded: number;
  streakBefore: number;
  bestStreakBefore: number;
  streak: number;
  answerDisplay: string;
  overridden: boolean;
}

export interface TriviaTeamState {
  id: string;
  name: string;
  colorId: AvatarColorId;
  hex: string;
  memberIds: string[];
  score: number;
  streak: number;
  correctCount: number;
  bestStreak: number;
}

export interface TriviaTeamInternalResult {
  teamId: string;
  answered: boolean;
  isCorrect: boolean;
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  pointsAwarded: number;
  streakBefore: number;
  bestStreakBefore: number;
  streak: number;
  answerDisplay: string;
  overridden: boolean;
  submitterParticipantId: string | null;
  submitterNickname: string | null;
}

export interface TriviaState {
  phase: TriviaPhase;
  config: TriviaConfig;
  packTitles: string[];
  selectedSubcategories: string[];
  questions: TriviaQuestionRecord[];
  questionIndex: number;
  paused: boolean;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  pausedAt: number | null;
  /** Solo mode: keyed by participantId. Teams mode: keyed by teamId. */
  submissions: Record<string, TriviaSubmission>;
  roundResults: TriviaInternalResult[] | null;
  /** Teams mode round results, one per squad. */
  teamRoundResults: TriviaTeamInternalResult[] | null;
  /** Teams mode squads with persistent scores and streaks. */
  teams: TriviaTeamState[];
  /** Teams mode: per-participant points earned for their squad (retained after moderating switch). */
  teamMemberPoints: Record<string, number>;
  /** True when the last question was finalized by the timer expiring. */
  endedByTimeout: boolean;
  /** GMs who moderated the active question and must not answer it. */
  questionModeratedByIds: string[];
  /** Participants who competed at some point before the podium (R8-03). */
  playedParticipantIds: string[];
  players: Record<string, TriviaPlayerRecord>;
  previousRanks: Record<string, number>;
  lastRoundDeltas: Record<string, number>;
  roster: Record<string, GameParticipant>;
  podium: TriviaPodiumView | null;
}

/* -------------------------------------------------------------------------- */
/* Question preparation                                                       */
/* -------------------------------------------------------------------------- */

function isPlayableQuestion(question: TriviaQuestion): boolean {
  if (question.type === "multiple_choice") {
    if (!question.options || question.options.length < 2) return false;
    return (
      typeof question.correctIndex === "number" &&
      Number.isInteger(question.correctIndex) &&
      question.correctIndex >= 0 &&
      question.correctIndex < question.options.length
    );
  }
  if (question.type === "true_false") {
    return typeof question.correctBool === "boolean";
  }
  return Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length > 0;
}

function normalizeQuestion(raw: unknown): TriviaQuestion | null {
  const parsed = TriviaQuestionSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  return isPlayableQuestion(parsed.data) ? parsed.data : null;
}

function normalizePack(pack: ContentPackFull): {
  items: TriviaQuestionRecord[];
  subcategory: string;
} {
  const subcategory = normalizeSubcategory(pack.category);
  const items: TriviaQuestionRecord[] = [];
  for (const raw of pack.items) {
    const question = normalizeQuestion(raw);
    if (question) {
      items.push({ ...question, subcategory });
    }
  }
  return { items, subcategory };
}

function fallbackPack(ctx: GameContext): ContentPackFull | undefined {
  const metas = ctx.packs.listPacks(TRIVIA_GAME_ID);
  const generalMeta = metas.find((meta) => meta.id === "builtin-trivia-general");
  if (generalMeta) {
    const pack = ctx.packs.getPack(generalMeta.id);
    if (pack) return pack;
  }
  for (const meta of metas) {
    const pack = ctx.packs.getPack(meta.id);
    if (pack && (!pack.gameId || pack.gameId === TRIVIA_GAME_ID)) {
      return pack;
    }
  }
  return (
    TRIVIA_BUILTIN_PACKS.find((pack) => pack.id === "builtin-trivia-general") ??
    TRIVIA_BUILTIN_PACKS[0]
  );
}

/**
 * Draw questions evenly across subcategory buckets so every selected
 * subcategory gets representation when the pool is trimmed to questionCount.
 */
function pickBalancedQuestions(
  items: TriviaQuestionRecord[],
  requestedCount: number,
  shuffle: boolean,
  random: () => number,
): TriviaQuestionRecord[] {
  const buckets = new Map<string, TriviaQuestionRecord[]>();
  for (const item of items) {
    const key = subcategoryKey(item.subcategory);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  let bucketList = [...buckets.values()];
  if (shuffle) {
    bucketList = shuffleArray(bucketList, random).map((bucket) => shuffleArray(bucket, random));
  }

  const target = Math.max(1, requestedCount);
  const dealt: TriviaQuestionRecord[] = [];
  const cursors = bucketList.map(() => 0);
  let progressed = true;
  while (dealt.length < target && progressed) {
    progressed = false;
    for (let i = 0; i < bucketList.length && dealt.length < target; i += 1) {
      const bucket = bucketList[i];
      const cursor = cursors[i] ?? 0;
      if (!bucket) continue;
      if (cursor < bucket.length) {
        const item = bucket[cursor];
        if (item) dealt.push(item);
        cursors[i] = cursor + 1;
        progressed = true;
      }
    }
  }

  return shuffle ? shuffleArray(dealt, random) : dealt;
}

function gatherQuestions(
  ctx: GameContext,
  config: TriviaConfig,
): {
  questions: TriviaQuestionRecord[];
  packTitles: string[];
  selectedSubcategories: string[];
} {
  const allMetas = ctx.packs.listPacks(TRIVIA_GAME_ID);
  const resolvedPacks: ContentPackFull[] = [];
  const seenPackIds = new Set<string>();

  const wantedSubKeys = new Set(
    config.subcategories.map(subcategoryKey).filter((key) => key.length > 0),
  );

  if (wantedSubKeys.size > 0) {
    for (const meta of allMetas) {
      if (seenPackIds.has(meta.id)) continue;
      if (!wantedSubKeys.has(subcategoryKey(meta.category))) continue;
      const pack = ctx.packs.getPack(meta.id);
      if (!pack) continue;
      if (pack.gameId && pack.gameId !== TRIVIA_GAME_ID) continue;
      seenPackIds.add(meta.id);
      resolvedPacks.push(pack);
    }
  }

  for (const packId of config.packIds) {
    if (seenPackIds.has(packId)) continue;
    const pack = ctx.packs.getPack(packId);
    if (!pack) continue;
    if (pack.gameId && pack.gameId !== TRIVIA_GAME_ID) continue;
    seenPackIds.add(packId);
    resolvedPacks.push(pack);
  }

  if (resolvedPacks.length === 0) {
    const fallback = fallbackPack(ctx);
    if (fallback) {
      resolvedPacks.push(fallback);
      seenPackIds.add(fallback.id);
    }
  }

  let items: TriviaQuestionRecord[] = [];
  const subcategories: string[] = [];
  const seenSubKeys = new Set<string>();

  for (const pack of resolvedPacks) {
    const { items: packItems, subcategory } = normalizePack(pack);
    const key = subcategoryKey(subcategory);
    if (!seenSubKeys.has(key)) {
      seenSubKeys.add(key);
      subcategories.push(subcategory);
    }
    items.push(...packItems);
  }

  if (items.length === 0) {
    const fallback =
      TRIVIA_BUILTIN_PACKS.find((pack) => pack.id === "builtin-trivia-general") ??
      TRIVIA_BUILTIN_PACKS[0];
    if (fallback) {
      const { items: fallbackItems, subcategory } = normalizePack(fallback);
      if (fallbackItems.length > 0) {
        items = fallbackItems;
        resolvedPacks.length = 0;
        resolvedPacks.push(fallback);
        subcategories.length = 0;
        subcategories.push(subcategory);
      }
    }
  }

  const packTitles = resolvedPacks.map((pack) => pack.title);
  const picked = pickBalancedQuestions(
    items,
    config.questionCount,
    config.shuffleQuestions,
    ctx.random,
  );
  const questions = config.shuffleQuestions
    ? picked.map((question) => shuffleQuestionOptions(question, ctx.random))
    : picked;

  return { questions, packTitles, selectedSubcategories: subcategories };
}

function shuffleQuestionOptions(
  question: TriviaQuestionRecord,
  random: () => number,
): TriviaQuestionRecord {
  if (
    question.type !== "multiple_choice" ||
    !question.options ||
    question.options.length < 2 ||
    typeof question.correctIndex !== "number"
  ) {
    return question;
  }
  const tagged = question.options.map((text, index) => ({
    text,
    isCorrect: index === question.correctIndex,
  }));
  const shuffled = shuffleArray(tagged, random);
  const nextCorrectIndex = shuffled.findIndex((item) => item.isCorrect);
  return {
    ...question,
    options: shuffled.map((item) => item.text),
    correctIndex: nextCorrectIndex >= 0 ? nextCorrectIndex : question.correctIndex,
  };
}

/* -------------------------------------------------------------------------- */
/* Roster & player helpers                                                    */
/* -------------------------------------------------------------------------- */

function buildRoster(participants: readonly GameParticipant[]): Record<string, GameParticipant> {
  const roster: Record<string, GameParticipant> = {};
  for (const participant of participants) {
    roster[participant.id] = { ...participant };
  }
  return roster;
}

function createEmptyPlayer(participantId: string): TriviaPlayerRecord {
  return {
    participantId,
    score: 0,
    streak: 0,
    correctCount: 0,
    bestStreak: 0,
  };
}

/**
 * Keep player score slots aligned with the competing participants in the room.
 * Earned scores survive a mid-game switch from Playing GM to Moderating GM
 * (the participant stays on the leaderboard but stops receiving new questions).
 */
function syncPlayers(
  players: Record<string, TriviaPlayerRecord>,
  roster: Record<string, GameParticipant>,
): Record<string, TriviaPlayerRecord> {
  const next: Record<string, TriviaPlayerRecord> = {};
  let changed = false;

  for (const [id, player] of Object.entries(players)) {
    const participant = roster[id];
    const hasEarnedPoints = player.score > 0 || player.correctCount > 0;
    if (participant && (isCompetingParticipant(participant) || hasEarnedPoints)) {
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

function connectedCompetingParticipants(
  roster: Record<string, GameParticipant>,
): GameParticipant[] {
  return Object.values(roster).filter(
    (participant) => participant.connected && isCompetingParticipant(participant),
  );
}

/* -------------------------------------------------------------------------- */
/* Team helpers                                                               */
/* -------------------------------------------------------------------------- */

function buildTeams(config: TriviaConfig, competingIds: readonly string[]): TriviaTeamState[] {
  if (config.mode !== "teams") {
    return [];
  }
  const targetCount = Math.max(1, Math.min(config.teamCount ?? 2, TEAM_PRESETS.length));
  const presets = TEAM_PRESETS.slice(0, targetCount);
  const teams: TriviaTeamState[] = presets.map((preset, index) => {
    const customName = config.teamNames?.[index]?.trim();
    return {
      id: preset.id,
      name: customName && customName.length > 0 ? customName : preset.name,
      colorId: preset.colorId,
      hex: preset.hex,
      memberIds: [],
      score: 0,
      streak: 0,
      correctCount: 0,
      bestStreak: 0,
    };
  });

  if (teams.length === 0) {
    return [];
  }

  const teamById = new Map(teams.map((team) => [team.id, team] as const));
  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();

  for (const participantId of competingIds) {
    const targetId = assignments[participantId];
    if (!targetId || assigned.has(participantId)) continue;
    const team = teamById.get(targetId);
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

function teamCompetingMemberCount(
  team: TriviaTeamState,
  roster: Record<string, GameParticipant>,
): number {
  let count = 0;
  for (const id of team.memberIds) {
    const participant = roster[id];
    if (participant !== undefined && isCompetingParticipant(participant)) count += 1;
  }
  return count;
}

function teamPresetIndex(teamId: string): number {
  return TEAM_PRESETS.findIndex((preset) => preset.id === teamId);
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

/**
 * Build a brand-new 0-score squad from an unused TEAM_PRESETS slot so a
 * newcomer never inherits points from a retained score-only squad (R9-01).
 * Falls back to a unique synthetic id if every preset is already in use.
 */
function createFreshTeam(
  teams: readonly TriviaTeamState[],
  config: TriviaConfig,
): TriviaTeamState | null {
  const usedIds = new Set(teams.map((team) => team.id));
  const presetIndex = TEAM_PRESETS.findIndex((preset) => !usedIds.has(preset.id));
  let id: string;
  let preset: (typeof TEAM_PRESETS)[number];
  let nameIndex: number;
  if (presetIndex >= 0) {
    const found = TEAM_PRESETS[presetIndex];
    if (!found) return null;
    preset = found;
    id = found.id;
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
  return {
    id,
    name:
      presetIndex >= 0
        ? customName && customName.length > 0
          ? customName
          : preset.name
        : `${preset.name} ${id.replace(/^squad-/, "")}`,
    colorId: preset.colorId,
    hex: preset.hex,
    memberIds: [],
    score: 0,
    streak: 0,
    correctCount: 0,
    bestStreak: 0,
  };
}

function addParticipantToTeams(
  teams: TriviaTeamState[],
  participantId: string,
  roster: Record<string, GameParticipant>,
  config: TriviaConfig,
  onFreshTeam?: (teamId: string) => void,
): TriviaTeamState[] {
  if (teams.length === 0) return teams;
  if (teams.some((team) => team.memberIds.includes(participantId))) return teams;
  // Never place a newcomer onto a retained score-only squad (no competing
  // members but carried points) — they would inherit prior points (R5-05).
  // Freshly created empty squads stay eligible for normal balancing.
  const eligible = teams.filter(
    (team) => !(teamCompetingMemberCount(team, roster) === 0 && team.score > 0),
  );
  let candidates = eligible;
  if (candidates.length === 0) {
    const fresh = createFreshTeam(teams, config);
    if (fresh) {
      onFreshTeam?.(fresh.id);
      teams = [...teams, fresh];
      if (teamPresetIndex(fresh.id) >= 0) {
        teams = [...teams].sort((a, b) => teamPresetIndex(a.id) - teamPresetIndex(b.id));
      }
      candidates = [fresh];
    }
  }
  let smallest = candidates[0];
  for (const team of candidates) {
    const count = teamCompetingMemberCount(team, roster);
    const smallestCount = smallest ? teamCompetingMemberCount(smallest, roster) : 0;
    if (
      count < smallestCount ||
      (count === smallestCount && team.memberIds.length < (smallest?.memberIds.length ?? 0))
    ) {
      smallest = team;
    }
  }
  if (!smallest) return teams;
  return teams.map((team) =>
    team.id === smallest.id
      ? { ...team, memberIds: [...team.memberIds, participantId] }
      : team,
  );
}

function ensureTeamsForCompeting(
  teams: TriviaTeamState[],
  roster: Record<string, GameParticipant>,
  config: TriviaConfig,
  participantId: string,
  onFreshTeam?: (teamId: string) => void,
): TriviaTeamState[] {
  if (teams.length === 0) {
    // Every squad was retired (e.g. all members left) — rebuild squads for the
    // current competing roster so a late joiner still gets a valid squad (R8-05).
    const competingIds = Object.values(roster)
      .filter(isCompetingParticipant)
      .map((participant) => participant.id);
    const rebuilt = buildTeams(config, competingIds);
    for (const team of rebuilt) onFreshTeam?.(team.id);
    return rebuilt;
  }
  return addParticipantToTeams(teams, participantId, roster, config, onFreshTeam);
}

function removeParticipantFromTeams(teams: TriviaTeamState[], participantId: string): TriviaTeamState[] {
  let changed = false;
  const next = teams.map((team) => {
    if (!team.memberIds.includes(participantId)) return team;
    changed = true;
    return { ...team, memberIds: team.memberIds.filter((id) => id !== participantId) };
  });
  return changed ? next : teams;
}

function findTeamForParticipant(
  teams: readonly TriviaTeamState[],
  participantId: string,
): TriviaTeamState | undefined {
  return teams.find((team) => team.memberIds.includes(participantId));
}

function activeConnectedTeams(state: TriviaState): TriviaTeamState[] {
  return state.teams.filter((team) =>
    team.memberIds.some((id) => {
      const participant = state.roster[id];
      return participant !== undefined && participant.connected && isCompetingParticipant(participant);
    }),
  );
}

function teamsWithCompetingMembers(state: TriviaState): TriviaTeamState[] {
  return state.teams.filter((team) =>
    team.memberIds.some((id) => {
      const participant = state.roster[id];
      return participant !== undefined && isCompetingParticipant(participant);
    }),
  );
}

/**
 * Squads still eligible for standings/reveals: competing squads, plus scored
 * squads kept alive by a still-in-room member who earned points before
 * switching to moderating. Kicked/left members are gone from the roster so
 * 0-roster ghost squads and 0-score all-moderating squads stay excluded.
 */
function teamsWithActiveEntries(state: TriviaState): TriviaTeamState[] {
  const memberPoints = state.teamMemberPoints ?? {};
  return state.teams.filter((team) =>
    team.memberIds.some((id) => {
      const participant = state.roster[id];
      if (participant === undefined) return false;
      if (isCompetingParticipant(participant)) return true;
      return team.score > 0 && (memberPoints[id] ?? 0) > 0;
    }),
  );
}

function eligibleTeamMemberIds(state: TriviaState, team: TriviaTeamState): string[] {
  const memberPoints = state.teamMemberPoints ?? {};
  return team.memberIds.filter((id) => {
    const participant = state.roster[id];
    if (participant === undefined) return false;
    if (isCompetingParticipant(participant)) return true;
    return team.score > 0 && (memberPoints[id] ?? 0) > 0;
  });
}

function isModeratingParticipant(participant: GameParticipant): boolean {
  return participant.isGm && participant.gmMode === "moderating";
}

/* -------------------------------------------------------------------------- */
/* Answer evaluation & display                                                */
/* -------------------------------------------------------------------------- */

function evaluateSubmission(question: TriviaQuestion, submission: TriviaSubmission): boolean {
  switch (question.type) {
    case "multiple_choice":
      return submission.optionIndex !== undefined && submission.optionIndex === question.correctIndex;
    case "true_false":
      return (
        typeof submission.boolValue === "boolean" && submission.boolValue === question.correctBool
      );
    case "open_text":
      return (
        typeof submission.textAnswer === "string" &&
        answersMatch(submission.textAnswer, question.acceptedAnswers ?? [])
      );
    default:
      return false;
  }
}

function formatAnswerDisplay(
  question: TriviaQuestion,
  submission: TriviaSubmission | undefined,
): string {
  if (!submission) {
    return "No answer";
  }
  switch (question.type) {
    case "multiple_choice": {
      const option =
        submission.optionIndex !== undefined ? question.options?.[submission.optionIndex] : undefined;
      return option ?? "—";
    }
    case "true_false":
      if (typeof submission.boolValue !== "boolean") return "—";
      return submission.boolValue ? "True" : "False";
    case "open_text":
      return submission.textAnswer?.trim() || "—";
    default:
      return "—";
  }
}

interface AwardBreakdown {
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  pointsAwarded: number;
  streak: number;
}

function computeAward(
  config: TriviaConfig,
  question: TriviaQuestion,
  streakBefore: number,
  isCorrect: boolean,
  submittedAt: number,
  questionStartedAt: number,
  questionEndsAt: number,
): AwardBreakdown {
  const newStreak = isCorrect ? streakBefore + 1 : 0;
  if (!isCorrect) {
    return {
      basePoints: 0,
      speedBonus: 0,
      streakBonus: 0,
      pointsAwarded: 0,
      streak: newStreak,
    };
  }
  const durationMs = Math.max(1, questionEndsAt - questionStartedAt);
  const remainingRatio = clampUnit((questionEndsAt - submittedAt) / durationMs);
  const multiplier = question.pointsMultiplier ?? 1;
  const { basePoints, speedBonus } = computeTriviaBasePoints(
    config.scoringMode,
    multiplier,
    remainingRatio,
  );
  const streakBonus = computeTriviaStreakBonus(newStreak, config.streakBonus);
  return {
    basePoints,
    speedBonus,
    streakBonus,
    pointsAwarded: basePoints + streakBonus,
    streak: newStreak,
  };
}

/* -------------------------------------------------------------------------- */
/* Transitions                                                                */
/* -------------------------------------------------------------------------- */

function startQuestion(
  ctx: GameContext,
  state: TriviaState,
  questionIndex: number,
): TransitionResult<TriviaState> {
  const durationMs = state.config.timePerQuestionSec * 1000;
  const players = syncPlayers(state.players, state.roster);
  const playedParticipantIds = Array.from(
    new Set([
      ...(state.playedParticipantIds ?? []),
      ...Object.values(state.roster)
        .filter(isCompetingParticipant)
        .map((participant) => participant.id),
    ]),
  );
  const next: TriviaState = {
    ...state,
    phase: "question",
    questionIndex,
    paused: false,
    pausedAt: null,
    questionStartedAt: ctx.now,
    questionEndsAt: ctx.now + durationMs,
    submissions: {},
    roundResults: null,
    teamRoundResults: null,
    endedByTimeout: false,
    questionModeratedByIds: Object.values(state.roster)
      .filter(isModeratingParticipant)
      .map((participant) => participant.id),
    lastRoundDeltas: {},
    playedParticipantIds,
    players,
    podium: null,
  };
  const effects: GameEffect[] = [
    {
      type: "schedule_timer",
      timerId: QUESTION_TIMER_ID,
      durationMs,
      label: "Answer now",
    },
    { type: "cue_sound", cue: "turn_start", audience: "all" },
  ];
  return { state: next, effects };
}

function finalizeTeamQuestion(
  ctx: GameContext,
  state: TriviaState,
  question: TriviaQuestionRecord,
  extraEffects: GameEffect[] = [],
  endedByTimeout = false,
): TransitionResult<TriviaState> {
  const questionStartedAt =
    state.questionStartedAt ?? ctx.now - state.config.timePerQuestionSec * 1000;
  const questionEndsAt = state.questionEndsAt ?? ctx.now;

  const competingTeams = teamsWithCompetingMembers(state);
  const competingTeamIds = new Set(competingTeams.map((team) => team.id));
  const preRanked = rankScoreEntries(
    competingTeams.map((team) => ({ id: team.id, score: team.score })),
  );
  const previousRanks: Record<string, number> = {};
  for (const entry of preRanked) {
    previousRanks[entry.id] = entry.rank;
  }

  const results: TriviaTeamInternalResult[] = [];
  const lastRoundDeltas: Record<string, number> = {};
  const nextMemberPoints: Record<string, number> = { ...(state.teamMemberPoints ?? {}) };
  const nextTeams: TriviaTeamState[] = state.teams.map((team) => {
    if (!competingTeamIds.has(team.id)) {
      return team;
    }
    const submission = state.submissions[team.id];
    const answered = submission !== undefined;
    const isCorrect = submission ? evaluateSubmission(question, submission) : false;
    const streakBefore = team.streak;
    const submittedAt = submission?.submittedAt ?? questionEndsAt;
    const award = computeAward(
      state.config,
      question,
      streakBefore,
      isCorrect && answered,
      submittedAt,
      questionStartedAt,
      questionEndsAt,
    );
    const submitterParticipantId = submission?.participantId ?? null;
    const submitterNickname = submission
      ? submission.submittedByNickname ??
        state.roster[submission.participantId]?.nickname ??
        "Teammate"
      : null;
    lastRoundDeltas[team.id] = award.pointsAwarded;
    if (submission && isCorrect && award.pointsAwarded > 0) {
      nextMemberPoints[submission.participantId] =
        (nextMemberPoints[submission.participantId] ?? 0) + award.pointsAwarded;
    }
    results.push({
      teamId: team.id,
      answered,
      isCorrect: isCorrect && answered,
      basePoints: award.basePoints,
      speedBonus: award.speedBonus,
      streakBonus: award.streakBonus,
      pointsAwarded: award.pointsAwarded,
      streakBefore,
      bestStreakBefore: team.bestStreak,
      streak: award.streak,
      answerDisplay: formatAnswerDisplay(question, submission),
      overridden: false,
      submitterParticipantId,
      submitterNickname,
    });
    return {
      ...team,
      score: team.score + award.pointsAwarded,
      streak: award.streak,
      correctCount: team.correctCount + (isCorrect && answered ? 1 : 0),
      bestStreak: Math.max(team.bestStreak, award.streak),
    };
  });

  const anyCorrect = results.some((result) => result.isCorrect);
  const nextState: TriviaState = {
    ...state,
    phase: "reveal",
    paused: false,
    pausedAt: null,
    teams: nextTeams,
    teamMemberPoints: nextMemberPoints,
    previousRanks,
    lastRoundDeltas,
    roundResults: null,
    teamRoundResults: results,
    endedByTimeout,
  };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: QUESTION_TIMER_ID },
    { type: "cue_sound", cue: anyCorrect ? "correct" : "buzz", audience: "all" },
    ...extraEffects,
  ];

  return { state: nextState, effects };
}

function finalizeQuestion(
  ctx: GameContext,
  state: TriviaState,
  extraEffects: GameEffect[] = [],
  endedByTimeout = false,
): TransitionResult<TriviaState> {
  if (state.phase !== "question") {
    return { state };
  }
  const question = state.questions[state.questionIndex];
  if (!question) {
    return enterPodium(ctx, state, extraEffects);
  }
  if (state.config.mode === "teams") {
    return finalizeTeamQuestion(ctx, state, question, extraEffects, endedByTimeout);
  }

  const players = syncPlayers(state.players, state.roster);
  const competing = getCompetingParticipants(Object.values(state.roster));
  const questionStartedAt =
    state.questionStartedAt ?? ctx.now - state.config.timePerQuestionSec * 1000;
  const questionEndsAt = state.questionEndsAt ?? ctx.now;

  // Snapshot standings before this round so the leaderboard can show movement.
  const preRanked = rankScoreEntries(
    Object.values(players).map((player) => ({ id: player.participantId, score: player.score })),
  );
  const previousRanks: Record<string, number> = {};
  for (const entry of preRanked) {
    previousRanks[entry.id] = entry.rank;
  }

  const nextPlayers: Record<string, TriviaPlayerRecord> = { ...players };
  const results: TriviaInternalResult[] = [];
  const lastRoundDeltas: Record<string, number> = {};

  for (const participant of competing) {
    const player = nextPlayers[participant.id] ?? createEmptyPlayer(participant.id);
    const submission = state.submissions[participant.id];
    const answered = submission !== undefined;
    const isCorrect = submission ? evaluateSubmission(question, submission) : false;
    const streakBefore = player.streak;
    const submittedAt = submission?.submittedAt ?? questionEndsAt;
    const award = computeAward(
      state.config,
      question,
      streakBefore,
      isCorrect && answered,
      submittedAt,
      questionStartedAt,
      questionEndsAt,
    );

    nextPlayers[participant.id] = {
      participantId: participant.id,
      score: player.score + award.pointsAwarded,
      streak: award.streak,
      correctCount: player.correctCount + (isCorrect && answered ? 1 : 0),
      bestStreak: Math.max(player.bestStreak, award.streak),
    };
    lastRoundDeltas[participant.id] = award.pointsAwarded;
    results.push({
      participantId: participant.id,
      answered,
      isCorrect: isCorrect && answered,
      basePoints: award.basePoints,
      speedBonus: award.speedBonus,
      streakBonus: award.streakBonus,
      pointsAwarded: award.pointsAwarded,
      streakBefore,
      bestStreakBefore: player.bestStreak,
      streak: award.streak,
      answerDisplay: formatAnswerDisplay(question, submission),
      overridden: false,
    });
  }

  const anyCorrect = results.some((result) => result.isCorrect);
  const nextState: TriviaState = {
    ...state,
    phase: "reveal",
    paused: false,
    pausedAt: null,
    players: nextPlayers,
    previousRanks,
    lastRoundDeltas,
    roundResults: results,
    endedByTimeout,
  };

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: QUESTION_TIMER_ID },
    { type: "cue_sound", cue: anyCorrect ? "correct" : "buzz", audience: "all" },
    ...extraEffects,
  ];

  return { state: nextState, effects };
}

function joinNames(names: string[]): string {
  if (names.length === 0) return "Nobody";
  if (names.length === 1) return names[0] ?? "Nobody";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

interface TriviaPodiumComputation {
  podium: TriviaPodiumView;
  result: GameFinalResult;
}

function computeTeamPodiumComputation(state: TriviaState): TriviaPodiumComputation {
  const teamRows = teamsWithActiveEntries(state).map((team) => ({
    id: team.id,
    teamName: team.name,
    score: team.score,
    streak: team.streak,
    correctCount: team.correctCount,
    bestStreak: team.bestStreak,
    memberIds: eligibleTeamMemberIds(state, team),
  }));
  const ranked = rankScoreEntries(teamRows, state.previousRanks);

  const standings: GameStandingResult[] = [];
  for (const row of ranked) {
    const memberIds = row.memberIds.filter((id) => state.roster[id] !== undefined);
    for (const participantId of memberIds) {
      standings.push({
        participantId,
        rawScore: row.score,
        rank: row.rank,
        teamId: row.id,
        teamName: row.teamName,
      });
    }
  }

  const highlights: TriviaHighlight[] = [];
  const champions = ranked.filter((entry) => entry.rank === 1);
  let summary = `Trivia night complete — ${state.questions.length} questions played.`;

  if (champions.length > 0) {
    const championNames = joinNames(champions.map((entry) => entry.teamName));
    const topScore = champions[0]?.score ?? 0;
    if (topScore <= 0) {
      summary = "No points were scored this trivia night.";
    } else {
      highlights.push({
        label: champions.length > 1 ? "Joint team champions" : "Winning team",
        value: `${championNames} · ${topScore} pts`,
      });
      summary = `${championNames} ${
        champions.length > 1 ? "share" : "takes"
      } the squad crown with ${topScore} points!`;
    }
  } else {
    summary = `No winner — all squads emptied before the podium. ${state.questions.length} questions played.`;
  }

  const sharpest = [...ranked].sort((a, b) => b.correctCount - a.correctCount)[0];
  if (sharpest && sharpest.correctCount > 0) {
    highlights.push({
      label: "Sharpest squad",
      value: `${sharpest.teamName} · ${sharpest.correctCount}/${state.questions.length} correct`,
    });
  }

  const hottest = [...ranked].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (hottest && hottest.bestStreak >= 2) {
    highlights.push({
      label: "Hottest streak",
      value: `${hottest.teamName} · ${hottest.bestStreak} in a row`,
    });
  }

  highlights.push({
    label: "Questions played",
    value: `${state.questions.length}`,
  });

  const podium: TriviaPodiumView = { highlights, summary };
  const result: GameFinalResult = {
    gameId: TRIVIA_GAME_ID,
    standings,
    summary,
    highlights,
  };
  return { podium, result };
}

function computeSoloPodiumComputation(
  state: TriviaState,
  players: Record<string, TriviaPlayerRecord>,
): TriviaPodiumComputation {
  const entries = Object.values(players)
    .map((player) => ({
      id: player.participantId,
      score: player.score,
      streak: player.streak,
      correctCount: player.correctCount,
      bestStreak: player.bestStreak,
      participant: state.roster[player.participantId],
    }))
    .filter((entry) => entry.participant !== undefined);

  const ranked = rankScoreEntries(entries, state.previousRanks);

  const standings: GameStandingResult[] = ranked.map((entry) => ({
    participantId: entry.id,
    rawScore: entry.score,
    rank: entry.rank,
  }));

  const highlights: TriviaHighlight[] = [];
  const champions = ranked.filter((entry) => entry.rank === 1);
  let summary = `Trivia night complete — ${state.questions.length} questions played.`;

  if (champions.length > 0) {
    const championNames = joinNames(
      champions.map((entry) => entry.participant?.nickname ?? "Player"),
    );
    const topScore = champions[0]?.score ?? 0;
    if (topScore <= 0) {
      summary = "No points were scored this trivia night.";
    } else {
      highlights.push({
        label: champions.length > 1 ? "Joint champions" : "Champion",
        value: `${championNames} · ${topScore} pts`,
      });
      summary = `${championNames} ${champions.length > 1 ? "share" : "takes"} the crown with ${topScore} points!`;
    }
  }

  const mostCorrect = [...ranked].sort((a, b) => b.correctCount - a.correctCount)[0];
  if (mostCorrect && mostCorrect.correctCount > 0 && mostCorrect.participant) {
    highlights.push({
      label: "Sharpest shooter",
      value: `${mostCorrect.participant.nickname} · ${mostCorrect.correctCount}/${state.questions.length} correct`,
    });
  }

  const bestStreak = [...ranked].sort((a, b) => b.bestStreak - a.bestStreak)[0];
  if (bestStreak && bestStreak.bestStreak >= 2 && bestStreak.participant) {
    highlights.push({
      label: "Hottest streak",
      value: `${bestStreak.participant.nickname} · ${bestStreak.bestStreak} in a row`,
    });
  }

  highlights.push({
    label: "Questions played",
    value: `${state.questions.length}`,
  });

  const podium: TriviaPodiumView = { highlights, summary };
  const result: GameFinalResult = {
    gameId: TRIVIA_GAME_ID,
    standings,
    summary,
    highlights,
  };
  return { podium, result };
}

function recomputePodiumView(state: TriviaState): TriviaPodiumView {
  if (state.config.mode === "teams") {
    return computeTeamPodiumComputation(state).podium;
  }
  return computeSoloPodiumComputation(state, state.players).podium;
}

function enterTeamPodium(
  ctx: GameContext,
  state: TriviaState,
  extraEffects: GameEffect[] = [],
): TransitionResult<TriviaState> {
  void ctx;
  const { podium, result } = computeTeamPodiumComputation(state);
  const nextState: TriviaState = {
    ...state,
    phase: "podium",
    paused: false,
    pausedAt: null,
    submissions: {},
    podium,
  };

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_all_timers" },
    { type: "cue_sound", cue: "fanfare", audience: "all" },
    { type: "commit_result", result },
  ];

  return { state: nextState, effects };
}

function enterPodium(
  ctx: GameContext,
  state: TriviaState,
  extraEffects: GameEffect[] = [],
): TransitionResult<TriviaState> {
  if (state.config.mode === "teams") {
    return enterTeamPodium(ctx, state, extraEffects);
  }
  const players = syncPlayers(state.players, state.roster);
  const { podium, result } = computeSoloPodiumComputation(state, players);

  const nextState: TriviaState = {
    ...state,
    phase: "podium",
    paused: false,
    pausedAt: null,
    players,
    submissions: {},
    podium,
  };

  const effects: GameEffect[] = [
    ...extraEffects,
    { type: "clear_all_timers" },
    { type: "cue_sound", cue: "fanfare", audience: "all" },
    { type: "commit_result", result },
  ];

  return { state: nextState, effects };
}

function maybeAutoAdvance(ctx: GameContext, state: TriviaState): TransitionResult<TriviaState> | null {
  if (state.phase !== "question" || state.paused) return null;
  if (!state.config.autoAdvanceOnAllAnswered) return null;
  if (state.config.mode === "teams") {
    const activeTeams = activeConnectedTeams(state);
    if (activeTeams.length === 0) return null;
    const allLocked = activeTeams.every((team) => state.submissions[team.id] !== undefined);
    return allLocked ? finalizeQuestion(ctx, state) : null;
  }
  const connected = connectedCompetingParticipants(state.roster);
  if (connected.length === 0) return null;
  const allAnswered = connected.every(
    (participant) => state.submissions[participant.id] !== undefined,
  );
  return allAnswered ? finalizeQuestion(ctx, state) : null;
}

/* -------------------------------------------------------------------------- */
/* Projection helpers                                                         */
/* -------------------------------------------------------------------------- */

function projectQuestion(
  question: TriviaQuestionRecord,
  includeSecrets: boolean,
): TriviaProjectedQuestion {
  const projected: TriviaProjectedQuestion = {
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    difficulty: question.difficulty,
    pointsMultiplier: question.pointsMultiplier ?? 1,
    subcategory: question.subcategory,
  };
  if (question.options !== undefined) {
    projected.options = [...question.options];
  }
  if (question.category !== undefined) {
    projected.category = question.category;
  }
  if (includeSecrets) {
    if (question.type === "multiple_choice" && question.correctIndex !== undefined) {
      projected.correctIndex = question.correctIndex;
    }
    if (question.type === "true_false" && question.correctBool !== undefined) {
      projected.correctBool = question.correctBool;
    }
    if (question.type === "open_text" && question.acceptedAnswers !== undefined) {
      projected.acceptedAnswers = [...question.acceptedAnswers];
    }
    if (question.explanation !== undefined) {
      projected.explanation = question.explanation;
    }
  }
  return projected;
}

function buildPlayerResults(state: TriviaState): TriviaPlayerResult[] {
  const results = state.roundResults ?? [];
  const projected: TriviaPlayerResult[] = [];
  for (const result of results) {
    const participant = state.roster[result.participantId];
    if (!participant) continue;
    const entry: TriviaPlayerResult = {
      participantId: result.participantId,
      nickname: participant.nickname,
      avatarColor: participant.avatarColor,
      avatarIcon: participant.avatarIcon,
      answered: result.answered,
      answerDisplay: result.answerDisplay,
      isCorrect: result.isCorrect,
      pointsAwarded: result.pointsAwarded,
      speedBonus: result.speedBonus,
      streakBonus: result.streakBonus,
      streak: result.streak,
    };
    if (result.overridden) {
      entry.overridden = true;
    }
    projected.push(entry);
  }
  return projected;
}

function buildTeamResults(state: TriviaState): TriviaTeamResult[] {
  const results = state.teamRoundResults ?? [];
  const projected: TriviaTeamResult[] = [];
  for (const result of results) {
    const team = state.teams.find((entry) => entry.id === result.teamId);
    if (!team) continue;
    const row: TriviaTeamResult = {
      teamId: team.id,
      teamName: team.name,
      colorId: team.colorId,
      colorHex: team.hex,
      memberIds: [...team.memberIds],
      answered: result.answered,
      answerDisplay: result.answerDisplay,
      isCorrect: result.isCorrect,
      pointsAwarded: result.pointsAwarded,
      speedBonus: result.speedBonus,
      streakBonus: result.streakBonus,
      streak: result.streak,
    };
    if (result.submitterParticipantId) {
      row.submitterParticipantId = result.submitterParticipantId;
    }
    if (result.submitterNickname) {
      row.submitterNickname = result.submitterNickname;
    }
    if (result.overridden) {
      row.overridden = true;
    }
    projected.push(row);
  }
  return projected;
}

function buildReveal(state: TriviaState) {
  const question = state.questions[state.questionIndex];
  if (!question) return null;
  const isTeams = state.config.mode === "teams";
  const playerResults = isTeams ? [] : buildPlayerResults(state);
  const teamResults = isTeams ? buildTeamResults(state) : undefined;
  const countedSubmissions = isTeams
    ? (() => {
        const eligibleTeamIds = new Set(
          state.teamRoundResults
            ? state.teamRoundResults.map((result) => result.teamId)
            : teamsWithActiveEntries(state).map((team) => team.id),
        );
        return Object.entries(state.submissions)
          .filter(([teamId]) => eligibleTeamIds.has(teamId))
          .map(([, submission]) => submission);
      })()
    : Object.values(state.submissions).filter(
        (submission) => state.roster[submission.participantId] !== undefined,
      );

  if (question.type === "multiple_choice") {
    const optionCounts = new Array<number>(question.options?.length ?? 0).fill(0);
    for (const submission of countedSubmissions) {
      if (submission.optionIndex === undefined) continue;
      if (submission.optionIndex >= 0 && submission.optionIndex < optionCounts.length) {
        optionCounts[submission.optionIndex] = (optionCounts[submission.optionIndex] ?? 0) + 1;
      }
    }
    return {
      optionCounts,
      playerResults,
      ...(teamResults ? { teamResults } : {}),
      endedByTimeout: state.endedByTimeout,
    };
  }

  if (question.type === "true_false") {
    let trueCount = 0;
    let falseCount = 0;
    for (const submission of countedSubmissions) {
      if (submission.boolValue === true) trueCount += 1;
      else if (submission.boolValue === false) falseCount += 1;
    }
    return {
      trueCount,
      falseCount,
      playerResults,
      ...(teamResults ? { teamResults } : {}),
      endedByTimeout: state.endedByTimeout,
    };
  }

  return {
    playerResults,
    ...(teamResults ? { teamResults } : {}),
    endedByTimeout: state.endedByTimeout,
  };
}

function buildModeratorSubmissions(state: TriviaState): TriviaModeratorSubmissionView[] {
  const question = state.questions[state.questionIndex];
  if (!question) return [];
  if (state.config.mode === "teams") {
    const sorted = Object.entries(state.submissions).sort(
      (a, b) => a[1].submittedAt - b[1].submittedAt,
    );
    const projected: TriviaModeratorSubmissionView[] = [];
    for (const [teamId, submission] of sorted) {
      const team = state.teams.find((entry) => entry.id === teamId);
      if (!team) continue;
      const participant = state.roster[submission.participantId];
      projected.push({
        participantId: submission.participantId,
        nickname:
          submission.submittedByNickname ?? participant?.nickname ?? "Teammate",
        avatarColor: participant?.avatarColor ?? team.colorId,
        avatarIcon: participant?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
        answerDisplay: formatAnswerDisplay(question, submission),
        submittedAt: submission.submittedAt,
        isCorrect: evaluateSubmission(question, submission),
        teamId: team.id,
        teamName: team.name,
        teamColor: team.hex,
      });
    }
    return projected;
  }
  const submissions = Object.values(state.submissions).sort(
    (a, b) => a.submittedAt - b.submittedAt,
  );
  const projected: TriviaModeratorSubmissionView[] = [];
  for (const submission of submissions) {
    const participant = state.roster[submission.participantId];
    if (!participant) continue;
    projected.push({
      participantId: submission.participantId,
      nickname: participant.nickname,
      avatarColor: participant.avatarColor,
      avatarIcon: participant.avatarIcon,
      answerDisplay: formatAnswerDisplay(question, submission),
      submittedAt: submission.submittedAt,
      isCorrect: evaluateSubmission(question, submission),
    });
  }
  return projected;
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const triviaServerModule = defineServerGameModule<
  TriviaConfig,
  TriviaState,
  TriviaAction,
  TriviaView
>({
  manifest: TRIVIA_MANIFEST,
  // The schema supplies defaults for every field, so its input type is looser
  // than TriviaConfig while its parsed output is exactly TriviaConfig.
  configSchema: TriviaConfigSchema as unknown as ZodType<TriviaConfig>,
  defaultConfig: DEFAULT_TRIVIA_CONFIG,
  actionSchema: TriviaActionSchema,

  createInitialState(ctx, rawConfig) {
    const config = TriviaConfigSchema.parse(rawConfig ?? {});
    const { questions, packTitles, selectedSubcategories } = gatherQuestions(ctx, config);
    const roster = buildRoster(ctx.participants);
    const competingParticipants = getCompetingParticipants(Object.values(roster));
    const players: Record<string, TriviaPlayerRecord> = {};
    if (config.mode !== "teams") {
      for (const participant of competingParticipants) {
        players[participant.id] = createEmptyPlayer(participant.id);
      }
    }
    const competingIds = competingParticipants.map((participant) => participant.id);
    const teams = buildTeams(config, competingIds);

    const state: TriviaState = {
      phase: "intro",
      config,
      packTitles,
      selectedSubcategories,
      questions,
      questionIndex: 0,
      paused: false,
      questionStartedAt: null,
      questionEndsAt: null,
      pausedAt: null,
      submissions: {},
      roundResults: null,
      teamRoundResults: null,
      teams,
      teamMemberPoints: {},
      endedByTimeout: false,
      questionModeratedByIds: [],
      playedParticipantIds: competingIds,
      players,
      previousRanks: {},
      lastRoundDeltas: {},
      roster,
      podium: null,
    };

    return { state };
  },

  handleAction(ctx, state, actor, action) {
    /* ------------------------------ submit_answer ------------------------- */
    if (action.type === "submit_answer") {
      if (
        action.expectedQuestionIndex !== undefined &&
        action.expectedQuestionIndex !== state.questionIndex
      ) {
        return { state };
      }
      if (state.phase !== "question") {
        return { state, error: "No question is open right now." };
      }
      if (state.paused) {
        return { state, error: "The question is paused." };
      }
      const competitor = state.roster[actor.participantId];
      if (!competitor || !isCompetingParticipant(competitor)) {
        return { state, error: "Only competing players can answer." };
      }
      if (state.questionModeratedByIds.includes(actor.participantId)) {
        return {
          state,
          error: "You moderated this question — you'll rejoin on the next question.",
        };
      }
      const isTeams = state.config.mode === "teams";
      const myTeam = isTeams ? findTeamForParticipant(state.teams, actor.participantId) : undefined;
      if (isTeams) {
        if (!myTeam) {
          return { state, error: "You are not assigned to a squad yet." };
        }
        if (state.submissions[myTeam.id]) {
          return { state, error: "Your squad has already locked in an answer." };
        }
      } else if (state.submissions[actor.participantId]) {
        return { state, error: "You have already locked in an answer." };
      }
      const question = state.questions[state.questionIndex];
      if (!question) {
        return { state, error: "No question is open right now." };
      }

      const submission: TriviaSubmission = {
        participantId: actor.participantId,
        submittedAt: ctx.now,
      };
      if (isTeams) {
        submission.submittedByNickname = competitor.nickname;
      }

      if (question.type === "multiple_choice") {
        const optionIndex = action.optionIndex;
        if (
          typeof optionIndex !== "number" ||
          !Number.isInteger(optionIndex) ||
          optionIndex < 0 ||
          optionIndex >= (question.options?.length ?? 0)
        ) {
          return { state, error: "Pick one of the available options." };
        }
        submission.optionIndex = optionIndex;
      } else if (question.type === "true_false") {
        if (typeof action.boolValue !== "boolean") {
          return { state, error: "Choose True or False." };
        }
        submission.boolValue = action.boolValue;
      } else {
        const text = typeof action.textAnswer === "string" ? action.textAnswer.trim() : "";
        if (text.length === 0) {
          return { state, error: "Type an answer before locking it in." };
        }
        if (text.length > 200) {
          return { state, error: "That answer is a little too long." };
        }
        submission.textAnswer = text;
      }

      const submissionKey = isTeams && myTeam ? myTeam.id : actor.participantId;
      const nextState: TriviaState = {
        ...state,
        submissions: { ...state.submissions, [submissionKey]: submission },
      };

      const auto = maybeAutoAdvance(ctx, nextState);
      if (auto) {
        return auto;
      }
      return { state: nextState };
    }

    /* ------------------------------- GM only ------------------------------ */
    if (!actor.isGm) {
      return { state, error: "Only the game master can do that." };
    }

    switch (action.type) {
      case "gm_next": {
        if (action.expectedPhase !== undefined && action.expectedPhase !== state.phase) {
          return { state };
        }
        if (state.phase === "intro") {
          if (state.questions.length === 0) {
            return enterPodium(ctx, state);
          }
          return startQuestion(ctx, state, 0);
        }
        if (state.phase === "question") {
          return finalizeQuestion(ctx, state, [], false);
        }
        if (state.phase === "reveal") {
          if (state.questionIndex + 1 < state.questions.length) {
            return startQuestion(ctx, state, state.questionIndex + 1);
          }
          return enterPodium(ctx, state);
        }
        if (state.phase === "leaderboard") {
          if (state.questionIndex + 1 < state.questions.length) {
            return startQuestion(ctx, state, state.questionIndex + 1);
          }
          return enterPodium(ctx, state);
        }
        return { state, error: "The game has already finished." };
      }

      case "gm_show_leaderboard": {
        if (action.expectedPhase !== undefined && action.expectedPhase !== state.phase) {
          return { state };
        }
        if (state.phase !== "reveal") {
          return { state, error: "The leaderboard opens after a question reveal." };
        }
        if (state.questionIndex + 1 >= state.questions.length) {
          return { state, error: "No more questions remain." };
        }
        const nextState: TriviaState = {
          ...state,
          phase: "leaderboard",
          paused: false,
          pausedAt: null,
        };
        return { state: nextState };
      }

      case "gm_pause_toggle": {
        if (state.phase !== "question") {
          return { state, error: "You can only pause during a question." };
        }
        if (!state.paused) {
          const nextState: TriviaState = {
            ...state,
            paused: true,
            pausedAt: ctx.now,
          };
          const effects: GameEffect[] = [{ type: "pause_timer", timerId: QUESTION_TIMER_ID }];
          return { state: nextState, effects };
        }
        const pausedAt = state.pausedAt ?? ctx.now;
        const shift = Math.max(0, ctx.now - pausedAt);
        const shiftedSubmissions: Record<string, TriviaSubmission> = {};
        for (const [participantId, submission] of Object.entries(state.submissions)) {
          shiftedSubmissions[participantId] = {
            ...submission,
            submittedAt: submission.submittedAt + shift,
          };
        }
        const nextState: TriviaState = {
          ...state,
          paused: false,
          pausedAt: null,
          questionStartedAt: (state.questionStartedAt ?? ctx.now) + shift,
          questionEndsAt: (state.questionEndsAt ?? ctx.now) + shift,
          submissions: shiftedSubmissions,
        };
        // Everyone may have already locked in while paused (e.g. the last
        // answer arrived after the pause) — honour auto-advance on resume (R5-02).
        const auto = maybeAutoAdvance(ctx, nextState);
        if (auto) {
          return auto;
        }
        const effects: GameEffect[] = [{ type: "resume_timer", timerId: QUESTION_TIMER_ID }];
        return { state: nextState, effects };
      }

      case "gm_skip_question": {
        if (
          action.expectedQuestionIndex !== undefined &&
          action.expectedQuestionIndex !== state.questionIndex
        ) {
          return { state };
        }
        if (state.phase !== "question" && state.phase !== "reveal") {
          return { state, error: "There is no active question to skip." };
        }
        const skippedEffects: GameEffect[] = [
          { type: "clear_timer", timerId: QUESTION_TIMER_ID },
          { type: "cue_sound", cue: "skip", audience: "all" },
        ];
        const nextIndex = state.questionIndex + 1;
        if (nextIndex >= state.questions.length) {
          return enterPodium(ctx, state, skippedEffects);
        }
        const started = startQuestion(ctx, state, nextIndex);
        return {
          state: started.state,
          effects: [...skippedEffects, ...(started.effects ?? [])],
        };
      }

      case "gm_override_answer": {
        if (
          action.expectedQuestionIndex !== undefined &&
          action.expectedQuestionIndex !== state.questionIndex
        ) {
          return { state };
        }
        if (state.phase !== "reveal") {
          return { state, error: "Answers can only be adjusted during the reveal." };
        }
        const question = state.questions[state.questionIndex];
        if (!question) {
          return { state, error: "There is no round to adjust." };
        }
        const questionStartedAt =
          state.questionStartedAt ?? ctx.now - state.config.timePerQuestionSec * 1000;
        const questionEndsAt = state.questionEndsAt ?? ctx.now;

        if (state.config.mode === "teams") {
          const results = state.teamRoundResults;
          if (!results) {
            return { state, error: "There is no round to adjust." };
          }
          let teamId: string | null = null;
          if (action.teamId !== undefined) {
            if (!state.teams.some((team) => team.id === action.teamId)) {
              return { state, error: "That team is not part of this round." };
            }
            teamId = action.teamId;
          } else if (action.participantId !== undefined) {
            const resolved =
              findTeamForParticipant(state.teams, action.participantId) ??
              state.teams.find((team) => team.id === action.participantId);
            if (resolved) teamId = resolved.id;
          }
          if (!teamId) {
            return { state, error: "That team is not part of this round." };
          }
          const current = results.find((r) => r.teamId === teamId);
          if (!current) {
            return { state, error: "That team is not part of this round." };
          }
          if (current.isCorrect === action.isCorrect) {
            return { state };
          }

          const submission = state.submissions[teamId];
          const submittedAt = submission?.submittedAt ?? questionEndsAt;
          const award = computeAward(
            state.config,
            question,
            current.streakBefore,
            action.isCorrect,
            submittedAt,
            questionStartedAt,
            questionEndsAt,
          );

          const nextTeams = state.teams.map((team) => {
            if (team.id !== teamId) return team;
            const delta = award.pointsAwarded - current.pointsAwarded;
            return {
              ...team,
              score: Math.max(0, team.score + delta),
              streak: award.streak,
              correctCount: Math.max(
                0,
                team.correctCount + (action.isCorrect ? 1 : 0) - (current.isCorrect ? 1 : 0),
              ),
              bestStreak: Math.max(current.bestStreakBefore, award.streak),
            };
          });

          const updatedResult: TriviaTeamInternalResult = {
            ...current,
            isCorrect: action.isCorrect,
            basePoints: award.basePoints,
            speedBonus: award.speedBonus,
            streakBonus: award.streakBonus,
            pointsAwarded: award.pointsAwarded,
            streak: award.streak,
            overridden: true,
          };

          const nextMemberPoints: Record<string, number> = {
            ...(state.teamMemberPoints ?? {}),
          };
          // With no submission on record, credit a competing member so the
          // scored squad keeps a retained scorer if they switch to moderating
          // (R2-02).
          const submitterId =
            submission?.participantId ??
            current.submitterParticipantId ??
            state.teams
              .find((team) => team.id === teamId)
              ?.memberIds.find((id) => {
                const participant = state.roster[id];
                return (
                  participant !== undefined && isCompetingParticipant(participant)
                );
              }) ??
            null;
          if (submitterId) {
            nextMemberPoints[submitterId] = Math.max(
              0,
              (nextMemberPoints[submitterId] ?? 0) +
                (award.pointsAwarded - current.pointsAwarded),
            );
          }

          const nextState: TriviaState = {
            ...state,
            teams: nextTeams,
            teamMemberPoints: nextMemberPoints,
            teamRoundResults: results.map((r) =>
              r.teamId === teamId ? updatedResult : r,
            ),
            lastRoundDeltas: {
              ...state.lastRoundDeltas,
              [teamId]: award.pointsAwarded,
            },
          };
          return { state: nextState };
        }

        const results = state.roundResults;
        if (!results) {
          return { state, error: "There is no round to adjust." };
        }
        if (!action.participantId) {
          return { state, error: "Pick a player to adjust." };
        }
        const participantId = action.participantId;
        const current = results.find((r) => r.participantId === participantId);
        if (!current) {
          return { state, error: "That player is not part of this round." };
        }
        if (current.isCorrect === action.isCorrect) {
          return { state };
        }

        const submission = state.submissions[participantId];
        const submittedAt = submission?.submittedAt ?? questionEndsAt;

        const award = computeAward(
          state.config,
          question,
          current.streakBefore,
          action.isCorrect,
          submittedAt,
          questionStartedAt,
          questionEndsAt,
        );

        const nextPlayers: Record<string, TriviaPlayerRecord> = { ...state.players };
        const player =
          nextPlayers[participantId] ?? createEmptyPlayer(participantId);
        const delta = award.pointsAwarded - current.pointsAwarded;
        nextPlayers[participantId] = {
          participantId,
          score: Math.max(0, player.score + delta),
          streak: award.streak,
          correctCount: Math.max(
            0,
            player.correctCount +
              (action.isCorrect ? 1 : 0) -
              (current.isCorrect ? 1 : 0),
          ),
          bestStreak: Math.max(current.bestStreakBefore, award.streak),
        };

        const updatedResult: TriviaInternalResult = {
          ...current,
          isCorrect: action.isCorrect,
          basePoints: award.basePoints,
          speedBonus: award.speedBonus,
          streakBonus: award.streakBonus,
          pointsAwarded: award.pointsAwarded,
          streak: award.streak,
          overridden: true,
        };

        const nextResults = results.map((r) =>
          r.participantId === participantId ? updatedResult : r,
        );

        const nextState: TriviaState = {
          ...state,
          players: nextPlayers,
          roundResults: nextResults,
          lastRoundDeltas: {
            ...state.lastRoundDeltas,
            [participantId]: award.pointsAwarded,
          },
        };
        return { state: nextState };
      }

      default:
        return { state, error: "Unknown action." };
    }
  },

  handleTimer(ctx, state, timerId) {
    if (timerId !== QUESTION_TIMER_ID) {
      return { state };
    }
    if (state.phase !== "question" || state.paused) {
      return { state };
    }
    return finalizeQuestion(ctx, state, [], true);
  },

  handleParticipantChange(ctx, state, event: ParticipantEvent) {
    const isTeams = state.config.mode === "teams";
    let roster = state.roster;
    let players = state.players;
    let submissions = state.submissions;
    let lastRoundDeltas = state.lastRoundDeltas;
    let teams = state.teams;
    let teamRoundResults = state.teamRoundResults;
    let teamMemberPoints = state.teamMemberPoints ?? {};
    let questionModeratedByIds = state.questionModeratedByIds;
    let playedParticipantIds = state.playedParticipantIds ?? [];
    const markPlayed = (participantId: string): void => {
      if (!playedParticipantIds.includes(participantId)) {
        playedParticipantIds = [...playedParticipantIds, participantId];
      }
    };
    const freshTeamIds: string[] = [];
    const noteFreshTeam = (teamId: string): void => {
      freshTeamIds.push(teamId);
    };

    switch (event.type) {
      case "joined": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (
          state.phase === "question" &&
          isModeratingParticipant(event.participant) &&
          !questionModeratedByIds.includes(event.participant.id)
        ) {
          questionModeratedByIds = [...questionModeratedByIds, event.participant.id];
        }
        if (state.phase !== "podium") {
          if (isCompetingParticipant(event.participant)) {
            markPlayed(event.participant.id);
          }
          if (isTeams) {
            if (isCompetingParticipant(event.participant)) {
              teams = ensureTeamsForCompeting(
                teams,
                roster,
                state.config,
                event.participant.id,
                noteFreshTeam,
              );
            }
          } else if (isCompetingParticipant(event.participant) && !players[event.participant.id]) {
            players = { ...players, [event.participant.id]: createEmptyPlayer(event.participant.id) };
          }
        }
        break;
      }
      case "reconnected": {
        const existing = roster[event.participantId];
        if (existing) {
          roster = { ...roster, [event.participantId]: { ...existing, connected: true } };
        }
        break;
      }
      case "disconnected": {
        const existing = roster[event.participantId];
        if (existing) {
          roster = { ...roster, [event.participantId]: { ...existing, connected: false } };
        }
        break;
      }
      case "left": {
        const { [event.participantId]: _removedParticipant, ...restRoster } = roster;
        void _removedParticipant;
        roster = restRoster;
        questionModeratedByIds = questionModeratedByIds.filter(
          (id) => id !== event.participantId,
        );
        if (isTeams) {
          teams = removeParticipantFromTeams(teams, event.participantId);
          if (teamMemberPoints[event.participantId] !== undefined) {
            const { [event.participantId]: _removedMemberPoints, ...restPoints } =
              teamMemberPoints;
            void _removedMemberPoints;
            teamMemberPoints = restPoints;
          }
          // Drop squad seats emptied by a leave so reveals never count a ghost
          // squad and a late joiner balanced into a squad cannot inherit a
          // departed player's points (R2-09). A playing member who switches to
          // moderating keeps their seat in memberIds, so retained scored squads
          // are never empty here.
          const retiredTeamIds = teams
            .filter((team) => team.memberIds.length === 0)
            .map((team) => team.id);
          if (retiredTeamIds.length > 0) {
            const nextSubmissions = { ...submissions };
            let removedAny = false;
            for (const teamId of retiredTeamIds) {
              if (nextSubmissions[teamId] !== undefined) {
                delete nextSubmissions[teamId];
                removedAny = true;
              }
            }
            if (removedAny) submissions = nextSubmissions;
            const retiredSet = new Set(retiredTeamIds);
            teams = teams.filter((team) => !retiredSet.has(team.id));
            if (teamRoundResults) {
              teamRoundResults = teamRoundResults.filter((r) => !retiredSet.has(r.teamId));
            }
          }
          break;
        }
        if (players[event.participantId]) {
          const { [event.participantId]: _removedPlayer, ...restPlayers } = players;
          void _removedPlayer;
          players = restPlayers;
        }
        if (submissions[event.participantId]) {
          const { [event.participantId]: _removedSubmission, ...restSubmissions } = submissions;
          void _removedSubmission;
          submissions = restSubmissions;
        }
        if (lastRoundDeltas[event.participantId] !== undefined) {
          const { [event.participantId]: _removedDelta, ...restDeltas } = lastRoundDeltas;
          void _removedDelta;
          lastRoundDeltas = restDeltas;
        }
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
          if (
            state.phase === "question" &&
            isModeratingParticipant(updated) &&
            !questionModeratedByIds.includes(event.participantId)
          ) {
            questionModeratedByIds = [...questionModeratedByIds, event.participantId];
          }
          if (isCompetingParticipant(updated) && state.phase !== "podium") {
            markPlayed(event.participantId);
          }
          if (isTeams) {
            // Playing -> Moderating keeps the squad seat and earned points intact.
            if (isCompetingParticipant(updated) && state.phase !== "podium") {
              teams = ensureTeamsForCompeting(
                teams,
                roster,
                state.config,
                event.participantId,
                noteFreshTeam,
              );
            }
            break;
          }
          if (isCompetingParticipant(updated)) {
            // Restore a real match competitor's player record on the podium
            // (R8-03) while still blocking brand-new post-podium joiners and
            // never-competing moderators.
            const canRestorePlayer =
              state.phase !== "podium" ||
              players[event.participantId] !== undefined ||
              playedParticipantIds.includes(event.participantId);
            if (!players[event.participantId] && canRestorePlayer) {
              players = { ...players, [event.participantId]: createEmptyPlayer(event.participantId) };
            }
          } else if (players[event.participantId]) {
            const existingPlayer = players[event.participantId];
            const hasEarnedPoints =
              existingPlayer !== undefined &&
              (existingPlayer.score > 0 || existingPlayer.correctCount > 0);
            if (!hasEarnedPoints) {
              const { [event.participantId]: _removedPlayer, ...restPlayers } = players;
              void _removedPlayer;
              players = restPlayers;
            }
            // Preserve locked-in submissions once a question is revealed so
            // reveal distributions and override speed bonuses stay intact.
            if (state.phase === "question" && submissions[event.participantId]) {
              const { [event.participantId]: _removedSubmission, ...restSubmissions } = submissions;
              void _removedSubmission;
              submissions = restSubmissions;
            }
          }
        }
        break;
      }
      case "profile_updated": {
        roster = { ...roster, [event.participant.id]: { ...event.participant } };
        if (
          state.phase === "question" &&
          isModeratingParticipant(event.participant) &&
          !questionModeratedByIds.includes(event.participant.id)
        ) {
          questionModeratedByIds = [...questionModeratedByIds, event.participant.id];
        }
        if (state.phase !== "podium") {
          if (isCompetingParticipant(event.participant)) {
            markPlayed(event.participant.id);
          }
          if (isTeams) {
            if (isCompetingParticipant(event.participant)) {
              teams = ensureTeamsForCompeting(
                teams,
                roster,
                state.config,
                event.participant.id,
                noteFreshTeam,
              );
            }
          } else if (isCompetingParticipant(event.participant) && !players[event.participant.id]) {
            players = { ...players, [event.participant.id]: createEmptyPlayer(event.participant.id) };
          }
        }
        break;
      }
      default:
        break;
    }

    if (freshTeamIds.length > 0) {
      const freshSet = new Set(freshTeamIds);
      if (teamRoundResults) {
        teamRoundResults = teamRoundResults.filter((r) => !freshSet.has(r.teamId));
      }
      const nextSubmissions = { ...submissions };
      let strippedSubmission = false;
      for (const teamId of freshTeamIds) {
        if (nextSubmissions[teamId] !== undefined) {
          delete nextSubmissions[teamId];
          strippedSubmission = true;
        }
      }
      if (strippedSubmission) submissions = nextSubmissions;
    }

    const nextState: TriviaState = {
      ...state,
      roster,
      players,
      submissions,
      teamRoundResults,
      previousRanks: withoutTeamHistory(state.previousRanks, freshTeamIds),
      lastRoundDeltas: withoutTeamHistory(lastRoundDeltas, freshTeamIds),
      teams,
      teamMemberPoints,
      questionModeratedByIds,
      playedParticipantIds,
    };

    if (nextState.phase === "podium") {
      nextState.podium = recomputePodiumView(nextState);
    }

    const auto = maybeAutoAdvance(ctx, nextState);
    if (auto) {
      return auto;
    }
    return { state: nextState };
  },

  projectState(state, viewer: StateViewer): TriviaView {
    const moderating = isModeratingGm(viewer);
    const viewerParticipantId = viewer.kind === "participant" ? viewer.participantId : null;
    const me = viewerParticipantId ? state.roster[viewerParticipantId] : undefined;
    const isCompeting = viewerParticipantId
      ? me
        ? isCompetingParticipant(me)
        : state.players[viewerParticipantId] !== undefined
      : false;
    const canActAsGm = viewer.kind === "participant" && viewer.isGm;

    const question = state.questions[state.questionIndex];
    const showQuestion = state.phase === "question" || state.phase === "reveal";
    const includeSecrets = state.phase !== "question" || moderating;

    const currentQuestion =
      showQuestion && question ? projectQuestion(question, includeSecrets) : null;

    const isTeams = state.config.mode === "teams";
    const answeredParticipantIds = isTeams ? [] : Object.keys(state.submissions);
    const activeTeamIdsForAnswers =
      isTeams && (state.phase === "reveal" || state.phase === "leaderboard")
        ? new Set(state.teamRoundResults?.map((result) => result.teamId) ?? [])
        : new Set(teamsWithCompetingMembers(state).map((team) => team.id));
    const answeredTeamIds = isTeams
      ? state.teams
          .filter(
            (team) =>
              state.submissions[team.id] !== undefined && activeTeamIdsForAnswers.has(team.id),
          )
          .map((team) => team.id)
      : [];
    const competingTeams = isTeams ? teamsWithActiveEntries(state) : [];
    // Lock-in counters only count squads that can actually lock in right now;
    // retired scored squads stay in the standings (totalTeams) but must not
    // inflate the live denominator (R2-08).
    const isLivePhase = state.phase === "question" || state.phase === "reveal";
    const totalCompeting = isTeams
      ? isLivePhase
        ? teamsWithCompetingMembers(state).length
        : competingTeams.length
      : Object.values(state.roster).filter(isCompetingParticipant).length;

    const myTeam = isTeams && viewerParticipantId
      ? findTeamForParticipant(state.teams, viewerParticipantId)
      : undefined;
    const myTeamId = myTeam?.id ?? null;

    const publicTeams: TriviaTeamView[] = isTeams
      ? rankScoreEntries(
          teamsWithActiveEntries(state).map((team) => ({
            id: team.id,
            name: team.name,
            colorId: team.colorId,
            colorHex: team.hex,
            memberIds: [...team.memberIds],
            memberCount: team.memberIds.length,
            score: team.score,
            delta: state.lastRoundDeltas[team.id] ?? 0,
            streak: team.streak,
            bestStreak: team.bestStreak,
            correctCount: team.correctCount,
            lockedIn: state.submissions[team.id] !== undefined,
          })),
          state.previousRanks,
        ).map((row) => ({
          id: row.id,
          name: row.name,
          colorId: row.colorId,
          colorHex: row.colorHex,
          memberIds: row.memberIds,
          memberCount: row.memberCount,
          score: row.score,
          delta: row.delta,
          rank: row.rank,
          streak: row.streak,
          bestStreak: row.bestStreak,
          correctCount: row.correctCount,
          lockedIn: row.lockedIn,
        }))
      : [];

    const mySubmissionRecord =
      viewerParticipantId && showQuestion
        ? isTeams
          ? myTeamId
            ? state.submissions[myTeamId]
            : undefined
          : state.submissions[viewerParticipantId]
        : undefined;
    const mySubmission = mySubmissionRecord
      ? {
          ...(mySubmissionRecord.optionIndex !== undefined
            ? { optionIndex: mySubmissionRecord.optionIndex }
            : {}),
          ...(mySubmissionRecord.boolValue !== undefined
            ? { boolValue: mySubmissionRecord.boolValue }
            : {}),
          ...(mySubmissionRecord.textAnswer !== undefined
            ? { textAnswer: mySubmissionRecord.textAnswer }
            : {}),
          submittedAt: mySubmissionRecord.submittedAt,
          ...(isTeams
            ? {
                teamId: myTeamId ?? undefined,
                submittedByParticipantId: mySubmissionRecord.participantId,
                submittedByNickname:
                  mySubmissionRecord.submittedByNickname ??
                  state.roster[mySubmissionRecord.participantId]?.nickname ??
                  "Teammate",
              }
            : {}),
        }
      : null;

    const reveal = state.phase === "reveal" ? buildReveal(state) : null;

    let myRoundResult: TriviaMyRoundResultView | null = null;
    if (state.phase === "reveal" && viewerParticipantId) {
      if (isTeams) {
        const team = findTeamForParticipant(state.teams, viewerParticipantId);
        const myResult = team
          ? state.teamRoundResults?.find((result) => result.teamId === team.id)
          : undefined;
        if (team && myResult) {
          const ranked = rankScoreEntries(
            teamsWithActiveEntries(state).map((entry) => ({
              id: entry.id,
              score: entry.score,
            })),
          );
          const myRank = ranked.find((entry) => entry.id === team.id)?.rank ?? 1;
          myRoundResult = {
            answered: myResult.answered,
            isCorrect: myResult.isCorrect,
            pointsAwarded: myResult.pointsAwarded,
            streak: myResult.streak,
            totalScore: team.score,
            rank: myRank,
          };
        }
      } else {
        const myResult = state.roundResults?.find(
          (result) => result.participantId === viewerParticipantId,
        );
        if (myResult) {
          const ranked = rankScoreEntries(
            Object.values(state.players).map((player) => ({
              id: player.participantId,
              score: player.score,
            })),
          );
          const myRank = ranked.find((entry) => entry.id === viewerParticipantId)?.rank ?? 1;
          myRoundResult = {
            answered: myResult.answered,
            isCorrect: myResult.isCorrect,
            pointsAwarded: myResult.pointsAwarded,
            streak: myResult.streak,
            totalScore: state.players[viewerParticipantId]?.score ?? 0,
            rank: myRank,
          };
        }
      }
    }

    const moderatorSubmissions =
      moderating && state.phase === "question" ? buildModeratorSubmissions(state) : undefined;

    const moderatedThisQuestion =
      viewerParticipantId !== null && state.questionModeratedByIds.includes(viewerParticipantId);
    const alreadyLocked = isTeams
      ? myTeamId !== null && state.submissions[myTeamId] !== undefined
      : viewerParticipantId !== null && state.submissions[viewerParticipantId] !== undefined;
    const hasTeamSeat = !isTeams || myTeamId !== null;
    const canAnswer =
      state.phase === "question" &&
      !state.paused &&
      viewerParticipantId !== null &&
      isCompeting &&
      hasTeamSeat &&
      !moderatedThisQuestion &&
      !alreadyLocked;

    const view: TriviaView = {
      phase: state.phase,
      config: state.config,
      packTitles: state.packTitles,
      selectedSubcategories: state.selectedSubcategories,
      questionIndex: state.questionIndex,
      totalQuestions: state.questions.length,
      paused: state.paused,
      currentQuestion,
      answeredCount: isTeams ? answeredTeamIds.length : answeredParticipantIds.length,
      totalCompeting,
      answeredParticipantIds,
      teams: publicTeams,
      myTeamId,
      answeredTeamIds,
      totalTeams: competingTeams.length,
      mySubmission,
      reveal,
      myRoundResult,
      podium: state.phase === "podium" ? state.podium : null,
      canActAsGm,
      isModerating: moderating,
      isCompeting,
      canAnswer,
    };
    if (moderatorSubmissions !== undefined) {
      view.moderatorSubmissions = moderatorSubmissions;
    }
    return view;
  },

  getLeaderboard(state): LeaderboardSnapshot | null {
    const totalQuestions = state.questions.length;
    const subtitle =
      state.phase === "podium"
        ? "Final results"
        : `${Math.min(state.questionIndex + 1, Math.max(1, totalQuestions))} of ${totalQuestions} questions`;

    if (state.config.mode === "teams") {
      const teamRows = teamsWithActiveEntries(state).map((team) => ({
        id: team.id,
        label: team.name,
        avatarColor: team.colorId,
        teamId: team.id,
        teamName: team.name,
        teamColor: team.hex,
        memberIds: [...team.memberIds],
        memberCount: team.memberIds.length,
        accentColor: team.hex,
        score: team.score,
        streak: team.streak,
        correct: team.correctCount,
        delta: state.lastRoundDeltas[team.id] ?? 0,
      }));
      const ranked = rankScoreEntries(teamRows, state.previousRanks);
      const entries: LeaderboardEntry[] = ranked.map((row) => {
        const entry: LeaderboardEntry = {
          id: row.id,
          label: row.label,
          avatarColor: row.avatarColor,
          teamId: row.teamId,
          teamName: row.teamName,
          teamColor: row.teamColor,
          memberIds: row.memberIds,
          score: row.score,
          delta: row.delta,
          rank: row.rank,
          ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
          ...(row.streak > 0 ? { streak: row.streak } : {}),
          ...(row.streak >= 2 ? { badge: "On Fire" } : {}),
          meta: {
            correct: row.correct,
            streak: row.streak,
            memberCount: row.memberCount,
          },
        };
        // Extra convenience fields for UI/test consumers (kept alongside schema fields).
        return Object.assign(entry, {
          accentColor: row.accentColor,
          memberCount: row.memberCount,
        });
      });

      const snapshot: LeaderboardSnapshot = {
        title: "Team Standings",
        subtitle,
        unit: "pts",
        mode: "team",
        entries,
      };
      // Runtime convenience flag alongside the schema's mode: "team".
      return Object.assign(snapshot, { isTeamBased: true });
    }

    const baseEntries = Object.values(state.players)
      .map((player) => {
        const participant = state.roster[player.participantId];
        if (!participant) return null;
        return {
          id: player.participantId,
          label: participant.nickname,
          avatarColor: participant.avatarColor,
          avatarIcon: participant.avatarIcon,
          score: player.score,
          streak: player.streak,
          correct: player.correctCount,
          delta: state.lastRoundDeltas[player.participantId] ?? 0,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    const ranked = rankScoreEntries(baseEntries, state.previousRanks);

    const entries: LeaderboardEntry[] = ranked.map((entry) => ({
      id: entry.id,
      label: entry.label,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: entry.score,
      delta: entry.delta,
      rank: entry.rank,
      ...(entry.previousRank !== undefined ? { previousRank: entry.previousRank } : {}),
      ...(entry.streak > 0 ? { streak: entry.streak } : {}),
      ...(entry.streak >= 2 ? { badge: "On Fire" } : {}),
      meta: { correct: entry.correct, streak: entry.streak },
    }));

    return {
      title: "Trivia Standings",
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
