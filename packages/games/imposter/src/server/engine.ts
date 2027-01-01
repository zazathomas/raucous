import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  Difficulty,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import { ImposterWordSchema } from "@raucous/shared";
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
  DEFAULT_IMPOSTER_CONFIG,
  IMPOSTER_DISCUSSION_TIMER_ID,
  IMPOSTER_GAME_ID,
  IMPOSTER_MANIFEST,
  IMPOSTER_VOTING_TIMER_ID,
  ImposterActionSchema,
  ImposterConfigSchema,
} from "../shared/index.js";
import type {
  ImposterAction,
  ImposterActorPublic,
  ImposterConfig,
  ImposterModeratorSecret,
  ImposterPhase,
  ImposterPodiumView,
  ImposterReveal,
  ImposterRole,
  ImposterRoundOutcomeKind,
  ImposterVoteTally,
  ImposterVoterBreakdown,
  ImposterView,
} from "../shared/index.js";
import { IMPOSTER_BUILTIN_PACKS } from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface ImposterRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
}

export interface ImposterDeckWord {
  id: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  hint?: string;
}

export interface ImposterRoundOutcome {
  secretWord: string;
  secretCategory: string;
  secretDifficulty: Difficulty;
  outcome: ImposterRoundOutcomeKind;
  isTie: boolean;
  accusedParticipantId: string | null;
  /** Snapshot so the reveal still shows the accused after they leave the roster. */
  accusedNickname: string | null;
  imposterIds: string[];
  /** Snapshot of imposter nicknames at reveal time (survives late leaves). */
  imposterNicknames: Record<string, string>;
  /** Full public snapshots of the imposters so reveal cards keep avatars + names. */
  imposterSnapshots: ImposterActorPublic[];
  voteTallies: ImposterVoteTally[];
  voterBreakdown: ImposterVoterBreakdown[];
  roundPoints: Record<string, number>;
}

