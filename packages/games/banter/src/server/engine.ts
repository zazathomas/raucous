import type {
  AvatarColorId,
  AvatarIconId,
  BanterPrompt,
  BanterRoundType,
  ContentPackFull,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import { BanterPromptSchema, DEFAULT_AVATAR_ICON_ID } from "@raucous/shared";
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
  BANTER_BLANK_ANSWER_PLACEHOLDER,
  BANTER_GAME_ID,
  BANTER_KNOCKOUT_BONUS,
  BANTER_MANIFEST,
  BANTER_MAX_ANSWER_LENGTH,
  BANTER_MIN_KNOCKOUT_VOTES,
  BANTER_VOTING_TIMER_ID,
  BANTER_WRITING_TIMER_ID,
  BanterActionSchema,
  BanterConfigSchema,
  DEFAULT_BANTER_CONFIG,
  banterMultiplierFor,
  banterPerVotePoints,
  banterResolveMatchupKind,
  banterRoundTypeFor,
} from "../shared/index.js";
import type {
  BanterAction,
  BanterAnonymousCaption,
  BanterCaptionResult,
  BanterConfig,
  BanterMatchupKind,
  BanterMatchupResultPublic,
  BanterModeratorCaptionVote,
  BanterModeratorMatchupView,
  BanterModeratorVotingTally,
  BanterMyPrompt,
  BanterPhase,
  BanterPodiumHighlight,
  BanterPodiumView,
  BanterPromptPublic,
  BanterRoundSummaryView,
  BanterScoreRow,
  BanterView,
  BanterVotingView,
  BanterWritingProgress,
} from "../shared/index.js";
import { BANTER_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Timer identifiers                                                          */
/* -------------------------------------------------------------------------- */

export { BANTER_VOTING_TIMER_ID, BANTER_WRITING_TIMER_ID };

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface BanterRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
}

export interface BanterPromptInternal {
  id: string;
  prompt: string;
  category: string;
  roundType: BanterRoundType;
  packId: string;
  packTitle: string;
}

export interface BanterDeckState {
  packId: string;
  packTitle: string;
  roundType: BanterRoundType;
  deck: BanterPromptInternal[];
  discard: BanterPromptInternal[];
}

/** A stable, opaque caption slot. `captionId` must never equal a participant id. */
export interface BanterCaptionSlot {
  captionId: string;
  authorId: string;
}

export interface BanterCaptionAwardInternal {
  captionId: string;
  authorId: string;
  authorName: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  text: string;
  isBlank: boolean;
  voteCount: number;
  votePercent: number;
  votePoints: number;
  knockoutBonus: number;
  pointsAwarded: number;
  isWinner: boolean;
  isCleanSweep: boolean;
}

export interface BanterMatchupRevealInternal {
  totalVotes: number;
  cleanSweep: boolean;
  winnerAuthorIds: string[];
  entries: BanterCaptionAwardInternal[];
}

export interface BanterMatchupInternal {
  id: string;
  index: number;
  kind: BanterMatchupKind;
  prompt: BanterPromptInternal;
  authorIds: string[];
  captionSlots: BanterCaptionSlot[];
  /** authorId -> submitted caption (missing means no submission). */
  captions: Record<string, string>;
  /** voterId -> captionId. */
  votes: Record<string, string>;
  /** Null while writing or voting; set when voting closes. */
  reveal: BanterMatchupRevealInternal | null;
}

export interface BanterPodiumInternal {
  winnerLabel: string;
  winnerNames: string[];
  summary: string;
  highlights: BanterPodiumHighlight[];
}

