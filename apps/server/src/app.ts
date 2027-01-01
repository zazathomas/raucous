import { randomBytes } from "node:crypto";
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
import Fastify, {
  type FastifyInstance,
  type FastifyRequest,
  type FastifyServerOptions,
} from "fastify";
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

type FastifyTrustProxy = NonNullable<FastifyServerOptions["trustProxy"]>;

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
const LOGIN_IP_RATE_LIMIT: RateLimitRule = { max: 60, windowMs: 5 * 60 * 1000 };
const CLUB_CREATE_RATE_LIMIT: RateLimitRule = { max: 20, windowMs: 5 * 60 * 1000 };
const ROOM_CREATE_RATE_LIMIT: RateLimitRule = { max: 40, windowMs: 60 * 1000 };
const ROOM_JOIN_RATE_LIMIT: RateLimitRule = { max: 60, windowMs: 60 * 1000 };
const ROOM_JOIN_IP_RATE_LIMIT: RateLimitRule = { max: 300, windowMs: 60 * 1000 };
const TV_STATUS_RATE_LIMIT: RateLimitRule = { max: 30, windowMs: 60 * 1000 };
const TV_PAIR_RATE_LIMIT: RateLimitRule = { max: 15, windowMs: 60 * 1000 };
const TV_WS_RATE_LIMIT: RateLimitRule = { max: 20, windowMs: 60 * 1000 };
const ROOM_WS_RATE_LIMIT: RateLimitRule = { max: 40, windowMs: 60 * 1000 };
const ROOM_WS_IP_RATE_LIMIT: RateLimitRule = { max: 240, windowMs: 60 * 1000 };
const ROOM_PREVIEW_RATE_LIMIT: RateLimitRule = { max: 120, windowMs: 60 * 1000 };
const PACK_WRITE_RATE_LIMIT: RateLimitRule = { max: 60, windowMs: 60 * 1000 };
const PACK_READ_RATE_LIMIT: RateLimitRule = { max: 120, windowMs: 60 * 1000 };
const CLUB_READ_RATE_LIMIT: RateLimitRule = { max: 60, windowMs: 60 * 1000 };
export const MAX_RATE_LIMIT_KEYS = 5_000;
const RATE_LIMIT_SWEEP_INTERVAL_MS = 30_000;
const RATE_LIMIT_RULES: readonly RateLimitRule[] = [
  LOGIN_RATE_LIMIT,
  LOGIN_IP_RATE_LIMIT,
  CLUB_CREATE_RATE_LIMIT,
  ROOM_CREATE_RATE_LIMIT,
  ROOM_JOIN_RATE_LIMIT,
  ROOM_JOIN_IP_RATE_LIMIT,
  TV_STATUS_RATE_LIMIT,
  TV_PAIR_RATE_LIMIT,
  TV_WS_RATE_LIMIT,
  ROOM_WS_RATE_LIMIT,
  ROOM_WS_IP_RATE_LIMIT,
  ROOM_PREVIEW_RATE_LIMIT,
  PACK_WRITE_RATE_LIMIT,
  PACK_READ_RATE_LIMIT,
  CLUB_READ_RATE_LIMIT,
];
const MAX_RATE_LIMIT_WINDOW_MS = Math.max(...RATE_LIMIT_RULES.map((rule) => rule.windowMs));

interface RateLimitBucket {
  rule: RateLimitRule;
  hits: number[];
}