export interface ImposterState {
  phase: ImposterPhase;
  config: ImposterConfig;
  packTitles: string[];
  roster: ImposterRosterEntry[];
  deck: ImposterDeckWord[];
  discard: ImposterDeckWord[];
  currentWord: ImposterDeckWord | null;
  roundIndex: number;
  totalRounds: number;
  effectiveImposterCount: number;
  /** Increments every time dealRound runs, including Re-deal Word. */
  dealVersion: number;
  imposterIds: string[];
  /** Imposters removed mid-vote: keeps votes on them + reveal identity intact. */
  departedImposters: ImposterActorPublic[];
  previousImposterIds: string[];
  speakerOrder: string[];
  /** Participants who moderated during the current round (cleared on every deal). */
  roundModeratedByIds: string[];
  currentSpeakerIndex: number;
  /** Debounces rapid duplicate next_speaker dispatches (e.g. a double-tap on Next Speaker). */
  lastSpeakerAdvanceAt?: number;
  /** Debounces rapid duplicate gm_skip_round (Re-deal) dispatches. */
  lastSkipRoundAt?: number;
  readyParticipantIds: string[];
  votes: Record<string, string>;
  roundOutcome: ImposterRoundOutcome | null;
  participantScores: Record<string, number>;
  previousRanks: Record<string, number>;
  lastDeltas: Record<string, number>;
  imposterWinCounts: Record<string, number>;
  imposterCaughtCount: Record<string, number>;
  crewCorrectVotes: Record<string, number>;
  crewWinCount: number;
  paused: boolean;
  podium: ImposterPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function normalizeConfig(input: ImposterConfig): ImposterConfig {
  const parsed = ImposterConfigSchema.safeParse(input);
  if (parsed.success) {
    return parsed.data;
  }
  return {
    ...DEFAULT_IMPOSTER_CONFIG,
    packIds: [...DEFAULT_IMPOSTER_CONFIG.packIds],
  };
}

function rosterEntryFromParticipant(p: GameParticipant): ImposterRosterEntry {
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

function cloneState(state: ImposterState): ImposterState {
  return {
    ...state,
    config: {
      ...state.config,
      packIds: [...state.config.packIds],
    },
    packTitles: [...state.packTitles],
    roster: state.roster.map((p) => ({ ...p })),
    deck: [...state.deck],
    discard: [...state.discard],
    currentWord: state.currentWord ? { ...state.currentWord } : null,
    imposterIds: [...state.imposterIds],
    departedImposters: state.departedImposters.map((p) => ({ ...p })),
    previousImposterIds: [...state.previousImposterIds],
    speakerOrder: [...state.speakerOrder],
    roundModeratedByIds: [...state.roundModeratedByIds],
    readyParticipantIds: [...state.readyParticipantIds],
    votes: { ...state.votes },
    roundOutcome: state.roundOutcome
      ? {
          ...state.roundOutcome,
          imposterNicknames: { ...state.roundOutcome.imposterNicknames },
          imposterSnapshots: state.roundOutcome.imposterSnapshots.map((p) => ({ ...p })),
          imposterIds: [...state.roundOutcome.imposterIds],
          voteTallies: state.roundOutcome.voteTallies.map((tally) => ({
            ...tally,
            voters: tally.voters.map((voter) => ({ ...voter })),
          })),
          voterBreakdown: state.roundOutcome.voterBreakdown.map((row) => ({ ...row })),
          roundPoints: { ...state.roundOutcome.roundPoints },
        }
      : null,
    participantScores: { ...state.participantScores },
    previousRanks: { ...state.previousRanks },
    lastDeltas: { ...state.lastDeltas },
    imposterWinCounts: { ...state.imposterWinCounts },
    imposterCaughtCount: { ...state.imposterCaughtCount },
    crewCorrectVotes: { ...state.crewCorrectVotes },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
        }
      : null,
  };
}

function actorPublicFromEntry(entry: ImposterRosterEntry): ImposterActorPublic {
  return {
    id: entry.id,
    nickname: entry.nickname,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
  };
}

function findRosterEntry(
  state: ImposterState,
  participantId: string,
): ImposterRosterEntry | undefined {
  return state.roster.find((p) => p.id === participantId);
}

function inRoundEntries(state: ImposterState): ImposterRosterEntry[] {
  const entries: ImposterRosterEntry[] = [];
  for (const id of state.speakerOrder) {
    const entry = findRosterEntry(state, id);
    if (entry && entry.competing) {
      entries.push(entry);
    }
  }
  return entries;
}

function connectedInRoundIds(state: ImposterState): string[] {
  return inRoundEntries(state)
    .filter((entry) => entry.connected)
    .map((entry) => entry.id);
}

function allConnectedInRoundReady(state: ImposterState): boolean {
  const connected = connectedInRoundIds(state);
  if (connected.length === 0) return false;
  const ready = new Set(state.readyParticipantIds);
  return connected.every((id) => ready.has(id));
}

function allConnectedInRoundVoted(state: ImposterState): boolean {
  const connected = connectedInRoundIds(state);
  if (connected.length === 0) return false;
  return connected.every((id) => state.votes[id] !== undefined);
}

function loadDeckWords(
  ctx: GameContext,
  config: ImposterConfig,
): { words: ImposterDeckWord[]; packTitles: string[] } {
  const collected: ImposterDeckWord[] = [];
  const titles: string[] = [];
  const seenIds = new Set<string>();

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== IMPOSTER_GAME_ID) return false;
    let addedAny = false;
    for (const raw of pack.items) {
      const parsed = ImposterWordSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      collected.push({
        id: item.id,
        word: item.word,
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
    for (const meta of ctx.packs.listPacks(IMPOSTER_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (collected.length === 0) {
    addPack(IMPOSTER_BUILTIN_PACKS[0]);
  }

  let filtered = collected;
  if (config.difficultyFilter !== "all") {
    const matching = collected.filter((word) => word.difficulty === config.difficultyFilter);
    if (matching.length >= 5) {
      filtered = matching;
    }
  }

  return { words: filtered, packTitles: titles };
}

function clampImposterCount(configuredCount: number, competingCount: number): number {
  const majorityCap = Math.floor((competingCount - 1) / 2);
  return Math.max(1, Math.min(configuredCount, majorityCap));
}

function pickImposterIds(
  competingIds: readonly string[],
  count: number,
  previousIds: readonly string[],
  random: () => number,
): string[] {
  const target = Math.max(0, Math.min(count, competingIds.length));
  if (target === 0) return [];

  const previousSet = new Set(previousIds);
  const eligible = competingIds.filter((id) => !previousSet.has(id));
  // Whenever the room is large enough, keep the same imposter(s) from repeating
  // back-to-back so every player gets a turn in the hot seat.
  const pool =
    competingIds.length > target * 2 && eligible.length >= target ? eligible : competingIds;

  return shuffleArray(pool, random).slice(0, target);
}

function drawWordFrom(
  state: ImposterState,
  ctx: GameContext,
): { word: ImposterDeckWord; deck: ImposterDeckWord[]; discard: ImposterDeckWord[] } | null {
  let deck = [...state.deck];
  let discard = [...state.discard];
  let recycledCurrent = false;

  if (deck.length === 0) {
    // A tiny pack (e.g. 1-word custom deck) has no discard yet on round 2:
    // recycle its own current word instead of leaking built-in words.
    if (discard.length === 0 && state.currentWord) {
      discard = [state.currentWord];
      recycledCurrent = true;
    }
    if (discard.length > 0) {
      deck = shuffleArray(discard, ctx.random);
      discard = [];
    }
  }

  const word = deck[0];
  if (!word) return null;

  deck = deck.slice(1);
  if (state.currentWord && !recycledCurrent) {
    discard = [...discard, state.currentWord];
  }
  return { word, deck, discard };
}

function dealRound(next: ImposterState, ctx: GameContext, advanceRound: boolean): void {
  if (advanceRound) {
    next.roundIndex += 1;
  }

  const drawn = drawWordFrom(next, ctx);
  if (drawn) {
    next.currentWord = drawn.word;
    next.deck = drawn.deck;
    next.discard = drawn.discard;
  }

  const competing = next.roster.filter((p) => p.competing);
  const competingIds = competing.map((p) => p.id);

  next.effectiveImposterCount = clampImposterCount(
    next.config.imposterCount,
    competingIds.length,
  );

  const priorImposters = [...next.imposterIds];
  next.previousImposterIds = priorImposters;
  next.imposterIds = pickImposterIds(
    competingIds,
    next.effectiveImposterCount,
    priorImposters,
    ctx.random,
  );

  next.speakerOrder = shuffleArray(competingIds, ctx.random);
  next.roundModeratedByIds = next.roster
    .filter((p) => p.isGm && p.gmMode === "moderating")
    .map((p) => p.id);
  next.currentSpeakerIndex = 0;
  next.readyParticipantIds = [];
  next.votes = {};
  next.departedImposters = [];
  next.roundOutcome = null;
  next.paused = false;
  next.lastDeltas = {};
  next.dealVersion += 1;
  next.phase = "roles";
}

function computeRanks(
  state: ImposterState,
  scores: Record<string, number>,
): Record<string, number> {
  const entries = state.roster
    .filter((p) => p.competing || (scores[p.id] ?? 0) > 0)
    .map((p) => ({ id: p.id, score: scores[p.id] ?? 0 }));
  const ranked = rankScoreEntries(entries);
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

function enterClueCircle(next: ImposterState, effects: GameEffect[]): void {
  next.phase = "clue_circle";
  next.currentSpeakerIndex = 0;
  next.paused = false;
  effects.push({ type: "clear_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID });
  if (next.config.discussionDurationSec > 0) {
    effects.push({
      type: "schedule_timer",
      timerId: IMPOSTER_DISCUSSION_TIMER_ID,
      durationMs: next.config.discussionDurationSec * 1000,
      label: "Discussion timer",
    });
  }
  effects.push({ type: "cue_sound", cue: "turn_start" });
}

function enterVoting(
  next: ImposterState,
  effects: GameEffect[],
  options: { keepPaused?: boolean } = {},
): void {
  const keepPaused = options.keepPaused === true;
  next.phase = "voting";
  next.paused = keepPaused;
  effects.push({ type: "clear_timer", timerId: IMPOSTER_DISCUSSION_TIMER_ID });
  effects.push({
    type: "schedule_timer",
    timerId: IMPOSTER_VOTING_TIMER_ID,
    durationMs: next.config.voteDurationSec * 1000,
    label: "Voting timer",
  });
  if (keepPaused) {
    effects.push({ type: "pause_timer", timerId: IMPOSTER_VOTING_TIMER_ID });
  }
  effects.push({ type: "cue_sound", cue: "buzz" });
}

function actorSnapshotFor(
  state: ImposterState,
  participantId: string,
): ImposterActorPublic | undefined {
  const entry = findRosterEntry(state, participantId);
  if (entry) return actorPublicFromEntry(entry);
  return state.departedImposters.find((p) => p.id === participantId);
}

function buildVoterBreakdown(state: ImposterState): ImposterVoterBreakdown[] {
  const entries = inRoundEntries(state);
  const suspectIds = new Set(entries.map((entry) => entry.id));
  const departedIds = new Set(state.departedImposters.map((entry) => entry.id));
  const imposterSet = new Set([
    ...state.imposterIds,
    ...state.departedImposters.map((entry) => entry.id),
  ]);

  return entries.map((voter) => {
    const rawTargetId = state.votes[voter.id];
    const targetValid =
      rawTargetId !== undefined &&
      rawTargetId !== voter.id &&
      (suspectIds.has(rawTargetId) || departedIds.has(rawTargetId));
    const targetActor = targetValid ? actorSnapshotFor(state, rawTargetId) : undefined;
    return {
      voterId: voter.id,
      voterNickname: voter.nickname,
      voterAvatarColor: voter.avatarColor,
      voterAvatarIcon: voter.avatarIcon,
      targetId: targetActor ? targetActor.id : null,
      targetNickname: targetActor ? targetActor.nickname : null,
      targetWasImposter: targetActor ? imposterSet.has(targetActor.id) : false,
    };
  });
}

function computeRoundOutcome(state: ImposterState): ImposterRoundOutcome {
  const entries = inRoundEntries(state);
  const suspectIds = entries.map((entry) => entry.id);
  const suspectSet = new Set(suspectIds);
  const departed = state.departedImposters;
  const departedIds = departed.map((entry) => entry.id);
  const departedSet = new Set(departedIds);
  const imposterSet = new Set([...state.imposterIds, ...departedIds]);
  const validTargets = new Set([...suspectIds, ...departedIds]);

  const votersByTarget = new Map<string, ImposterRosterEntry[]>();
  for (const id of validTargets) {
    votersByTarget.set(id, []);
  }

  for (const [voterId, targetId] of Object.entries(state.votes)) {
    if (!suspectSet.has(voterId)) continue;
    if (!validTargets.has(targetId)) continue;
    if (voterId === targetId) continue;
    const voterEntry = findRosterEntry(state, voterId);
    if (!voterEntry) continue;
    votersByTarget.get(targetId)?.push(voterEntry);
  }

  let maxVotes = 0;
  for (const voters of votersByTarget.values()) {
    if (voters.length > maxVotes) {
      maxVotes = voters.length;
    }
  }

  const candidateIds = [...suspectIds, ...departedIds];
  const topIds =
    maxVotes > 0
      ? candidateIds.filter((id) => (votersByTarget.get(id)?.length ?? 0) === maxVotes)
      : [];
  let isTie = maxVotes === 0 || topIds.length !== 1;
  let accusedParticipantId: string | null = isTie ? null : (topIds[0] ?? null);
  let outcome: ImposterRoundOutcomeKind =
    accusedParticipantId !== null && imposterSet.has(accusedParticipantId)
      ? "crew_wins"
      : "imposter_wins";

  if (state.imposterIds.length === 0 && departedIds.length > 0) {
    // The imposter left mid-vote: close cleanly as a crew win and treat the
    // departing imposter as accused, honoring any votes cast on them.
    const topDeparted = topIds.find((id) => departedSet.has(id));
    accusedParticipantId = topDeparted ?? departedIds[0] ?? null;
    isTie = false;
    outcome = "crew_wins";
  } else if (
    isTie &&
    entries.length === 2 &&
    state.imposterIds.length === 1 &&
    departedIds.length === 0
  ) {
    // Final two (1 crewmate + 1 imposter) with a 1-1 split: the crewmate
    // spotted the imposter, so the crew wins instead of an automatic getaway.
    const imposterEntry = entries.find((entry) => imposterSet.has(entry.id));
    const crewEntry = entries.find((entry) => !imposterSet.has(entry.id));
    if (imposterEntry && crewEntry && state.votes[crewEntry.id] === imposterEntry.id) {
      accusedParticipantId = imposterEntry.id;
      isTie = false;
      outcome = "crew_wins";
    }
  }

  const roundPoints: Record<string, number> = {};
  for (const entry of entries) {
    roundPoints[entry.id] = 0;
  }

  if (outcome === "crew_wins") {
    for (const entry of entries) {
      if (imposterSet.has(entry.id)) {
        // Caught imposter scores nothing; any uncaught partner gets a sympathy point.
        roundPoints[entry.id] = entry.id === accusedParticipantId ? 0 : 1;
      } else {
        const target = state.votes[entry.id];
        const votedImposter = target !== undefined && imposterSet.has(target);
        roundPoints[entry.id] = votedImposter ? 3 : 1;
      }
    }
  } else {
    for (const entry of entries) {
      if (imposterSet.has(entry.id)) {
        roundPoints[entry.id] = 4;
      } else {
        const target = state.votes[entry.id];
        const votedImposter = target !== undefined && imposterSet.has(target);
        roundPoints[entry.id] = votedImposter ? 1 : 0;
      }
    }
  }

  const voterBreakdown = buildVoterBreakdown(state);

  const tallyActors: ImposterActorPublic[] = [
    ...entries.map(actorPublicFromEntry),
    ...departed,
  ];
  const voteTallies: ImposterVoteTally[] = tallyActors
    .map((actor, index) => {
      const voters = votersByTarget.get(actor.id) ?? [];
      return {
        index,
        tally: {
          participantId: actor.id,
          nickname: actor.nickname,
          avatarColor: actor.avatarColor,
          avatarIcon: actor.avatarIcon,
          votes: voters.length,
          voters: voters.map(actorPublicFromEntry),
          isImposter: imposterSet.has(actor.id),
          isAccused: actor.id === accusedParticipantId,
        },
      };
    })
    .sort((a, b) => b.tally.votes - a.tally.votes || a.index - b.index)
    .map((row) => row.tally);

  const imposterIds = [...state.imposterIds];
  for (const id of departedIds) {
    if (!imposterIds.includes(id)) imposterIds.push(id);
  }
  const imposterSnapshots: ImposterActorPublic[] = [];
  const imposterNicknames: Record<string, string> = {};
  for (const id of imposterIds) {
    const actor = actorSnapshotFor(state, id);
    if (!actor) continue;
    imposterSnapshots.push(actor);
    imposterNicknames[id] = actor.nickname;
  }

  const accusedActor =
    accusedParticipantId !== null ? actorSnapshotFor(state, accusedParticipantId) : undefined;

  return {
    secretWord: state.currentWord?.word ?? "",
    secretCategory: state.currentWord?.category ?? "",
    secretDifficulty: state.currentWord?.difficulty ?? "medium",
    outcome,
    isTie,
    accusedParticipantId,
    accusedNickname: accusedActor ? accusedActor.nickname : null,
    imposterIds,
    imposterNicknames,
    imposterSnapshots,
    voteTallies,
    voterBreakdown,
    roundPoints,
  };
}

function resolveRound(state: ImposterState, effects: GameEffect[]): void {
  const outcome = computeRoundOutcome(state);
  const imposterSet = new Set(outcome.imposterIds);

  state.previousRanks = computeRanks(state, state.participantScores);

  for (const [id, points] of Object.entries(outcome.roundPoints)) {
    state.participantScores[id] = (state.participantScores[id] ?? 0) + points;
  }
  state.lastDeltas = { ...outcome.roundPoints };

  if (outcome.outcome === "crew_wins") {
    state.crewWinCount += 1;
    const caughtId = outcome.accusedParticipantId;
    if (
      caughtId !== null &&
      imposterSet.has(caughtId) &&
      state.speakerOrder.includes(caughtId)
    ) {
      state.imposterCaughtCount[caughtId] = (state.imposterCaughtCount[caughtId] ?? 0) + 1;
    }
  } else {
    for (const id of outcome.imposterIds) {
      if (state.speakerOrder.includes(id)) {
        state.imposterWinCounts[id] = (state.imposterWinCounts[id] ?? 0) + 1;
      }
    }
  }

  for (const row of outcome.voterBreakdown) {
    if (!imposterSet.has(row.voterId) && row.targetWasImposter) {
      state.crewCorrectVotes[row.voterId] = (state.crewCorrectVotes[row.voterId] ?? 0) + 1;
    }
  }

  state.roundOutcome = outcome;
  state.departedImposters = [];
  state.phase = "reveal";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: IMPOSTER_VOTING_TIMER_ID });
  effects.push({
    type: "cue_sound",
    cue: outcome.outcome === "crew_wins" ? "correct" : "wrong",
  });
}

/**
 * True when a participant actually took part in the match that just finished,
 * so a post-podium role switch never inserts a brand-new late joiner / never-
 * competing moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedImposterMatch(state: ImposterState, participantId: string): boolean {
  if ((state.participantScores[participantId] ?? 0) > 0) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.speakerOrder.includes(participantId)) return true;
  if (state.imposterIds.includes(participantId)) return true;
  if (state.previousImposterIds.includes(participantId)) return true;
  if (state.imposterWinCounts[participantId] !== undefined) return true;
  if (state.imposterCaughtCount[participantId] !== undefined) return true;
  return state.crewCorrectVotes[participantId] !== undefined;
}

function computePodiumOutcome(state: ImposterState): {
  podium: ImposterPodiumView;
  result: GameFinalResult;
} {
  // Keep players who earned points before switching to moderating.
  const competing = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const ranked = rankScoreEntries(
    competing.map((p) => ({
      id: p.id,
      name: p.nickname,
      score: state.participantScores[p.id] ?? 0,
    })),
  );

  const standings: GameStandingResult[] = ranked.map((row) => ({
    participantId: row.id,
    rawScore: row.score,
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
    winnerLabel = "No winner";
    summary = "No points were scored this game.";
  } else if (winnerNames.length === 1) {
    winnerLabel = winnerNames[0] ?? "No winner";
    summary = `${winnerLabel} took the crown with ${topScore} ${
      topScore === 1 ? "point" : "points"
    }!`;
  } else {
    winnerLabel = `${winnerNames.join(" & ")} tie`;
    summary = `${winnerNames.join(" & ")} tied at ${topScore} ${
      topScore === 1 ? "point" : "points"
    }!`;
  }

  const roundsPlayed = state.roundIndex + 1;

  const pickTopCounter = (counts: Record<string, number>): { name: string; count: number } | null => {
    let bestId: string | null = null;
    let bestCount = 0;
    for (const entry of competing) {
      const count = counts[entry.id] ?? 0;
      if (count > bestCount) {
        bestCount = count;
        bestId = entry.id;
      }
    }
    if (bestId === null) return null;
    const entry = findRosterEntry(state, bestId);
    return entry ? { name: entry.nickname, count: bestCount } : null;
  };

  const topBluffer = pickTopCounter(state.imposterWinCounts);
  const topDetective = pickTopCounter(state.crewCorrectVotes);

  const highlights: Array<{ label: string; value: string }> = [
    { label: "Rounds Played", value: String(roundsPlayed) },
    { label: "Crew Wins", value: `${state.crewWinCount} of ${roundsPlayed}` },
    {
      label: "Smoothest Bluffer",
      value: topBluffer
        ? `${topBluffer.name} (${topBluffer.count} ${
            topBluffer.count === 1 ? "escape" : "escapes"
          })`
        : "No clean getaways",
    },
    {
      label: "Top Detective",
      value: topDetective
        ? `${topDetective.name} (${topDetective.count} correct ${
            topDetective.count === 1 ? "vote" : "votes"
          })`
        : "No detective cracked it",
    },
  ];

  return {
    podium: { winnerLabel, summary, highlights },
    result: {
      gameId: IMPOSTER_GAME_ID,
      standings,
      summary,
      highlights,
    },
  };
}

function finishGame(state: ImposterState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "podium";
  state.podium = podium;
  state.roundOutcome = null;
  state.paused = false;
  if (!state.committed) {
    state.committed = true;
    effects.push({ type: "commit_result", result });
  }
  effects.push({ type: "clear_all_timers" });
  effects.push({ type: "cue_sound", cue: "fanfare" });
}

function clampSpeakerIndex(state: ImposterState): void {
  if (state.speakerOrder.length === 0) {
    state.currentSpeakerIndex = 0;
    return;
  }
  state.currentSpeakerIndex = Math.max(
    0,
    Math.min(state.currentSpeakerIndex, state.speakerOrder.length - 1),
  );
}

/* -------------------------------------------------------------------------- */
/* Initial state                                                              */
/* -------------------------------------------------------------------------- */

export function createInitialState(
  ctx: GameContext,
  configInput: ImposterConfig,
): TransitionResult<ImposterState> {
  const config = normalizeConfig(configInput);
  const { words, packTitles } = loadDeckWords(ctx, config);
  const deck = shuffleArray(words, ctx.random);

  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const totalRounds = config.roundCount;

  const state: ImposterState = {
    phase: "roles",
    config,
    packTitles,
    roster,
    deck,
    discard: [],
    currentWord: null,
    roundIndex: 0,
    totalRounds,
    effectiveImposterCount: 1,
    dealVersion: 0,
    imposterIds: [],
    departedImposters: [],
    previousImposterIds: [],
    speakerOrder: [],
    roundModeratedByIds: [],
    currentSpeakerIndex: 0,
    readyParticipantIds: [],
    votes: {},
    roundOutcome: null,
    participantScores: {},
    previousRanks: {},
    lastDeltas: {},
    imposterWinCounts: {},
    imposterCaughtCount: {},
    crewCorrectVotes: {},
    crewWinCount: 0,
    paused: false,
    podium: null,
    committed: false,
  };

  dealRound(state, ctx, false);

  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: ImposterState,
  actor: GameActor,
  action: ImposterAction,
): TransitionResult<ImposterState> {
  switch (action.type) {
    case "ack_role":
      return handleAckRole(state, actor);
    case "next_speaker":
      return handleNextSpeaker(ctx, state, actor, action.expectedSpeakerIndex);
    case "submit_vote":
      return handleSubmitVote(state, actor, action.targetParticipantId);
    case "gm_next":
      return handleGmNext(ctx, state, actor, action.expectedPhase);
    case "gm_show_leaderboard":
      return handleGmShowLeaderboard(state, actor, action.expectedPhase);
    case "gm_pause_toggle":
      return handleGmPauseToggle(state, actor);
    case "gm_skip_round":
      return handleGmSkipRound(ctx, state, actor);
    default:
      return { state, error: "Unknown imposter action." };
  }
}

function handleAckRole(
  state: ImposterState,
  actor: GameActor,
): TransitionResult<ImposterState> {
  if (state.phase !== "roles") {
    return { state, error: "Roles are not being confirmed right now." };
  }
  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can confirm their role." };
  }
  if (!state.speakerOrder.includes(actor.participantId)) {
    if (state.roundModeratedByIds.includes(actor.participantId)) {
      return { state, error: "You moderated this round — you'll play from the next round." };
    }
    return { state, error: "You joined mid-round — you will play from the next round." };
  }
  if (state.readyParticipantIds.includes(actor.participantId)) {
    return { state, error: "You already confirmed your role." };
  }

  const next = cloneState(state);
  next.readyParticipantIds = [...next.readyParticipantIds, actor.participantId];
  const effects: GameEffect[] = [];

  if (allConnectedInRoundReady(next)) {
    enterClueCircle(next, effects);
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleNextSpeaker(
  ctx: GameContext,
  state: ImposterState,
  actor: GameActor,
  expectedSpeakerIndex?: number,
): TransitionResult<ImposterState> {
  if (state.phase !== "clue_circle") {
    return { state, error: "Speaking order only advances during the clue circle." };
  }
  // Idempotent guard against a double-tap or duplicate frame: only advance when
  // the sender's view of the speaker index is still current (R2-04).
  if (
    expectedSpeakerIndex !== undefined &&
    expectedSpeakerIndex !== state.currentSpeakerIndex
  ) {
    return { state };
  }
  const currentId = state.speakerOrder[state.currentSpeakerIndex];
  const isCurrentSpeaker = currentId !== undefined && actor.participantId === currentId;
  if (!isCurrentSpeaker && !actor.isGm) {
    return { state, error: "Only the current speaker or a GM can pass the spotlight." };
  }
  if (state.currentSpeakerIndex >= state.speakerOrder.length - 1) {
    return { state };
  }
  // A rapid double-tap on Next Speaker (or duplicate frames) must only move one step.
  if (
    state.lastSpeakerAdvanceAt !== undefined &&
    ctx.now - state.lastSpeakerAdvanceAt < 250
  ) {
    return { state };
  }
  const next = cloneState(state);
  next.currentSpeakerIndex = Math.min(
    next.speakerOrder.length - 1,
    next.currentSpeakerIndex + 1,
  );
  next.lastSpeakerAdvanceAt = ctx.now;
  return { state: next };
}

function handleSubmitVote(
  state: ImposterState,
  actor: GameActor,
  targetParticipantId: string,
): TransitionResult<ImposterState> {
  if (state.phase !== "voting") {
    return { state, error: "Voting is not open right now." };
  }
  if (state.paused) {
    return { state, error: "Voting is paused — wait for the GM to resume." };
  }

  const actorEntry = findRosterEntry(state, actor.participantId);
  if (!actorEntry || !actorEntry.competing) {
    return { state, error: "Only competing players can vote." };
  }
  if (!state.speakerOrder.includes(actor.participantId)) {
    if (state.roundModeratedByIds.includes(actor.participantId)) {
      return { state, error: "You moderated this round — you can vote next round." };
    }
    return { state, error: "You joined mid-round — you can vote next round." };
  }
  if (state.votes[actor.participantId] !== undefined) {
    return { state, error: "You already locked in your vote." };
  }
  if (targetParticipantId === actor.participantId) {
    return { state, error: "You cannot vote for yourself." };
  }

  const targetEntry = findRosterEntry(state, targetParticipantId);
  if (
    !targetEntry ||
    !targetEntry.competing ||
    !state.speakerOrder.includes(targetParticipantId)
  ) {
    return { state, error: "Invalid vote target." };
  }

  const next = cloneState(state);
  next.votes = { ...next.votes, [actor.participantId]: targetParticipantId };
  const effects: GameEffect[] = [];

  if (next.config.autoRevealOnAllVoted && allConnectedInRoundVoted(next)) {
    resolveRound(next, effects);
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleGmPauseToggle(
  state: ImposterState,
  actor: GameActor,
): TransitionResult<ImposterState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume timers." };
  }

  if (state.phase === "clue_circle") {
    if (state.config.discussionDurationSec <= 0) {
      return { state, error: "Discussion is untimed — there is no timer to pause." };
    }
    const next = cloneState(state);
    next.paused = !next.paused;
    return {
      state: next,
      effects: [
        {
          type: next.paused ? "pause_timer" : "resume_timer",
          timerId: IMPOSTER_DISCUSSION_TIMER_ID,
        },
      ],
    };
  }

  if (state.phase === "voting") {
    const next = cloneState(state);
    next.paused = !next.paused;
    if (!next.paused) {
      // The last outstanding vote may have landed while paused — auto-reveal
      // immediately instead of restarting the vote clock (R5-03).
      const effects: GameEffect[] = [];
      maybeAutoResolveVoting(next, effects);
      if (next.phase !== "voting") {
        return { state: next, effects };
      }
      return {
        state: next,
        effects: [{ type: "resume_timer", timerId: IMPOSTER_VOTING_TIMER_ID }],
      };
    }
    return {
      state: next,
      effects: [{ type: "pause_timer", timerId: IMPOSTER_VOTING_TIMER_ID }],
    };
  }

  return { state, error: "There is no active timer to pause right now." };
}

function handleGmNext(
  ctx: GameContext,
  state: ImposterState,
  actor: GameActor,
  expectedPhase?: ImposterPhase,
): TransitionResult<ImposterState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }

  switch (state.phase) {
    case "roles": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      enterClueCircle(next, effects);
      return { state: next, effects };
    }

    case "clue_circle": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      enterVoting(next, effects);
      return { state: next, effects };
    }

    case "voting": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      resolveRound(next, effects);
      return { state: next, effects };
    }

    case "reveal": {
      const next = cloneState(state);
      if (next.roundIndex + 1 < next.totalRounds) {
        const effects: GameEffect[] = [{ type: "clear_all_timers" }];
        dealRound(next, ctx, true);
        return { state: next, effects };
      }
      const effects: GameEffect[] = [];
      finishGame(next, effects);
      return { state: next, effects };
    }

    case "leaderboard": {
      const next = cloneState(state);
      const effects: GameEffect[] = [{ type: "clear_all_timers" }];
      dealRound(next, ctx, true);
      return { state: next, effects };
    }

    case "podium":
      return { state, error: "The game is already finished." };

    default:
      return { state, error: "Unknown game phase." };
  }
}

function handleGmShowLeaderboard(
  state: ImposterState,
  actor: GameActor,
  expectedPhase?: ImposterPhase,
): TransitionResult<ImposterState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can open the standings." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (state.phase !== "reveal") {
    return { state, error: "Standings open after a round reveal." };
  }
  if (state.roundIndex + 1 >= state.totalRounds) {
    return { state, error: "No more rounds remain." };
  }
  const next = cloneState(state);
  next.phase = "leaderboard";
  next.paused = false;
  return { state: next };
}

