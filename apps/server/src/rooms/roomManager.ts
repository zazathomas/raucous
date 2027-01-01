import { Buffer } from "node:buffer";

import {
  type AnyServerGameModule,
  type GameActor,
  type GameContext,
  type GameEffect,
  type GameFinalResult,
  type GameParticipant,
  type GameStandingResult,
  isCompetingParticipant,
  type ParticipantEvent,
  rankScoreEntries,
  shuffleArray,
  type StateViewer,
  type TransitionResult,
} from "@raucous/game-sdk";
import {
  type ActiveGamePublic,
  type ActiveTimerPublic,
  type AvatarColorId,
  type AvatarIconId,
  type ClientMessage,
  ClientMessageSchema,
  type CreateRoomRequest,
  type CreateRoomResponse,
  computePlacementPoints,
  type GameManifest,
  generateRoomCode,
  getAvatarColor,
  getAvatarIcon,
  type GmMode,
  isValidRoomCode,
  type JoinRoomRequest,
  type JoinRoomResponse,
  type ReactionAudioMode,
  type ReactionAudioTarget,
  type LeaderboardSnapshot,
  normalizeRoomCode,
  type ParticipantPublic,
  pickRandomAvatar,
  type RoomPreviewResponse,
  type RoomStatePublic,
  type RoomStatus,
  type RoomTeamsState,
  type ServerMessage,
  type SessionLeaderboardEntry,
  type SessionScoringMode,
  type SessionTeamLeaderboardEntry,
  type SoundCue,
  TEAM_PRESETS,
  type ViewerSelf,
} from "@raucous/shared";
import { asc, count, eq } from "drizzle-orm";

import type { Database } from "../db/client.js";
import { gameResults, roomParticipants, rooms } from "../db/schema.js";
import { HttpError } from "../errors.js";
import { ClubService, type StoredStanding } from "../services/clubService.js";
import { generateDeviceToken, generateId, hashDeviceToken } from "../services/crypto.js";
import type { PackService } from "../services/packService.js";
import type { ServerGameRegistry } from "@raucous/game-sdk";

/* -------------------------------------------------------------------------- */
/* Socket abstraction                                                         */
/* -------------------------------------------------------------------------- */

/** Minimal shape shared by `ws` sockets and test doubles. */
export interface SocketLike {
  readyState?: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type ClientConnection =
  | { kind: "participant"; participantId: string; socket: SocketLike }
  | { kind: "stage"; socket: SocketLike };

const SOCKET_OPEN = 1;

function safeSend(socket: SocketLike, payload: string | ServerMessage): void {
  const state = socket.readyState;
  if (typeof state === "number" && state !== SOCKET_OPEN) {
    return;
  }
  try {
    socket.send(typeof payload === "string" ? payload : JSON.stringify(payload));
  } catch {
    // Never let a dead socket crash the room loop.
  }
}

function safeClose(socket: SocketLike, code?: number, reason?: string): void {
  try {
    socket.close(code, reason);
  } catch {
    // ignore
  }
}

function decodeRawData(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (raw instanceof ArrayBuffer) return Buffer.from(new Uint8Array(raw)).toString("utf8");
  if (Array.isArray(raw)) {
    return Buffer.concat(raw.filter((chunk): chunk is Uint8Array => chunk instanceof Uint8Array)).toString("utf8");
  }
  return String(raw);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error";
}

/* -------------------------------------------------------------------------- */
/* Internal runtime state                                                     */
/* -------------------------------------------------------------------------- */

interface TimerRuntime {
  timerId: string;
  label?: string;
  durationMs: number;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  remainingMs: number;
  timeout: NodeJS.Timeout | null;
}

interface ActiveGameRuntime {
  gameId: string;
  module: AnyServerGameModule;
  manifest: GameManifest;
  config: unknown;
  state: unknown;
  timers: Map<string, TimerRuntime>;
  resultCommitted: boolean;
}

interface ParticipantRuntime {
  id: string;
  roomId: string;
  deviceTokenHash: string;
  clubProfileId: string | null;
  clubHandle: string | null;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  isGm: boolean;
  gmMode: GmMode;
  sessionPoints: number;
  gamesPlayed: number;
  wins: number;
  lastGameDelta: number;
  winStreak: number;
  previousRank?: number;
  joinedAt: number;
  connected: boolean;
}

interface RoomTeamsRuntime {
  enabled: boolean;
  teamCount: number; // 2..4
  teamNames: string[];
  assignments: Record<string, string>; // participantId -> TEAM_PRESETS[i].id
}

interface RoomRuntime {
  id: string;
  code: string;
  name: string;
  status: RoomStatus;
  sessionScoringMode: SessionScoringMode;
  hostParticipantId: string | null;
  roomTeams: RoomTeamsRuntime;
  reactionAudioMode: ReactionAudioMode;
  createdAt: number;
  closedAt: number | null;
  participants: Map<string, ParticipantRuntime>;
  activeGame: ActiveGameRuntime | null;
  selectedGameId: string | null;
  selectedGameConfig: unknown;
  gameConfigsByGameId: Map<string, unknown>;
  gameHistoryCount: number;
  participantSockets: Map<string, Set<SocketLike>>;
  stageSockets: Set<SocketLike>;
  allGmsDisconnectedSince: number | null;
  lastActivityAt: number;
}

const MIN_ROOM_TEAM_COUNT = 2;
const MAX_ROOM_TEAM_COUNT = 4;
/** Hard roster ceiling so a single room can never fan out unbounded sockets/snapshots. */
const MAX_ROOM_PARTICIPANTS = 64;
const MAX_SOCKETS_PER_PARTICIPANT = 6;
const MAX_STAGE_SOCKETS_PER_ROOM = 8;

export type AttachParticipantResult =
  | { ok: true; participantId: string }
  | {
      ok: false;
      reason: "ROOM_NOT_FOUND" | "ROOM_CLOSED" | "INVALID_TOKEN" | "TOO_MANY_CONNECTIONS";
    };

export type AttachStageResult =
  | { ok: true }
  | { ok: false; reason: "ROOM_NOT_FOUND" | "ROOM_CLOSED" | "TOO_MANY_CONNECTIONS" };

function createDefaultRoomTeams(): RoomTeamsRuntime {
  return { enabled: false, teamCount: 2, teamNames: [], assignments: {} };
}

function clampRoomTeamCount(value: number): number {
  if (!Number.isFinite(value)) return 2;
  return Math.min(MAX_ROOM_TEAM_COUNT, Math.max(MIN_ROOM_TEAM_COUNT, Math.round(value)));
}

function sanitizeRoomTeams(raw: unknown): RoomTeamsRuntime {
  const fallback = createDefaultRoomTeams();
  if (!isRecord(raw)) return fallback;

  const teamCount =
    typeof raw.teamCount === "number"
      ? clampRoomTeamCount(raw.teamCount)
      : fallback.teamCount;

  const teamNames = Array.isArray(raw.teamNames)
    ? raw.teamNames
        .filter((name): name is string => typeof name === "string")
        .map((name) => name.trim())
        .filter((name) => name.length > 0)
        .slice(0, MAX_ROOM_TEAM_COUNT)
        .map((name) => name.slice(0, 28))
    : [];

  const assignments: Record<string, string> = {};
  if (isRecord(raw.assignments)) {
    for (const [participantId, teamId] of Object.entries(raw.assignments)) {
      if (typeof teamId === "string" && teamId.length > 0) {
        assignments[participantId] = teamId;
      }
    }
  }

  return {
    enabled: raw.enabled === true,
    teamCount,
    teamNames,
    assignments,
  };
}

function parseRoomTeamsJson(json: string | null | undefined): RoomTeamsRuntime {
  if (!json) return createDefaultRoomTeams();
  try {
    return sanitizeRoomTeams(JSON.parse(json));
  } catch {
    return createDefaultRoomTeams();
  }
}

/* -------------------------------------------------------------------------- */
/* RoomManager                                                                */
/* -------------------------------------------------------------------------- */

export interface RoomManagerDeps {
  db: Database;
  registry: ServerGameRegistry;
  packService: PackService;
  clubService: ClubService;
  gmClaimGraceMs?: number;
  idleRoomEvictMs?: number;
  sweepIntervalMs?: number;
}

const DEFAULT_GM_CLAIM_GRACE_MS = 30_000;
const DEFAULT_IDLE_ROOM_EVICT_MS = 4 * 60 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const SOCKET_MESSAGE_LIMIT = 80;
const SOCKET_MESSAGE_WINDOW_MS = 10_000;
const REACTION_BURST_LIMIT = 3;
const REACTION_BURST_WINDOW_MS = 1_000;
const WHEEL_SPIN_DURATION_MS = 3_800;

function shortId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const INVISIBLE_NICKNAME_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** Strip zero-width/bidi control characters and trim whitespace. */
function sanitizeNickname(raw: string): string {
  return raw.replace(INVISIBLE_NICKNAME_CHARS, "").trim();
}

export class RoomManager {
  private readonly db: Database;
  private readonly registry: ServerGameRegistry;
  private readonly packService: PackService;
  private readonly clubService: ClubService;
  private readonly roomsByCode = new Map<string, RoomRuntime>();
  private readonly gmClaimGraceMs: number;
  private readonly idleRoomEvictMs: number;
  private sweepTimer: NodeJS.Timeout | null = null;
  private readonly participantMessageTimestamps = new Map<string, number[]>();
  private readonly stageMessageTimestamps = new WeakMap<SocketLike, number[]>();
  private readonly reactionTimestamps = new Map<string, number[]>();
  private readonly random: () => number = Math.random;

  constructor(deps: RoomManagerDeps) {
    this.db = deps.db;
    this.registry = deps.registry;
    this.packService = deps.packService;
    this.clubService = deps.clubService;
    this.gmClaimGraceMs = deps.gmClaimGraceMs ?? DEFAULT_GM_CLAIM_GRACE_MS;
    this.idleRoomEvictMs = deps.idleRoomEvictMs ?? DEFAULT_IDLE_ROOM_EVICT_MS;
    const sweepIntervalMs = deps.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    if (sweepIntervalMs > 0) {
      this.sweepTimer = setInterval(() => {
        this.evictIdleRooms();
      }, sweepIntervalMs);
      this.sweepTimer.unref?.();
    }
  }

