import {
  CreateClubProfileRequestSchema,
  CreatePackRequestSchema,
  CreateRoomRequestSchema,
  generateRoomCode,
  ImportPackRequestSchema,
  isValidRoomCode,
  JoinRoomRequestSchema,
  LoginClubProfileRequestSchema,
  normalizeRoomCode,
  UpdatePackRequestSchema,
} from "@raucous/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z, type ZodTypeAny } from "zod";

import { D1ClubService } from "./club";
import { type Env, getSigningSecret } from "./env";
import { HttpError, isHttpError } from "./errors";
import { D1PackService } from "./packs";
import { getServerRegistry } from "./registry";
import { RoomDO } from "./room-do";
import { TvPairingDO } from "./tv-pairing-do";

export { RoomDO, TvPairingDO };

const PairTvRequestSchema = z.object({
  roomCode: z
    .string()
    .trim()
    .transform((val) => normalizeRoomCode(val))
    .refine((val) => isValidRoomCode(val), "Room code must be 4 to 10 letters or numbers."),
});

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

function extractClubToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  const header = req.headers.get("x-club-token");
  if (header && header.trim().length > 0) return header.trim();
  return null;
}

const MAX_JSON_BODY_BYTES = 1_048_576;

async function readJsonBody(req: Request): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null) {
    const declaredBytes = Number(declared);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_JSON_BODY_BYTES) {
      throw new HttpError(413, "Request body exceeds the 1 MiB limit.", "PAYLOAD_TOO_LARGE");
    }
  }

  if (!req.body) return {};

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        try {
          await reader.cancel();
        } catch {
          /* ignore cancel errors */
        }
        throw new HttpError(413, "Request body exceeds the 1 MiB limit.", "PAYLOAD_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }

  if (totalBytes === 0) return {};
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.", "INVALID_JSON");
  }
}

/* -------------------------------------------------------------------------- */
/* Bounded sliding-window rate limiting                                       */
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
const MAX_RATE_LIMIT_KEYS = 4_000;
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

/** Bounded sliding-window limiter: periodic sweep + bounded eviction keeps memory flat. */
class RateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private lastSweepAt = 0;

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

  check(
    key: string,
    rule: RateLimitRule,
    now: number = Date.now(),
  ): { allowed: boolean; retryAfterSeconds: number } {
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

const rateLimiter = new RateLimiter();

function enforceRateLimit(req: Request, key: string, rule: RateLimitRule, label: string): void {
  const limit = rateLimiter.check(`${key}:${clientIp(req)}`, rule);
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many ${label}. Try again in ${limit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
}

function clientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp && cfIp.trim().length > 0) return cfIp.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}

function roomStub(env: Env, rawCode: string): DurableObjectStub {
  const code = normalizeRoomCode(rawCode);
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

function tvStub(env: Env): DurableObjectStub {
  return env.TV_PAIRING.get(env.TV_PAIRING.idFromName("global"));
}

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", cors({ origin: "*" }));

app.onError((err, c) => {
  if (isHttpError(err)) {
    return c.json({ error: err.message, code: err.code }, err.statusCode as 400);
  }
  console.error("[raucous-worker] unhandled error:", err);
  return c.json(
    { error: err instanceof Error ? err.message : "Internal server error", code: "ERROR" },
    500,
  );
});

/* -------------------------------------------------------------------------- */
/* Health & games                                                             */
/* -------------------------------------------------------------------------- */

app.get("/api/health", (c) => {
  const registry = getServerRegistry();
  return c.json({ ok: true, games: registry.listManifests().length });
});

app.get("/api/games", (c) => {
  const registry = getServerRegistry();
  return c.json({ games: registry.listManifests() });
});

/* -------------------------------------------------------------------------- */
/* Rooms (routed to per-code RoomDO)                                          */
/* -------------------------------------------------------------------------- */

app.post("/api/rooms", async (c) => {
  const limit = rateLimiter.check(`rooms-create:${clientIp(c.req.raw)}`, ROOM_CREATE_RATE_LIMIT);
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many rooms created. Try again in ${limit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof CreateRoomRequestSchema>>(CreateRoomRequestSchema, rawBody);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const profile = input.clubProfileToken
    ? await clubService.getProfileByToken(input.clubProfileToken)
    : null;

  if (input.roomCode) {
    const code = normalizeRoomCode(input.roomCode);
    if (!isValidRoomCode(code)) {
      throw new HttpError(400, "Room code must be 4 to 10 letters or numbers.", "INVALID_ROOM_CODE");
    }
    const stub = roomStub(c.env, code);
    const res = await stub.fetch("https://room/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, input, profile }),
    });
    return new Response(res.body, { status: res.status, headers: res.headers });
  }

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const code = generateRoomCode();
    const stub = roomStub(c.env, code);
    const res = await stub.fetch("https://room/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, input, profile }),
    });
    if (res.status !== 409) {
      return new Response(res.body, { status: res.status, headers: res.headers });
    }
  }
  throw new HttpError(500, "Could not allocate a unique room code.", "ROOM_CODE_EXHAUSTED");
});

