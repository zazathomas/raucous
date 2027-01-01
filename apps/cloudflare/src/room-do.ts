import { DurableObject } from "cloudflare:workers";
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
  type ClubProfilePublic,
  computePlacementPoints,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type GameManifest,
  getAvatarColor,
  getAvatarIcon,
  type GmMode,
  type JoinRoomRequest,
  type JoinRoomResponse,
  type LeaderboardSnapshot,
  type ParticipantPublic,
  pickRandomAvatar,
  type ReactionAudioMode,
  type ReactionAudioTarget,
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

import { D1ClubService, type StoredStanding } from "./club";
import { generateDeviceToken, generateId, hashDeviceToken } from "./crypto";
import { type Env, getSigningSecret } from "./env";
import { HttpError, isHttpError } from "./errors";
import { D1PackService, GameCustomPackCache, SnapshotPackProvider } from "./packs";
import { getServerRegistry } from "./registry";

/* -------------------------------------------------------------------------- */
/* Persisted room & timer shapes (stored in local DO SQLite `room_kv`)        */
/* -------------------------------------------------------------------------- */

interface PersistedTimer {
  timerId: string;
  label?: string;
  durationMs: number;
  startedAt: number;
  endsAt: number;
  paused: boolean;
  remainingMs: number;
}

interface PersistedActiveGame {
  gameId: string;
  config: unknown;
  state: unknown;
  timers: PersistedTimer[];
  resultCommitted: boolean;
}

interface ParticipantRecord {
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
  teamCount: number;
  teamNames: string[];
  assignments: Record<string, string>;
}

interface PersistedRoomState {
  id: string;
  code: string;
  name: string;
  status: RoomStatus;
  sessionScoringMode: SessionScoringMode;
  hostParticipantId?: string | null;
  roomTeams: RoomTeamsRuntime;
  reactionAudioMode?: ReactionAudioMode;
  createdAt: number;
  closedAt: number | null;
  participants: ParticipantRecord[];
  activeGame: PersistedActiveGame | null;
  selectedGameId: string | null;
  selectedGameConfig: unknown;
  gameConfigsByGameId: Record<string, unknown>;
  gameHistoryCount: number;
  allGmsDisconnectedSince: number | null;
  lastActivityAt: number;
}

type SocketAttachment =
  | { kind: "stage" }
  | { kind: "participant"; participantId: string };

/* -------------------------------------------------------------------------- */
/* Constants & helpers                                                        */
/* -------------------------------------------------------------------------- */

const MIN_ROOM_TEAM_COUNT = 2;
const MAX_ROOM_TEAM_COUNT = 4;
/** Hard roster ceiling so a single room can never fan out unbounded sockets/snapshots. */
const MAX_ROOM_PARTICIPANTS = 64;
const MAX_SOCKETS_PER_PARTICIPANT = 6;
const MAX_STAGE_SOCKETS_PER_ROOM = 8;
const DEFAULT_GM_CLAIM_GRACE_MS = 30_000;
const MAX_WS_PAYLOAD_BYTES = 65_536;
const SOCKET_MESSAGE_LIMIT = 80;
const SOCKET_MESSAGE_WINDOW_MS = 10_000;
const REACTION_BURST_LIMIT = 3;
const REACTION_BURST_WINDOW_MS = 1_000;
const WHEEL_SPIN_DURATION_MS = 3_800;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error";
}

function shortId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const INVISIBLE_NICKNAME_CHARS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** Strip zero-width/bidi control characters and trim whitespace. */
function sanitizeNickname(raw: string): string {
  return raw.replace(INVISIBLE_NICKNAME_CHARS, "").trim();
}

function createDefaultRoomTeams(): RoomTeamsRuntime {
  return { enabled: false, teamCount: 2, teamNames: [], assignments: {} };
}

function clampRoomTeamCount(value: number): number {
  if (!Number.isFinite(value)) return 2;
  return Math.min(MAX_ROOM_TEAM_COUNT, Math.max(MIN_ROOM_TEAM_COUNT, Math.round(value)));
}

function safeSend(ws: WebSocket, payload: string | ServerMessage): void {
  try {
    ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
  } catch {
    /* ignore dead socket */
  }
}

function safeClose(ws: WebSocket, code?: number, reason?: string): void {
  try {
    ws.close(code, reason);
  } catch {
    /* ignore */
  }
}

function toGameParticipant(p: ParticipantRecord): GameParticipant {
  return {
    id: p.id,
    nickname: p.nickname,
    avatarColor: p.avatarColor,
    avatarIcon: p.avatarIcon,
    isGm: p.isGm,
    gmMode: p.gmMode,
    connected: p.connected,
    clubProfileId: p.clubProfileId,
  };
}

/* -------------------------------------------------------------------------- */
/* RoomDO — SQLite-backed Durable Object with Hibernatable WebSockets         */
/* -------------------------------------------------------------------------- */

export class RoomDO extends DurableObject<Env> {
  private readonly registry = getServerRegistry();
  private readonly packService: D1PackService;
  private readonly customPackCache: GameCustomPackCache;
  private readonly clubService: D1ClubService;
  private readonly gmClaimGraceMs: number;
  private roomCache: PersistedRoomState | null | undefined = undefined;
  private readonly participantMessageTimestamps = new Map<string, number[]>();
  private readonly stageMessageTimestamps = new WeakMap<WebSocket, number[]>();
  private readonly reactionTimestamps = new Map<string, number[]>();
  private lockChain: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.packService = new D1PackService(env.DB);
    this.customPackCache = new GameCustomPackCache((gameId) =>
      this.packService.loadCustomPacksForGame(gameId),
    );
    this.clubService = new D1ClubService(env.DB, getSigningSecret(env));
    const parsedGrace = Number(env.GM_CLAIM_GRACE_MS);
    this.gmClaimGraceMs =
      Number.isFinite(parsedGrace) && parsedGrace >= 0 ? parsedGrace : DEFAULT_GM_CLAIM_GRACE_MS;

    // Ensure local SQLite KV table exists (synchronous, zero-latency inside DO)
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_kv (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      )
    `);

    // Answer heartbeat pings at the edge without waking the DO (0 GB-s idle cost!)
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'),
    );
  }

  /**
   * Serialize mutating Durable Object entrypoints so async D1/wait boundaries
   * can never interleave check-then-act room mutations (capacity, nicknames,
   * tokens, timers, game transitions).
   */
  private async withLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const previous = this.lockChain;
    let release!: () => void;
    this.lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Local DO SQLite state load / save + socket attachment hydration    */
  /* ------------------------------------------------------------------ */

  private loadRoom(): PersistedRoomState | null {
    if (this.roomCache !== undefined) {
      return this.roomCache;
    }
    const cursor = this.ctx.storage.sql.exec<{ v: string }>(
      "SELECT v FROM room_kv WHERE k = 'state'",
    );
    const rows = cursor.toArray();
    if (rows.length === 0) {
      this.roomCache = null;
      return null;
    }
    try {
      const parsed = JSON.parse(rows[0]!.v) as PersistedRoomState;
      this.syncConnectedFromWebSockets(parsed);
      this.roomCache = parsed;
      return parsed;
    } catch {
      this.roomCache = null;
      return null;
    }
  }

  private saveRoom(room: PersistedRoomState): void {
    this.roomCache = room;
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO room_kv (k, v) VALUES ('state', ?)",
      JSON.stringify(room),
    );
  }

  private getSocketsByRole(excludeWs?: WebSocket): {
    participantSockets: Map<string, WebSocket[]>;
    stageSockets: WebSocket[];
  } {
    const participantSockets = new Map<string, WebSocket[]>();
    const stageSockets: WebSocket[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      if (att.kind === "stage") {
        stageSockets.push(ws);
      } else if (att.kind === "participant" && att.participantId) {
        const list = participantSockets.get(att.participantId) ?? [];
        list.push(ws);
        participantSockets.set(att.participantId, list);
      }
    }
    return { participantSockets, stageSockets };
  }

  private syncConnectedFromWebSockets(room: PersistedRoomState): void {
    const { participantSockets } = this.getSocketsByRole();
    for (const p of room.participants) {
      p.connected = (participantSockets.get(p.id)?.length ?? 0) > 0;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Durable Object Alarms (multi-timer priority scheduler)             */
  /* ------------------------------------------------------------------ */

  private async syncAlarm(room: PersistedRoomState): Promise<void> {
    const timers = room.activeGame?.timers ?? [];
    let earliest: number | null = null;
    for (const t of timers) {
      if (t.paused) continue;
      if (earliest === null || t.endsAt < earliest) {
        earliest = t.endsAt;
      }
    }
    if (earliest !== null) {
      await this.ctx.storage.setAlarm(Math.max(Date.now() + 25, earliest));
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  override async alarm(): Promise<void> {
    await this.withLock(async () => {
      try {
        const room = this.loadRoom();
        if (!room || !room.activeGame || room.status === "closed") {
          // No active game to timer-drive: clear any stray alarm so it cannot loop.
          await this.ctx.storage.deleteAlarm();
          return;
        }
        const activeGameRef = room.activeGame;
        const mod = this.registry.get(activeGameRef.gameId);
        if (!mod) {
          await this.ctx.storage.deleteAlarm();
          return;
        }

        const now = Date.now();
        const due = activeGameRef.timers
          .filter((t) => !t.paused && t.endsAt <= now + 50)
          .sort((a, b) => a.endsAt - b.endsAt);

        if (due.length === 0) {
          await this.syncAlarm(room);
          return;
        }

        // Capture immutable snapshots before the async D1 hop so a timer that gets
        // replaced/paused/cleared during the await is never fired by mistake.
        const gameIdBefore = activeGameRef.gameId;
        const dueTargets = due.map((t) => ({ timerId: t.timerId, endsAt: t.endsAt }));

        const packProvider = await this.getPackProviderForGame(gameIdBefore);

        // Re-check after the D1 await: the active game may have ended, restarted, or
        // timers may have been replaced by a concurrent action/request.
        if (
          !room.activeGame ||
          room.activeGame !== activeGameRef ||
          room.activeGame.gameId !== gameIdBefore
        ) {
          await this.syncAlarm(room);
          return;
        }

        let committedAny = false;
        let mutated = false;
        for (const snap of dueTargets) {
          if (room.activeGame !== activeGameRef) break;
          const timer = activeGameRef.timers.find(
            (t) =>
              t.timerId === snap.timerId &&
              t.endsAt === snap.endsAt &&
              !t.paused &&
              t.endsAt <= Date.now() + 50,
          );
          if (!timer) continue;
          const idx = activeGameRef.timers.findIndex((t) => t.timerId === snap.timerId);
          if (idx === -1) continue;
          activeGameRef.timers.splice(idx, 1);
          room.lastActivityAt = Date.now();
          mutated = true;

          let result: TransitionResult<unknown>;
          try {
            result = mod.handleTimer(
              this.buildGameContext(room, packProvider),
              activeGameRef.state,
              snap.timerId,
            );
          } catch {
            continue;
          }
          if (result.error) continue;

          activeGameRef.state = result.state;
          const outcome = await this.applyEffects(room, activeGameRef, result.effects ?? []);
          if (outcome.committedResult) committedAny = true;
        }

        if (mutated) {
          this.saveRoom(room);
          await this.syncAlarm(room);
          if (committedAny) {
            this.broadcastSnapshots(room);
          } else {
            this.broadcastGameUpdate(room);
          }
        }
      } catch (err) {
        // Never leave a mutated, timer-stripped cache behind for Cloudflare's retry.
        this.roomCache = null;
        throw err;
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* HTTP & WebSocket fetch handler                                     */
  /* ------------------------------------------------------------------ */

  override async fetch(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);

      // WebSocket upgrade: /ws?mode=stage | /ws?token=...
      if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
        return await this.withLock(() => this.handleWebSocketUpgrade(url));
      }

      if (request.method === "POST" && url.pathname === "/create") {
        const body = (await request.json()) as {
          code: string;
          input: CreateRoomRequest;
          profile: ClubProfilePublic | null;
        };
        const created = await this.withLock(() =>
          this.createRoom(body.code, body.input, body.profile),
        );
        return Response.json(created);
      }

      if (request.method === "GET" && url.pathname === "/preview") {
        const preview = await this.withLock(() => this.getRoomPreview());
        if (!preview) {
          return Response.json({ error: "Room not found.", code: "ROOM_NOT_FOUND" }, { status: 404 });
        }
        return Response.json(preview);
      }

      if (request.method === "POST" && url.pathname === "/join") {
        const body = (await request.json()) as {
          input: JoinRoomRequest;
          profile: ClubProfilePublic | null;
        };
        const joined = await this.withLock(() => this.joinRoom(body.input, body.profile));
        return Response.json(joined);
      }

      return Response.json({ error: "Not found", code: "NOT_FOUND" }, { status: 404 });
    } catch (err) {
      if (isHttpError(err)) {
        return Response.json({ error: err.message, code: err.code }, { status: err.statusCode });
      }
      return Response.json(
        { error: errorMessage(err), code: "INTERNAL_ERROR" },
        { status: 500 },
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Room REST operations                                               */
  /* ------------------------------------------------------------------ */

  private async createRoom(
    code: string,
    input: CreateRoomRequest,
    profile: ClubProfilePublic | null,
  ): Promise<CreateRoomResponse> {
    const existing = this.loadRoom();
    if (existing && existing.status !== "closed") {
      throw new HttpError(
        409,
        `Room code ${code} is already in use. Pick another code or join that room.`,
        "ROOM_CODE_TAKEN",
      );
    }

    const nickname = sanitizeNickname(input.nickname);
    if (!nickname) {
      throw new HttpError(400, "A nickname is required to create a room.", "NICKNAME_REQUIRED");
    }

    // If a previous closed room existed in D1 with this code, archive its code so reusable club codes stay valid.
    const existingD1 = await this.env.DB.prepare("SELECT id, status FROM rooms WHERE code = ?")
      .bind(code)
      .first<{ id: string; status: string }>();
    if (existingD1 && existingD1.status !== "closed" && existing !== null) {
      throw new HttpError(
        409,
        `Room code ${code} is already in use. Pick another code or join that room.`,
        "ROOM_CODE_TAKEN",
      );
    }

    const now = Date.now();
    const roomId = generateId();
    const picked = pickRandomAvatar();
    const name = input.roomName?.trim() || `${nickname}'s Room`;
    const sessionScoringMode: SessionScoringMode = input.sessionScoringMode ?? "placement";
    const roomTeams = createDefaultRoomTeams();

