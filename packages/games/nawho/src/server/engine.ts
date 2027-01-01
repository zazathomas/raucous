import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
  NaWhoPrompt,
  NaWhoSpice,
} from "@raucous/shared";
import { NaWhoPromptSchema } from "@raucous/shared";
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
  DEFAULT_NAWHO_CONFIG,
  NAWHO_DEFEND_SECONDS_DEFAULT,
  NAWHO_DEFEND_SECONDS_OPTIONS,
  NAWHO_DEFEND_TIMER_ID,
  NAWHO_GAME_ID,
  NAWHO_LANDSLIDE_BONUS_POINTS,
  NAWHO_MANIFEST,
  NAWHO_MATCH_POINTS,
  NAWHO_ROUND_COUNT_DEFAULT,
  NAWHO_ROUND_COUNT_MAX,
  NAWHO_ROUND_COUNT_MIN,
  NAWHO_VOTE_SECONDS_DEFAULT,
  NAWHO_VOTE_SECONDS_MAX,
  NAWHO_VOTE_SECONDS_MIN,
  NAWHO_VOTING_TIMER_ID,
  NaWhoActionSchema,
  NaWhoConfigSchema,
} from "../shared/index.js";
import type {
  NaWhoAction,
  NaWhoConfig,
  NaWhoDefendEndedReason,
  NaWhoDefendPublic,
  NaWhoMainCharacter,
  NaWhoModeratorTally,
  NaWhoModeratorTargetCount,
  NaWhoModeratorVoteEntry,
  NaWhoPhase,
  NaWhoPlayerPublic,
  NaWhoPodiumHighlight,
  NaWhoPodiumView,
  NaWhoPromptPublic,
  NaWhoRevealPublic,
  NaWhoTargetTally,
  NaWhoView,
  NaWhoVoterChip,
  NaWhoWinnerSummary,
} from "../shared/index.js";
import { NAWHO_BUILTIN_PACKS } from "./packs.js";

export { NAWHO_DEFEND_TIMER_ID, NAWHO_VOTING_TIMER_ID };

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface NaWhoRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
}

export interface NaWhoPromptInternal {
  id: string;
  prompt: string;
  category: string;
  spice: NaWhoSpice;
  /** Internal-only id of the prompt pool this prompt came from (never projected). */
  poolId?: string;
}

export interface NaWhoPromptPoolState {
  packId: string;
  title: string;
  deck: NaWhoPromptInternal[];
  discard: NaWhoPromptInternal[];
}

export interface NaWhoVoterSnapshotInternal {
  voterId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  pointsAwarded: number;
}

export interface NaWhoTallyInternal {
  targetId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  voteCount: number;
  percent: number;
  isWinner: boolean;
  voters: NaWhoVoterSnapshotInternal[];
}

export interface NaWhoVoteRecordInternal {
  voterId: string;
  voterNickname: string;
  voterAvatarColor: AvatarColorId;
  voterAvatarIcon: AvatarIconId;
  targetId: string;
  targetNickname: string;
  pointsAwarded: number;
}

export interface NaWhoRoundResultInternal {
  roundNumber: number;
  prompt: NaWhoPromptInternal;
  totalVotes: number;
  maxVotes: number;
  winnerIds: string[];
  landslide: boolean;
  pointsPerMatchingVoter: number;
  /** Sorted by vote count descending, ties in table order. */
  tallies: NaWhoTallyInternal[];
  matchingVoterIds: string[];
  votes: NaWhoVoteRecordInternal[];
}

export interface NaWhoState {
  phase: NaWhoPhase;
  config: NaWhoConfig;
  packTitles: string[];
  roster: NaWhoRosterEntry[];
  promptPools: NaWhoPromptPoolState[];
  packCursor: number;
  currentPrompt: NaWhoPromptInternal | null;
  roundIndex: number;
  totalRounds: number;
  /** Voter participant id -> target participant id. Secret until reveal! */
  votes: Record<string, string>;
  reveal: NaWhoRoundResultInternal | null;
  defendActive: boolean;
  /** True when the defend spotlight was cut short because all crowned winners left/disconnected or switched to moderating. */
  defendEndedByDisconnect?: boolean;
  /** Why the defend spotlight was cut short (`left` vs host switching to `moderating`). */
  defendEndedReason?: NaWhoDefendEndedReason;
  history: NaWhoRoundResultInternal[];
  paused: boolean;
  participantScores: Record<string, number>;
  previousRanks: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  timesCrowned: Record<string, number>;
  podium: NaWhoPodiumView | null;
  committed: boolean;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return Math.min(max, Math.max(min, rounded));
}

function normalizeDefendSeconds(value: unknown): NaWhoConfig["defendSeconds"] {
  if (
    typeof value === "number" &&
    (NAWHO_DEFEND_SECONDS_OPTIONS as readonly number[]).includes(value)
  ) {
    return value as NaWhoConfig["defendSeconds"];
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return NAWHO_DEFEND_SECONDS_DEFAULT;
  }
  if (value <= 7) return 0;
  if (value <= 17) return 15;
  return 20;
}

function normalizeConfig(input: Partial<NaWhoConfig> | NaWhoConfig): NaWhoConfig {
  const raw: Partial<NaWhoConfig> = input ?? {};
  const packageIds = Array.isArray(raw.packIds)
    ? raw.packIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [...DEFAULT_NAWHO_CONFIG.packIds];
  const candidate = {
    packIds: packageIds.length > 0 ? packageIds : [...DEFAULT_NAWHO_CONFIG.packIds],
    roundCount: clampInt(
      raw.roundCount,
      NAWHO_ROUND_COUNT_MIN,
      NAWHO_ROUND_COUNT_MAX,
      NAWHO_ROUND_COUNT_DEFAULT,
    ),
    voteSeconds: clampInt(
      raw.voteSeconds,
      NAWHO_VOTE_SECONDS_MIN,
      NAWHO_VOTE_SECONDS_MAX,
      NAWHO_VOTE_SECONDS_DEFAULT,
    ),
    defendSeconds: normalizeDefendSeconds(raw.defendSeconds),
    allowSelfVote: typeof raw.allowSelfVote === "boolean" ? raw.allowSelfVote : true,
  };
  const parsed = NaWhoConfigSchema.safeParse(candidate);
  if (parsed.success) {
    return { ...parsed.data, packIds: [...parsed.data.packIds] };
  }
  return { ...DEFAULT_NAWHO_CONFIG, packIds: [...DEFAULT_NAWHO_CONFIG.packIds] };
}

