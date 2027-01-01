import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackFull,
  DoOrDrinkCard,
  DoOrDrinkCardType,
  GmMode,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import { DoOrDrinkCardSchema } from "@raucous/shared";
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
  DEFAULT_DOORDRINK_CONFIG,
  DOORDRINK_GAME_ID,
  DOORDRINK_MANIFEST,
  DOORDRINK_ROUND_COUNT_DEFAULT,
  DOORDRINK_ROUND_COUNT_MAX,
  DOORDRINK_ROUND_COUNT_MIN,
  DOORDRINK_SOLO_DARE_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_THRESHOLD,
  DOORDRINK_TABLE_SAFE_POINTS,
  DOORDRINK_TURN_SECONDS_DEFAULT,
  DOORDRINK_TURN_SECONDS_OPTIONS,
  DOORDRINK_TURN_TIMER_ID,
  DoOrDrinkActionSchema,
  DoOrDrinkConfigSchema,
  doOrDrinkCardPrompt,
  doOrDrinkShotChampionLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTotalCounterLabel,
  doOrDrinkUnitLabel,
} from "../shared/index.js";
import type {
  DoOrDrinkAction,
  DoOrDrinkAward,
  DoOrDrinkCardPublic,
  DoOrDrinkConfig,
  DoOrDrinkPhase,
  DoOrDrinkPlayerPublic,
  DoOrDrinkPodiumHighlight,
  DoOrDrinkPodiumView,
  DoOrDrinkReaction,
  DoOrDrinkReactionPublic,
  DoOrDrinkRoundResultPublic,
  DoOrDrinkSoloChoice,
  DoOrDrinkTableChoice,
  DoOrDrinkTableEntryPublic,
  DoOrDrinkView,
  DoOrDrinkViewerIdentity,
} from "../shared/index.js";
import { DOORDRINK_BUILTIN_PACKS } from "./packs.js";

export { DOORDRINK_TURN_TIMER_ID };

/* -------------------------------------------------------------------------- */
/* Internal state                                                             */
/* -------------------------------------------------------------------------- */

export interface DoOrDrinkRosterEntry {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  competing: boolean;
  connected: boolean;
}

export interface DoOrDrinkCardPoolState {
  packId: string;
  title: string;
  deck: DoOrDrinkCard[];
  discard: DoOrDrinkCard[];
}

export interface DoOrDrinkSoloResolutionInternal {
  choice: DoOrDrinkSoloChoice;
  byParticipantId: string;
  byGmOverride: boolean;
  timedOut: boolean;
}

export interface DoOrDrinkTableEntryInternal {
  playerId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  choice: DoOrDrinkTableChoice | "none";
  pointsAwarded: number;
  shotsTaken: number;
}

export interface DoOrDrinkRoundResultInternal {
  roundNumber: number;
  card: DoOrDrinkCard;
  type: DoOrDrinkCardType;
  spotlightPlayerId: string | null;
  spotlightNickname: string | null;
  soloChoice: DoOrDrinkSoloChoice | null;
  soloByGmOverride: boolean;
  soloResolvedByParticipantId: string | null;
  timedOut: boolean;
  pointsAwarded: number;
  shotsTaken: number;
  daresCompleted: boolean;
  tableEntries: DoOrDrinkTableEntryInternal[];
  safeCount: number;
  shotCount: number;
  missedCount: number;
}

