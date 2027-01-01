import {
  TEAM_PRESETS,
  type AvatarColorId,
  type AvatarIconId,
  type ContentPackFull,
  type DoodleDriftPromptItem,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type SoundCue,
} from "@raucous/shared";
import {
  defineServerGameModule,
  isCompetingParticipant,
  isModeratingGm,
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
  DOODLEDRIFT_DEFAULT_CONFIG,
  DOODLEDRIFT_GAME_ID,
  DOODLEDRIFT_MANIFEST,
  DOODLEDRIFT_PREMIERE_TIMER_ID,
  DOODLEDRIFT_SCORING,
  DOODLEDRIFT_STEP_TIMER_ID,
  DOODLE_MAX_TOTAL_COORDS,
  DoodleDrawingSchema,
  DoodleDriftActionSchema,
  DoodleDriftConfigSchema,
  DoodleDriftPromptItemSchema,
  EMPTY_DOODLE_DRAWING,
  countDrawingCoords,
  type DoodleDriftAction,
  type DoodleDriftAward,
  type DoodleDriftChainEntryView,
  type DoodleDriftConfig,
  type DoodleDriftModEntryPreview,
  type DoodleDriftPhase,
  type DoodleDriftPlayerSummary,
  type DoodleDriftPodiumChainRecap,
  type DoodleDriftPremiereChain,
  type DoodleDriftStepKind,
  type DoodleDriftTask,
  type DoodleDriftTeamStanding,
  type DoodleDriftView,
  type DoodleDrawing,
} from "../shared/index.js";
import {
  DOODLEDRIFT_BUILTIN_PACKS,
  DOODLEDRIFT_DEFAULT_PACK_IDS,
  DOODLEDRIFT_FALLBACK_PROMPTS,
} from "./packs.js";

/* -------------------------------------------------------------------------- */
/* Constants & internal state                                                 */
/* -------------------------------------------------------------------------- */

export const DOODLEDRIFT_MAX_PROMPT_POOL = 60;

const CUE_ROUND_START: SoundCue = "turn_start";
const CUE_VICTORY: SoundCue = "fanfare";

/** Zero-width format characters render blank but slip past trim/length checks (P3-7). */
const ZERO_WIDTH_CHARS = /[\u200B-\u200D\u2060\uFEFF]/g;

function stripZeroWidth(value: string): string {
  return value.replace(ZERO_WIDTH_CHARS, "");
}

const EMERGENCY_PROMPT: DoodleDriftPromptItem = {
  id: "doodledrift-emergency-fallback",
  prompt: "A smiling sun wearing sunglasses",
  decoys: ["A beach ball at sunset", "A pepperoni pizza"],
  difficulty: "easy",
  tag: "Starter",
};

export interface DoodleDriftKnownParticipant {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
}

export interface DoodleDriftPlayerRecord {
  id: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  connected: boolean;
  teamIndex: number | null;
  score: number;
  survivedCount: number;
  correctGuesses: number;
  favoriteVotesReceived: number;
  departed: boolean;
}

export interface DoodleDriftTeamRecord {
  teamIndex: number;
  teamId: string;
  name: string;
  colorHex: string;
  memberIds: string[];
}

export interface DoodleDriftEntryRecord {
  entryIndex: number;
  kind: DoodleDriftStepKind;
  authorId: string;
  drawing?: DoodleDrawing;
  caption?: string;
  choiceIndex?: 0 | 1 | 2 | null;
  guessCorrect?: boolean;
  timedOut: boolean;
  hiddenByMod: boolean;
  durationMs?: number;
}

export interface DoodleDriftChainRecord {
  chainId: string;
  ownerId: string;
  teamIndex: number | null;
  promptId: string;
  originalPrompt: string;
  tag?: string;
  options: [string, string, string];
  correctOptionIndex: 0 | 1 | 2;
  /** One assigned author per relay step. */
  assignments: string[];
  /** Finalized entries for completed steps (one per step). */
  entries: DoodleDriftEntryRecord[];
  survived: boolean;
  identifierId: string | null;
  finalGuessText: string | null;
  pointsAwarded: Record<string, number>;
}

export interface DoodleDriftState {
  phase: DoodleDriftPhase;
  config: DoodleDriftConfig;
  paused: boolean;
  pausedAt: number | null;
  stepPausedMs: number;
  relaySteps: DoodleDriftStepKind[];
  currentStepIndex: number;
  stepStartedAt: number;
  /** Keyed by chainId for the active step only. */
  stepSubmissions: Record<string, DoodleDriftEntryRecord>;
  promptPool: DoodleDriftPromptItem[];
  promptCursor: number;
  roster: Record<string, GameParticipant>;
  knownParticipants: Record<string, DoodleDriftKnownParticipant>;
  players: Record<string, DoodleDriftPlayerRecord>;
  playerOrder: string[];
  teams: DoodleDriftTeamRecord[];
  chains: DoodleDriftChainRecord[];
  premiereChainIndex: number;
  premiereRevealStep: number;
  favoriteVotes: Record<string, string>;
  awards: DoodleDriftAward[];
  winnerIds: string[];
  winningTeamIndex: number | null;
  rematchNumber: number;
  resultCommitted: boolean;
  scored: boolean;
  favoriteBonusApplied: boolean;
}

interface PromptDrawState {
  pool: DoodleDriftPromptItem[];
  cursor: number;
}

/* -------------------------------------------------------------------------- */
/* Small utilities                                                            */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneDrawing(drawing: DoodleDrawing | undefined): DoodleDrawing {
  if (!drawing) return { strokes: [] };
  return {
    strokes: drawing.strokes.map((stroke) => ({
      c: stroke.c,
      w: stroke.w,
      p: [...stroke.p],
    })),
  };
}

function emptyDrawing(): DoodleDrawing {
  return { strokes: [] };
}

function parseDoodleDriftConfig(raw: unknown): DoodleDriftConfig {
  if (!isRecord(raw)) return DoodleDriftConfigSchema.parse({ ...DOODLEDRIFT_DEFAULT_CONFIG });
  const parsed = DoodleDriftConfigSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const sanitized: Record<string, unknown> = { ...raw };
  if (isRecord(raw.teamAssignments)) {
    const assignments: Record<string, string | number> = {};
    for (const [participantId, ref] of Object.entries(raw.teamAssignments)) {
      if (typeof ref === "string") assignments[participantId] = ref;
      else if (typeof ref === "number" && Number.isInteger(ref) && ref >= 0 && ref <= 3) {
        assignments[participantId] = ref;
      }
    }
    sanitized.teamAssignments = assignments;
  }
  const retry = DoodleDriftConfigSchema.safeParse(sanitized);
  if (retry.success) return retry.data;
  const fallback = DoodleDriftConfigSchema.safeParse({ ...sanitized, teamAssignments: {} });
  if (fallback.success) return fallback.data;
  return DoodleDriftConfigSchema.parse({ ...DOODLEDRIFT_DEFAULT_CONFIG });
}

function makePlayerRecord(
  participant: GameParticipant,
  teamIndex: number | null,
): DoodleDriftPlayerRecord {
  return {
    id: participant.id,
    nickname: participant.nickname,
    avatarColor: participant.avatarColor,
    avatarIcon: participant.avatarIcon,
    connected: participant.connected,
    teamIndex,
    score: 0,
    survivedCount: 0,
    correctGuesses: 0,
    favoriteVotesReceived: 0,
    departed: false,
  };
}

function resolveProfile(state: DoodleDriftState, participantId: string): DoodleDriftKnownParticipant {
  const player = state.players[participantId];
  if (player) {
    return {
      id: player.id,
      nickname: player.nickname,
      avatarColor: player.avatarColor,
      avatarIcon: player.avatarIcon,
    };
  }
  const known = state.knownParticipants[participantId];
  if (known) return known;
  const roster = state.roster[participantId];
  if (roster) {
    return {
      id: roster.id,
      nickname: roster.nickname,
      avatarColor: roster.avatarColor,
      avatarIcon: roster.avatarIcon,
    };
  }
  return {
    id: participantId,
    nickname: "Player",
    avatarColor: "terracotta",
    avatarIcon: "op_shade",
  };
}

function isActiveStepPhase(phase: DoodleDriftPhase): boolean {
  return (
    phase === "draw" ||
    phase === "interpret" ||
    phase === "redraw" ||
    phase === "identify"
  );
}

function isActiveConnectedPlayer(state: DoodleDriftState, participantId: string): boolean {
  const player = state.players[participantId];
  if (!player || player.departed || !player.connected) return false;
  const participant = state.roster[participantId];
  if (!participant) return false;
  return isCompetingParticipant(participant) && participant.connected;
}

/**
 * Canonical active-in-standings invariant: a player counts in squads, standings,
 * awards and final results while still in the room (not departed) and either
 * currently competing or having earned points before switching to moderating.
 */
function isActiveInStandings(
  state: DoodleDriftState,
  participantId: string,
  players: Record<string, DoodleDriftPlayerRecord> = state.players,
): boolean {
  const participant = state.roster[participantId];
  if (!participant) return false;
  const authoritative = state.players[participantId] ?? players[participantId];
  const record = players[participantId] ?? authoritative;
  if (!authoritative || !record || authoritative.departed) return false;
  if (isCompetingParticipant(participant)) return true;
  return authoritative.score > 0;
}

function stepDurationMs(config: DoodleDriftConfig, kind: DoodleDriftStepKind): number {
  if (kind === "interpret") return config.interpretSeconds * 1000;
  if (kind === "identify") return config.identifySeconds * 1000;
  return config.drawSeconds * 1000;
}

function elapsedStepMs(state: DoodleDriftState, now: number): number {
  return Math.max(0, now - state.stepStartedAt - state.stepPausedMs);
}

function stepLabel(kind: DoodleDriftStepKind): string {
  switch (kind) {
    case "draw":
      return "Sketch it!";
    case "interpret":
      return "Caption it!";
    case "redraw":
      return "Redraw it!";
    case "identify":
      return "Spot the prompt!";
  }
}

/* -------------------------------------------------------------------------- */
/* Prompt pool loading (bounded, pre-resolved in state for DO parity)         */
/* -------------------------------------------------------------------------- */

function collectPromptItems(packs: readonly ContentPackFull[]): DoodleDriftPromptItem[] {
  const prompts: DoodleDriftPromptItem[] = [];
  const seenIds = new Set<string>();
  for (const pack of packs) {
    for (const raw of pack.items) {
      const parsed = DoodleDriftPromptItemSchema.safeParse(raw);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      prompts.push(item);
    }
  }
  return prompts;
}

function loadPromptPool(
  ctx: GameContext,
  config: DoodleDriftConfig,
): { promptPool: DoodleDriftPromptItem[]; usedFallback: boolean } {
  const resolvedPacks: ContentPackFull[] = [];
  const seenPackIds = new Set<string>();
  let requestedResolved = 0;
  let usedFallback = false;

  const addPack = (pack: ContentPackFull | null | undefined): boolean => {
    if (!pack) return false;
    if (pack.gameId && pack.gameId !== DOODLEDRIFT_GAME_ID) return false;
    if (seenPackIds.has(pack.id)) return false;
    seenPackIds.add(pack.id);
    resolvedPacks.push(pack);
    return true;
  };

  const builtinById = new Map(
    DOODLEDRIFT_BUILTIN_PACKS.map((pack) => [pack.id, pack] as const),
  );

  if (config.packIds.length > 0) {
    for (const packId of config.packIds) {
      if (seenPackIds.has(packId)) continue;
      let fromProvider: ContentPackFull | null = null;
      try {
        fromProvider = ctx.packs.getPack(packId);
      } catch {
        fromProvider = null;
      }
      let added = addPack(fromProvider);
      if (!added) {
        const builtin = builtinById.get(packId);
        if (builtin) added = addPack(builtin);
      }
      if (added) requestedResolved += 1;
    }
    if (requestedResolved === 0) usedFallback = true;
  } else {
    let metas: ReturnType<GameContext["packs"]["listPacks"]> = [];
    try {
      metas = ctx.packs.listPacks(DOODLEDRIFT_GAME_ID) ?? [];
    } catch {
      metas = [];
    }
    for (const meta of metas) {
      let pack: ContentPackFull | null = null;
      try {
        pack = ctx.packs.getPack(meta.id);
      } catch {
        pack = null;
      }
      addPack(pack);
    }
  }

  let items = collectPromptItems(resolvedPacks);
  if (items.length === 0) {
    if (config.packIds.length > 0) usedFallback = true;
    const defaultIds = new Set(DOODLEDRIFT_DEFAULT_PACK_IDS);
    const defaultBuiltins = DOODLEDRIFT_BUILTIN_PACKS.filter((pack) =>
      defaultIds.has(pack.id),
    );
    const fallbackPacks =
      config.packIds.length === 0 && defaultBuiltins.length > 0
        ? defaultBuiltins
        : DOODLEDRIFT_BUILTIN_PACKS;
    items = collectPromptItems(fallbackPacks);
  }
  if (items.length === 0) {
    const fallbackParsed: DoodleDriftPromptItem[] = [];
    for (const raw of DOODLEDRIFT_FALLBACK_PROMPTS) {
      const parsed = DoodleDriftPromptItemSchema.safeParse(raw);
      if (parsed.success) fallbackParsed.push(parsed.data);
    }
    items = fallbackParsed;
  }
  if (items.length === 0) {
    items = [EMERGENCY_PROMPT];
    usedFallback = true;
  }

  const shuffled = shuffleArray(items, ctx.random);
  const promptPool = shuffled.slice(0, DOODLEDRIFT_MAX_PROMPT_POOL);
  if (promptPool.length === 0) promptPool.push(EMERGENCY_PROMPT);
  return { promptPool, usedFallback };
}