  /**
   * Picks a clean, unique nickname within a room: if another participant
   * already uses the same name (case-insensitive), appends " (2)", " (3)", …
   * while keeping the final nickname within 24 characters.
   */
  private disambiguateNickname(
    room: RoomRuntime,
    desired: string,
    excludeParticipantId?: string,
  ): string {
    const taken = new Set<string>();
    for (const participant of room.participants.values()) {
      if (excludeParticipantId && participant.id === excludeParticipantId) continue;
      taken.add(participant.nickname.trim().toLowerCase());
    }
    if (!taken.has(desired.toLowerCase())) return desired;
    let suffixNumber = 2;
    while (true) {
      const suffix = ` (${suffixNumber})`;
      const maxBase = Math.max(1, 24 - suffix.length);
      const base = Array.from(desired).slice(0, maxBase).join("").trimEnd();
      const candidate = `${base}${suffix}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
      suffixNumber += 1;
    }
  }

  /* ------------------------------------------------------------------ */
  /* REST-facing room lifecycle                                         */
  /* ------------------------------------------------------------------ */

  createRoom(input: CreateRoomRequest): CreateRoomResponse {
    const code = input.roomCode
      ? this.reserveCustomRoomCode(input.roomCode)
      : this.generateUniqueRoomCode();
    const now = Date.now();
    const roomId = generateId();
    const profile = input.clubProfileToken
      ? this.clubService.getProfileByToken(input.clubProfileToken)
      : null;
    const picked = pickRandomAvatar();
    const nickname = sanitizeNickname(input.nickname);
    if (!nickname) {
      throw new HttpError(400, "A nickname is required to create a room.", "NICKNAME_REQUIRED");
    }
    const name = input.roomName?.trim() || `${nickname}'s Room`;
    const sessionScoringMode: SessionScoringMode = input.sessionScoringMode ?? "placement";

    const roomTeams = createDefaultRoomTeams();
    const hostId = generateId();
    const room: RoomRuntime = {
      id: roomId,
      code,
      name,
      status: "lobby",
      sessionScoringMode,
      hostParticipantId: hostId,
      roomTeams,
      reactionAudioMode: "tv_only",
      createdAt: now,
      closedAt: null,
      participants: new Map(),
      activeGame: null,
      selectedGameId: null,
      selectedGameConfig: null,
      gameConfigsByGameId: new Map(),
      gameHistoryCount: 0,
      participantSockets: new Map(),
      stageSockets: new Set(),
      allGmsDisconnectedSince: null,
      lastActivityAt: now,
    };

    const deviceToken = generateDeviceToken();
    const participant: ParticipantRuntime = {
      id: hostId,
      roomId,
      deviceTokenHash: hashDeviceToken(deviceToken),
      clubProfileId: profile?.id ?? null,
      clubHandle: profile?.handle ?? null,
      nickname,
      avatarColor: input.avatarColor ?? profile?.avatarColor ?? picked.avatarColor,
      avatarIcon: input.avatarIcon ?? profile?.avatarIcon ?? picked.avatarIcon,
      isGm: true,
      gmMode: "playing",
      sessionPoints: 0,
      gamesPlayed: 0,
      wins: 0,
      lastGameDelta: 0,
      winStreak: 0,
      joinedAt: now,
      connected: false,
    };
    room.participants.set(participant.id, participant);

    this.db
      .insert(rooms)
      .values({
        id: roomId,
        code,
        name,
        status: "lobby",
        sessionScoringMode,
        hostParticipantId: hostId,
        roomTeamsJson: JSON.stringify(roomTeams),
        reactionAudioMode: "tv_only",
        createdAt: now,
        closedAt: null,
      })
      .run();
    this.insertParticipantRow(participant);

    this.roomsByCode.set(code, room);

    return {
      roomCode: code,
      roomId,
      participantId: participant.id,
      deviceToken,
    };
  }

  getRoomPreview(code: string): RoomPreviewResponse | null {
    const room = this.ensureRoom(code);
    if (!room) return null;
    const activeGameName =
      room.activeGame?.manifest.name ??
      (room.selectedGameId ? this.registry.get(room.selectedGameId)?.manifest.name ?? null : null);
    return {
      code: room.code,
      name: room.name,
      status: room.status,
      participantCount: room.participants.size,
      activeGameName,
    };
  }

  joinRoom(code: string, input: JoinRoomRequest): JoinRoomResponse {
    const room = this.requireRoom(code);
    if (room.status === "closed") {
      throw new HttpError(409, "This room is closed.", "ROOM_CLOSED");
    }
    room.lastActivityAt = Date.now();

    const profile = input.clubProfileToken
      ? this.clubService.getProfileByToken(input.clubProfileToken)
      : null;

    if (input.deviceToken) {
      const tokenHash = hashDeviceToken(input.deviceToken);
      const existing = this.findParticipantByTokenHash(room, tokenHash);
      if (existing) {
        let changed = false;
        if (input.nickname !== undefined) {
          const nickname = sanitizeNickname(input.nickname);
          if (nickname && nickname !== existing.nickname) {
            const unique = this.disambiguateNickname(room, nickname, existing.id);
            if (unique !== existing.nickname) {
              existing.nickname = unique;
              changed = true;
            }
          }
        }
        if (input.avatarColor !== undefined && input.avatarColor !== existing.avatarColor) {
          existing.avatarColor = input.avatarColor;
          changed = true;
        }
        if (input.avatarIcon !== undefined && input.avatarIcon !== existing.avatarIcon) {
          existing.avatarIcon = input.avatarIcon;
          changed = true;
        }
        if (profile && existing.clubProfileId !== profile.id) {
          existing.clubProfileId = profile.id;
          existing.clubHandle = profile.handle;
          changed = true;
        }
        if (changed) {
          this.persistParticipant(existing);
          this.dispatchParticipantEvent(room, {
            type: "profile_updated",
            participant: toGameParticipant(existing),
          });
          this.broadcastSnapshots(room);
        }
        return {
          roomCode: room.code,
          roomId: room.id,
          participantId: existing.id,
          deviceToken: input.deviceToken,
          reconnected: true,
        };
      }
    }

    const rawNickname =
      sanitizeNickname(input.nickname ?? "") || sanitizeNickname(profile?.displayName ?? "");
    if (!rawNickname) {
      throw new HttpError(400, "A nickname is required to join.", "NICKNAME_REQUIRED");
    }
    if (room.participants.size >= MAX_ROOM_PARTICIPANTS) {
      throw new HttpError(
        409,
        `This room is full (${MAX_ROOM_PARTICIPANTS} players max).`,
        "ROOM_FULL",
      );
    }
    const nickname = this.disambiguateNickname(room, rawNickname);

    const picked = pickRandomAvatar();
    const deviceToken =
      input.deviceToken && input.deviceToken.length > 0 ? input.deviceToken : generateDeviceToken();
    const now = Date.now();
    const participant: ParticipantRuntime = {
      id: generateId(),
      roomId: room.id,
      deviceTokenHash: hashDeviceToken(deviceToken),
      clubProfileId: profile?.id ?? null,
      clubHandle: profile?.handle ?? null,
      nickname,
      avatarColor: input.avatarColor ?? profile?.avatarColor ?? picked.avatarColor,
      avatarIcon: input.avatarIcon ?? profile?.avatarIcon ?? picked.avatarIcon,
      isGm: false,
      gmMode: "playing",
      sessionPoints: 0,
      gamesPlayed: 0,
      wins: 0,
      lastGameDelta: 0,
      winStreak: 0,
      joinedAt: now,
      connected: false,
    };
    room.participants.set(participant.id, participant);
    this.insertParticipantRow(participant);

    this.dispatchParticipantEvent(room, {
      type: "joined",
      participant: toGameParticipant(participant),
    });
    this.broadcastSnapshots(room);

    // Chime on Big Screen TV + connected Host/GM phones when a new player walks in.
    const joinCue = { type: "cue:sound" as const, cue: "player_join" as const };
    for (const s of room.stageSockets) {
      safeSend(s, joinCue);
    }
    for (const [pid, sockets] of room.participantSockets) {
      if (pid === participant.id) continue;
      const existing = room.participants.get(pid);
      if (existing?.isGm) {
        for (const s of sockets) {
          safeSend(s, joinCue);
        }
      }
    }

    return {
      roomCode: room.code,
      roomId: room.id,
      participantId: participant.id,
      deviceToken,
      reconnected: false,
    };
  }

  /* ------------------------------------------------------------------ */
  /* WebSocket lifecycle                                                */
  /* ------------------------------------------------------------------ */

  isRoomClosed(code: string): boolean {
    const room = this.ensureRoom(code);
    return room?.status === "closed";
  }

  attachParticipantSocket(
    code: string,
    deviceToken: string,
    socket: SocketLike,
  ): AttachParticipantResult {
    const room = this.ensureRoom(code);
    if (!room) return { ok: false, reason: "ROOM_NOT_FOUND" };
    if (room.status === "closed") return { ok: false, reason: "ROOM_CLOSED" };
    const participant = this.findParticipantByTokenHash(room, hashDeviceToken(deviceToken));
    if (!participant) return { ok: false, reason: "INVALID_TOKEN" };

    let sockets = room.participantSockets.get(participant.id);
    if (
      sockets &&
      !sockets.has(socket) &&
      sockets.size >= MAX_SOCKETS_PER_PARTICIPANT
    ) {
      safeClose(socket, 4008, "TOO_MANY_CONNECTIONS");
      return { ok: false, reason: "TOO_MANY_CONNECTIONS" };
    }
    room.lastActivityAt = Date.now();

    if (!sockets) {
      sockets = new Set<SocketLike>();
      room.participantSockets.set(participant.id, sockets);
    }
    sockets.add(socket);

    const wasConnected = participant.connected;
    participant.connected = true;
    this.refreshGmDisconnectTimer(room);

    if (!wasConnected) {
      this.dispatchParticipantEvent(room, {
        type: "reconnected",
        participantId: participant.id,
      });
    }

    const viewer: StateViewer = {
      kind: "participant",
      participantId: participant.id,
      isGm: participant.isGm,
      gmMode: participant.gmMode,
    };
    safeSend(socket, this.buildSnapshotForViewer(room, viewer));

    if (!wasConnected) {
      this.broadcastSnapshots(room, socket);
    }

    return { ok: true, participantId: participant.id };
  }

  attachStageSocket(code: string, socket: SocketLike): AttachStageResult {
    const room = this.ensureRoom(code);
    if (!room) return { ok: false, reason: "ROOM_NOT_FOUND" };
    if (room.status === "closed") return { ok: false, reason: "ROOM_CLOSED" };
    if (!room.stageSockets.has(socket) && room.stageSockets.size >= MAX_STAGE_SOCKETS_PER_ROOM) {
      safeClose(socket, 4008, "TOO_MANY_CONNECTIONS");
      return { ok: false, reason: "TOO_MANY_CONNECTIONS" };
    }
    room.lastActivityAt = Date.now();
    const hadStage = room.stageSockets.size > 0;
    room.stageSockets.add(socket);
    if (!hadStage) {
      this.broadcastSnapshots(room);
    } else {
      safeSend(socket, this.buildSnapshotForViewer(room, { kind: "stage" }));
    }
    return { ok: true };
  }

  detachSocket(code: string, socket: SocketLike): void {
    const room = this.roomsByCode.get(normalizeRoomCode(code));
    if (!room) return;
    room.lastActivityAt = Date.now();

    if (room.stageSockets.delete(socket)) {
      if (room.stageSockets.size === 0) {
        this.broadcastSnapshots(room);
      }
      return;
    }

    let disconnectedParticipantId: string | null = null;
    for (const [participantId, sockets] of room.participantSockets) {
      if (!sockets.delete(socket)) continue;
      if (sockets.size === 0) {
        room.participantSockets.delete(participantId);
        const participant = room.participants.get(participantId);
        if (participant && participant.connected) {
          participant.connected = false;
          disconnectedParticipantId = participantId;
        }
      }
      break;
    }

    if (disconnectedParticipantId) {
      this.refreshGmDisconnectTimer(room);
      this.dispatchParticipantEvent(room, {
        type: "disconnected",
        participantId: disconnectedParticipantId,
      });
      this.broadcastSnapshots(room);
    }
  }

  /**
   * Evict rooms that have been completely idle (no sockets, no active game) for
   * at least `idleRoomEvictMs`. Returns the number of rooms removed.
   */
  evictIdleRooms(now: number = Date.now()): number {
    let removed = 0;
    for (const [code, room] of this.roomsByCode) {
      if (room.participantSockets.size > 0 || room.stageSockets.size > 0) continue;
      if (room.activeGame && room.status !== "closed") continue;
      if (now - room.lastActivityAt < this.idleRoomEvictMs) continue;
      if (room.activeGame) {
        this.clearGameTimers(room.activeGame);
        room.activeGame = null;
      }
      for (const participant of room.participants.values()) {
        this.participantMessageTimestamps.delete(participant.id);
        this.reactionTimestamps.delete(participant.id);
      }
      this.roomsByCode.delete(code);
      removed += 1;
    }
    return removed;
  }

  shutdown(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.participantMessageTimestamps.clear();
    this.reactionTimestamps.clear();
    for (const room of this.roomsByCode.values()) {
      if (room.activeGame) {
        this.clearGameTimers(room.activeGame);
      }
      for (const sockets of room.participantSockets.values()) {
        for (const socket of sockets) {
          safeClose(socket, 1001, "Server shutting down");
        }
      }
      for (const socket of room.stageSockets) {
        safeClose(socket, 1001, "Server shutting down");
      }
      room.participantSockets.clear();
      room.stageSockets.clear();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Message handling                                                   */
  /* ------------------------------------------------------------------ */

  handleClientMessage(code: string, conn: ClientConnection, rawData: unknown): void {
    try {
      this.processClientMessage(code, conn, rawData);
    } catch (err) {
      console.error(`[roomManager] unexpected error handling message in room ${code}:`, err);
      this.sendError(conn.socket, "INTERNAL_ERROR", "Something went wrong.");
    }
  }

  private processClientMessage(code: string, conn: ClientConnection, rawData: unknown): void {
    if (!this.allowSocketMessage(conn)) {
      this.sendError(conn.socket, "RATE_LIMITED", "You are sending messages too quickly. Slow down.");
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(decodeRawData(rawData));
    } catch {
      this.sendError(conn.socket, "INVALID_MESSAGE", "Message must be valid JSON.");
      return;
    }

    const parsed = ClientMessageSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue) {
        const detail = `${issue.path.join(".")}: ${issue.message}`;
        console.warn(`[roomManager] rejected invalid message in room ${code}: ${detail}`);
      }
      this.sendError(conn.socket, "INVALID_MESSAGE", "Invalid request payload.");
      return;
    }
    const msg: ClientMessage = parsed.data;

    if (msg.type === "ping") {
      safeSend(conn.socket, { type: "pong", serverNow: Date.now() });
      return;
    }

    if (conn.kind === "stage") {
      this.sendError(conn.socket, "STAGE_READ_ONLY", "Stage connections are read-only.");
      return;
    }

    const room = this.ensureRoom(code);
    if (!room) {
      this.sendError(conn.socket, "ROOM_NOT_FOUND", "Room not found.");
      return;
    }
    room.lastActivityAt = Date.now();
    const actor = room.participants.get(conn.participantId);
    if (!actor) {
      this.sendError(conn.socket, "PARTICIPANT_NOT_FOUND", "You are no longer in this room.");
      return;
    }

    switch (msg.type) {
      case "room:update_settings":
        this.handleUpdateSettings(room, actor, conn.socket, msg);
        break;
      case "room:update_teams":
        this.handleUpdateTeams(room, actor, conn.socket, msg);
        break;
      case "room:set_gm":
        this.handleSetGm(room, actor, conn.socket, msg);
        break;
      case "room:claim_gm":
        this.handleClaimGm(room, actor, conn.socket);
        break;
      case "room:set_gm_mode":
        this.handleSetGmMode(room, actor, conn.socket, msg);
        break;
      case "room:kick_participant":
        this.handleKickParticipant(room, actor, conn.socket, msg);
        break;
      case "room:select_game":
        this.handleSelectGame(room, actor, conn.socket, msg);
        break;
      case "room:update_game_config":
        this.handleUpdateGameConfig(room, actor, conn.socket, msg);
        break;
      case "room:start_game":
        this.handleStartGame(room, actor, conn.socket, msg);
        break;
      case "room:end_game":
        this.handleEndGame(room, actor, conn.socket, msg);
        break;
      case "room:close_room":
        this.handleCloseRoom(room, actor, conn.socket);
        break;
      case "room:update_profile":
        this.handleUpdateProfile(room, actor, conn.socket, msg);
        break;
      case "room:react":
        this.handleReact(room, actor, conn.socket, msg);
        break;
      case "room:set_reaction_audio_mode":
        this.handleSetReactionAudioMode(room, actor, conn.socket, msg);
        break;
      case "room:spin_wheel":
        this.handleSpinWheel(room, actor, conn.socket, msg);
        break;
      case "game:action":
        this.handleGameAction(room, actor, conn.socket, msg);
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Individual message handlers                                        */
  /* ------------------------------------------------------------------ */

  private handleUpdateSettings(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:update_settings" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    let changed = false;
    if (msg.name !== undefined) {
      const name = msg.name.trim();
      if (name && name !== room.name) {
        room.name = name;
        changed = true;
      }
    }
    if (
      msg.sessionScoringMode !== undefined &&
      msg.sessionScoringMode !== room.sessionScoringMode
    ) {
      room.sessionScoringMode = msg.sessionScoringMode;
      changed = true;
    }
    if (changed) {
      this.persistRoom(room);
    }
    this.broadcastSnapshots(room);
  }

  private handleUpdateTeams(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:update_teams" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    const teams = room.roomTeams;
    let changed = false;

    if (msg.enabled !== undefined && msg.enabled !== teams.enabled) {
      teams.enabled = msg.enabled;
      changed = true;
    }

    if (msg.teamCount !== undefined) {
      const nextCount = clampRoomTeamCount(msg.teamCount);
      if (nextCount !== teams.teamCount) {
        teams.teamCount = nextCount;
        changed = true;
      }
    }

    const activePresetIds = new Set<string>(
      TEAM_PRESETS.slice(0, teams.teamCount).map((preset) => preset.id),
    );

    if (msg.teamNames !== undefined) {
      const nextNames = msg.teamNames
        .map((name) => name.trim())
        .filter((name) => name.length > 0)
        .slice(0, MAX_ROOM_TEAM_COUNT)
        .map((name) => name.slice(0, 28));
      if (JSON.stringify(nextNames) !== JSON.stringify(teams.teamNames)) {
        teams.teamNames = nextNames;
        changed = true;
      }
    }

    if (msg.assignments !== undefined) {
      const nextAssignments: Record<string, string> = {};
      // Keep existing valid explicit assignments for known participants.
      for (const [participantId, teamId] of Object.entries(teams.assignments)) {
        if (room.participants.has(participantId) && activePresetIds.has(teamId)) {
          nextAssignments[participantId] = teamId;
        }
      }
      // Apply the incoming assignments as an update patch.
      for (const [participantId, teamId] of Object.entries(msg.assignments)) {
        if (!room.participants.has(participantId)) continue;
        if (activePresetIds.has(teamId)) {
          nextAssignments[participantId] = teamId;
        } else {
          delete nextAssignments[participantId];
        }
      }
      if (JSON.stringify(nextAssignments) !== JSON.stringify(teams.assignments)) {
        teams.assignments = nextAssignments;
        changed = true;
      }
    }

    if (msg.shuffle === true) {
      const presets = TEAM_PRESETS.slice(0, teams.teamCount);
      const competingIds = [...room.participants.values()]
        .filter((p) => isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }))
        .map((p) => p.id);
      const shuffled = shuffleArray(competingIds);
      const nextAssignments: Record<string, string> = {};
      shuffled.forEach((participantId, index) => {
        const preset = presets[index % presets.length];
        if (preset) nextAssignments[participantId] = preset.id;
      });
      teams.assignments = nextAssignments;
      changed = true;
    }

    if (changed) {
      this.persistRoomTeams(room);
      this.syncSelectedGameConfigRoomTeams(room);
    }
    this.broadcastSnapshots(room);
  }

  private handleSetGm(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:set_gm" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    const target = room.participants.get(msg.targetParticipantId);
    if (!target) {
      this.sendError(socket, "PARTICIPANT_NOT_FOUND", "That participant is not in the room.");
      return;
    }
    if (!msg.isGm && target.isGm) {
      if (
        room.hostParticipantId !== null &&
        target.id === room.hostParticipantId &&
        actor.id !== room.hostParticipantId
      ) {
        this.sendError(
          socket,
          "CANNOT_DEMOTE_HOST",
          "The original host cannot be removed as Game Master by a Co-GM.",
        );
        return;
      }
      let gmCount = 0;
      for (const participant of room.participants.values()) {
        if (participant.isGm) gmCount += 1;
      }
      if (gmCount <= 1) {
        this.sendError(socket, "LAST_GM_REQUIRED", "At least one GM is required in the room.");
        return;
      }
    }
    if (target.isGm === msg.isGm) {
      this.broadcastSnapshots(room);
      return;
    }
    target.isGm = msg.isGm;
    if (!msg.isGm) {
      target.gmMode = "playing";
    }
    this.persistParticipant(target);
    this.refreshGmDisconnectTimer(room);
    this.dispatchParticipantEvent(room, {
      type: "gm_changed",
      participantId: target.id,
      isGm: target.isGm,
      gmMode: target.gmMode,
    });
    this.broadcastSnapshots(room);
  }

  private handleClaimGm(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
  ): void {
    if (actor.isGm) {
      this.broadcastSnapshots(room);
      return;
    }

    let gmConnected = false;
    for (const participant of room.participants.values()) {
      if (participant.isGm && participant.connected) {
        gmConnected = true;
        break;
      }
    }
    if (gmConnected) {
      this.sendError(socket, "GM_CLAIM_NOT_READY", "A Game Master is currently connected.");
      return;
    }

    const since = room.allGmsDisconnectedSince;
    if (since === null) {
      this.sendError(socket, "GM_CLAIM_NOT_READY", "No Game Master is currently offline to replace.");
      return;
    }

    const elapsed = Date.now() - since;
    if (elapsed < this.gmClaimGraceMs) {
      const remainingSeconds = Math.max(1, Math.ceil((this.gmClaimGraceMs - elapsed) / 1000));
      this.sendError(
        socket,
        "GM_CLAIM_NOT_READY",
        `You can claim Game Master in ${remainingSeconds}s.`,
      );
      return;
    }

    // Demote any offline former GMs so the rescued room has a single clear GM.
    for (const participant of room.participants.values()) {
      if (participant.id === actor.id || !participant.isGm) continue;
      participant.isGm = false;
      participant.gmMode = "playing";
      this.persistParticipant(participant);
      this.dispatchParticipantEvent(room, {
        type: "gm_changed",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      });
    }

    actor.isGm = true;
    this.persistParticipant(actor);
    // The rescued GM inherits host rights so the abandoned offline seat can be
    // kicked (the old host keeps CANNOT_KICK_HOST protection forever otherwise).
    room.hostParticipantId = actor.id;
    this.persistRoom(room);
    room.allGmsDisconnectedSince = null;
    this.dispatchParticipantEvent(room, {
      type: "gm_changed",
      participantId: actor.id,
      isGm: actor.isGm,
      gmMode: actor.gmMode,
    });
    this.broadcastSnapshots(room);
    this.sendToast(room, `${actor.nickname} claimed Game Master.`, "info", "all");
  }

  private handleSetGmMode(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:set_gm_mode" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    if (actor.gmMode !== msg.gmMode) {
      actor.gmMode = msg.gmMode;
      this.persistParticipant(actor);
      this.dispatchParticipantEvent(room, {
        type: "gm_changed",
        participantId: actor.id,
        isGm: actor.isGm,
        gmMode: actor.gmMode,
      });
    }
    this.broadcastSnapshots(room);
  }