function rosterEntryFromParticipant(p: GameParticipant): NaWhoRosterEntry {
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

function cloneTally(tally: NaWhoTallyInternal): NaWhoTallyInternal {
  return { ...tally, voters: tally.voters.map((voter) => ({ ...voter })) };
}

function cloneRoundResult(result: NaWhoRoundResultInternal): NaWhoRoundResultInternal {
  return {
    ...result,
    prompt: { ...result.prompt },
    winnerIds: [...result.winnerIds],
    tallies: result.tallies.map(cloneTally),
    matchingVoterIds: [...result.matchingVoterIds],
    votes: result.votes.map((vote) => ({ ...vote })),
  };
}

function cloneState(state: NaWhoState): NaWhoState {
  return {
    ...state,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    roster: state.roster.map((entry) => ({ ...entry })),
    promptPools: state.promptPools.map((pool) => ({
      ...pool,
      deck: pool.deck.map((prompt) => ({ ...prompt })),
      discard: pool.discard.map((prompt) => ({ ...prompt })),
    })),
    currentPrompt: state.currentPrompt ? { ...state.currentPrompt } : null,
    votes: { ...state.votes },
    reveal: state.reveal ? cloneRoundResult(state.reveal) : null,
    history: state.history.map(cloneRoundResult),
    participantScores: { ...state.participantScores },
    previousRanks: { ...state.previousRanks },
    participantLastDeltas: { ...state.participantLastDeltas },
    timesCrowned: { ...state.timesCrowned },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
          mainCharacter: state.podium.mainCharacter
            ? {
                ...state.podium.mainCharacter,
                playerIds: [...state.podium.mainCharacter.playerIds],
                names: [...state.podium.mainCharacter.names],
              }
            : null,
        }
      : null,
  };
}

function findRosterEntry(state: NaWhoState, id: string): NaWhoRosterEntry | undefined {
  return state.roster.find((entry) => entry.id === id);
}

function getCompetingRoster(state: NaWhoState): NaWhoRosterEntry[] {
  return state.roster.filter((entry) => entry.competing);
}

/**
 * Players eligible for standings: active competitors plus still-in-room players
 * who already scored before switching to moderating (R3-02).
 */
function getScoredRoster(state: NaWhoState): NaWhoRosterEntry[] {
  return state.roster.filter(
    (entry) => entry.competing || (state.participantScores[entry.id] ?? 0) > 0,
  );
}

function computeRanks(state: NaWhoState): Record<string, number> {
  const ranked = rankScoreEntries(
    getCompetingRoster(state).map((entry) => ({
      id: entry.id,
      score: state.participantScores[entry.id] ?? 0,
    })),
  );
  const ranks: Record<string, number> = {};
  for (const row of ranked) {
    ranks[row.id] = row.rank;
  }
  return ranks;
}

/* -------------------------------------------------------------------------- */
/* Prompt pools (balanced round-robin across selected packs)                  */
/* -------------------------------------------------------------------------- */

interface LoadedPool {
  packId: string;
  title: string;
  prompts: NaWhoPromptInternal[];
}

function toInternalPrompt(item: NaWhoPrompt): NaWhoPromptInternal {
  return {
    id: item.id,
    prompt: item.prompt,
    category: item.category,
    spice: item.spice,
  };
}

function builtinFallbackPrompts(packId?: string): NaWhoPromptInternal[] {
  const pack: ContentPackFull<NaWhoPrompt> | undefined =
    (packId ? NAWHO_BUILTIN_PACKS.find((p) => p.id === packId) : undefined) ??
    NAWHO_BUILTIN_PACKS[0];
  if (!pack) return [];
  return pack.items.map(toInternalPrompt);
}