    const deviceToken = generateDeviceToken();
    const deviceTokenHash = await hashDeviceToken(deviceToken);

    // Re-validate after the async hash await before touching durable state.
    const reloaded = this.loadRoom();
    if (reloaded && reloaded.status !== "closed") {
      throw new HttpError(
        409,
        `Room code ${code} is already in use. Pick another code or join that room.`,
        "ROOM_CODE_TAKEN",
      );
    }

    const participant: ParticipantRecord = {
      id: generateId(),
      roomId,
      deviceTokenHash,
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

    const room: PersistedRoomState = {
      id: roomId,
      code,
      name,
      status: "lobby",
      sessionScoringMode,
      hostParticipantId: participant.id,
      roomTeams,
      reactionAudioMode: "tv_only",
      createdAt: now,
      closedAt: null,
      participants: [participant],
      activeGame: null,
      selectedGameId: null,
      selectedGameConfig: null,
      gameConfigsByGameId: {},
      gameHistoryCount: 0,
      allGmsDisconnectedSince: null,
      lastActivityAt: now,
    };

    // Persist to D1 first: if D1 rejects, DO cache/local state stay untouched.
    const statements: D1PreparedStatement[] = [];
    if (existingD1) {
      const archivedCode = `${code}~${existingD1.id.slice(0, 8)}`;
      statements.push(
        this.env.DB.prepare("UPDATE rooms SET code = ? WHERE id = ?").bind(
          archivedCode,
          existingD1.id,
        ),
      );
    }
    statements.push(
      this.env.DB.prepare(
        `INSERT INTO rooms (id, code, name, status, session_scoring_mode, host_participant_id, room_teams_json, reaction_audio_mode, created_at, closed_at)
         VALUES (?, ?, ?, 'lobby', ?, ?, ?, ?, ?, NULL)`,
      ).bind(
        roomId,
        code,
        name,
        sessionScoringMode,
        participant.id,
        JSON.stringify(roomTeams),
        room.reactionAudioMode ?? "tv_only",
        now,
      ),
      this.env.DB.prepare(
        `INSERT INTO room_participants
          (id, room_id, device_token_hash, club_profile_id, nickname, avatar_color, avatar_icon, is_gm, gm_mode, session_points, games_played, wins, last_game_delta, win_streak, joined_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'playing', 0, 0, 0, 0, 0, ?)`,
      ).bind(
        participant.id,
        roomId,
        deviceTokenHash,
        participant.clubProfileId,
        participant.nickname,
        participant.avatarColor,
        participant.avatarIcon,
        now,
      ),
    );
    await this.env.DB.batch(statements);

    this.saveRoom(room);
    await this.ctx.storage.deleteAlarm();

    return {
      roomCode: code,
      roomId,
      participantId: participant.id,
      deviceToken,
    };
  }

  private getRoomPreview(): RoomPreviewResponse | null {
    const room = this.loadRoom();
    if (!room) return null;
    const activeGameName = room.activeGame
      ? this.registry.get(room.activeGame.gameId)?.manifest.name ?? null
      : room.selectedGameId
        ? this.registry.get(room.selectedGameId)?.manifest.name ?? null
        : null;
    return {
      code: room.code,
      name: room.name,
      status: room.status,
      participantCount: room.participants.length,
      activeGameName,
    };
  }