  private handleKickParticipant(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:kick_participant" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    if (msg.targetParticipantId === actor.id) {
      this.sendError(socket, "CANNOT_KICK_SELF", "You cannot remove yourself from the room.");
      return;
    }
    const target = room.participants.get(msg.targetParticipantId);
    if (!target) {
      this.sendError(socket, "PARTICIPANT_NOT_FOUND", "That participant is not in the room.");
      return;
    }
    if (room.hostParticipantId !== null && target.id === room.hostParticipantId) {
      this.sendError(
        socket,
        "CANNOT_KICK_HOST",
        "The original host cannot be removed from the room.",
      );
      return;
    }

    room.participants.delete(target.id);
    this.participantMessageTimestamps.delete(target.id);
    this.reactionTimestamps.delete(target.id);
    this.db.delete(roomParticipants).where(eq(roomParticipants.id, target.id)).run();
    if (target.id in room.roomTeams.assignments) {
      delete room.roomTeams.assignments[target.id];
      this.persistRoomTeams(room);
    }

    const sockets = room.participantSockets.get(target.id);
    room.participantSockets.delete(target.id);
    if (sockets) {
      for (const targetSocket of sockets) {
        safeSend(targetSocket, {
          type: "error",
          code: "KICKED",
          message: "You were removed from the room.",
        });
        safeClose(targetSocket, 4003, "KICKED");
      }
    }