function normalizePromptKey(value: string): string {
  return value.trim().toLowerCase().normalize("NFC");
}

function takeNextPrompt(draw: PromptDrawState, random: () => number): DoodleDriftPromptItem {
  if (draw.pool.length === 0) return EMERGENCY_PROMPT;
  if (draw.cursor < 0 || draw.cursor >= draw.pool.length) {
    draw.pool = shuffleArray(draw.pool, random);
    draw.cursor = 0;
  }
  const item = draw.pool[draw.cursor] ?? draw.pool[0] ?? EMERGENCY_PROMPT;
  draw.cursor += 1;
  return item;
}

function takeNextUniquePrompt(
  draw: PromptDrawState,
  random: () => number,
  usedIds: Set<string>,
): DoodleDriftPromptItem {
  if (draw.pool.length === 0) return EMERGENCY_PROMPT;
  const maxAttempts = draw.pool.length * 2 + 1;
  let fallback: DoodleDriftPromptItem | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const item = takeNextPrompt(draw, random);
    if (!fallback) fallback = item;
    if (!usedIds.has(item.id)) return item;
  }
  return fallback ?? EMERGENCY_PROMPT;
}

function buildPromptOptions(
  item: DoodleDriftPromptItem,
  pool: readonly DoodleDriftPromptItem[],
  random: () => number,
): { options: [string, string, string]; correctOptionIndex: 0 | 1 | 2 } {
  const real = item.prompt.trim();
  const realKey = normalizePromptKey(real);
  const seen = new Set<string>([realKey]);

  const decoyCandidates: string[] = [];
  for (const rawDecoy of item.decoys) {
    const trimmed = rawDecoy.trim();
    if (trimmed.length < 2) continue;
    const key = normalizePromptKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    decoyCandidates.push(trimmed);
  }

  const picked: string[] = [];
  for (const decoy of shuffleArray(decoyCandidates, random)) {
    if (picked.length >= 2) break;
    picked.push(decoy);
  }

  if (picked.length < 2) {
    const extra = shuffleArray(
      pool.map((entry) => entry.prompt),
      random,
    );
    for (const rawPrompt of extra) {
      if (picked.length >= 2) break;
      const trimmed = rawPrompt.trim();
      if (trimmed.length < 2) continue;
      const key = normalizePromptKey(trimmed);
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(trimmed);
    }
  }

  if (picked.length < 2) {
    const emergencyPool = [
      ...DOODLEDRIFT_FALLBACK_PROMPTS.map((entry) => entry.prompt),
      "A mystery doodle",
      "A secret sketch",
      "A surprise drawing",
    ];
    for (const rawPrompt of emergencyPool) {
      if (picked.length >= 2) break;
      const trimmed = rawPrompt.trim();
      if (trimmed.length < 2) continue;
      const key = normalizePromptKey(trimmed);
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(trimmed);
    }
  }

  const d1 = picked[0] ?? "A mystery doodle";
  const d2 = picked[1] ?? "A secret sketch";
  const order = shuffleArray([0, 1, 2], random);
  const values = [real, d1, d2];
  const options: [string, string, string] = [
    values[order[0] ?? 0] ?? real,
    values[order[1] ?? 1] ?? d1,
    values[order[2] ?? 2] ?? d2,
  ];
  const correctPosition = order.indexOf(0);
  const correctOptionIndex = (correctPosition < 0 ? 0 : correctPosition) as 0 | 1 | 2;
  return { options, correctOptionIndex };
}

/* -------------------------------------------------------------------------- */
/* Teams, relay steps & chain routing                                         */
/* -------------------------------------------------------------------------- */

function resolveTeamSlotRef(
  ref: unknown,
  sourceNames: readonly string[],
  teamCount: number,
): number | null {
  if (typeof ref === "number" && Number.isInteger(ref) && ref >= 0 && ref < teamCount) {
    return ref;
  }
  if (typeof ref !== "string") return null;
  const trimmed = ref.trim();
  if (!trimmed) return null;
  const teamMatch = /^team-(\d+)$/i.exec(trimmed);
  if (teamMatch) {
    const num = Number(teamMatch[1]);
    if (num === 0) return 0;
    if (num >= 1 && num <= teamCount) return num - 1;
  }
  const presetIdx = TEAM_PRESETS.findIndex((preset) => preset.id === trimmed);
  if (presetIdx >= 0 && presetIdx < teamCount) return presetIdx;
  const lower = trimmed.toLowerCase();
  const presetNameIdx = TEAM_PRESETS.findIndex(
    (preset) => preset.name.toLowerCase() === lower,
  );
  if (presetNameIdx >= 0 && presetNameIdx < teamCount) return presetNameIdx;
  const customIdx = sourceNames.findIndex((name) => name.trim().toLowerCase() === lower);
  if (customIdx >= 0 && customIdx < teamCount) return customIdx;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (parsed >= 0 && parsed < teamCount) return parsed;
  }
  return null;
}

function buildTeams(
  config: DoodleDriftConfig,
  competingIds: readonly string[],
): DoodleDriftTeamRecord[] {
  if (config.mode !== "teams") return [];
  const teamCount = Math.max(2, Math.min(4, config.teamCount ?? 2));
  const sourceNames: string[] = [];
  const teams: DoodleDriftTeamRecord[] = [];
  for (let i = 0; i < teamCount; i += 1) {
    const preset = TEAM_PRESETS[i] ?? TEAM_PRESETS[0];
    const customName = config.teamNames?.[i]?.trim();
    const name = customName && customName.length > 0 ? customName : preset.name;
    sourceNames.push(name);
    teams.push({
      teamIndex: i,
      teamId: preset.id,
      name,
      colorHex: preset.hex,
      memberIds: [],
    });
  }

  const assignments = config.teamAssignments ?? {};
  const assigned = new Set<string>();
  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    const slot = resolveTeamSlotRef(assignments[participantId], sourceNames, teamCount);
    if (slot === null) continue;
    const team = teams[slot];
    if (!team) continue;
    if (!team.memberIds.includes(participantId)) team.memberIds.push(participantId);
    assigned.add(participantId);
  }

  for (const participantId of competingIds) {
    if (assigned.has(participantId)) continue;
    let target = teams[0];
    if (!target) break;
    for (const team of teams) {
      if (team.memberIds.length < target.memberIds.length) target = team;
    }
    target.memberIds.push(participantId);
    assigned.add(participantId);
  }

  return teams;
}

function computeRelaySetup(
  mode: DoodleDriftConfig["mode"],
  competingIds: readonly string[],
  teams: readonly DoodleDriftTeamRecord[],
): { relaySteps: DoodleDriftStepKind[]; squadRouting: boolean } {
  const nonEmptyTeams = teams.filter((team) => team.memberIds.length > 0);
  const minNonEmpty =
    nonEmptyTeams.length > 0
      ? Math.min(...nonEmptyTeams.map((team) => team.memberIds.length))
      : null;
  const totalTeamMembers = nonEmptyTeams.reduce(
    (sum, team) => sum + team.memberIds.length,
    0,
  );
  const squadRouting =
    mode === "teams" &&
    nonEmptyTeams.length > 0 &&
    minNonEmpty !== null &&
    minNonEmpty >= 2 &&
    competingIds.length > 0 &&
    totalTeamMembers === competingIds.length;

  if (squadRouting && minNonEmpty !== null) {
    if (minNonEmpty >= 4) {
      return { relaySteps: ["draw", "interpret", "redraw", "identify"], squadRouting: true };
    }
    if (minNonEmpty === 3) {
      return { relaySteps: ["draw", "interpret", "identify"], squadRouting: true };
    }
    return { relaySteps: ["draw", "identify"], squadRouting: true };
  }

  if (competingIds.length >= 4) {
    return { relaySteps: ["draw", "interpret", "redraw", "identify"], squadRouting: false };
  }
  if (competingIds.length === 3) {
    return { relaySteps: ["draw", "interpret", "identify"], squadRouting: false };
  }
  return { relaySteps: ["draw", "identify"], squadRouting: false };
}

function buildChains(
  mode: DoodleDriftConfig["mode"],
  playerOrder: readonly string[],
  players: Record<string, DoodleDriftPlayerRecord>,
  teams: readonly DoodleDriftTeamRecord[],
  relaySteps: readonly DoodleDriftStepKind[],
  squadRouting: boolean,
  promptDraw: PromptDrawState,
  random: () => number,
): DoodleDriftChainRecord[] {
  if (playerOrder.length === 0) return [];
  const teamByIndex = new Map(teams.map((team) => [team.teamIndex, team] as const));
  const usedPromptIds = new Set<string>();
  const chains: DoodleDriftChainRecord[] = [];

  for (let i = 0; i < playerOrder.length; i += 1) {
    const ownerId = playerOrder[i];
    if (!ownerId) continue;
    const owner = players[ownerId];
    const promptItem = takeNextUniquePrompt(promptDraw, random, usedPromptIds);
    usedPromptIds.add(promptItem.id);
    const { options, correctOptionIndex } = buildPromptOptions(
      promptItem,
      promptDraw.pool,
      random,
    );

    const assignments: string[] = [];
    if (squadRouting && owner && owner.teamIndex !== null) {
      const team = teamByIndex.get(owner.teamIndex);
      if (team && team.memberIds.length > 0) {
        const squad = playerOrder.filter((id) => team.memberIds.includes(id));
        const squadIdx = squad.indexOf(ownerId);
        if (squad.length > 0 && squadIdx >= 0) {
          for (let s = 0; s < relaySteps.length; s += 1) {
            const assignee = squad[(squadIdx + s) % squad.length];
            assignments.push(assignee ?? ownerId);
          }
        }
      }
    }
    if (assignments.length !== relaySteps.length) {
      for (let s = 0; s < relaySteps.length; s += 1) {
        const assignee = playerOrder[(i + s) % playerOrder.length];
        assignments.push(assignee ?? ownerId);
      }
    }

    const chain: DoodleDriftChainRecord = {
      chainId: `chain-${i + 1}`,
      ownerId,
      teamIndex: mode === "teams" ? (owner?.teamIndex ?? null) : null,
      promptId: promptItem.id,
      originalPrompt: promptItem.prompt.trim(),
      ...(promptItem.tag ? { tag: promptItem.tag } : {}),
      options,
      correctOptionIndex,
      assignments,
      entries: [],
      survived: false,
      identifierId: null,
      finalGuessText: null,
      pointsAwarded: {},
    };
    chains.push(chain);
  }
  return chains;
}

/* -------------------------------------------------------------------------- */
/* Lobby / briefing rebuild                                                   */
/* -------------------------------------------------------------------------- */