  private disambiguateNickname(
    room: PersistedRoomState,
    desired: string,
    excludeParticipantId?: string,
  ): string {
    const taken = new Set<string>();
    for (const p of room.participants) {
      if (excludeParticipantId && p.id === excludeParticipantId) continue;
      taken.add(p.nickname.trim().toLowerCase());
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

  private async joinRoom(
    input: JoinRoomRequest,
    profile: ClubProfilePublic | null,
  ): Promise<JoinRoomResponse> {
    const initialRoom = this.loadRoom();
    if (!initialRoom) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    if (initialRoom.status === "closed") {
      throw new HttpError(409, "This room is closed.", "ROOM_CLOSED");
    }
    const roomId = initialRoom.id;

    if (input.deviceToken) {
      const tokenHash = await hashDeviceToken(input.deviceToken);
      const room = this.loadRoom();
      if (!room || room.id !== roomId) {
        throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
      }
      if (room.status === "closed") {
        throw new HttpError(409, "This room is closed.", "ROOM_CLOSED");
      }
      const existing = room.participants.find((p) => p.deviceTokenHash === tokenHash);
      if (existing) {
        let nextNickname = existing.nickname;
        if (input.nickname !== undefined) {
          const nickname = sanitizeNickname(input.nickname);
          if (nickname && nickname !== existing.nickname) {
            const unique = this.disambiguateNickname(room, nickname, existing.id);
            if (unique !== existing.nickname) {
              nextNickname = unique;
            }
          }
        }
        const nextAvatarColor =
          input.avatarColor !== undefined ? input.avatarColor : existing.avatarColor;
        const nextAvatarIcon =
          input.avatarIcon !== undefined ? input.avatarIcon : existing.avatarIcon;
        const nextClubProfileId =
          profile && existing.clubProfileId !== profile.id ? profile.id : existing.clubProfileId;
        const nextClubHandle =
          profile && existing.clubProfileId !== profile.id ? profile.handle : existing.clubHandle;
        const changed =
          nextNickname !== existing.nickname ||
          nextAvatarColor !== existing.avatarColor ||
          nextAvatarIcon !== existing.avatarIcon ||
          nextClubProfileId !== existing.clubProfileId ||
          nextClubHandle !== existing.clubHandle;

        if (changed) {
          const previous = {
            nickname: existing.nickname,
            avatarColor: existing.avatarColor,
            avatarIcon: existing.avatarIcon,
            clubProfileId: existing.clubProfileId,
            clubHandle: existing.clubHandle,
          };
          existing.nickname = nextNickname;
          existing.avatarColor = nextAvatarColor;
          existing.avatarIcon = nextAvatarIcon;
          existing.clubProfileId = nextClubProfileId;
          existing.clubHandle = nextClubHandle;
          try {
            await this.persistParticipantD1(existing);
          } catch (err) {
            Object.assign(existing, previous);
            throw err;
          }
          room.lastActivityAt = Date.now();
          await this.dispatchParticipantEvent(room, {
            type: "profile_updated",
            participant: toGameParticipant(existing),
          });
          this.saveRoom(room);
          if (room.activeGame) await this.syncAlarm(room);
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

    let room = this.loadRoom();
    if (!room || room.id !== roomId) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    if (room.status === "closed") {
      throw new HttpError(409, "This room is closed.", "ROOM_CLOSED");
    }
    const rawNickname =
      sanitizeNickname(input.nickname ?? "") || sanitizeNickname(profile?.displayName ?? "");
    if (!rawNickname) {
      throw new HttpError(400, "A nickname is required to join.", "NICKNAME_REQUIRED");
    }
    if (room.participants.length >= MAX_ROOM_PARTICIPANTS) {
      throw new HttpError(
        409,
        `This room is full (${MAX_ROOM_PARTICIPANTS} players max).`,
        "ROOM_FULL",
      );
    }

    const picked = pickRandomAvatar();
    const deviceToken =
      input.deviceToken && input.deviceToken.length > 0 ? input.deviceToken : generateDeviceToken();
    const deviceTokenHash = await hashDeviceToken(deviceToken);

    // Re-validate room, capacity, token and nickname after the async hash await.
    room = this.loadRoom();
    if (!room || room.id !== roomId) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    if (room.status === "closed") {
      throw new HttpError(409, "This room is closed.", "ROOM_CLOSED");
    }
    const duplicate = input.deviceToken
      ? room.participants.find((p) => p.deviceTokenHash === deviceTokenHash)
      : undefined;
    if (duplicate) {
      return {
        roomCode: room.code,
        roomId: room.id,
        participantId: duplicate.id,
        deviceToken,
        reconnected: true,
      };
    }
    if (room.participants.length >= MAX_ROOM_PARTICIPANTS) {
      throw new HttpError(
        409,
        `This room is full (${MAX_ROOM_PARTICIPANTS} players max).`,
        "ROOM_FULL",
      );
    }
    const nickname = this.disambiguateNickname(room, rawNickname);
    const now = Date.now();

    const participant: ParticipantRecord = {
      id: generateId(),
      roomId: room.id,
      deviceTokenHash,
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

    // Persist to D1 before mutating/finalizing DO state so failures leave the cache clean.
    await this.env.DB.prepare(
      `INSERT INTO room_participants
        (id, room_id, device_token_hash, club_profile_id, nickname, avatar_color, avatar_icon, is_gm, gm_mode, session_points, games_played, wins, last_game_delta, win_streak, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'playing', 0, 0, 0, 0, 0, ?)`,
    )
      .bind(
        participant.id,
        room.id,
        deviceTokenHash,
        participant.clubProfileId,
        participant.nickname,
        participant.avatarColor,
        participant.avatarIcon,
        now,
      )
      .run();

    room.lastActivityAt = now;
    room.participants.push(participant);
    await this.dispatchParticipantEvent(room, {
      type: "joined",
      participant: toGameParticipant(participant),
    });
    this.saveRoom(room);
    if (room.activeGame) await this.syncAlarm(room);

    this.broadcastSnapshots(room);

    // Chime on Big Screen TV + connected Host/GM phones on brand-new joins only.
    const joinCue: ServerMessage = { type: "cue:sound", cue: "player_join" };
    const { stageSockets, participantSockets } = this.getSocketsByRole();
    for (const s of stageSockets) safeSend(s, joinCue);
    for (const [pid, sockets] of participantSockets) {
      if (pid === participant.id) continue;
      const existing = room.participants.find((p) => p.id === pid);
      if (existing?.isGm) {
        for (const s of sockets) safeSend(s, joinCue);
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
  /* WebSocket upgrade & Hibernation event handlers                     */
  /* ------------------------------------------------------------------ */

  private async handleWebSocketUpgrade(url: URL): Promise<Response> {
    const mode = url.searchParams.get("mode");
    const token = url.searchParams.get("token");
    const room = this.loadRoom();

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

    if (room?.status === "closed") {
      this.ctx.acceptWebSocket(server);
      safeClose(server, 4010, "ROOM_CLOSED");
      return new Response(null, { status: 101, webSocket: client });
    }

    if (mode === "stage") {
      if (!room) {
        this.ctx.acceptWebSocket(server);
        safeClose(server, 4004, "ROOM_NOT_FOUND");
        return new Response(null, { status: 101, webSocket: client });
      }
      if (this.getSocketsByRole().stageSockets.length >= MAX_STAGE_SOCKETS_PER_ROOM) {
        this.ctx.acceptWebSocket(server);
        safeClose(server, 4008, "TOO_MANY_CONNECTIONS");
        return new Response(null, { status: 101, webSocket: client });
      }
      room.lastActivityAt = Date.now();
      const hadStage = this.getSocketsByRole().stageSockets.length > 0;
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ kind: "stage" } satisfies SocketAttachment);
      this.saveRoom(room);
      if (!hadStage) {
        this.broadcastSnapshots(room);
      } else {
        safeSend(server, this.buildSnapshotForViewer(room, { kind: "stage" }));
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!token) {
      this.ctx.acceptWebSocket(server);
      safeClose(server, 4001, "TOKEN_REQUIRED");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!room) {
      this.ctx.acceptWebSocket(server);
      safeClose(server, 4004, "ROOM_NOT_FOUND");
      return new Response(null, { status: 101, webSocket: client });
    }

    const tokenHash = await hashDeviceToken(token);
    // Re-validate room + token after the async hash await.
    const currentRoom = this.loadRoom();
    if (!currentRoom || currentRoom.status === "closed") {
      this.ctx.acceptWebSocket(server);
      if (currentRoom?.status === "closed") {
        safeClose(server, 4010, "ROOM_CLOSED");
      } else {
        safeClose(server, 4004, "ROOM_NOT_FOUND");
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    const participant = currentRoom.participants.find((p) => p.deviceTokenHash === tokenHash);
    if (!participant) {
      this.ctx.acceptWebSocket(server);
      safeClose(server, 4001, "INVALID_TOKEN");
      return new Response(null, { status: 101, webSocket: client });
    }
    const existingParticipantSockets =
      this.getSocketsByRole().participantSockets.get(participant.id)?.length ?? 0;
    if (existingParticipantSockets >= MAX_SOCKETS_PER_PARTICIPANT) {
      this.ctx.acceptWebSocket(server);
      safeClose(server, 4008, "TOO_MANY_CONNECTIONS");
      return new Response(null, { status: 101, webSocket: client });
    }

    currentRoom.lastActivityAt = Date.now();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      kind: "participant",
      participantId: participant.id,
    } satisfies SocketAttachment);

    const wasConnected = participant.connected;
    participant.connected = true;
    this.refreshGmDisconnectTimer(currentRoom);

    if (!wasConnected) {
      await this.dispatchParticipantEvent(currentRoom, {
        type: "reconnected",
        participantId: participant.id,
      });
    }
    this.saveRoom(currentRoom);
    await this.syncAlarm(currentRoom);

    const viewer: StateViewer = {
      kind: "participant",
      participantId: participant.id,
      isGm: participant.isGm,
      gmMode: participant.gmMode,
    };
    safeSend(server, this.buildSnapshotForViewer(currentRoom, viewer));

    if (!wasConnected) {
      this.broadcastSnapshots(currentRoom, server);
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.withLock(async () => {
      try {
        await this.processWebSocketMessage(ws, message);
      } catch (err) {
        console.error("[RoomDO] unexpected websocket message error:", err);
        this.sendError(ws, "INTERNAL_ERROR", "Something went wrong.");
      }
    });
  }

  private async processWebSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    const participantKey = att?.kind === "participant" ? att.participantId : null;
    if (!this.allowSocketMessage(participantKey, ws)) {
      this.sendError(ws, "RATE_LIMITED", "You are sending messages too quickly. Slow down.");
      return;
    }

    const byteLength =
      typeof message === "string" ? new TextEncoder().encode(message).byteLength : message.byteLength;
    if (byteLength > MAX_WS_PAYLOAD_BYTES) {
      this.sendError(ws, "PAYLOAD_TOO_LARGE", "Message exceeds 64 KB limit.");
      return;
    }

    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      this.sendError(ws, "INVALID_MESSAGE", "Message must be valid JSON.");
      return;
    }

    const parsed = ClientMessageSchema.safeParse(raw);
    if (!parsed.success) {
      this.sendError(ws, "INVALID_MESSAGE", "Invalid request payload.");
      return;
    }
    const msg: ClientMessage = parsed.data;

    if (msg.type === "ping") {
      safeSend(ws, { type: "pong", serverNow: Date.now() });
      return;
    }

    if (!att || att.kind === "stage") {
      this.sendError(ws, "STAGE_READ_ONLY", "Stage connections are read-only.");
      return;
    }

    const room = this.loadRoom();
    if (!room) {
      this.sendError(ws, "ROOM_NOT_FOUND", "Room not found.");
      return;
    }
    room.lastActivityAt = Date.now();
    const actor = room.participants.find((p) => p.id === att.participantId);
    if (!actor) {
      this.sendError(ws, "PARTICIPANT_NOT_FOUND", "You are no longer in this room.");
      return;
    }

    switch (msg.type) {
      case "room:update_settings":
        await this.handleUpdateSettings(room, actor, ws, msg);
        break;
      case "room:update_teams":
        await this.handleUpdateTeams(room, actor, ws, msg);
        break;
      case "room:set_gm":
        await this.handleSetGm(room, actor, ws, msg);
        break;
      case "room:claim_gm":
        await this.handleClaimGm(room, actor, ws);
        break;
      case "room:set_gm_mode":
        await this.handleSetGmMode(room, actor, ws, msg);
        break;
      case "room:kick_participant":
        await this.handleKickParticipant(room, actor, ws, msg);
        break;
      case "room:select_game":
        this.handleSelectGame(room, actor, ws, msg);
        break;
      case "room:update_game_config":
        this.handleUpdateGameConfig(room, actor, ws, msg);
        break;
      case "room:start_game":
        await this.handleStartGame(room, actor, ws, msg);
        break;
      case "room:end_game":
        await this.handleEndGame(room, actor, ws, msg);
        break;
      case "room:close_room":
        await this.handleCloseRoom(room, actor, ws);
        break;
      case "room:update_profile":
        await this.handleUpdateProfile(room, actor, ws, msg);
        break;
      case "room:react":
        this.handleReact(room, actor, msg);
        break;
      case "room:set_reaction_audio_mode":
        await this.handleSetReactionAudioMode(room, actor, ws, msg);
        break;
      case "room:spin_wheel":
        this.handleSpinWheel(room, actor, ws, msg);
        break;
      case "game:action":
        await this.handleGameAction(room, actor, ws, msg);
        break;
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    await this.withLock(async () => {
      try {
        safeClose(ws, code, reason);
        await this.handleDisconnect(ws);
      } catch (err) {
        console.error("[RoomDO] unexpected websocket close error:", err);
        this.sendError(ws, "INTERNAL_ERROR", "Something went wrong.");
      }
    });
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.withLock(async () => {
      try {
        safeClose(ws, 1011, "SOCKET_ERROR");
        await this.handleDisconnect(ws);
      } catch (err) {
        console.error("[RoomDO] unexpected websocket error:", err);
        this.sendError(ws, "INTERNAL_ERROR", "Something went wrong.");
      }
    });
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;
    if (att.kind === "stage") {
      const room = this.loadRoom();
      if (!room || room.status === "closed") return;
      room.lastActivityAt = Date.now();
      if (this.getSocketsByRole(ws).stageSockets.length === 0) {
        this.broadcastSnapshots(room, ws);
      }
      return;
    }
    if (att.kind !== "participant") return;

    const room = this.loadRoom();
    if (!room || room.status === "closed") return;
    room.lastActivityAt = Date.now();

    const remaining = this.ctx.getWebSockets().filter((s) => {
      if (s === ws) return false;
      const a = s.deserializeAttachment() as SocketAttachment | null;
      return a?.kind === "participant" && a.participantId === att.participantId;
    });

    if (remaining.length > 0) return;

    const participant = room.participants.find((p) => p.id === att.participantId);
    if (!participant || !participant.connected) return;

    participant.connected = false;
    this.refreshGmDisconnectTimer(room);
    await this.dispatchParticipantEvent(room, {
      type: "disconnected",
      participantId: participant.id,
    });
    this.saveRoom(room);
    await this.syncAlarm(room);
    this.broadcastSnapshots(room);
  }

  /* ------------------------------------------------------------------ */
  /* Client message handlers                                            */
  /* ------------------------------------------------------------------ */

  private async handleUpdateSettings(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:update_settings" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    // Snapshot before mutating so a failed D1 persist can roll back cleanly.
    const previous = { name: room.name, sessionScoringMode: room.sessionScoringMode };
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
      try {
        await this.persistRoomD1(room);
        this.saveRoom(room);
      } catch (err) {
        room.name = previous.name;
        room.sessionScoringMode = previous.sessionScoringMode;
        throw err;
      }
    }
    this.broadcastSnapshots(room);
  }

  private async handleUpdateTeams(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:update_teams" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    const previousTeamsJson = JSON.stringify(room.roomTeams);
    const previousSelectedGameId = room.selectedGameId;
    const previousSelectedGameConfig = room.selectedGameConfig;
    const previousConfigsByGameId = { ...room.gameConfigsByGameId };
    const teams = room.roomTeams;
    const participantIds = new Set(room.participants.map((p) => p.id));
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
      TEAM_PRESETS.slice(0, teams.teamCount).map((p) => p.id),
    );

    if (msg.teamNames !== undefined) {
      const nextNames = msg.teamNames
        .map((n) => n.trim())
        .filter((n) => n.length > 0)
        .slice(0, MAX_ROOM_TEAM_COUNT)
        .map((n) => n.slice(0, 28));
      if (JSON.stringify(nextNames) !== JSON.stringify(teams.teamNames)) {
        teams.teamNames = nextNames;
        changed = true;
      }
    }

    if (msg.assignments !== undefined) {
      const nextAssignments: Record<string, string> = {};
      for (const [pid, tid] of Object.entries(teams.assignments)) {
        if (participantIds.has(pid) && activePresetIds.has(tid)) {
          nextAssignments[pid] = tid;
        }
      }
      for (const [pid, tid] of Object.entries(msg.assignments)) {
        if (!participantIds.has(pid)) continue;
        if (activePresetIds.has(tid)) {
          nextAssignments[pid] = tid;
        } else {
          delete nextAssignments[pid];
        }
      }
      if (JSON.stringify(nextAssignments) !== JSON.stringify(teams.assignments)) {
        teams.assignments = nextAssignments;
        changed = true;
      }
    }

    if (msg.shuffle === true) {
      const presets = TEAM_PRESETS.slice(0, teams.teamCount);
      const competingIds = room.participants
        .filter((p) => isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }))
        .map((p) => p.id);
      const shuffled = shuffleArray(competingIds);
      const nextAssignments: Record<string, string> = {};
      shuffled.forEach((pid, index) => {
        const preset = presets[index % presets.length];
        if (preset) nextAssignments[pid] = preset.id;
      });
      teams.assignments = nextAssignments;
      changed = true;
    }

    if (changed) {
      try {
        // Mirror Fastify: keep the selected game's config in sync with Room Teams.
        if (
          room.selectedGameId &&
          room.selectedGameConfig !== null &&
          room.selectedGameConfig !== undefined
        ) {
          const mod = this.registry.get(room.selectedGameId);
          if (mod) {
            const next = this.normalizeConfigForRoomTeams(
              room,
              mod,
              room.selectedGameConfig,
              false,
            );
            room.selectedGameConfig = next;
            room.gameConfigsByGameId[room.selectedGameId] = next;
          }
        }
        await this.persistRoomD1(room);
        this.saveRoom(room);
      } catch (err) {
        room.roomTeams = JSON.parse(previousTeamsJson) as RoomTeamsRuntime;
        room.selectedGameId = previousSelectedGameId;
        room.selectedGameConfig = previousSelectedGameConfig;
        room.gameConfigsByGameId = previousConfigsByGameId;
        throw err;
      }
    }
    this.broadcastSnapshots(room);
  }

  private async handleSetGm(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:set_gm" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    const target = room.participants.find((p) => p.id === msg.targetParticipantId);
    if (!target) {
      this.sendError(ws, "PARTICIPANT_NOT_FOUND", "That participant is not in the room.");
      return;
    }
    if (!msg.isGm && target.isGm) {
      const hostId = this.getHostParticipantId(room);
      if (hostId !== null && target.id === hostId && actor.id !== hostId) {
        this.sendError(
          ws,
          "CANNOT_DEMOTE_HOST",
          "The original host cannot be removed as Game Master by a Co-GM.",
        );
        return;
      }
      const gmCount = room.participants.filter((p) => p.isGm).length;
      if (gmCount <= 1) {
        this.sendError(ws, "LAST_GM_REQUIRED", "At least one GM is required in the room.");
        return;
      }
    }
    if (target.isGm === msg.isGm) {
      this.broadcastSnapshots(room);
      return;
    }
    target.isGm = msg.isGm;
    if (!msg.isGm) target.gmMode = "playing";
    this.refreshGmDisconnectTimer(room);
    await this.dispatchParticipantEvent(room, {
      type: "gm_changed",
      participantId: target.id,
      isGm: target.isGm,
      gmMode: target.gmMode,
    });
    this.saveRoom(room);
    if (room.activeGame) await this.syncAlarm(room);
    await this.persistParticipantD1(target);
    this.broadcastSnapshots(room);
  }

  private async handleClaimGm(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
  ): Promise<void> {
    if (actor.isGm) {
      this.broadcastSnapshots(room);
      return;
    }
    if (room.participants.some((p) => p.isGm && p.connected)) {
      this.sendError(ws, "GM_CLAIM_NOT_READY", "A Game Master is currently connected.");
      return;
    }
    const since = room.allGmsDisconnectedSince;
    if (since === null) {
      this.sendError(ws, "GM_CLAIM_NOT_READY", "No Game Master is currently offline to replace.");
      return;
    }
    const elapsed = Date.now() - since;
    if (elapsed < this.gmClaimGraceMs) {
      const remainingSeconds = Math.max(1, Math.ceil((this.gmClaimGraceMs - elapsed) / 1000));
      this.sendError(
        ws,
        "GM_CLAIM_NOT_READY",
        `You can claim Game Master in ${remainingSeconds}s.`,
      );
      return;
    }

    // Demote any offline former GMs so the rescued room has a single clear GM.
    for (const participant of room.participants) {
      if (participant.id === actor.id || !participant.isGm) continue;
      participant.isGm = false;
      participant.gmMode = "playing";
      await this.persistParticipantD1(participant);
      await this.dispatchParticipantEvent(room, {
        type: "gm_changed",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      });
    }

    actor.isGm = true;
    // The rescued GM inherits host rights so the abandoned offline seat can be
    // kicked (the old host keeps CANNOT_KICK_HOST protection forever otherwise).
    room.hostParticipantId = actor.id;
    room.allGmsDisconnectedSince = null;
    await this.dispatchParticipantEvent(room, {
      type: "gm_changed",
      participantId: actor.id,
      isGm: actor.isGm,
      gmMode: actor.gmMode,
    });
    this.saveRoom(room);
    if (room.activeGame) await this.syncAlarm(room);
    await this.persistParticipantD1(actor);
    this.broadcastSnapshots(room);
    this.sendToast(room, `${actor.nickname} claimed Game Master.`, "info", "all");
  }

  private async handleSetGmMode(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:set_gm_mode" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    if (actor.gmMode !== msg.gmMode) {
      actor.gmMode = msg.gmMode;
      await this.dispatchParticipantEvent(room, {
        type: "gm_changed",
        participantId: actor.id,
        isGm: actor.isGm,
        gmMode: actor.gmMode,
      });
      this.saveRoom(room);
      if (room.activeGame) await this.syncAlarm(room);
      await this.persistParticipantD1(actor);
    }
    this.broadcastSnapshots(room);
  }

  private async handleKickParticipant(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:kick_participant" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    if (msg.targetParticipantId === actor.id) {
      this.sendError(ws, "CANNOT_KICK_SELF", "You cannot remove yourself from the room.");
      return;
    }
    const targetIdx = room.participants.findIndex((p) => p.id === msg.targetParticipantId);
    if (targetIdx === -1) {
      this.sendError(ws, "PARTICIPANT_NOT_FOUND", "That participant is not in the room.");
      return;
    }
    const target = room.participants[targetIdx]!;
    const hostId = this.getHostParticipantId(room);
    if (hostId !== null && target.id === hostId) {
      this.sendError(
        ws,
        "CANNOT_KICK_HOST",
        "The original host cannot be removed from the room.",
      );
      return;
    }
    room.participants.splice(targetIdx, 1);
    this.participantMessageTimestamps.delete(target.id);
    this.reactionTimestamps.delete(target.id);

    let teamsChanged = false;
    if (target.id in room.roomTeams.assignments) {
      delete room.roomTeams.assignments[target.id];
      teamsChanged = true;
    }

    const { participantSockets } = this.getSocketsByRole();
    for (const s of participantSockets.get(target.id) ?? []) {
      safeSend(s, { type: "error", code: "KICKED", message: "You were removed from the room." });
      safeClose(s, 4003, "KICKED");
    }

    this.refreshGmDisconnectTimer(room);
    await this.dispatchParticipantEvent(room, { type: "left", participantId: target.id });
    this.saveRoom(room);
    if (room.activeGame) await this.syncAlarm(room);

    await this.env.DB.prepare("DELETE FROM room_participants WHERE id = ?").bind(target.id).run();
    if (teamsChanged) {
      await this.persistRoomD1(room);
    }
    this.broadcastSnapshots(room);
  }

  private handleSelectGame(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:select_game" }>,
  ): void {
    if (!this.requireGm(actor, ws)) return;
    const mod = this.registry.get(msg.gameId);
    if (!mod) {
      this.sendError(ws, "GAME_NOT_FOUND", `Game "${msg.gameId}" is not available.`);
      return;
    }
    let config: unknown;
    if (msg.config === undefined) {
      const remembered = room.gameConfigsByGameId[msg.gameId];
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
        this.sendError(ws, "INVALID_CONFIG", parsed.error);
        return;
      }
      config = this.normalizeConfigForRoomTeams(room, mod, parsed.config, false);
    }
    room.selectedGameId = msg.gameId;
    room.selectedGameConfig = config;
    room.gameConfigsByGameId[msg.gameId] = config;
    this.saveRoom(room);
    this.broadcastSnapshots(room);
  }

  private handleUpdateGameConfig(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:update_game_config" }>,
  ): void {
    if (!this.requireGm(actor, ws)) return;
    const gameId = room.selectedGameId ?? room.activeGame?.gameId ?? null;
    if (!gameId) {
      this.sendError(ws, "NO_GAME_SELECTED", "Select a game first.");
      return;
    }
    const mod = this.registry.get(gameId);
    if (!mod) {
      this.sendError(ws, "GAME_NOT_FOUND", `Game "${gameId}" is not available.`);
      return;
    }
    const parsed = this.parseConfig(mod, msg.config, true);
    if (!parsed.ok) {
      this.sendError(ws, "INVALID_CONFIG", parsed.error);
      return;
    }
    const syncedConfig = this.normalizeConfigForRoomTeams(room, mod, parsed.config, false);
    room.selectedGameId = gameId;
    room.selectedGameConfig = syncedConfig;
    room.gameConfigsByGameId[gameId] = syncedConfig;
    if (room.activeGame && room.activeGame.gameId === gameId) {
      room.activeGame.config = syncedConfig;
    }
    this.saveRoom(room);
    this.broadcastSnapshots(room);
  }

  private async handleStartGame(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:start_game" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    const gameId = msg.gameId ?? room.selectedGameId;
    if (!gameId) {
      this.sendError(ws, "NO_GAME_SELECTED", "Select a game first.");
      return;
    }
    const mod = this.registry.get(gameId);
    if (!mod) {
      this.sendError(ws, "GAME_NOT_FOUND", `Game "${gameId}" is not available.`);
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
        this.sendError(ws, "INVALID_CONFIG", parsed.error);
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
      config = parsed.ok ? parsed.config : this.normalizeDefaultConfigWithRoomTeams(room, mod);
    } else {
      config = this.normalizeDefaultConfigWithRoomTeams(room, mod);
    }

    const competing = room.participants.filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );
    if (competing.length < mod.manifest.minPlayers) {
      this.sendError(
        ws,
        "NOT_ENOUGH_PLAYERS",
        `This game needs at least ${mod.manifest.minPlayers} players (currently ${competing.length}).`,
      );
      return;
    }

    // Load any custom packs for this game once from D1 so the pure engine stays synchronous.
    const customPacks = await this.packService.loadCustomPacksForGame(gameId);
    const packProvider = new SnapshotPackProvider(customPacks);

    room.selectedGameId = gameId;
    room.selectedGameConfig = config;
    room.gameConfigsByGameId[gameId] = config;

    let initial: TransitionResult<unknown>;
    try {
      initial = mod.createInitialState(this.buildGameContext(room, packProvider), config);
    } catch (err) {
      this.sendError(ws, "GAME_ERROR", errorMessage(err));
      return;
    }
    if (initial.error) {
      this.sendError(ws, "GAME_START_FAILED", initial.error);
      return;
    }

    // Cache the active game's custom packs in memory so mid-game actions and
    // timers recycle custom cards without another D1 read (and lazily reload
    // after DO hibernation when the map is empty).
    this.customPackCache.setActive(gameId, customPacks);

    const teamsFrozen = this.freezeRoomTeamAssignments(room);

    const game: PersistedActiveGame = {
      gameId,
      config,
      state: initial.state,
      timers: [],
      resultCommitted: false,
    };
    room.activeGame = game;
    room.status = "in_game";
    room.lastActivityAt = Date.now();

    await this.applyEffects(room, game, initial.effects ?? []);
    this.saveRoom(room);
    await this.syncAlarm(room);

    await this.env.DB.prepare(
      teamsFrozen
        ? "UPDATE rooms SET status = 'in_game', room_teams_json = ? WHERE id = ?"
        : "UPDATE rooms SET status = 'in_game' WHERE id = ?",
    )
      .bind(...(teamsFrozen ? [JSON.stringify(room.roomTeams), room.id] : [room.id]))
      .run();

    this.broadcastSnapshots(room);
  }