function loadPromptPools(
  ctx: GameContext,
  config: NaWhoConfig,
): { pools: NaWhoPromptPoolState[]; packTitles: string[] } {
  const seenIds = new Set<string>();
  const loaded: LoadedPool[] = [];
  const titles: string[] = [];

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId !== NAWHO_GAME_ID) return false;
    const prompts: NaWhoPromptInternal[] = [];
    for (const raw of pack.items) {
      const parsed = NaWhoPromptSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      prompts.push(toInternalPrompt(item));
    }
    if (prompts.length === 0) return false;
    loaded.push({ packId: pack.id, title: pack.title, prompts });
    if (!titles.includes(pack.title)) {
      titles.push(pack.title);
    }
    return true;
  };

  for (const packId of config.packIds) {
    addPack(ctx.packs.getPack(packId));
  }

  if (loaded.length === 0) {
    for (const meta of ctx.packs.listPacks(NAWHO_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (loaded.length === 0) {
    for (const packId of config.packIds) {
      const builtin = NAWHO_BUILTIN_PACKS.find((p) => p.id === packId);
      if (builtin && addPack(builtin)) break;
    }
  }

  if (loaded.length === 0) {
    addPack(NAWHO_BUILTIN_PACKS[0]);
  }

  const pools: NaWhoPromptPoolState[] = loaded.map((pool) => ({
    packId: pool.packId,
    title: pool.title,
    deck: shuffleArray(
      pool.prompts.map((prompt) => ({ ...prompt, poolId: pool.packId })),
      ctx.random,
    ),
    discard: [],
  }));

  return { pools, packTitles: titles };
}

function buildFallbackPool(state: NaWhoState, ctx: GameContext): NaWhoPromptPoolState | null {
  const prompts = builtinFallbackPrompts(state.config.packIds[0]);
  if (prompts.length === 0) return null;
  const pack = NAWHO_BUILTIN_PACKS[0];
  const packId = pack?.id ?? "builtin-nawho-chill";
  return {
    packId,
    title: pack?.title ?? "Chill & Relatable",
    deck: shuffleArray(
      prompts.map((prompt) => ({ ...prompt, poolId: packId })),
      ctx.random,
    ),
    discard: [],
  };
}

/** Draws the next prompt in balanced round-robin order across packs. */
function drawPromptFrom(state: NaWhoState, ctx: GameContext): NaWhoPromptInternal | null {
  if (state.promptPools.length === 0) {
    const fallbackPool = buildFallbackPool(state, ctx);
    if (!fallbackPool) return null;
    state.promptPools = [fallbackPool];
  }

  const poolCount = state.promptPools.length;
  if (poolCount === 0) return null;

  const current = state.currentPrompt;
  const currentPoolIndex = current?.poolId
    ? state.promptPools.findIndex((pool) => pool.packId === current.poolId)
    : poolCount === 1
      ? 0
      : -1;

  const refill = (pool: NaWhoPromptPoolState): void => {
    if (pool.deck.length === 0 && pool.discard.length > 0) {
      pool.deck = shuffleArray(pool.discard, ctx.random);
      pool.discard = [];
    }
  };

  let chosenIndex = -1;
  for (let offset = 0; offset < poolCount; offset += 1) {
    const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
    const pool = state.promptPools[idx];
    if (!pool) continue;
    refill(pool);
    if (pool.deck.length > 0) {
      chosenIndex = idx;
      break;
    }
  }

  if (chosenIndex === -1) {
    // Every deck is dry: recycle each pool's own discard pile, and if a pool has no
    // other prompts left, recycle that pool's current prompt too (e.g. a 1-prompt pack).
    for (let idx = 0; idx < poolCount; idx += 1) {
      const pool = state.promptPools[idx];
      if (!pool) continue;
      const recycled = [...pool.deck, ...pool.discard];
      if (current && idx === currentPoolIndex) {
        recycled.push(current);
      }
      if (recycled.length > 0) {
        const seen = new Set<string>();
        pool.deck = shuffleArray(
          recycled.filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          }),
          ctx.random,
        );
        pool.discard = [];
      }
    }
    for (let offset = 0; offset < poolCount; offset += 1) {
      const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
      const pool = state.promptPools[idx];
      if (pool && pool.deck.length > 0) {
        chosenIndex = idx;
        break;
      }
    }
  }

  if (chosenIndex === -1) {
    // No playable prompts exist in any configured pool; never leak a built-in pack
    // into a custom-pack game.
    return null;
  }

  const pool = state.promptPools[chosenIndex];
  if (!pool) return null;
  const prompt = pool.deck.shift();
  if (!prompt) return null;

  if (current && current.id !== prompt.id) {
    const originIndex = currentPoolIndex >= 0 ? currentPoolIndex : chosenIndex;
    const origin = state.promptPools[originIndex] ?? pool;
    if (!origin.discard.some((item) => item.id === current.id)) {
      origin.discard.push({ ...current });
    }
  }
  state.currentPrompt = { ...prompt };
  state.packCursor = (chosenIndex + 1) % poolCount;
  return state.currentPrompt;
}

/* -------------------------------------------------------------------------- */
/* Voting helpers                                                             */
/* -------------------------------------------------------------------------- */

function dropVotesFor(state: NaWhoState, participantId: string): void {
  if (state.votes[participantId] !== undefined) {
    delete state.votes[participantId];
  }
  for (const [voterId, targetId] of Object.entries(state.votes)) {
    if (targetId === participantId) {
      delete state.votes[voterId];
    }
  }
}

function allConnectedVoted(state: NaWhoState): boolean {
  const competing = getCompetingRoster(state);
  if (competing.length === 0) return false;
  const connected = competing.filter((entry) => entry.connected);
  if (connected.length === 0) return false;
  return connected.every((entry) => state.votes[entry.id] !== undefined);
}

function buildRoundResult(state: NaWhoState): NaWhoRoundResultInternal | null {
  const prompt = state.currentPrompt;
  if (!prompt) return null;

  const competing = getCompetingRoster(state);
  const competingById = new Map(competing.map((entry) => [entry.id, entry] as const));

  const validVotes: Array<{ voter: NaWhoRosterEntry; target: NaWhoRosterEntry }> = [];
  for (const [voterId, targetId] of Object.entries(state.votes)) {
    const voter = competingById.get(voterId);
    const target = competingById.get(targetId);
    if (!voter || !target) continue;
    validVotes.push({ voter, target });
  }

  const countByTarget = new Map<string, number>();
  for (const { target } of validVotes) {
    countByTarget.set(target.id, (countByTarget.get(target.id) ?? 0) + 1);
  }

  const totalVotes = validVotes.length;
  let maxVotes = 0;
  for (const count of countByTarget.values()) {
    if (count > maxVotes) maxVotes = count;
  }

  const winnerIds =
    maxVotes > 0
      ? competing
          .filter((entry) => (countByTarget.get(entry.id) ?? 0) === maxVotes)
          .map((entry) => entry.id)
      : [];
  const winnerSet = new Set(winnerIds);

  // Landslide = a SOLE winner captured at least 50% of all votes cast.
  // Exact ties (e.g. 2-2 or a 1-1 two-vote split) are never a landslide.
  const landslide =
    winnerIds.length === 1 && totalVotes >= 2 && maxVotes * 2 >= totalVotes;
  const pointsPerMatchingVoter =
    NAWHO_MATCH_POINTS + (landslide ? NAWHO_LANDSLIDE_BONUS_POINTS : 0);
  const matchingVoterIds = validVotes
    .filter((vote) => winnerSet.has(vote.target.id))
    .map((vote) => vote.voter.id);

  const orderIndex = new Map(competing.map((entry, index) => [entry.id, index] as const));

  const tallies: NaWhoTallyInternal[] = competing
    .filter((entry) => (countByTarget.get(entry.id) ?? 0) > 0)
    .map((entry) => {
      const votesForTarget = validVotes.filter((vote) => vote.target.id === entry.id);
      const voteCount = votesForTarget.length;
      const isWinner = winnerSet.has(entry.id);
      return {
        targetId: entry.id,
        nickname: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        voteCount,
        percent: totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0,
        isWinner,
        voters: votesForTarget.map((vote) => ({
          voterId: vote.voter.id,
          nickname: vote.voter.nickname,
          avatarColor: vote.voter.avatarColor,
          avatarIcon: vote.voter.avatarIcon,
          pointsAwarded: isWinner ? pointsPerMatchingVoter : 0,
        })),
      };
    })
    .sort((a, b) => {
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      return (orderIndex.get(a.targetId) ?? 0) - (orderIndex.get(b.targetId) ?? 0);
    });

  const votes: NaWhoVoteRecordInternal[] = validVotes.map((vote) => ({
    voterId: vote.voter.id,
    voterNickname: vote.voter.nickname,
    voterAvatarColor: vote.voter.avatarColor,
    voterAvatarIcon: vote.voter.avatarIcon,
    targetId: vote.target.id,
    targetNickname: vote.target.nickname,
    pointsAwarded: winnerSet.has(vote.target.id) ? pointsPerMatchingVoter : 0,
  }));

  return {
    roundNumber: state.roundIndex + 1,
    prompt: { ...prompt },
    totalVotes,
    maxVotes,
    winnerIds,
    landslide,
    pointsPerMatchingVoter,
    tallies,
    matchingVoterIds,
    votes,
  };
}

