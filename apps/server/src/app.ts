import { existsSync } from "node:fs";
import path from "node:path";

import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type { ServerGameRegistry } from "@raucous/game-sdk";
import {
  type ContentPackFull,
  CreateClubProfileRequestSchema,
  CreatePackRequestSchema,
  CreateRoomRequestSchema,
  ImportPackRequestSchema,
  isValidRoomCode,
  JoinRoomRequestSchema,
  LoginClubProfileRequestSchema,
  normalizeRoomCode,
  UpdatePackRequestSchema,
} from "@raucous/shared";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { z, type ZodTypeAny } from "zod";

import { createDatabase, type Database } from "./db/client.js";
import { HttpError, isHttpError } from "./errors.js";
import { type ClientConnection, RoomManager, type SocketLike } from "./rooms/roomManager.js";
import { ClubService } from "./services/clubService.js";
import { PackService } from "./services/packService.js";
import { TvPairingHub } from "./tvPairing.js";

const PairTvRequestSchema = z.object({
  roomCode: z
    .string()
    .trim()
    .transform((val) => normalizeRoomCode(val))
    .refine((val) => isValidRoomCode(val), "Room code must be 4 to 10 letters or numbers."),
});

/* -------------------------------------------------------------------------- */
/* Options & result                                                           */
/* -------------------------------------------------------------------------- */

export interface CreateAppOptions {
  dbPath?: string;
  secret?: string;
  registry: ServerGameRegistry;
  builtinPacks?: ContentPackFull[];
  staticDir?: string;
  logger?: boolean;
  disableRateLimit?: boolean;
  gmClaimGraceMs?: number;
  idleRoomEvictMs?: number;
  sweepIntervalMs?: number;
}

export interface CreateAppResult {
  app: FastifyInstance;
  db: Database;
  roomManager: RoomManager;
  packService: PackService;
  clubService: ClubService;
}

const DEFAULT_SECRET = "raucous-dev-secret-change-me";

function parseBody<T>(schema: ZodTypeAny, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const detail = issue
      ? `${issue.path.length > 0 ? `${issue.path.join(".")}: ` : ""}${issue.message}`
      : "Invalid request body.";
    throw new HttpError(400, detail, "VALIDATION_ERROR");
  }
  return parsed.data as T;
}