function rebuildLobby(ctx: GameContext, state: DoodleDriftState): DoodleDriftState {
  const orderedIds: string[] = [];

  const includeParticipant = (participant: GameParticipant): boolean => {
    return isCompetingParticipant(participant);
  };

  for (const id of state.playerOrder) {
    const participant = state.roster[id];
    if (!participant || !includeParticipant(participant)) continue;
    if (!orderedIds.includes(id)) orderedIds.push(id);
  }
  for (const participant of Object.values(state.roster)) {
    if (orderedIds.includes(participant.id)) continue;
    if (!includeParticipant(participant)) continue;
    orderedIds.push(participant.id);
  }

  const players: Record<string, DoodleDriftPlayerRecord> = {};
  for (const id of orderedIds) {
    const participant = state.roster[id];
    if (!participant) continue;
    players[id] = makePlayerRecord(participant, null);
  }

  const teams = buildTeams(state.config, orderedIds);
  if (state.config.mode === "teams") {
    for (const team of teams) {
      for (const id of team.memberIds) {
        const record = players[id];
        if (record) record.teamIndex = team.teamIndex;
      }
    }
  }

  const { relaySteps, squadRouting } = computeRelaySetup(
    state.config.mode,
    orderedIds,
    teams,
  );
  const promptDraw: PromptDrawState = {
    pool: [...state.promptPool],
    cursor: state.promptCursor,
  };
  const chains = buildChains(
    state.config.mode,
    orderedIds,
    players,
    teams,
    relaySteps,
    squadRouting,
    promptDraw,
    ctx.random,
  );

  return {
    ...state,
    phase: "briefing",
    paused: false,
    pausedAt: null,
    stepPausedMs: 0,
    relaySteps,
    currentStepIndex: -1,
    stepStartedAt: 0,
    stepSubmissions: {},
    promptPool: promptDraw.pool,
    promptCursor: promptDraw.cursor,
    players,
    playerOrder: orderedIds,
    teams,
    chains,
    premiereChainIndex: 0,
    premiereRevealStep: 0,
    favoriteVotes: {},
    awards: [],
    winnerIds: [],
    winningTeamIndex: null,
    resultCommitted: false,
    scored: false,
    favoriteBonusApplied: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Scoring, steps & phase transitions                                         */
/* -------------------------------------------------------------------------- */

function scoreChainsState(
  state: DoodleDriftState,
  players: Record<string, DoodleDriftPlayerRecord>,
  chains: readonly DoodleDriftChainRecord[],
): { players: Record<string, DoodleDriftPlayerRecord>; chains: DoodleDriftChainRecord[] } {
  void state;
  const nextPlayers: Record<string, DoodleDriftPlayerRecord> = {};
  for (const [id, player] of Object.entries(players)) {
    nextPlayers[id] = { ...player };
  }

  const nextChains: DoodleDriftChainRecord[] = chains.map((chain) => {
    const entries = chain.entries.map((entry) => ({
      ...entry,
      ...(entry.drawing ? { drawing: cloneDrawing(entry.drawing) } : {}),
    }));
    let identifyEntry: DoodleDriftEntryRecord | undefined;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      if (entry && entry.kind === "identify") {
        identifyEntry = entry;
        break;
      }
    }
    const identifierId = identifyEntry ? identifyEntry.authorId : null;
    const survived = Boolean(
      identifyEntry &&
        !identifyEntry.timedOut &&
        !identifyEntry.hiddenByMod &&
        identifyEntry.guessCorrect === true,
    );
    const finalGuessText =
      identifyEntry &&
      !identifyEntry.timedOut &&
      identifyEntry.choiceIndex !== null &&
      identifyEntry.choiceIndex !== undefined
        ? (chain.options[identifyEntry.choiceIndex] ?? null)
        : null;

    const pointsAwarded: Record<string, number> = {};
    if (survived && identifierId) {
      pointsAwarded[identifierId] =
        (pointsAwarded[identifierId] ?? 0) + DOODLEDRIFT_SCORING.IDENTIFY_CORRECT;
      const upstreamSeen = new Set<string>();
      for (const entry of entries) {
        if (entry.kind === "identify") continue;
        if (entry.authorId === identifierId) continue;
        if (entry.timedOut || entry.hiddenByMod) continue;
        if (upstreamSeen.has(entry.authorId)) continue;
        upstreamSeen.add(entry.authorId);
        pointsAwarded[entry.authorId] =
          (pointsAwarded[entry.authorId] ?? 0) + DOODLEDRIFT_SCORING.UPSTREAM_SURVIVED;
      }
      for (const [participantId, points] of Object.entries(pointsAwarded)) {
        const player = nextPlayers[participantId];
        if (!player) continue;
        player.score += points;
        player.survivedCount += 1;
      }
      const identifier = nextPlayers[identifierId];
      if (identifier) identifier.correctGuesses += 1;
    }

    return {
      ...chain,
      entries,
      survived,
      identifierId,
      finalGuessText,
      pointsAwarded,
    };
  });

  return { players: nextPlayers, chains: nextChains };
}

function isChainVerdictRevealed(state: DoodleDriftState, chainIndex: number): boolean {
  if (state.phase !== "premiere") return true;
  if (chainIndex < state.premiereChainIndex) return true;
  if (chainIndex > state.premiereChainIndex) return false;
  const chain = state.chains[chainIndex];
  if (!chain) return false;
  return state.premiereRevealStep >= chain.entries.length;
}

/**
 * Project scores, verdicts and favorite-vote tallies that are safe to expose in
 * the current phase. During the premiere, only chains whose verdict has already
 * been revealed count toward player/team scores and the leaderboard.
 */
function projectVisibleScoring(state: DoodleDriftState): {
  players: Record<string, DoodleDriftPlayerRecord>;
  chains: DoodleDriftChainRecord[];
  favoriteVotesReceived: Record<string, number>;
} {
  if (state.phase !== "premiere") {
    const favoriteVotesReceived =
      state.phase === "podium"
        ? countVotesReceivedByOwner(state.chains, state.favoriteVotes)
        : {};
    return { players: state.players, chains: state.chains, favoriteVotesReceived };
  }

  const players: Record<string, DoodleDriftPlayerRecord> = {};
  for (const [id, player] of Object.entries(state.players)) {
    players[id] = {
      ...player,
      score: 0,
      survivedCount: 0,
      correctGuesses: 0,
      favoriteVotesReceived: 0,
    };
  }

  const chains = state.chains.map((chain, index) => {
    if (!isChainVerdictRevealed(state, index)) {
      return { ...chain, survived: false, pointsAwarded: {} };
    }
    if (chain.survived) {
      for (const [participantId, points] of Object.entries(chain.pointsAwarded)) {
        const player = players[participantId];
        if (!player) continue;
        player.score += points;
        player.survivedCount += 1;
      }
      if (chain.identifierId) {
        const identifier = players[chain.identifierId];
        if (identifier) identifier.correctGuesses += 1;
      }
    }
    return chain;
  });

  return { players, chains, favoriteVotesReceived: {} };
}

function startStep(
  ctx: GameContext,
  state: DoodleDriftState,
  stepIndex: number,
): TransitionResult<DoodleDriftState> {
  const kind = state.relaySteps[stepIndex];
  if (!kind) return enterPremiere(ctx, state);
  const nextState: DoodleDriftState = {
    ...state,
    phase: kind,
    paused: false,
    pausedAt: null,
    stepPausedMs: 0,
    currentStepIndex: stepIndex,
    stepStartedAt: ctx.now,
    stepSubmissions: {},
  };
  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
    {
      type: "schedule_timer",
      timerId: DOODLEDRIFT_STEP_TIMER_ID,
      durationMs: stepDurationMs(state.config, kind),
      label: stepLabel(kind),
    },
  ];
  return { state: nextState, effects };
}

function makeTimedOutEntry(
  entryIndex: number,
  kind: DoodleDriftStepKind,
  authorId: string,
): DoodleDriftEntryRecord {
  if (kind === "draw" || kind === "redraw") {
    return {
      entryIndex,
      kind,
      authorId,
      drawing: emptyDrawing(),
      timedOut: true,
      hiddenByMod: false,
    };
  }
  if (kind === "interpret") {
    return {
      entryIndex,
      kind,
      authorId,
      caption: "",
      timedOut: true,
      hiddenByMod: false,
    };
  }
  return {
    entryIndex,
    kind,
    authorId,
    choiceIndex: null,
    timedOut: true,
    hiddenByMod: false,
  };
}

function finalizeStep(
  ctx: GameContext,
  state: DoodleDriftState,
): TransitionResult<DoodleDriftState> {
  const stepIndex = state.currentStepIndex;
  const kind = state.relaySteps[stepIndex];
  if (!kind) return { state };

  const chains: DoodleDriftChainRecord[] = state.chains.map((chain) => {
    const assignedId = chain.assignments[stepIndex] ?? chain.ownerId;
    const rawSubmission = state.stepSubmissions[chain.chainId];
    const submission =
      rawSubmission &&
      rawSubmission.authorId === assignedId &&
      rawSubmission.kind === kind
        ? rawSubmission
        : undefined;

    let entry: DoodleDriftEntryRecord;
    if (submission) {
      entry = {
        ...submission,
        entryIndex: stepIndex,
        kind,
        authorId: assignedId,
        timedOut: false,
        ...(submission.drawing ? { drawing: cloneDrawing(submission.drawing) } : {}),
      };
    } else {
      entry = makeTimedOutEntry(stepIndex, kind, assignedId);
    }

    if (kind === "identify") {
      const choice = entry.choiceIndex;
      const validChoice =
        !entry.timedOut && choice !== null && choice !== undefined ? choice : null;
      const guessCorrect =
        validChoice !== null && validChoice === chain.correctOptionIndex;
      const finalGuessText =
        validChoice !== null ? (chain.options[validChoice] ?? null) : null;
      const scoredEntry: DoodleDriftEntryRecord = { ...entry, guessCorrect };
      return {
        ...chain,
        entries: [...chain.entries, scoredEntry],
        survived: guessCorrect,
        identifierId: assignedId,
        finalGuessText,
      };
    }

    return { ...chain, entries: [...chain.entries, entry] };
  });

  const withEntries: DoodleDriftState = {
    ...state,
    chains,
    stepSubmissions: {},
  };

  const nextStepIndex = stepIndex + 1;
  if (nextStepIndex < state.relaySteps.length) {
    return startStep(ctx, withEntries, nextStepIndex);
  }
  return enterPremiere(ctx, withEntries);
}

function maybeAutoAdvanceStep(
  ctx: GameContext,
  state: DoodleDriftState,
): TransitionResult<DoodleDriftState> | null {
  if (state.paused) return null;
  if (!isActiveStepPhase(state.phase)) return null;
  const stepIndex = state.currentStepIndex;
  if (stepIndex < 0 || stepIndex >= state.relaySteps.length) return null;
  const kind = state.relaySteps[stepIndex];
  if (!kind) return null;

  let eligibleCount = 0;
  let submittedCount = 0;
  for (const chain of state.chains) {
    const assignedId = chain.assignments[stepIndex];
    if (!assignedId) continue;
    if (!isActiveConnectedPlayer(state, assignedId)) continue;
    eligibleCount += 1;
    const submission = state.stepSubmissions[chain.chainId];
    if (submission && submission.authorId === assignedId && submission.kind === kind) {
      submittedCount += 1;
    }
  }
  if (eligibleCount === 0) return null;
  if (submittedCount < eligibleCount) return null;
  return finalizeStep(ctx, state);
}

function countVotes(
  chains: readonly DoodleDriftChainRecord[],
  favoriteVotes: Record<string, string>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  const validIds = new Set(chains.map((chain) => chain.chainId));
  for (const chainId of Object.values(favoriteVotes)) {
    if (!validIds.has(chainId)) continue;
    counts[chainId] = (counts[chainId] ?? 0) + 1;
  }
  return counts;
}

function countVotesReceivedByOwner(
  chains: readonly DoodleDriftChainRecord[],
  favoriteVotes: Record<string, string>,
): Record<string, number> {
  const chainOwner = new Map<string, string>();
  for (const chain of chains) chainOwner.set(chain.chainId, chain.ownerId);
  const received: Record<string, number> = {};
  for (const chainId of Object.values(favoriteVotes)) {
    const ownerId = chainOwner.get(chainId);
    if (!ownerId) continue;
    received[ownerId] = (received[ownerId] ?? 0) + 1;
  }
  return received;
}

function chainHasVisibleEntry(chain: DoodleDriftChainRecord): boolean {
  return chain.entries.some((entry) => !entry.timedOut && !entry.hiddenByMod);
}

function pickFeaturedChainIndex(
  chains: readonly DoodleDriftChainRecord[],
  voteCounts: Record<string, number>,
): number {
  const candidateIndexes: number[] = [];
  for (let i = 0; i < chains.length; i += 1) {
    const chain = chains[i];
    if (chain && chainHasVisibleEntry(chain)) candidateIndexes.push(i);
  }
  const pool =
    candidateIndexes.length > 0
      ? candidateIndexes
      : chains.map((_, index) => index);

  let topIdx = -1;
  let topVotes = 0;
  for (const index of pool) {
    const chain = chains[index];
    if (!chain) continue;
    const votes = voteCounts[chain.chainId] ?? 0;
    if (votes > topVotes) {
      topVotes = votes;
      topIdx = index;
    }
  }
  if (topIdx >= 0) return topIdx;
  for (const index of pool) {
    if (chains[index]?.survived) return index;
  }
  return pool.length > 0 ? (pool[0] ?? -1) : -1;
}

function premiereTimerEffects(config: DoodleDriftConfig): GameEffect[] {
  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: DOODLEDRIFT_PREMIERE_TIMER_ID },
  ];
  if (config.autoAdvancePremiere) {
    effects.push({
      type: "schedule_timer",
      timerId: DOODLEDRIFT_PREMIERE_TIMER_ID,
      durationMs: config.premiereBeatSeconds * 1000,
      label: "Premiere",
    });
  }
  return effects;
}