/* -------------------------------------------------------------------------- */
/* Phase transitions                                                          */
/* -------------------------------------------------------------------------- */

function startVoting(
  state: NaWhoState,
  ctx: GameContext,
  effects: GameEffect[],
  options: { drawNewPrompt: boolean },
): boolean {
  if (options.drawNewPrompt || !state.currentPrompt) {
    const drawn = drawPromptFrom(state, ctx);
    if (!drawn) return false;
  }
  state.phase = "voting";
  state.paused = false;
  state.votes = {};
  state.reveal = null;
  state.defendActive = false;
  state.defendEndedByDisconnect = false;
  state.defendEndedReason = undefined;
  state.participantLastDeltas = {};
  state.previousRanks = computeRanks(state);

  effects.push({
    type: "schedule_timer",
    timerId: NAWHO_VOTING_TIMER_ID,
    durationMs: state.config.voteSeconds * 1000,
    label: "Lock in your pick!",
  });
  effects.push({ type: "cue_sound", cue: "turn_start" });
  return true;
}

function closeVoting(state: NaWhoState, effects: GameEffect[]): boolean {
  const result = buildRoundResult(state);
  if (!result) return false;

  for (const voterId of result.matchingVoterIds) {
    state.participantScores[voterId] =
      (state.participantScores[voterId] ?? 0) + result.pointsPerMatchingVoter;
    state.participantLastDeltas[voterId] =
      (state.participantLastDeltas[voterId] ?? 0) + result.pointsPerMatchingVoter;
  }
  for (const winnerId of result.winnerIds) {
    state.timesCrowned[winnerId] = (state.timesCrowned[winnerId] ?? 0) + 1;
  }

  state.reveal = cloneRoundResult(result);
  state.history = [...state.history, result];
  state.phase = "reveal";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: NAWHO_VOTING_TIMER_ID });
  effects.push({ type: "cue_sound", cue: "correct" });

  state.defendEndedByDisconnect = false;
  state.defendEndedReason = undefined;
  const anyWinnerAtTable = result.winnerIds.some((id) => {
    const entry = findRosterEntry(state, id);
    return entry !== undefined && entry.competing && entry.connected;
  });
  if (state.config.defendSeconds > 0 && result.winnerIds.length > 0 && anyWinnerAtTable) {
    state.defendActive = true;
    effects.push({
      type: "schedule_timer",
      timerId: NAWHO_DEFEND_TIMER_ID,
      durationMs: state.config.defendSeconds * 1000,
      label: "Defend Yourself!",
    });
    effects.push({ type: "cue_sound", cue: "turn_start" });
  } else {
    state.defendActive = false;
    if (state.config.defendSeconds > 0 && result.winnerIds.length > 0) {
      // Every crowned winner was already offline at reveal — never arm a dead
      // 15–20s spotlight countdown (R3-11).
      state.defendEndedByDisconnect = true;
      state.defendEndedReason = "left";
    }
  }
  return true;
}

function maybeAutoCloseVoting(state: NaWhoState, effects: GameEffect[]): void {
  if (state.phase !== "voting") return;
  if (state.paused) return;
  if (!allConnectedVoted(state)) return;
  closeVoting(state, effects);
}

function cleanupDefendForDepartedWinners(
  state: NaWhoState,
  effects: GameEffect[],
  reason: NaWhoDefendEndedReason,
): void {
  if (state.phase !== "reveal" || !state.defendActive || !state.reveal) return;
  const anyWinnerStillAtTable = state.reveal.winnerIds.some((id) => {
    const entry = findRosterEntry(state, id);
    return entry !== undefined && entry.competing && entry.connected;
  });
  if (anyWinnerStillAtTable) return;
  state.defendActive = false;
  state.defendEndedByDisconnect = true;
  state.defendEndedReason = reason;
  state.paused = false;
  effects.push({ type: "clear_timer", timerId: NAWHO_DEFEND_TIMER_ID });
}

/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedNawhoMatch(state: NaWhoState, participantId: string): boolean {
  if ((state.participantScores[participantId] ?? 0) > 0) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.timesCrowned[participantId] !== undefined) return true;
  return state.history.some(
    (round) =>
      round.winnerIds.includes(participantId) ||
      round.matchingVoterIds.includes(participantId) ||
      round.tallies.some((tally) => tally.targetId === participantId) ||
      round.votes.some(
        (vote) => vote.voterId === participantId || vote.targetId === participantId,
      ),
  );
}