/** Zero-dependency bounded sliding-window in-memory rate limiter keyed by arbitrary string. */
export class RateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private lastSweepAt = 0;

  constructor(private readonly enabled: boolean) {}

  /** Drop buckets whose newest hit fell out of every tracked window. */
  private sweepExpired(now: number): void {
    const cutoff = now - MAX_RATE_LIMIT_WINDOW_MS;
    for (const [entryKey, bucket] of this.buckets) {
      const newest = bucket.hits.length > 0 ? (bucket.hits[bucket.hits.length - 1] ?? 0) : 0;
      if (newest <= cutoff) {
        this.buckets.delete(entryKey);
      }
    }
  }

  private isBlocking(bucket: RateLimitBucket, now: number): boolean {
    const windowStart = now - bucket.rule.windowMs;
    let count = 0;
    for (const hit of bucket.hits) {
      if (hit > windowStart) count += 1;
    }
    return count >= bucket.rule.max;
  }

  private prune(bucket: RateLimitBucket, now: number): number[] {
    const windowStart = now - bucket.rule.windowMs;
    const history = bucket.hits;
    let firstKept = 0;
    while (firstKept < history.length && (history[firstKept] ?? 0) <= windowStart) {
      firstKept += 1;
    }
    const recent = firstKept > 0 ? history.slice(firstKept) : history;
    bucket.hits = recent;
    return recent;
  }

  /** Seconds until the soonest-blocked bucket lets a caller through again. */
  private soonestRetryAfterSeconds(now: number): number {
    let soonestMs = Number.POSITIVE_INFINITY;
    for (const bucket of this.buckets.values()) {
      if (!this.isBlocking(bucket, now)) continue;
      const windowStart = now - bucket.rule.windowMs;
      const oldest = bucket.hits.find((hit) => hit > windowStart);
      if (oldest === undefined) continue;
      soonestMs = Math.min(soonestMs, oldest + bucket.rule.windowMs - now);
    }
    if (!Number.isFinite(soonestMs)) return 1;
    return Math.max(1, Math.ceil(soonestMs / 1000));
  }

  /**
   * Guarantee a slot for a brand-new key. Expired buckets are swept first and
   * buckets that are actively blocking a caller are never evicted, so flooding
   * unique keys can never lift an active block. If every slot is pinned by an
   * active blocked bucket we fail closed.
   */
  private admit(key: string, now: number): boolean {
    if (this.buckets.size < MAX_RATE_LIMIT_KEYS) return true;
    this.sweepExpired(now);
    if (this.buckets.size < MAX_RATE_LIMIT_KEYS) return true;
    for (const [entryKey, bucket] of this.buckets) {
      if (entryKey === key) continue;
      if (this.isBlocking(bucket, now)) continue;
      this.buckets.delete(entryKey);
      if (this.buckets.size < MAX_RATE_LIMIT_KEYS) return true;
    }
    return this.buckets.size < MAX_RATE_LIMIT_KEYS;
  }

  check(key: string, rule: RateLimitRule, now: number = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    if (!this.enabled) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (now - this.lastSweepAt >= RATE_LIMIT_SWEEP_INTERVAL_MS) {
      this.lastSweepAt = now;
      this.sweepExpired(now);
    }
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (!this.admit(key, now)) {
        return { allowed: false, retryAfterSeconds: this.soonestRetryAfterSeconds(now) };
      }
      bucket = { rule, hits: [] };
      this.buckets.set(key, bucket);
    } else {
      bucket.rule = rule;
    }
    const recent = this.prune(bucket, now);
    if (recent.length >= rule.max) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/**
 * Resolve Fastify's `trustProxy` setting from `TRUST_PROXY`.
 *
 * Defaults to loopback only so a reverse proxy on the same host reports the
 * real client IP while LAN phones on 192.168.x.x can never spoof
 * `X-Forwarded-For`. `TRUST_PROXY=true` / `false` switches to blanket trust,
 * and any other value (comma-separated CIDRs/subnet names) is passed straight
 * through for deployments behind an ingress controller.
 */
function resolveTrustProxy(): FastifyTrustProxy {
  const raw = process.env.TRUST_PROXY?.trim();
  const value = raw && raw.length > 0 ? raw : "loopback";
  const lowered = value.toLowerCase();
  if (lowered === "true") return true;
  if (lowered === "false") return false;
  return value;
}

/* -------------------------------------------------------------------------- */
/* App factory                                                                */
/* -------------------------------------------------------------------------- */