export interface BanterState {
  phase: BanterPhase;
  config: BanterConfig;
  packTitles: string[];
  decks: BanterDeckState[];
  deckCursor: number;
  roster: BanterRosterEntry[];
  roundIndex: number;
  totalRounds: number;
  roundType: BanterRoundType;
  matchupMode: BanterMatchupKind;
  matchups: BanterMatchupInternal[];
  /** Index into `matchups` for the matchup being voted/revealed; -1 otherwise. */
  currentMatchupIndex: number;
  paused: boolean;
  participantScores: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  roundStartScores: Record<string, number>;
  previousRanks: Record<string, number>;
  knockoutTotal: number;
  knockoutsByParticipant: Record<string, number>;
  bestCaptionVotes: number;
  bestCaptionAuthorId: string | null;
  bestCaptionText: string | null;
  matchupsPlayed: number;
  podium: BanterPodiumInternal | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: BanterConfig): BanterConfig {
  const parsed = BanterConfigSchema.safeParse(input);
  if (parsed.success) {
    return {
      ...parsed.data,
      packIds: [...parsed.data.packIds],
    };
  }
  return {
    ...DEFAULT_BANTER_CONFIG,
    packIds: [...DEFAULT_BANTER_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): BanterRosterEntry {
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

function findRosterEntry(state: BanterState, id: string): BanterRosterEntry | undefined {
  return state.roster.find((p) => p.id === id);
}

/**
 * Players eligible for standings: active competitors plus still-in-room players
 * who already scored before switching to moderating (R3-02).
 */
function getScoredRoster(state: BanterState): BanterRosterEntry[] {
  return state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
}

function isNonBlankCaption(text: string | undefined): boolean {
  return (text ?? "").trim().length > 0;
}

/** Caption slots that actually carry a submitted punchline. */
function nonBlankCaptionSlots(matchup: BanterMatchupInternal): BanterCaptionSlot[] {
  return matchup.captionSlots.filter((slot) => isNonBlankCaption(matchup.captions[slot.authorId]));
}

/** True when the participant has at least one legal (non-own, non-blank) caption to vote for. */
function hasLegalCaptionToVote(matchup: BanterMatchupInternal, participantId: string): boolean {
  return matchup.captionSlots.some(
    (slot) =>
      slot.authorId !== participantId && isNonBlankCaption(matchup.captions[slot.authorId]),
  );
}

/** A duel where nobody submitted a caption can never produce a vote — skip it entirely. */
function isUnplayableDuel(matchup: BanterMatchupInternal): boolean {
  return matchup.kind === "duel" && nonBlankCaptionSlots(matchup).length === 0;
}

function cloneMatchup(matchup: BanterMatchupInternal): BanterMatchupInternal {
  return {
    ...matchup,
    prompt: { ...matchup.prompt },
    authorIds: [...matchup.authorIds],
    captionSlots: matchup.captionSlots.map((slot) => ({ ...slot })),
    captions: { ...matchup.captions },
    votes: { ...matchup.votes },
    reveal: matchup.reveal
      ? {
          ...matchup.reveal,
          winnerAuthorIds: [...matchup.reveal.winnerAuthorIds],
          entries: matchup.reveal.entries.map((entry) => ({ ...entry })),
        }
      : null,
  };
}

function cloneState(state: BanterState): BanterState {
  return {
    ...state,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    decks: state.decks.map((deck) => ({
      ...deck,
      deck: deck.deck.map((prompt) => ({ ...prompt })),
      discard: deck.discard.map((prompt) => ({ ...prompt })),
    })),
    roster: state.roster.map((p) => ({ ...p })),
    matchups: state.matchups.map(cloneMatchup),
    participantScores: { ...state.participantScores },
    participantLastDeltas: { ...state.participantLastDeltas },
    roundStartScores: { ...state.roundStartScores },
    previousRanks: { ...state.previousRanks },
    knockoutsByParticipant: { ...state.knockoutsByParticipant },
    podium: state.podium
      ? {
          ...state.podium,
          winnerNames: [...state.podium.winnerNames],
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Prompt packs & decks                                                       */
/* -------------------------------------------------------------------------- */

interface LoadedPackPrompts {
  packId: string;
  title: string;
  category: string;
  prompts: BanterPromptInternal[];
}

function loadDecks(
  ctx: GameContext,
  config: BanterConfig,
): { decks: BanterDeckState[]; packTitles: string[] } {
  const loaded: LoadedPackPrompts[] = [];
  const seenIds = new Set<string>();
  const seenText = new Set<string>();
  const titles: string[] = [];

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== BANTER_GAME_ID) return false;
    const prompts: BanterPromptInternal[] = [];
    for (const raw of pack.items) {
      const parsed = BanterPromptSchema.safeParse(raw as BanterPrompt);
      if (!parsed.success) continue;
      const item = parsed.data;
      const text = item.prompt.trim();
      if (text.length === 0) continue;
      const textKey = text.toLowerCase();
      if (seenIds.has(item.id) || seenText.has(textKey)) continue;
      seenIds.add(item.id);
      seenText.add(textKey);
      prompts.push({
        id: item.id,
        prompt: text,
        category: item.category,
        roundType: item.roundType,
        packId: pack.id,
        packTitle: pack.title,
      });
    }
    if (prompts.length === 0) return false;
    loaded.push({ packId: pack.id, title: pack.title, category: pack.category ?? "", prompts });
    if (!titles.includes(pack.title)) titles.push(pack.title);
    return true;
  };

  for (const packId of config.packIds) {
    addPack(ctx.packs.getPack(packId));
  }

  if (loaded.length === 0) {
    for (const meta of ctx.packs.listPacks(BANTER_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (loaded.length === 0) {
    for (const packId of config.packIds) {
      const builtin = BANTER_BUILTIN_PACKS.find((p) => p.id === packId);
      if (builtin && addPack(builtin)) break;
    }
  }

  if (loaded.length === 0) {
    addPack(BANTER_BUILTIN_PACKS[0]);
  }

  const hasRoundType = (roundType: BanterRoundType): boolean =>
    loaded.some((pack) => pack.prompts.some((prompt) => prompt.roundType === roundType));

  // Every game needs both standard prompts and at least one finale prompt. If the
  // host deselected a pack that supplied one round type, complete it from the
  // same edition/category first (e.g. Global Party Captions <-> Global Grand
  // Finale), never silently injecting another edition's prompts.
  if (!hasRoundType("standard") || !hasRoundType("final")) {
    const loadedIds = () => new Set(loaded.map((pack) => pack.packId));
    const loadedCategories = () => new Set(loaded.map((pack) => pack.category).filter(Boolean));
    for (const neededType of ["standard", "final"] as const) {
      if (hasRoundType(neededType)) continue;
      const taken = loadedIds();
      const categories = loadedCategories();
      const candidates = [...BANTER_BUILTIN_PACKS].filter(
        (pack) =>
          !taken.has(pack.id) &&
          pack.items.some((item) => item.roundType === neededType),
      );
      const sameCategory = candidates.filter((pack) => categories.has(pack.category));
      const rest = candidates.filter((pack) => !sameCategory.includes(pack));
      for (const candidate of [...sameCategory, ...rest]) {
        if (addPack(candidate)) break;
      }
    }
  }

  const decks: BanterDeckState[] = [];
  for (const pack of loaded) {
    for (const roundType of ["standard", "final"] as const) {
      const items = pack.prompts.filter((prompt) => prompt.roundType === roundType);
      if (items.length === 0) continue;
      decks.push({
        packId: pack.packId,
        packTitle: pack.title,
        roundType,
        deck: shuffleArray(items, ctx.random),
        discard: [],
      });
    }
  }

  return { decks, packTitles: titles };
}

function fallbackPrompt(roundType: BanterRoundType): BanterPromptInternal {
  return {
    id: "banter-fallback",
    prompt:
      roundType === "final"
        ? "For the grand finale: the one thing everyone will remember from tonight is ______."
        : "The most chaotic thing that always happens at a party is ______.",
    category: "Banter",
    roundType,
    packId: "banter-fallback",
    packTitle: "Banter Battle",
  };
}

/** Draws the next prompt of the requested round type, round-robin across packs. */
function drawPrompt(
  state: BanterState,
  ctx: GameContext,
  roundType: BanterRoundType,
): BanterPromptInternal {
  const matching: number[] = [];
  for (let i = 0; i < state.decks.length; i += 1) {
    const deck = state.decks[i];
    if (deck && deck.roundType === roundType) matching.push(i);
  }
  if (matching.length === 0) return fallbackPrompt(roundType);

  const refill = (deck: BanterDeckState): void => {
    if (deck.deck.length === 0 && deck.discard.length > 0) {
      deck.deck = shuffleArray(deck.discard, ctx.random);
      deck.discard = [];
    }
  };

  const count = matching.length;
  let chosenIndex = -1;
  for (let offset = 0; offset < count; offset += 1) {
    const pos = (((state.deckCursor % count) + offset) % count + count) % count;
    const deckIndex = matching[pos];
    if (deckIndex === undefined) continue;
    const deck = state.decks[deckIndex];
    if (!deck) continue;
    refill(deck);
    if (deck.deck.length > 0) {
      chosenIndex = deckIndex;
      state.deckCursor = (pos + 1) % count;
      break;
    }
  }

  if (chosenIndex === -1) {
    for (const deckIndex of matching) {
      const deck = state.decks[deckIndex];
      if (!deck) continue;
      if (deck.discard.length > 0) {
        deck.deck = shuffleArray([...deck.deck, ...deck.discard], ctx.random);
        deck.discard = [];
      }
    }
    for (let offset = 0; offset < count; offset += 1) {
      const pos = (((state.deckCursor % count) + offset) % count + count) % count;
      const deckIndex = matching[pos];
      if (deckIndex === undefined) continue;
      const deck = state.decks[deckIndex];
      if (deck && deck.deck.length > 0) {
        chosenIndex = deckIndex;
        state.deckCursor = (pos + 1) % count;
        break;
      }
    }
  }

  if (chosenIndex === -1) return fallbackPrompt(roundType);

  const deck = state.decks[chosenIndex];
  if (!deck) return fallbackPrompt(roundType);
  const prompt = deck.deck.shift();
  if (!prompt) return fallbackPrompt(roundType);
  deck.discard.push({ ...prompt });
  return { ...prompt };
}

/* -------------------------------------------------------------------------- */
/* Pairing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Splits competing players into balanced clashes. Even counts produce 1v1
 * duels; an odd count attaches the leftover player to the last clash as a
 * clean 3-way so nobody sits idle.
 */
export function buildDuelGroups(
  playerIds: readonly string[],
  random: () => number = Math.random,
): string[][] {
  const shuffled = shuffleArray(playerIds, random);
  const groups: string[][] = [];
  let cursor = 0;
  while (cursor + 1 < shuffled.length) {
    const first = shuffled[cursor];
    const second = shuffled[cursor + 1];
    if (first !== undefined && second !== undefined) groups.push([first, second]);
    cursor += 2;
  }
  if (cursor < shuffled.length) {
    const leftover = shuffled[cursor];
    if (leftover !== undefined) {
      const last = groups[groups.length - 1];
      if (last) last.push(leftover);
      else groups.push([leftover]);
    }
  }
  return groups;
}

/* -------------------------------------------------------------------------- */
/* Scoring helpers                                                            */
/* -------------------------------------------------------------------------- */

function computeRanks(state: BanterState): Record<string, number> {
  const entries = getScoredRoster(state).map((p) => ({
    id: p.id,
    score: state.participantScores[p.id] ?? 0,
  }));
  const ranked = rankScoreEntries(entries);
  const ranks: Record<string, number> = {};
  for (const row of ranked) ranks[row.id] = row.rank;
  return ranks;
}

function resetRoundBookkeeping(state: BanterState): void {
  state.roundStartScores = { ...state.participantScores };
  state.participantLastDeltas = {};
}

function setMatchupMode(state: BanterState): void {
  const competingCount = state.roster.filter((p) => p.competing).length;
  state.matchupMode = banterResolveMatchupKind(
    state.config.matchupMode,
    competingCount,
    state.roundType,
  );
}

/* -------------------------------------------------------------------------- */
/* Voting eligibility                                                         */
/* -------------------------------------------------------------------------- */

/**
 * In All-In clashes every connected competing player votes (just never for
 * their own punchline). In duels the authors watch live and every other
 * connected competing player votes. Anyone with zero legal non-own, non-blank
 * captions to pick is never an eligible voter — a lone author can't stall the
 * room's vote, and an All-In with one caption auto-advances once the rest vote.
 */
function getEligibleVoters(state: BanterState, matchup: BanterMatchupInternal): BanterRosterEntry[] {
  const roundParticipants = assignedAuthorIds(state);
  const connectedCompeting = state.roster.filter(
    (p) => p.competing && p.connected && roundParticipants.has(p.id),
  );
  const base =
    matchup.kind === "all_in"
      ? connectedCompeting
      : connectedCompeting.filter((p) => !matchup.authorIds.includes(p.id));
  // All-blank matchups have zero legal captions, so nobody is eligible:
  // enterVotingMatchup sees an empty eligible list and finalizes immediately
  // instead of parking the room on a dead voting timer.
  return base.filter((p) => hasLegalCaptionToVote(matchup, p.id));
}

function allEligibleVotersVoted(state: BanterState, matchup: BanterMatchupInternal): boolean {
  const eligible = getEligibleVoters(state, matchup);
  return eligible.every((entry) => matchup.votes[entry.id] !== undefined);
}

function assignedAuthorIds(state: BanterState): Set<string> {
  const ids = new Set<string>();
  for (const matchup of state.matchups) {
    for (const authorId of matchup.authorIds) ids.add(authorId);
  }
  return ids;
}

function allConnectedWritersSubmitted(state: BanterState): boolean {
  const assigned = assignedAuthorIds(state);
  if (assigned.size === 0) return false;
  const connectedWriters = state.roster.filter(
    (p) => p.competing && p.connected && assigned.has(p.id),
  );
  if (connectedWriters.length === 0) return false;
  return connectedWriters.every((writer) => {
    const matchup = state.matchups.find((m) => m.authorIds.includes(writer.id));
    return matchup !== undefined && isNonBlankCaption(matchup.captions[writer.id]);
  });
}

/* -------------------------------------------------------------------------- */
/* Phase transitions                                                          */
/* -------------------------------------------------------------------------- */

function beginRound(
  state: BanterState,
  roundIndex: number,
  phase: "intro" | "writing",
): void {
  state.roundIndex = roundIndex;
  state.roundType = banterRoundTypeFor(roundIndex, state.totalRounds);
  state.phase = phase;
  state.paused = false;
  state.matchups = [];
  state.currentMatchupIndex = -1;
  resetRoundBookkeeping(state);
  // Round 1 starts with no prior ranks so nobody shows a phantom rank arrow.
  state.previousRanks = roundIndex > 0 ? computeRanks(state) : {};
  setMatchupMode(state);
}

function startWriting(state: BanterState, ctx: GameContext, effects: GameEffect[]): void {
  const competingIds = state.roster.filter((p) => p.competing).map((p) => p.id);
  if (competingIds.length === 0) {
    // Nobody can write a caption — skip the dead writing timer and close the game.
    state.matchups = [];
    state.currentMatchupIndex = -1;
    enterPodium(state, ctx, effects);
    return;
  }

  state.phase = "writing";
  state.paused = false;
  state.currentMatchupIndex = -1;

  state.matchupMode = banterResolveMatchupKind(
    state.config.matchupMode,
    competingIds.length,
    state.roundType,
  );

  let groups: string[][];
  if (state.matchupMode === "duel") {
    groups = buildDuelGroups(competingIds, ctx.random);
  } else {
    groups = competingIds.length > 0 ? [competingIds] : [];
  }

  const matchups: BanterMatchupInternal[] = [];
  for (let i = 0; i < groups.length; i += 1) {
    const authorIds = groups[i];
    if (!authorIds || authorIds.length === 0) continue;
    const prompt = drawPrompt(state, ctx, state.roundType);
    const matchupId = `r${state.roundIndex + 1}-m${i + 1}`;
    const shuffledAuthors = shuffleArray(authorIds, ctx.random);
    matchups.push({
      id: matchupId,
      index: matchups.length,
      kind: state.matchupMode,
      prompt,
      authorIds: [...authorIds],
      captionSlots: shuffledAuthors.map((authorId, slotIndex) => ({
        captionId: `${matchupId}-cap-${slotIndex + 1}`,
        authorId,
      })),
      captions: {},
      votes: {},
      reveal: null,
    });
  }
  state.matchups = matchups;

  const durationMs = state.config.writeSeconds * 1000;
  effects.push({ type: "clear_all_timers" });
  effects.push({
    type: "schedule_timer",
    timerId: BANTER_WRITING_TIMER_ID,
    durationMs,
    label: "Writing timer",
  });
  effects.push({ type: "cue_sound", cue: "turn_start", audience: "all" });
}

function closeWriting(state: BanterState, effects: GameEffect[]): void {
  effects.push({ type: "clear_timer", timerId: BANTER_WRITING_TIMER_ID });
  const firstIndex = state.matchups.findIndex((m) => m.authorIds.length > 0);
  if (firstIndex === -1) {
    enterRoundScores(state, effects);
    return;
  }
  enterVotingMatchup(state, firstIndex, effects);
}

function findPlayableMatchupIndex(state: BanterState, fromIndex: number): number {
  for (let i = fromIndex; i < state.matchups.length; i += 1) {
    const matchup = state.matchups[i];
    if (!matchup) continue;
    if (matchup.reveal !== null) continue;
    if (matchup.authorIds.length === 0) continue;
    if (matchup.captionSlots.length === 0) continue;
    // A zero-caption duel has nothing to vote on: skip the dead voting timer.
    if (isUnplayableDuel(matchup)) continue;
    return i;
  }
  return -1;
}

function skipVoidedActiveMatchup(
  state: BanterState,
  effects: GameEffect[],
  message = "That clash was voided — everyone left. Moving on!",
): void {
  const current = state.matchups[state.currentMatchupIndex];
  if (current) {
    current.votes = {};
  }
  effects.push({
    type: "toast",
    message,
    level: "info",
    audience: "all",
  });
  const nextIndex = findPlayableMatchupIndex(state, state.currentMatchupIndex + 1);
  if (nextIndex !== -1) {
    enterVotingMatchup(state, nextIndex, effects);
    return;
  }
  enterRoundScores(state, effects);
}

function enterVotingMatchup(
  state: BanterState,
  matchupIndex: number,
  effects: GameEffect[],
): void {
  const idx = findPlayableMatchupIndex(state, matchupIndex);
  if (idx === -1) {
    enterRoundScores(state, effects);
    return;
  }
  const matchup = state.matchups[idx];
  if (!matchup) {
    enterRoundScores(state, effects);
    return;
  }

  state.phase = "voting";
  state.currentMatchupIndex = idx;
  state.paused = false;
  matchup.votes = {};

  const eligible = getEligibleVoters(state, matchup);
  if (eligible.length === 0) {
    // Nobody can vote (everyone else left or disconnected) — go straight to the reveal.
    finalizeCurrentMatchup(state, effects);
    return;
  }

  effects.push({ type: "clear_all_timers" });
  effects.push({
    type: "schedule_timer",
    timerId: BANTER_VOTING_TIMER_ID,
    durationMs: state.config.voteSeconds * 1000,
    label: "Voting timer",
  });
  effects.push({ type: "cue_sound", cue: "turn_start", audience: "all" });
}

function finalizeCurrentMatchup(state: BanterState, effects: GameEffect[]): void {
  const matchup = state.matchups[state.currentMatchupIndex];
  if (!matchup) {
    enterRoundScores(state, effects);
    return;
  }
  if (matchup.captionSlots.length === 0) {
    // Every duelist was kicked/left before a single vote: don't publish an empty
    // reveal board or count the dead clash as played.
    skipVoidedActiveMatchup(state, effects);
    return;
  }

  const perVote = banterPerVotePoints(state.roundType);
  const counts = new Map<string, number>();
  const slotByCaptionId = new Map<string, BanterCaptionSlot>();
  for (const slot of matchup.captionSlots) {
    counts.set(slot.captionId, 0);
    slotByCaptionId.set(slot.captionId, slot);
  }

  for (const [voterId, captionId] of Object.entries(matchup.votes)) {
    const slot = slotByCaptionId.get(captionId);
    if (!slot) continue;
    if (!isNonBlankCaption(matchup.captions[slot.authorId])) continue;
    if (findRosterEntry(state, voterId) === undefined) continue;
    counts.set(captionId, (counts.get(captionId) ?? 0) + 1);
  }

  let totalVotes = 0;
  for (const count of counts.values()) totalVotes += count;

  let maxVotes = 0;
  let sweepCaptionId: string | null = null;
  const nonBlankSlots = nonBlankCaptionSlots(matchup);
  // A clean sweep needs a real head-to-head: a lone caption beating an empty
  // slot earns normal vote points but never the +250 knockout bonus.
  const canSweep = nonBlankSlots.length >= 2 && totalVotes >= BANTER_MIN_KNOCKOUT_VOTES;
  for (const slot of matchup.captionSlots) {
    if (!isNonBlankCaption(matchup.captions[slot.authorId])) continue;
    const voteCount = counts.get(slot.captionId) ?? 0;
    if (voteCount > maxVotes) maxVotes = voteCount;
    if (canSweep && voteCount === totalVotes) {
      sweepCaptionId = slot.captionId;
    }
  }

  const entries: BanterCaptionAwardInternal[] = matchup.captionSlots.map((slot) => {
    const rosterEntry = findRosterEntry(state, slot.authorId);
    const text = (matchup.captions[slot.authorId] ?? "").trim();
    const isBlank = text.length === 0;
    const voteCount = isBlank ? 0 : (counts.get(slot.captionId) ?? 0);
    const votePercent = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
    const isCleanSweep = sweepCaptionId !== null && slot.captionId === sweepCaptionId;
    const votePoints = isBlank ? 0 : voteCount * perVote;
    const knockoutBonus = isCleanSweep ? BANTER_KNOCKOUT_BONUS : 0;
    const pointsAwarded = isBlank ? 0 : votePoints + knockoutBonus;
    const isWinner = !isBlank && maxVotes > 0 && voteCount === maxVotes;
    return {
      captionId: slot.captionId,
      authorId: slot.authorId,
      authorName: rosterEntry?.nickname ?? "Departed Player",
      avatarColor: rosterEntry?.avatarColor ?? "plum",
      avatarIcon: rosterEntry?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
      text,
      isBlank,
      voteCount,
      votePercent,
      votePoints,
      knockoutBonus,
      pointsAwarded,
      isWinner,
      isCleanSweep,
    };
  });

  const winnerAuthorIds = entries.filter((entry) => entry.isWinner).map((entry) => entry.authorId);

  for (const entry of entries) {
    if (entry.isBlank || entry.pointsAwarded <= 0) continue;
    state.participantScores[entry.authorId] =
      (state.participantScores[entry.authorId] ?? 0) + entry.pointsAwarded;
    state.participantLastDeltas[entry.authorId] =
      (state.participantLastDeltas[entry.authorId] ?? 0) + entry.pointsAwarded;
    if (entry.isCleanSweep) {
      state.knockoutTotal += 1;
      state.knockoutsByParticipant[entry.authorId] =
        (state.knockoutsByParticipant[entry.authorId] ?? 0) + 1;
    }
    if (entry.voteCount > state.bestCaptionVotes) {
      state.bestCaptionVotes = entry.voteCount;
      state.bestCaptionAuthorId = entry.authorId;
      state.bestCaptionText = entry.text;
    }
  }

  matchup.reveal = {
    totalVotes,
    cleanSweep: sweepCaptionId !== null,
    winnerAuthorIds,
    entries,
  };
  state.matchupsPlayed += 1;
  state.phase = "matchup_reveal";
  state.paused = false;

  effects.push({ type: "clear_all_timers" });
  effects.push({
    type: "cue_sound",
    cue: sweepCaptionId !== null ? "fanfare" : "correct",
    audience: "all",
  });
}

function advanceAfterReveal(state: BanterState, effects: GameEffect[]): void {
  const nextIndex = findPlayableMatchupIndex(state, state.currentMatchupIndex + 1);
  if (nextIndex !== -1) {
    enterVotingMatchup(state, nextIndex, effects);
    return;
  }
  enterRoundScores(state, effects);
}

function enterRoundScores(state: BanterState, effects: GameEffect[]): void {
  state.phase = "round_scores";
  state.currentMatchupIndex = -1;
  state.paused = false;
  effects.push({ type: "clear_all_timers" });
}

function advanceAfterRound(state: BanterState, ctx: GameContext, effects: GameEffect[]): void {
  if (state.roundIndex + 1 < state.totalRounds) {
    const hasCompeting = state.roster.some((p) => p.competing);
    if (!hasCompeting) {
      enterPodium(state, ctx, effects);
      return;
    }
    // Round 2+ skips the intro and drops straight into writing.
    beginRound(state, state.roundIndex + 1, "writing");
    effects.push({ type: "clear_all_timers" });
    startWriting(state, ctx, effects);
    return;
  }
  enterPodium(state, ctx, effects);
}

function joinNames(names: readonly string[]): string {
  if (names.length === 0) return "Nobody";
  if (names.length === 1) return names[0] ?? "Nobody";
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

interface BanterPodiumOutcome {
  podium: BanterPodiumInternal;
  standings: GameStandingResult[];
}

/**
 * Builds the podium view + final standings from the live roster so a player
 * kicked or demoted after the podium appears is never left crowned or named
 * as an award winner.
 */
function computePodiumOutcome(state: BanterState): BanterPodiumOutcome {
  const scoredRoster = getScoredRoster(state);
  const ranked = rankScoreEntries(
    scoredRoster.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      score: state.participantScores[p.id] ?? 0,
    })),
  );

  const standings: GameStandingResult[] = ranked.map((row) => ({
    participantId: row.id,
    rawScore: row.score,
    rank: row.rank,
  }));

  const winners = ranked.filter((row) => row.rank === 1);
  let winnerNames = winners.map((row) => row.nickname);
  const topScore = winners[0]?.score ?? 0;
  const scoreless = winnerNames.length > 0 && topScore <= 0;
  if (scoreless) winnerNames = [];
  const winnerLabel =
    scoreless
      ? "No points scored"
      : winnerNames.length === 0
        ? "No winner"
        : winnerNames.length === 1
          ? (winnerNames[0] ?? "No winner")
          : `${winnerNames.join(" & ")} tie`;
  const summary = scoreless
    ? "Nobody landed a point this game!"
    : winnerNames.length === 0
      ? "No one competed in this Banter Battle."
      : winnerNames.length === 1
        ? `${winnerNames[0]} takes the Banter crown with ${topScore} ${
            topScore === 1 ? "point" : "points"
          }!`
        : `${joinNames(winnerNames)} tied for the Banter crown at ${topScore} points!`;

  const highlights: BanterPodiumHighlight[] = [];
  if (!scoreless) {
    highlights.push({
      label: winnerNames.length > 1 ? "Joint Champions" : "Banter Champion",
      value: winnerNames.length > 0 ? `${joinNames(winnerNames)} · ${topScore} pts` : "No winner",
    });
  }

  let topKnockoutId: string | null = null;
  let topKnockouts = 0;
  for (const participant of scoredRoster) {
    const count = state.knockoutsByParticipant[participant.id] ?? 0;
    if (count > topKnockouts) {
      topKnockouts = count;
      topKnockoutId = participant.id;
    }
  }
  const knockoutName = topKnockoutId ? findRosterEntry(state, topKnockoutId)?.nickname : undefined;
  highlights.push({
    label: "Banter Knockouts",
    value:
      knockoutName !== undefined && topKnockouts > 0
        ? `${knockoutName} · ${topKnockouts} clean ${topKnockouts === 1 ? "sweep" : "sweeps"}`
        : state.knockoutTotal > 0
          ? `${state.knockoutTotal} clean ${state.knockoutTotal === 1 ? "sweep" : "sweeps"}`
          : "No clean sweeps",
  });

  const bestCaptionAuthor = state.bestCaptionAuthorId
    ? findRosterEntry(state, state.bestCaptionAuthorId)
    : undefined;
  highlights.push({
    label: "Most Voted Punchline",
    value:
      state.bestCaptionText !== null && state.bestCaptionAuthorId !== null
        ? `${bestCaptionAuthor?.nickname ?? "Someone"} · ${state.bestCaptionVotes} ${
            state.bestCaptionVotes === 1 ? "vote" : "votes"
          }`
        : "No votes cast",
  });

  highlights.push({ label: "Clashes Played", value: String(state.matchupsPlayed) });

  const podium: BanterPodiumInternal = { winnerLabel, winnerNames, summary, highlights };
  return { podium, standings };
}

/**
 * Recomputes the stored podium and highlights from the current active roster
 * when someone leaves or changes role while the podium is showing. Never
 * re-emits commit_result.
 */
/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedBanterMatch(state: BanterState, participantId: string): boolean {
  if (state.participantScores[participantId] !== undefined) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.knockoutsByParticipant[participantId] !== undefined) return true;
  if (state.bestCaptionAuthorId === participantId) return true;
  return state.matchups.some(
    (matchup) =>
      matchup.captionSlots.some((slot) => slot.authorId === participantId) ||
      matchup.captions[participantId] !== undefined,
  );
}

function refreshPodiumOutcomes(state: BanterState): BanterState {
  if (state.phase !== "final_podium") return state;
  const { podium } = computePodiumOutcome(state);
  return { ...state, podium };
}

function enterPodium(state: BanterState, ctx: GameContext, effects: GameEffect[]): void {
  void ctx;
  const { podium, standings } = computePodiumOutcome(state);
  const { summary, highlights } = podium;
  state.phase = "final_podium";
  state.podium = podium;
  state.currentMatchupIndex = -1;
  state.paused = false;

  if (!state.committed) {
    state.committed = true;
    const result: GameFinalResult = {
      gameId: BANTER_GAME_ID,
      standings,
      summary,
      highlights: highlights.map((h) => ({ ...h })),
    };
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "clear_all_timers" });
  effects.push({ type: "cue_sound", cue: "fanfare", audience: "all" });
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: BanterConfig,
): TransitionResult<BanterState> {
  const config = normalizeConfig(configInput);
  const { decks, packTitles } = loadDecks(ctx, config);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const roundType = banterRoundTypeFor(0, config.roundCount);
  const competingCount = getCompetingParticipants([...ctx.participants]).length;

  const state: BanterState = {
    phase: "intro",
    config,
    packTitles,
    decks,
    deckCursor: 0,
    roster,
    roundIndex: 0,
    totalRounds: config.roundCount,
    roundType,
    matchupMode: banterResolveMatchupKind(config.matchupMode, competingCount, roundType),
    matchups: [],
    currentMatchupIndex: -1,
    paused: false,
    participantScores: {},
    participantLastDeltas: {},
    roundStartScores: {},
    previousRanks: {},
    knockoutTotal: 0,
    knockoutsByParticipant: {},
    bestCaptionVotes: 0,
    bestCaptionAuthorId: null,
    bestCaptionText: null,
    matchupsPlayed: 0,
    podium: null,
    committed: false,
  };
  resetRoundBookkeeping(state);

  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: BanterState,
  actor: GameActor,
  action: BanterAction,
): TransitionResult<BanterState> {
  switch (action.type) {
    case "submit_caption":
      return handleSubmitCaption(state, actor, action.text);
    case "vote_caption":
      return handleVoteCaption(state, actor, action.captionId);
    case "gm_next":
      return handleGmNext(ctx, state, actor, action.expectedPhase);
    case "gm_pause_toggle":
      return handleGmPauseToggle(state, actor);
    default:
      return { state, error: "Unknown Banter Battle action." };
  }
}

function handleSubmitCaption(
  state: BanterState,
  actor: GameActor,
  rawText: string,
): TransitionResult<BanterState> {
  if (state.phase !== "writing") {
    return { state, error: "Caption writing is not open right now." };
  }
  if (state.paused) {
    return { state, error: "The round is paused." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only competing players can write captions." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before submitting a caption." };
  }
  const matchup = state.matchups.find((m) => m.authorIds.includes(actor.participantId));
  if (!matchup) {
    return {
      state,
      error: "No prompt is assigned to you this round — hang tight and vote on the punchlines!",
    };
  }

  // Strip zero-width/format characters before validation so a caption made
  // only of invisible characters is rejected and never stored (R2-6).
  const normalized = (typeof rawText === "string" ? rawText : "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length === 0) {
    return { state, error: "Write a punchline before submitting." };
  }
  if (normalized.length > BANTER_MAX_ANSWER_LENGTH) {
    return {
      state,
      error: `Captions are capped at ${BANTER_MAX_ANSWER_LENGTH} characters.`,
    };
  }

  const next = cloneState(state);
  const nextMatchup = next.matchups.find((m) => m.authorIds.includes(actor.participantId));
  if (!nextMatchup) {
    return { state, error: "You do not have a prompt this round." };
  }
  nextMatchup.captions[actor.participantId] = normalized;

  const effects: GameEffect[] = [];
  if (allConnectedWritersSubmitted(next)) {
    closeWriting(next, effects);
  }
  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleVoteCaption(
  state: BanterState,
  actor: GameActor,
  captionId: string,
): TransitionResult<BanterState> {
  if (state.phase !== "voting") {
    return { state, error: "Voting is not open right now." };
  }
  if (state.paused) {
    return { state, error: "Voting is paused." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only competing players can vote." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before voting." };
  }
  const matchup = state.matchups[state.currentMatchupIndex];
  if (!matchup) {
    return { state, error: "No matchup is open for voting." };
  }

  const eligible = getEligibleVoters(state, matchup);
  if (!eligible.some((p) => p.id === actor.participantId)) {
    return {
      state,
      error:
        matchup.kind === "duel" && matchup.authorIds.includes(actor.participantId)
          ? "You cannot vote in your own matchup."
          : "You are not eligible to vote right now.",
    };
  }
  if (matchup.votes[actor.participantId] !== undefined) {
    return { state, error: "You already voted in this matchup." };
  }

  const slot = matchup.captionSlots.find((s) => s.captionId === captionId);
  if (!slot) {
    return { state, error: "That caption is not part of this matchup." };
  }
  if (slot.authorId === actor.participantId) {
    return { state, error: "You cannot vote for your own punchline." };
  }
  if (!isNonBlankCaption(matchup.captions[slot.authorId])) {
    return { state, error: "You cannot vote for a blank caption." };
  }

  const next = cloneState(state);
  const nextMatchup = next.matchups[next.currentMatchupIndex];
  if (!nextMatchup) {
    return { state, error: "No matchup is open for voting." };
  }
  nextMatchup.votes[actor.participantId] = captionId;

  const effects: GameEffect[] = [];
  if (allEligibleVotersVoted(next, nextMatchup)) {
    finalizeCurrentMatchup(next, effects);
  }
  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleGmNext(
  ctx: GameContext,
  state: BanterState,
  actor: GameActor,
  expectedPhase?: BanterPhase,
): TransitionResult<BanterState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase === "final_podium") {
    return { state, error: "The game is already finished." };
  }
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [];

  switch (next.phase) {
    case "intro":
      startWriting(next, ctx, effects);
      return { state: next, effects };
    case "writing":
      closeWriting(next, effects);
      return { state: next, effects };
    case "voting":
      finalizeCurrentMatchup(next, effects);
      return { state: next, effects };
    case "matchup_reveal":
      advanceAfterReveal(next, effects);
      return { state: next, effects };
    case "round_scores":
      advanceAfterRound(next, ctx, effects);
      return { state: next, effects };
    default:
      return { state, error: "Unknown game phase." };
  }
}

function handleGmPauseToggle(
  state: BanterState,
  actor: GameActor,
): TransitionResult<BanterState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume timers." };
  }
  if (state.phase !== "writing" && state.phase !== "voting") {
    return { state, error: "Timers can only be paused while writing or voting." };
  }
  const next = cloneState(state);
  next.paused = !next.paused;
  const timerId =
    state.phase === "writing" ? BANTER_WRITING_TIMER_ID : BANTER_VOTING_TIMER_ID;
  if (next.paused) {
    return { state: next, effects: [{ type: "pause_timer", timerId }] };
  }
  // Resuming re-evaluates automatic phase completion immediately (e.g. a writer
  // disconnected while paused and everyone remaining has already submitted).
  const phaseBefore = next.phase;
  const effects: GameEffect[] = [];
  maybeAutoAdvanceForPhase(next, effects);
  if (next.phase === phaseBefore && !next.paused) {
    effects.unshift({ type: "resume_timer", timerId });
  }
  return { state: next, effects };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(state: BanterState, timerId: string): TransitionResult<BanterState> {
  if (timerId === BANTER_WRITING_TIMER_ID) {
    if (state.phase !== "writing" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    closeWriting(next, effects);
    return { state: next, effects };
  }
  if (timerId === BANTER_VOTING_TIMER_ID) {
    if (state.phase !== "voting" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    finalizeCurrentMatchup(next, effects);
    return { state: next, effects };
  }
  return { state };
}

function removeParticipantFromMatchups(state: BanterState, participantId: string): void {
  for (const matchup of state.matchups) {
    if (matchup.reveal) continue;
    const slot = matchup.captionSlots.find((s) => s.authorId === participantId);
    if (slot) {
      matchup.captionSlots = matchup.captionSlots.filter((s) => s.authorId !== participantId);
      matchup.authorIds = matchup.authorIds.filter((id) => id !== participantId);
      delete matchup.captions[participantId];
      for (const [voterId, captionId] of Object.entries(matchup.votes)) {
        if (captionId === slot.captionId) delete matchup.votes[voterId];
      }
    } else {
      matchup.authorIds = matchup.authorIds.filter((id) => id !== participantId);
    }
    delete matchup.votes[participantId];
  }
}

function maybeAutoAdvanceForPhase(state: BanterState, effects: GameEffect[]): void {
  // A host pause freezes the round even when players disconnect or leave.
  if (state.paused) return;
  if (state.phase === "writing") {
    if (allConnectedWritersSubmitted(state)) {
      closeWriting(state, effects);
    }
    return;
  }
  if (state.phase === "voting") {
    const matchup = state.matchups[state.currentMatchupIndex];
    if (!matchup) return;
    if (matchup.authorIds.length === 0 || matchup.captionSlots.length === 0) {
      skipVoidedActiveMatchup(state, effects);
      return;
    }
    if (isUnplayableDuel(matchup)) {
      skipVoidedActiveMatchup(
        state,
        effects,
        "Nobody dropped a punchline in that clash — moving on!",
      );
      return;
    }
    if (allEligibleVotersVoted(state, matchup)) {
      finalizeCurrentMatchup(state, effects);
    }
  }
}

export function handleParticipantChange(
  ctx: GameContext,
  state: BanterState,
  event: ParticipantEvent,
): TransitionResult<BanterState> {
  void ctx;
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const entry = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((p) => p.id === entry.id);
      if (existingIndex >= 0) {
        const previous = next.roster[existingIndex];
        if (next.phase === "final_podium" && previous) {
          entry.competing = previous.competing;
        }
        next.roster[existingIndex] = entry;
      } else {
        if (next.phase === "final_podium") entry.competing = false;
        next.roster.push(entry);
      }
      if (next.phase === "intro") setMatchupMode(next);
      if (next.phase === "final_podium") {
        return { state: refreshPodiumOutcomes(next) };
      }
      return { state: next };
    }

    case "reconnected": {
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
      if (!entry) return { state: next };
      entry.connected = true;
      if (next.phase === "intro") setMatchupMode(next);
      return { state: next };
    }

    case "disconnected": {
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
      if (!entry) return { state: next };
      entry.connected = false;
      if (next.phase === "intro") setMatchupMode(next);
      const effects: GameEffect[] = [];
      maybeAutoAdvanceForPhase(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "gm_changed": {
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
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
        !hasPlayedBanterMatch(state, entry.id)
          ? false
          : desiredCompeting;
      if (wasCompeting && !entry.competing) {
        removeParticipantFromMatchups(next, entry.id);
      }
      if (next.phase === "intro") setMatchupMode(next);
      const effects: GameEffect[] = [];
      maybeAutoAdvanceForPhase(next, effects);
      const withPodium = refreshPodiumOutcomes(next);
      return { state: withPodium, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      const next = cloneState(state);
      const participantId = event.participantId;
      next.roster = next.roster.filter((p) => p.id !== participantId);
      removeParticipantFromMatchups(next, participantId);
      if (next.phase === "intro") setMatchupMode(next);
      const effects: GameEffect[] = [];
      maybeAutoAdvanceForPhase(next, effects);
      const withPodium = refreshPodiumOutcomes(next);
      return { state: withPodium, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret isolation)                                       */
/* -------------------------------------------------------------------------- */

function projectPrompt(prompt: BanterPromptInternal): BanterPromptPublic {
  return {
    id: prompt.id,
    prompt: prompt.prompt,
    category: prompt.category,
    roundType: prompt.roundType,
  };
}

function projectCaptionResult(
  state: BanterState,
  entry: BanterCaptionAwardInternal,
  viewerId: string | null,
): BanterCaptionResult {
  void state;
  return {
    captionId: entry.captionId,
    text: entry.isBlank ? BANTER_BLANK_ANSWER_PLACEHOLDER : entry.text,
    isBlank: entry.isBlank,
    authorId: entry.authorId,
    authorName: entry.authorName,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
    voteCount: entry.voteCount,
    votePercent: entry.votePercent,
    votePoints: entry.votePoints,
    knockoutBonus: entry.knockoutBonus,
    pointsAwarded: entry.pointsAwarded,
    isWinner: entry.isWinner,
    isCleanSweep: entry.isCleanSweep,
    isOwn: viewerId !== null && entry.authorId === viewerId,
  };
}

function projectMatchupResult(
  state: BanterState,
  matchup: BanterMatchupInternal,
  viewerId: string | null,
): BanterMatchupResultPublic | null {
  const reveal = matchup.reveal;
  if (!reveal) return null;
  const entries = reveal.entries.map((entry) => projectCaptionResult(state, entry, viewerId));
  return {
    matchupIndex: matchup.index,
    kind: matchup.kind,
    prompt: projectPrompt(matchup.prompt),
    multiplier: banterMultiplierFor(state.roundType),
    perVotePoints: banterPerVotePoints(state.roundType),
    totalVotes: reveal.totalVotes,
    cleanSweep: reveal.cleanSweep,
    winnerAuthorIds: [...reveal.winnerAuthorIds],
    winnerNames: entries.filter((entry) => entry.isWinner).map((entry) => entry.authorName),
    entries,
  };
}

function projectScoreRows(state: BanterState, viewerId: string | null): BanterScoreRow[] {
  const scoredRoster = getScoredRoster(state);
  const ranked = rankScoreEntries(
    scoredRoster.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      avatarIcon: p.avatarIcon,
      score: state.participantScores[p.id] ?? 0,
    })),
    state.previousRanks,
  );
  return ranked.map((row) => ({
    participantId: row.id,
    nickname: row.nickname,
    avatarColor: row.avatarColor,
    avatarIcon: row.avatarIcon,
    score: row.score,
    roundPoints: Math.max(0, row.score - (state.roundStartScores[row.id] ?? 0)),
    delta: state.participantLastDeltas[row.id] ?? 0,
    rank: row.rank,
    ...(row.previousRank !== undefined ? { previousRank: row.previousRank } : {}),
    isMe: viewerId !== null && row.id === viewerId,
  }));
}

export function projectState(state: BanterState, viewer: StateViewer): BanterView {
  const isParticipant = viewer.kind === "participant";
  const moderating = isModeratingGm(viewer);
  const anyGm = isAnyGm(viewer);
  const viewerEntry = isParticipant ? findRosterEntry(state, viewer.participantId) : undefined;
  const isCompeting = isParticipant
    ? viewerEntry
      ? viewerEntry.competing
      : isCompetingParticipant({ isGm: viewer.isGm, gmMode: viewer.gmMode })
    : false;
  const myId = isParticipant ? viewer.participantId : null;
  const myNickname = isParticipant ? (viewerEntry?.nickname ?? null) : null;
  const roundMultiplier = banterMultiplierFor(state.roundType);

  /* ------------------------------- writing ------------------------------- */
  let writingProgress: BanterWritingProgress | null = null;
  const myPrompts: BanterMyPrompt[] = [];

  if (state.phase === "writing") {
    let assignedCount = 0;
    let submittedCount = 0;
    for (const matchup of state.matchups) {
      for (const authorId of matchup.authorIds) {
        assignedCount += 1;
        if (isNonBlankCaption(matchup.captions[authorId])) submittedCount += 1;
      }
    }
    const connectedCount = state.roster.filter((p) => p.competing && p.connected).length;

    let myAssigned = false;
    let mySubmitted = false;
    if (isParticipant && isCompeting && myId !== null) {
      for (const matchup of state.matchups) {
        if (!matchup.authorIds.includes(myId)) continue;
        const caption = matchup.captions[myId] ?? "";
        const submitted = isNonBlankCaption(caption);
        myAssigned = true;
        if (submitted) mySubmitted = true;
        myPrompts.push({
          matchupId: matchup.id,
          matchupIndex: matchup.index,
          prompt: projectPrompt(matchup.prompt),
          caption,
          submitted,
          maxLength: BANTER_MAX_ANSWER_LENGTH,
        });
      }
    }

    writingProgress = {
      submittedCount,
      assignedCount,
      connectedCount,
      myAssigned,
      mySubmitted,
    };
  }

  /* ------------------------------- voting -------------------------------- */
  let voting: BanterVotingView | null = null;
  if (state.phase === "voting") {
    const matchup = state.matchups[state.currentMatchupIndex];
    if (matchup) {
      const eligible = getEligibleVoters(state, matchup);
      const eligibleIds = eligible.map((p) => p.id);
      const votedIds = Object.keys(matchup.votes).filter((id) => eligibleIds.includes(id));
      const isAuthor = myId !== null && matchup.authorIds.includes(myId);
      const canVote =
        isParticipant &&
        isCompeting &&
        myId !== null &&
        eligibleIds.includes(myId) &&
        hasLegalCaptionToVote(matchup, myId) &&
        matchup.votes[myId] === undefined &&
        !state.paused;
      const myVoteCaptionId =
        myId !== null && eligibleIds.includes(myId) ? (matchup.votes[myId] ?? null) : null;

      const captions: BanterAnonymousCaption[] = matchup.captionSlots.map((slot) => {
        const text = (matchup.captions[slot.authorId] ?? "").trim();
        const isBlank = text.length === 0;
        return {
          captionId: slot.captionId,
          text: isBlank ? BANTER_BLANK_ANSWER_PLACEHOLDER : text,
          isBlank,
          isOwn: myId !== null && slot.authorId === myId,
        };
      });

      voting = {
        matchupIndex: matchup.index,
        matchupCount: state.matchups.length,
        kind: matchup.kind,
        prompt: projectPrompt(matchup.prompt),
        captions,
        eligibleVoterIds: moderating ? eligibleIds : [],
        eligibleVoterCount: eligibleIds.length,
        votedParticipantIds: moderating ? votedIds : [],
        votedCount: votedIds.length,
        canVote,
        myVoteCaptionId,
        isAuthor,
        multiplier: roundMultiplier,
        perVotePoints: banterPerVotePoints(state.roundType),
      };
    }
  }

  /* ---------------------------- matchup reveal --------------------------- */
  let matchupReveal: BanterMatchupResultPublic | null = null;
  if (state.phase === "matchup_reveal") {
    const matchup = state.matchups[state.currentMatchupIndex];
    if (matchup) matchupReveal = projectMatchupResult(state, matchup, myId);
  }

  /* ------------------------------ round scores --------------------------- */
  let roundSummary: BanterRoundSummaryView | null = null;
  if (state.phase === "round_scores") {
    const matchups = state.matchups
      .map((matchup) => projectMatchupResult(state, matchup, myId))
      .filter((result): result is BanterMatchupResultPublic => result !== null);
    const standings = projectScoreRows(state, myId);
    let roundTopPoints = 0;
    for (const row of standings) {
      if (row.roundPoints > roundTopPoints) roundTopPoints = row.roundPoints;
    }
    const roundTopIds =
      roundTopPoints > 0
        ? standings
            .filter((row) => row.roundPoints === roundTopPoints)
            .map((row) => row.participantId)
        : [];
    roundSummary = {
      roundNumber: state.roundIndex + 1,
      roundType: state.roundType,
      multiplier: roundMultiplier,
      matchups,
      standings,
      roundTopIds,
      roundTopPoints,
    };
  }

  /* ------------------------------- podium -------------------------------- */
  let podium: BanterPodiumView | null = null;
  if (state.phase === "final_podium" && state.podium) {
    podium = {
      winnerLabel: state.podium.winnerLabel,
      winnerNames: [...state.podium.winnerNames],
      summary: state.podium.summary,
      highlights: state.podium.highlights.map((h) => ({ ...h })),
      standings: projectScoreRows(state, myId),
    };
  }

  /* ------------------------ moderator-only live data --------------------- */
  const moderatorMatchups: BanterModeratorMatchupView[] | null =
    moderating &&
    (state.phase === "writing" ||
      state.phase === "voting" ||
      state.phase === "matchup_reveal" ||
      state.phase === "round_scores")
      ? state.matchups.map((matchup) => ({
          matchupId: matchup.id,
          matchupIndex: matchup.index,
          kind: matchup.kind,
          prompt: projectPrompt(matchup.prompt),
          authors: matchup.authorIds.map((authorId) => {
            const rosterEntry = findRosterEntry(state, authorId);
            const caption = (matchup.captions[authorId] ?? "").trim();
            return {
              participantId: authorId,
              nickname: rosterEntry?.nickname ?? "Player",
              avatarColor: rosterEntry?.avatarColor ?? "terracotta",
              avatarIcon: rosterEntry?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
              caption,
              isBlank: caption.length === 0,
            };
          }),
        }))
      : null;

  const moderatorVoting: BanterModeratorVotingTally | null =
    moderating && state.phase === "voting"
      ? (() => {
          const matchup = state.matchups[state.currentMatchupIndex];
          if (!matchup) return null;
          const captions: BanterModeratorCaptionVote[] = matchup.captionSlots.map((slot) => {
            const rosterEntry = findRosterEntry(state, slot.authorId);
            const text = (matchup.captions[slot.authorId] ?? "").trim();
            const voters: Array<{ voterId: string; voterNickname: string }> = [];
            for (const [voterId, captionId] of Object.entries(matchup.votes)) {
              if (captionId !== slot.captionId) continue;
              if (findRosterEntry(state, voterId) === undefined) continue;
              const voter = findRosterEntry(state, voterId);
              voters.push({ voterId, voterNickname: voter?.nickname ?? voterId });
            }
            return {
              captionId: slot.captionId,
              text: text.length > 0 ? text : BANTER_BLANK_ANSWER_PLACEHOLDER,
              isBlank: text.length === 0,
              authorId: slot.authorId,
              authorName: rosterEntry?.nickname ?? "Player",
              avatarColor: rosterEntry?.avatarColor ?? "plum",
              avatarIcon: rosterEntry?.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
              voteCount: voters.length,
              voters,
            };
          });
          const totalVotes = captions.reduce((sum, caption) => sum + caption.voteCount, 0);
          return {
            matchupIndex: matchup.index,
            prompt: matchup.prompt.prompt,
            totalVotes,
            captions,
          };
        })()
      : null;

  return {
    phase: state.phase,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    roundType: state.roundType,
    roundMultiplier,
    matchupMode: state.matchupMode,
    matchupCount: state.matchups.length,
    currentMatchupIndex: state.currentMatchupIndex,
    paused: state.paused,
    isCompeting,
    isModerating: moderating,
    canActAsGm: anyGm,
    myParticipantId: myId,
    myNickname,
    writingProgress,
    myPrompts,
    voting,
    matchupReveal,
    roundSummary,
    podium,
    moderatorMatchups,
    moderatorVoting,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: BanterState): LeaderboardSnapshot {
  const scoredRoster = getScoredRoster(state);
  const ranked = rankScoreEntries(
    scoredRoster.map((p) => ({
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

  return {
    title: "Banter Standings",
    subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: BanterState): boolean {
  return state.phase === "final_podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const banterServerModule: ServerGameModule<
  BanterConfig,
  BanterState,
  BanterAction,
  BanterView
> = defineServerGameModule({
  manifest: BANTER_MANIFEST,
  configSchema: BanterConfigSchema as unknown as z.ZodType<BanterConfig>,
  defaultConfig: DEFAULT_BANTER_CONFIG,
  actionSchema: BanterActionSchema,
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