function computePodiumOutcome(state: NaWhoState): {
  podium: NaWhoPodiumView;
  result: GameFinalResult;
} {
  const scoredRoster = getScoredRoster(state);
  const ranked = rankScoreEntries(
    scoredRoster.map((entry) => ({
      id: entry.id,
      label: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: state.participantScores[entry.id] ?? 0,
      delta: state.participantLastDeltas[entry.id] ?? 0,
    })),
  );

  const standings: GameStandingResult[] = ranked.map((row) => ({
    participantId: row.id,
    rawScore: row.score,
    rank: row.rank,
  }));

  const topScore = ranked[0]?.score ?? 0;
  const winners = ranked.filter((row) => row.score === topScore && topScore > 0);
  const winnerNames = winners.map((row) => row.label);

  let winnerLabel: string;
  let summary: string;
  if (ranked.length === 0) {
    winnerLabel = "Nobody";
    summary = "No one made it to the table.";
  } else if (topScore === 0) {
    winnerLabel = "Pure Vibes";
    summary = "Nobody scored a point — the table was pure chaos.";
  } else if (winnerNames.length <= 1) {
    winnerLabel = winnerNames[0] ?? "Table Shaker";
    summary = `${winnerLabel} read the table best with ${topScore} ${
      topScore === 1 ? "point" : "points"
    }!`;
  } else {
    winnerLabel = winnerNames.join(" & ");
    summary = `${winnerLabel} tied at the top with ${topScore} points!`;
  }

  let maxCrowned = 0;
  for (const entry of scoredRoster) {
    const count = state.timesCrowned[entry.id] ?? 0;
    if (count > maxCrowned) maxCrowned = count;
  }
  const crownedEntries =
    maxCrowned > 0
      ? scoredRoster.filter((entry) => (state.timesCrowned[entry.id] ?? 0) === maxCrowned)
      : [];
  const mainCharacter: NaWhoMainCharacter | null =
    crownedEntries.length > 0
      ? {
          playerIds: crownedEntries.map((entry) => entry.id),
          names: crownedEntries.map((entry) => entry.nickname),
          timesCrowned: maxCrowned,
        }
      : null;

  const roundsPlayed = state.history.length;
  const landslideRounds = state.history.filter((round) => round.landslide).length;
  const totalVotesCast = state.history.reduce((sum, round) => sum + round.totalVotes, 0);

  const highlights: NaWhoPodiumHighlight[] = [
    {
      label: "Main Character of the Night",
      value: mainCharacter
        ? `${mainCharacter.names.join(" & ")} (${mainCharacter.timesCrowned}x crowned)`
        : "Nobody got crowned",
    },
    {
      label: "Landslide Rounds",
      value: `${landslideRounds} of ${roundsPlayed}`,
    },
    {
      label: "Votes Cast",
      value: String(totalVotesCast),
    },
    {
      label: "Rounds Played",
      value: String(roundsPlayed),
    },
  ];

  const podium: NaWhoPodiumView = {
    winnerLabel,
    summary,
    highlights,
    mainCharacter,
    roundsPlayed,
  };

  const result: GameFinalResult = {
    gameId: NAWHO_GAME_ID,
    standings,
    summary,
    highlights,
  };

  return { podium, result };
}

function finishGame(state: NaWhoState, effects: GameEffect[]): void {
  const { podium, result } = computePodiumOutcome(state);
  state.phase = "final_podium";
  state.podium = podium;
  state.reveal = null;
  state.defendActive = false;
  state.defendEndedByDisconnect = false;
  state.defendEndedReason = undefined;
  state.votes = {};
  state.currentPrompt = null;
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
  configInput: NaWhoConfig,
): TransitionResult<NaWhoState> {
  const config = normalizeConfig(configInput);
  const { pools, packTitles } = loadPromptPools(ctx, config);
  const roster = ctx.participants.map(rosterEntryFromParticipant);

  const state: NaWhoState = {
    phase: "intro",
    config,
    packTitles,
    roster,
    promptPools: pools,
    packCursor: 0,
    currentPrompt: null,
    roundIndex: 0,
    totalRounds: config.roundCount,
    votes: {},
    reveal: null,
    defendActive: false,
    history: [],
    paused: false,
    participantScores: {},
    previousRanks: {},
    participantLastDeltas: {},
    timesCrowned: {},
    podium: null,
    committed: false,
  };

  drawPromptFrom(state, ctx);
  return { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: NaWhoState,
  actor: GameActor,
  action: NaWhoAction,
): TransitionResult<NaWhoState> {
  switch (action.type) {
    case "cast_vote":
      return handleCastVote(state, actor, action.targetId);
    case "gm_next":
      return handleGmNext(ctx, state, actor, action.expectedPhase);
    case "gm_skip_prompt":
      return handleGmSkipPrompt(
        ctx,
        state,
        actor,
        action.expectedPhase,
        action.expectedPromptId,
      );
    case "gm_pause_toggle":
      return handleGmPauseToggle(state, actor);
    case "gm_end_defend":
      return handleGmEndDefend(state, actor);
    default:
      return { state, error: "Unknown Na Who action." };
  }
}

function handleCastVote(
  state: NaWhoState,
  actor: GameActor,
  targetId: string,
): TransitionResult<NaWhoState> {
  if (state.phase !== "voting") {
    return { state, error: "Voting is not open right now." };
  }
  if (state.paused) {
    return { state, error: "The round is paused — wait for the host to resume." };
  }
  const voter = findRosterEntry(state, actor.participantId);
  if (!voter || !voter.competing) {
    return { state, error: "Only players at the table can vote." };
  }
  if (!voter.connected) {
    return { state, error: "Reconnect before locking in your pick." };
  }
  const target = findRosterEntry(state, targetId);
  if (!target || !target.competing) {
    return { state, error: "That player is not at the table." };
  }
  if (target.id === voter.id && !state.config.allowSelfVote) {
    return { state, error: "Self-votes are turned off for this game." };
  }

  const next = cloneState(state);
  next.votes = { ...next.votes, [voter.id]: target.id };
  const effects: GameEffect[] = [];

  if (allConnectedVoted(next)) {
    closeVoting(next, effects);
  }

  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleGmNext(
  ctx: GameContext,
  state: NaWhoState,
  actor: GameActor,
  expectedPhase?: NaWhoPhase,
): TransitionResult<NaWhoState> {
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    return { state };
  }
  if (!actor.isGm) {
    return { state, error: "Only a GM can advance the game." };
  }

  switch (state.phase) {
    case "intro": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      if (!startVoting(next, ctx, effects, { drawNewPrompt: false })) {
        return { state, error: "No Na Who prompts are available." };
      }
      return { state: next, effects };
    }
    case "voting": {
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      if (!closeVoting(next, effects)) {
        return { state, error: "No prompt is active right now." };
      }
      return { state: next, effects };
    }
    case "reveal": {
      const next = cloneState(state);
      if (next.roundIndex + 1 < next.totalRounds) {
        const effects: GameEffect[] = [{ type: "clear_all_timers" }];
        next.roundIndex += 1;
        if (!startVoting(next, ctx, effects, { drawNewPrompt: true })) {
          return { state, error: "No Na Who prompts are available." };
        }
        return { state: next, effects };
      }
      const effects: GameEffect[] = [];
      finishGame(next, effects);
      return { state: next, effects };
    }
    case "final_podium":
      return { state, error: "The game is already finished." };
    default:
      return { state, error: "Unknown game phase." };
  }
}