function enterPremiere(
  ctx: GameContext,
  state: DoodleDriftState,
): TransitionResult<DoodleDriftState> {
  let players = state.players;
  let chains = state.chains;
  let scored = state.scored;
  if (!scored) {
    const scoredResult = scoreChainsState(state, players, chains);
    players = scoredResult.players;
    chains = scoredResult.chains;
    scored = true;
  }

  const nextState: DoodleDriftState = {
    ...state,
    phase: "premiere",
    paused: false,
    pausedAt: null,
    stepPausedMs: 0,
    currentStepIndex: -1,
    stepSubmissions: {},
    players,
    chains,
    scored,
    premiereChainIndex: 0,
    premiereRevealStep: 0,
    awards: [],
    winnerIds: [],
    winningTeamIndex: null,
    favoriteBonusApplied: false,
  };

  if (nextState.chains.length === 0) {
    return enterPodium(ctx, nextState);
  }

  const effects: GameEffect[] = [
    { type: "clear_timer", timerId: DOODLEDRIFT_STEP_TIMER_ID },
  ];
  if (state.config.autoAdvancePremiere) {
    effects.push({
      type: "schedule_timer",
      timerId: DOODLEDRIFT_PREMIERE_TIMER_ID,
      durationMs: state.config.premiereBeatSeconds * 1000,
      label: "Premiere",
    });
  }
  return { state: nextState, effects };
}

function advancePremiereBeat(
  ctx: GameContext,
  state: DoodleDriftState,
): TransitionResult<DoodleDriftState> {
  const chain = state.chains[state.premiereChainIndex];
  if (!chain) return enterPodium(ctx, state);
  const lastBeat = chain.entries.length;
  if (state.premiereRevealStep < lastBeat) {
    const nextState: DoodleDriftState = {
      ...state,
      premiereRevealStep: state.premiereRevealStep + 1,
    };
    return { state: nextState, effects: premiereTimerEffects(state.config) };
  }
  const nextChainIndex = state.premiereChainIndex + 1;
  if (nextChainIndex < state.chains.length) {
    const nextState: DoodleDriftState = {
      ...state,
      premiereChainIndex: nextChainIndex,
      premiereRevealStep: 0,
    };
    return { state: nextState, effects: premiereTimerEffects(state.config) };
  }
  return enterPodium(ctx, state);
}

function enterPodium(
  ctx: GameContext,
  state: DoodleDriftState,
): TransitionResult<DoodleDriftState> {
  void ctx;
  if (state.phase === "podium" && state.resultCommitted) {
    return { state };
  }

  let players: Record<string, DoodleDriftPlayerRecord> = {};
  for (const [id, player] of Object.entries(state.players)) {
    players[id] = { ...player };
  }
  let chains: DoodleDriftChainRecord[] = state.chains.map((chain) => ({
    ...chain,
    entries: chain.entries.map((entry) => ({
      ...entry,
      ...(entry.drawing ? { drawing: cloneDrawing(entry.drawing) } : {}),
    })),
    pointsAwarded: { ...chain.pointsAwarded },
  }));
  let scored = state.scored;
  let favoriteBonusApplied = state.favoriteBonusApplied;

  if (!scored) {
    const scoredResult = scoreChainsState(state, players, chains);
    players = scoredResult.players;
    chains = scoredResult.chains;
    scored = true;
  }

  const voteCounts = countVotes(chains, state.favoriteVotes);
  const votesReceived = countVotesReceivedByOwner(chains, state.favoriteVotes);
  for (const [ownerId, count] of Object.entries(votesReceived)) {
    const player = players[ownerId];
    if (player) player.favoriteVotesReceived = count;
  }

  if (!favoriteBonusApplied) {
    let topIdx = -1;
    let topVotes = 0;
    for (let i = 0; i < chains.length; i += 1) {
      const chain = chains[i];
      if (!chain) continue;
      if (!chainHasVisibleEntry(chain)) continue;
      const votes = voteCounts[chain.chainId] ?? 0;
      if (votes > topVotes) {
        topVotes = votes;
        topIdx = i;
      }
    }
    if (topIdx >= 0 && topVotes > 0) {
      const topChain = chains[topIdx];
      if (topChain && chainHasVisibleEntry(topChain)) {
        const contributors: string[] = [];
        const seen = new Set<string>();
        for (const entry of topChain.entries) {
          if (entry.timedOut || entry.hiddenByMod) continue;
          if (seen.has(entry.authorId)) continue;
          seen.add(entry.authorId);
          contributors.push(entry.authorId);
        }
        const pointsAwarded = { ...topChain.pointsAwarded };
        for (const participantId of contributors) {
          pointsAwarded[participantId] =
            (pointsAwarded[participantId] ?? 0) + DOODLEDRIFT_SCORING.FAVORITE_CHAIN_BONUS;
          const player = players[participantId];
          if (player) player.score += DOODLEDRIFT_SCORING.FAVORITE_CHAIN_BONUS;
        }
        chains = chains.map((chain, idx) =>
          idx === topIdx ? { ...chain, pointsAwarded } : chain,
        );
      }
    }
    favoriteBonusApplied = true;
  }

  const teamStandings = buildTeamStandingsFrom(state, state.teams, players, chains);
  const ranked = rankedPlayersFrom(state, players);
  let winningTeamIndex: number | null = null;
  let winnerIds: string[] = [];

  if (state.config.mode === "teams" && teamStandings.length > 0) {
    const topTeam = teamStandings[0];
    if (topTeam) {
      const tiedTeams = teamStandings.filter(
        (team) => team.score === topTeam.score && team.rawPoints === topTeam.rawPoints,
      );
      if (tiedTeams.length > 1) {
        winningTeamIndex = null;
        const tiedMemberIds = new Set<string>();
        for (const team of tiedTeams) {
          for (const id of team.memberIds) {
            if (isActiveInStandings(state, id, players)) tiedMemberIds.add(id);
          }
        }
        winnerIds = [...tiedMemberIds];
      } else {
        winningTeamIndex = topTeam.teamIndex;
        winnerIds = topTeam.memberIds.filter((id) =>
          isActiveInStandings(state, id, players),
        );
      }
    }
  } else {
    const activeRanked = ranked.filter((row) =>
      isActiveInStandings(state, row.player.id, players),
    );
    const soloPool = activeRanked.length > 0 ? activeRanked : ranked;
    if (soloPool.length > 0) {
      const topScore = soloPool[0]?.player.score ?? 0;
      winnerIds = soloPool
        .filter((row) => row.player.score === topScore)
        .map((row) => row.player.id);
    }
  }

  const awards = computeAwards(state, players, chains, voteCounts);
  const result = buildFinalResult(
    state,
    players,
    chains,
    teamStandings,
    ranked,
    awards,
    winningTeamIndex,
  );

  const effects: GameEffect[] = [{ type: "clear_all_timers" }];
  let resultCommitted = state.resultCommitted;
  if (!resultCommitted) {
    effects.push({ type: "commit_result", result });
    resultCommitted = true;
  }
  effects.push({ type: "cue_sound", cue: CUE_VICTORY, audience: "all" });

  const nextState: DoodleDriftState = {
    ...state,
    phase: "podium",
    paused: false,
    pausedAt: null,
    stepPausedMs: 0,
    currentStepIndex: -1,
    stepSubmissions: {},
    players,
    chains,
    scored,
    favoriteBonusApplied,
    awards,
    winnerIds,
    winningTeamIndex,
    resultCommitted,
  };
  return { state: nextState, effects };
}

/* -------------------------------------------------------------------------- */
/* Standings, awards & final result                                           */
/* -------------------------------------------------------------------------- */

interface RankedPlayerRow {
  player: DoodleDriftPlayerRecord;
  rank: number;
}

function orderedPlayerRecords(
  state: DoodleDriftState,
  players: Record<string, DoodleDriftPlayerRecord> = state.players,
): DoodleDriftPlayerRecord[] {
  const rows: DoodleDriftPlayerRecord[] = [];
  const seen = new Set<string>();
  for (const id of state.playerOrder) {
    const player = players[id];
    if (player && !seen.has(id)) {
      rows.push(player);
      seen.add(id);
    }
  }
  for (const [id, player] of Object.entries(players)) {
    if (!seen.has(id)) {
      rows.push(player);
      seen.add(id);
    }
  }
  return rows;
}