function handleGmSkipRound(
  ctx: GameContext,
  state: ImposterState,
  actor: GameActor,
): TransitionResult<ImposterState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can skip the round." };
  }
  if (
    state.phase !== "roles" &&
    state.phase !== "clue_circle" &&
    state.phase !== "voting"
  ) {
    return { state, error: "There is no active round to skip right now." };
  }
  if (state.lastSkipRoundAt !== undefined && ctx.now - state.lastSkipRoundAt < 300) {
    return { state };
  }

  const next = cloneState(state);
  dealRound(next, ctx, false);
  next.lastSkipRoundAt = ctx.now;
  return {
    state: next,
    effects: [
      { type: "clear_all_timers" },
      { type: "cue_sound", cue: "skip" },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(
  state: ImposterState,
  timerId: string,
): TransitionResult<ImposterState> {
  if (timerId === IMPOSTER_DISCUSSION_TIMER_ID) {
    if (state.phase !== "clue_circle" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    enterVoting(next, effects);
    return { state: next, effects };
  }

  if (timerId === IMPOSTER_VOTING_TIMER_ID) {
    if (state.phase !== "voting" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    resolveRound(next, effects);
    return { state: next, effects };
  }

  return { state };
}

function upsertRosterEntry(state: ImposterState, participant: GameParticipant): void {
  const entry = rosterEntryFromParticipant(participant);
  const index = state.roster.findIndex((p) => p.id === entry.id);
  if (index >= 0) {
    state.roster[index] = entry;
  } else {
    state.roster.push(entry);
  }
}

function reconcileRoundImposters(state: ImposterState): void {
  if (
    state.roundOutcome !== null ||
    state.phase === "reveal" ||
    state.phase === "leaderboard" ||
    state.phase === "podium"
  ) {
    return;
  }
  const entries = inRoundEntries(state);
  const validIds = new Set(entries.map((entry) => entry.id));
  const before = [...state.imposterIds];
  if (state.phase === "voting") {
    // NEVER promote a crewmate into an Imposter mid-vote; only prune ids that
    // are no longer part of the round.
    const pruned = before.filter((id) => validIds.has(id));
    state.effectiveImposterCount = pruned.length;
    const changedDuringVoting =
      before.length !== pruned.length || before.some((id, index) => pruned[index] !== id);
    if (changedDuringVoting) {
      state.imposterIds = pruned;
      state.dealVersion += 1;
    }
    return;
  }
  let nextImposters = state.imposterIds.filter((id) => validIds.has(id));
  const desired = clampImposterCount(state.config.imposterCount, entries.length);
  state.effectiveImposterCount = desired;
  if (nextImposters.length > desired) {
    nextImposters = nextImposters.slice(0, desired);
  }
  if (nextImposters.length < desired) {
    const candidates = entries
      .filter((entry) => !nextImposters.includes(entry.id))
      .sort((a, b) => Number(b.connected) - Number(a.connected));
    while (nextImposters.length < desired && candidates.length > 0) {
      const picked = candidates.shift();
      if (picked) nextImposters.push(picked.id);
    }
  }
  const changed =
    before.length !== nextImposters.length ||
    before.some((id, index) => nextImposters[index] !== id);
  if (!changed) return;
  const roleChangedIds = new Set<string>([
    ...before.filter((id) => !nextImposters.includes(id)),
    ...nextImposters.filter((id) => !before.includes(id)),
  ]);
  state.imposterIds = nextImposters;
  if (state.phase === "roles") {
    // Every role-changed participant (promoted OR demoted) must re-open their
    // updated secret card and confirm ready.
    state.readyParticipantIds = state.readyParticipantIds.filter(
      (id) => !roleChangedIds.has(id),
    );
  }
  state.dealVersion += 1;
}

function removeParticipantFromRound(
  state: ImposterState,
  participantId: string,
  effects?: GameEffect[],
): void {
  const removedIndex = state.speakerOrder.indexOf(participantId);
  const removedEntry = findRosterEntry(state, participantId);
  const wasActiveImposter = state.imposterIds.includes(participantId);
  const removedDuringVoting = state.phase === "voting";

  state.speakerOrder = state.speakerOrder.filter((id) => id !== participantId);
  state.readyParticipantIds = state.readyParticipantIds.filter((id) => id !== participantId);
  delete state.votes[participantId];

  if (removedDuringVoting) {
    if (wasActiveImposter) {
      state.imposterIds = state.imposterIds.filter((id) => id !== participantId);
      if (removedEntry) {
        state.departedImposters = [
          ...state.departedImposters,
          actorPublicFromEntry(removedEntry),
        ];
      }
      state.dealVersion += 1;
    }
    // Never promote mid-vote: prune only ids that remain in the round.
    const validIds = new Set(state.speakerOrder);
    state.imposterIds = state.imposterIds.filter((id) => validIds.has(id));
    state.effectiveImposterCount = state.imposterIds.length;

    if (state.imposterIds.length === 0 && state.departedImposters.length > 0) {
      // No imposter remains: close cleanly, keeping votes cast on the departing
      // imposter intact and crediting the crew.
      clampSpeakerIndex(state);
      resolveRound(state, effects ?? []);
      return;
    }

    // Another imposter remains: clear ONLY the votes that targeted the removed
    // player so those voters can cast a fresh vote instead of staying locked out.
    for (const [voterId, targetId] of Object.entries(state.votes)) {
      if (targetId === participantId) {
        delete state.votes[voterId];
      }
    }
    clampSpeakerIndex(state);
    return;
  }

  if (removedIndex >= 0) {
    if (removedIndex < state.currentSpeakerIndex) {
      state.currentSpeakerIndex -= 1;
    } else if (
      removedIndex === state.currentSpeakerIndex &&
      (state.speakerOrder.length === 0 || state.currentSpeakerIndex >= state.speakerOrder.length) &&
      state.phase === "clue_circle"
    ) {
      // The final speaker left: move straight to voting instead of putting a previous speaker back up,
      // while preserving an explicit GM pause so the vote clock never starts silently.
      reconcileRoundImposters(state);
      const keepPaused = state.paused;
      if (effects) {
        enterVoting(state, effects, { keepPaused });
      } else {
        state.phase = "voting";
        state.paused = keepPaused;
        state.currentSpeakerIndex = 0;
      }
      return;
    }
  }

  clampSpeakerIndex(state);
  reconcileRoundImposters(state);
}

function maybeAutoAdvanceRoles(state: ImposterState, effects: GameEffect[]): void {
  if (state.phase === "roles" && allConnectedInRoundReady(state)) {
    enterClueCircle(state, effects);
  }
}

function maybeAutoResolveVoting(state: ImposterState, effects: GameEffect[]): void {
  if (
    state.phase === "voting" &&
    !state.paused &&
    state.config.autoRevealOnAllVoted &&
    allConnectedInRoundVoted(state)
  ) {
    resolveRound(state, effects);
  }
}

export function handleParticipantChange(
  state: ImposterState,
  event: ParticipantEvent,
): TransitionResult<ImposterState> {
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const existing = findRosterEntry(next, event.participant.id);
      const wasCompeting = existing?.competing ?? false;
      upsertRosterEntry(next, event.participant);
      const updated = findRosterEntry(next, event.participant.id);
      if (updated && next.phase === "podium") {
        // Post-podium joins/profile refreshes never add a new competitor to
        // the finished match's standings or podium (QA7-02).
        updated.competing = existing ? wasCompeting : false;
        next.podium = computePodiumOutcome(next).podium;
      }
      if (
        updated &&
        updated.isGm &&
        updated.gmMode === "moderating" &&
        (next.phase === "roles" || next.phase === "clue_circle" || next.phase === "voting") &&
        !next.roundModeratedByIds.includes(updated.id)
      ) {
        next.roundModeratedByIds = [...next.roundModeratedByIds, updated.id];
      }
      const effects: GameEffect[] = [];
      if (wasCompeting && updated && !updated.competing) {
        removeParticipantFromRound(next, updated.id, effects);
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "reconnected": {
      const existing = findRosterEntry(state, event.participantId);
      if (!existing) return { state };
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
      if (entry) entry.connected = true;
      return { state: next };
    }

    case "disconnected": {
      const existing = findRosterEntry(state, event.participantId);
      if (!existing) return { state };
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
      if (entry) entry.connected = false;
      const effects: GameEffect[] = [];
      maybeAutoAdvanceRoles(next, effects);
      maybeAutoResolveVoting(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "gm_changed": {
      const existing = findRosterEntry(state, event.participantId);
      if (!existing) return { state };
      const next = cloneState(state);
      const entry = findRosterEntry(next, event.participantId);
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
        !hasPlayedImposterMatch(state, entry.id)
          ? false
          : desiredCompeting;
      if (
        entry.isGm &&
        entry.gmMode === "moderating" &&
        (next.phase === "roles" || next.phase === "clue_circle" || next.phase === "voting") &&
        !next.roundModeratedByIds.includes(entry.id)
      ) {
        next.roundModeratedByIds = [...next.roundModeratedByIds, entry.id];
      }

      const effects: GameEffect[] = [];
      if (!entry.competing) {
        removeParticipantFromRound(next, entry.id, effects);
      }

      maybeAutoAdvanceRoles(next, effects);
      maybeAutoResolveVoting(next, effects);
      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      if (!findRosterEntry(state, event.participantId)) {
        return { state };
      }
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      // Remove from the round while the roster entry still exists so snapshots
      // (nickname/avatar) survive a mid-vote imposter departure.
      removeParticipantFromRound(next, event.participantId, effects);
      next.roster = next.roster.filter((p) => p.id !== event.participantId);

      if (next.phase === "podium") {
        next.podium = computePodiumOutcome(next).podium;
      }

      maybeAutoAdvanceRoles(next, effects);
      maybeAutoResolveVoting(next, effects);
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection (strict secret isolation)                                       */
/* -------------------------------------------------------------------------- */

function buildRevealPublic(state: ImposterState): ImposterReveal | null {
  const outcome = state.roundOutcome;
  if (!outcome) return null;

  const accused = outcome.accusedParticipantId
    ? findRosterEntry(state, outcome.accusedParticipantId)
    : undefined;

  const imposters: ImposterActorPublic[] = [];
  for (const id of outcome.imposterIds) {
    const snapshot = outcome.imposterSnapshots.find((actor) => actor.id === id);
    const entry = findRosterEntry(state, id);
    const actor = snapshot ?? (entry ? actorPublicFromEntry(entry) : undefined);
    if (actor) {
      imposters.push({ ...actor });
    }
  }

  return {
    secretWord: outcome.secretWord,
    secretCategory: outcome.secretCategory,
    secretDifficulty: outcome.secretDifficulty,
    outcome: outcome.outcome,
    isTie: outcome.isTie,
    accusedParticipantId: outcome.accusedParticipantId,
    accusedNickname: outcome.accusedNickname ?? (accused ? accused.nickname : null),
    imposterIds: [...outcome.imposterIds],
    imposters,
    voteTallies: outcome.voteTallies.map((tally) => ({
      ...tally,
      voters: tally.voters.map((voter) => ({ ...voter })),
    })),
    voterBreakdown: outcome.voterBreakdown.map((row) => ({ ...row })),
    roundPoints: { ...outcome.roundPoints },
  };
}

export function projectState(state: ImposterState, viewer: StateViewer): ImposterView {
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
  const isInRound = isParticipant && state.speakerOrder.includes(viewer.participantId);

  const speakerOrder = inRoundEntries(state).map(actorPublicFromEntry);
  const imposterSet = new Set(state.imposterIds);
  const impostersPublic = state.imposterIds
    .map((id) => findRosterEntry(state, id))
    .filter((entry): entry is ImposterRosterEntry => entry !== undefined)
    .map(actorPublicFromEntry);

  // SECURITY INVARIANT:
  // - Stage viewers never receive role secrets, hints, fellow imposters or
  //   the moderator secret.
  // - Crewmates receive the secret word + category, never imposter identities.
  // - Imposters receive an optional category hint + fellow imposters, never
  //   the secret word.
  // - Moderating GMs receive the moderator secret and live vote progress.
  let myRole: ImposterRole | null = null;
  let mySecretWord: string | null = null;
  let secretCategory: string | null = null;
  let imposterHint: string | null = null;
  let fellowImposters: ImposterActorPublic[] | undefined = undefined;
  let moderatorSecret: ImposterModeratorSecret | undefined = undefined;

  if (isParticipant) {
    if (moderating) {
      myRole = "moderator";
      moderatorSecret = {
        word: state.currentWord?.word ?? "",
        category: state.currentWord?.category ?? "",
        difficulty: state.currentWord?.difficulty ?? "medium",
        hint: state.currentWord?.hint ?? null,
        imposters: impostersPublic.map((imposter) => ({ ...imposter })),
      };
    } else if (isCompeting) {
      if (isInRound) {
        if (imposterSet.has(viewer.participantId)) {
          myRole = "imposter";
          imposterHint =
            state.config.showImposterCategoryHint && state.currentWord
              ? state.currentWord.category
              : null;
          if (state.config.impostersKnowEachOther) {
            const others = impostersPublic.filter((p) => p.id !== viewer.participantId);
            if (others.length > 0) {
              fellowImposters = others.map((p) => ({ ...p }));
            }
          }
        } else {
          myRole = "crewmate";
          mySecretWord = state.currentWord?.word ?? null;
          secretCategory = state.currentWord?.category ?? null;
        }
      }
    }
  }

  const currentSpeakerEntry =
    state.speakerOrder[state.currentSpeakerIndex] !== undefined
      ? findRosterEntry(state, state.speakerOrder[state.currentSpeakerIndex] ?? "")
      : undefined;

  const readyParticipantIds = state.readyParticipantIds.filter((id) =>
    state.speakerOrder.includes(id),
  );
  const votedParticipantIds = inRoundEntries(state)
    .filter((entry) => state.votes[entry.id] !== undefined)
    .map((entry) => entry.id);

  const myVoteTargetId =
    isParticipant && !moderating
      ? (state.votes[viewer.participantId] ?? null)
      : null;

  const moderatorVoteProgress =
    moderating && state.phase === "voting" ? buildVoterBreakdown(state) : null;

  return {
    phase: state.phase,
    config: {
      ...state.config,
      packIds: [...state.config.packIds],
    },
    packTitles: [...state.packTitles],
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    effectiveImposterCount: state.effectiveImposterCount,
    dealVersion: state.dealVersion,
    paused: state.paused,
    myRole,
    mySecretWord,
    secretCategory,
    imposterHint,
    ...(fellowImposters !== undefined ? { fellowImposters } : {}),
    ...(moderatorSecret !== undefined ? { moderatorSecret } : {}),
    moderatorVoteProgress,
    speakerOrder,
    currentSpeakerIndex: state.currentSpeakerIndex,
    currentSpeakerId: currentSpeakerEntry ? currentSpeakerEntry.id : null,
    isCurrentSpeaker:
      isParticipant &&
      currentSpeakerEntry !== undefined &&
      viewer.participantId === currentSpeakerEntry.id,
    readyParticipantIds,
    readyCount: readyParticipantIds.length,
    hasAckedRole: isParticipant && readyParticipantIds.includes(viewer.participantId),
    votedParticipantIds,
    votedCount: votedParticipantIds.length,
    myVoteTargetId,
    totalPlayers: speakerOrder.length,
    isInRound,
    isCompeting,
    isModerating: moderating,
    moderatedThisRound:
      isParticipant &&
      !isInRound &&
      state.roundModeratedByIds.includes(viewer.participantId),
    canActAsGm: anyGm,
    reveal: state.phase === "reveal" ? buildRevealPublic(state) : null,
    podium:
      state.phase === "podium" && state.podium
        ? {
            winnerLabel: state.podium.winnerLabel,
            summary: state.podium.summary,
            highlights: state.podium.highlights.map((h) => ({ ...h })),
          }
        : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: ImposterState): LeaderboardSnapshot {
  // Keep players who earned points before switching to moderating.
  const competing = state.roster.filter(
    (p) => p.competing || (state.participantScores[p.id] ?? 0) > 0,
  );
  const rankedPlayers = rankScoreEntries(
    competing.map((p) => ({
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
    meta: {
      imposterEscapes: state.imposterWinCounts[row.id] ?? 0,
      timesCaught: state.imposterCaughtCount[row.id] ?? 0,
      detectiveVotes: state.crewCorrectVotes[row.id] ?? 0,
    },
  }));

  return {
    title: "Standings",
    subtitle: state.packTitles.length > 0 ? state.packTitles.join(" · ") : undefined,
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: ImposterState): boolean {
  return state.phase === "podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const imposterServerModule: ServerGameModule<
  ImposterConfig,
  ImposterState,
  ImposterAction,
  ImposterView
> = defineServerGameModule({
  manifest: IMPOSTER_MANIFEST,
  configSchema: ImposterConfigSchema as unknown as z.ZodType<ImposterConfig>,
  defaultConfig: DEFAULT_IMPOSTER_CONFIG,
  actionSchema: ImposterActionSchema,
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