function handleGmSkipPrompt(
  ctx: GameContext,
  state: NaWhoState,
  actor: GameActor,
  expectedPhase?: NaWhoPhase,
  expectedPromptId?: string,
): TransitionResult<NaWhoState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can skip the prompt." };
  }
  if (expectedPhase !== undefined && expectedPhase !== state.phase) {
    // Stale tap from an earlier phase — ignore quietly (R3-10).
    return { state };
  }
  if (expectedPromptId !== undefined && expectedPromptId !== state.currentPrompt?.id) {
    // Stale double-tap on the previous prompt — ignore quietly (R3-10).
    return { state };
  }
  if (state.phase !== "intro" && state.phase !== "voting") {
    return { state, error: "Prompts can only be skipped before the reveal." };
  }

  const next = cloneState(state);
  const drawn = drawPromptFrom(next, ctx);
  if (!drawn) {
    return { state, error: "No Na Who prompts are available." };
  }
  next.votes = {};
  next.reveal = null;
  next.defendActive = false;
  next.defendEndedByDisconnect = false;
  next.defendEndedReason = undefined;
  next.paused = false;

  const effects: GameEffect[] = [{ type: "cue_sound", cue: "skip" }];
  if (next.phase === "voting") {
    effects.push({ type: "clear_timer", timerId: NAWHO_VOTING_TIMER_ID });
    effects.push({
      type: "schedule_timer",
      timerId: NAWHO_VOTING_TIMER_ID,
      durationMs: next.config.voteSeconds * 1000,
      label: "Lock in your pick!",
    });
  }
  return { state: next, effects };
}

function handleGmPauseToggle(
  state: NaWhoState,
  actor: GameActor,
): TransitionResult<NaWhoState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume timers." };
  }
  if (state.phase === "voting") {
    const next = cloneState(state);
    next.paused = !next.paused;
    if (next.paused) {
      return {
        state: next,
        effects: [{ type: "pause_timer", timerId: NAWHO_VOTING_TIMER_ID }],
      };
    }
    const effects: GameEffect[] = [];
    maybeAutoCloseVoting(next, effects);
    if (next.phase === "voting") {
      effects.unshift({ type: "resume_timer", timerId: NAWHO_VOTING_TIMER_ID });
    }
    return { state: next, effects };
  }
  if (state.phase === "reveal" && state.defendActive && state.config.defendSeconds > 0) {
    const next = cloneState(state);
    next.paused = !next.paused;
    return {
      state: next,
      effects: [
        {
          type: next.paused ? "pause_timer" : "resume_timer",
          timerId: NAWHO_DEFEND_TIMER_ID,
        },
      ],
    };
  }
  return { state, error: "There is no active timer to pause right now." };
}