app.get("/api/rooms/:code", async (c) => {
  enforceRateLimit(c.req.raw, "room-preview", ROOM_PREVIEW_RATE_LIMIT, "room lookups");
  const code = normalizeRoomCode(c.req.param("code"));
  if (!isValidRoomCode(code)) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  // Cheap D1 pre-check: never instantiate an empty RoomDO for a code that never existed.
  const existing = await c.env.DB.prepare("SELECT 1 FROM rooms WHERE code = ? LIMIT 1")
    .bind(code)
    .first();
  if (!existing) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  const res = await roomStub(c.env, code).fetch("https://room/preview");
  return new Response(res.body, { status: res.status, headers: res.headers });
});

app.post("/api/rooms/:code/join", async (c) => {
  const code = normalizeRoomCode(c.req.param("code"));
  const ip = clientIp(c.req.raw);
  const roomJoinLimit = rateLimiter.check(`room-join:${ip}:${code}`, ROOM_JOIN_RATE_LIMIT);
  const joinLimit = roomJoinLimit.allowed
    ? rateLimiter.check(`room-join-ip:${ip}`, ROOM_JOIN_IP_RATE_LIMIT)
    : roomJoinLimit;
  if (!joinLimit.allowed) {
    throw new HttpError(
      429,
      `Too many join attempts. Try again in ${joinLimit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  if (!isValidRoomCode(code)) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  // Cheap D1 pre-check: bogus join probes must never spin up an empty RoomDO.
  const existing = await c.env.DB.prepare("SELECT 1 FROM rooms WHERE code = ? LIMIT 1")
    .bind(code)
    .first();
  if (!existing) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof JoinRoomRequestSchema>>(JoinRoomRequestSchema, rawBody);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const profile = input.clubProfileToken
    ? await clubService.getProfileByToken(input.clubProfileToken)
    : null;

  const res = await roomStub(c.env, code).fetch("https://room/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input, profile }),
  });
  return new Response(res.body, { status: res.status, headers: res.headers });
});

/* -------------------------------------------------------------------------- */
/* Content packs (61 built-ins in memory + custom packs in D1)                */
/* -------------------------------------------------------------------------- */

app.get("/api/packs", async (c) => {
  enforceRateLimit(c.req.raw, "pack-read", PACK_READ_RATE_LIMIT, "pack lookups");
  const gameId = c.req.query("gameId") || undefined;
  const packService = new D1PackService(c.env.DB);
  return c.json({ packs: await packService.listPacks(gameId) });
});

app.get("/api/packs/:id", async (c) => {
  enforceRateLimit(c.req.raw, "pack-read", PACK_READ_RATE_LIMIT, "pack lookups");
  const packService = new D1PackService(c.env.DB);
  const pack = await packService.getPack(c.req.param("id"));
  if (!pack) throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
  return c.json(pack);
});

app.post("/api/packs", async (c) => {
  enforceRateLimit(c.req.raw, "pack-write", PACK_WRITE_RATE_LIMIT, "pack changes");
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof CreatePackRequestSchema>>(CreatePackRequestSchema, rawBody);
  const token = input.clubProfileToken ?? extractClubToken(c.req.raw);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const author = token ? await clubService.getProfileByToken(token) : null;
  const packService = new D1PackService(c.env.DB);
  return c.json(await packService.createPack(input, author));
});

app.put("/api/packs/:id", async (c) => {
  enforceRateLimit(c.req.raw, "pack-write", PACK_WRITE_RATE_LIMIT, "pack changes");
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof UpdatePackRequestSchema>>(UpdatePackRequestSchema, rawBody);
  const bodyToken = (rawBody as { clubProfileToken?: unknown } | undefined)?.clubProfileToken;
  const token =
    extractClubToken(c.req.raw) ??
    (typeof bodyToken === "string" && bodyToken.trim().length > 0 ? bodyToken.trim() : null);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const actor = token ? await clubService.getProfileByToken(token) : null;
  const packService = new D1PackService(c.env.DB);
  return c.json(await packService.updatePack(c.req.param("id"), input, actor));
});

app.delete("/api/packs/:id", async (c) => {
  enforceRateLimit(c.req.raw, "pack-write", PACK_WRITE_RATE_LIMIT, "pack changes");
  const token = extractClubToken(c.req.raw);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const actor = token ? await clubService.getProfileByToken(token) : null;
  const packService = new D1PackService(c.env.DB);
  await packService.deletePack(c.req.param("id"), actor);
  return c.json({ ok: true });
});

app.post("/api/packs/import", async (c) => {
  enforceRateLimit(c.req.raw, "pack-write", PACK_WRITE_RATE_LIMIT, "pack changes");
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof ImportPackRequestSchema>>(ImportPackRequestSchema, rawBody);
  const token = input.clubProfileToken ?? extractClubToken(c.req.raw);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const author = token ? await clubService.getProfileByToken(token) : null;
  const packService = new D1PackService(c.env.DB);
  return c.json(
    await packService.createPack(
      {
        gameId: input.gameId,
        title: input.title,
        description: input.description ?? "",
        category: input.category ?? "General",
        items: input.items,
      },
      author,
    ),
  );
});

/* -------------------------------------------------------------------------- */
/* Club profiles & all-time leaderboard (D1 + Web Crypto PBKDF2)              */
/* -------------------------------------------------------------------------- */

app.post("/api/club/profiles", async (c) => {
  const createLimit = rateLimiter.check(
    `club-create:${clientIp(c.req.raw)}`,
    CLUB_CREATE_RATE_LIMIT,
  );
  if (!createLimit.allowed) {
    throw new HttpError(
      429,
      `Too many club profiles created. Try again in ${createLimit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof CreateClubProfileRequestSchema>>(
    CreateClubProfileRequestSchema,
    rawBody,
  );
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  return c.json(await clubService.createProfile(input));
});

app.post("/api/club/login", async (c) => {
  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<z.infer<typeof LoginClubProfileRequestSchema>>(
    LoginClubProfileRequestSchema,
    rawBody,
  );
  const ipLimit = rateLimiter.check(`club-login-ip:${clientIp(c.req.raw)}`, LOGIN_IP_RATE_LIMIT);
  if (!ipLimit.allowed) {
    throw new HttpError(
      429,
      `Too many login attempts. Try again in ${ipLimit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const handleLimit = rateLimiter.check(
    `club-login:${clientIp(c.req.raw)}:${input.handle.trim().toLowerCase()}`,
    LOGIN_RATE_LIMIT,
  );
  if (!handleLimit.allowed) {
    throw new HttpError(
      429,
      `Too many login attempts. Try again in ${handleLimit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  return c.json(await clubService.loginProfile(input));
});

app.get("/api/club/me", async (c) => {
  const token = extractClubToken(c.req.raw);
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  return c.json({ profile: await clubService.getProfileByToken(token) });
});

app.get("/api/club/leaderboard", async (c) => {
  enforceRateLimit(c.req.raw, "club-read", CLUB_READ_RATE_LIMIT, "club lookups");
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  return c.json({ leaderboard: await clubService.getClubLeaderboard() });
});

app.get("/api/club/profiles/:id/stats", async (c) => {
  enforceRateLimit(c.req.raw, "club-read", CLUB_READ_RATE_LIMIT, "club lookups");
  const clubService = new D1ClubService(c.env.DB, getSigningSecret(c.env));
  const stats = await clubService.getProfileStats(c.req.param("id"));
  if (!stats) throw new HttpError(404, "Club profile not found.", "PROFILE_NOT_FOUND");
  return c.json(stats);
});

/* -------------------------------------------------------------------------- */
/* Big Screen TV pairing (/tv -> /tv/link/:tvCode)                            */
/* -------------------------------------------------------------------------- */

app.get("/api/tv/:tvCode", async (c) => {
  const limit = rateLimiter.check(`tv-status:${clientIp(c.req.raw)}`, TV_STATUS_RATE_LIMIT);
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many TV status checks. Try again in ${limit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const res = await tvStub(c.env).fetch(`https://tv/status/${encodeURIComponent(c.req.param("tvCode"))}`);
  return new Response(res.body, { status: res.status, headers: res.headers });
});

app.post("/api/tv/:tvCode/pair", async (c) => {
  const limit = rateLimiter.check(`tv-pair:${clientIp(c.req.raw)}`, TV_PAIR_RATE_LIMIT);
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many TV pairing attempts. Try again in ${limit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const tvCode = c.req.param("tvCode");
  const statusRes = await tvStub(c.env).fetch(`https://tv/status/${encodeURIComponent(tvCode)}`);
  if (!statusRes.ok) {
    throw new HttpError(
      404,
      "No TV is waiting with that code. Make sure /tv is open on the big screen.",
      "TV_NOT_FOUND",
    );
  }

  const rawBody = await readJsonBody(c.req.raw);
  const input = parseBody<{ roomCode: string }>(PairTvRequestSchema, rawBody);
  // Cheap D1 pre-check: bogus TV pairing probes must never instantiate an empty RoomDO.
  const existing = await c.env.DB.prepare("SELECT 1 FROM rooms WHERE code = ? LIMIT 1")
    .bind(input.roomCode)
    .first();
  if (!existing) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  const previewRes = await roomStub(c.env, input.roomCode).fetch("https://room/preview");
  if (!previewRes.ok) {
    throw new HttpError(404, "Room not found.", "ROOM_NOT_FOUND");
  }
  const preview = (await previewRes.json()) as { code: string; name: string; status: string };
  if (preview.status === "closed") {
    throw new HttpError(409, "This room has already closed.", "ROOM_CLOSED");
  }

  const pairRes = await tvStub(c.env).fetch(`https://tv/pair/${encodeURIComponent(tvCode)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ roomCode: preview.code, roomName: preview.name }),
  });
  return new Response(pairRes.body, { status: pairRes.status, headers: pairRes.headers });
});

/* -------------------------------------------------------------------------- */
/* WebSockets (/ws/tv & /ws/rooms/:code)                                      */
/* -------------------------------------------------------------------------- */

app.get("/ws/tv", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" }, 426);
  }
  const limit = rateLimiter.check(`tv-ws:${clientIp(c.req.raw)}`, TV_WS_RATE_LIMIT);
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many TV connections. Try again in ${limit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  const url = new URL(c.req.url);
  return tvStub(c.env).fetch(
    new Request(`https://tv/ws/tv${url.search}`, c.req.raw),
  );
});

app.get("/ws/rooms/:code", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" }, 426);
  }
  const code = normalizeRoomCode(c.req.param("code"));
  const ip = clientIp(c.req.raw);
  const roomLimit = rateLimiter.check(`room-ws:${ip}:${code}`, ROOM_WS_RATE_LIMIT);
  const ipLimit = roomLimit.allowed
    ? rateLimiter.check(`room-ws-ip:${ip}`, ROOM_WS_IP_RATE_LIMIT)
    : roomLimit;
  if (!ipLimit.allowed) {
    throw new HttpError(
      429,
      `Too many room connections. Try again in ${ipLimit.retryAfterSeconds}s.`,
      "RATE_LIMITED",
    );
  }
  if (!isValidRoomCode(code)) {
    return c.json({ error: "Invalid room code", code: "INVALID_ROOM_CODE" }, 400);
  }
  // Cheap D1 pre-check: never instantiate an empty RoomDO for a code that never existed.
  const existing = await c.env.DB.prepare("SELECT 1 FROM rooms WHERE code = ? LIMIT 1")
    .bind(code)
    .first();
  if (!existing) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    server.accept();
    try {
      server.close(4004, "ROOM_NOT_FOUND");
    } catch {
      /* ignore */
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  const url = new URL(c.req.url);
  return roomStub(c.env, code).fetch(
    new Request(`https://room/ws${url.search}`, c.req.raw),
  );
});

/* -------------------------------------------------------------------------- */
/* Static PWA fallback (handled at edge by [assets]; fallback if invoked)     */
/* -------------------------------------------------------------------------- */

app.all("*", async (c) => {
  const pathname = new URL(c.req.url).pathname;
  if (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/ws" ||
    pathname.startsWith("/ws/")
  ) {
    return c.json({ error: "Not found", code: "NOT_FOUND" }, 404);
  }
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: "Not found", code: "NOT_FOUND" }, 404);
});

export default app;
