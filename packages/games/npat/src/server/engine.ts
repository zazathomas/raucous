import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  NpatCategory,
} from "@raucous/shared";
import { DEFAULT_AVATAR_ICON_ID, NpatCategorySchema, normalizeAnswer } from "@raucous/shared";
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
  DEFAULT_NPAT_CONFIG,
  NPAT_ANSWER_MAX_LENGTH,
  NPAT_DEFAULT_PACK_ID,
  NPAT_DUPLICATE_POINTS,
  NPAT_GAME_ID,
  NPAT_LETTERS,
  NPAT_LETTER_SPIN_MS,
  NPAT_MANIFEST,
  NPAT_UNIQUE_POINTS,
  NpatActionSchema,
  NpatConfigSchema,
  npatAnswerStartsWithLetter,
} from "../shared/index.js";
import type {
  NpatAction,
  NpatAnswerView,
  NpatCategoryBoardView,
  NpatConfig,
  NpatGmOverride,
  NpatModeratorAnswerRow,
  NpatPhase,
  NpatPodiumEntry,
  NpatPodiumHighlight,
  NpatPodiumView,
  NpatReviewBoardView,
  NpatRoundScoreView,
  NpatStandingView,
  NpatVetoCaseView,
  NpatVetoVote,
  NpatVetoVotePublic,
  NpatView,
} from "../shared/index.js";
import { NPAT_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Timer identifiers                                                          */
/* -------------------------------------------------------------------------- */

export const NPAT_LETTER_SPIN_TIMER_ID = "letter_spin";
export const NPAT_WRITING_TIMER_ID = "writing";
export const NPAT_REVIEW_TIMER_ID = "review";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface NpatRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
}

export interface NpatAnswerVetoState {
  targetParticipantId: string;
  categoryId: string;
  flaggedBy: string[];
  votes: Record<string, NpatVetoVote>;
  gmOverride: NpatGmOverride;
}