  private async handleEndGame(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:end_game" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    let savedEarlyScores = false;
    let endedGameName: string | null = null;
    if (room.activeGame) {
      const game = room.activeGame;
      const mod = this.registry.get(game.gameId);
      endedGameName = mod?.manifest.name ?? null;
      if (mod && msg.commitScores && !game.resultCommitted) {
        const endActionParse = mod.actionSchema.safeParse({ type: "end_game" });
        if (endActionParse.success) {
          try {
            const gameActor: GameActor = {
              participantId: actor.id,
              isGm: actor.isGm,
              gmMode: actor.gmMode,
            };
            const packProvider = await this.getPackProviderForGame(game.gameId);
            const transition = mod.handleAction(
              this.buildGameContext(room, packProvider),
              game.state,
              gameActor,
              endActionParse.data,
            );
            if (!transition.error) {
              game.state = transition.state;
              for (const effect of transition.effects ?? []) {
                if (effect.type === "commit_result" && !game.resultCommitted) {
                  await this.commitResult(room, game, effect.result);
                  savedEarlyScores = true;
                }
              }
            }
          } catch {
            // Fall through to leaderboard-derived commit below.
          }
        }
        if (!game.resultCommitted) {
          const partialResult = this.buildPartialResultFromLeaderboard(room, game, mod);
          if (partialResult) {
            await this.commitResult(room, game, partialResult);
            savedEarlyScores = true;
          }
        }
      }
      room.activeGame = null;
      this.customPackCache.invalidate(game.gameId);
    }
    if (room.status !== "lobby") {
      room.status = "lobby";
      await this.env.DB.prepare("UPDATE rooms SET status = 'lobby' WHERE id = ?")
        .bind(room.id)
        .run();
    }
    room.lastActivityAt = Date.now();
    this.saveRoom(room);
    await this.ctx.storage.deleteAlarm();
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
    room: PersistedRoomState,
    game: PersistedActiveGame,
    mod: AnyServerGameModule,
  ): GameFinalResult | null {
    let lb: LeaderboardSnapshot | null = null;
    try {
      lb = mod.getLeaderboard(game.state) as LeaderboardSnapshot | null;
    } catch {
      return null;
    }
    if (!lb || lb.entries.length === 0) return null;

    const participantIds = new Set(room.participants.map((p) => p.id));
    const standings: GameStandingResult[] = [];
    const seen = new Set<string>();

    if (lb.mode === "team") {
      for (const entry of lb.entries) {
        const teamId = entry.teamId ?? entry.id;
        const teamName = entry.teamName ?? entry.label;
        const memberIds = entry.memberIds ?? [];
        for (const memberId of memberIds) {
          if (!participantIds.has(memberId) || seen.has(memberId)) continue;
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
          if (!participantIds.has(entry.id) || seen.has(entry.id)) continue;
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
        if (!participantIds.has(entry.id) || seen.has(entry.id)) continue;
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
      summary: `${mod.manifest.name} ended early — scores saved.`,
    };
  }

  private async handleCloseRoom(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;

    const now = Date.now();
    room.activeGame = null;
    room.allGmsDisconnectedSince = null;
    room.status = "closed";
    room.closedAt = now;
    room.lastActivityAt = now;
    for (const p of room.participants) {
      p.connected = false;
      this.participantMessageTimestamps.delete(p.id);
      this.reactionTimestamps.delete(p.id);
    }
    try {
      this.saveRoom(room);
      await this.ctx.storage.deleteAlarm();
      await this.env.DB.prepare("UPDATE rooms SET status = 'closed', closed_at = ? WHERE id = ?")
        .bind(now, room.id)
        .run();
    } catch (err) {
      // Never leave connected clients hanging if local/D1 persistence fails.
      console.error("[RoomDO] failed to persist closed room:", err);
    }

    const message = `${actor.nickname} closed this room for everyone.`;
    for (const s of this.ctx.getWebSockets()) {
      this.sendError(s, "ROOM_CLOSED", message);
      safeClose(s, 4010, "ROOM_CLOSED");
    }
  }

  private async handleUpdateProfile(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:update_profile" }>,
  ): Promise<void> {
    let tokenChange: { id: string; handle: string } | null | undefined;
    if (msg.clubProfileToken === null) {
      tokenChange = null;
    } else if (msg.clubProfileToken !== undefined) {
      const profile = await this.clubService.getProfileByToken(msg.clubProfileToken);
      if (!profile) {
        this.sendError(ws, "INVALID_PROFILE_TOKEN", "That club profile token is invalid.");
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
      await this.dispatchParticipantEvent(room, {
        type: "profile_updated",
        participant: toGameParticipant(actor),
      });
      this.saveRoom(room);
      if (room.activeGame) await this.syncAlarm(room);
      await this.persistParticipantD1(actor);
    }
    this.broadcastSnapshots(room);
  }

  private handleReact(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    msg: Extract<ClientMessage, { type: "room:react" }>,
  ): void {
    if (!actor.connected) return;
    const now = Date.now();
    const windowStart = now - REACTION_BURST_WINDOW_MS;
    const history = this.reactionTimestamps.get(actor.id) ?? [];
    const recent = history.filter((t) => t >= windowStart);
    if (recent.length >= REACTION_BURST_LIMIT) {
      this.reactionTimestamps.set(actor.id, recent);
      return;
    }
    recent.push(now);
    this.reactionTimestamps.set(actor.id, recent);

    const { stageSockets } = this.getSocketsByRole();
    const audioTarget: ReactionAudioTarget =
      stageSockets.length > 0 && (room.reactionAudioMode ?? "tv_only") === "tv_only"
        ? "stage"
        : "all";

    // Ephemeral broadcast — zero SQLite/D1 writes!
    this.sendToAllSockets({
      type: "room:reaction",
      id: shortId(),
      participantId: actor.id,
      nickname: actor.nickname,
      avatarColor: actor.avatarColor,
      avatarIcon: actor.avatarIcon,
      reaction: msg.reaction,
      timestamp: now,
      audioTarget,
    });
  }

  private async handleSetReactionAudioMode(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:set_reaction_audio_mode" }>,
  ): Promise<void> {
    if (!this.requireGm(actor, ws)) return;
    const current: ReactionAudioMode = room.reactionAudioMode ?? "tv_only";
    if (current === msg.mode) {
      this.broadcastSnapshots(room);
      return;
    }
    const previousMode = room.reactionAudioMode;
    const previousActivityAt = room.lastActivityAt;
    room.reactionAudioMode = msg.mode;
    room.lastActivityAt = Date.now();
    try {
      await this.persistRoomD1(room);
      this.saveRoom(room);
    } catch (err) {
      room.reactionAudioMode = previousMode;
      room.lastActivityAt = previousActivityAt;
      throw err;
    }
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
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "room:spin_wheel" }>,
  ): void {
    if (!this.requireGm(actor, ws)) return;
    if (room.status !== "lobby") {
      this.sendError(ws, "INVALID_STATE", "The wheel can only be spun in the lobby.");
      return;
    }

    const competing = room.participants.filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );
    const connectedCompetingCount = competing.filter((p) => p.connected).length;
    const competingCount = connectedCompetingCount > 0 ? connectedCompetingCount : competing.length;
    const fitsRoom = (m: AnyServerGameModule): boolean =>
      competingCount >= m.manifest.minPlayers && competingCount <= m.manifest.maxPlayers;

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
          .filter((m) => fitsRoom(m))
          .map((m) => m.manifest.id);
      }
    }
    if (candidates.length === 0) {
      this.sendError(
        ws,
        "NO_ELIGIBLE_GAMES",
        `No selected game fits ${competingCount} competing player${competingCount === 1 ? "" : "s"}.`,
      );
      return;
    }
    if (candidates.length < 2) {
      this.sendError(ws, "NOT_ENOUGH_GAMES", "At least two games are needed to spin the wheel.");
      return;
    }