function extractClubToken(request: FastifyRequest): string | null {
  const authorization = request.headers.authorization;
  if (typeof authorization === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match?.[1]) return match[1].trim();
  }
  const headerToken = request.headers["x-club-token"];
  if (typeof headerToken === "string" && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Rate limiting                                                              */
/* -------------------------------------------------------------------------- */

interface RateLimitRule {
  max: number;
  windowMs: number;
}

const LOGIN_RATE_LIMIT: RateLimitRule = { max: 20, windowMs: 5 * 60 * 1000 };
const ROOM_CREATE_RATE_LIMIT: RateLimitRule = { max: 40, windowMs: 60 * 1000 };
const MAX_RATE_LIMIT_KEYS = 5_000;
const RATE_LIMIT_SWEEP_INTERVAL_MS = 30_000;
const MAX_RATE_LIMIT_WINDOW_MS = Math.max(LOGIN_RATE_LIMIT.windowMs, ROOM_CREATE_RATE_LIMIT.windowMs);

/** Zero-dependency bounded sliding-window in-memory rate limiter keyed by arbitrary string. */
class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastSweepAt = 0;

  constructor(private readonly enabled: boolean) {}

  check(key: string, rule: RateLimitRule, now: number = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    if (!this.enabled) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (now - this.lastSweepAt >= RATE_LIMIT_SWEEP_INTERVAL_MS) {
      this.lastSweepAt = now;
      const cutoff = now - MAX_RATE_LIMIT_WINDOW_MS;
      for (const [entryKey, entry] of this.hits) {
        const newest = entry.length > 0 ? (entry[entry.length - 1] ?? 0) : 0;
        if (newest <= cutoff) {
          this.hits.delete(entryKey);
        }
      }
    }
    const windowStart = now - rule.windowMs;
    const history = this.hits.get(key) ?? [];
    let firstKept = 0;
    while (firstKept < history.length && (history[firstKept] ?? 0) <= windowStart) {
      firstKept += 1;
    }
    const recent = firstKept > 0 ? history.slice(firstKept) : history;
    if (recent.length >= rule.max) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > MAX_RATE_LIMIT_KEYS) {
      for (const oldestKey of this.hits.keys()) {
        if (oldestKey === key) continue;
        this.hits.delete(oldestKey);
        if (this.hits.size <= MAX_RATE_LIMIT_KEYS) break;
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/* -------------------------------------------------------------------------- */
/* App factory                                                                */
/* -------------------------------------------------------------------------- */

export async function createApp(options: CreateAppOptions): Promise<CreateAppResult> {
  const secret = options.secret ?? process.env.RAUCOUS_SECRET ?? process.env.GAGGLE_SECRET ?? DEFAULT_SECRET;
  const dbHandle = createDatabase(options.dbPath ?? ":memory:");
  const { db } = dbHandle;

  const clubService = new ClubService(db, secret);
  const packService = new PackService(db);
  if (options.builtinPacks && options.builtinPacks.length > 0) {
    packService.seedBuiltinPacks(options.builtinPacks);
  }
  const roomManager = new RoomManager({
    db,
    registry: options.registry,
    packService,
    clubService,
    gmClaimGraceMs: options.gmClaimGraceMs,
    idleRoomEvictMs: options.idleRoomEvictMs,
    sweepIntervalMs: options.sweepIntervalMs,
  });
  const tvPairingHub = new TvPairingHub();
  const rateLimiter = new RateLimiter(options.disableRateLimit !== true);

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, { origin: true });
  await app.register(websocket, { options: { maxPayload: 65_536 } });

  app.setErrorHandler((error, request, reply) => {
    if (isHttpError(error)) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.code });
    }
    const maybe = error as { statusCode?: unknown; message?: unknown };
    const status =
      typeof maybe.statusCode === "number" && maybe.statusCode >= 400 ? maybe.statusCode : 500;
    const message = typeof maybe.message === "string" ? maybe.message : "Internal server error";
    if (status >= 500) {
      request.log.error(error);
    }
    return reply.code(status).send({
      error: message,
      code: status === 400 ? "BAD_REQUEST" : status === 404 ? "NOT_FOUND" : "ERROR",
    });
  });

  /* ------------------------------------------------------------------ */
  /* Health & games                                                     */
  /* ------------------------------------------------------------------ */

  app.get("/api/health", async () => ({
    ok: true,
    games: options.registry.listManifests().length,
  }));

  app.get("/api/games", async () => ({
    games: options.registry.listManifests(),
  }));

  /* ------------------------------------------------------------------ */
  /* Rooms                                                              */
  /* ------------------------------------------------------------------ */

  app.post("/api/rooms", async (request) => {
    const limit = rateLimiter.check(`rooms-create:${request.ip}`, ROOM_CREATE_RATE_LIMIT);
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many rooms created. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
    const input = parseBody<Parameters<RoomManager["createRoom"]>[0]>(
      CreateRoomRequestSchema,
      request.body,
    );
    return roomManager.createRoom(input);
  });

  app.get<{ Params: { code: string } }>("/api/rooms/:code", async (request) => {
    const preview = roomManager.getRoomPreview(request.params.code);
    if (!preview) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    return preview;
  });

  app.post<{ Params: { code: string } }>("/api/rooms/:code/join", async (request) => {
    const input = parseBody<Parameters<RoomManager["joinRoom"]>[1]>(
      JoinRoomRequestSchema,
      request.body ?? {},
    );
    return roomManager.joinRoom(request.params.code, input);
  });

  /* ------------------------------------------------------------------ */
  /* Content packs                                                      */
  /* ------------------------------------------------------------------ */

  app.get("/api/packs", async (request) => {
    const query = request.query as Record<string, unknown> | undefined;
    const gameId =
      query && typeof query.gameId === "string" && query.gameId.length > 0
        ? query.gameId
        : undefined;
    return { packs: packService.listPacks(gameId) };
  });

  app.get<{ Params: { id: string } }>("/api/packs/:id", async (request) => {
    const pack = packService.getPack(request.params.id);
    if (!pack) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    return pack;
  });

  app.post("/api/packs", async (request) => {
    const input = parseBody<Parameters<PackService["createPack"]>[0]>(
      CreatePackRequestSchema,
      request.body,
    );
    const token = input.clubProfileToken ?? extractClubToken(request);
    const author = token ? clubService.getProfileByToken(token) : null;
    return packService.createPack(input, author);
  });

  app.put<{ Params: { id: string } }>("/api/packs/:id", async (request) => {
    const input = parseBody<Parameters<PackService["updatePack"]>[1]>(
      UpdatePackRequestSchema,
      request.body,
    );
    const bodyToken = (request.body as { clubProfileToken?: unknown } | undefined)?.clubProfileToken;
    const token =
      extractClubToken(request) ??
      (typeof bodyToken === "string" && bodyToken.trim().length > 0 ? bodyToken.trim() : null);
    const actor = token ? clubService.getProfileByToken(token) : null;
    return packService.updatePack(request.params.id, input, actor);
  });

  app.delete<{ Params: { id: string } }>("/api/packs/:id", async (request) => {
    const token = extractClubToken(request);
    const actor = token ? clubService.getProfileByToken(token) : null;
    packService.deletePack(request.params.id, actor);
    return { ok: true };
  });

  app.post("/api/packs/import", async (request) => {
    const input = parseBody<Parameters<PackService["createPack"]>[0]>(
      ImportPackRequestSchema,
      request.body,
    );
    const token = input.clubProfileToken ?? extractClubToken(request);
    const author = token ? clubService.getProfileByToken(token) : null;
    return packService.createPack(
      {
        gameId: input.gameId,
        title: input.title,
        description: input.description ?? "",
        category: input.category ?? "General",
        items: input.items,
      },
      author,
    );
  });

  /* ------------------------------------------------------------------ */
  /* Club profiles & leaderboard                                        */
  /* ------------------------------------------------------------------ */

  app.post("/api/club/profiles", async (request) => {
    const input = parseBody<Parameters<ClubService["createProfile"]>[0]>(
      CreateClubProfileRequestSchema,
      request.body,
    );
    return clubService.createProfile(input);
  });

  app.post("/api/club/login", async (request) => {
    const input = parseBody<Parameters<ClubService["loginProfile"]>[0]>(
      LoginClubProfileRequestSchema,
      request.body,
    );
    const limit = rateLimiter.check(
      `club-login:${request.ip}:${input.handle.trim().toLowerCase()}`,
      LOGIN_RATE_LIMIT,
    );
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many login attempts. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
    return clubService.loginProfile(input);
  });

  app.get("/api/club/me", async (request) => {
    const token = extractClubToken(request);
    return { profile: clubService.getProfileByToken(token) };
  });

  app.get("/api/club/leaderboard", async () => ({
    leaderboard: clubService.getClubLeaderboard(),
  }));

  app.get<{ Params: { id: string } }>("/api/club/profiles/:id/stats", async (request) => {
    const stats = clubService.getProfileStats(request.params.id);
    if (!stats) {
      throw new HttpError(404, "Club profile not found.", "PROFILE_NOT_FOUND");
    }
    return stats;
  });

  /* ------------------------------------------------------------------ */
  /* Big Screen TV pairing (/tv -> /tv/link/:tvCode)                    */
  /* ------------------------------------------------------------------ */

  app.get<{ Params: { tvCode: string } }>("/api/tv/:tvCode", async (request) => {
    const matchedCode = tvPairingHub.hasWaitingTv(request.params.tvCode);
    if (!matchedCode) {
      throw new HttpError(
        404,
        "No TV is waiting with that code. Check the screen and try again.",
        "TV_NOT_FOUND",
      );
    }
    return { ok: true, tvCode: matchedCode, connected: true };
  });

  app.post<{ Params: { tvCode: string } }>("/api/tv/:tvCode/pair", async (request) => {
    const matchedCode = tvPairingHub.hasWaitingTv(request.params.tvCode);
    if (!matchedCode) {
      throw new HttpError(
        404,
        "No TV is waiting with that code. Make sure /tv is open on the big screen.",
        "TV_NOT_FOUND",
      );
    }
    const input = parseBody<{ roomCode: string }>(PairTvRequestSchema, request.body ?? {});
    const preview = roomManager.getRoomPreview(input.roomCode);
    if (!preview) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    if (preview.status === "closed") {
      throw new HttpError(409, "This room has already closed.", "ROOM_CLOSED");
    }
    const sent = tvPairingHub.sendRoomToTv(matchedCode, {
      roomCode: preview.code,
      roomName: preview.name,
    });
    if (!sent) {
      throw new HttpError(
        404,
        "That TV disconnected right as we sent the room. Refresh /tv and try again.",
        "TV_NOT_FOUND",
      );
    }
    return {
      ok: true,
      tvCode: matchedCode,
      roomCode: preview.code,
      roomName: preview.name,
    };
  });

  app.get<{ Querystring: { code?: string } }>("/ws/tv", { websocket: true }, (socket, request) => {
    const tvSocket = socket as unknown as SocketLike;
    const preferred = typeof request.query.code === "string" ? request.query.code : undefined;
    tvPairingHub.attachTvSocket(tvSocket, preferred);
    socket.on("message", (data: unknown) => {
      tvPairingHub.handleTvMessage(tvSocket, data);
    });
    socket.on("close", () => {
      tvPairingHub.detachTvSocket(tvSocket);
    });
    socket.on("error", () => {
      tvPairingHub.detachTvSocket(tvSocket);
    });
  });

  /* ------------------------------------------------------------------ */
  /* WebSocket endpoint                                                 */
  /* ------------------------------------------------------------------ */

  app.get<{
    Params: { code: string };
    Querystring: { token?: string; mode?: string };
  }>("/ws/rooms/:code", { websocket: true }, (socket, request) => {
    const code = request.params.code;
    const token = typeof request.query.token === "string" ? request.query.token : undefined;
    const mode = typeof request.query.mode === "string" ? request.query.mode : undefined;
    const roomSocket = socket as unknown as SocketLike;

    if (roomManager.isRoomClosed(code)) {
      socket.close(4010, "ROOM_CLOSED");
      return;
    }

    if (mode === "stage") {
      const ok = roomManager.attachStageSocket(code, roomSocket);
      if (!ok) {
        socket.close(4004, "ROOM_NOT_FOUND");
        return;
      }
      const conn: ClientConnection = { kind: "stage", socket: roomSocket };
      socket.on("message", (data: unknown) => {
        roomManager.handleClientMessage(code, conn, data);
      });
      socket.on("close", () => {
        roomManager.detachSocket(code, roomSocket);
      });
      socket.on("error", () => {
        roomManager.detachSocket(code, roomSocket);
      });
      return;
    }

    if (!token) {
      socket.close(4001, "TOKEN_REQUIRED");
      return;
    }
    if (!roomManager.getRoomPreview(code)) {
      socket.close(4004, "ROOM_NOT_FOUND");
      return;
    }
    const participantId = roomManager.attachParticipantSocket(code, token, roomSocket);
    if (!participantId) {
      socket.close(4001, "INVALID_TOKEN");
      return;
    }
    const conn: ClientConnection = { kind: "participant", participantId, socket: roomSocket };
    socket.on("message", (data: unknown) => {
      roomManager.handleClientMessage(code, conn, data);
    });
    socket.on("close", () => {
      roomManager.detachSocket(code, roomSocket);
    });
    socket.on("error", () => {
      roomManager.detachSocket(code, roomSocket);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Static PWA (optional)                                              */
  /* ------------------------------------------------------------------ */

  const staticDir = options.staticDir ? path.resolve(options.staticDir) : null;
  if (staticDir && existsSync(staticDir)) {
    await app.register(fastifyStatic, {
      root: staticDir,
      prefix: "/",
      cacheControl: false,
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        if (
          base === "index.html" ||
          base === "sw.js" ||
          base === "registerSW.js" ||
          base === "manifest.webmanifest"
        ) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "public, max-age=3600");
        }
      },
    });
    app.setNotFoundHandler((request, reply) => {
      const isNonSpa =
        request.url.startsWith("/api") ||
        request.url.startsWith("/ws") ||
        request.url.startsWith("/sounds/") ||
        request.url.startsWith("/assets/");
      if (request.method === "GET" && !isNonSpa) {
        reply.header("Cache-Control", "no-cache, no-store, must-revalidate");
        return reply.sendFile("index.html");
      }
      return reply.code(404).send({ error: "Not found", code: "NOT_FOUND" });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Teardown                                                           */
  /* ------------------------------------------------------------------ */

  app.addHook("onClose", async () => {
    tvPairingHub.shutdown();
    roomManager.shutdown();
    dbHandle.close();
  });

  return {
    app,
    db,
    roomManager,
    packService,
    clubService,
  };
}