export interface NpatState {
  phase: NpatPhase;
  config: NpatConfig;
  packId: string;
  packTitle: string;
  packCategory: string;
  categories: NpatCategory[];
  roster: NpatRosterEntry[];
  roundIndex: number;
  totalRounds: number;
  roundsScored: number;
  /** Snapshot of competing ids when review opened, so mid-review role changes keep round data. */
  roundCompetitorIds: string[];
  letterBag: string[];
  lettersUsed: string[];
  currentLetter: string | null;
  answersByParticipant: Record<string, Record<string, string>>;
  submittedByParticipant: Record<string, boolean>;
  lockedInByParticipant: Record<string, boolean>;
  /** Keyed by `${participantId}::${categoryId}`. */
  vetoes: Record<string, NpatAnswerVetoState>;
  paused: boolean;
  participantScores: Record<string, number>;
  previousRanks: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  lastRoundScores: NpatRoundScoreView[];
  uniqueAnswersByParticipant: Record<string, number>;
  duplicateAnswersByParticipant: Record<string, number>;
  capCallsByParticipant: Record<string, number>;
  podium: NpatPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function answerKey(participantId: string, categoryId: string): string {
  return `${participantId}::${categoryId}`;
}

function normalizeConfig(input: NpatConfig): NpatConfig {
  const parsed = NpatConfigSchema.safeParse(input);
  if (parsed.success) {
    return { ...parsed.data };
  }
  return { ...DEFAULT_NPAT_CONFIG };
}

function rosterEntryFromParticipant(p: GameParticipant): NpatRosterEntry {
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

function findRosterEntry(state: NpatState, id: string): NpatRosterEntry | undefined {
  return state.roster.find((p) => p.id === id);
}

function cloneAnswerMap(
  source: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> {
  const copy: Record<string, Record<string, string>> = {};
  for (const [key, value] of Object.entries(source)) {
    copy[key] = { ...value };
  }
  return copy;
}

function cloneVetoState(veto: NpatAnswerVetoState): NpatAnswerVetoState {
  return {
    targetParticipantId: veto.targetParticipantId,
    categoryId: veto.categoryId,
    flaggedBy: [...veto.flaggedBy],
    votes: { ...veto.votes },
    gmOverride: veto.gmOverride,
  };
}

function cloneState(state: NpatState): NpatState {
  const vetoes: Record<string, NpatAnswerVetoState> = {};
  for (const [key, veto] of Object.entries(state.vetoes)) {
    vetoes[key] = cloneVetoState(veto);
  }
  return {
    ...state,
    config: { ...state.config },
    categories: state.categories.map((category) => ({ ...category })),
    roster: state.roster.map((entry) => ({ ...entry })),
    letterBag: [...state.letterBag],
    lettersUsed: [...state.lettersUsed],
    roundCompetitorIds: [...state.roundCompetitorIds],
    answersByParticipant: cloneAnswerMap(state.answersByParticipant),
    submittedByParticipant: { ...state.submittedByParticipant },
    lockedInByParticipant: { ...state.lockedInByParticipant },
    vetoes,
    participantScores: { ...state.participantScores },
    previousRanks: { ...state.previousRanks },
    participantLastDeltas: { ...state.participantLastDeltas },
    lastRoundScores: state.lastRoundScores.map((row) => ({ ...row })),
    uniqueAnswersByParticipant: { ...state.uniqueAnswersByParticipant },
    duplicateAnswersByParticipant: { ...state.duplicateAnswersByParticipant },
    capCallsByParticipant: { ...state.capCallsByParticipant },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
          entries: state.podium.entries.map((e) => ({ ...e })),
        }
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Category pack loading                                                      */
/* -------------------------------------------------------------------------- */

interface LoadedCategoryPack {
  packId: string;
  packTitle: string;
  packCategory: string;
  categories: NpatCategory[];
}

function extractCategories(pack: ContentPackFull | null | undefined): NpatCategory[] {
  if (!pack || pack.gameId !== NPAT_GAME_ID) return [];
  const seen = new Set<string>();
  const categories: NpatCategory[] = [];

  for (let index = 0; index < pack.items.length; index += 1) {
    const parsed = NpatCategorySchema.safeParse(pack.items[index]);
    if (!parsed.success) continue;
    const label = parsed.data.label.trim();
    if (label.length === 0) continue;
    let id = parsed.data.id.trim();
    if (id.length === 0) {
      id = `category-${index + 1}`;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    const placeholder = parsed.data.placeholder?.trim();
    const hint = parsed.data.hint?.trim();
    categories.push({
      id,
      label,
      ...(placeholder && placeholder.length > 0 ? { placeholder } : {}),
      ...(hint && hint.length > 0 ? { hint } : {}),
    });
  }

  return categories;
}

function loadCategoryPack(ctx: GameContext, config: NpatConfig): LoadedCategoryPack {
  const tryPack = (pack: ContentPackFull | null | undefined): LoadedCategoryPack | null => {
    const categories = extractCategories(pack);
    if (!pack || categories.length === 0) return null;
    const title = pack.title?.trim();
    const category = pack.category?.trim() ?? "";
    return {
      packId: pack.id,
      packTitle: title && title.length > 0 ? title : "NPAT Pack",
      packCategory: category,
      categories,
    };
  };

  const direct = tryPack(ctx.packs.getPack(config.packId));
  if (direct) return direct;

  for (const meta of ctx.packs.listPacks(NPAT_GAME_ID)) {
    const loaded = tryPack(ctx.packs.getPack(meta.id));
    if (loaded) return loaded;
  }

  const builtin =
    NPAT_BUILTIN_PACKS.find((pack) => pack.id === config.packId) ??
    NPAT_BUILTIN_PACKS.find((pack) => pack.id === NPAT_DEFAULT_PACK_ID) ??
    NPAT_BUILTIN_PACKS[0];
  const fallback = tryPack(builtin);
  if (fallback) return fallback;

  return {
    packId: NPAT_DEFAULT_PACK_ID,
    packTitle: "Naija Mix — 5 Columns",
    packCategory: "Naija Edition",
    categories: [
      { id: "naija-name", label: "Nigerian Name" },
      { id: "naija-place", label: "Naija Place / City" },
      { id: "naija-food", label: "Naija Food / Drink" },
      { id: "naija-celeb", label: "Nigerian Artist / Celeb" },
      { id: "everyday-thing", label: "Everyday Thing" },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Letter drawing                                                             */
/* -------------------------------------------------------------------------- */

function drawLetter(state: NpatState, random: () => number): string {
  if (state.letterBag.length === 0) {
    const allUsed = state.lettersUsed.length >= NPAT_LETTERS.length;
    const source = allUsed
      ? [...NPAT_LETTERS]
      : [...NPAT_LETTERS].filter((letter) => !state.lettersUsed.includes(letter));
    if (allUsed) {
      state.lettersUsed = [];
    }
    state.letterBag = shuffleArray(
      source.length > 0 ? source : [...NPAT_LETTERS],
      random,
    );
  }
  const letter = state.letterBag.pop() ?? NPAT_LETTERS.charAt(0);
  state.lettersUsed.push(letter);
  return letter;
}

/* -------------------------------------------------------------------------- */
/* Answer evaluation & scoring                                                */
/* -------------------------------------------------------------------------- */

export function evaluateCategory(
  state: NpatState,
  categoryId: string,
  letter: string,
  competitors: readonly NpatRosterEntry[],
): NpatAnswerView[] {

  interface BaseRow {
    entry: NpatRosterEntry;
    raw: string;
    normalized: string;
    hasAnswer: boolean;
    startsWithLetter: boolean;
    flaggedBy: string[];
    votes: NpatVetoVotePublic[];
    strikes: number;
    keeps: number;
    vetoStruck: boolean;
    gmStruck: boolean;
    gmOverride: NpatGmOverride;
    struck: boolean;
    flagged: boolean;
    flaggedByNames: string[];
  }

  const baseRows: BaseRow[] = competitors.map((entry) => {
    const raw = state.answersByParticipant[entry.id]?.[categoryId] ?? "";
    const normalized = normalizeAnswer(raw);
    const hasAnswer = normalized.length > 0;
    const startsWithLetter = npatAnswerStartsWithLetter(raw, letter);
    const veto = state.vetoes[answerKey(entry.id, categoryId)];
    // Compute the eligible non-target voter threshold from competing players
    // who are connected OR already voted on this case, so a supporting voter's
    // momentary disconnect never shrinks the threshold or resurrects a struck
    // answer. Late joiners still count as soon as they connect and vote.
    // Snapshot players demoted to moderating GM during review stay in the
    // scoring rows but no longer inflate the threshold unless they already voted.
    const eligibleVoters = competitors.filter(
      (candidate) =>
        candidate.id !== entry.id &&
        ((candidate.competing && candidate.connected) ||
          veto?.votes[candidate.id] !== undefined),
    ).length;
    const flaggedBy = veto ? [...veto.flaggedBy] : [];
    const flaggedByNames = flaggedBy.map(
      (id) => findRosterEntry(state, id)?.nickname ?? id,
    );
    const votes: NpatVetoVotePublic[] = [];
    if (veto) {
      for (const [voterId, vote] of Object.entries(veto.votes)) {
        const voter = findRosterEntry(state, voterId);
        votes.push({
          voterId,
          voterNickname: voter?.nickname ?? voterId,
          vote,
        });
      }
    }
    let strikes = 0;
    let keeps = 0;
    for (const vote of votes) {
      if (vote.vote === "strike") strikes += 1;
      else keeps += 1;
    }
    const gmOverride: NpatGmOverride = veto?.gmOverride ?? "none";
    // Challenger's own Cap! counts as a strike; a strict majority of currently
    // connected eligible non-target voters is required to strike (ties keep the
    // answer). With fewer than 2 eligible voters (e.g. a 2-player table), a lone
    // challenger cannot auto-strike without a GM override.
    const vetoStruck = eligibleVoters >= 2 && strikes > Math.floor(eligibleVoters / 2);
    const gmStruck = gmOverride === "strike";
    const struck = gmStruck ? true : gmOverride === "keep" ? false : vetoStruck;

    return {
      entry,
      raw,
      normalized,
      hasAnswer,
      startsWithLetter,
      flaggedBy,
      flaggedByNames,
      votes,
      strikes,
      keeps,
      vetoStruck,
      gmStruck,
      gmOverride,
      struck,
      flagged: flaggedBy.length > 0 || votes.length > 0,
    };
  });

  // Count duplicates among valid, non-struck answers using normalized text.
  const groupSizes = new Map<string, number>();
  for (const row of baseRows) {
    if (!row.startsWithLetter || row.struck) continue;
    groupSizes.set(row.normalized, (groupSizes.get(row.normalized) ?? 0) + 1);
  }

  return baseRows.map((row) => {
    const valid = row.startsWithLetter && !row.struck;
    const duplicateCount = valid ? (groupSizes.get(row.normalized) ?? 1) : 0;
    const unique = valid && duplicateCount === 1;
    const points = valid
      ? unique
        ? NPAT_UNIQUE_POINTS
        : NPAT_DUPLICATE_POINTS
      : 0;
    return {
      participantId: row.entry.id,
      isCompeting: row.entry.competing,
      nickname: row.entry.nickname,
      avatarColor: row.entry.avatarColor,
      avatarIcon: row.entry.avatarIcon,
      raw: row.raw,
      normalized: row.normalized,
      hasAnswer: row.hasAnswer,
      startsWithLetter: row.startsWithLetter,
      flagged: row.flagged,
      flaggedBy: row.flaggedBy,
      flaggedByNames: row.flaggedByNames,
      strikes: row.strikes,
      keeps: row.keeps,
      votes: row.votes,
      vetoStruck: row.vetoStruck,
      gmStruck: row.gmStruck,
      gmOverride: row.gmOverride,
      struck: row.struck,
      duplicateCount,
      unique,
      points,
    };
  });
}

interface RoundEvaluation {
  letter: string;
  categories: NpatCategoryBoardView[];
  roundPointsByParticipant: Record<string, number>;
  uniqueCountByParticipant: Record<string, number>;
  duplicateCountByParticipant: Record<string, number>;
  struckCountByParticipant: Record<string, number>;
  missedCountByParticipant: Record<string, number>;
}

/**
 * Competing players for the current round. Once review opens, anyone who was
 * competing when the writing round finished stays in the round snapshot so a
 * mid-review switch to moderating GM never deletes their answer or changes an
 * in-progress Cap! verdict.
 */
function activeRoundCompetitors(state: NpatState): NpatRosterEntry[] {
  const competing = state.roster.filter((p) => p.competing);
  if (state.roundCompetitorIds.length === 0) {
    return competing;
  }
  const snapshot = new Set(state.roundCompetitorIds);
  return state.roster.filter((p) => p.competing || snapshot.has(p.id));
}

function isActiveRoundCompetitor(state: NpatState, participantId: string): boolean {
  return activeRoundCompetitors(state).some((p) => p.id === participantId);
}

function evaluateRound(state: NpatState): RoundEvaluation {
  const letter = state.currentLetter ?? "A";
  const competitors = activeRoundCompetitors(state);
  const categories: NpatCategoryBoardView[] = state.categories.map((category) => ({
    categoryId: category.id,
    label: category.label,
    answers: evaluateCategory(state, category.id, letter, competitors),
  }));

  const roundPointsByParticipant: Record<string, number> = {};
  const uniqueCountByParticipant: Record<string, number> = {};
  const duplicateCountByParticipant: Record<string, number> = {};
  const struckCountByParticipant: Record<string, number> = {};
  const missedCountByParticipant: Record<string, number> = {};

  for (const competitor of competitors) {
    let points = 0;
    let unique = 0;
    let duplicates = 0;
    let struck = 0;
    let missed = 0;
    for (const category of categories) {
      const row = category.answers.find((answer) => answer.participantId === competitor.id);
      if (!row) continue;
      points += row.points;
      if (row.points === NPAT_UNIQUE_POINTS) unique += 1;
      else if (row.points === NPAT_DUPLICATE_POINTS) duplicates += 1;
      if (row.startsWithLetter && row.struck) struck += 1;
      if (!row.startsWithLetter) missed += 1;
    }
    roundPointsByParticipant[competitor.id] = points;
    uniqueCountByParticipant[competitor.id] = unique;
    duplicateCountByParticipant[competitor.id] = duplicates;
    struckCountByParticipant[competitor.id] = struck;
    missedCountByParticipant[competitor.id] = missed;
  }

  return {
    letter,
    categories,
    roundPointsByParticipant,
    uniqueCountByParticipant,
    duplicateCountByParticipant,
    struckCountByParticipant,
    missedCountByParticipant,
  };
}

function evaluateSingleAnswer(
  state: NpatState,
  participantId: string,
  categoryId: string,
): NpatAnswerView | null {
  const competitors = activeRoundCompetitors(state);
  const rows = evaluateCategory(state, categoryId, state.currentLetter ?? "A", competitors);
  return rows.find((row) => row.participantId === participantId) ?? null;
}

function computeRanks(state: NpatState): Record<string, number> {
  const entries = state.roster
    .filter((p) => p.competing)
    .map((p) => ({ id: p.id, score: state.participantScores[p.id] ?? 0 }));
  const ranked = rankScoreEntries(entries);
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

function activeTimerIdForPhase(phase: NpatPhase): string | null {
  if (phase === "letter_spin") return NPAT_LETTER_SPIN_TIMER_ID;
  if (phase === "writing") return NPAT_WRITING_TIMER_ID;
  if (phase === "review") return NPAT_REVIEW_TIMER_ID;
  return null;
}

/* -------------------------------------------------------------------------- */
/* Writing helpers                                                            */
/* -------------------------------------------------------------------------- */

function sanitizeAnswers(
  categories: readonly NpatCategory[],
  incoming: Record<string, string>,
  options: { trim?: boolean } = {},
): Record<string, string> {
  const allowed = new Set(categories.map((category) => category.id));
  const cleaned: Record<string, string> = {};
  for (const [categoryId, value] of Object.entries(incoming)) {
    if (!allowed.has(categoryId)) continue;
    // Drafts keep spaces while typing (auto-save would otherwise mangle
    // multi-word answers); control chars are stripped and length clamped here.
    // Trimming happens only at lock-in / scoring time.
    const raw = value.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, NPAT_ANSWER_MAX_LENGTH);
    cleaned[categoryId] = options.trim ? raw.trim() : raw;
  }
  return cleaned;
}

function applyAnswersToState(
  state: NpatState,
  participantId: string,
  incoming: Record<string, string>,
  trim = false,
): void {
  const existing = state.answersByParticipant[participantId] ?? {};
  const cleaned = sanitizeAnswers(state.categories, incoming, { trim });
  state.answersByParticipant[participantId] = { ...existing, ...cleaned };
}

function allConnectedCompetitorsLocked(state: NpatState): boolean {
  const connected = state.roster.filter((p) => p.competing && p.connected);
  if (connected.length === 0) return false;
  return connected.every((p) => state.lockedInByParticipant[p.id] === true);
}

/* -------------------------------------------------------------------------- */
/* Phase transitions                                                          */
/* -------------------------------------------------------------------------- */

function beginRound(
  state: NpatState,
  ctx: GameContext,
  effects: GameEffect[],
  advanceRound: boolean,
): void {
  if (advanceRound) {
    state.roundIndex += 1;
  }
  state.phase = "letter_spin";
  state.paused = false;
  state.answersByParticipant = {};
  state.submittedByParticipant = {};
  state.lockedInByParticipant = {};
  state.vetoes = {};
  state.roundCompetitorIds = [];
  state.lastRoundScores = [];
  state.previousRanks = state.roundIndex > 0 ? computeRanks(state) : {};
  state.participantLastDeltas = {};
  state.currentLetter = drawLetter(state, ctx.random);

  effects.push({ type: "clear_all_timers" });
  effects.push({
    type: "schedule_timer",
    timerId: NPAT_LETTER_SPIN_TIMER_ID,
    durationMs: NPAT_LETTER_SPIN_MS,
    label: "Letter reveal",
  });
  effects.push({ type: "cue_sound", cue: "turn_start" });
}

function openWriting(state: NpatState, effects: GameEffect[]): void {
  state.phase = "writing";
  state.paused = false;
  effects.push({ type: "clear_timer", timerId: NPAT_LETTER_SPIN_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: NPAT_WRITING_TIMER_ID,
    durationMs: state.config.writeSeconds * 1000,
    label: "Writing timer",
  });
  effects.push({ type: "cue_sound", cue: "turn_start" });
}

function openReview(state: NpatState, effects: GameEffect[]): void {
  state.phase = "review";
  state.paused = false;
  state.roundCompetitorIds = state.roster
    .filter((p) => p.competing)
    .map((p) => p.id);
  effects.push({ type: "clear_timer", timerId: NPAT_WRITING_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: NPAT_REVIEW_TIMER_ID,
    durationMs: state.config.reviewSeconds * 1000,
    label: "Review timer",
  });
  effects.push({ type: "cue_sound", cue: "buzz" });
}

function scoreRound(state: NpatState, effects: GameEffect[]): void {
  const evaluation = evaluateRound(state);
  const competitors = activeRoundCompetitors(state);

  const roundRows = competitors.map((entry) => {
    const roundPoints = evaluation.roundPointsByParticipant[entry.id] ?? 0;
    const uniqueCount = evaluation.uniqueCountByParticipant[entry.id] ?? 0;
    const duplicateCount = evaluation.duplicateCountByParticipant[entry.id] ?? 0;
    const struckCount = evaluation.struckCountByParticipant[entry.id] ?? 0;
    const missedCount = evaluation.missedCountByParticipant[entry.id] ?? 0;

    state.participantScores[entry.id] =
      (state.participantScores[entry.id] ?? 0) + roundPoints;
    state.participantLastDeltas[entry.id] = roundPoints;
    state.uniqueAnswersByParticipant[entry.id] =
      (state.uniqueAnswersByParticipant[entry.id] ?? 0) + uniqueCount;
    state.duplicateAnswersByParticipant[entry.id] =
      (state.duplicateAnswersByParticipant[entry.id] ?? 0) + duplicateCount;

    return {
      id: entry.id,
      score: state.participantScores[entry.id] ?? 0,
      roundPoints,
      uniqueCount,
      duplicateCount,
      struckCount,
      missedCount,
    };
  });

  const ranked = rankScoreEntries(roundRows, state.previousRanks);
  state.lastRoundScores = ranked.map((row) => {
    const entry = findRosterEntry(state, row.id);
    return {
      participantId: row.id,
      nickname: entry?.nickname ?? row.id,
      avatarColor: entry?.avatarColor ?? "terracotta",
      avatarIcon: entry?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
      roundPoints: row.roundPoints,
      totalScore: row.score,
      rank: row.rank,
      ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
      delta: row.roundPoints,
      uniqueCount: row.uniqueCount,
      duplicateCount: row.duplicateCount,
      struckCount: row.struckCount,
      missedCount: row.missedCount,
    };
  });

  state.roundsScored += 1;
  state.phase = "round_scores";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: NPAT_REVIEW_TIMER_ID });
  effects.push({ type: "cue_sound", cue: "correct" });
}

function formatTieNames(names: readonly string[], suffix = "tie"): string {
  if (names.length === 0) return "No winner";
  if (names.length === 1) return names[0] ?? "No winner";
  if (names.length === 2) return `${names[0]} & ${names[1]} ${suffix}`;
  const head = names.slice(0, -1).join(", ");
  const tail = names[names.length - 1] ?? "";
  return `${head} & ${tail} ${suffix}`;
}

/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedNpatMatch(state: NpatState, participantId: string): boolean {
  if (state.participantScores[participantId] !== undefined) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.roundCompetitorIds.includes(participantId)) return true;
  return state.lastRoundScores.some((row) => row.participantId === participantId);
}

function computePodiumOutcome(state: NpatState): {
  podium: NpatPodiumView;
  result: GameFinalResult;
} {
  const competing = state.roster.filter((p) => p.competing);
  const scoredRoster = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const ranked = rankScoreEntries(
    scoredRoster.map((entry) => ({
      id: entry.id,
      name: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: state.participantScores[entry.id] ?? 0,
    })),
  );

  const standings: GameStandingResult[] = ranked.map((row) => ({
    participantId: row.id,
    rawScore: row.score,
    rank: row.rank,
  }));
  const entries: NpatPodiumEntry[] = ranked.map((row) => ({
    participantId: row.id,
    nickname: row.name,
    avatarColor: row.avatarColor,
    avatarIcon: row.avatarIcon,
    score: row.score,
    rank: row.rank,
  }));

  const winners = ranked.filter((row) => row.rank === 1);
  const winnerNames = winners.map((row) => row.name);
  const topScore = winners[0]?.score ?? 0;

  let winnerLabel: string;
  let summary: string;
  if (winnerNames.length === 0) {
    winnerLabel = "No winner";
    summary = "No one competed in this game.";
  } else if (topScore <= 0) {
    winnerLabel = "No points scored";
    summary = "Nobody landed a point this game!";
  } else if (winnerNames.length === 1) {
    const winnerName = winnerNames[0] ?? "Nobody";
    winnerLabel = winnerName;
    summary = `${winnerName} won with ${topScore} ${topScore === 1 ? "point" : "points"}!`;
  } else {
    winnerLabel = formatTieNames(winnerNames);
    summary = `${formatTieNames(winnerNames, "tied")} at ${topScore}!`;
  }

  const highlights: NpatPodiumHighlight[] = [];

  let topUnique: { name: string; count: number } | null = null;
  for (const entry of competing) {
    const count = state.uniqueAnswersByParticipant[entry.id] ?? 0;
    if (count > 0 && (topUnique === null || count > topUnique.count)) {
      topUnique = { name: entry.nickname, count };
    }
  }
  highlights.push({
    label: "Unique Gems",
    value: topUnique
      ? `${topUnique.name} (${topUnique.count} ${topUnique.count === 1 ? "gem" : "gems"})`
      : "No unique gems",
  });

  let topCap: { name: string; count: number } | null = null;
  for (const entry of competing) {
    const count = state.capCallsByParticipant[entry.id] ?? 0;
    if (count > 0 && (topCap === null || count > topCap.count)) {
      topCap = { name: entry.nickname, count };
    }
  }
  highlights.push({
    label: "Cap! Caller",
    value: topCap
      ? `${topCap.name} (${topCap.count} ${topCap.count === 1 ? "challenge" : "challenges"})`
      : "No Cap! calls",
  });

  highlights.push({
    label: "Rounds Scored",
    value: String(state.roundsScored),
  });

  const podium: NpatPodiumView = {
    winnerLabel,
    summary,
    highlights,
    entries,
  };
  const result: GameFinalResult = {
    gameId: NPAT_GAME_ID,
    standings,
    summary,
    highlights: highlights.map((h) => ({ ...h })),
  };

  return { podium, result };
}

function finishGame(state: NpatState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "final_podium";
  state.podium = podium;
  state.currentLetter = null;
  state.paused = false;
  state.answersByParticipant = {};
  state.submittedByParticipant = {};
  state.lockedInByParticipant = {};
  state.vetoes = {};
  state.lastRoundScores = [];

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
  configInput: NpatConfig,
): TransitionResult<NpatState> {
  const config = normalizeConfig(configInput);
  const loaded = loadCategoryPack(ctx, config);
  const roster = ctx.participants.map(rosterEntryFromParticipant);
  // Ensure competing participants have explicit zero scores.
  const participantScores: Record<string, number> = {};
  for (const p of getCompetingParticipants([...ctx.participants])) {
    participantScores[p.id] = 0;
  }

  const state: NpatState = {
    phase: "intro",
    config,
    packId: loaded.packId,
    packTitle: loaded.packTitle,
    packCategory: loaded.packCategory,
    categories: loaded.categories,
    roster,
    roundIndex: 0,
    totalRounds: config.roundCount,
    roundsScored: 0,
    roundCompetitorIds: [],
    letterBag: shuffleArray([...NPAT_LETTERS], ctx.random),
    lettersUsed: [],
    currentLetter: null,
    answersByParticipant: {},
    submittedByParticipant: {},
    lockedInByParticipant: {},
    vetoes: {},
    paused: false,
    participantScores,
    previousRanks: {},
    participantLastDeltas: {},
    lastRoundScores: [],
    uniqueAnswersByParticipant: {},
    duplicateAnswersByParticipant: {},
    capCallsByParticipant: {},
    podium: null,
    committed: false,
  };

  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handlers                                                            */
/* -------------------------------------------------------------------------- */

function handleUpdateAnswers(
  state: NpatState,
  actor: GameActor,
  answers: Record<string, string>,
): TransitionResult<NpatState> {
  if (state.phase !== "writing") {
    return { state, error: "Answers can only be edited during the writing phase." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only competing players can write answers." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before editing answers." };
  }
  if (state.lockedInByParticipant[actor.participantId]) {
    return { state, error: "You already locked in for this round." };
  }

  const next = cloneState(state);
  applyAnswersToState(next, actor.participantId, answers);
  next.submittedByParticipant[actor.participantId] = true;
  return { state: next };
}

function handleSubmitAnswers(
  state: NpatState,
  actor: GameActor,
  answers: Record<string, string>,
): TransitionResult<NpatState> {
  return handleUpdateAnswers(state, actor, answers);
}

function handleLockIn(
  state: NpatState,
  actor: GameActor,
  answers?: Record<string, string>,
): TransitionResult<NpatState> {
  if (state.phase !== "writing") {
    return { state, error: "You can only lock in during the writing phase." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only competing players can lock in." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before locking in." };
  }
  if (state.lockedInByParticipant[actor.participantId]) {
    return { state, error: "You have already locked in for this round." };
  }

  const next = cloneState(state);
  if (answers) {
    applyAnswersToState(next, actor.participantId, answers, true);
  }
  // Lock-in is the canonical trim point for any drafts saved while typing.
  next.answersByParticipant[actor.participantId] = sanitizeAnswers(
    next.categories,
    next.answersByParticipant[actor.participantId] ?? {},
    { trim: true },
  );
  next.submittedByParticipant[actor.participantId] = true;
  next.lockedInByParticipant[actor.participantId] = true;

  const effects: GameEffect[] = [{ type: "cue_sound", cue: "correct" }];
  if (allConnectedCompetitorsLocked(next)) {
    openReview(next, effects);
  }
  return { state: next, effects };
}

function handleFlagAnswer(
  state: NpatState,
  actor: GameActor,
  targetParticipantId: string,
  categoryId: string,
): TransitionResult<NpatState> {
  if (state.phase !== "review") {
    return { state, error: "Challenges are only open during the review phase." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  if (!state.config.allowGroupVeto) {
    return { state, error: "Group veto is turned off for this game." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can challenge answers." };
  }
  if (!actorEntry.connected) {
    return { state, error: "Reconnect before challenging answers." };
  }
  if (actor.participantId === targetParticipantId) {
    return { state, error: "You cannot challenge your own answer." };
  }
  const target = findRosterEntry(state, targetParticipantId);
  if (!target || !isActiveRoundCompetitor(state, targetParticipantId)) {
    return { state, error: "That player is not competing in this round." };
  }
  if (!state.categories.some((category) => category.id === categoryId)) {
    return { state, error: "That category is not part of this pack." };
  }

  const evaluation = evaluateSingleAnswer(state, targetParticipantId, categoryId);
  if (!evaluation || !evaluation.hasAnswer) {
    return { state, error: "There is no answer to challenge." };
  }
  if (!evaluation.startsWithLetter) {
    return { state, error: "Only answers that start with the round letter can be challenged." };
  }
  if (evaluation.struck) {
    return { state, error: "That answer has already been struck." };
  }

  const key = answerKey(targetParticipantId, categoryId);
  const existing = state.vetoes[key];
  if (existing?.flaggedBy.includes(actor.participantId)) {
    return { state, error: "You already challenged that answer." };
  }

  const next = cloneState(state);
  const record: NpatAnswerVetoState = next.vetoes[key] ?? {
    targetParticipantId,
    categoryId,
    flaggedBy: [],
    votes: {},
    gmOverride: "none",
  };
  record.flaggedBy = [...record.flaggedBy, actor.participantId];
  // Calling Cap! immediately registers the challenger's own strike vote.
  if (record.votes[actor.participantId] === undefined) {
    record.votes = { ...record.votes, [actor.participantId]: "strike" };
  }
  next.vetoes[key] = record;
  next.capCallsByParticipant[actor.participantId] =
    (next.capCallsByParticipant[actor.participantId] ?? 0) + 1;

  return { state: next, effects: [{ type: "cue_sound", cue: "buzz" }] };
}

function handleVoteVeto(
  state: NpatState,
  actor: GameActor,
  targetParticipantId: string,
  categoryId: string,
  vote: NpatVetoVote,
): TransitionResult<NpatState> {
  if (state.phase !== "review") {
    return { state, error: "Veto votes are only open during the review phase." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  if (!state.config.allowGroupVeto) {
    return { state, error: "Group veto is turned off for this game." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can vote on challenges." };
  }
  if (!actorEntry.connected) {
    return { state, error: "Reconnect before voting on challenges." };
  }
  if (actor.participantId === targetParticipantId) {
    return { state, error: "You cannot vote on your own answer." };
  }
  const target = findRosterEntry(state, targetParticipantId);
  if (!target || !isActiveRoundCompetitor(state, targetParticipantId)) {
    return { state, error: "That player is not competing in this round." };
  }
  if (!state.categories.some((category) => category.id === categoryId)) {
    return { state, error: "That category is not part of this pack." };
  }

  const key = answerKey(targetParticipantId, categoryId);
  const record = state.vetoes[key];
  if (!record || (record.flaggedBy.length === 0 && Object.keys(record.votes).length === 0)) {
    return { state, error: "That answer has not been challenged yet." };
  }
  if (record.votes[actor.participantId] !== undefined) {
    return { state, error: "You already voted on that answer." };
  }

  const next = cloneState(state);
  const nextRecord = next.vetoes[key];
  if (!nextRecord) {
    return { state, error: "That answer has not been challenged yet." };
  }
  nextRecord.votes = { ...nextRecord.votes, [actor.participantId]: vote };

  const updated = evaluateSingleAnswer(next, targetParticipantId, categoryId);
  const struckNow = updated?.struck ?? false;
  const cue = struckNow ? "wrong" : vote === "keep" ? "correct" : "buzz";
  return { state: next, effects: [{ type: "cue_sound", cue }] };
}

function handleGmToggleStrike(
  state: NpatState,
  actor: GameActor,
  targetParticipantId: string,
  categoryId: string,
): TransitionResult<NpatState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can strike or restore answers." };
  }
  if (actor.gmMode !== "moderating" && state.config.allowGroupVeto) {
    return {
      state,
      error: "Only a moderating GM can strike or restore answers while group veto is active.",
    };
  }
  if (state.phase !== "review") {
    return { state, error: "Answers can only be struck or restored during the review phase." };
  }
  const target = findRosterEntry(state, targetParticipantId);
  if (!target || !isActiveRoundCompetitor(state, targetParticipantId)) {
    return { state, error: "That player is not competing in this round." };
  }
  if (!state.categories.some((category) => category.id === categoryId)) {
    return { state, error: "That category is not part of this pack." };
  }

  const evaluation = evaluateSingleAnswer(state, targetParticipantId, categoryId);
  if (!evaluation) {
    return { state, error: "That answer does not exist." };
  }

  // With group veto disabled a competing playing GM may still adjudicate, but
  // must never strike a rival's matching duplicate just to self-upgrade 5 -> 10.
  if (
    actor.gmMode !== "moderating" &&
    !state.config.allowGroupVeto &&
    actor.participantId !== targetParticipantId
  ) {
    const actorRow = evaluateSingleAnswer(state, actor.participantId, categoryId);
    if (
      actorRow &&
      actorRow.startsWithLetter &&
      !actorRow.struck &&
      actorRow.normalized === evaluation.normalized
    ) {
      return {
        state,
        error: "You cannot strike a rival's matching answer to break your own duplicate.",
      };
    }
  }

  const key = answerKey(targetParticipantId, categoryId);
  const next = cloneState(state);
  const record: NpatAnswerVetoState = next.vetoes[key] ?? {
    targetParticipantId,
    categoryId,
    flaggedBy: [],
    votes: {},
    gmOverride: "none",
  };
  const currentlyStruck = evaluation.struck;
  record.gmOverride = currentlyStruck ? "keep" : "strike";
  next.vetoes[key] = record;

  return {
    state: next,
    effects: [{ type: "cue_sound", cue: currentlyStruck ? "correct" : "wrong" }],
  };
}

function handleAdvancePhase(
  ctx: GameContext,
  state: NpatState,
  actor: GameActor,
  expectedPhase?: NpatPhase,
): TransitionResult<NpatState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the phase." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    // Stale tap or timer race — drop it quietly instead of cascading phases.
    return { state };
  }
  if (state.phase === "final_podium") {
    return { state, error: "The game has already finished." };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];

  switch (next.phase) {
    case "intro":
      beginRound(next, ctx, effects, false);
      break;
    case "letter_spin":
      openWriting(next, effects);
      break;
    case "writing":
      openReview(next, effects);
      break;
    case "review":
      scoreRound(next, effects);
      break;
    case "round_scores":
      if (next.roundIndex + 1 < next.totalRounds) {
        beginRound(next, ctx, effects, true);
      } else {
        finishGame(next, effects);
      }
      break;
    case "final_podium":
      return { state, error: "The game has already finished." };
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handlePauseTimer(
  state: NpatState,
  actor: GameActor,
): TransitionResult<NpatState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause the timer." };
  }
  const timerId = activeTimerIdForPhase(state.phase);
  if (!timerId) {
    return { state, error: "There is no active timer to pause right now." };
  }
  if (state.paused) {
    return { state, error: "The timer is already paused." };
  }
  const next = cloneState(state);
  next.paused = true;
  return { state: next, effects: [{ type: "pause_timer", timerId }] };
}

function handleResumeTimer(
  state: NpatState,
  actor: GameActor,
): TransitionResult<NpatState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can resume the timer." };
  }
  const timerId = activeTimerIdForPhase(state.phase);
  if (!timerId) {
    return { state, error: "There is no active timer to resume right now." };
  }
  if (!state.paused) {
    return { state, error: "The timer is not paused." };
  }
  const next = cloneState(state);
  next.paused = false;
  if (next.phase === "writing") {
    // Everyone may already be locked in while paused — jump straight into
    // review instead of restarting the writing clock (R5-04).
    const effects: GameEffect[] = [];
    maybeAutoAdvanceWriting(next, effects);
    if (next.phase !== "writing") {
      return { state: next, effects };
    }
  }
  return { state: next, effects: [{ type: "resume_timer", timerId }] };
}

function handleEndGame(
  state: NpatState,
  actor: GameActor,
): TransitionResult<NpatState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can end the game." };
  }
  if (state.phase === "final_podium") {
    return { state, error: "The game has already finished." };
  }
  const next = cloneState(state);
  const effects: GameEffect[] = [];
  // If ending directly from the review screen, score the reviewed round first
  // so answers the room just evaluated count on the final podium and session board.
  if (next.phase === "review") {
    scoreRound(next, []);
  }
  finishGame(next, effects);
  return { state: next, effects };
}

export function handleAction(
  ctx: GameContext,
  state: NpatState,
  actor: GameActor,
  action: NpatAction,
): TransitionResult<NpatState> {
  switch (action.type) {
    case "update_answers":
      return handleUpdateAnswers(state, actor, action.answers);
    case "submit_answers":
      return handleSubmitAnswers(state, actor, action.answers);
    case "lock_in":
      return handleLockIn(state, actor, action.answers);
    case "flag_answer":
      return handleFlagAnswer(state, actor, action.targetParticipantId, action.categoryId);
    case "vote_veto":
      return handleVoteVeto(
        state,
        actor,
        action.targetParticipantId,
        action.categoryId,
        action.vote,
      );
    case "gm_toggle_strike":
      return handleGmToggleStrike(state, actor, action.targetParticipantId, action.categoryId);
    case "advance_phase":
      return handleAdvancePhase(ctx, state, actor, action.expectedPhase);
    case "pause_timer":
      return handlePauseTimer(state, actor);
    case "resume_timer":
      return handleResumeTimer(state, actor);
    case "end_game":
      return handleEndGame(state, actor);
    default:
      return { state, error: "Unknown NPAT action." };
  }
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  state: NpatState,
  timerId: string,
): TransitionResult<NpatState> {
  if (state.paused) {
    return { state };
  }

  if (timerId === NPAT_LETTER_SPIN_TIMER_ID) {
    if (state.phase !== "letter_spin") return { state };
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    openWriting(next, effects);
    return { state: next, effects };
  }
  if (timerId === NPAT_WRITING_TIMER_ID) {
    if (state.phase !== "writing") return { state };
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    openReview(next, effects);
    return { state: next, effects };
  }
  if (timerId === NPAT_REVIEW_TIMER_ID) {
    if (state.phase !== "review") return { state };
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    scoreRound(next, effects);
    return { state: next, effects };
  }
  return { state };
}

function maybeAutoAdvanceWriting(next: NpatState, effects: GameEffect[]): void {
  if (next.phase !== "writing") return;
  if (next.paused) return;
  if (!allConnectedCompetitorsLocked(next)) return;
  openReview(next, effects);
}

function cleanupParticipantFromRound(state: NpatState, participantId: string): void {
  delete state.answersByParticipant[participantId];
  delete state.submittedByParticipant[participantId];
  delete state.lockedInByParticipant[participantId];

  for (const [key, record] of Object.entries(state.vetoes)) {
    if (record.targetParticipantId === participantId) {
      delete state.vetoes[key];
      continue;
    }
    let changed = false;
    if (record.flaggedBy.includes(participantId)) {
      record.flaggedBy = record.flaggedBy.filter((id) => id !== participantId);
      changed = true;
    }
    if (record.votes[participantId] !== undefined) {
      const votes = { ...record.votes };
      delete votes[participantId];
      record.votes = votes;
      changed = true;
    }
    if (
      changed &&
      record.flaggedBy.length === 0 &&
      Object.keys(record.votes).length === 0 &&
      record.gmOverride === "none"
    ) {
      delete state.vetoes[key];
    }
  }
}

export function handleParticipantChange(
  ctx: GameContext,
  state: NpatState,
  event: ParticipantEvent,
): TransitionResult<NpatState> {
  void ctx;
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const entry = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((p) => p.id === entry.id);
      const prev = existingIndex >= 0 ? next.roster[existingIndex] : undefined;
      if (existingIndex >= 0) {
        if (next.phase === "final_podium" && prev) {
          entry.competing = prev.competing;
        }
        next.roster[existingIndex] = entry;
      } else {
        if (next.phase === "final_podium") entry.competing = false;
        next.roster.push(entry);
        if (entry.competing) {
          next.participantScores[entry.id] = next.participantScores[entry.id] ?? 0;
        }
      }
      const effects: GameEffect[] = [];
      if (prev?.competing && !entry.competing) {
        if (state.phase !== "review" && state.phase !== "round_scores") {
          cleanupParticipantFromRound(next, entry.id);
        }
      }
      maybeAutoAdvanceWriting(next, effects);
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "reconnected":
    case "disconnected": {
      const next = cloneState(state);
      const entry = next.roster.find((p) => p.id === event.participantId);
      if (!entry) return { state: next };
      entry.connected = event.type === "reconnected";
      const effects: GameEffect[] = [];
      // A momentary socket drop (reload, Wi-Fi blip) must not force writing into
      // review — let the writing timer keep running so the player can reconnect.
      if (event.type === "reconnected") maybeAutoAdvanceWriting(next, effects);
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
        next.phase === "final_podium" &&
        desiredCompeting &&
        !wasCompeting &&
        !hasPlayedNpatMatch(state, entry.id)
          ? false
          : desiredCompeting;
      const effects: GameEffect[] = [];

      if (wasCompeting && !entry.competing) {
        // Writing can still drop a draft and auto-advance, but once review has
        // begun the answers and Cap! flags/votes are already cast — keep them.
        if (state.phase !== "review" && state.phase !== "round_scores") {
          cleanupParticipantFromRound(next, entry.id);
        }
        maybeAutoAdvanceWriting(next, effects);
      } else if (!wasCompeting && entry.competing) {
        if (next.phase !== "final_podium") {
          next.participantScores[entry.id] = next.participantScores[entry.id] ?? 0;
        }
        maybeAutoAdvanceWriting(next, effects);
      }
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      const next = cloneState(state);
      const participantId = event.participantId;
      next.roster = next.roster.filter((p) => p.id !== participantId);
      cleanupParticipantFromRound(next, participantId);
      next.lastRoundScores = next.lastRoundScores.filter(
        (row) => row.participantId !== participantId,
      );
      delete next.participantScores[participantId];
      delete next.previousRanks[participantId];
      delete next.participantLastDeltas[participantId];
      delete next.uniqueAnswersByParticipant[participantId];
      delete next.duplicateAnswersByParticipant[participantId];
      delete next.capCallsByParticipant[participantId];

      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }

      const effects: GameEffect[] = [];
      maybeAutoAdvanceWriting(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret isolation)                                       */
/* -------------------------------------------------------------------------- */

function buildStandings(state: NpatState): NpatStandingView[] {
  const competitors = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const ranked = rankScoreEntries(
    competitors.map((p) => ({ id: p.id, score: state.participantScores[p.id] ?? 0 })),
    state.previousRanks,
  );
  const rows: NpatStandingView[] = [];
  for (const row of ranked) {
    const entry = findRosterEntry(state, row.id);
    if (!entry) continue;
    rows.push({
      participantId: entry.id,
      nickname: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: row.score,
      lastDelta: state.participantLastDeltas[entry.id] ?? 0,
      rank: row.rank,
      ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
      connected: entry.connected,
      submitted: state.submittedByParticipant[entry.id] === true,
      lockedIn: state.lockedInByParticipant[entry.id] === true,
      isCompeting: entry.competing,
    });
  }
  return rows;
}

function buildReviewBoard(state: NpatState): NpatReviewBoardView {
  const evaluation = evaluateRound(state);
  return {
    letter: evaluation.letter,
    categories: evaluation.categories.map((category) => ({
      categoryId: category.categoryId,
      label: category.label,
      answers: category.answers.map((answer) => ({
        ...answer,
        flaggedBy: [...answer.flaggedBy],
        flaggedByNames: [...answer.flaggedByNames],
        votes: answer.votes.map((vote) => ({ ...vote })),
      })),
    })),
  };
}

function buildVetoCases(board: NpatReviewBoardView): NpatVetoCaseView[] {
  const cases: NpatVetoCaseView[] = [];
  for (const category of board.categories) {
    for (const answer of category.answers) {
      const hasVetoActivity =
        answer.flaggedBy.length > 0 ||
        answer.votes.length > 0 ||
        answer.gmOverride !== "none";
      if (!hasVetoActivity) continue;
      cases.push({
        targetParticipantId: answer.participantId,
        targetNickname: answer.nickname,
        categoryId: category.categoryId,
        categoryLabel: category.label,
        answer: answer.raw,
        flaggedBy: [...answer.flaggedBy],
        flaggedByNames: [...answer.flaggedByNames],
        strikes: answer.strikes,
        keeps: answer.keeps,
        votes: answer.votes.map((vote) => ({ ...vote })),
        struck: answer.struck,
        vetoStruck: answer.vetoStruck,
        gmStruck: answer.gmStruck,
        gmOverride: answer.gmOverride,
      });
    }
  }
  return cases;
}

export function projectState(state: NpatState, viewer: StateViewer): NpatView {
  const isParticipant = viewer.kind === "participant";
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
  const myConnected = viewerEntry?.connected ?? false;
  const myLockedIn =
    isParticipant &&
    isCompeting &&
    state.lockedInByParticipant[viewer.participantId] === true;

  const competitors = state.roster.filter((p) => p.competing);
  const connectedCompetitors = competitors.filter((p) => p.connected);
  const submittedIds = competitors
    .filter((p) => state.submittedByParticipant[p.id] === true)
    .map((p) => p.id);
  const lockedInIds = competitors
    .filter((p) => state.lockedInByParticipant[p.id] === true)
    .map((p) => p.id);
  const connectedCompetitorIds = connectedCompetitors.map((p) => p.id);
  const allLockedIn =
    connectedCompetitors.length > 0 &&
    connectedCompetitors.every((p) => state.lockedInByParticipant[p.id] === true);

  const activeRoundPhase =
    state.phase === "letter_spin" ||
    state.phase === "writing" ||
    state.phase === "review" ||
    state.phase === "round_scores";

  let myAnswers: Record<string, string> | null = null;
  if (isParticipant && isCompeting && activeRoundPhase) {
    myAnswers = { ...(state.answersByParticipant[viewer.participantId] ?? {}) };
  }

  const reviewBoard =
    state.phase === "review" || state.phase === "round_scores"
      ? buildReviewBoard(state)
      : null;
  const vetoCases = reviewBoard ? buildVetoCases(reviewBoard) : [];

  const moderatorAnswers: NpatModeratorAnswerRow[] | null = moderating
    ? competitors.map((p) => ({
        participantId: p.id,
        nickname: p.nickname,
        avatarColor: p.avatarColor,
        avatarIcon: p.avatarIcon,
        connected: p.connected,
        submitted: state.submittedByParticipant[p.id] === true,
        lockedIn: state.lockedInByParticipant[p.id] === true,
        answers: activeRoundPhase ? { ...(state.answersByParticipant[p.id] ?? {}) } : {},
      }))
    : null;

  const roundScores: NpatRoundScoreView[] =
    state.phase === "round_scores"
      ? state.lastRoundScores.map((row) => ({ ...row }))
      : [];

  const podium: NpatPodiumView | null =
    state.phase === "final_podium" && state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
          entries: state.podium.entries.map((e) => ({ ...e })),
        }
      : null;

  const timerActive = activeTimerIdForPhase(state.phase) !== null;
  const canWrite =
    state.phase === "writing" && isCompeting && myConnected && !myLockedIn && !state.paused;
  const canFlag =
    state.phase === "review" &&
    state.config.allowGroupVeto &&
    isCompeting &&
    myConnected &&
    !state.paused;

  return {
    phase: state.phase,
    config: { ...state.config },
    packId: state.packId,
    packTitle: state.packTitle,
    packCategory: state.packCategory,
    categories: state.categories.map((category) => ({ ...category })),
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    paused: state.paused,
    roundLetter:
      state.phase === "intro" || state.phase === "final_podium"
        ? null
        : state.currentLetter,
    isCompeting,
    isModerating: moderating,
    canActAsGm: anyGm,
    myParticipantId: isParticipant ? viewer.participantId : null,
    myAnswers,
    myLockedIn,
    submittedIds,
    lockedInIds,
    submittedCount: submittedIds.length,
    lockedInCount: lockedInIds.length,
    connectedCompetitorIds,
    connectedCompetitorCount: connectedCompetitorIds.length,
    allLockedIn,
    canWrite,
    canLockIn: canWrite,
    canFlag,
    canVoteVeto: canFlag,
    canToggleStrike:
      state.phase === "review" &&
      (moderating || (anyGm && !state.config.allowGroupVeto)),
    canAdvancePhase: anyGm && state.phase !== "final_podium",
    canPauseTimer: anyGm && timerActive && !state.paused,
    canResumeTimer: anyGm && timerActive && state.paused,
    canEndGame: anyGm && state.phase !== "final_podium",
    answerMaxLength: NPAT_ANSWER_MAX_LENGTH,
    reviewBoard,
    vetoCases,
    moderatorAnswers,
    standings: buildStandings(state),
    roundScores,
    podium,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: NpatState): LeaderboardSnapshot {
  const competitors = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const ranked = rankScoreEntries(
    competitors.map((p) => ({
      id: p.id,
      label: p.nickname,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
      score: state.participantScores[p.id] ?? 0,
      delta: state.participantLastDeltas[p.id] ?? 0,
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

  const subtitle =
    state.packTitle.length > 0
      ? `${state.packTitle} · Round ${state.roundIndex + 1} of ${state.totalRounds}`
      : undefined;

  return {
    title: "NPAT Standings",
    ...(subtitle ? { subtitle } : {}),
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: NpatState): boolean {
  return state.phase === "final_podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const npatServerModule: ServerGameModule<
  NpatConfig,
  NpatState,
  NpatAction,
  NpatView
> = defineServerGameModule({
  manifest: NPAT_MANIFEST,
  configSchema: NpatConfigSchema as unknown as z.ZodType<NpatConfig>,
  defaultConfig: DEFAULT_NPAT_CONFIG,
  actionSchema: NpatActionSchema,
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