export interface DoOrDrinkState {
  phase: DoOrDrinkPhase;
  config: DoOrDrinkConfig;
  packTitles: string[];
  roster: DoOrDrinkRosterEntry[];
  cardPools: DoOrDrinkCardPoolState[];
  packCursor: number;
  currentCard: DoOrDrinkCard | null;
  currentCardPoolIndex: number | null;
  roundIndex: number;
  totalRounds: number;
  /** Shuffled round-robin order for Solo Hot-Seat turns. */
  turnOrder: string[];
  spotlightCursor: number;
  spotlightPlayerId: string | null;
  soloResolution: DoOrDrinkSoloResolutionInternal | null;
  /** Participant id -> table choice. Secret until `card_result`! */
  tableResponses: Record<string, DoOrDrinkTableChoice>;
  /** Participant id -> latest live reaction for the current card. */
  reactions: Record<string, DoOrDrinkReaction>;
  roundResult: DoOrDrinkRoundResultInternal | null;
  history: DoOrDrinkRoundResultInternal[];
  paused: boolean;
  participantScores: Record<string, number>;
  previousRanks: Record<string, number>;
  participantLastDeltas: Record<string, number>;
  daresCompleted: Record<string, number>;
  shotsTaken: Record<string, number>;
  podium: DoOrDrinkPodiumView | null;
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

function normalizeTurnSeconds(value: unknown): DoOrDrinkConfig["turnSeconds"] {
  if (
    typeof value === "number" &&
    (DOORDRINK_TURN_SECONDS_OPTIONS as readonly number[]).includes(value)
  ) {
    return value as DoOrDrinkConfig["turnSeconds"];
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DOORDRINK_TURN_SECONDS_DEFAULT;
  }
  if (value <= 0) return 0;
  if (value <= 37) return 30;
  if (value <= 52) return 45;
  return 60;
}

function normalizeConfig(input: Partial<DoOrDrinkConfig> | DoOrDrinkConfig): DoOrDrinkConfig {
  const raw: Partial<DoOrDrinkConfig> = input ?? {};
  const packageIds = Array.isArray(raw.packIds)
    ? raw.packIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [...DEFAULT_DOORDRINK_CONFIG.packIds];
  const candidate = {
    packIds: packageIds.length > 0 ? packageIds : [...DEFAULT_DOORDRINK_CONFIG.packIds],
    roundCount: clampInt(
      raw.roundCount,
      DOORDRINK_ROUND_COUNT_MIN,
      DOORDRINK_ROUND_COUNT_MAX,
      DOORDRINK_ROUND_COUNT_DEFAULT,
    ),
    turnSeconds: normalizeTurnSeconds(raw.turnSeconds),
    nonAlcoholMode: typeof raw.nonAlcoholMode === "boolean" ? raw.nonAlcoholMode : false,
    includeTableCards: typeof raw.includeTableCards === "boolean" ? raw.includeTableCards : true,
  };
  const parsed = DoOrDrinkConfigSchema.safeParse(candidate);
  if (parsed.success) {
    return { ...parsed.data, packIds: [...parsed.data.packIds] };
  }
  return { ...DEFAULT_DOORDRINK_CONFIG, packIds: [...DEFAULT_DOORDRINK_CONFIG.packIds] };
}

function rosterEntryFromParticipant(p: GameParticipant): DoOrDrinkRosterEntry {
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

function cloneCard(card: DoOrDrinkCard): DoOrDrinkCard {
  return {
    id: card.id,
    type: card.type,
    prompt: card.prompt,
    shots: card.shots,
    category: card.category,
    spice: card.spice,
    ...(card.altNonAlcohol !== undefined ? { altNonAlcohol: card.altNonAlcohol } : {}),
  };
}

function cloneTableEntry(entry: DoOrDrinkTableEntryInternal): DoOrDrinkTableEntryInternal {
  return { ...entry };
}

function cloneRoundResult(result: DoOrDrinkRoundResultInternal): DoOrDrinkRoundResultInternal {
  return {
    ...result,
    card: cloneCard(result.card),
    tableEntries: result.tableEntries.map(cloneTableEntry),
  };
}

function cloneState(state: DoOrDrinkState): DoOrDrinkState {
  return {
    ...state,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    roster: state.roster.map((entry) => ({ ...entry })),
    cardPools: state.cardPools.map((pool) => ({
      ...pool,
      deck: pool.deck.map(cloneCard),
      discard: pool.discard.map(cloneCard),
    })),
    currentCard: state.currentCard ? cloneCard(state.currentCard) : null,
    turnOrder: [...state.turnOrder],
    soloResolution: state.soloResolution ? { ...state.soloResolution } : null,
    tableResponses: { ...state.tableResponses },
    reactions: { ...state.reactions },
    roundResult: state.roundResult ? cloneRoundResult(state.roundResult) : null,
    history: state.history.map(cloneRoundResult),
    participantScores: { ...state.participantScores },
    previousRanks: { ...state.previousRanks },
    participantLastDeltas: { ...state.participantLastDeltas },
    daresCompleted: { ...state.daresCompleted },
    shotsTaken: { ...state.shotsTaken },
    podium: state.podium
      ? {
          ...state.podium,
          highlights: state.podium.highlights.map((h) => ({ ...h })),
          bravest: state.podium.bravest
            ? {
                ...state.podium.bravest,
                playerIds: [...state.podium.bravest.playerIds],
                names: [...state.podium.bravest.names],
              }
            : null,
          shotChampion: state.podium.shotChampion
            ? {
                ...state.podium.shotChampion,
                playerIds: [...state.podium.shotChampion.playerIds],
                names: [...state.podium.shotChampion.names],
              }
            : null,
        }
      : null,
  };
}

function findRosterEntry(state: DoOrDrinkState, id: string): DoOrDrinkRosterEntry | undefined {
  return state.roster.find((entry) => entry.id === id);
}

function getCompetingRoster(state: DoOrDrinkState): DoOrDrinkRosterEntry[] {
  return state.roster.filter((entry) => entry.competing);
}

/**
 * Players eligible for standings: active competitors plus still-in-room players
 * who already scored before switching to moderating (R3-02).
 */
function getScoredRoster(state: DoOrDrinkState): DoOrDrinkRosterEntry[] {
  return state.roster.filter(
    (entry) => entry.competing || (state.participantScores[entry.id] ?? 0) > 0,
  );
}

function computeRanks(state: DoOrDrinkState): Record<string, number> {
  const ranked = rankScoreEntries(
    getScoredRoster(state).map((entry) => ({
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
/* Card pools (balanced round-robin across selected packs)                    */
/* -------------------------------------------------------------------------- */

interface LoadedPool {
  packId: string;
  title: string;
  cards: DoOrDrinkCard[];
}

function toInternalCard(item: DoOrDrinkCard): DoOrDrinkCard {
  return cloneCard(item);
}

function builtinFallbackCards(packId?: string, includeTableCards = true): DoOrDrinkCard[] {
  const pack: ContentPackFull<DoOrDrinkCard> | undefined =
    (packId ? DOORDRINK_BUILTIN_PACKS.find((p) => p.id === packId) : undefined) ??
    DOORDRINK_BUILTIN_PACKS[0];
  if (!pack) return [];
  return pack.items
    .filter((card) => includeTableCards || card.type === "solo")
    .map(toInternalCard);
}

function loadCardPools(
  ctx: GameContext,
  config: DoOrDrinkConfig,
): { pools: DoOrDrinkCardPoolState[]; packTitles: string[]; keptTableOnlyPack: boolean } {
  const seenIds = new Set<string>();
  const loaded: LoadedPool[] = [];
  const titles: string[] = [];
  let keptTableOnlyPack = false;

  const addPack = (
    pack: ContentPackFull | null | undefined,
    options: { keepTableOnly?: boolean } = {},
  ): boolean => {
    if (!pack) return false;
    if (pack.gameId !== DOORDRINK_GAME_ID) return false;
    const parsedCards: DoOrDrinkCard[] = [];
    for (const raw of pack.items) {
      const parsed = DoOrDrinkCardSchema.safeParse(raw);
      if (!parsed.success) continue;
      parsedCards.push(parsed.data);
    }
    let candidates = config.includeTableCards
      ? parsedCards
      : parsedCards.filter((item) => item.type !== "table");
    // A selected pack that only has Table-Wide cards shouldn't silently vanish
    // (which used to fall back to an unselected built-in pack). Keep its cards
    // and tell the host via a toast.
    if (
      !config.includeTableCards &&
      candidates.length === 0 &&
      parsedCards.length > 0 &&
      options.keepTableOnly
    ) {
      candidates = parsedCards;
      keptTableOnlyPack = true;
    }
    const cards: DoOrDrinkCard[] = [];
    for (const item of candidates) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      cards.push(toInternalCard(item));
    }
    if (cards.length === 0) return false;
    loaded.push({ packId: pack.id, title: pack.title, cards });
    if (!titles.includes(pack.title)) {
      titles.push(pack.title);
    }
    return true;
  };

  for (const packId of config.packIds) {
    addPack(ctx.packs.getPack(packId), { keepTableOnly: true });
  }

  if (loaded.length === 0) {
    for (const meta of ctx.packs.listPacks(DOORDRINK_GAME_ID)) {
      if (addPack(ctx.packs.getPack(meta.id))) break;
    }
  }

  if (loaded.length === 0) {
    for (const packId of config.packIds) {
      const builtin = DOORDRINK_BUILTIN_PACKS.find((p) => p.id === packId);
      if (builtin && addPack(builtin, { keepTableOnly: true })) break;
    }
  }

  if (loaded.length === 0) {
    addPack(DOORDRINK_BUILTIN_PACKS[0]);
  }

  const pools: DoOrDrinkCardPoolState[] = loaded.map((pool) => ({
    packId: pool.packId,
    title: pool.title,
    deck: shuffleArray(pool.cards, ctx.random),
    discard: [],
  }));

  return { pools, packTitles: titles, keptTableOnlyPack };
}

function buildFallbackPool(state: DoOrDrinkState, ctx: GameContext): DoOrDrinkCardPoolState | null {
  const cards = builtinFallbackCards(state.config.packIds[0], state.config.includeTableCards);
  if (cards.length === 0) return null;
  const pack = DOORDRINK_BUILTIN_PACKS[0];
  return {
    packId: pack?.id ?? "builtin-doordrink-naija-chill",
    title: pack?.title ?? "Naija Warm-Up",
    deck: shuffleArray(cards, ctx.random),
    discard: [],
  };
}

/** Draws the next card in balanced round-robin order across selected packs. */
function drawCardFrom(state: DoOrDrinkState, ctx: GameContext): DoOrDrinkCard | null {
  if (state.currentCard && state.currentCardPoolIndex !== null) {
    const previousPool = state.cardPools[state.currentCardPoolIndex];
    if (previousPool) previousPool.discard.push(cloneCard(state.currentCard));
  }
  state.currentCard = null;
  state.currentCardPoolIndex = null;

  if (state.cardPools.length === 0) {
    const fallbackPool = buildFallbackPool(state, ctx);
    if (!fallbackPool) return null;
    state.cardPools = [fallbackPool];
    state.currentCardPoolIndex = null;
  }

  const poolCount = state.cardPools.length;
  if (poolCount === 0) return null;

  const refill = (pool: DoOrDrinkCardPoolState): void => {
    if (pool.deck.length === 0 && pool.discard.length > 0) {
      pool.deck = shuffleArray(pool.discard, ctx.random);
      pool.discard = [];
    }
  };

  let chosenIndex = -1;
  for (let offset = 0; offset < poolCount; offset += 1) {
    const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
    const pool = state.cardPools[idx];
    if (!pool) continue;
    refill(pool);
    if (pool.deck.length > 0) {
      chosenIndex = idx;
      break;
    }
  }

  if (chosenIndex === -1) {
    for (const pool of state.cardPools) {
      if (pool.discard.length > 0) {
        pool.deck = shuffleArray([...pool.deck, ...pool.discard], ctx.random);
        pool.discard = [];
      }
    }
    for (let offset = 0; offset < poolCount; offset += 1) {
      const idx = (((state.packCursor % poolCount) + offset) % poolCount + poolCount) % poolCount;
      const pool = state.cardPools[idx];
      if (pool && pool.deck.length > 0) {
        chosenIndex = idx;
        break;
      }
    }
  }

  if (chosenIndex === -1) {
    const fallbackCards = builtinFallbackCards(
      state.config.packIds[0],
      state.config.includeTableCards,
    );
    const targetPool = state.cardPools[0];
    if (!targetPool || fallbackCards.length === 0) return null;
    targetPool.deck = shuffleArray(fallbackCards, ctx.random);
    chosenIndex = 0;
  }

  const pool = state.cardPools[chosenIndex];
  if (!pool) return null;
  const card = pool.deck.shift();
  if (!card) return null;

  state.currentCard = cloneCard(card);
  state.currentCardPoolIndex = chosenIndex;
  state.packCursor = (chosenIndex + 1) % poolCount;
  return state.currentCard;
}

/* -------------------------------------------------------------------------- */
/* Turn rotation & round lifecycle                                            */
/* -------------------------------------------------------------------------- */

function pickNextSpotlight(state: DoOrDrinkState): string | null {
  const order = state.turnOrder;
  const count = order.length;
  if (count === 0) return null;

  let preferredIndex = -1;
  let fallbackIndex = -1;
  for (let offset = 0; offset < count; offset += 1) {
    const idx = (((state.spotlightCursor + offset) % count) + count) % count;
    const id = order[idx];
    if (id === undefined) continue;
    const entry = findRosterEntry(state, id);
    if (!entry || !entry.competing) continue;
    if (entry.connected) {
      preferredIndex = idx;
      break;
    }
    if (fallbackIndex === -1) fallbackIndex = idx;
  }

  const chosenIndex = preferredIndex >= 0 ? preferredIndex : fallbackIndex;
  if (chosenIndex === -1) return null;
  const chosenId = order[chosenIndex];
  if (chosenId === undefined) return null;
  state.spotlightCursor = (chosenIndex + 1) % count;
  return chosenId;
}

function ensureTurnOrderMember(state: DoOrDrinkState, participantId: string): void {
  if (!state.turnOrder.includes(participantId)) {
    state.turnOrder.push(participantId);
  }
}

function removeTurnOrderMember(state: DoOrDrinkState, participantId: string): void {
  const index = state.turnOrder.indexOf(participantId);
  if (index === -1) return;
  state.turnOrder.splice(index, 1);
  if (state.spotlightCursor > index) {
    state.spotlightCursor -= 1;
  }
  if (state.turnOrder.length > 0) {
    state.spotlightCursor = state.spotlightCursor % state.turnOrder.length;
  } else {
    state.spotlightCursor = 0;
  }
}

function resetRoundTransient(state: DoOrDrinkState): void {
  state.soloResolution = null;
  state.tableResponses = {};
  state.reactions = {};
  state.roundResult = null;
  state.paused = false;
}

function startCardRound(
  state: DoOrDrinkState,
  ctx: GameContext,
  effects: GameEffect[],
  options: { drawNewCard: boolean },
): string | null {
  if (options.drawNewCard || !state.currentCard) {
    const drawn = drawCardFrom(state, ctx);
    if (!drawn) return "No Do or Drink cards are available.";
  }
  const card = state.currentCard;
  if (!card) return "No Do or Drink cards are available.";
  if (card.type === "solo" && getCompetingRoster(state).length === 0) {
    return "No competing players at the table to take a solo card.";
  }

  state.phase = "card_active";
  state.previousRanks = computeRanks(state);
  state.participantLastDeltas = {};
  resetRoundTransient(state);
  state.spotlightPlayerId = card.type === "solo" ? pickNextSpotlight(state) : null;

  if (state.config.turnSeconds > 0) {
    effects.push({
      type: "schedule_timer",
      timerId: DOORDRINK_TURN_TIMER_ID,
      durationMs: state.config.turnSeconds * 1000,
      label:
        card.type === "solo"
          ? state.config.nonAlcoholMode
            ? "Do it or take a pass penalty!"
            : "Do it or take the shot!"
          : "Lock in your answer!",
    });
  }
  effects.push({ type: "cue_sound", cue: "turn_start" });
  return null;
}

function closeSolo(
  state: DoOrDrinkState,
  effects: GameEffect[],
  resolution: DoOrDrinkSoloResolutionInternal,
): boolean {
  const card = state.currentCard;
  if (!card || card.type !== "solo") return false;
  const spotlightId = state.spotlightPlayerId;
  const spotlight = spotlightId ? findRosterEntry(state, spotlightId) : undefined;

  const didIt = resolution.choice === "did_it";
  const points = didIt
    ? card.shots >= DOORDRINK_SOLO_MULTI_SHOT_THRESHOLD
      ? DOORDRINK_SOLO_MULTI_SHOT_POINTS
      : DOORDRINK_SOLO_DARE_POINTS
    : 0;
  const shots = didIt ? 0 : card.shots;

  if (spotlightId) {
    if (didIt) {
      state.participantScores[spotlightId] =
        (state.participantScores[spotlightId] ?? 0) + points;
      state.participantLastDeltas[spotlightId] =
        (state.participantLastDeltas[spotlightId] ?? 0) + points;
      state.daresCompleted[spotlightId] = (state.daresCompleted[spotlightId] ?? 0) + 1;
    } else {
      state.shotsTaken[spotlightId] = (state.shotsTaken[spotlightId] ?? 0) + shots;
    }
  }

  const result: DoOrDrinkRoundResultInternal = {
    roundNumber: state.roundIndex + 1,
    card: cloneCard(card),
    type: "solo",
    spotlightPlayerId: spotlightId,
    spotlightNickname: spotlight?.nickname ?? null,
    soloChoice: resolution.choice,
    soloByGmOverride: resolution.byGmOverride,
    soloResolvedByParticipantId: resolution.byParticipantId || null,
    timedOut: resolution.timedOut,
    // Nobody is on the hot seat when zero competing players remain — never
    // stamp phantom points attributed to a missing spotlight.
    pointsAwarded: spotlightId ? points : 0,
    shotsTaken: spotlightId ? shots : 0,
    daresCompleted: spotlightId !== null && didIt,
    tableEntries: [],
    safeCount: 0,
    shotCount: 0,
    missedCount: 0,
  };

  state.soloResolution = { ...resolution };
  state.roundResult = result;
  state.history = [...state.history, cloneRoundResult(result)];
  state.phase = "card_result";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: DOORDRINK_TURN_TIMER_ID });
  effects.push({ type: "cue_sound", cue: didIt ? "correct" : "buzz" });
  return true;
}

function closeTable(state: DoOrDrinkState, effects: GameEffect[], timedOut: boolean): boolean {
  const card = state.currentCard;
  if (!card || card.type !== "table") return false;

  const competing = getCompetingRoster(state);
  const entries: DoOrDrinkTableEntryInternal[] = competing.map((entry) => {
    const choice = state.tableResponses[entry.id];
    if (choice === "safe") {
      state.participantScores[entry.id] =
        (state.participantScores[entry.id] ?? 0) + DOORDRINK_TABLE_SAFE_POINTS;
      state.participantLastDeltas[entry.id] =
        (state.participantLastDeltas[entry.id] ?? 0) + DOORDRINK_TABLE_SAFE_POINTS;
      return {
        playerId: entry.id,
        nickname: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        choice: "safe",
        pointsAwarded: DOORDRINK_TABLE_SAFE_POINTS,
        shotsTaken: 0,
      };
    }
    if (choice === "shot") {
      state.shotsTaken[entry.id] = (state.shotsTaken[entry.id] ?? 0) + card.shots;
      return {
        playerId: entry.id,
        nickname: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        choice: "shot",
        pointsAwarded: 0,
        shotsTaken: card.shots,
      };
    }
    return {
      playerId: entry.id,
      nickname: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      choice: "none",
      pointsAwarded: 0,
      shotsTaken: 0,
    };
  });

  const safeCount = entries.filter((entry) => entry.choice === "safe").length;
  const shotCount = entries.filter((entry) => entry.choice === "shot").length;
  const missedCount = entries.filter((entry) => entry.choice === "none").length;
  const shotsTaken = entries.reduce((sum, entry) => sum + entry.shotsTaken, 0);

  const result: DoOrDrinkRoundResultInternal = {
    roundNumber: state.roundIndex + 1,
    card: cloneCard(card),
    type: "table",
    spotlightPlayerId: null,
    spotlightNickname: null,
    soloChoice: null,
    soloByGmOverride: false,
    soloResolvedByParticipantId: null,
    timedOut,
    pointsAwarded: safeCount * DOORDRINK_TABLE_SAFE_POINTS,
    shotsTaken,
    daresCompleted: false,
    tableEntries: entries,
    safeCount,
    shotCount,
    missedCount,
  };

  state.roundResult = result;
  state.history = [...state.history, cloneRoundResult(result)];
  state.phase = "card_result";
  state.paused = false;

  effects.push({ type: "clear_timer", timerId: DOORDRINK_TURN_TIMER_ID });
  effects.push({
    type: "cue_sound",
    cue: safeCount > 0 ? "correct" : shotCount > 0 ? "buzz" : "skip",
  });
  return true;
}

function allConnectedResponded(state: DoOrDrinkState): boolean {
  const competing = getCompetingRoster(state);
  if (competing.length === 0) return false;
  const connected = competing.filter((entry) => entry.connected);
  if (connected.length === 0) return false;
  return connected.every((entry) => state.tableResponses[entry.id] !== undefined);
}

function maybeAutoCloseTable(state: DoOrDrinkState, effects: GameEffect[]): void {
  if (state.paused) return;
  if (state.phase !== "card_active") return;
  if (state.currentCard?.type !== "table") return;
  if (!allConnectedResponded(state)) return;
  closeTable(state, effects, false);
}

function dropPlayerFromCurrentRound(
  state: DoOrDrinkState,
  participantId: string,
  effects: GameEffect[],
): void {
  if (state.tableResponses[participantId] !== undefined) {
    delete state.tableResponses[participantId];
  }
  if (state.reactions[participantId] !== undefined) {
    delete state.reactions[participantId];
  }
  if (
    state.phase === "card_active" &&
    state.currentCard?.type === "solo" &&
    state.spotlightPlayerId === participantId &&
    state.soloResolution === null
  ) {
    state.spotlightPlayerId = pickNextSpotlight(state);
  }
}

/* -------------------------------------------------------------------------- */
/* Podium                                                                     */
/* -------------------------------------------------------------------------- */

function computePodiumOutcome(
  state: DoOrDrinkState,
  summaryOverride?: string,
): {
  podium: DoOrDrinkPodiumView;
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
    winnerLabel = winnerNames[0] ?? "Party Legend";
    summary = `${winnerLabel} ruled the table with ${topScore} ${
      topScore === 1 ? "point" : "points"
    }!`;
  } else {
    winnerLabel = winnerNames.join(" & ");
    summary = `${winnerLabel} tied at the top with ${topScore} points!`;
  }

  const buildAward = (counts: Record<string, number>): DoOrDrinkAward | null => {
    let max = 0;
    for (const entry of scoredRoster) {
      const count = counts[entry.id] ?? 0;
      if (count > max) max = count;
    }
    if (max <= 0) return null;
    const winnersForAward = scoredRoster.filter((entry) => (counts[entry.id] ?? 0) === max);
    return {
      playerIds: winnersForAward.map((entry) => entry.id),
      names: winnersForAward.map((entry) => entry.nickname),
      count: max,
    };
  };

  const bravest = buildAward(state.daresCompleted);
  const shotChampion = buildAward(state.shotsTaken);

  const roundsPlayed = state.history.length;
  const totalShotsTaken = scoredRoster.reduce(
    (sum, entry) => sum + (state.shotsTaken[entry.id] ?? 0),
    0,
  );
  const totalDares = scoredRoster.reduce(
    (sum, entry) => sum + (state.daresCompleted[entry.id] ?? 0),
    0,
  );

  const sharpe = (count: number, nonAlcohol: boolean): string =>
    `${count} ${doOrDrinkUnitLabel(count, nonAlcohol)}`;

  const highlights: DoOrDrinkPodiumHighlight[] = [
    {
      label: "Bravest at the Table",
      value: bravest
        ? `${bravest.names.join(" & ")} (${bravest.count} ${
            bravest.count === 1 ? "dare" : "dares"
          })`
        : "Nobody completed a dare",
    },
    {
      label: doOrDrinkShotChampionLabel(state.config.nonAlcoholMode),
      value: shotChampion
        ? `${shotChampion.names.join(" & ")} (${sharpe(
            shotChampion.count,
            state.config.nonAlcoholMode,
          )})`
        : state.config.nonAlcoholMode
          ? "Nobody took a pass"
          : "Nobody took a shot",
    },
    {
      label: "Rounds Played",
      value: String(roundsPlayed),
    },
    {
      label: doOrDrinkTotalCounterLabel(state.config.nonAlcoholMode),
      value: String(totalShotsTaken),
    },
    {
      label: "Dares Completed",
      value: String(totalDares),
    },
  ];

  if (summaryOverride !== undefined) {
    summary = summaryOverride;
  }

  const podium: DoOrDrinkPodiumView = {
    winnerLabel,
    summary,
    highlights,
    bravest,
    shotChampion,
    roundsPlayed,
    totalShotsTaken,
  };

  const result: GameFinalResult = {
    gameId: DOORDRINK_GAME_ID,
    standings,
    summary,
    highlights,
  };

  return { podium, result };
}

const NO_COMPETITORS_SUMMARY = "No competing players remain.";

/**
 * Recomputes the stored podium from the current active roster so a player
 * kicked or demoted while the podium is showing is never left crowned or
 * named as an award winner. Never re-emits commit_result.
 */
/**
 * True when a participant actually took part in the finished match, so a post-
 * podium role switch never inserts a brand-new late joiner / never-competing
 * moderator into the podium or leaderboard (QA7-02).
 */
function hasPlayedDoOrDrinkMatch(state: DoOrDrinkState, participantId: string): boolean {
  if (state.participantScores[participantId] !== undefined) return true;
  if (state.previousRanks[participantId] !== undefined) return true;
  if (state.daresCompleted[participantId] !== undefined) return true;
  if (state.shotsTaken[participantId] !== undefined) return true;
  if (state.turnOrder.includes(participantId)) return true;
  return state.history.some(
    (round) =>
      round.spotlightPlayerId === participantId ||
      round.soloResolvedByParticipantId === participantId ||
      round.tableEntries.some((entry) => entry.playerId === participantId),
  );
}

function refreshPodiumOutcomes(state: DoOrDrinkState): DoOrDrinkState {
  if (state.phase !== "final_podium" || !state.podium) return state;
  const computed = computePodiumOutcome(state).podium;
  const summary =
    state.podium.summary === NO_COMPETITORS_SUMMARY
      ? NO_COMPETITORS_SUMMARY
      : computed.summary;
  return { ...state, podium: { ...computed, summary } };
}

function finishGame(
  state: DoOrDrinkState,
  effects: GameEffect[],
  summaryOverride?: string,
): void {
  const { podium, result } = computePodiumOutcome(state, summaryOverride);
  state.phase = "final_podium";
  state.podium = podium;
  state.roundResult = null;
  state.currentCard = null;
  state.currentCardPoolIndex = null;
  state.spotlightPlayerId = null;
  state.soloResolution = null;
  state.tableResponses = {};
  state.reactions = {};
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
  configInput: DoOrDrinkConfig,
): TransitionResult<DoOrDrinkState> {
  const config = normalizeConfig(configInput);
  const { pools, packTitles, keptTableOnlyPack } = loadCardPools(ctx, config);
  const roster = ctx.participants.map(rosterEntryFromParticipant);
  const competingIds = roster.filter((entry) => entry.competing).map((entry) => entry.id);

  const state: DoOrDrinkState = {
    phase: "intro",
    config,
    packTitles,
    roster,
    cardPools: pools,
    packCursor: 0,
    currentCard: null,
    currentCardPoolIndex: null,
    roundIndex: 0,
    totalRounds: config.roundCount,
    turnOrder: shuffleArray(competingIds, ctx.random),
    spotlightCursor: 0,
    spotlightPlayerId: null,
    soloResolution: null,
    tableResponses: {},
    reactions: {},
    roundResult: null,
    history: [],
    paused: false,
    participantScores: {},
    previousRanks: {},
    participantLastDeltas: {},
    daresCompleted: {},
    shotsTaken: {},
    podium: null,
    committed: false,
  };

  drawCardFrom(state, ctx);
  const effects: GameEffect[] = keptTableOnlyPack
    ? [
        {
          type: "toast",
          message: "Selected pack only has table cards — keeping them in the shuffle.",
          level: "info",
          audience: "all",
        },
      ]
    : [];
  return effects.length > 0 ? { state, effects } : { state };
}

/* -------------------------------------------------------------------------- */
/* Action handling                                                            */
/* -------------------------------------------------------------------------- */

export function handleAction(
  ctx: GameContext,
  state: DoOrDrinkState,
  actor: GameActor,
  action: DoOrDrinkAction,
): TransitionResult<DoOrDrinkState> {
  switch (action.type) {
    case "resolve_solo":
      return handleResolveSolo(state, actor, action.choice);
    case "respond_table":
      return handleRespondTable(state, actor, action.choice);
    case "react":
      return handleReact(state, actor, action.reaction);
    case "gm_next":
      return handleGmNext(ctx, state, actor, action.expectedPhase);
    case "gm_skip_card":
      return handleGmSkipCard(ctx, state, actor, action.expectedCardId);
    case "gm_pause_toggle":
      return handleGmPauseToggle(state, actor);
    default:
      return { state, error: "Unknown Do or Drink action." };
  }
}

function handleResolveSolo(
  state: DoOrDrinkState,
  actor: GameActor,
  choice: DoOrDrinkSoloChoice,
): TransitionResult<DoOrDrinkState> {
  if (state.phase !== "card_active") {
    return { state, error: "No dare is active right now." };
  }
  if (state.paused) {
    return { state, error: "The card is paused — wait for the host to resume." };
  }
  if (state.currentCard?.type !== "solo") {
    return { state, error: "This card is a Table-Wide card — everyone responds on their phone." };
  }

  const isSpotlightActor = actor.participantId === state.spotlightPlayerId;
  const entry = findRosterEntry(state, actor.participantId);
  if (isSpotlightActor) {
    if (!entry || !entry.competing) {
      return { state, error: "Only competing players can answer a dare." };
    }
    if (!entry.connected) {
      return { state, error: "Reconnect before answering the dare." };
    }
  } else if (!actor.isGm) {
    return { state, error: "Only the spotlight player or a GM can resolve this dare." };
  }

  const next = cloneState(state);
  const byGmOverride = actor.isGm && !isSpotlightActor;
  const effects: GameEffect[] = [];
  const resolution: DoOrDrinkSoloResolutionInternal = {
    choice,
    byParticipantId: actor.participantId,
    byGmOverride,
    timedOut: false,
  };
  if (!closeSolo(next, effects, resolution)) {
    return { state, error: "No dare is active right now." };
  }
  return { state: next, effects };
}

function handleRespondTable(
  state: DoOrDrinkState,
  actor: GameActor,
  choice: DoOrDrinkTableChoice,
): TransitionResult<DoOrDrinkState> {
  if (state.phase !== "card_active") {
    return { state, error: "No table card is active right now." };
  }
  if (state.paused) {
    return { state, error: "The card is paused — wait for the host to resume." };
  }
  if (state.currentCard?.type !== "table") {
    return { state, error: "This is a Solo Hot-Seat card — only the spotlight player answers." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only players at the table can respond." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before locking in your answer." };
  }

  const next = cloneState(state);
  next.tableResponses = { ...next.tableResponses, [entry.id]: choice };
  const effects: GameEffect[] = [];

  maybeAutoCloseTable(next, effects);
  return { state: next, effects: effects.length > 0 ? effects : undefined };
}

function handleReact(
  state: DoOrDrinkState,
  actor: GameActor,
  reaction: DoOrDrinkReaction,
): TransitionResult<DoOrDrinkState> {
  if (state.phase !== "card_active" && state.phase !== "card_result") {
    return { state, error: "Reactions are open once a card is on the table." };
  }
  if (!state.currentCard) {
    return { state, error: "There is no card to react to right now." };
  }
  const entry = findRosterEntry(state, actor.participantId);
  if (!entry || !entry.competing) {
    return { state, error: "Only players at the table can react." };
  }
  if (!entry.connected) {
    return { state, error: "Reconnect before reacting." };
  }
  if (state.currentCard.type === "solo" && entry.id === state.spotlightPlayerId) {
    return { state, error: "The spotlight player can't react to their own dare." };
  }

  const next = cloneState(state);
  next.reactions = { ...next.reactions, [entry.id]: reaction };
  return { state: next };
}

function handleGmNext(
  ctx: GameContext,
  state: DoOrDrinkState,
  actor: GameActor,
  expectedPhase?: DoOrDrinkPhase,
): TransitionResult<DoOrDrinkState> {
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
      const startError = startCardRound(next, ctx, effects, { drawNewCard: false });
      if (startError) {
        return { state, error: startError };
      }
      return { state: next, effects };
    }
    case "card_active": {
      if (state.currentCard?.type === "solo") {
        return {
          state,
          error: `Use the GM override or wait for the spotlight player to choose ${doOrDrinkTakeLabel(
            state.currentCard.shots,
            state.config.nonAlcoholMode,
          )}.`,
        };
      }
      const next = cloneState(state);
      const effects: GameEffect[] = [];
      if (!closeTable(next, effects, false)) {
        return { state, error: "No table card is active right now." };
      }
      return { state: next, effects };
    }
    case "card_result": {
      if (getCompetingRoster(state).length === 0) {
        const next = cloneState(state);
        const effects: GameEffect[] = [];
        finishGame(next, effects, NO_COMPETITORS_SUMMARY);
        return { state: next, effects };
      }
      const next = cloneState(state);
      if (next.roundIndex + 1 < next.totalRounds) {
        const effects: GameEffect[] = [{ type: "clear_all_timers" }];
        next.roundIndex += 1;
        const startError = startCardRound(next, ctx, effects, { drawNewCard: true });
        if (startError) {
          return { state, error: startError };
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

function handleGmSkipCard(
  ctx: GameContext,
  state: DoOrDrinkState,
  actor: GameActor,
  expectedCardId?: string,
): TransitionResult<DoOrDrinkState> {
  if (expectedCardId !== undefined && expectedCardId !== state.currentCard?.id) {
    return { state };
  }
  if (!actor.isGm) {
    return { state, error: "Only a GM can skip the card." };
  }
  if (state.phase !== "intro" && state.phase !== "card_active") {
    return { state, error: "Cards can only be skipped before the result." };
  }

  const next = cloneState(state);
  const effects: GameEffect[] = [{ type: "cue_sound", cue: "skip" }];

  if (next.phase === "intro") {
    const drawn = drawCardFrom(next, ctx);
    if (!drawn) return { state, error: "No Do or Drink cards are available." };
    return { state: next, effects };
  }

  effects.push({ type: "clear_timer", timerId: DOORDRINK_TURN_TIMER_ID });
  const startError = startCardRound(next, ctx, effects, { drawNewCard: true });
  if (startError) {
    return { state, error: startError };
  }
  return { state: next, effects };
}

function handleGmPauseToggle(
  state: DoOrDrinkState,
  actor: GameActor,
): TransitionResult<DoOrDrinkState> {
  if (!actor.isGm) {
    return { state, error: "Only a GM can pause or resume timers." };
  }
  if (state.phase === "card_active" && state.config.turnSeconds > 0) {
    const next = cloneState(state);
    next.paused = !next.paused;
    if (next.paused) {
      return {
        state: next,
        effects: [{ type: "pause_timer", timerId: DOORDRINK_TURN_TIMER_ID }],
      };
    }
    const effects: GameEffect[] = [];
    maybeAutoCloseTable(next, effects);
    if (next.phase === "card_active") {
      effects.unshift({ type: "resume_timer", timerId: DOORDRINK_TURN_TIMER_ID });
    }
    return { state: next, effects };
  }
  return { state, error: "There is no active timer to pause right now." };
}

/* -------------------------------------------------------------------------- */
/* Timer & participant events                                                 */
/* -------------------------------------------------------------------------- */

export function handleTimer(state: DoOrDrinkState, timerId: string): TransitionResult<DoOrDrinkState> {
  if (timerId !== DOORDRINK_TURN_TIMER_ID) return { state };
  if (state.config.turnSeconds <= 0) return { state };
  if (state.phase !== "card_active" || state.paused) return { state };

  const card = state.currentCard;
  if (!card) return { state };

  const next = cloneState(state);
  const effects: GameEffect[] = [];

  if (card.type === "solo") {
    const resolution: DoOrDrinkSoloResolutionInternal = {
      choice: "shot",
      byParticipantId: next.spotlightPlayerId ?? "",
      byGmOverride: false,
      timedOut: true,
    };
    if (!closeSolo(next, effects, resolution)) return { state };
    return { state: next, effects };
  }

  if (!closeTable(next, effects, true)) return { state };
  return { state: next, effects };
}

export function handleParticipantChange(
  ctx: GameContext,
  state: DoOrDrinkState,
  event: ParticipantEvent,
): TransitionResult<DoOrDrinkState> {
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
        if (incoming.competing && next.phase !== "final_podium") {
          ensureTurnOrderMember(next, incoming.id);
        }
        if (previous?.competing && !incoming.competing) {
          dropPlayerFromCurrentRound(next, incoming.id, effects);
        }
      } else {
        if (next.phase === "final_podium") incoming.competing = false;
        next.roster.push(incoming);
        if (incoming.competing && next.phase !== "final_podium") {
          ensureTurnOrderMember(next, incoming.id);
        }
      }
      if (
        next.phase === "card_active" &&
        next.currentCard?.type === "solo" &&
        next.spotlightPlayerId === null
      ) {
        next.spotlightPlayerId = pickNextSpotlight(next);
      }
      maybeAutoCloseTable(next, effects);
      if (next.phase === "final_podium") {
        return {
          state: refreshPodiumOutcomes(next),
          effects: effects.length > 0 ? effects : undefined,
        };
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
        dropPlayerFromCurrentRound(next, event.participantId, effects);
      }
      maybeAutoCloseTable(next, effects);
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
        !hasPlayedDoOrDrinkMatch(state, entry.id)
          ? false
          : desiredCompeting;
      const effects: GameEffect[] = [];

      if (!wasCompeting && entry.competing) {
        ensureTurnOrderMember(next, entry.id);
        if (
          next.phase === "card_active" &&
          next.currentCard?.type === "solo" &&
          next.spotlightPlayerId === null
        ) {
          next.spotlightPlayerId = pickNextSpotlight(next);
        }
      }
      if (wasCompeting && !entry.competing) {
        dropPlayerFromCurrentRound(next, entry.id, effects);
      }
      maybeAutoCloseTable(next, effects);
      const withPodium = refreshPodiumOutcomes(next);
      return { state: withPodium, effects: effects.length > 0 ? effects : undefined };
    }

    case "left": {
      const next = cloneState(state);
      const participantId = event.participantId;
      next.roster = next.roster.filter((p) => p.id !== participantId);
      removeTurnOrderMember(next, participantId);
      const effects: GameEffect[] = [];
      dropPlayerFromCurrentRound(next, participantId, effects);
      maybeAutoCloseTable(next, effects);
      const withPodium = refreshPodiumOutcomes(next);
      return { state: withPodium, effects: effects.length > 0 ? effects : undefined };
    }

    default:
      return { state };
  }
}

/* -------------------------------------------------------------------------- */
/* Projection helpers (strict secret response isolation)                      */
/* -------------------------------------------------------------------------- */

function projectCard(card: DoOrDrinkCard, nonAlcoholMode: boolean): DoOrDrinkCardPublic {
  return {
    id: card.id,
    type: card.type,
    prompt: doOrDrinkCardPrompt(card, nonAlcoholMode),
    shots: card.shots,
    category: card.category,
    spice: card.spice,
  };
}

function projectResult(
  state: DoOrDrinkState,
  result: DoOrDrinkRoundResultInternal,
  viewer: DoOrDrinkViewerIdentity,
): DoOrDrinkRoundResultPublic {
  const participantId = viewer.participantId;

  const tableEntries: DoOrDrinkTableEntryPublic[] = result.tableEntries.map((entry) => ({
    playerId: entry.playerId,
    nickname: entry.nickname,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
    choice: entry.choice,
    pointsAwarded: entry.pointsAwarded,
    shotsTaken: entry.shotsTaken,
  }));

  let myChoice: DoOrDrinkRoundResultPublic["myChoice"] = null;
  let myPointsAwarded = 0;

  if (result.type === "solo") {
    if (
      participantId !== null &&
      (participantId === result.spotlightPlayerId ||
        participantId === result.soloResolvedByParticipantId)
    ) {
      myChoice = result.soloChoice;
    }
    if (
      participantId !== null &&
      participantId === result.spotlightPlayerId &&
      result.soloChoice === "did_it"
    ) {
      myPointsAwarded = result.pointsAwarded;
    }
  } else if (participantId !== null) {
    const ownEntry = result.tableEntries.find((entry) => entry.playerId === participantId);
    if (ownEntry) {
      myChoice = ownEntry.choice === "none" ? null : ownEntry.choice;
      myPointsAwarded = ownEntry.pointsAwarded;
    }
  }

  return {
    roundNumber: result.roundNumber,
    card: projectCard(result.card, state.config.nonAlcoholMode),
    type: result.type,
    spotlightPlayerId: result.spotlightPlayerId,
    spotlightNickname: result.spotlightNickname,
    soloChoice: result.soloChoice,
    soloByGmOverride: result.soloByGmOverride,
    timedOut: result.timedOut,
    pointsAwarded: result.pointsAwarded,
    shotsTaken: result.shotsTaken,
    daresCompleted: result.daresCompleted,
    tableEntries,
    safeCount: result.safeCount,
    shotCount: result.shotCount,
    missedCount: result.missedCount,
    myChoice,
    myPointsAwarded,
    iAmSpotlight: participantId !== null && result.spotlightPlayerId === participantId,
  };
}

function projectPodium(state: DoOrDrinkState): DoOrDrinkPodiumView | null {
  if (state.phase !== "final_podium" || !state.podium) return null;
  return {
    winnerLabel: state.podium.winnerLabel,
    summary: state.podium.summary,
    highlights: state.podium.highlights.map((highlight) => ({ ...highlight })),
    bravest: state.podium.bravest
      ? {
          playerIds: [...state.podium.bravest.playerIds],
          names: [...state.podium.bravest.names],
          count: state.podium.bravest.count,
        }
      : null,
    shotChampion: state.podium.shotChampion
      ? {
          playerIds: [...state.podium.shotChampion.playerIds],
          names: [...state.podium.shotChampion.names],
          count: state.podium.shotChampion.count,
        }
      : null,
    roundsPlayed: state.podium.roundsPlayed,
    totalShotsTaken: state.podium.totalShotsTaken,
  };
}

export function projectState(state: DoOrDrinkState, viewer: StateViewer): DoOrDrinkView {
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
  const players: DoOrDrinkPlayerPublic[] = getScoredRoster(state).map((entry) => ({
    id: entry.id,
    nickname: entry.nickname,
    avatarColor: entry.avatarColor,
    avatarIcon: entry.avatarIcon,
    isGm: entry.isGm,
    gmMode: entry.gmMode,
    connected: entry.connected,
    isCompeting: entry.competing,
    score: state.participantScores[entry.id] ?? 0,
    lastDelta: state.participantLastDeltas[entry.id] ?? 0,
    daresCompleted: state.daresCompleted[entry.id] ?? 0,
    shotsTaken: state.shotsTaken[entry.id] ?? 0,
  }));

  const card = state.phase === "final_podium" ? null : state.currentCard;
  const activeCard = card ?? null;
  const isSoloCard = activeCard?.type === "solo";
  const isTableCard = activeCard?.type === "table";
  const roundLiveForCard =
    state.phase === "card_active" || state.phase === "card_result";
  const spotlightPlayerId =
    isSoloCard && roundLiveForCard ? state.spotlightPlayerId : null;
  const isSpotlight = participantId !== null && spotlightPlayerId === participantId;

  const canResolveSolo =
    state.phase === "card_active" &&
    !state.paused &&
    state.currentCard?.type === "solo" &&
    isParticipant &&
    ((isSpotlight &&
      viewerEntry !== undefined &&
      viewerEntry.competing &&
      viewerEntry.connected) ||
      anyGm);

  const canRespondTable =
    state.phase === "card_active" &&
    !state.paused &&
    state.currentCard?.type === "table" &&
    isParticipant &&
    viewerEntry !== undefined &&
    viewerEntry.competing &&
    viewerEntry.connected;

  const tablePhase = state.phase === "card_active" || state.phase === "card_result";
  const myTableChoice =
    isTableCard && tablePhase && participantId !== null
      ? (state.tableResponses[participantId] ?? null)
      : null;

  const respondedIds =
    state.phase === "card_active" && isTableCard
      ? competing
          .filter((entry) => state.tableResponses[entry.id] !== undefined)
          .map((entry) => entry.id)
      : [];

  const eligibleResponderIds =
    state.phase === "card_active" && isTableCard
      ? competing.filter((entry) => entry.connected).map((entry) => entry.id)
      : [];

  const reactions: DoOrDrinkReactionPublic[] = [];
  if (roundLiveForCard && activeCard) {
    for (const entry of competing) {
      const reaction = state.reactions[entry.id];
      if (!reaction) continue;
      reactions.push({
        playerId: entry.id,
        nickname: entry.nickname,
        avatarColor: entry.avatarColor,
        avatarIcon: entry.avatarIcon,
        reaction,
      });
    }
  }

  const myReaction =
    roundLiveForCard &&
    participantId !== null &&
    state.reactions[participantId] !== undefined
      ? (state.reactions[participantId] ?? null)
      : null;

  const canReact =
    (state.phase === "card_active" || state.phase === "card_result") &&
    activeCard !== null &&
    isParticipant &&
    viewerEntry !== undefined &&
    viewerEntry.competing &&
    viewerEntry.connected &&
    !(activeCard.type === "solo" && isSpotlight);

  const viewerIdentity: DoOrDrinkViewerIdentity = {
    participantId,
    isCompeting,
    isAnyGm: anyGm,
    isModerating: moderating,
  };

  return {
    phase: state.phase,
    config: { ...state.config, packIds: [...state.config.packIds] },
    packTitles: [...state.packTitles],
    roundNumber: state.roundIndex + 1,
    totalRounds: state.totalRounds,
    paused: state.paused,
    card: activeCard ? projectCard(activeCard, state.config.nonAlcoholMode) : null,
    players,
    isCompeting,
    isSpotlight,
    spotlightPlayerId,
    canResolveSolo,
    canRespondTable,
    myTableChoice,
    respondedIds,
    respondedCount: respondedIds.length,
    eligibleResponderIds,
    eligibleResponderCount: eligibleResponderIds.length,
    reactions,
    myReaction,
    canReact,
    result:
      state.phase === "card_result" && state.roundResult
        ? projectResult(state, state.roundResult, viewerIdentity)
        : null,
    podium: projectPodium(state),
    canActAsGm: anyGm,
    isModerating: moderating,
  };
}

/* -------------------------------------------------------------------------- */
/* Leaderboard                                                                */
/* -------------------------------------------------------------------------- */

export function getLeaderboard(state: DoOrDrinkState): LeaderboardSnapshot {
  const ranked = rankScoreEntries(
    getScoredRoster(state).map((entry) => ({
      id: entry.id,
      label: entry.nickname,
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      score: state.participantScores[entry.id] ?? 0,
      delta: state.participantLastDeltas[entry.id] ?? 0,
      daresCompleted: state.daresCompleted[entry.id] ?? 0,
      shotsTaken: state.shotsTaken[entry.id] ?? 0,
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
    meta: {
      daresCompleted: row.daresCompleted,
      shotsTaken: row.shotsTaken,
    },
  }));

  return {
    title: "Do or Drink Standings",
    ...(state.packTitles.length > 0 ? { subtitle: state.packTitles.join(" · ") } : {}),
    unit: "pts",
    mode: "individual",
    entries,
  };
}

export function isFinished(state: DoOrDrinkState): boolean {
  return state.phase === "final_podium";
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const doordrinkServerModule: ServerGameModule<
  DoOrDrinkConfig,
  DoOrDrinkState,
  DoOrDrinkAction,
  DoOrDrinkView
> = defineServerGameModule({
  manifest: DOORDRINK_MANIFEST,
  configSchema: DoOrDrinkConfigSchema as unknown as z.ZodType<DoOrDrinkConfig>,
  defaultConfig: DEFAULT_DOORDRINK_CONFIG,
  actionSchema: DoOrDrinkActionSchema,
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