export async function createApp(options: CreateAppOptions): Promise<CreateAppResult> {
  const optionSecret = options.secret?.trim();
  const envSecret =
    process.env.RAUCOUS_SECRET?.trim() || process.env.GAGGLE_SECRET?.trim();
  const secret =
    optionSecret && optionSecret.length > 0
      ? optionSecret
      : envSecret && envSecret.length > 0
        ? envSecret
        : randomBytes(32).toString("hex");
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

  const enforceRateLimit = (key: string, rule: RateLimitRule, label: string): void => {
    const limit = rateLimiter.check(key, rule);
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many ${label}. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
  };

  const app = Fastify({ logger: options.logger ?? false, trustProxy: resolveTrustProxy() });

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
    enforceRateLimit(`room-preview:${request.ip}`, ROOM_PREVIEW_RATE_LIMIT, "room lookups");
    const preview = roomManager.getRoomPreview(request.params.code);
    if (!preview) {
      throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
    }
    return preview;
  });

  app.post<{ Params: { code: string } }>("/api/rooms/:code/join", async (request) => {
    const normalizedCode = normalizeRoomCode(request.params.code);
    const roomLimit = rateLimiter.check(`room-join:${request.ip}:${normalizedCode}`, ROOM_JOIN_RATE_LIMIT);
    const ipLimit = roomLimit.allowed
      ? rateLimiter.check(`room-join-ip:${request.ip}`, ROOM_JOIN_IP_RATE_LIMIT)
      : roomLimit;
    if (!ipLimit.allowed) {
      throw new HttpError(
        429,
        `Too many join attempts. Try again in ${ipLimit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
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
    enforceRateLimit(`pack-read:${request.ip}`, PACK_READ_RATE_LIMIT, "pack lookups");
    const query = request.query as Record<string, unknown> | undefined;
    const gameId =
      query && typeof query.gameId === "string" && query.gameId.length > 0
        ? query.gameId
        : undefined;
    return { packs: packService.listPacks(gameId) };
  });

  app.get<{ Params: { id: string } }>("/api/packs/:id", async (request) => {
    enforceRateLimit(`pack-read:${request.ip}`, PACK_READ_RATE_LIMIT, "pack lookups");
    const pack = packService.getPack(request.params.id);
    if (!pack) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    return pack;
  });

  app.post("/api/packs", async (request) => {
    enforceRateLimit(`pack-write:${request.ip}`, PACK_WRITE_RATE_LIMIT, "pack changes");
    const input = parseBody<Parameters<PackService["createPack"]>[0]>(
      CreatePackRequestSchema,
      request.body,
    );
    const token = input.clubProfileToken ?? extractClubToken(request);
    const author = token ? clubService.getProfileByToken(token) : null;
    return packService.createPack(input, author);
  });

  app.put<{ Params: { id: string } }>("/api/packs/:id", async (request) => {
    enforceRateLimit(`pack-write:${request.ip}`, PACK_WRITE_RATE_LIMIT, "pack changes");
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
    enforceRateLimit(`pack-write:${request.ip}`, PACK_WRITE_RATE_LIMIT, "pack changes");
    const token = extractClubToken(request);
    const actor = token ? clubService.getProfileByToken(token) : null;
    packService.deletePack(request.params.id, actor);
    return { ok: true };
  });

  app.post("/api/packs/import", async (request) => {
    enforceRateLimit(`pack-write:${request.ip}`, PACK_WRITE_RATE_LIMIT, "pack changes");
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
    const limit = rateLimiter.check(`club-create:${request.ip}`, CLUB_CREATE_RATE_LIMIT);
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many club profiles created. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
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
    // Per-IP ceiling stops a single origin from spraying many handles, while the
    // per-(IP, handle) bucket keeps brute-forcing one handle tightly bounded.
    const ipLimit = rateLimiter.check(`club-login-ip:${request.ip}`, LOGIN_IP_RATE_LIMIT);
    if (!ipLimit.allowed) {
      throw new HttpError(
        429,
        `Too many login attempts. Try again in ${ipLimit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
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

  app.get("/api/club/leaderboard", async (request) => {
    enforceRateLimit(`club-read:${request.ip}`, CLUB_READ_RATE_LIMIT, "club lookups");
    return { leaderboard: clubService.getClubLeaderboard() };
  });

  app.get<{ Params: { id: string } }>("/api/club/profiles/:id/stats", async (request) => {
    enforceRateLimit(`club-read:${request.ip}`, CLUB_READ_RATE_LIMIT, "club lookups");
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
    const limit = rateLimiter.check(`tv-status:${request.ip}`, TV_STATUS_RATE_LIMIT);
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many TV status checks. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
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
    const limit = rateLimiter.check(`tv-pair:${request.ip}`, TV_PAIR_RATE_LIMIT);
    if (!limit.allowed) {
      throw new HttpError(
        429,
        `Too many TV pairing attempts. Try again in ${limit.retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }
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

  app.route<{ Querystring: { code?: string } }>({
    method: "GET",
    url: "/ws/tv",
    preValidation: async (request, reply) => {
      if (request.headers.upgrade?.toLowerCase() !== "websocket") return;
      const limit = rateLimiter.check(`tv-ws:${request.ip}`, TV_WS_RATE_LIMIT);
      if (!limit.allowed) {
        return reply.code(429).send({
          error: `Too many TV connections. Try again in ${limit.retryAfterSeconds}s.`,
          code: "RATE_LIMITED",
        });
      }
    },
    wsHandler: (socket, request) => {
      const tvSocket = socket as unknown as SocketLike;
      const preferred = typeof request.query.code === "string" ? request.query.code : undefined;
      const attached = tvPairingHub.attachTvSocket(tvSocket, preferred);
      if (!attached) return;
      socket.on("message", (data: unknown) => {
        tvPairingHub.handleTvMessage(tvSocket, data);
      });
      socket.on("close", () => {
        tvPairingHub.detachTvSocket(tvSocket);
      });
      socket.on("error", () => {
        tvPairingHub.detachTvSocket(tvSocket);
      });
    },
    handler: async (_request, reply) =>
      reply.code(426).send({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" }),
  });

  /* ------------------------------------------------------------------ */
  /* WebSocket endpoint                                                 */
  /* ------------------------------------------------------------------ */

  app.route<{
    Params: { code: string };
    Querystring: { token?: string; mode?: string };
  }>({
    method: "GET",
    url: "/ws/rooms/:code",
    preValidation: async (request, reply) => {
      if (request.headers.upgrade?.toLowerCase() !== "websocket") {
        return reply
          .code(426)
          .send({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" });
      }
      const normalizedCode = normalizeRoomCode(request.params.code);
      const roomLimit = rateLimiter.check(
        `room-ws:${request.ip}:${normalizedCode}`,
        ROOM_WS_RATE_LIMIT,
      );
      const ipLimit = roomLimit.allowed
        ? rateLimiter.check(`room-ws-ip:${request.ip}`, ROOM_WS_IP_RATE_LIMIT)
        : roomLimit;
      if (!ipLimit.allowed) {
        return reply.code(429).send({
          error: `Too many room connections. Try again in ${ipLimit.retryAfterSeconds}s.`,
          code: "RATE_LIMITED",
        });
      }
    },
    wsHandler: (socket, request) => {
      const code = request.params.code;
      const token = typeof request.query.token === "string" ? request.query.token : undefined;
      const mode = typeof request.query.mode === "string" ? request.query.mode : undefined;
      const roomSocket = socket as unknown as SocketLike;

      if (roomManager.isRoomClosed(code)) {
        socket.close(4010, "ROOM_CLOSED");
        return;
      }

      if (mode === "stage") {
        const attached = roomManager.attachStageSocket(code, roomSocket);
        if (!attached.ok) {
          if (attached.reason === "TOO_MANY_CONNECTIONS") return;
          const closeCode = attached.reason === "ROOM_CLOSED" ? 4010 : 4004;
          socket.close(closeCode, attached.reason);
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
      const attached = roomManager.attachParticipantSocket(code, token, roomSocket);
      if (!attached.ok) {
        if (attached.reason === "TOO_MANY_CONNECTIONS") return;
        const closeCode =
          attached.reason === "ROOM_CLOSED"
            ? 4010
            : attached.reason === "ROOM_NOT_FOUND"
              ? 4004
              : 4001;
        socket.close(closeCode, attached.reason);
        return;
      }
      const participantId = attached.participantId;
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
    },
    handler: async (_request, reply) =>
      reply.code(426).send({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" }),
  });

  /* ------------------------------------------------------------------ */
  /* Static PWA (optional)                                              */
  /* ------------------------------------------------------------------ */

  const staticDir = options.staticDir ? path.resolve(options.staticDir) : null;
  const staticMounted = staticDir !== null && existsSync(staticDir);
  if (staticMounted && staticDir) {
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
  }

  // Always answer unmatched routes with JSON 404. Only hand back the SPA shell
  // (for GET client routes) when a static PWA build is actually mounted.
  app.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split("?")[0] ?? request.url;
    const isNonSpa =
      pathname === "/api" ||
      pathname.startsWith("/api/") ||
      pathname === "/ws" ||
      pathname.startsWith("/ws/") ||
      pathname.startsWith("/sounds/") ||
      pathname.startsWith("/assets/");
    if (staticMounted && request.method === "GET" && !isNonSpa) {
      reply.header("Cache-Control", "no-cache, no-store, must-revalidate");
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ error: "Not found", code: "NOT_FOUND" });
  });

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