    this.refreshGmDisconnectTimer(room);
    this.dispatchParticipantEvent(room, { type: "left", participantId: target.id });
    this.broadcastSnapshots(room);
  }

  private handleSelectGame(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:select_game" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    const mod = this.registry.get(msg.gameId);
    if (!mod) {
      this.sendError(socket, "GAME_NOT_FOUND", `Game "${msg.gameId}" is not available.`);
      return;
    }
    let config: unknown;
    if (msg.config === undefined) {
      const remembered = room.gameConfigsByGameId.get(msg.gameId);
      if (remembered !== undefined) {
        const parsed = this.parseConfig(mod, remembered, true);
        config = parsed.ok
          ? this.normalizeConfigForRoomTeams(room, mod, parsed.config, false)
          : this.normalizeDefaultConfigWithRoomTeams(room, mod);
      } else {
        config = this.normalizeDefaultConfigWithRoomTeams(room, mod);
      }
    } else {
      const parsed = this.parseConfig(mod, msg.config, true);
      if (!parsed.ok) {
        this.sendError(socket, "INVALID_CONFIG", parsed.error);
        return;
      }
      config = this.normalizeConfigForRoomTeams(room, mod, parsed.config, false);
    }
    room.selectedGameId = msg.gameId;
    room.selectedGameConfig = config;
    room.gameConfigsByGameId.set(msg.gameId, config);
    this.broadcastSnapshots(room);
  }

  private handleUpdateGameConfig(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:update_game_config" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    const gameId = room.selectedGameId ?? room.activeGame?.gameId ?? null;
    if (!gameId) {
      this.sendError(socket, "NO_GAME_SELECTED", "Select a game first.");
      return;
    }
    const mod = this.registry.get(gameId);
    if (!mod) {
      this.sendError(socket, "GAME_NOT_FOUND", `Game "${gameId}" is not available.`);
      return;
    }
    const parsed = this.parseConfig(mod, msg.config, true);
    if (!parsed.ok) {
      this.sendError(socket, "INVALID_CONFIG", parsed.error);
      return;
    }
    const syncedConfig = this.normalizeConfigForRoomTeams(room, mod, parsed.config, false);
    room.selectedGameId = gameId;
    room.selectedGameConfig = syncedConfig;
    room.gameConfigsByGameId.set(gameId, syncedConfig);
    if (room.activeGame && room.activeGame.gameId === gameId) {
      room.activeGame.config = syncedConfig;
    }
    this.broadcastSnapshots(room);
  }

  private handleStartGame(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:start_game" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    const gameId = msg.gameId ?? room.selectedGameId;
    if (!gameId) {
      this.sendError(socket, "NO_GAME_SELECTED", "Select a game first.");
      return;
    }
    const mod = this.registry.get(gameId);
    if (!mod) {
      this.sendError(socket, "GAME_NOT_FOUND", `Game "${gameId}" is not available.`);
      return;
    }

    let config: unknown;
    if (msg.config !== undefined) {
      const parsed = this.parseConfig(
        mod,
        this.applyRoomTeamsToGameConfig(room, mod, msg.config),
        true,
      );
      if (!parsed.ok) {
        this.sendError(socket, "INVALID_CONFIG", parsed.error);
        return;
      }
      config = parsed.config;
    } else if (
      room.selectedGameId === gameId &&
      room.selectedGameConfig !== null &&
      room.selectedGameConfig !== undefined
    ) {
      const parsed = this.parseConfig(
        mod,
        this.applyRoomTeamsToGameConfig(room, mod, room.selectedGameConfig),
        true,
      );
      config = parsed.ok
        ? parsed.config
        : this.normalizeDefaultConfigWithRoomTeams(room, mod);
    } else {
      config = this.normalizeDefaultConfigWithRoomTeams(room, mod);
    }

    const competing = [...room.participants.values()].filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );
    if (competing.length < mod.manifest.minPlayers) {
      this.sendError(
        socket,
        "NOT_ENOUGH_PLAYERS",
        `This game needs at least ${mod.manifest.minPlayers} players (currently ${competing.length}).`,
      );
      return;
    }

    if (room.activeGame) {
      this.clearGameTimers(room.activeGame);
    }

    room.selectedGameId = gameId;
    room.selectedGameConfig = config;
    room.gameConfigsByGameId.set(gameId, config);

    const ctx = this.buildGameContext(room);
    let initial: TransitionResult<unknown>;
    try {
      initial = mod.createInitialState(ctx, config);
    } catch (err) {
      this.sendError(socket, "GAME_ERROR", errorMessage(err));
      return;
    }
    if (initial.error) {
      this.sendError(socket, "GAME_START_FAILED", initial.error);
      return;
    }

    // Freeze auto-balanced room-team placements into explicit assignments so a
    // mid-game roster change (e.g. a Playing GM switching to Moderating) can
    // never reshuffle the players who are already competing.
    this.freezeRoomTeamAssignments(room);

    const game: ActiveGameRuntime = {
      gameId,
      module: mod,
      manifest: mod.manifest,
      config,
      state: initial.state,
      timers: new Map(),
      resultCommitted: false,
    };
    room.activeGame = game;
    room.status = "in_game";
    room.lastActivityAt = Date.now();
    this.db.update(rooms).set({ status: "in_game" }).where(eq(rooms.id, room.id)).run();