function rankedPlayersFrom(
  state: DoodleDriftState,
  players: Record<string, DoodleDriftPlayerRecord> = state.players,
): RankedPlayerRow[] {
  const ordered = orderedPlayerRecords(state, players);
  const activeOrdered = ordered.filter((player) =>
    isActiveInStandings(state, player.id, players),
  );
  const pool = activeOrdered.length > 0 ? activeOrdered : ordered;
  const orderIndex = new Map<string, number>();
  ordered.forEach((player, index) => orderIndex.set(player.id, index));
  const sorted = [...pool].sort((a, b) => {
    const scoreDiff = b.score - a.score;
    if (scoreDiff !== 0) return scoreDiff;
    const guessDiff = b.correctGuesses - a.correctGuesses;
    if (guessDiff !== 0) return guessDiff;
    const surviveDiff = b.survivedCount - a.survivedCount;
    if (surviveDiff !== 0) return surviveDiff;
    const orderDiff = (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return a.nickname.localeCompare(b.nickname);
  });
  let lastScore: number | undefined;
  let lastRank = 1;
  return sorted.map((player, index) => {
    const rank =
      lastScore !== undefined && player.score === lastScore ? lastRank : index + 1;
    lastScore = player.score;
    lastRank = rank;
    return { player, rank };
  });
}

function buildTeamStandingsFrom(
  state: DoodleDriftState,
  teams: readonly DoodleDriftTeamRecord[],
  players: Record<string, DoodleDriftPlayerRecord>,
  chains: readonly DoodleDriftChainRecord[],
): DoodleDriftTeamStanding[] {
  if (state.config.mode !== "teams" || teams.length === 0) return [];
  const rows: DoodleDriftTeamStanding[] = [];
  for (const team of teams) {
    const memberIds = team.memberIds.filter((id) =>
      isActiveInStandings(state, id, players),
    );
    if (memberIds.length === 0) continue;
    let rawPoints = 0;
    for (const id of memberIds) {
      rawPoints += players[id]?.score ?? 0;
    }
    const teamChains = chains.filter((chain) => chain.teamIndex === team.teamIndex);
    rows.push({
      teamIndex: team.teamIndex,
      name: team.name,
      colorHex: team.colorHex,
      memberIds,
      rawPoints,
      score: rawPoints,
      chainsRecovered: teamChains.filter((chain) => chain.survived).length,
      chainsTotal: teamChains.length,
    });
  }
  if (rows.length === 0) return [];
  const minSquadSize = Math.min(...rows.map((row) => row.memberIds.length));
  const normalized = rows.map((row) => ({
    ...row,
    score:
      minSquadSize > 0 && row.memberIds.length > 0
        ? Math.round(row.rawPoints * (minSquadSize / row.memberIds.length))
        : row.rawPoints,
  }));
  normalized.sort(
    (a, b) =>
      b.score - a.score ||
      b.rawPoints - a.rawPoints ||
      a.teamIndex - b.teamIndex,
  );
  return normalized;
}

function computeAwards(
  state: DoodleDriftState,
  players: Record<string, DoodleDriftPlayerRecord>,
  chains: readonly DoodleDriftChainRecord[],
  voteCounts: Record<string, number>,
): DoodleDriftAward[] {
  const awards: DoodleDriftAward[] = [];
  const ordered = orderedPlayerRecords(state, players);
  const activePlayers = ordered.filter((player) =>
    isActiveInStandings(state, player.id, players),
  );
  const orderIndex = new Map<string, number>();
  ordered.forEach((player, index) => orderIndex.set(player.id, index));
  const isActiveWinner = (participantId: string): boolean => {
    const record = players[participantId];
    return record === undefined || isActiveInStandings(state, participantId, players);
  };

  const mindReader = [...activePlayers].sort(
    (a, b) =>
      b.correctGuesses - a.correctGuesses ||
      b.score - a.score ||
      (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0),
  )[0];
  if (mindReader && mindReader.correctGuesses > 0) {
    awards.push({
      key: "mind_reader",
      title: "Mind Reader",
      subtitle: "Spotted the most original prompts",
      winnerId: mindReader.id,
      winnerName: mindReader.nickname,
      stat: `${mindReader.correctGuesses} exact ${mindReader.correctGuesses === 1 ? "hit" : "hits"}`,
    });
  }

  let topChainIdx = -1;
  let topVotes = 0;
  for (let i = 0; i < chains.length; i += 1) {
    const chain = chains[i];
    if (!chain) continue;
    if (!chainHasVisibleEntry(chain)) continue;
    if (!isActiveWinner(chain.ownerId)) continue;
    const votes = voteCounts[chain.chainId] ?? 0;
    if (votes > topVotes) {
      topVotes = votes;
      topChainIdx = i;
    }
  }
  if (topChainIdx >= 0 && topVotes > 0) {
    const topChain = chains[topChainIdx];
    if (topChain) {
      const owner = resolveProfile(state, topChain.ownerId);
      awards.push({
        key: "crowd_favorite",
        title: "Crowd Favorite",
        subtitle: "Owner of the room's favorite drift",
        winnerId: topChain.ownerId,
        winnerName: owner.nickname,
        stat: `${topVotes} ${topVotes === 1 ? "vote" : "votes"}`,
      });
    }
  }

  const chaosWinnerFor = (chain: DoodleDriftChainRecord): string | null => {
    const interpretEntry = chain.entries.find(
      (entry) => entry.kind === "interpret" && !entry.timedOut,
    );
    if (interpretEntry) {
      return isActiveWinner(interpretEntry.authorId)
        ? interpretEntry.authorId
        : null;
    }
    if (!chain.entries.some((entry) => !entry.timedOut)) return null;
    return isActiveWinner(chain.ownerId) ? chain.ownerId : null;
  };
  const chaosCandidates = [
    ...chains.filter(
      (chain) =>
        !chain.survived &&
        chain.entries.some((entry) => entry.kind === "interpret" && !entry.timedOut),
    ),
    ...chains.filter(
      (chain) =>
        !chain.survived &&
        !chain.entries.some((entry) => entry.kind === "interpret" && !entry.timedOut) &&
        chain.entries.some((entry) => !entry.timedOut),
    ),
  ];
  const chaosChain = chaosCandidates.find((chain) => chaosWinnerFor(chain) !== null);
  if (chaosChain) {
    const chaosIdentifyEntry = chaosChain.entries.find(
      (entry) => entry.kind === "identify",
    );
    const winnerId = chaosWinnerFor(chaosChain);
    if (winnerId) {
      const winner = resolveProfile(state, winnerId);
      const chaosGuessText =
        chaosIdentifyEntry?.hiddenByMod === true ? null : chaosChain.finalGuessText;
      awards.push({
        key: "chaos_agent",
        title: "Chaos Agent",
        subtitle: "Sent the sketch gloriously off course",
        winnerId,
        winnerName: winner.nickname,
        stat: chaosGuessText ? `Guessed "${chaosGuessText}"` : "Totally derailed",
      });
    }
  }

  const speedTotals: Record<string, { totalMs: number; count: number }> = {};
  for (const chain of chains) {
    for (const entry of chain.entries) {
      if (entry.kind !== "draw" && entry.kind !== "redraw") continue;
      if (entry.timedOut || entry.hiddenByMod) continue;
      if (!isActiveWinner(entry.authorId)) continue;
      if (entry.durationMs === undefined || entry.durationMs === null) continue;
      const current = speedTotals[entry.authorId] ?? { totalMs: 0, count: 0 };
      current.totalMs += entry.durationMs;
      current.count += 1;
      speedTotals[entry.authorId] = current;
    }
  }
  const speedRows = Object.entries(speedTotals)
    .filter(([, stats]) => stats.count > 0)
    .map(([participantId, stats]) => ({
      id: participantId,
      nickname: resolveProfile(state, participantId).nickname,
      avg: stats.totalMs / stats.count,
      order: orderIndex.get(participantId) ?? Number.MAX_SAFE_INTEGER,
    }));
  speedRows.sort((a, b) => a.avg - b.avg || a.order - b.order);
  const speedWinner = speedRows[0];
  if (speedWinner) {
    awards.push({
      key: "speed_sketcher",
      title: "Speed Sketcher",
      subtitle: "Fastest pen in the room",
      winnerId: speedWinner.id,
      winnerName: speedWinner.nickname,
      stat: `${(speedWinner.avg / 1000).toFixed(1)}s avg sketch`,
    });
  }

  return awards.slice(0, 4);
}

interface DoodleDriftPodiumOutcome {
  winnerIds: string[];
  awards: DoodleDriftAward[];
  winningTeamIndex: number | null;
}

/**
 * Recomputes podium champion + award recipients from the current active-in-standings
 * roster so a player kicked or demoted while the podium is showing is never left
 * named as champion or award winner. Chain attribution names continue to resolve
 * from state.players.
 */
function resolvePodiumOutcome(state: DoodleDriftState): DoodleDriftPodiumOutcome {
  const players = state.players;
  const voteCounts = countVotes(state.chains, state.favoriteVotes);
  const awards = computeAwards(state, players, state.chains, voteCounts);
  const teamStandings = buildTeamStandingsFrom(state, state.teams, players, state.chains);
  const ranked = rankedPlayersFrom(state, players);
  let winningTeamIndex: number | null = null;
  let winnerIds: string[] = [];

  if (state.config.mode === "teams" && teamStandings.length > 0) {
    const topTeam = teamStandings[0];
    if (topTeam) {
      const tiedTeams = teamStandings.filter(
        (team) => team.score === topTeam.score && team.rawPoints === topTeam.rawPoints,
      );
      if (tiedTeams.length > 1) {
        const tiedMemberIds = new Set<string>();
        for (const team of tiedTeams) {
          for (const id of team.memberIds) {
            if (isActiveInStandings(state, id, players)) tiedMemberIds.add(id);
          }
        }
        winnerIds = [...tiedMemberIds];
      } else {
        winningTeamIndex = topTeam.teamIndex;
        winnerIds = topTeam.memberIds.filter((id) =>
          isActiveInStandings(state, id, players),
        );
      }
    }
  } else {
    const activeRanked = ranked.filter((row) =>
      isActiveInStandings(state, row.player.id, players),
    );
    if (activeRanked.length > 0) {
      const topScore = activeRanked[0]?.player.score ?? 0;
      winnerIds = activeRanked
        .filter((row) => row.player.score === topScore)
        .map((row) => row.player.id);
    }
  }

  return { winnerIds, awards, winningTeamIndex };
}

function refreshPodiumOutcomes(state: DoodleDriftState): DoodleDriftState {
  if (state.phase !== "podium") return state;
  const outcome = resolvePodiumOutcome(state);
  return {
    ...state,
    winnerIds: outcome.winnerIds,
    awards: outcome.awards,
    winningTeamIndex: outcome.winningTeamIndex,
  };
}

function buildFinalResult(
  state: DoodleDriftState,
  players: Record<string, DoodleDriftPlayerRecord>,
  chains: readonly DoodleDriftChainRecord[],
  teamStandings: readonly DoodleDriftTeamStanding[],
  ranked: readonly RankedPlayerRow[],
  awards: readonly DoodleDriftAward[],
  winningTeamIndex: number | null,
): GameFinalResult {
  const activeRanked = ranked.filter(({ player }) =>
    isActiveInStandings(state, player.id, players),
  );
  const standingsRanked = activeRanked.length > 0 ? activeRanked : ranked;
  const teamRankByIndex = new Map<number, number>();
  if (state.config.mode === "teams" && teamStandings.length > 0) {
    let previousTeamScore: number | undefined;
    let previousTeamRaw: number | undefined;
    let previousTeamRank = 1;
    teamStandings.forEach((team, index) => {
      const tiedWithPrevious =
        previousTeamScore !== undefined &&
        previousTeamRaw !== undefined &&
        team.score === previousTeamScore &&
        team.rawPoints === previousTeamRaw;
      const rank = tiedWithPrevious ? previousTeamRank : index + 1;
      previousTeamScore = team.score;
      previousTeamRaw = team.rawPoints;
      previousTeamRank = rank;
      teamRankByIndex.set(team.teamIndex, rank);
    });
  }
  const standings: GameStandingResult[] = [];
  let previousScore: number | undefined;
  let previousRank = 1;
  standingsRanked.forEach(({ player }, index) => {
    const individualRank =
      previousScore !== undefined && player.score === previousScore
        ? previousRank
        : index + 1;
    previousScore = player.score;
    previousRank = individualRank;
    const teamRank =
      state.config.mode === "teams" && player.teamIndex !== null
        ? teamRankByIndex.get(player.teamIndex)
        : undefined;
    const rank = teamRank ?? individualRank;
    const team =
      state.config.mode === "teams" && player.teamIndex !== null
        ? state.teams.find((entry) => entry.teamIndex === player.teamIndex)
        : undefined;
    const row: GameStandingResult = {
      participantId: player.id,
      rawScore: player.score,
      rank,
    };
    if (team) {
      row.teamId = team.teamId;
      row.teamName = team.name;
    }
    standings.push(row);
  });

  const highlights: Array<{ label: string; value: string }> = [];
  let summary = "Doodle Drift complete!";
  const activeTopScore =
    state.config.mode === "teams" && teamStandings.length > 0
      ? Math.max(0, ...teamStandings.map((team) => team.score))
      : Math.max(0, ...standingsRanked.map((row) => row.player.score));

  if (activeTopScore <= 0) {
    summary = "Doodle Drift complete — nobody scored!";
  } else if (state.config.mode === "teams" && teamStandings.length > 0) {
    const top = teamStandings[0];
    if (top) {
      const tied = teamStandings.filter(
        (team) => team.score === top.score && team.rawPoints === top.rawPoints,
      );
      if (winningTeamIndex === null && tied.length > 1) {
        summary = `${tied.map((team) => team.name).join(" & ")} share the Doodle Drift crown with ${top.score} pts!`;
      } else {
        const champion =
          teamStandings.find((team) => team.teamIndex === winningTeamIndex) ?? top;
        summary = `${champion.name} take the Doodle Drift crown with ${champion.score} pts!`;
      }
      highlights.push({
        label: "Winning squad",
        value: `${top.name} · ${top.score} pts`,
      });
    }
  } else if (standingsRanked.length > 0 && standingsRanked[0]) {
    const topRow = standingsRanked[0];
    const topScore = topRow.player.score;
    const tied = standingsRanked.filter((row) => row.player.score === topScore);
    if (tied.length > 1) {
      summary = `${tied.map((row) => row.player.nickname).join(" & ")} share the Doodle Drift crown with ${topScore} pts!`;
    } else {
      summary = `${topRow.player.nickname} takes the Doodle Drift crown with ${topScore} pts!`;
    }
    highlights.push({
      label: "Champion",
      value: `${topRow.player.nickname} · ${topScore} pts`,
    });
  }

  for (const award of awards) {
    highlights.push({ label: award.title, value: `${award.winnerName} · ${award.stat}` });
  }
  const survivedCount = chains.filter((chain) => chain.survived).length;
  highlights.push({
    label: "Chains survived",
    value: `${survivedCount} / ${chains.length}`,
  });
  void players;

  return {
    gameId: DOODLEDRIFT_GAME_ID,
    standings,
    summary,
    highlights,
  };
}

/* -------------------------------------------------------------------------- */
/* Projection helpers                                                         */
/* -------------------------------------------------------------------------- */

function buildMyTask(state: DoodleDriftState, viewerId: string): DoodleDriftTask | null {
  if (!isActiveStepPhase(state.phase)) return null;
  const stepIndex = state.currentStepIndex;
  if (stepIndex < 0 || stepIndex >= state.relaySteps.length) return null;
  const kind = state.relaySteps[stepIndex];
  if (!kind) return null;
  if (kind !== "draw" && kind !== "interpret" && kind !== "redraw" && kind !== "identify") {
    return null;
  }
  const player = state.players[viewerId];
  if (!player || player.departed) return null;
  const chain = state.chains.find(
    (entry) => entry.assignments[stepIndex] === viewerId,
  );
  if (!chain) return null;
  const rawSubmission = state.stepSubmissions[chain.chainId];
  const submission =
    rawSubmission && rawSubmission.authorId === viewerId ? rawSubmission : undefined;
  const submitted = submission !== undefined;
  const stepNumber = stepIndex + 1;
  const totalSteps = state.relaySteps.length;

  if (kind === "draw") {
    return {
      kind: "draw",
      chainId: chain.chainId,
      prompt: chain.originalPrompt,
      ...(chain.tag ? { tag: chain.tag } : {}),
      stepNumber,
      totalSteps,
      submitted,
      submittedDrawing: submission?.drawing ? cloneDrawing(submission.drawing) : null,
    };
  }

  if (kind === "interpret") {
    const previous = chain.entries[stepIndex - 1];
    const hidden = previous?.hiddenByMod ?? false;
    const drawing =
      previous && !hidden
        ? cloneDrawing(previous.drawing ?? EMPTY_DOODLE_DRAWING)
        : emptyDrawing();
    return {
      kind: "interpret",
      chainId: chain.chainId,
      drawing,
      timedOutBlank: previous?.timedOut ?? true,
      hiddenByMod: hidden,
      stepNumber,
      totalSteps,
      submitted,
      submittedCaption: submission?.caption ?? null,
    };
  }

  if (kind === "redraw") {
    const previous = chain.entries[stepIndex - 1];
    const hidden = previous?.hiddenByMod ?? false;
    const caption = previous && !hidden ? (previous.caption ?? "") : "";
    return {
      kind: "redraw",
      chainId: chain.chainId,
      caption,
      timedOutBlank: previous?.timedOut ?? true,
      hiddenByMod: hidden,
      stepNumber,
      totalSteps,
      submitted,
      submittedDrawing: submission?.drawing ? cloneDrawing(submission.drawing) : null,
    };
  }

  // identify: find the most recent drawing before this step.
  let source: DoodleDriftEntryRecord | undefined;
  for (let i = stepIndex - 1; i >= 0; i -= 1) {
    const entry = chain.entries[i];
    if (!entry) continue;
    if (entry.kind === "draw" || entry.kind === "redraw") {
      source = entry;
      break;
    }
  }
  const hidden = source?.hiddenByMod ?? false;
  const drawing =
    source && !hidden ? cloneDrawing(source.drawing ?? EMPTY_DOODLE_DRAWING) : emptyDrawing();
  const options: [string, string, string] = [
    chain.options[0],
    chain.options[1],
    chain.options[2],
  ];
  const selected =
    submission &&
    submission.choiceIndex !== null &&
    submission.choiceIndex !== undefined
      ? submission.choiceIndex
      : null;
  return {
    kind: "identify",
    chainId: chain.chainId,
    drawing,
    timedOutBlank: source?.timedOut ?? true,
    hiddenByMod: hidden,
    options,
    stepNumber,
    totalSteps,
    submitted,
    selectedChoiceIndex: selected,
  };
}

function buildChainEntryView(
  state: DoodleDriftState,
  chain: DoodleDriftChainRecord,
  entry: DoodleDriftEntryRecord,
  moderating: boolean,
  finalBeat: boolean,
): DoodleDriftChainEntryView {
  const author = resolveProfile(state, entry.authorId);
  const hidden = entry.hiddenByMod;
  const strip = hidden && !moderating;
  const view: DoodleDriftChainEntryView = {
    entryIndex: entry.entryIndex,
    kind: entry.kind,
    authorId: entry.authorId,
    authorName: author.nickname,
    authorAvatarColor: author.avatarColor,
    authorAvatarIcon: author.avatarIcon,
    timedOut: entry.timedOut,
    hiddenByMod: hidden,
  };
  if (entry.kind === "draw" || entry.kind === "redraw") {
    view.drawing = strip
      ? emptyDrawing()
      : cloneDrawing(entry.drawing ?? EMPTY_DOODLE_DRAWING);
  } else if (entry.kind === "interpret") {
    view.caption = strip ? "" : (entry.caption ?? "");
  } else {
    if (!strip && entry.choiceIndex !== null && entry.choiceIndex !== undefined) {
      const guess = chain.options[entry.choiceIndex];
      if (guess !== undefined) view.guessText = guess;
    }
    if (finalBeat && !strip && entry.guessCorrect !== undefined) {
      view.guessCorrect = entry.guessCorrect;
    }
  }
  if (entry.durationMs !== undefined && entry.durationMs !== null) {
    view.durationMs = entry.durationMs;
  }
  return view;
}

function buildPremiereChain(
  state: DoodleDriftState,
  chain: DoodleDriftChainRecord,
  chainIndex: number,
  revealStep: number,
  moderating: boolean,
  voteCounts: Record<string, number>,
): DoodleDriftPremiereChain {
  const totalEntries = chain.entries.length;
  const clampedReveal = Math.max(0, Math.min(revealStep, totalEntries));
  const finalBeat = clampedReveal >= totalEntries;
  const revealCount = finalBeat ? totalEntries : clampedReveal;
  const entries = chain.entries
    .slice(0, revealCount)
    .map((entry) => buildChainEntryView(state, chain, entry, moderating, finalBeat));
  const team =
    chain.teamIndex !== null
      ? state.teams.find((entry) => entry.teamIndex === chain.teamIndex)
      : undefined;
  const owner = resolveProfile(state, chain.ownerId);
  const identifyEntry = chain.entries.find((entry) => entry.kind === "identify");
  const identifyHidden = identifyEntry?.hiddenByMod === true;
  const identifierId = finalBeat ? chain.identifierId : null;
  const identifier = identifierId ? resolveProfile(state, identifierId) : null;
  const view: DoodleDriftPremiereChain = {
    chainId: chain.chainId,
    chainNumber: chainIndex + 1,
    totalChains: state.chains.length,
    teamIndex: chain.teamIndex,
    teamName: team ? team.name : null,
    originalPrompt: chain.originalPrompt,
    ownerId: chain.ownerId,
    ownerName: owner.nickname,
    options: [chain.options[0], chain.options[1], chain.options[2]],
    entries,
    revealedBeat: clampedReveal,
    totalBeats: totalEntries + 1,
    survived: finalBeat ? chain.survived : false,
    identifyHidden,
    identifierId: finalBeat ? identifierId : null,
    identifierName: finalBeat && identifier ? identifier.nickname : null,
    finalGuessText:
      finalBeat && (moderating || !identifyHidden) ? chain.finalGuessText : null,
    favoriteVoteCount: voteCounts[chain.chainId] ?? 0,
    pointsAwarded: finalBeat ? { ...chain.pointsAwarded } : {},
  };
  if (chain.tag) view.tag = chain.tag;
  return view;
}

function buildModPreviews(state: DoodleDriftState): DoodleDriftModEntryPreview[] {
  const previews: DoodleDriftModEntryPreview[] = [];
  const pushEntry = (
    chain: DoodleDriftChainRecord,
    entryIndex: number,
    entry: DoodleDriftEntryRecord,
  ): void => {
    if (entry.kind === "identify") return;
    const author = resolveProfile(state, entry.authorId);
    const preview: DoodleDriftModEntryPreview = {
      chainId: chain.chainId,
      entryIndex,
      kind: entry.kind,
      authorName: author.nickname,
      hiddenByMod: entry.hiddenByMod,
    };
    if (entry.kind === "draw" || entry.kind === "redraw") {
      preview.drawing = cloneDrawing(entry.drawing ?? EMPTY_DOODLE_DRAWING);
    } else {
      preview.caption = entry.caption ?? "";
    }
    previews.push(preview);
  };

  if (isActiveStepPhase(state.phase)) {
    const stepIndex = state.currentStepIndex;
    if (stepIndex >= 0) {
      if (stepIndex > 0) {
        for (const chain of state.chains) {
          const finalized = chain.entries[stepIndex - 1];
          if (finalized) pushEntry(chain, stepIndex - 1, finalized);
        }
      }
      for (const chain of state.chains) {
        const submission = state.stepSubmissions[chain.chainId];
        if (submission && submission.authorId === chain.assignments[stepIndex]) {
          pushEntry(chain, stepIndex, submission);
        }
      }
    }
  } else if (state.phase === "premiere") {
    const chain = state.chains[state.premiereChainIndex];
    if (chain) {
      const upto = Math.min(chain.entries.length, state.premiereRevealStep);
      for (let i = 0; i < upto; i += 1) {
        const entry = chain.entries[i];
        if (entry) pushEntry(chain, i, entry);
      }
    }
  } else if (state.phase === "podium") {
    const voteCounts = countVotes(state.chains, state.favoriteVotes);
    const featuredIdx = pickFeaturedChainIndex(state.chains, voteCounts);
    const featured = featuredIdx >= 0 ? state.chains[featuredIdx] : undefined;
    if (featured) {
      for (let i = 0; i < featured.entries.length; i += 1) {
        const entry = featured.entries[i];
        if (entry) pushEntry(featured, i, entry);
      }
    }
  }
  return previews;
}

function buildPodiumRecaps(
  state: DoodleDriftState,
  moderating: boolean,
  voteCounts: Record<string, number>,
): DoodleDriftPodiumChainRecap[] {
  return state.chains.map((chain, index) => {
    const interpretEntry = chain.entries.find((entry) => entry.kind === "interpret");
    let firstCaption: string | null = null;
    if (interpretEntry && !interpretEntry.timedOut) {
      if (!interpretEntry.hiddenByMod || moderating) {
        firstCaption = interpretEntry.caption ?? "";
      }
    }
    let finalGuessText: string | null = chain.finalGuessText;
    if (finalGuessText !== null) {
      const identifyEntry = chain.entries.find((entry) => entry.kind === "identify");
      if (identifyEntry?.hiddenByMod && !moderating) finalGuessText = null;
    }
    const contributorNames: string[] = [];
    const seen = new Set<string>();
    for (const entry of chain.entries) {
      if (entry.timedOut) continue;
      if (entry.hiddenByMod && !moderating) continue;
      if (seen.has(entry.authorId)) continue;
      seen.add(entry.authorId);
      contributorNames.push(resolveProfile(state, entry.authorId).nickname);
    }
    return {
      chainId: chain.chainId,
      chainNumber: index + 1,
      teamIndex: chain.teamIndex,
      originalPrompt: chain.originalPrompt,
      firstCaption,
      finalGuessText,
      survived: chain.survived,
      favoriteVoteCount: voteCounts[chain.chainId] ?? 0,
      contributorNames,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* Submission guards                                                          */
/* -------------------------------------------------------------------------- */

type SubmitValidation =
  | { error: string }
  | {
      chain: DoodleDriftChainRecord;
      stepIndex: number;
      kind: DoodleDriftStepKind;
      player: DoodleDriftPlayerRecord;
    };

function validateActiveSubmission(
  state: DoodleDriftState,
  actor: GameActor,
  allowedKinds: readonly DoodleDriftStepKind[],
): SubmitValidation {
  if (state.paused) return { error: "Game is paused — resume first." };
  if (!isActiveStepPhase(state.phase)) {
    return { error: "There is no active relay step right now." };
  }
  const stepIndex = state.currentStepIndex;
  const kind = state.relaySteps[stepIndex];
  if (!kind) return { error: "There is no active relay step right now." };
  if (!allowedKinds.includes(kind)) {
    return { error: "That submission isn't open during this step." };
  }
  if (actor.isGm && actor.gmMode === "moderating") {
    return { error: "Moderating hosts can't submit entries." };
  }
  const participant = state.roster[actor.participantId];
  if (participant && !isCompetingParticipant(participant)) {
    return { error: "Spectators can't submit entries." };
  }
  const player = state.players[actor.participantId];
  if (!player || player.departed) {
    return { error: "Only active players can submit this step." };
  }
  if (!player.connected || (participant && !participant.connected)) {
    return { error: "Reconnect before submitting." };
  }
  const chain = state.chains.find(
    (entry) => entry.assignments[stepIndex] === actor.participantId,
  );
  if (!chain) return { error: "You don't have a task during this step." };
  if (state.stepSubmissions[chain.chainId] !== undefined) {
    return { error: "You already submitted this step." };
  }
  return { chain, stepIndex, kind, player };
}

/* -------------------------------------------------------------------------- */
/* Server module                                                              */
/* -------------------------------------------------------------------------- */

export const doodleDriftServerModule = defineServerGameModule<
  DoodleDriftConfig,
  DoodleDriftState,
  DoodleDriftAction,
  DoodleDriftView
>({
  manifest: DOODLEDRIFT_MANIFEST,
  configSchema: DoodleDriftConfigSchema as unknown as ZodType<DoodleDriftConfig>,
  defaultConfig: DOODLEDRIFT_DEFAULT_CONFIG,
  actionSchema: DoodleDriftActionSchema as unknown as ZodType<DoodleDriftAction>,

  createInitialState(ctx, rawConfig) {
    const config = parseDoodleDriftConfig(rawConfig ?? {});
    const { promptPool, usedFallback } = loadPromptPool(ctx, config);

    const roster: Record<string, GameParticipant> = {};
    const knownParticipants: Record<string, DoodleDriftKnownParticipant> = {};
    for (const participant of ctx.participants) {
      roster[participant.id] = { ...participant };
      knownParticipants[participant.id] = {
        id: participant.id,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
      };
    }

    const base: DoodleDriftState = {
      phase: "briefing",
      config,
      paused: false,
      pausedAt: null,
      stepPausedMs: 0,
      relaySteps: [],
      currentStepIndex: -1,
      stepStartedAt: 0,
      stepSubmissions: {},
      promptPool,
      promptCursor: 0,
      roster,
      knownParticipants,
      players: {},
      playerOrder: [],
      teams: [],
      chains: [],
      premiereChainIndex: 0,
      premiereRevealStep: 0,
      favoriteVotes: {},
      awards: [],
      winnerIds: [],
      winningTeamIndex: null,
      rematchNumber: 0,
      resultCommitted: false,
      scored: false,
      favoriteBonusApplied: false,
    };

    const state = rebuildLobby(ctx, base);
    if (usedFallback) {
      return {
        state,
        effects: [
          {
            type: "toast",
            message: "Selected pack unavailable — using built-in Doodle Drift prompts instead.",
            level: "warning",
            audience: "all",
          },
        ],
      };
    }
    return { state };
  },

  handleAction(ctx, state, actor, action) {
    switch (action.type) {
      case "submit_drawing": {
        const validation = validateActiveSubmission(state, actor, ["draw", "redraw"]);
        if ("error" in validation) return { state, error: validation.error };
        const parsed = DoodleDrawingSchema.safeParse(action.drawing);
        if (!parsed.success) return { state, error: "Invalid drawing data." };
        const drawing = cloneDrawing(parsed.data);
        if (countDrawingCoords(drawing) > DOODLE_MAX_TOTAL_COORDS) {
          return { state, error: "That drawing has too many points." };
        }
        const entry: DoodleDriftEntryRecord = {
          entryIndex: validation.stepIndex,
          kind: validation.kind,
          authorId: actor.participantId,
          drawing,
          timedOut: false,
          hiddenByMod: false,
          durationMs: elapsedStepMs(state, ctx.now),
        };
        const nextState: DoodleDriftState = {
          ...state,
          stepSubmissions: {
            ...state.stepSubmissions,
            [validation.chain.chainId]: entry,
          },
        };
        const auto = maybeAutoAdvanceStep(ctx, nextState);
        if (auto) return auto;
        return { state: nextState };
      }

      case "submit_caption": {
        const validation = validateActiveSubmission(state, actor, ["interpret"]);
        if ("error" in validation) return { state, error: validation.error };
        const caption = stripZeroWidth(action.caption).trim();
        if (caption.length < 1 || caption.length > 100) {
          return { state, error: "Caption must be between 1 and 100 characters." };
        }
        const entry: DoodleDriftEntryRecord = {
          entryIndex: validation.stepIndex,
          kind: validation.kind,
          authorId: actor.participantId,
          caption,
          timedOut: false,
          hiddenByMod: false,
          durationMs: elapsedStepMs(state, ctx.now),
        };
        const nextState: DoodleDriftState = {
          ...state,
          stepSubmissions: {
            ...state.stepSubmissions,
            [validation.chain.chainId]: entry,
          },
        };
        const auto = maybeAutoAdvanceStep(ctx, nextState);
        if (auto) return auto;
        return { state: nextState };
      }

      case "submit_guess": {
        const validation = validateActiveSubmission(state, actor, ["identify"]);
        if ("error" in validation) return { state, error: validation.error };
        const choiceIndex = action.choiceIndex;
        if (choiceIndex !== 0 && choiceIndex !== 1 && choiceIndex !== 2) {
          return { state, error: "Pick one of the three options." };
        }
        const entry: DoodleDriftEntryRecord = {
          entryIndex: validation.stepIndex,
          kind: validation.kind,
          authorId: actor.participantId,
          choiceIndex,
          timedOut: false,
          hiddenByMod: false,
          durationMs: elapsedStepMs(state, ctx.now),
        };
        const nextState: DoodleDriftState = {
          ...state,
          stepSubmissions: {
            ...state.stepSubmissions,
            [validation.chain.chainId]: entry,
          },
        };
        const auto = maybeAutoAdvanceStep(ctx, nextState);
        if (auto) return auto;
        return { state: nextState };
      }

      case "vote_favorite": {
        if (state.phase !== "premiere") {
          return { state, error: "Voting is only open during the premiere." };
        }
        if (state.roster[actor.participantId] === undefined) {
          return { state, error: "Only room participants can vote." };
        }
        const chainIndex = state.chains.findIndex(
          (chain) => chain.chainId === action.chainId,
        );
        if (chainIndex < 0) return { state, error: "That chain doesn't exist." };
        if (chainIndex > state.premiereChainIndex) {
          return { state, error: "That chain hasn't been shown yet." };
        }
        return {
          state: {
            ...state,
            favoriteVotes: {
              ...state.favoriteVotes,
              [actor.participantId]: action.chainId,
            },
          },
        };
      }

      case "gm_hide_entry": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        const chainIndex = state.chains.findIndex(
          (chain) => chain.chainId === action.chainId,
        );
        if (chainIndex < 0) return { state, error: "Chain not found." };
        const chain = state.chains[chainIndex];
        if (!chain) return { state, error: "Chain not found." };
        const entryIndex = action.entryIndex;

        if (entryIndex >= 0 && entryIndex < chain.entries.length) {
          const existing = chain.entries[entryIndex];
          if (!existing) return { state, error: "Entry not found." };
          const hidden = action.hidden ?? !existing.hiddenByMod;
          const updatedEntries = chain.entries.map((entry, idx) =>
            idx === entryIndex ? { ...entry, hiddenByMod: hidden } : entry,
          );
          const updatedChains = state.chains.map((entry, idx) =>
            idx === chainIndex ? { ...entry, entries: updatedEntries } : entry,
          );
          return { state: { ...state, chains: updatedChains } };
        }

        if (isActiveStepPhase(state.phase) && state.currentStepIndex === entryIndex) {
          const submission = state.stepSubmissions[chain.chainId];
          if (!submission) return { state, error: "Entry not found." };
          const hidden = action.hidden ?? !submission.hiddenByMod;
          return {
            state: {
              ...state,
              stepSubmissions: {
                ...state.stepSubmissions,
                [chain.chainId]: { ...submission, hiddenByMod: hidden },
              },
            },
          };
        }
        return { state, error: "Entry not found." };
      }

      case "gm_start": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (state.paused) return { state, error: "Game is paused — resume first." };
        if (state.phase === "podium") {
          return { state, error: "The match has ended — start a rematch." };
        }
        if (state.phase !== "briefing") {
          return { state, error: "The match has already started." };
        }
        const connectedActive = state.playerOrder.filter((id) =>
          isActiveConnectedPlayer(state, id),
        );
        if (connectedActive.length < 2) {
          return { state, error: "Need at least 2 connected players to start." };
        }
        if (
          state.chains.length === 0 ||
          state.chains.length !== state.playerOrder.length
        ) {
          return { state, error: "Need at least 2 players to start." };
        }
        const waiting: DoodleDriftState = {
          ...state,
          paused: false,
          pausedAt: null,
          stepPausedMs: 0,
          currentStepIndex: -1,
          stepSubmissions: {},
          awards: [],
          winnerIds: [],
          winningTeamIndex: null,
          resultCommitted: false,
          scored: false,
          favoriteBonusApplied: false,
          favoriteVotes: {},
        };
        const started = startStep(ctx, waiting, 0);
        const effects: GameEffect[] = [
          ...(started.effects ?? []),
          { type: "cue_sound", cue: CUE_ROUND_START, audience: "all" },
        ];
        return { state: started.state, effects };
      }

      case "gm_advance_step": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (
          action.expectedStepIndex !== undefined &&
          action.expectedStepIndex !== state.currentStepIndex
        ) {
          return { state };
        }
        if (!isActiveStepPhase(state.phase)) {
          return { state, error: "There is no active step to advance." };
        }
        if (state.paused) return { state, error: "Game is paused — resume first." };
        return finalizeStep(ctx, state);
      }

      case "gm_next_beat": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (
          (action.expectedChainIndex !== undefined &&
            action.expectedChainIndex !== state.premiereChainIndex) ||
          (action.expectedBeat !== undefined &&
            action.expectedBeat !== state.premiereRevealStep)
        ) {
          return { state };
        }
        if (state.phase === "podium") {
          return { state, error: "The match has already ended." };
        }
        if (state.phase !== "premiere") {
          return { state, error: "The premiere hasn't started yet." };
        }
        if (state.paused) return { state, error: "Game is paused — resume first." };
        return advancePremiereBeat(ctx, state);
      }

      case "gm_next_chain": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (
          action.expectedChainIndex !== undefined &&
          action.expectedChainIndex !== state.premiereChainIndex
        ) {
          return { state };
        }
        if (state.phase === "podium") {
          return { state, error: "The match has already ended." };
        }
        if (state.phase !== "premiere") {
          return { state, error: "The premiere hasn't started yet." };
        }
        if (state.paused) return { state, error: "Game is paused — resume first." };
        const nextChainIndex = state.premiereChainIndex + 1;
        if (nextChainIndex < state.chains.length) {
          const nextState: DoodleDriftState = {
            ...state,
            premiereChainIndex: nextChainIndex,
            premiereRevealStep: 0,
          };
          return { state: nextState, effects: premiereTimerEffects(state.config) };
        }
        return enterPodium(ctx, state);
      }

      case "gm_skip_to_podium": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (state.phase === "podium") {
          return { state, error: "The match has already ended." };
        }
        return enterPodium(ctx, state);
      }

      case "gm_toggle_pause": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        let timerId: string;
        if (isActiveStepPhase(state.phase)) {
          timerId = DOODLEDRIFT_STEP_TIMER_ID;
        } else if (state.phase === "premiere") {
          if (!state.config.autoAdvancePremiere) {
            return { state, error: "Premiere is manual — nothing to pause." };
          }
          timerId = DOODLEDRIFT_PREMIERE_TIMER_ID;
        } else {
          return { state, error: "Pause is only available during a round or premiere." };
        }
        if (!state.paused) {
          return {
            state: { ...state, paused: true, pausedAt: Number(ctx.now) },
            effects: [{ type: "pause_timer", timerId }],
          };
        }
        const pausedForMs =
          state.pausedAt !== null ? Math.max(0, Number(ctx.now) - state.pausedAt) : 0;
        const resumed: DoodleDriftState = {
          ...state,
          paused: false,
          pausedAt: null,
          stepPausedMs: state.stepPausedMs + pausedForMs,
        };
        const auto = maybeAutoAdvanceStep(ctx, resumed);
        if (auto) return auto;
        return {
          state: resumed,
          effects: [{ type: "resume_timer", timerId }],
        };
      }

      case "gm_end_match": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (state.phase === "podium") {
          return { state, error: "The match has already ended." };
        }
        return enterPodium(ctx, state);
      }

      case "gm_rematch": {
        if (!actor.isGm) return { state, error: "Only the game master can do that." };
        if (state.phase !== "podium") {
          return { state, error: "A rematch is only available after the match ends." };
        }
        const connectedCompeting = Object.values(state.roster).filter(
          (participant) => isCompetingParticipant(participant) && participant.connected,
        );
        const minRematchPlayers = DOODLEDRIFT_MANIFEST.minPlayers;
        if (connectedCompeting.length < minRematchPlayers) {
          return {
            state,
            error: `Need at least ${minRematchPlayers} connected players for a rematch.`,
          };
        }
        const connectedIds = new Set(connectedCompeting.map((participant) => participant.id));
        const orderedIds: string[] = [];
        for (const id of state.playerOrder) {
          if (connectedIds.has(id) && !orderedIds.includes(id)) orderedIds.push(id);
        }
        for (const participant of Object.values(state.roster)) {
          if (connectedIds.has(participant.id) && !orderedIds.includes(participant.id)) {
            orderedIds.push(participant.id);
          }
        }

        const players: Record<string, DoodleDriftPlayerRecord> = {};
        for (const id of orderedIds) {
          const participant = state.roster[id];
          if (!participant) continue;
          players[id] = makePlayerRecord(participant, null);
        }
        const teams = buildTeams(state.config, orderedIds);
        if (state.config.mode === "teams") {
          for (const team of teams) {
            for (const id of team.memberIds) {
              const record = players[id];
              if (record) record.teamIndex = team.teamIndex;
            }
          }
        }
        const { relaySteps, squadRouting } = computeRelaySetup(
          state.config.mode,
          orderedIds,
          teams,
        );
        const promptDraw: PromptDrawState = {
          pool: [...state.promptPool],
          cursor: state.promptCursor,
        };
        const chains = buildChains(
          state.config.mode,
          orderedIds,
          players,
          teams,
          relaySteps,
          squadRouting,
          promptDraw,
          ctx.random,
        );

        const nextState: DoodleDriftState = {
          ...state,
          phase: "briefing",
          paused: false,
          pausedAt: null,
          stepPausedMs: 0,
          relaySteps,
          currentStepIndex: -1,
          stepStartedAt: 0,
          stepSubmissions: {},
          promptPool: promptDraw.pool,
          promptCursor: promptDraw.cursor,
          players,
          playerOrder: orderedIds,
          teams,
          chains,
          premiereChainIndex: 0,
          premiereRevealStep: 0,
          favoriteVotes: {},
          awards: [],
          winnerIds: [],
          winningTeamIndex: null,
          rematchNumber: state.rematchNumber + 1,
          resultCommitted: false,
          scored: false,
          favoriteBonusApplied: false,
        };
        return { state: nextState, effects: [{ type: "clear_all_timers" }] };
      }

      default:
        return { state, error: "Unknown action." };
    }
  },

  handleTimer(ctx, state, timerId) {
    if (timerId === DOODLEDRIFT_STEP_TIMER_ID) {
      if (state.paused) return { state };
      if (!isActiveStepPhase(state.phase)) return { state };
      return finalizeStep(ctx, state);
    }
    if (timerId === DOODLEDRIFT_PREMIERE_TIMER_ID) {
      if (state.paused || state.phase !== "premiere") return { state };
      return advancePremiereBeat(ctx, state);
    }
    return { state };
  },

  handleParticipantChange(ctx, state, event: ParticipantEvent) {
    let roster: Record<string, GameParticipant> = { ...state.roster };
    const known: Record<string, DoodleDriftKnownParticipant> = {
      ...state.knownParticipants,
    };
    const favoriteVotes: Record<string, string> = { ...state.favoriteVotes };
    const players: Record<string, DoodleDriftPlayerRecord> = { ...state.players };
    const playerOrder = [...state.playerOrder];
    const teams = state.teams.map((team) => ({
      ...team,
      memberIds: [...team.memberIds],
    }));

    const syncKnown = (participant: GameParticipant): void => {
      known[participant.id] = {
        id: participant.id,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
      };
    };

    const syncPlayerProfile = (participant: GameParticipant): void => {
      const existing = players[participant.id];
      if (!existing) return;
      players[participant.id] = {
        ...existing,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        connected: participant.connected,
      };
    };

    switch (event.type) {
      case "joined": {
        roster[event.participant.id] = { ...event.participant };
        syncKnown(event.participant);
        break;
      }
      case "profile_updated": {
        roster[event.participant.id] = { ...event.participant };
        syncKnown(event.participant);
        syncPlayerProfile(event.participant);
        break;
      }
      case "reconnected": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          roster[event.participantId] = { ...existingRoster, connected: true };
        }
        const existingPlayer = players[event.participantId];
        if (existingPlayer) {
          players[event.participantId] = { ...existingPlayer, connected: true };
        }
        break;
      }
      case "disconnected": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          roster[event.participantId] = { ...existingRoster, connected: false };
        }
        const existingPlayer = players[event.participantId];
        if (existingPlayer) {
          players[event.participantId] = { ...existingPlayer, connected: false };
        }
        break;
      }
      case "left": {
        const { [event.participantId]: _removedRoster, ...restRoster } = roster;
        void _removedRoster;
        roster = restRoster;
        delete favoriteVotes[event.participantId];
        const existingPlayer = players[event.participantId];
        if (existingPlayer) {
          players[event.participantId] = {
            ...existingPlayer,
            connected: false,
            departed: true,
          };
        }
        break;
      }
      case "gm_changed": {
        const existingRoster = roster[event.participantId];
        if (existingRoster) {
          roster[event.participantId] = {
            ...existingRoster,
            isGm: event.isGm,
            gmMode: event.gmMode,
          };
        }
        break;
      }
      default:
        break;
    }

    let rebuildNeeded = false;
    if (state.phase === "briefing") {
      if (
        event.type === "left" ||
        event.type === "gm_changed" ||
        (event.type === "joined" && isCompetingParticipant(event.participant))
      ) {
        rebuildNeeded = true;
      } else if (event.type === "reconnected") {
        const participant = roster[event.participantId];
        if (
          participant &&
          isCompetingParticipant(participant) &&
          players[event.participantId] === undefined
        ) {
          rebuildNeeded = true;
        }
      }
    }

    let nextState: DoodleDriftState = {
      ...state,
      roster,
      knownParticipants: known,
      players,
      playerOrder,
      teams,
      favoriteVotes,
    };

    if (rebuildNeeded) {
      nextState = rebuildLobby(ctx, nextState);
      return { state: nextState };
    }

    if (nextState.phase === "podium") {
      return { state: refreshPodiumOutcomes(nextState) };
    }

    if (
      state.phase !== "briefing" &&
      (event.type === "disconnected" ||
        event.type === "left" ||
        event.type === "reconnected" ||
        event.type === "gm_changed")
    ) {
      const auto = maybeAutoAdvanceStep(ctx, nextState);
      if (auto) return auto;
    }

    return { state: nextState };
  },

  projectState(state, viewer): DoodleDriftView {
    const moderating = isModeratingGm(viewer);
    const viewerId = viewer.kind === "participant" ? viewer.participantId : null;
    const myPlayer = viewerId ? state.players[viewerId] : undefined;
    const myPlayerId = !moderating && viewerId && myPlayer ? viewerId : null;
    const isSpectator =
      viewer.kind !== "participant" ||
      moderating ||
      myPlayer === undefined ||
      myPlayer.departed;

    const voteCounts = countVotes(state.chains, state.favoriteVotes);
    const scoring = projectVisibleScoring(state);
    const votesReceived = scoring.favoriteVotesReceived;
    const activeStep =
      isActiveStepPhase(state.phase) &&
      state.currentStepIndex >= 0 &&
      state.currentStepIndex < state.relaySteps.length
        ? state.currentStepIndex
        : -1;

    const submittedAuthors = new Set<string>();
    let submittedCount = 0;
    let expectedCount = 0;
    if (activeStep >= 0) {
      for (const chain of state.chains) {
        const assignedId = chain.assignments[activeStep];
        if (!assignedId) continue;
        const eligible = isActiveConnectedPlayer(state, assignedId);
        if (eligible) expectedCount += 1;
        const submission = state.stepSubmissions[chain.chainId];
        const hasSubmitted =
          submission !== undefined && submission.authorId === assignedId;
        if (eligible && hasSubmitted) submittedCount += 1;
        if (hasSubmitted) submittedAuthors.add(assignedId);
      }
    }

    const players: DoodleDriftPlayerSummary[] = orderedPlayerRecords(
      state,
      scoring.players,
    )
      .filter((player) => isActiveInStandings(state, player.id, scoring.players))
      .map((player) => ({
      id: player.id,
      nickname: player.nickname,
      avatarColor: player.avatarColor,
      avatarIcon: player.avatarIcon,
      connected: player.connected,
      departed: player.departed,
      teamIndex: state.config.mode === "teams" ? player.teamIndex : null,
      score: player.score,
      survivedCount: player.survivedCount,
      correctGuesses: player.correctGuesses,
      favoriteVotesReceived: votesReceived[player.id] ?? 0,
      submittedCurrentStep: activeStep >= 0 && submittedAuthors.has(player.id),
    }));

    const teams = buildTeamStandingsFrom(
      state,
      state.teams,
      scoring.players,
      scoring.chains,
    );

    const myTask =
      !moderating && viewerId !== null ? buildMyTask(state, viewerId) : null;

    let premiere: DoodleDriftPremiereChain | null = null;
    if (state.phase === "premiere") {
      const chain = state.chains[state.premiereChainIndex];
      if (chain) {
        premiere = buildPremiereChain(
          state,
          chain,
          state.premiereChainIndex,
          state.premiereRevealStep,
          moderating,
          voteCounts,
        );
      }
    }

    const podiumRecaps =
      state.phase === "podium"
        ? buildPodiumRecaps(state, moderating, voteCounts)
        : [];
    const podiumOutcome =
      state.phase === "podium" ? resolvePodiumOutcome(state) : null;
    const connectedCompetingCount = Object.values(state.roster).filter(
      (participant) => isCompetingParticipant(participant) && participant.connected,
    ).length;
    const canRematch = connectedCompetingCount >= DOODLEDRIFT_MANIFEST.minPlayers;

    let featuredChain: DoodleDriftPremiereChain | null = null;
    if (state.phase === "podium") {
      const featuredIdx = pickFeaturedChainIndex(state.chains, voteCounts);
      const featured = featuredIdx >= 0 ? state.chains[featuredIdx] : undefined;
      if (featured) {
        featuredChain = buildPremiereChain(
          state,
          featured,
          featuredIdx,
          featured.entries.length,
          moderating,
          voteCounts,
        );
      }
    }

    const modPreviews =
      moderating && state.phase !== "podium" ? buildModPreviews(state) : null;
    const myFavoriteChainId =
      viewerId !== null ? (state.favoriteVotes[viewerId] ?? null) : null;

    let activeTimerId: string | null = null;
    if (isActiveStepPhase(state.phase)) {
      activeTimerId = DOODLEDRIFT_STEP_TIMER_ID;
    } else if (state.phase === "premiere" && state.config.autoAdvancePremiere) {
      activeTimerId = DOODLEDRIFT_PREMIERE_TIMER_ID;
    }

    return {
      phase: state.phase,
      paused: state.paused,
      mode: state.config.mode,
      relaySteps: [...state.relaySteps],
      currentStepIndex: activeStep,
      totalSteps: state.relaySteps.length,
      config: state.config,
      players,
      teams,
      submittedCount,
      expectedCount,
      activeTimerId,
      myPlayerId,
      isSpectator,
      myTask,
      premiere,
      myFavoriteChainId,
      modPreviews,
      podiumRecaps,
      featuredChain,
      awards: podiumOutcome ? podiumOutcome.awards : state.awards,
      winnerIds: podiumOutcome ? podiumOutcome.winnerIds : state.winnerIds,
      winningTeamIndex: podiumOutcome
        ? podiumOutcome.winningTeamIndex
        : state.winningTeamIndex,
      rematchNumber: state.rematchNumber,
      canRematch,
    };
  },

  getLeaderboard(state): LeaderboardSnapshot | null {
    const scoring = projectVisibleScoring(state);
    const votesReceived = scoring.favoriteVotesReceived;
    const subtitle =
      state.phase === "podium"
        ? "Final results"
        : state.phase === "briefing"
          ? "Waiting to start"
          : state.phase === "premiere"
            ? "Premiere"
            : `Step ${Math.min(
                Math.max(1, state.currentStepIndex + 1),
                Math.max(1, state.relaySteps.length),
              )} of ${state.relaySteps.length}`;

    if (state.config.mode === "teams" && state.teams.length > 0) {
      const standings = buildTeamStandingsFrom(
        state,
        state.teams,
        scoring.players,
        scoring.chains,
      );
      const standingByIndex = new Map(
        standings.map((row) => [row.teamIndex, row] as const),
      );
      const allSquadRows: DoodleDriftTeamStanding[] = state.teams
        .map((team) => {
          const standing = standingByIndex.get(team.teamIndex);
          if (standing) return standing;
          const teamChains = scoring.chains.filter(
            (chain) => chain.teamIndex === team.teamIndex,
          );
          return {
            teamIndex: team.teamIndex,
            name: team.name,
            colorHex: team.colorHex,
            memberIds: team.memberIds.filter((id) =>
              isActiveInStandings(state, id, scoring.players),
            ),
            rawPoints: 0,
            score: 0,
            chainsRecovered: teamChains.filter((chain) => chain.survived).length,
            chainsTotal: teamChains.length,
          };
        });
      const nonEmptySquads = allSquadRows.filter((row) => row.memberIds.length > 0);
      const squadRows = (nonEmptySquads.length > 0 ? nonEmptySquads : allSquadRows).sort(
          (a, b) => b.score - a.score || b.rawPoints - a.rawPoints || a.teamIndex - b.teamIndex,
        );
      let lastScore: number | undefined;
      let lastRawPoints: number | undefined;
      let lastRank = 1;
      const entries: LeaderboardEntry[] = squadRows.map((team, index) => {
        const rank =
          lastScore !== undefined &&
          lastRawPoints !== undefined &&
          team.score === lastScore &&
          team.rawPoints === lastRawPoints
            ? lastRank
            : index + 1;
        lastScore = team.score;
        lastRawPoints = team.rawPoints;
        lastRank = rank;
        const record = state.teams.find((entry) => entry.teamIndex === team.teamIndex);
        const preset = TEAM_PRESETS[team.teamIndex] ?? TEAM_PRESETS[0];
        const teamId = record?.teamId ?? preset.id;
        const badge = `${team.chainsRecovered}/${team.chainsTotal} survived`;
        return {
          id: teamId,
          label: team.name,
          avatarColor: preset.colorId,
          teamId,
          teamName: team.name,
          teamColor: team.colorHex,
          memberIds: [...team.memberIds],
          score: team.score,
          delta: 0,
          rank,
          badge,
          meta: {
            detail: badge,
            chainsRecovered: team.chainsRecovered,
            chainsTotal: team.chainsTotal,
            memberCount: team.memberIds.length,
          },
        };
      });
      return {
        title: "Squad Standings",
        subtitle,
        unit: "pts",
        mode: "team",
        entries,
      };
    }

    const rankedAll = rankedPlayersFrom(state, scoring.players);
    const activeRanked = rankedAll.filter(({ player }) =>
      isActiveInStandings(state, player.id, scoring.players),
    );
    const rankedPool = activeRanked.length > 0 ? activeRanked : rankedAll;
    let lastScore: number | undefined;
    let lastRank = 1;
    const ranked = rankedPool.map(({ player }, index) => {
      const rank =
        lastScore !== undefined && player.score === lastScore ? lastRank : index + 1;
      lastScore = player.score;
      lastRank = rank;
      return { player, rank };
    });

    const entries: LeaderboardEntry[] = ranked.map(({ player, rank }) => {
      const team =
        state.config.mode === "teams" && player.teamIndex !== null
          ? state.teams.find((entry) => entry.teamIndex === player.teamIndex)
          : undefined;
      const detail = `${player.survivedCount} survived · ${player.correctGuesses} exact`;
      const entry: LeaderboardEntry = {
        id: player.id,
        label: player.nickname,
        avatarColor: player.avatarColor,
        avatarIcon: player.avatarIcon,
        score: player.score,
        delta: 0,
        rank,
        badge: detail,
        meta: {
          detail,
          survivedCount: player.survivedCount,
          correctGuesses: player.correctGuesses,
          favoriteVotesReceived: votesReceived[player.id] ?? 0,
        },
      };
      if (team) {
        entry.teamId = team.teamId;
        entry.teamName = team.name;
        entry.teamColor = team.colorHex;
      }
      return entry;
    });

    return {
      title: "Doodle Drift Standings",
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