    const winnerIndex = Math.floor(Math.random() * candidates.length);
    const winnerGameId = candidates[Math.min(winnerIndex, candidates.length - 1)]!;
    const winnerModule = this.registry.get(winnerGameId);

    let config: unknown = null;
    if (winnerModule) {
      const candidateConfig =
        room.selectedGameId === winnerGameId &&
        room.selectedGameConfig !== null &&
        room.selectedGameConfig !== undefined
          ? room.selectedGameConfig
          : room.gameConfigsByGameId[winnerGameId];
      if (candidateConfig !== undefined) {
        const parsed = this.parseConfig(winnerModule, candidateConfig, true);
        config = parsed.ok
          ? this.normalizeConfigForRoomTeams(room, winnerModule, parsed.config, false)
          : this.normalizeDefaultConfigWithRoomTeams(room, winnerModule);
      } else {
        config = this.normalizeDefaultConfigWithRoomTeams(room, winnerModule);
      }
      room.gameConfigsByGameId[winnerGameId] = config;
    }

    room.selectedGameId = winnerGameId;
    room.selectedGameConfig = config;
    room.lastActivityAt = Date.now();
    this.saveRoom(room);

    this.sendToAllSockets({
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

  private async handleGameAction(
    room: PersistedRoomState,
    actor: ParticipantRecord,
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: "game:action" }>,
  ): Promise<void> {
    const game = room.activeGame;
    if (!game) {
      this.sendError(ws, "NO_ACTIVE_GAME", "No game is in progress.");
      return;
    }
    const mod = this.registry.get(game.gameId);
    if (!mod) {
      this.sendError(ws, "GAME_NOT_FOUND", "Active game module is unavailable.");
      return;
    }
    const parsedAction = mod.actionSchema.safeParse(msg.action);
    if (!parsedAction.success) {
      const issue = parsedAction.error.issues[0];
      const detail = issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid action.";
      this.sendError(ws, "INVALID_ACTION", detail);
      return;
    }

    const gameActor: GameActor = {
      participantId: actor.id,
      isGm: actor.isGm,
      gmMode: actor.gmMode,
    };
    let result: TransitionResult<unknown>;
    try {
      const packProvider = await this.getPackProviderForGame(game.gameId);
      result = mod.handleAction(
        this.buildGameContext(room, packProvider),
        game.state,
        gameActor,
        parsedAction.data,
      );
    } catch (err) {
      this.sendError(ws, "GAME_ERROR", errorMessage(err));
      return;
    }
    if (result.error) {
      this.sendError(ws, "ACTION_REJECTED", result.error);
      return;
    }

    const wasFinished = Boolean(mod.isFinished(game.state));
    game.state = result.state;
    if (wasFinished && !mod.isFinished(game.state)) {
      game.resultCommitted = false;
    }
    const outcome = await this.applyEffects(room, game, result.effects ?? []);
    this.saveRoom(room);
    await this.syncAlarm(room);

    if (outcome.committedResult) {
      this.broadcastSnapshots(room);
    } else {
      this.broadcastGameUpdate(room);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Game effects, timers & commit_result                               */
  /* ------------------------------------------------------------------ */

  private async applyEffects(
    room: PersistedRoomState,
    game: PersistedActiveGame,
    effects: GameEffect[],
  ): Promise<{ committedResult: boolean }> {
    let committedResult = false;
    for (const effect of effects) {
      switch (effect.type) {
        case "schedule_timer": {
          const now = Date.now();
          const duration = Math.max(0, effect.durationMs);
          game.timers = game.timers.filter((t) => t.timerId !== effect.timerId);
          game.timers.push({
            timerId: effect.timerId,
            label: effect.label,
            durationMs: duration,
            startedAt: now,
            endsAt: now + duration,
            paused: false,
            remainingMs: duration,
          });
          break;
        }
        case "pause_timer": {
          const timer = game.timers.find((t) => t.timerId === effect.timerId);
          if (timer && !timer.paused) {
            timer.remainingMs = Math.max(0, timer.endsAt - Date.now());
            timer.paused = true;
          }
          break;
        }
        case "resume_timer": {
          const timer = game.timers.find((t) => t.timerId === effect.timerId);
          if (timer && timer.paused) {
            timer.endsAt = Date.now() + timer.remainingMs;
            timer.paused = false;
          }
          break;
        }
        case "clear_timer":
          game.timers = game.timers.filter((t) => t.timerId !== effect.timerId);
          break;
        case "clear_all_timers":
          game.timers = [];
          break;
        case "cue_sound":
          this.sendSoundCue(effect.cue, effect.audience);
          break;
        case "toast":
          this.sendToast(room, effect.message, effect.level ?? "info", effect.audience);
          break;
        case "commit_result":
          if (game.resultCommitted) break;
          await this.commitResult(room, game, effect.result);
          committedResult = true;
          break;
      }
    }
    return { committedResult };
  }

  private async commitResult(
    room: PersistedRoomState,
    game: PersistedActiveGame,
    result: GameFinalResult,
  ): Promise<void> {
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
      for (const s of standings) {
        deltas[s.participantId] = 0;
      }
    } else if (room.sessionScoringMode === "placement") {
      const placement = computePlacementPoints(
        standings.map((s) => ({ id: s.participantId, rank: s.rank })),
      );
      for (const [id, pts] of Object.entries(placement)) {
        deltas[id] = pts;
      }
    } else {
      for (const s of standings) {
        deltas[s.participantId] = Math.round(s.rawScore);
      }
    }

    if (room.gameHistoryCount > 0) {
      const ranked = [...room.participants].sort(
        (a, b) =>
          b.sessionPoints - a.sessionPoints ||
          b.wins - a.wins ||
          b.gamesPlayed - a.gamesPlayed ||
          a.joinedAt - b.joinedAt,
      );
      let lastPoints: number | null = null;
      let lastRank = 1;
      ranked.forEach((p, i) => {
        const rank = lastPoints !== null && p.sessionPoints === lastPoints ? lastRank : i + 1;
        lastPoints = p.sessionPoints;
        lastRank = rank;
        p.previousRank = rank;
      });
    }

    const enriched: StoredStanding[] = [];
    const statements: D1PreparedStatement[] = [];

    for (const s of standings) {
      const participant = room.participants.find((p) => p.id === s.participantId);
      const delta = deltas[s.participantId] ?? 0;
      const rank = Number.isFinite(s.rank) ? Math.max(1, Math.floor(s.rank)) : 1;

      const entry: StoredStanding = {
        participantId: s.participantId,
        clubProfileId: participant?.clubProfileId ?? null,
        nickname: participant?.nickname ?? s.participantId,
        rawScore: s.rawScore,
        rank,
        sessionPointsAwarded: delta,
      };
      if (s.teamId !== undefined) entry.teamId = s.teamId;
      if (s.teamName !== undefined) entry.teamName = s.teamName;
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

        statements.push(
          this.env.DB.prepare(
            `UPDATE room_participants
             SET session_points = ?, games_played = ?, wins = ?, last_game_delta = ?, win_streak = ?
             WHERE id = ?`,
          ).bind(
            participant.sessionPoints,
            participant.gamesPlayed,
            participant.wins,
            participant.lastGameDelta,
            participant.winStreak,
            participant.id,
          ),
        );
      }
    }

    const standingParticipantIds = new Set(standings.map((s) => s.participantId));
    for (const p of room.participants) {
      if (standingParticipantIds.has(p.id)) continue;
      if (p.lastGameDelta === 0) continue;
      p.lastGameDelta = 0;
      statements.push(
        this.env.DB.prepare("UPDATE room_participants SET last_game_delta = 0 WHERE id = ?").bind(
          p.id,
        ),
      );
    }

    statements.push(
      this.env.DB.prepare(
        `INSERT INTO game_results (id, room_id, game_id, standings_json, summary, finished_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(generateId(), room.id, gameId, JSON.stringify(enriched), result.summary ?? null, now),
    );
    room.gameHistoryCount += 1;

    await this.env.DB.batch(statements);
  }

  /* ------------------------------------------------------------------ */
  /* Snapshots, broadcasts & projections                                */
  /* ------------------------------------------------------------------ */

  private buildActiveGamePublic(
    active: PersistedActiveGame | null,
    viewer: StateViewer,
    now: number,
  ): ActiveGamePublic | null {
    if (!active) return null;
    const mod = this.registry.get(active.gameId);
    if (!mod) return null;
    return {
      gameId: active.gameId,
      manifest: mod.manifest,
      view: mod.projectState(active.state, viewer),
      leaderboard: mod.getLeaderboard(active.state) as LeaderboardSnapshot | null,
      isFinished: Boolean(mod.isFinished(active.state)),
      timers: this.publicTimers(active, now),
    };
  }

  private buildSnapshotForViewer(room: PersistedRoomState, viewer: StateViewer): ServerMessage {
    const now = Date.now();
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
      room: this.toRoomStatePublic(room, undefined, now),
      self,
      availableGames: this.registry.listManifests(),
      sessionLeaderboard: this.buildSessionLeaderboard(room),
      ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
      activeGame: this.buildActiveGamePublic(room.activeGame, viewer, now),
      serverNow: now,
    };
  }

  private broadcastSnapshots(room: PersistedRoomState, excludeSocket?: WebSocket): void {
    const now = Date.now();
    const roomPublic = this.toRoomStatePublic(room, excludeSocket, now);
    const availableGames = this.registry.listManifests();
    const sessionLeaderboard = this.buildSessionLeaderboard(room);
    const sessionTeamLeaderboard = this.buildSessionTeamLeaderboard(room);
    const active = room.activeGame;
    const activeMod = active ? this.registry.get(active.gameId) ?? null : null;

    const leaderboard =
      active && activeMod
        ? (activeMod.getLeaderboard(active.state) as LeaderboardSnapshot | null)
        : null;
    const isFinished = active && activeMod ? Boolean(activeMod.isFinished(active.state)) : false;
    const timers = active ? this.publicTimers(active, now) : [];

    const { participantSockets, stageSockets } = this.getSocketsByRole();

    for (const [participantId, sockets] of participantSockets) {
      if (sockets.length === 0) continue;
      const participant = room.participants.find((p) => p.id === participantId);
      if (!participant) continue;
      const viewer: StateViewer = {
        kind: "participant",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      };
      const payload = JSON.stringify({
        type: "room:snapshot",
        room: roomPublic,
        self: viewer,
        availableGames,
        sessionLeaderboard,
        ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
        activeGame:
          active && activeMod
            ? {
                gameId: active.gameId,
                manifest: activeMod.manifest,
                view: activeMod.projectState(active.state, viewer),
                leaderboard,
                isFinished,
                timers,
              }
            : null,
        serverNow: now,
      } satisfies ServerMessage);

      for (const s of sockets) {
        if (s !== excludeSocket) safeSend(s, payload);
      }
    }

    if (stageSockets.length > 0) {
      const stageViewer: StateViewer = { kind: "stage" };
      const payload = JSON.stringify({
        type: "room:snapshot",
        room: roomPublic,
        self: { kind: "stage" },
        availableGames,
        sessionLeaderboard,
        ...(sessionTeamLeaderboard !== undefined ? { sessionTeamLeaderboard } : {}),
        activeGame:
          active && activeMod
            ? {
                gameId: active.gameId,
                manifest: activeMod.manifest,
                view: activeMod.projectState(active.state, stageViewer),
                leaderboard,
                isFinished,
                timers,
              }
            : null,
        serverNow: now,
      } satisfies ServerMessage);
      for (const s of stageSockets) {
        if (s !== excludeSocket) safeSend(s, payload);
      }
    }
  }

  private broadcastGameUpdate(room: PersistedRoomState): void {
    const active = room.activeGame;
    const activeMod = active ? this.registry.get(active.gameId) ?? null : null;
    if (!active || !activeMod) {
      this.broadcastSnapshots(room);
      return;
    }

    const now = Date.now();
    const leaderboard = activeMod.getLeaderboard(active.state) as LeaderboardSnapshot | null;
    const isFinished = Boolean(activeMod.isFinished(active.state));
    const timers = this.publicTimers(active, now);
    const { participantSockets, stageSockets } = this.getSocketsByRole();

    for (const [participantId, sockets] of participantSockets) {
      if (sockets.length === 0) continue;
      const participant = room.participants.find((p) => p.id === participantId);
      if (!participant) continue;
      const viewer: StateViewer = {
        kind: "participant",
        participantId: participant.id,
        isGm: participant.isGm,
        gmMode: participant.gmMode,
      };
      const payload = JSON.stringify({
        type: "game:update",
        gameId: active.gameId,
        view: activeMod.projectState(active.state, viewer),
        leaderboard,
        isFinished,
        timers,
        serverNow: now,
      } satisfies ServerMessage);
      for (const s of sockets) safeSend(s, payload);
    }

    if (stageSockets.length > 0) {
      const payload = JSON.stringify({
        type: "game:update",
        gameId: active.gameId,
        view: activeMod.projectState(active.state, { kind: "stage" }),
        leaderboard,
        isFinished,
        timers,
        serverNow: now,
      } satisfies ServerMessage);
      for (const s of stageSockets) safeSend(s, payload);
    }
  }

  private sendToAllSockets(message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const s of this.ctx.getWebSockets()) safeSend(s, payload);
  }

  private sendSoundCue(
    cue: SoundCue,
    audience: "all" | "stage" | { participantId: string } = "all",
  ): void {
    const message: ServerMessage = { type: "cue:sound", cue };
    if (audience === "all") {
      this.sendToAllSockets(message);
      return;
    }
    const { stageSockets, participantSockets } = this.getSocketsByRole();
    const payload = JSON.stringify(message);
    if (audience === "stage") {
      for (const s of stageSockets) safeSend(s, payload);
      return;
    }
    for (const s of participantSockets.get(audience.participantId) ?? []) safeSend(s, payload);
  }

  private sendToast(
    room: PersistedRoomState,
    message: string,
    level: "info" | "success" | "warning" | "error",
    audience: "all" | "gms" | { participantId: string } = "all",
  ): void {
    const toast: ServerMessage = { type: "room:toast", level, message };
    if (audience === "all") {
      this.sendToAllSockets(toast);
      return;
    }
    const { participantSockets } = this.getSocketsByRole();
    const payload = JSON.stringify(toast);
    if (audience === "gms") {
      for (const [pid, sockets] of participantSockets) {
        const p = room.participants.find((x) => x.id === pid);
        if (!p?.isGm) continue;
        for (const s of sockets) safeSend(s, payload);
      }
      return;
    }
    for (const s of participantSockets.get(audience.participantId) ?? []) safeSend(s, payload);
  }

  /* ------------------------------------------------------------------ */
  /* Public views, room teams & game context helpers                    */
  /* ------------------------------------------------------------------ */

  private publicTimers(game: PersistedActiveGame, now: number): ActiveTimerPublic[] {
    return game.timers.map((t) => ({
      timerId: t.timerId,
      startedAt: t.startedAt,
      endsAt: t.endsAt,
      durationMs: t.durationMs,
      paused: t.paused,
      remainingMs: t.paused ? t.remainingMs : Math.max(0, t.endsAt - now),
      ...(t.label !== undefined ? { label: t.label } : {}),
    }));
  }

  private toRoomStatePublic(
    room: PersistedRoomState,
    excludeSocket?: WebSocket,
    now: number = Date.now(),
  ): RoomStatePublic {
    const { stageSockets } = this.getSocketsByRole(excludeSocket);
    return {
      id: room.id,
      code: room.code,
      name: room.name,
      status: room.status,
      sessionScoringMode: room.sessionScoringMode,
      participants: room.participants.map(
        (p): ParticipantPublic => ({
          id: p.id,
          nickname: p.nickname,
          avatarColor: p.avatarColor,
          avatarIcon: p.avatarIcon,
          isGm: p.isGm,
          isHost: this.getHostParticipantId(room) === p.id,
          gmMode: p.gmMode,
          connected: p.connected,
          sessionPoints: p.sessionPoints,
          clubProfileId: p.clubProfileId,
          clubHandle: p.clubHandle,
          joinedAt: p.joinedAt,
        }),
      ),
      activeGameId: room.activeGame?.gameId ?? null,
      selectedGameId: room.selectedGameId,
      selectedGameConfig: room.selectedGameConfig,
      gameHistoryCount: room.gameHistoryCount,
      createdAt: room.createdAt,
      hostParticipantId: this.getHostParticipantId(room),
      roomTeams: this.resolveRoomTeamsPublic(room),
      allGmsDisconnectedSince: room.allGmsDisconnectedSince,
      stageConnected: stageSockets.length > 0,
      reactionAudioMode: room.reactionAudioMode ?? "tv_only",
      gmClaimGraceMs: this.gmClaimGraceMs,
      serverNow: now,
    };
  }

  private getHostParticipantId(room: PersistedRoomState): string | null {
    if (room.hostParticipantId) return room.hostParticipantId;
    return room.participants.find((p) => p.isGm)?.id ?? room.participants[0]?.id ?? null;
  }

  private resolveRoomTeamsPublic(room: PersistedRoomState): RoomTeamsState {
    const teamCount = clampRoomTeamCount(room.roomTeams.teamCount);
    const presets = TEAM_PRESETS.slice(0, teamCount);
    const activePresetIds = new Set<string>(presets.map((p) => p.id));
    const membersByTeam = new Map<string, string[]>();
    for (const preset of presets) membersByTeam.set(preset.id, []);

    const competing = room.participants.filter((p) =>
      isCompetingParticipant({ isGm: p.isGm, gmMode: p.gmMode }),
    );
    const placed = new Set<string>();
    for (const p of competing) {
      const assigned = room.roomTeams.assignments[p.id];
      if (!assigned || !activePresetIds.has(assigned)) continue;
      membersByTeam.get(assigned)?.push(p.id);
      placed.add(p.id);
    }
    for (const p of competing) {
      if (placed.has(p.id)) continue;
      let smallest = presets[0];
      if (!smallest) break;
      let smallestSize = membersByTeam.get(smallest.id)?.length ?? 0;
      for (const preset of presets) {
        const size = membersByTeam.get(preset.id)?.length ?? 0;
        if (size < smallestSize) {
          smallest = preset;
          smallestSize = size;
        }
      }
      membersByTeam.get(smallest.id)?.push(p.id);
      placed.add(p.id);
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

  private freezeRoomTeamAssignments(room: PersistedRoomState): boolean {
    if (!room.roomTeams.enabled) return false;
    const resolved = this.resolveRoomTeamsPublic(room);
    const validIds = new Set(room.participants.map((p) => p.id));
    let changed = false;
    for (const team of resolved.teams) {
      for (const memberId of team.memberIds) {
        if (room.roomTeams.assignments[memberId] !== team.id) {
          room.roomTeams.assignments[memberId] = team.id;
          changed = true;
        }
      }
    }
    const activeTeamIds = new Set(resolved.teams.map((t) => t.id));
    for (const [pid, tid] of Object.entries(room.roomTeams.assignments)) {
      if (!activeTeamIds.has(tid) || !validIds.has(pid)) {
        delete room.roomTeams.assignments[pid];
        changed = true;
      }
    }
    return changed;
  }

  private buildSessionLeaderboard(room: PersistedRoomState): SessionLeaderboardEntry[] {
    const sorted = [...room.participants].sort(
      (a, b) =>
        b.sessionPoints - a.sessionPoints ||
        b.wins - a.wins ||
        b.gamesPlayed - a.gamesPlayed ||
        a.joinedAt - b.joinedAt,
    );
    let lastPoints: number | null = null;
    let lastRank = 1;
    return sorted.map((p, index) => {
      const rank =
        lastPoints !== null && p.sessionPoints === lastPoints ? lastRank : index + 1;
      lastPoints = p.sessionPoints;
      lastRank = rank;
      return {
        participantId: p.id,
        nickname: p.nickname,
        avatarColor: p.avatarColor,
        avatarIcon: p.avatarIcon,
        clubProfileId: p.clubProfileId,
        sessionPoints: p.sessionPoints,
        gamesPlayed: p.gamesPlayed,
        wins: p.wins,
        lastGameDelta: p.lastGameDelta,
        rank,
        winStreak: p.winStreak,
        ...(p.previousRank !== undefined ? { previousRank: p.previousRank } : {}),
      };
    });
  }

  private buildSessionTeamLeaderboard(
    room: PersistedRoomState,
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
        const p = room.participants.find((x) => x.id === memberId);
        if (!p) continue;
        memberCount += 1;
        totalPoints += p.sessionPoints;
        totalDelta += p.lastGameDelta;
        gamesPlayed = Math.max(gamesPlayed, p.gamesPlayed);
        wins = Math.max(wins, p.wins);
      }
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
    const ranked = rankScoreEntries(rows.map((r) => ({ ...r, id: r.teamId, score: r.sessionPoints })));
    return ranked.map((r) => ({
      teamId: r.teamId,
      teamName: r.teamName,
      color: r.color,
      memberIds: r.memberIds,
      sessionPoints: r.sessionPoints,
      gamesPlayed: r.gamesPlayed,
      wins: r.wins,
      lastGameDelta: r.lastGameDelta,
      rank: r.rank,
    }));
  }

  /** Resolve custom packs for a game, caching in memory and reloading from D1 after hibernation. */
  private async getPackProviderForGame(gameId: string): Promise<SnapshotPackProvider> {
    const customPacks = await this.customPackCache.get(gameId);
    return new SnapshotPackProvider(customPacks);
  }

  private buildGameContext(room: PersistedRoomState, packs: SnapshotPackProvider): GameContext {
    return {
      roomId: room.id,
      roomCode: room.code,
      now: Date.now(),
      random: Math.random,
      participants: room.participants.map(toGameParticipant),
      packs,
    };
  }

  private async dispatchParticipantEvent(
    room: PersistedRoomState,
    event: ParticipantEvent,
  ): Promise<void> {
    const game = room.activeGame;
    if (!game) return;
    const mod = this.registry.get(game.gameId);
    if (!mod) return;
    let result: TransitionResult<unknown>;
    try {
      const packProvider = await this.getPackProviderForGame(game.gameId);
      result = mod.handleParticipantChange(
        this.buildGameContext(room, packProvider),
        game.state,
        event,
      );
    } catch {
      return;
    }
    if (result.error) return;
    game.state = result.state;
    await this.applyEffects(room, game, result.effects ?? []);
  }

  private parseConfig(
    mod: AnyServerGameModule,
    incoming: unknown,
    mergeWithDefault: boolean,
  ): { ok: true; config: unknown } | { ok: false; error: string } {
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
    room: PersistedRoomState,
    mod: AnyServerGameModule,
  ): unknown {
    const candidate = this.applyRoomTeamsToGameConfig(room, mod, mod.defaultConfig);
    const parsed = this.parseConfig(mod, candidate, false);
    return parsed.ok ? parsed.config : mod.defaultConfig;
  }

  private applyRoomTeamsToGameConfig(
    room: PersistedRoomState,
    mod: AnyServerGameModule,
    incoming: unknown,
  ): unknown {
    if (!room.roomTeams.enabled || !mod.manifest.supportsTeams) return incoming;
    if (isRecord(incoming) && incoming.useRoomTeams === false) return incoming;

    const resolved = this.resolveRoomTeamsPublic(room);
    const teamAssignments: Record<string, string> = {};
    for (const team of resolved.teams) {
      for (const memberId of team.memberIds) teamAssignments[memberId] = team.id;
    }
    const base = isRecord(incoming)
      ? incoming
      : isRecord(mod.defaultConfig)
        ? mod.defaultConfig
        : {};
    const next: Record<string, unknown> = {
      ...base,
      teamCount: resolved.teamCount,
      teamNames: resolved.teams.map((t) => t.name),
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
      const incomingKeys = isRecord(incoming) ? Object.keys(incoming) : [];
      const isUntouched =
        incoming === undefined ||
        incoming === mod.defaultConfig ||
        (isRecord(incoming) && (incomingKeys.length === 0 || incoming.mode === undefined));
      if (isUntouched) next.mode = "teams";
    }
    return next;
  }

  private normalizeConfigForRoomTeams(
    room: PersistedRoomState,
    mod: AnyServerGameModule,
    incoming: unknown,
    mergeWithDefault = false,
  ): unknown {
    const withTeams = this.applyRoomTeamsToGameConfig(room, mod, incoming);
    const parsed = this.parseConfig(mod, withTeams, mergeWithDefault);
    return parsed.ok ? parsed.config : incoming;
  }

  private refreshGmDisconnectTimer(room: PersistedRoomState): void {
    let connectedGm = false;
    let connectedPlayer = false;
    for (const p of room.participants) {
      if (!p.connected) continue;
      if (p.isGm) connectedGm = true;
      else connectedPlayer = true;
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

  private requireGm(actor: ParticipantRecord, ws: WebSocket): boolean {
    if (!actor.isGm) {
      this.sendError(ws, "NOT_GM", "Only a GM can do that.");
      return false;
    }
    return true;
  }

  private sendError(ws: WebSocket, code: string, message: string): void {
    safeSend(ws, { type: "error", code, message });
  }

  private allowSocketMessage(participantId: string | null, ws: WebSocket): boolean {
    const now = Date.now();
    const windowStart = now - SOCKET_MESSAGE_WINDOW_MS;
    if (participantId) {
      const history = this.participantMessageTimestamps.get(participantId) ?? [];
      const recent = history.filter((t) => t >= windowStart);
      if (recent.length >= SOCKET_MESSAGE_LIMIT) {
        this.participantMessageTimestamps.set(participantId, recent);
        return false;
      }
      recent.push(now);
      this.participantMessageTimestamps.set(participantId, recent);
      return true;
    }
    const history = this.stageMessageTimestamps.get(ws) ?? [];
    const recent = history.filter((t) => t >= windowStart);
    if (recent.length >= SOCKET_MESSAGE_LIMIT) {
      this.stageMessageTimestamps.set(ws, recent);
      return false;
    }
    recent.push(now);
    this.stageMessageTimestamps.set(ws, recent);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* D1 sync helpers                                                    */
  /* ------------------------------------------------------------------ */

  private async persistRoomD1(room: PersistedRoomState): Promise<void> {
    await this.env.DB.prepare(
      `UPDATE rooms
       SET name = ?, status = ?, session_scoring_mode = ?, host_participant_id = ?,
           room_teams_json = ?, reaction_audio_mode = ?, closed_at = ?
       WHERE id = ?`,
    )
      .bind(
        room.name,
        room.status,
        room.sessionScoringMode,
        this.getHostParticipantId(room),
        JSON.stringify(room.roomTeams),
        room.reactionAudioMode ?? "tv_only",
        room.closedAt,
        room.id,
      )
      .run();
  }

  private async persistParticipantD1(p: ParticipantRecord): Promise<void> {
    await this.env.DB.prepare(
      `UPDATE room_participants
       SET club_profile_id = ?, nickname = ?, avatar_color = ?, avatar_icon = ?,
           is_gm = ?, gm_mode = ?, session_points = ?, games_played = ?, wins = ?,
           last_game_delta = ?, win_streak = ?
       WHERE id = ?`,
    )
      .bind(
        p.clubProfileId,
        p.nickname,
        p.avatarColor,
        p.avatarIcon,
        p.isGm ? 1 : 0,
        p.gmMode,
        p.sessionPoints,
        p.gamesPlayed,
        p.wins,
        p.lastGameDelta,
        p.winStreak,
        p.id,
      )
      .run();
  }
}