    this.applyEffects(room, game, initial.effects ?? []);
    this.broadcastSnapshots(room);
  }

  private handleEndGame(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:end_game" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    let savedEarlyScores = false;
    let endedGameName: string | null = null;
    if (room.activeGame) {
      const game = room.activeGame;
      endedGameName = game.manifest.name;
      if (msg.commitScores && !game.resultCommitted) {
        const endActionParse = game.module.actionSchema.safeParse({ type: "end_game" });
        if (endActionParse.success) {
          try {
            const gameActor: GameActor = {
              participantId: actor.id,
              isGm: actor.isGm,
              gmMode: actor.gmMode,
            };
            const transition = game.module.handleAction(
              this.buildGameContext(room),
              game.state,
              gameActor,
              endActionParse.data,
            );
            if (!transition.error) {
              game.state = transition.state;
              for (const effect of transition.effects ?? []) {
                if (effect.type === "commit_result" && !game.resultCommitted) {
                  this.commitResult(room, game, effect.result);
                  savedEarlyScores = true;
                }
              }
            }
          } catch {
            // Fall through to leaderboard-derived commit below.
          }
        }
        if (!game.resultCommitted) {
          const partialResult = this.buildPartialResultFromLeaderboard(room, game);
          if (partialResult) {
            this.commitResult(room, game, partialResult);
            savedEarlyScores = true;
          }
        }
      }
      this.clearGameTimers(game);
      room.activeGame = null;
    }
    if (room.status !== "lobby") {
      room.status = "lobby";
      this.db.update(rooms).set({ status: "lobby" }).where(eq(rooms.id, room.id)).run();
    }
    room.lastActivityAt = Date.now();
    if (savedEarlyScores && endedGameName) {
      this.sendToast(
        room,
        `Saved ${endedGameName} scores to Tonight's Session!`,
        "success",
        "all",
      );
    }
    this.broadcastSnapshots(room);
  }

  private buildPartialResultFromLeaderboard(
    room: RoomRuntime,
    game: ActiveGameRuntime,
  ): GameFinalResult | null {
    let lb: LeaderboardSnapshot | null = null;
    try {
      lb = game.module.getLeaderboard(game.state) as LeaderboardSnapshot | null;
    } catch {
      return null;
    }
    if (!lb || lb.entries.length === 0) return null;

    const standings: GameStandingResult[] = [];
    const seen = new Set<string>();

    if (lb.mode === "team") {
      for (const entry of lb.entries) {
        const teamId = entry.teamId ?? entry.id;
        const teamName = entry.teamName ?? entry.label;
        const memberIds = entry.memberIds ?? [];
        for (const memberId of memberIds) {
          if (!room.participants.has(memberId) || seen.has(memberId)) continue;
          seen.add(memberId);
          standings.push({
            participantId: memberId,
            rawScore: entry.score,
            rank: entry.rank,
            teamId,
            teamName,
          });
        }
      }
      if (standings.length === 0 && Array.isArray(lb.secondaryEntries)) {
        for (const entry of lb.secondaryEntries) {
          if (!room.participants.has(entry.id) || seen.has(entry.id)) continue;
          seen.add(entry.id);
          const item: GameStandingResult = {
            participantId: entry.id,
            rawScore: entry.score,
            rank: entry.rank,
          };
          if (entry.teamId !== undefined) item.teamId = entry.teamId;
          if (entry.teamName !== undefined) item.teamName = entry.teamName;
          standings.push(item);
        }
      }
    } else {
      for (const entry of lb.entries) {
        if (!room.participants.has(entry.id) || seen.has(entry.id)) continue;
        seen.add(entry.id);
        const item: GameStandingResult = {
          participantId: entry.id,
          rawScore: entry.score,
          rank: entry.rank,
        };
        if (entry.teamId !== undefined) item.teamId = entry.teamId;
        if (entry.teamName !== undefined) item.teamName = entry.teamName;
        standings.push(item);
      }
    }

    if (standings.length === 0) return null;
    return {
      gameId: game.gameId,
      standings,
      summary: `${game.manifest.name} ended early — scores saved.`,
    };
  }

  private handleCloseRoom(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
  ): void {
    if (!this.requireGm(actor, socket)) return;

    const now = Date.now();
    if (room.activeGame) {
      this.clearGameTimers(room.activeGame);
      room.activeGame = null;
    }
    room.allGmsDisconnectedSince = null;
    room.status = "closed";
    room.closedAt = now;
    room.lastActivityAt = now;
    try {
      this.db
        .update(rooms)
        .set({ status: "closed", closedAt: now })
        .where(eq(rooms.id, room.id))
        .run();
    } catch (err) {
      console.error(`[roomManager] failed to persist closed room ${room.code}:`, err);
    }

    const message = `${actor.nickname} closed this room for everyone.`;
    const socketsToClose: SocketLike[] = [];
    for (const participantSockets of room.participantSockets.values()) {
      for (const s of participantSockets) {
        socketsToClose.push(s);
      }
    }
    for (const s of room.stageSockets) {
      socketsToClose.push(s);
    }

    room.participantSockets.clear();
    room.stageSockets.clear();
    for (const participant of room.participants.values()) {
      participant.connected = false;
      this.participantMessageTimestamps.delete(participant.id);
      this.reactionTimestamps.delete(participant.id);
    }
    this.roomsByCode.delete(room.code);

    for (const s of socketsToClose) {
      this.sendError(s, "ROOM_CLOSED", message);
      try {
        s.close(4010, "ROOM_CLOSED");
      } catch {
        /* ignore */
      }
    }
  }

  private handleUpdateProfile(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:update_profile" }>,
  ): void {
    let tokenChange: { id: string; handle: string } | null | undefined;
    if (msg.clubProfileToken === null) {
      tokenChange = null;
    } else if (msg.clubProfileToken !== undefined) {
      const profile = this.clubService.getProfileByToken(msg.clubProfileToken);
      if (!profile) {
        this.sendError(socket, "INVALID_PROFILE_TOKEN", "That club profile token is invalid.");
        return;
      }
      tokenChange = { id: profile.id, handle: profile.handle };
    }

    let changed = false;
    if (msg.nickname !== undefined) {
      const desired = sanitizeNickname(msg.nickname);
      if (desired && desired !== actor.nickname) {
        const nickname = this.disambiguateNickname(room, desired, actor.id);
        if (nickname !== actor.nickname) {
          actor.nickname = nickname;
          changed = true;
        }
      }
    }
    if (msg.avatarColor !== undefined && msg.avatarColor !== actor.avatarColor) {
      actor.avatarColor = msg.avatarColor;
      changed = true;
    }
    if (msg.avatarIcon !== undefined && msg.avatarIcon !== actor.avatarIcon) {
      actor.avatarIcon = msg.avatarIcon;
      changed = true;
    }
    if (tokenChange !== undefined) {
      if (tokenChange === null) {
        if (actor.clubProfileId !== null || actor.clubHandle !== null) {
          actor.clubProfileId = null;
          actor.clubHandle = null;
          changed = true;
        }
      } else if (
        actor.clubProfileId !== tokenChange.id ||
        actor.clubHandle !== tokenChange.handle
      ) {
        actor.clubProfileId = tokenChange.id;
        actor.clubHandle = tokenChange.handle;
        changed = true;
      }
    }

    if (changed) {
      this.persistParticipant(actor);
      this.dispatchParticipantEvent(room, {
        type: "profile_updated",
        participant: toGameParticipant(actor),
      });
    }
    this.broadcastSnapshots(room);
  }

  private handleReact(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    _socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:react" }>,
  ): void {
    if (!actor.connected) return;
    const now = Date.now();
    const windowStart = now - REACTION_BURST_WINDOW_MS;
    const history = this.reactionTimestamps.get(actor.id) ?? [];
    let firstKept = 0;
    while (firstKept < history.length && (history[firstKept] ?? 0) < windowStart) {
      firstKept += 1;
    }
    const recent = firstKept > 0 ? history.slice(firstKept) : history;
    if (recent.length >= REACTION_BURST_LIMIT) {
      this.reactionTimestamps.set(actor.id, recent);
      return;
    }
    recent.push(now);
    this.reactionTimestamps.set(actor.id, recent);
    room.lastActivityAt = now;

    const audioTarget: ReactionAudioTarget =
      room.stageSockets.size > 0 && room.reactionAudioMode === "tv_only" ? "stage" : "all";
    const message: ServerMessage = {
      type: "room:reaction",
      id: shortId(),
      participantId: actor.id,
      nickname: actor.nickname,
      avatarColor: actor.avatarColor,
      avatarIcon: actor.avatarIcon,
      reaction: msg.reaction,
      timestamp: now,
      audioTarget,
    };
    this.sendToAllSockets(room, message);
  }

  private handleSetReactionAudioMode(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:set_reaction_audio_mode" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    if (room.reactionAudioMode === msg.mode) {
      this.broadcastSnapshots(room);
      return;
    }
    room.reactionAudioMode = msg.mode;
    room.lastActivityAt = Date.now();
    this.db
      .update(rooms)
      .set({ reactionAudioMode: msg.mode })
      .where(eq(rooms.id, room.id))
      .run();
    this.sendToast(
      room,
      msg.mode === "tv_only"
        ? "Hype sounds set to TV only when TV is connected."
        : "Hype sounds set to TV + all phones.",
      "info",
      "all",
    );
    this.broadcastSnapshots(room);
  }

  private handleSpinWheel(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "room:spin_wheel" }>,
  ): void {
    if (!this.requireGm(actor, socket)) return;
    if (room.status !== "lobby") {
      this.sendError(socket, "INVALID_STATE", "The wheel can only be spun in the lobby.");
      return;
    }

    const competing = [...room.participants.values()].filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );
    const connectedCompetingCount = competing.filter((p) => p.connected).length;
    const competingCount = connectedCompetingCount > 0 ? connectedCompetingCount : competing.length;
    const fitsRoom = (mod: AnyServerGameModule): boolean =>
      competingCount >= mod.manifest.minPlayers && competingCount <= mod.manifest.maxPlayers;

    const requestedGameIds = msg.gameIds ?? [];
    const seen = new Set<string>();
    const explicitCandidates: string[] = [];
    for (const gameId of requestedGameIds) {
      if (!this.registry.has(gameId) || seen.has(gameId)) continue;
      seen.add(gameId);
      const mod = this.registry.get(gameId);
      if (!mod || !fitsRoom(mod)) continue;
      explicitCandidates.push(gameId);
    }

    let candidates = explicitCandidates;
    if (candidates.length < 2) {
      if (requestedGameIds.length > 0 && explicitCandidates.length === 0) {
        candidates = [];
      } else {
        candidates = this.registry
          .list()
          .filter((mod) => fitsRoom(mod))
          .map((mod) => mod.manifest.id);
      }
    }

    if (candidates.length === 0) {
      this.sendError(
        socket,
        "NO_ELIGIBLE_GAMES",
        `No selected game fits ${competingCount} competing player${competingCount === 1 ? "" : "s"}.`,
      );
      return;
    }
    if (candidates.length < 2) {
      this.sendError(socket, "NOT_ENOUGH_GAMES", "At least two games are needed to spin the wheel.");
      return;
    }

    const winnerIndex = Math.floor(this.random() * candidates.length);
    const winnerGameId = candidates[Math.min(winnerIndex, candidates.length - 1)]!;
    const previousGameId = room.selectedGameId;
    const winnerModule = this.registry.get(winnerGameId);

    let config: unknown = null;
    if (winnerModule) {
      const candidateConfig =
        previousGameId === winnerGameId &&
        room.selectedGameConfig !== null &&
        room.selectedGameConfig !== undefined
          ? room.selectedGameConfig
          : room.gameConfigsByGameId.get(winnerGameId);
      if (candidateConfig !== undefined) {
        const parsed = this.parseConfig(winnerModule, candidateConfig, true);
        config = parsed.ok
          ? this.normalizeConfigForRoomTeams(room, winnerModule, parsed.config, false)
          : this.normalizeDefaultConfigWithRoomTeams(room, winnerModule);
      } else {
        config = this.normalizeDefaultConfigWithRoomTeams(room, winnerModule);
      }
      room.gameConfigsByGameId.set(winnerGameId, config);
    }

    room.selectedGameId = winnerGameId;
    room.selectedGameConfig = config;
    room.lastActivityAt = Date.now();

    this.sendToAllSockets(room, {
      type: "room:wheel_spin",
      spinId: shortId(),
      candidates,
      winnerGameId,
      startedAt: Date.now(),
      durationMs: WHEEL_SPIN_DURATION_MS,
      triggeredBy: actor.nickname,
    });
    this.broadcastSnapshots(room);
  }

  private handleGameAction(
    room: RoomRuntime,
    actor: ParticipantRuntime,
    socket: SocketLike,
    msg: Extract<ClientMessage, { type: "game:action" }>,
  ): void {
    const game = room.activeGame;
    if (!game) {
      this.sendError(socket, "NO_ACTIVE_GAME", "No game is in progress.");
      return;
    }
    const parsedAction = game.module.actionSchema.safeParse(msg.action);
    if (!parsedAction.success) {
      const issue = parsedAction.error.issues[0];
      const detail = issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid action.";
      this.sendError(socket, "INVALID_ACTION", detail);
      return;
    }

    const gameActor: GameActor = {
      participantId: actor.id,
      isGm: actor.isGm,
      gmMode: actor.gmMode,
    };
    let result: TransitionResult<unknown>;
    try {
      result = game.module.handleAction(
        this.buildGameContext(room),
        game.state,
        gameActor,
        parsedAction.data,
      );
    } catch (err) {
      this.sendError(socket, "GAME_ERROR", errorMessage(err));
      return;
    }
    if (result.error) {
      this.sendError(socket, "ACTION_REJECTED", result.error);
      return;
    }

    const wasFinished = Boolean(game.module.isFinished(game.state));
    game.state = result.state;
    if (wasFinished && !game.module.isFinished(game.state)) {
      game.resultCommitted = false;
    }
    const outcome = this.applyEffects(room, game, result.effects ?? []);
    if (outcome.committedResult) {
      this.broadcastSnapshots(room);
    } else {
      this.broadcastGameUpdate(room);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Effects & timers                                                   */
  /* ------------------------------------------------------------------ */

  private applyEffects(
    room: RoomRuntime,
    game: ActiveGameRuntime,
    effects: GameEffect[],
  ): { committedResult: boolean } {
    let committedResult = false;
    for (const effect of effects) {
      switch (effect.type) {
        case "schedule_timer":
          this.scheduleTimer(room, game, effect.timerId, effect.durationMs, effect.label);
          break;
        case "pause_timer":
          this.pauseTimer(game, effect.timerId);
          break;
        case "resume_timer":
          this.resumeTimer(room, game, effect.timerId);
          break;
        case "clear_timer":
          this.clearTimer(game, effect.timerId);
          break;
        case "clear_all_timers":
          this.clearGameTimers(game);
          break;
        case "cue_sound":
          this.sendSoundCue(room, effect.cue, effect.audience);
          break;
        case "toast":
          this.sendToast(room, effect.message, effect.level ?? "info", effect.audience);
          break;
        case "commit_result":
          if (game.resultCommitted) break;
          this.commitResult(room, game, effect.result);
          committedResult = true;
          break;
      }
    }
    return { committedResult };
  }

  private scheduleTimer(
    room: RoomRuntime,
    game: ActiveGameRuntime,
    timerId: string,
    durationMs: number,
    label?: string,
  ): void {
    const existing = game.timers.get(timerId);
    if (existing?.timeout) {
      clearTimeout(existing.timeout);
    }
    const now = Date.now();
    const duration = Math.max(0, durationMs);
    const timer: TimerRuntime = {
      timerId,
      label,
      durationMs: duration,
      startedAt: now,
      endsAt: now + duration,
      paused: false,
      remainingMs: duration,
      timeout: null,
    };
    timer.timeout = setTimeout(() => this.handleTimerFire(room, game, timerId), duration);
    game.timers.set(timerId, timer);
  }

  private handleTimerFire(room: RoomRuntime, game: ActiveGameRuntime, timerId: string): void {
    if (room.activeGame !== game) return;
    const timer = game.timers.get(timerId);
    if (!timer || timer.paused) return;
    room.lastActivityAt = Date.now();
    timer.timeout = null;
    game.timers.delete(timerId);

    let result: TransitionResult<unknown>;
    try {
      result = game.module.handleTimer(this.buildGameContext(room), game.state, timerId);
    } catch {
      return;
    }
    if (result.error) {
      this.broadcastGameUpdate(room);
      return;
    }

    game.state = result.state;
    const outcome = this.applyEffects(room, game, result.effects ?? []);
    if (outcome.committedResult) {
      this.broadcastSnapshots(room);
    } else {
      this.broadcastGameUpdate(room);
    }
  }

  private pauseTimer(game: ActiveGameRuntime, timerId: string): void {
    const timer = game.timers.get(timerId);
    if (!timer || timer.paused) return;
    if (timer.timeout) {
      clearTimeout(timer.timeout);
      timer.timeout = null;
    }
    timer.remainingMs = Math.max(0, timer.endsAt - Date.now());
    timer.paused = true;
  }

  private resumeTimer(room: RoomRuntime, game: ActiveGameRuntime, timerId: string): void {
    const timer = game.timers.get(timerId);
    if (!timer || !timer.paused) return;
    timer.endsAt = Date.now() + timer.remainingMs;
    timer.paused = false;
    timer.timeout = setTimeout(() => this.handleTimerFire(room, game, timerId), timer.remainingMs);
  }

  private clearTimer(game: ActiveGameRuntime, timerId: string): void {
    const timer = game.timers.get(timerId);
    if (!timer) return;
    if (timer.timeout) {
      clearTimeout(timer.timeout);
      timer.timeout = null;
    }
    game.timers.delete(timerId);
  }

  private clearGameTimers(game: ActiveGameRuntime): void {
    for (const timer of game.timers.values()) {
      if (timer.timeout) {
        clearTimeout(timer.timeout);
        timer.timeout = null;
      }
    }
    game.timers.clear();
  }

  private sendSoundCue(
    room: RoomRuntime,
    cue: SoundCue,
    audience: "all" | "stage" | { participantId: string } = "all",
  ): void {
    const message: ServerMessage = { type: "cue:sound", cue };
    if (audience === "stage") {
      this.sendToStageSockets(room, message);
      return;
    }
    if (audience === "all") {
      this.sendToAllSockets(room, message);
      return;
    }
    this.sendToParticipantSockets(room, audience.participantId, message);
  }

  private sendToast(
    room: RoomRuntime,
    message: string,
    level: "info" | "success" | "warning" | "error",
    audience: "all" | "gms" | { participantId: string } = "all",
  ): void {
    const toast: ServerMessage = { type: "room:toast", level, message };
    if (audience === "gms") {
      for (const [participantId, sockets] of room.participantSockets) {
        const participant = room.participants.get(participantId);
        if (!participant?.isGm) continue;
        const payload = JSON.stringify(toast);
        for (const socket of sockets) safeSend(socket, payload);
      }
      return;
    }
    if (audience === "all") {
      this.sendToAllSockets(room, toast);
      return;
    }
    this.sendToParticipantSockets(room, audience.participantId, toast);
  }

  private commitResult(room: RoomRuntime, game: ActiveGameRuntime, result: GameFinalResult): void {
    game.resultCommitted = true;
    const now = Date.now();
    room.lastActivityAt = now;
    const gameId = result.gameId || game.gameId;
    const standings = Array.isArray(result.standings) ? result.standings : [];
    const hasAnyPositiveScore = standings.some(
      (s) => Number.isFinite(s.rawScore) && s.rawScore > 0,
    );

    const deltas: Record<string, number> = {};
    if (!hasAnyPositiveScore) {
      for (const standing of standings) {
        deltas[standing.participantId] = 0;
      }
    } else if (room.sessionScoringMode === "placement") {
      const placement = computePlacementPoints(
        standings.map((s) => ({ id: s.participantId, rank: s.rank })),
      );
      for (const [id, points] of Object.entries(placement)) {
        deltas[id] = points;
      }
    } else {
      for (const standing of standings) {
        deltas[standing.participantId] = Math.round(standing.rawScore);
      }
    }

    if (room.gameHistoryCount > 0) {
      const ranked = [...room.participants.values()].sort(
        (a, b) =>
          b.sessionPoints - a.sessionPoints ||
          b.wins - a.wins ||
          b.gamesPlayed - a.gamesPlayed ||
          a.joinedAt - b.joinedAt,
      );
      let lastPoints: number | null = null;
      let lastRank = 1;
      ranked.forEach((participant, index) => {
        const rank =
          lastPoints !== null && participant.sessionPoints === lastPoints ? lastRank : index + 1;
        lastPoints = participant.sessionPoints;
        lastRank = rank;
        participant.previousRank = rank;
      });
    }

    const enriched: StoredStanding[] = [];
    for (const standing of standings) {
      const participant = room.participants.get(standing.participantId);
      const delta = deltas[standing.participantId] ?? 0;
      const rank = Number.isFinite(standing.rank) ? Math.max(1, Math.floor(standing.rank)) : 1;

      const entry: StoredStanding = {
        participantId: standing.participantId,
        clubProfileId: participant?.clubProfileId ?? null,
        nickname: participant?.nickname ?? standing.participantId,
        rawScore: standing.rawScore,
        rank,
        sessionPointsAwarded: delta,
      };
      if (standing.teamId !== undefined) entry.teamId = standing.teamId;
      if (standing.teamName !== undefined) entry.teamName = standing.teamName;
      enriched.push(entry);

      if (participant) {
        participant.sessionPoints += delta;
        participant.gamesPlayed += 1;
        if (hasAnyPositiveScore) {
          if (rank === 1) {
            participant.wins += 1;
            participant.winStreak += 1;
          } else {
            participant.winStreak = 0;
          }
        }
        participant.lastGameDelta = delta;
        this.db
          .update(roomParticipants)
          .set({
            sessionPoints: participant.sessionPoints,
            gamesPlayed: participant.gamesPlayed,
            wins: participant.wins,
            lastGameDelta: participant.lastGameDelta,
            winStreak: participant.winStreak,
          })
          .where(eq(roomParticipants.id, participant.id))
          .run();
      }
    }

    const standingParticipantIds = new Set(standings.map((s) => s.participantId));
    for (const participant of room.participants.values()) {
      if (standingParticipantIds.has(participant.id)) continue;
      if (participant.lastGameDelta === 0) continue;
      participant.lastGameDelta = 0;
      this.db
        .update(roomParticipants)
        .set({ lastGameDelta: 0 })
        .where(eq(roomParticipants.id, participant.id))
        .run();
    }

    this.db
      .insert(gameResults)
      .values({
        id: generateId(),
        roomId: room.id,
        gameId,
        standingsJson: JSON.stringify(enriched),
        summary: result.summary ?? null,
        finishedAt: now,
      })
      .run();
    room.gameHistoryCount += 1;
  }

  /* ------------------------------------------------------------------ */
  /* Snapshots & broadcasts                                             */
  /* ------------------------------------------------------------------ */

  private buildSnapshotForViewer(room: RoomRuntime, viewer: StateViewer): ServerMessage {
    const now = Date.now();
    const active = room.activeGame;
    const activeGame: ActiveGamePublic | null = active
      ? {
          gameId: active.gameId,
          manifest: active.manifest,
          view: active.module.projectState(active.state, viewer),
          leaderboard: active.module.getLeaderboard(active.state) as LeaderboardSnapshot | null,
          isFinished: Boolean(active.module.isFinished(active.state)),
          timers: this.publicTimers(active, now),
        }
      : null;

    const self: ViewerSelf =
      viewer.kind === "stage"
        ? { kind: "stage" }
        : {
            kind: "participant",
            participantId: viewer.participantId,
            isGm: viewer.isGm,
            gmMode: viewer.gmMode,
          };

    const sessionTeamLeaderboard = this.buildSessionTeamLeaderboard(room);
    return {
      type: "room:snapshot",
      room: this.toRoomStatePublic(room, now),
      self,
      availableGames: this.registry.listManifests(),
      sessionLeaderboard: this.buildSessionLeaderboard(room),
      ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
      activeGame,
      serverNow: now,
    };
  }

  private broadcastSnapshots(room: RoomRuntime, excludeSocket?: SocketLike): void {
    const now = Date.now();
    const roomPublic = this.toRoomStatePublic(room, now);
    const availableGames = this.registry.listManifests();
    const sessionLeaderboard = this.buildSessionLeaderboard(room);
    const sessionTeamLeaderboard = this.buildSessionTeamLeaderboard(room);
    const active = room.activeGame;

    let leaderboard: LeaderboardSnapshot | null = null;
    let isFinished = false;
    let timers: ActiveTimerPublic[] = [];
    if (active) {
      leaderboard = active.module.getLeaderboard(active.state) as LeaderboardSnapshot | null;
      isFinished = Boolean(active.module.isFinished(active.state));
      timers = this.publicTimers(active, now);
    }

    for (const [participantId, sockets] of room.participantSockets) {
      if (sockets.size === 0) continue;
      const participant = room.participants.get(participantId);
      if (!participant) continue;
      const viewer: StateViewer = {
        kind: "participant",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      };
      const snapshot: ServerMessage = {
        type: "room:snapshot",
        room: roomPublic,
        self: {
          kind: "participant",
          participantId: participant.id,
          isGm: participant.isGm,
          gmMode: participant.gmMode,
        },
        availableGames,
        sessionLeaderboard,
        ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
        activeGame: active
          ? {
              gameId: active.gameId,
              manifest: active.manifest,
              view: active.module.projectState(active.state, viewer),
              leaderboard,
              isFinished,
              timers,
            }
          : null,
        serverNow: now,
      };
      const payload = JSON.stringify(snapshot);
      for (const socket of sockets) {
        if (socket === excludeSocket) continue;
        safeSend(socket, payload);
      }
    }

    if (room.stageSockets.size > 0) {
      const stageViewer: StateViewer = { kind: "stage" };
      const snapshot: ServerMessage = {
        type: "room:snapshot",
        room: roomPublic,
        self: { kind: "stage" },
        availableGames,
        sessionLeaderboard,
        ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
        activeGame: active
          ? {
              gameId: active.gameId,
              manifest: active.manifest,
              view: active.module.projectState(active.state, stageViewer),
              leaderboard,
              isFinished,
              timers,
            }
          : null,
        serverNow: now,
      };
      const payload = JSON.stringify(snapshot);
      for (const socket of room.stageSockets) {
        if (socket === excludeSocket) continue;
        safeSend(socket, payload);
      }
    }
  }

  private broadcastGameUpdate(room: RoomRuntime): void {
    const active = room.activeGame;
    if (!active) {
      this.broadcastSnapshots(room);
      return;
    }
    const now = Date.now();
    const leaderboard = active.module.getLeaderboard(active.state) as LeaderboardSnapshot | null;
    const isFinished = Boolean(active.module.isFinished(active.state));
    const timers = this.publicTimers(active, now);

    for (const [participantId, sockets] of room.participantSockets) {
      if (sockets.size === 0) continue;
      const participant = room.participants.get(participantId);
      if (!participant) continue;
      const viewer: StateViewer = {
        kind: "participant",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      };
      const message: ServerMessage = {
        type: "game:update",
        gameId: active.gameId,
        view: active.module.projectState(active.state, viewer),
        leaderboard,
        isFinished,
        timers,
        serverNow: now,
      };
      const payload = JSON.stringify(message);
      for (const socket of sockets) safeSend(socket, payload);
    }

    if (room.stageSockets.size > 0) {
      const message: ServerMessage = {
        type: "game:update",
        gameId: active.gameId,
        view: active.module.projectState(active.state, { kind: "stage" }),
        leaderboard,
        isFinished,
        timers,
        serverNow: now,
      };
      const payload = JSON.stringify(message);
      for (const socket of room.stageSockets) safeSend(socket, payload);
    }
  }

  private sendToAllSockets(room: RoomRuntime, message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const sockets of room.participantSockets.values()) {
      for (const socket of sockets) safeSend(socket, payload);
    }
    for (const socket of room.stageSockets) safeSend(socket, payload);
  }

  private sendToStageSockets(room: RoomRuntime, message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const socket of room.stageSockets) safeSend(socket, payload);
  }

  private sendToParticipantSockets(
    room: RoomRuntime,
    participantId: string,
    message: ServerMessage,
  ): void {
    const sockets = room.participantSockets.get(participantId);
    if (!sockets) return;
    const payload = JSON.stringify(message);
    for (const socket of sockets) safeSend(socket, payload);
  }

  private publicTimers(game: ActiveGameRuntime, now: number): ActiveTimerPublic[] {
    const timers: ActiveTimerPublic[] = [];
    for (const timer of game.timers.values()) {
      const entry: ActiveTimerPublic = {
        timerId: timer.timerId,
        startedAt: timer.startedAt,
        endsAt: timer.endsAt,
        durationMs: timer.durationMs,
        paused: timer.paused,
        remainingMs: timer.paused ? timer.remainingMs : Math.max(0, timer.endsAt - now),
      };
      if (timer.label !== undefined) {
        entry.label = timer.label;
      }
      timers.push(entry);
    }
    return timers;
  }

  /* ------------------------------------------------------------------ */
  /* State helpers                                                      */
  /* ------------------------------------------------------------------ */

  private toRoomStatePublic(room: RoomRuntime, now: number = Date.now()): RoomStatePublic {
    return {
      id: room.id,
      code: room.code,
      name: room.name,
      status: room.status,
      sessionScoringMode: room.sessionScoringMode,
      participants: [...room.participants.values()].map((p) =>
        this.toPublicParticipant(p, room.hostParticipantId),
      ),
      activeGameId: room.activeGame?.gameId ?? null,
      selectedGameId: room.selectedGameId,
      selectedGameConfig: room.selectedGameConfig,
      gameHistoryCount: room.gameHistoryCount,
      createdAt: room.createdAt,
      hostParticipantId: room.hostParticipantId,
      roomTeams: this.resolveRoomTeamsPublic(room),
      allGmsDisconnectedSince: room.allGmsDisconnectedSince,
      stageConnected: room.stageSockets.size > 0,
      reactionAudioMode: room.reactionAudioMode,
      gmClaimGraceMs: this.gmClaimGraceMs,
      serverNow: now,
    };
  }

  /**
   * Resolve the room's persistent teams into a public state: valid explicit
   * assignments are kept and every unassigned competing participant is placed
   * onto whichever active team currently has the fewest members.
   */
  resolveRoomTeamsPublic(room: RoomRuntime): RoomTeamsState {
    const teamCount = clampRoomTeamCount(room.roomTeams.teamCount);
    const presets = TEAM_PRESETS.slice(0, teamCount);
    const activePresetIds = new Set<string>(presets.map((preset) => preset.id));
    const membersByTeam = new Map<string, string[]>();
    for (const preset of presets) {
      membersByTeam.set(preset.id, []);
    }

    const competing = [...room.participants.values()].filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );

    const placed = new Set<string>();
    for (const participant of competing) {
      const assignedTeamId = room.roomTeams.assignments[participant.id];
      if (!assignedTeamId || !activePresetIds.has(assignedTeamId)) continue;
      membersByTeam.get(assignedTeamId)?.push(participant.id);
      placed.add(participant.id);
    }

    for (const participant of competing) {
      if (placed.has(participant.id)) continue;
      let smallestPreset = presets[0];
      if (!smallestPreset) break;
      let smallestSize = membersByTeam.get(smallestPreset.id)?.length ?? 0;
      for (const preset of presets) {
        const size = membersByTeam.get(preset.id)?.length ?? 0;
        if (size < smallestSize) {
          smallestPreset = preset;
          smallestSize = size;
        }
      }
      membersByTeam.get(smallestPreset.id)?.push(participant.id);
      placed.add(participant.id);
    }

    return {
      enabled: room.roomTeams.enabled,
      teamCount,
      teams: presets.map((preset, index) => {
        const customName = room.roomTeams.teamNames[index]?.trim();
        return {
          id: preset.id,
          name: customName && customName.length > 0 ? customName.slice(0, 28) : preset.name,
          color: preset.colorId,
          memberIds: [...(membersByTeam.get(preset.id) ?? [])],
        };
      }),
    };
  }

  /**
   * Materialize any auto-balanced room-team placements as explicit assignments
   * on the room runtime (and persist them), so later roster changes cannot
   * shift already-competing players onto different squads.
   */
  private freezeRoomTeamAssignments(room: RoomRuntime): void {
    if (!room.roomTeams.enabled) return;
    const resolved = this.resolveRoomTeamsPublic(room);
    let changed = false;
    for (const team of resolved.teams) {
      for (const memberId of team.memberIds) {
        if (room.roomTeams.assignments[memberId] !== team.id) {
          room.roomTeams.assignments[memberId] = team.id;
          changed = true;
        }
      }
    }
    const activeTeamIds = new Set(resolved.teams.map((team) => team.id));
    for (const [participantId, teamId] of Object.entries(room.roomTeams.assignments)) {
      if (!activeTeamIds.has(teamId) || !room.participants.has(participantId)) {
        delete room.roomTeams.assignments[participantId];
        changed = true;
      }
    }
    if (changed) {
      this.persistRoomTeams(room);
    }
  }

  private buildSessionTeamLeaderboard(
    room: RoomRuntime,
  ): SessionTeamLeaderboardEntry[] | undefined {
    if (!room.roomTeams.enabled) return undefined;
    const resolved = this.resolveRoomTeamsPublic(room);
    const rows = resolved.teams.map((team, order) => {
      let totalPoints = 0;
      let totalDelta = 0;
      let memberCount = 0;
      let gamesPlayed = 0;
      let wins = 0;
      for (const memberId of team.memberIds) {
        const participant = room.participants.get(memberId);
        if (!participant) continue;
        memberCount += 1;
        totalPoints += participant.sessionPoints;
        totalDelta += participant.lastGameDelta;
        gamesPlayed = Math.max(gamesPlayed, participant.gamesPlayed);
        wins = Math.max(wins, participant.wins);
      }
      // Average per member so uneven squads (e.g. 3 vs 2) are scored fairly.
      const sessionPoints = memberCount > 0 ? Math.round(totalPoints / memberCount) : 0;
      const lastGameDelta = memberCount > 0 ? Math.round(totalDelta / memberCount) : 0;
      return {
        teamId: team.id,
        teamName: team.name,
        color: team.color,
        memberIds: [...team.memberIds],
        sessionPoints,
        gamesPlayed,
        wins,
        lastGameDelta,
        order,
      };
    });

    rows.sort(
      (a, b) =>
        b.sessionPoints - a.sessionPoints ||
        b.wins - a.wins ||
        b.gamesPlayed - a.gamesPlayed ||
        a.order - b.order,
    );
    const ranked = rankScoreEntries(
      rows.map((row) => ({ ...row, id: row.teamId, score: row.sessionPoints })),
    );
    return ranked.map((row) => ({
      teamId: row.teamId,
      teamName: row.teamName,
      color: row.color,
      memberIds: row.memberIds,
      sessionPoints: row.sessionPoints,
      gamesPlayed: row.gamesPlayed,
      wins: row.wins,
      lastGameDelta: row.lastGameDelta,
      rank: row.rank,
    }));
  }

  private toPublicParticipant(
    participant: ParticipantRuntime,
    hostParticipantId: string | null = null,
  ): ParticipantPublic {
    return {
      id: participant.id,
      nickname: participant.nickname,
      avatarColor: participant.avatarColor,
      avatarIcon: participant.avatarIcon,
      isGm: participant.isGm,
      isHost: hostParticipantId !== null && participant.id === hostParticipantId,
      gmMode: participant.gmMode,
      connected: participant.connected,
      sessionPoints: participant.sessionPoints,
      clubProfileId: participant.clubProfileId,
      clubHandle: participant.clubHandle,
      joinedAt: participant.joinedAt,
    };
  }

  private buildSessionLeaderboard(room: RoomRuntime): SessionLeaderboardEntry[] {
    const sorted = [...room.participants.values()].sort(
      (a, b) =>
        b.sessionPoints - a.sessionPoints ||
        b.wins - a.wins ||
        b.gamesPlayed - a.gamesPlayed ||
        a.joinedAt - b.joinedAt,
    );
    let lastPoints: number | null = null;
    let lastRank = 1;
    return sorted.map((participant, index) => {
      const rank = lastPoints !== null && participant.sessionPoints === lastPoints ? lastRank : index + 1;
      lastPoints = participant.sessionPoints;
      lastRank = rank;
      return {
        participantId: participant.id,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        clubProfileId: participant.clubProfileId,
        sessionPoints: participant.sessionPoints,
        gamesPlayed: participant.gamesPlayed,
        wins: participant.wins,
        lastGameDelta: participant.lastGameDelta,
        rank,
        winStreak: participant.winStreak,
        ...(participant.previousRank !== undefined
          ? { previousRank: participant.previousRank }
          : {}),
      };
    });
  }

  private buildGameContext(room: RoomRuntime): GameContext {
    return {
      roomId: room.id,
      roomCode: room.code,
      now: Date.now(),
      random: Math.random,
      participants: [...room.participants.values()].map((p) => toGameParticipant(p)),
      packs: this.packService,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Module event plumbing                                              */
  /* ------------------------------------------------------------------ */

  private dispatchParticipantEvent(
    room: RoomRuntime,
    event: ParticipantEvent,
  ): { committedResult: boolean } {
    const game = room.activeGame;
    if (!game) return { committedResult: false };
    let result: TransitionResult<unknown>;
    try {
      result = game.module.handleParticipantChange(this.buildGameContext(room), game.state, event);
    } catch {
      return { committedResult: false };
    }
    if (result.error) return { committedResult: false };
    game.state = result.state;
    return this.applyEffects(room, game, result.effects ?? []);
  }

  private parseConfig(
    mod: AnyServerGameModule,
    incoming: unknown,
    mergeWithDefault: boolean,
  ):
    | { ok: true; config: unknown }
    | { ok: false; error: string } {
    let candidate = incoming;
    if (mergeWithDefault && isRecord(mod.defaultConfig) && isRecord(incoming)) {
      candidate = { ...mod.defaultConfig, ...incoming };
    }
    const parsed = mod.configSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const detail = issue
        ? `${issue.path.length > 0 ? `${issue.path.join(".")}: ` : ""}${issue.message}`
        : "Invalid configuration.";
      return { ok: false, error: detail };
    }
    return { ok: true, config: parsed.data };
  }

  private normalizeDefaultConfig(mod: AnyServerGameModule): unknown {
    const parsed = this.parseConfig(mod, mod.defaultConfig, false);
    return parsed.ok ? parsed.config : mod.defaultConfig;
  }

  private normalizeDefaultConfigWithRoomTeams(
    room: RoomRuntime,
    mod: AnyServerGameModule,
  ): unknown {
    const candidate = this.applyRoomTeamsToGameConfig(room, mod, mod.defaultConfig);
    const parsed = this.parseConfig(mod, candidate, false);
    return parsed.ok ? parsed.config : mod.defaultConfig;
  }

  private applyRoomTeamsToGameConfig(
    room: RoomRuntime,
    mod: AnyServerGameModule,
    incoming: unknown,
  ): unknown {
    if (!room.roomTeams.enabled || !mod.manifest.supportsTeams) {
      return incoming;
    }
    if (isRecord(incoming) && incoming.useRoomTeams === false) {
      return incoming;
    }
    const resolved = this.resolveRoomTeamsPublic(room);
    const teamAssignments: Record<string, string> = {};
    for (const team of resolved.teams) {
      for (const memberId of team.memberIds) {
        teamAssignments[memberId] = team.id;
      }
    }
    const base = isRecord(incoming)
      ? incoming
      : isRecord(mod.defaultConfig)
        ? mod.defaultConfig
        : {};
    const next: Record<string, unknown> = {
      ...base,
      teamCount: resolved.teamCount,
      teamNames: resolved.teams.map((team) => team.name),
      teamAssignments,
    };
    if (
      mod.manifest.id === "trivia" ||
      mod.manifest.id === "wordshake" ||
      mod.manifest.id === "riddles" ||
      mod.manifest.id === "lastpeek" ||
      mod.manifest.id === "doodledrift" ||
      mod.manifest.id === "debate" ||
      mod.manifest.id === "wavelength"
    ) {
      // Smart default: trivial untouched/empty configs follow Room Teams into
      // Groups mode, while an explicit { mode: "solo" } (or useRoomTeams:false)
      // from the host choosing Individuals is preserved.
      const incomingKeys = isRecord(incoming) ? Object.keys(incoming) : [];
      const isUntouchedInput =
        incoming === undefined ||
        incoming === mod.defaultConfig ||
        (isRecord(incoming) && (incomingKeys.length === 0 || incoming.mode === undefined));
      if (isUntouchedInput) {
        next.mode = "teams";
      }
    }
    return next;
  }

  /* ------------------------------------------------------------------ */
  /* Persistence & lookups                                              */
  /* ------------------------------------------------------------------ */

  private normalizeConfigForRoomTeams(
    room: RoomRuntime,
    mod: AnyServerGameModule,
    incoming: unknown,
    mergeWithDefault = false,
  ): unknown {
    const withTeams = this.applyRoomTeamsToGameConfig(room, mod, incoming);
    const parsed = this.parseConfig(mod, withTeams, mergeWithDefault);
    return parsed.ok ? parsed.config : incoming;
  }

  private syncSelectedGameConfigRoomTeams(room: RoomRuntime): void {
    if (!room.selectedGameId || room.selectedGameConfig === null || room.selectedGameConfig === undefined) {
      return;
    }
    const mod = this.registry.get(room.selectedGameId);
    if (!mod) return;
    const next = this.normalizeConfigForRoomTeams(room, mod, room.selectedGameConfig, false);
    room.selectedGameConfig = next;
    room.gameConfigsByGameId.set(room.selectedGameId, next);
  }

  private requireGm(actor: ParticipantRuntime, socket: SocketLike): boolean {
    if (!actor.isGm) {
      this.sendError(socket, "NOT_GM", "Only a GM can do that.");
      return false;
    }
    return true;
  }

  private sendError(socket: SocketLike, code: string, message: string): void {
    safeSend(socket, { type: "error", code, message });
  }

  /**
   * Keep `allGmsDisconnectedSince` in sync with the room's live connections:
   * - connected GM -> reset
   * - no connected GM, at least one connected non-GM -> stamp once
   * - nobody connected -> reset
   */
  private refreshGmDisconnectTimer(room: RoomRuntime): void {
    let connectedGm = false;
    let connectedPlayer = false;
    for (const participant of room.participants.values()) {
      if (!participant.connected) continue;
      if (participant.isGm) {
        connectedGm = true;
      } else {
        connectedPlayer = true;
      }
    }
    if (connectedGm) {
      room.allGmsDisconnectedSince = null;
      return;
    }
    if (connectedPlayer) {
      if (room.allGmsDisconnectedSince === null) {
        room.allGmsDisconnectedSince = Date.now();
      }
      return;
    }
    room.allGmsDisconnectedSince = null;
  }

  private allowSocketMessage(conn: ClientConnection): boolean {
    const now = Date.now();
    const windowStart = now - SOCKET_MESSAGE_WINDOW_MS;
    if (conn.kind === "participant") {
      const key = conn.participantId;
      const history = this.participantMessageTimestamps.get(key) ?? [];
      let firstKept = 0;
      while (firstKept < history.length && (history[firstKept] ?? 0) < windowStart) {
        firstKept += 1;
      }
      const recent = firstKept > 0 ? history.slice(firstKept) : history;
      if (recent.length >= SOCKET_MESSAGE_LIMIT) {
        this.participantMessageTimestamps.set(key, recent);
        return false;
      }
      recent.push(now);
      this.participantMessageTimestamps.set(key, recent);
      return true;
    }
    const history = this.stageMessageTimestamps.get(conn.socket) ?? [];
    let firstKept = 0;
    while (firstKept < history.length && (history[firstKept] ?? 0) < windowStart) {
      firstKept += 1;
    }
    const recent = firstKept > 0 ? history.slice(firstKept) : history;
    if (recent.length >= SOCKET_MESSAGE_LIMIT) {
      this.stageMessageTimestamps.set(conn.socket, recent);
      return false;
    }
    recent.push(now);
    this.stageMessageTimestamps.set(conn.socket, recent);
    return true;
  }

  private reserveCustomRoomCode(rawCode: string): string {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      throw new HttpError(
        400,
        "Room code must be 4 to 10 letters or numbers.",
        "INVALID_ROOM_CODE",
      );
    }

    const cached = this.roomsByCode.get(code);
    if (cached && cached.status !== "closed") {
      throw new HttpError(
        409,
        `Room code ${code} is already in use. Pick another code or join that room.`,
        "ROOM_CODE_TAKEN",
      );
    }

    const existingRow = this.db
      .select({ id: rooms.id, status: rooms.status })
      .from(rooms)
      .where(eq(rooms.code, code))
      .get();

    if (existingRow) {
      if (existingRow.status !== "closed") {
        throw new HttpError(
          409,
          `Room code ${code} is already in use. Pick another code or join that room.`,
          "ROOM_CODE_TAKEN",
        );
      }
      // Archive closed room's code so reusable club codes & printed QR posters stay valid.
      const archivedCode = `${code}~${existingRow.id.slice(0, 8)}`;
      this.db.update(rooms).set({ code: archivedCode }).where(eq(rooms.id, existingRow.id)).run();
      this.roomsByCode.delete(code);
    }

    return code;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = generateRoomCode();
      if (this.roomsByCode.has(code)) continue;
      const existing = this.db
        .select({ id: rooms.id })
        .from(rooms)
        .where(eq(rooms.code, code))
        .get();
      if (!existing) return code;
    }
    throw new Error("Could not generate a unique room code");
  }

  private ensureRoom(rawCode: string): RoomRuntime | null {
    const code = normalizeRoomCode(rawCode);
    const cached = this.roomsByCode.get(code);
    if (cached) return cached;

    const roomRow = this.db.select().from(rooms).where(eq(rooms.code, code)).get();
    if (!roomRow) return null;

    const participantRows = this.db
      .select()
      .from(roomParticipants)
      .where(eq(roomParticipants.roomId, roomRow.id))
      .orderBy(asc(roomParticipants.joinedAt))
      .all();

    const handles = new Map<string, string>();
    for (const row of participantRows) {
      if (row.clubProfileId && !handles.has(row.clubProfileId)) {
        const profile = this.clubService.getProfileById(row.clubProfileId);
        if (profile) handles.set(row.clubProfileId, profile.handle);
      }
    }

    const storedStatus: RoomStatus =
      roomRow.status === "in_game" || roomRow.status === "closed" ? roomRow.status : "lobby";
    // Live game state is not persisted, so a restored room always lands in the lobby.
    const status: RoomStatus = storedStatus === "in_game" ? "lobby" : storedStatus;
    const sessionScoringMode: SessionScoringMode =
      roomRow.sessionScoringMode === "raw" ? "raw" : "placement";

    const historyRow = this.db
      .select({ value: count() })
      .from(gameResults)
      .where(eq(gameResults.roomId, roomRow.id))
      .get();

    const restoredHostId =
      roomRow.hostParticipantId ??
      participantRows.find((row) => row.isGm)?.id ??
      participantRows[0]?.id ??
      null;

    const room: RoomRuntime = {
      id: roomRow.id,
      code: roomRow.code,
      name: roomRow.name,
      status,
      sessionScoringMode,
      hostParticipantId: restoredHostId,
      roomTeams: parseRoomTeamsJson(roomRow.roomTeamsJson),
      reactionAudioMode:
        roomRow.reactionAudioMode === "all_devices" ? "all_devices" : "tv_only",
      createdAt: roomRow.createdAt,
      closedAt: roomRow.closedAt,
      participants: new Map(),
      activeGame: null,
      selectedGameId: null,
      selectedGameConfig: null,
      gameConfigsByGameId: new Map(),
      gameHistoryCount: historyRow?.value ?? 0,
      participantSockets: new Map(),
      stageSockets: new Set(),
      allGmsDisconnectedSince: null,
      lastActivityAt: Date.now(),
    };

    for (const row of participantRows) {
      const participant: ParticipantRuntime = {
        id: row.id,
        roomId: row.roomId,
        deviceTokenHash: row.deviceTokenHash,
        clubProfileId: row.clubProfileId ?? null,
        clubHandle: row.clubProfileId ? handles.get(row.clubProfileId) ?? null : null,
        nickname: row.nickname,
        avatarColor: getAvatarColor(row.avatarColor).id,
        avatarIcon: getAvatarIcon(row.avatarIcon).id,
        isGm: row.isGm,
        gmMode: row.gmMode === "moderating" ? "moderating" : "playing",
        sessionPoints: row.sessionPoints,
        gamesPlayed: row.gamesPlayed,
        wins: row.wins,
        lastGameDelta: row.lastGameDelta,
        winStreak: row.winStreak ?? 0,
        joinedAt: row.joinedAt,
        connected: false,
      };
      room.participants.set(participant.id, participant);
    }

    if (storedStatus !== status) {
      this.db.update(rooms).set({ status }).where(eq(rooms.id, room.id)).run();
    }

    this.roomsByCode.set(code, room);
    return room;
  }

  private requireRoom(rawCode: string): RoomRuntime {
    const room = this.ensureRoom(rawCode);
    if (!room) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    return room;
  }

  private findParticipantByTokenHash(
    room: RoomRuntime,
    tokenHash: string,
  ): ParticipantRuntime | null {
    for (const participant of room.participants.values()) {
      if (participant.deviceTokenHash === tokenHash) return participant;
    }
    return null;
  }

  private insertParticipantRow(participant: ParticipantRuntime): void {
    this.db
      .insert(roomParticipants)
      .values({
        id: participant.id,
        roomId: participant.roomId,
        deviceTokenHash: participant.deviceTokenHash,
        clubProfileId: participant.clubProfileId,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
        sessionPoints: participant.sessionPoints,
        gamesPlayed: participant.gamesPlayed,
        wins: participant.wins,
        lastGameDelta: participant.lastGameDelta,
        winStreak: participant.winStreak,
        joinedAt: participant.joinedAt,
      })
      .run();
  }

  private persistParticipant(participant: ParticipantRuntime): void {
    this.db
      .update(roomParticipants)
      .set({
        clubProfileId: participant.clubProfileId,
        nickname: participant.nickname,
        avatarColor: participant.avatarColor,
        avatarIcon: participant.avatarIcon,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
        sessionPoints: participant.sessionPoints,
        gamesPlayed: participant.gamesPlayed,
        wins: participant.wins,
        lastGameDelta: participant.lastGameDelta,
        winStreak: participant.winStreak,
      })
      .where(eq(roomParticipants.id, participant.id))
      .run();
  }

  private persistRoomTeams(room: RoomRuntime): void {
    this.db
      .update(rooms)
      .set({ roomTeamsJson: JSON.stringify(room.roomTeams) })
      .where(eq(rooms.id, room.id))
      .run();
  }

  private persistRoom(room: RoomRuntime): void {
    this.db
      .update(rooms)
      .set({
        name: room.name,
        status: room.status,
        sessionScoringMode: room.sessionScoringMode,
        hostParticipantId: room.hostParticipantId,
        roomTeamsJson: JSON.stringify(room.roomTeams),
        closedAt: room.closedAt,
      })
      .where(eq(rooms.id, room.id))
      .run();
  }
}

function toGameParticipant(participant: ParticipantRuntime): GameParticipant {
  return {
    id: participant.id,
    nickname: participant.nickname,
    avatarColor: participant.avatarColor,
    avatarIcon: participant.avatarIcon,
    isGm: participant.isGm,
    gmMode: participant.gmMode,
    connected: participant.connected,
    clubProfileId: participant.clubProfileId,
  };
}