function handleGmEndDefend(
  state: NaWhoState,
  actor: GameActor,
): TransitionResult<NaWhoState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can end the defend countdown." };
  }
  if (state.phase !== "reveal" || !state.defendActive) {
    return { state, error: "No defend countdown is running right now." };
  }
  const next = cloneState(state);
  next.defendActive = false;
  next.defendEndedByDisconnect = false;
  // Distinguish a host-ended spotlight from a natural timer expiry.
  next.defendEndedReason = "host";
  next.paused = false;
  return {
    state: next,
    effects: [
      { type: "clear_timer", timerId: NAWHO_DEFEND_TIMER_ID },
      { type: "cue_sound", cue: "buzz" },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(state: NaWhoState, timerId: string): TransitionResult<NaWhoState> {
  if (timerId === NAWHO_VOTING_TIMER_ID) {
    if (state.phase !== "voting" || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    const effects: GameEffect[] = [];
    if (!closeVoting(next, effects)) return { state };
    return { state: next, effects };
  }
  if (timerId === NAWHO_DEFEND_TIMER_ID) {
    if (state.phase !== "reveal" || !state.defendActive || state.paused) {
      return { state };
    }
    const next = cloneState(state);
    next.defendActive = false;
    next.defendEndedByDisconnect = false;
    next.defendEndedReason = undefined;
    next.paused = false;
    return {
      state: next,
      effects: [{ type: "cue_sound", cue: "buzz" }],
    };
  }
  return { state };
}

export function handleParticipantChange(
  ctx: GameContext,
  state: NaWhoState,
  event: ParticipantEvent,
): TransitionResult<NaWhoState> {
  void ctx;
  switch (event.type) {
    case "joined":
    case "profile_updated": {
      const next = cloneState(state);
      const incoming = rosterEntryFromParticipant(event.participant);
      const existingIndex = next.roster.findIndex((entry) => entry.id === incoming.id);
      const effects: GameEffect[] = [];
      if (existingIndex >= 0) {
        const previous = next.roster[existingIndex];
        if (next.phase === "final_podium" && previous) {
          incoming.competing = previous.competing;
        }
        next.roster[existingIndex] = incoming;
        if (previous?.competing && !incoming.competing) {
          dropVotesFor(next, incoming.id);
          cleanupDefendForDepartedWinners(
            next,
            effects,
            incoming.isGm && incoming.gmMode === "moderating" ? "moderating" : "left",
          );
        }
      } else {
        if (next.phase === "final_podium") incoming.competing = false;
        next.roster.push(incoming);
      }
      maybeAutoCloseVoting(next, effects);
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
      if (event.type === "disconnected") {
        // Don't close voting just because an un-voted player hit a reload/network blip;
        // let the timer run so they can reconnect and vote. Only auto-close if they had
        // already voted (or were not competing) and everyone else is done.
        const hadVoted = next.votes[event.participantId] !== undefined;
        if (hadVoted || !entry.competing) {
          maybeAutoCloseVoting(next, effects);
        }
        cleanupDefendForDepartedWinners(next, effects, "left");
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
        next.phase === "final_podium" &&
        desiredCompeting &&
        !wasCompeting &&
        !hasPlayedNawhoMatch(state, entry.id)
          ? false
          : desiredCompeting;
      const effects: GameEffect[] = [];

      if (wasCompeting && !entry.competing) {
        dropVotesFor(next, entry.id);
        cleanupDefendForDepartedWinners(
          next,
          effects,
          entry.isGm && entry.gmMode === "moderating" ? "moderating" : "left",
        );
      }
      maybeAutoCloseVoting(next, effects);
      if (next.phase === "final_podium") {
        next.podium = computePodiumOutcome(next).podium;
      }
      return { state: next, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      const next = cloneState(state);
      const participantId = event.participantId;
      next.roster = next.roster.filter((p) => p.id !== participantId);
      dropVotesFor(next, participantId);
      const effects: GameEffect[] = [];
      cleanupDefendForDepartedWinners(next, effects, "left");
      maybeAutoCloseVoting(next, effects);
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
/* Projection helpers (strict secret vote isolation)                          */
/* -------------------------------------------------------------------------- */

function projectPrompt(prompt: NaWhoPromptInternal | null): NaWhoPromptPublic | null {
  if (!prompt) return null;
  return {
    id: prompt.id,
    prompt: prompt.prompt,
    category: prompt.category,
    spice: prompt.spice,
  };
}

function buildModeratorTally(state: NaWhoState): NaWhoModeratorTally {
  const competing = getCompetingRoster(state);
  const competingById = new Map(competing.map((entry) => [entry.id, entry] as const));
  const votes: NaWhoModeratorVoteEntry[] = [];
  const countsMap = new Map<string, number>();

  for (const [voterId, targetId] of Object.entries(state.votes)) {
    const voter = competingById.get(voterId);
    const target = competingById.get(targetId);
    if (!voter || !target) continue;
    votes.push({
      voterId: voter.id,
      voterNickname: voter.nickname,
      targetId: target.id,
      targetNickname: target.nickname,
    });
    countsMap.set(target.id, (countsMap.get(target.id) ?? 0) + 1);
  }

  const orderIndex = new Map(competing.map((entry, index) => [entry.id, index] as const));
  const counts: NaWhoModeratorTargetCount[] = competing
    .filter((entry) => (countsMap.get(entry.id) ?? 0) > 0)
    .map((entry) => ({
      targetId: entry.id,
      targetNickname: entry.nickname,
      count: countsMap.get(entry.id) ?? 0,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return (orderIndex.get(a.targetId) ?? 0) - (orderIndex.get(b.targetId) ?? 0);
    });

  return { totalVotes: votes.length, votes, counts };
}

function projectReveal(
  state: NaWhoState,
  isParticipant: boolean,
  participantId: string | null,
): NaWhoRevealPublic | null {
  if (state.phase !== "reveal" || !state.reveal) return null;
  const result = state.reveal;
  const winnerSet = new Set(result.winnerIds);
  const matchingSet = new Set(result.matchingVoterIds);

  const tallies: NaWhoTargetTally[] = result.tallies.map((tally) => {
    const voters: NaWhoVoterChip[] = tally.voters.map((voter) => ({
      voterId: voter.voterId,
      nickname: voter.nickname,
      avatarColor: voter.avatarColor,
      avatarIcon: voter.avatarIcon,
      pointsAwarded: voter.pointsAwarded,
    }));
    return {
      targetId: tally.targetId,
      nickname: tally.nickname,
      avatarColor: tally.avatarColor,
      avatarIcon: tally.avatarIcon,
      voteCount: tally.voteCount,
      percent: tally.percent,
      isWinner: tally.isWinner,
      voters,
      voterIds: voters.map((voter) => voter.voterId),
      voterNames: voters.map((voter) => voter.nickname),
    };
  });

  const winners: NaWhoWinnerSummary[] = result.tallies
    .filter((tally) => tally.isWinner)
    .map((tally) => ({
      id: tally.targetId,
      nickname: tally.nickname,
      avatarColor: tally.avatarColor,
      avatarIcon: tally.avatarIcon,
      voteCount: tally.voteCount,
      percent: tally.percent,
    }));

  const myPointsAwarded =
    isParticipant && participantId !== null && matchingSet.has(participantId)
      ? result.pointsPerMatchingVoter
      : 0;
  const iMatchedWinner =
    isParticipant && participantId !== null ? matchingSet.has(participantId) : false;
  const iAmWinner =
    isParticipant && participantId !== null ? winnerSet.has(participantId) : false;

  return {
    roundNumber: result.roundNumber,
    prompt: { ...result.prompt },
    totalVotes: result.totalVotes,
    maxVotes: result.maxVotes,
    winnerIds: [...result.winnerIds],
    winners,
    landslide: result.landslide,
    pointsPerMatchingVoter: result.pointsPerMatchingVoter,
    tallies,
    matchingVoterIds: [...result.matchingVoterIds],
    myPointsAwarded,
    iMatchedWinner,
    iAmWinner,
  };
}

function projectDefend(
  state: NaWhoState,
  isParticipant: boolean,
  participantId: string | null,
): NaWhoDefendPublic | null {
  if (state.phase !== "reveal" || !state.reveal) return null;
  if (state.config.defendSeconds <= 0) return null;
  if (state.reveal.winnerIds.length === 0) return null;
  const allWinners = state.reveal.tallies.filter((tally) => tally.isWinner);
  // Only seated, connected winners are actually on the spot: once a tied winner
  // is kicked/disconnected the spotlight banner should drop them immediately.
  const seatedWinners = allWinners.filter((tally) => {
    const entry = findRosterEntry(state, tally.targetId);
    return entry !== undefined && entry.competing && entry.connected;
  });
  // If nobody is left to defend, keep the full crowned snapshot for the ended banner.
  const defending = seatedWinners.length > 0 ? seatedWinners : allWinners;
  const seatedWinnerIds = new Set(seatedWinners.map((tally) => tally.targetId));
  const endedReason: NaWhoDefendEndedReason | undefined =
    state.defendEndedReason ?? (state.defendEndedByDisconnect === true ? "left" : undefined);
  return {
    active: state.defendActive,
    endedByDisconnect: state.defendEndedByDisconnect === true,
    ...(endedReason !== undefined ? { endedReason } : {}),
    winnerIds: defending.map((tally) => tally.targetId),
    winnerNames: defending.map((tally) => tally.nickname),
    seconds: state.config.defendSeconds,
    iAmDefending: isParticipant && participantId !== null && seatedWinnerIds.has(participantId),
  };
}

function projectPodium(state: NaWhoState): NaWhoPodiumView | null {
  if (state.phase !== "final_podium" || !state.podium) return null;
  return {
    winnerLabel: state.podium.winnerLabel,
    summary: state.podium.summary,
    highlights: state.podium.highlights.map((highlight) => ({ ...highlight })),
    mainCharacter: state.podium.mainCharacter
      ? {
          playerIds: [...state.podium.mainCharacter.playerIds],
          names: [...state.podium.mainCharacter.names],
          timesCrowned: state.podium.mainCharacter.timesCrowned,
        }
      : null,
    roundsPlayed: state.podium.roundsPlayed,
  };
}

export function projectState(state: NaWhoState, viewer: StateViewer): NaWhoView {
  const isParticipant = viewer.kind === "participant";
  const moderating = isModeratingGm(viewer);
  const anyGm = isAnyGm(viewer);
  const participantId = isParticipant ? viewer.participantId : null;
  const viewerEntry = participantId ? findRosterEntry(state, participantId) : undefined;
  const isCompeting = isParticipant
    ? viewerEntry
      ? viewerEntry.competing
      : isCompetingParticipant({ isGm: viewer.isGm, gmMode: viewer.gmMode })
    : false;

  const competing = getCompetingRoster(state);
  const competingIds = new Set(competing.map((entry) => entry.id));

  const eligibleVoterIds =
    state.phase === "voting"
      ? competing.filter((entry) => entry.connected).map((entry) => entry.id)
      : [];
  const eligibleVoterIdSet = new Set(eligibleVoterIds);
  // Only connected competing voters count toward the lock-in tally, matching
  // eligibleVoterIds, so votedCount can never exceed eligibleVoterCount (R2-4).
  const votedIds =
    state.phase === "voting"
      ? competing
          .filter((entry) => {
            if (!eligibleVoterIdSet.has(entry.id)) return false;
            const targetId = state.votes[entry.id];
            return targetId !== undefined && competingIds.has(targetId);
          })
          .map((entry) => entry.id)
      : [];

  let myVoteTargetId: string | null = null;
  if (state.phase === "voting" && participantId !== null && isCompeting) {
    const candidate = state.votes[participantId];
    if (candidate !== undefined && competingIds.has(candidate)) {
      myVoteTargetId = candidate;
    }
  }

  const canVote =
    state.phase === "voting" &&
    !state.paused &&
    isParticipant &&
    viewerEntry !== undefined &&
    viewerEntry.competing &&
    viewerEntry.connected;

  const moderatorTally =
    moderating && state.phase === "voting" ? buildModeratorTally(state) : null;

  const players: NaWhoPlayerPublic[] = getScoredRoster(state).map((entry) => ({
    id: entry.id,
    nickname: entry.nickname,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
    isGm: entry.isGm,
    gmMode: entry.gmMode,
    isCompeting: entry.competing,
    connected: entry.connected,
    score: state.participantScores[entry.id] ?? 0,
    lastDelta: state.participantLastDeltas[entry.id] ?? 0,
    timesCrowned: state.timesCrowned[entry.id] ?? 0,
  }));

  const promptSource =
    state.phase === "reveal" && state.reveal ? state.reveal.prompt : state.currentPrompt;

  return {
    phase: state.phase,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    paused: state.paused,
    prompt: state.phase === "final_podium" ? null : projectPrompt(promptSource),
    players,
    isCompeting,
    hasVoted: myVoteTargetId !== null,
    myVoteTargetId,
    canVote,
    votedIds,
    votedCount: votedIds.length,
    eligibleVoterIds,
    eligibleVoterCount: eligibleVoterIds.length,
    moderatorTally,
    reveal: projectReveal(state, isParticipant, participantId),
    defend: projectDefend(state, isParticipant, participantId),
    podium: projectPodium(state),
    canActAsGm: anyGm,
    isModerating: moderating,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: NaWhoState): LeaderboardSnapshot {
  const ranked = rankScoreEntries(
    getScoredRoster(state).map((entry) => ({
      id: entry.id,
      label: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: state.participantScores[entry.id] ?? 0,
      delta: state.participantLastDeltas[entry.id] ?? 0,
      timesCrowned: state.timesCrowned[entry.id] ?? 0,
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
    meta: { timesCrowned: row.timesCrowned },
  }));

  return {
    title: "Na Who? Standings",
    ...(state.packTitles.length > 0 ? { subtitle: state.packTitles.join(" · ") } : {}),
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: NaWhoState): boolean {
  return state.phase === "final_podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const nawhoServerModule: ServerGameModule<
  NaWhoConfig,
  NaWhoState,
  NaWhoAction,
  NaWhoView
> = defineServerGameModule({
  manifest: NAWHO_MANIFEST,
  configSchema: NaWhoConfigSchema as unknown as z.ZodType<NaWhoConfig>,
  defaultConfig: DEFAULT_NAWHO_CONFIG,
  actionSchema: NaWhoActionSchema,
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
