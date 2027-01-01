import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  defineServerGameModule,
  type GameEffect,
  ServerGameRegistry,
  type TransitionResult,
} from "@raucous/game-sdk";
import {
  type ClubLeaderboardEntry,
  type ContentPackFull,
  type CreateRoomResponse,
  type JoinRoomResponse,
  TEAM_PRESETS,
} from "@raucous/shared";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createApp, MAX_RATE_LIMIT_KEYS, RateLimiter } from "../app.js";
import { createDatabase } from "../db/client.js";
import { clubProfiles, gameResults, rooms } from "../db/schema.js";
import { createDefaultServerRegistry, DEFAULT_BUILTIN_PACKS } from "../registry.js";
import { hashPin, verifyPin } from "../services/crypto.js";
import { TvPairingHub } from "../tvPairing.js";

/* -------------------------------------------------------------------------- */
/* Mock game module with a secret field to verify per-viewer projection       */
/* -------------------------------------------------------------------------- */

interface MockConfig {
  secret: string;
  timerMs?: number;
}

interface MockState {
  secret: string;
  roster: Array<{ id: string; nickname: string }>;
  guesses: Record<string, number>;
  round: number;
  timerFired: boolean;
  concluded: boolean;
}

type MockAction = { type: "guess"; value: string } | { type: "finish" };

interface MockView {
  viewerKind: "stage" | "participant";
  viewerId: string | null;
  secret: string | null;
  isModerator: boolean;
  isStage: boolean;
  isPlayingGm: boolean;
  guessesCount: number;
  round: number;
  timerFired: boolean;
  concluded: boolean;
}

const mockSecretModule = defineServerGameModule<MockConfig, MockState, MockAction, MockView>({
  manifest: {
    id: "mock-secret",
    name: "Mock Secret",
    tagline: "Test game with hidden info",
    description: "A tiny game used by server integration tests.",
    icon: "🧪",
    accentColor: "#2F5DA8",
    minPlayers: 2,
    maxPlayers: 8,
    supportsLeaderboard: true,
    supportsTeams: false,
    supportsBigScreen: true,
    supportsPlayingGm: true,
  },
  configSchema: z.object({
    secret: z.string(),
    timerMs: z.number().int().positive().optional(),
  }),
  defaultConfig: { secret: "hidden-secret" },
  actionSchema: z.discriminatedUnion("type", [
    z.object({ type: z.literal("guess"), value: z.string() }),
    z.object({ type: z.literal("finish") }),
  ]),
  createInitialState(ctx, config) {
    const state: MockState = {
      secret: config.secret,
      roster: ctx.participants.map((p) => ({ id: p.id, nickname: p.nickname })),
      guesses: {},
      round: 0,
      timerFired: false,
      concluded: false,
    };
    const effects: GameEffect[] = [];
    if (config.timerMs !== undefined) {
      effects.push({
        type: "schedule_timer",
        timerId: "tick",
        durationMs: config.timerMs,
        label: "Round timer",
      });
      effects.push({ type: "cue_sound", cue: "tick", audience: "all" });
    }
    return { state, effects };
  },
  handleAction(ctx, state, actor, action) {
    if (action.type === "guess") {
      if (state.concluded) return { state, error: "Round already finished" };
      const current = state.guesses[actor.participantId] ?? 0;
      return {
        state: {
          ...state,
          guesses: { ...state.guesses, [actor.participantId]: current + 1 },
        },
      };
    }

    const roster = [...state.roster];
    for (const id of Object.keys(state.guesses)) {
      if (!roster.some((r) => r.id === id)) {
        roster.push({ id, nickname: id });
      }
    }
    const sorted = roster
      .map((r) => ({ participantId: r.id, rawScore: state.guesses[r.id] ?? 0 }))
      .sort((a, b) => b.rawScore - a.rawScore);
    const standings = sorted.map((s, index) => ({ ...s, rank: index + 1 }));
    const effects: GameEffect[] = [
      {
        type: "commit_result",
        result: { gameId: "mock-secret", standings, summary: "Mock game finished" },
      },
    ];
    return { state: { ...state, concluded: true }, effects };
  },
  handleTimer(ctx, state, timerId) {
    if (timerId !== "tick") return { state };
    return { state: { ...state, timerFired: true, round: state.round + 1 } };
  },
  handleParticipantChange(ctx, state, event) {
    if (event.type === "profile_updated") {
      return {
        state: {
          ...state,
          roster: state.roster.map((r) =>
            r.id === event.participant.id ? { ...r, nickname: event.participant.nickname } : r,
          ),
        },
      };
    }
    return { state };
  },
  projectState(state, viewer) {
    const isModerator =
      viewer.kind === "participant" && viewer.isGm && viewer.gmMode === "moderating";
    return {
      viewerKind: viewer.kind,
      viewerId: viewer.kind === "participant" ? viewer.participantId : null,
      secret: isModerator ? state.secret : null,
      isModerator,
      isStage: viewer.kind === "stage",
      isPlayingGm:
        viewer.kind === "participant" && viewer.isGm && viewer.gmMode === "playing",
      guessesCount: Object.values(state.guesses).reduce((sum, n) => sum + n, 0),
      round: state.round,
      timerFired: state.timerFired,
      concluded: state.concluded,
    };
  },
  getLeaderboard(state) {
    const entries = state.roster
      .map((r) => ({ id: r.id, label: r.nickname, score: state.guesses[r.id] ?? 0 }))
      .sort((a, b) => b.score - a.score)
      .map((entry, index) => ({ ...entry, delta: 0, rank: index + 1 }));
    return { title: "Mock Round", unit: "pts", mode: "individual", entries };
  },
  isFinished(state) {
    return state.concluded;
  },
});

/* -------------------------------------------------------------------------- */
/* Mock team game module for room-wide team sync tests                         */
/* -------------------------------------------------------------------------- */

interface MockTeamsConfig {
  teamCount: number;
  teamNames?: string[];
  teamAssignments?: Record<string, string>;
  useRoomTeams?: boolean;
  label?: string;
}

interface MockTeamsState {
  config: MockTeamsConfig;
  roster: Array<{ id: string; nickname: string }>;
  finished: boolean;
}

type MockTeamsAction = { type: "finish" };

const mockTeamsModule = defineServerGameModule<
  MockTeamsConfig,
  MockTeamsState,
  MockTeamsAction,
  { config: MockTeamsConfig }
>({
  manifest: {
    id: "mock-teams",
    name: "Mock Teams",
    tagline: "Team game used to verify room team syncing",
    description: "A tiny team game used by server integration tests.",
    icon: "groups",
    accentColor: "#2D7A5E",
    minPlayers: 2,
    maxPlayers: 16,
    supportsLeaderboard: true,
    supportsTeams: true,
    supportsBigScreen: true,
    supportsPlayingGm: true,
  },
  configSchema: z.object({
    teamCount: z.number().int().min(2).max(4),
    teamNames: z.array(z.string().min(1).max(28)).optional(),
    teamAssignments: z.record(z.string(), z.string()).optional(),
    useRoomTeams: z.boolean().optional(),
    label: z.string().optional(),
  }),
  defaultConfig: { teamCount: 2, label: "default" },
  actionSchema: z.discriminatedUnion("type", [z.object({ type: z.literal("finish") })]),
  createInitialState(ctx, config) {
    return {
      state: {
        config,
        roster: ctx.participants.map((p) => ({ id: p.id, nickname: p.nickname })),
        finished: false,
      },
    };
  },
  handleAction(_ctx, state, _actor, action) {
    if (state.finished) return { state };
    if (action.type === "finish") {
      const standings = state.roster.map((r, index) => ({
        participantId: r.id,
        rawScore: state.roster.length - index,
        rank: index + 1,
      }));
      return {
        state: { ...state, finished: true },
        effects: [
          {
            type: "commit_result",
            result: { gameId: "mock-teams", standings, summary: "Mock teams game finished" },
          },
        ],
      };
    }
    return { state };
  },
  handleTimer(_ctx, state) {
    return { state };
  },
  handleParticipantChange(_ctx, state) {
    return { state };
  },
  projectState(state) {
    return { config: state.config };
  },
  getLeaderboard() {
    return { title: "Mock Teams", unit: "pts", mode: "individual", entries: [] };
  },
  isFinished(state) {
    return state.finished;
  },
});

/* -------------------------------------------------------------------------- */
/* Mock team-mode game using the real "debate" id (Room Teams smart default)  */
/* -------------------------------------------------------------------------- */

interface MockDebateConfig {
  mode: "solo" | "teams";
  useRoomTeams: boolean;
  teamCount: number;
  teamNames?: string[];
  teamAssignments?: Record<string, string>;
}

const mockDebateModule = defineServerGameModule<
  MockDebateConfig,
  { config: MockDebateConfig; finished: boolean },
  { type: "finish" },
  { config: MockDebateConfig }
>({
  manifest: {
    id: "debate",
    name: "Debate",
    tagline: "Mock debate used to verify Room Teams smart defaults",
    description: "A tiny debate stand-in used by server integration tests.",
    icon: "scale",
    accentColor: "#2F5DA8",
    minPlayers: 2,
    maxPlayers: 30,
    supportsLeaderboard: true,
    supportsTeams: true,
    supportsBigScreen: true,
    supportsPlayingGm: true,
    rules: ["Speak", "Vote", "Win"],
  },
  configSchema: z.object({
    mode: z.enum(["solo", "teams"]),
    useRoomTeams: z.boolean(),
    teamCount: z.number().int().min(2).max(4),
    teamNames: z.array(z.string().min(1).max(28)).optional(),
    teamAssignments: z.record(z.string(), z.string()).optional(),
  }),
  defaultConfig: { mode: "solo", useRoomTeams: true, teamCount: 2 },
  actionSchema: z.discriminatedUnion("type", [z.object({ type: z.literal("finish") })]),
  createInitialState(_ctx, config) {
    return { state: { config, finished: false } };
  },
  handleAction(_ctx, state) {
    return { state };
  },
  handleTimer(_ctx, state) {
    return { state };
  },
  handleParticipantChange(_ctx, state) {
    return { state };
  },
  projectState(state) {
    return { config: state.config };
  },
  getLeaderboard() {
    return { title: "Mock Debate", unit: "pts", mode: "individual", entries: [] };
  },
  isFinished(state) {
    return state.finished;
  },
});

/* -------------------------------------------------------------------------- */
/* Builtin content pack fixture                                               */
/* -------------------------------------------------------------------------- */

const BUILTIN_TIMESTAMP = 1_700_000_000_000;

const builtinTriviaPack: ContentPackFull = {
  id: "builtin-trivia-general",
  gameId: "trivia",
  title: "General Knowledge",
  description: "Warm-up trivia questions.",
  category: "General",
  isBuiltin: true,
  itemCount: 2,
  authorProfileId: null,
  authorName: "Raucous",
  createdAt: BUILTIN_TIMESTAMP,
  updatedAt: BUILTIN_TIMESTAMP,
  items: [
    {
      id: "q1",
      type: "multiple_choice",
      prompt: "Which planet is known as the Red Planet?",
      options: ["Venus", "Mars", "Jupiter"],
      correctIndex: 1,
      difficulty: "easy",
      category: "Science",
    },
    {
      id: "q2",
      type: "true_false",
      prompt: "Octopuses have three hearts.",
      correctBool: true,
      difficulty: "medium",
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* Test helpers                                                               */
/* -------------------------------------------------------------------------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyMessage = Record<string, any>;

interface InjectOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  payload?: object;
  headers?: Record<string, string>;
  remoteAddress?: string;
}

async function injectJson<T = AnyMessage>(
  app: FastifyInstance,
  opts: InjectOptions,
): Promise<{ statusCode: number; body: T }> {
  const response = await app.inject({
    method: opts.method,
    url: opts.url,
    payload: opts.payload,
    headers: opts.headers,
    ...(opts.remoteAddress ? { remoteAddress: opts.remoteAddress } : {}),
  });
  return { statusCode: response.statusCode, body: response.json() as T };
}

async function createTestApp(
  overrides: {
    builtinPacks?: ContentPackFull[];
    dbPath?: string;
    disableRateLimit?: boolean;
    gmClaimGraceMs?: number;
    idleRoomEvictMs?: number;
    sweepIntervalMs?: number;
    secret?: string;
  } = {},
) {
  const registry = new ServerGameRegistry();
  registry.register(mockSecretModule);
  registry.register(mockTeamsModule);
  return createApp({
    dbPath: overrides.dbPath ?? ":memory:",
    secret: overrides.secret ?? "test-secret",
    registry,
    builtinPacks: overrides.builtinPacks,
    logger: false,
    disableRateLimit: overrides.disableRateLimit,
    gmClaimGraceMs: overrides.gmClaimGraceMs,
    idleRoomEvictMs: overrides.idleRoomEvictMs,
    sweepIntervalMs: overrides.sweepIntervalMs,
  });
}

async function listen(app: FastifyInstance): Promise<{ httpUrl: string; wsUrl: string }> {
  const httpUrl = await app.listen({ port: 0, host: "127.0.0.1" });
  return { httpUrl, wsUrl: httpUrl.replace(/^http/, "ws") };
}

interface WaitOptions {
  timeoutMs?: number;
  fromIndex?: number;
}

interface Waiter {
  predicate: (msg: AnyMessage) => boolean;
  fromIndex: number;
  resolve: (msg: AnyMessage) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface TestSocket {
  messages: AnyMessage[];
  mark(): number;
  waitFor<T = AnyMessage>(predicate: (msg: AnyMessage) => boolean, options?: WaitOptions): Promise<T>;
  waitForClose(): Promise<number>;
  send(msg: unknown): void;
  close(): void;
}

function connectSocket(url: string): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: AnyMessage[] = [];
    const waiters: Waiter[] = [];
    let opened = false;

    const dispatch = (msg: AnyMessage, index: number): void => {
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const waiter = waiters[i];
        if (!waiter) continue;
        if (index >= waiter.fromIndex && waiter.predicate(msg)) {
          clearTimeout(waiter.timer);
          waiters.splice(i, 1);
          waiter.resolve(msg);
        }
      }
    };

    ws.addEventListener("message", (event) => {
      let msg: AnyMessage;
      try {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        msg = JSON.parse(raw) as AnyMessage;
      } catch {
        return;
      }
      const index = messages.length;
      messages.push(msg);
      dispatch(msg, index);
    });

    ws.addEventListener("error", () => {
      if (!opened) reject(new Error(`WebSocket connection failed: ${url}`));
    });

    let closeCode: number | null = null;
    const closeResolvers: Array<(code: number) => void> = [];
    ws.addEventListener("close", (event) => {
      closeCode = event.code;
      for (const r of closeResolvers.splice(0)) r(event.code);
    });

    ws.addEventListener("open", () => {
      opened = true;
      const socket: TestSocket = {
        messages,
        mark: () => messages.length,
        waitForClose: () =>
          closeCode !== null
            ? Promise.resolve(closeCode)
            : new Promise<number>((res) => closeResolvers.push(res)),
        waitFor: <T = AnyMessage>(predicate: (msg: AnyMessage) => boolean, options: WaitOptions = {}) => {
          const fromIndex = options.fromIndex ?? 0;
          for (let i = fromIndex; i < messages.length; i += 1) {
            const msg = messages[i];
            if (msg && predicate(msg)) {
              return Promise.resolve(msg as T);
            }
          }
          const timeoutMs = options.timeoutMs ?? 5000;
          return new Promise<T>((res, rej) => {
            const waiter: Waiter = {
              predicate,
              fromIndex,
              resolve: (msg) => res(msg as T),
              reject: rej,
              timer: setTimeout(() => {
                const index = waiters.indexOf(waiter);
                if (index >= 0) waiters.splice(index, 1);
                rej(
                  new Error(
                    `Timed out waiting for WebSocket message (received ${messages.length} messages)`,
                  ),
                );
              }, timeoutMs),
            };
            waiters.push(waiter);
          });
        },
        send: (msg: unknown) => {
          ws.send(JSON.stringify(msg));
        },
        close: () => {
          try {
            ws.close();
          } catch {
            // ignore
          }
        },
      };
      resolve(socket);
    });
  });
}

function participantOf(snapshot: AnyMessage, participantId: string): AnyMessage | undefined {
  const participants = snapshot.room?.participants as AnyMessage[] | undefined;
  return participants?.find((p) => p.id === participantId);
}

function closeSockets(...sockets: TestSocket[]): void {
  for (const socket of sockets) socket.close();
}

/* -------------------------------------------------------------------------- */
/* Tests: rooms REST                                                          */
/* -------------------------------------------------------------------------- */

describe("rooms REST", () => {
  it("creates a room, previews it, joins, and reconnects with a device token", async () => {
    const { app } = await createTestApp();
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Friday Table" },
      });
      expect(created.statusCode).toBe(200);
      const room = created.body;
      expect(room.roomCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
      expect(room.deviceToken.length).toBeGreaterThan(16);

      const preview = await injectJson(app, {
        method: "GET",
        url: `/api/rooms/${room.roomCode.toLowerCase()}`,
      });
      expect(preview.statusCode).toBe(200);
      expect(preview.body).toEqual({
        code: room.roomCode,
        name: "Friday Table",
        status: "lobby",
        participantCount: 1,
        activeGameName: null,
      });

      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Grace" },
      });
      expect(joined.statusCode).toBe(200);
      const grace = joined.body;
      expect(grace.reconnected).toBe(false);
      expect(grace.participantId).not.toBe(room.participantId);

      const reconnected = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: {
          deviceToken: grace.deviceToken,
          nickname: "Grace Hopper",
          avatarColor: "sage",
          avatarIcon: "op_spark",
        },
      });
      expect(reconnected.statusCode).toBe(200);
      expect(reconnected.body.reconnected).toBe(true);
      expect(reconnected.body.participantId).toBe(grace.participantId);
      expect(reconnected.body.deviceToken).toBe(grace.deviceToken);

      const previewAfter = await injectJson(app, {
        method: "GET",
        url: `/api/rooms/${room.roomCode}`,
      });
      expect(previewAfter.body.participantCount).toBe(2);

      const missing = await injectJson(app, { method: "GET", url: "/api/rooms/ZZZZ" });
      expect(missing.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("disambiguates duplicate nicknames on join (case-insensitive, within 24 chars)", async () => {
    const { app } = await createTestApp();
    let hostSocket: TestSocket | null = null;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Duplicate Table" },
      });
      expect(created.statusCode).toBe(200);
      const room = created.body;

      const first = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "ada" },
      });
      expect(first.statusCode).toBe(200);
      expect(first.body.reconnected).toBe(false);

      const second = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "ADA" },
      });
      expect(second.statusCode).toBe(200);
      expect(second.body.reconnected).toBe(false);

      const third = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Ada" },
      });
      expect(third.statusCode).toBe(200);

      const longName = "A".repeat(24);
      const longFirst = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: longName },
      });
      expect(longFirst.statusCode).toBe(200);
      const longDup = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: longName },
      });
      expect(longDup.statusCode).toBe(200);

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const snap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      const nicknames = (snap.room.participants as Array<{ nickname: string }>).map(
        (p) => p.nickname,
      );
      expect(nicknames).toEqual([
        "Ada",
        "ada (2)",
        "ADA (3)",
        "Ada (4)",
        "A".repeat(24),
        `${"A".repeat(20)} (2)`,
      ]);
    } finally {
      if (hostSocket) closeSockets(hostSocket);
      await app.close();
    }
  });

  it("supports custom 4-10 character room codes, rejects active duplicates, and validates length", async () => {
    const { app } = await createTestApp();
    try {
      // Custom 10-character alphanumeric code
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: {
          nickname: "Zaza",
          roomName: "Lagos Club Night",
          roomCode: "lagos-2026",
        },
      });
      expect(created.statusCode).toBe(200);
      expect(created.body.roomCode).toBe("LAGOS2026");

      // Preview & join using lowercase custom code
      const preview = await injectJson(app, {
        method: "GET",
        url: "/api/rooms/lagos2026",
      });
      expect(preview.statusCode).toBe(200);
      expect(preview.body.code).toBe("LAGOS2026");

      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms/LAGOS2026/join",
        payload: { nickname: "Tunde" },
      });
      expect(joined.statusCode).toBe(200);
      expect(joined.body.roomCode).toBe("LAGOS2026");

      // Active duplicate is rejected with 409 ROOM_CODE_TAKEN
      const dup = await injectJson(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Maya", roomCode: "LAGOS2026" },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.body.code).toBe("ROOM_CODE_TAKEN");

      // Too short (<4) and too long (>10) are rejected with 400
      const tooShort = await injectJson(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Maya", roomCode: "ABC" },
      });
      expect(tooShort.statusCode).toBe(400);

      const tooLong = await injectJson(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Maya", roomCode: "CLUBNIGHT99" },
      });
      expect(tooLong.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("restores room state and participant tokens from SQLite after a restart", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "raucous-test-"));
    const dbPath = path.join(dir, "raucous.db");
    try {
      const first = await createTestApp({ dbPath });
      let roomCode = "";
      let graceToken = "";
      let graceId = "";
      try {
        const created = await injectJson<CreateRoomResponse>(first.app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Persistent Table" },
        });
        roomCode = created.body.roomCode;
        const joined = await injectJson<JoinRoomResponse>(first.app, {
          method: "POST",
          url: `/api/rooms/${roomCode}/join`,
          payload: { nickname: "Grace" },
        });
        graceToken = joined.body.deviceToken;
        graceId = joined.body.participantId;
      } finally {
        await first.app.close();
      }

      const second = await createTestApp({ dbPath });
      try {
        const preview = await injectJson(second.app, {
          method: "GET",
          url: `/api/rooms/${roomCode}`,
        });
        expect(preview.statusCode).toBe(200);
        expect(preview.body.name).toBe("Persistent Table");
        expect(preview.body.participantCount).toBe(2);
        expect(preview.body.status).toBe("lobby");

        const reconnected = await injectJson<JoinRoomResponse>(second.app, {
          method: "POST",
          url: `/api/rooms/${roomCode}/join`,
          payload: { deviceToken: graceToken },
        });
        expect(reconnected.statusCode).toBe(200);
        expect(reconnected.body.reconnected).toBe(true);
        expect(reconnected.body.participantId).toBe(graceId);
      } finally {
        await second.app.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: Co-GM controls                                                      */
/* -------------------------------------------------------------------------- */

describe("Co-GM controls", () => {
  it("promotes, demotes, and refuses to demote the last remaining GM", async () => {
    const { app } = await createTestApp();
    let gmSocket: TestSocket | undefined;
    let graceSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada" },
      });
      const room = created.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Grace" },
      });
      const grace = joined.body;
      const { wsUrl } = await listen(app);

      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      graceSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(grace.deviceToken)}`,
      );
      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await graceSocket.waitFor((m) => m.type === "room:snapshot");

      // Promote Grace to Co-GM.
      let graceMark = graceSocket.mark();
      gmSocket.send({
        type: "room:set_gm",
        targetParticipantId: grace.participantId,
        isGm: true,
      });
      const promoted = await graceSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, grace.participantId)?.isGm === true,
        { fromIndex: graceMark },
      );
      expect(participantOf(promoted, grace.participantId)?.isGm).toBe(true);

      // Demote Grace back to a regular player.
      graceMark = graceSocket.mark();
      gmSocket.send({
        type: "room:set_gm",
        targetParticipantId: grace.participantId,
        isGm: false,
      });
      const demoted = await graceSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, grace.participantId)?.isGm === false,
        { fromIndex: graceMark },
      );
      expect(participantOf(demoted, grace.participantId)?.isGm).toBe(false);

      // A non-GM cannot promote themselves.
      const graceErrorMark = graceSocket.mark();
      graceSocket.send({
        type: "room:set_gm",
        targetParticipantId: grace.participantId,
        isGm: true,
      });
      const notGmError = await graceSocket.waitFor(
        (m) => m.type === "error" && m.code === "NOT_GM",
        { fromIndex: graceErrorMark },
      );
      expect(notGmError.code).toBe("NOT_GM");

      // The last remaining GM cannot demote themselves.
      const gmErrorMark = gmSocket.mark();
      gmSocket.send({
        type: "room:set_gm",
        targetParticipantId: room.participantId,
        isGm: false,
      });
      const lastGmError = await gmSocket.waitFor(
        (m) => m.type === "error" && m.code === "LAST_GM_REQUIRED",
        { fromIndex: gmErrorMark },
      );
      expect(lastGmError.code).toBe("LAST_GM_REQUIRED");
    } finally {
      if (gmSocket) closeSockets(gmSocket);
      if (graceSocket) closeSockets(graceSocket);
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: GM modes & secret projection                                        */
/* -------------------------------------------------------------------------- */

describe("GM mode and per-viewer projection", () => {
  it("projects secrets differently for player, playing GM, moderating GM, and stage", async () => {
    const { app } = await createTestApp();
    let gmSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    let stageSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada" },
      });
      const room = created.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      const bob = joined.body;
      const { wsUrl } = await listen(app);

      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      stageSocket = await connectSocket(`${wsUrl}/ws/rooms/${room.roomCode}?mode=stage`);
      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await bobSocket.waitFor((m) => m.type === "room:snapshot");
      await stageSocket.waitFor((m) => m.type === "room:snapshot");

      // Stage can ping and is otherwise read-only.
      const stagePingMark = stageSocket.mark();
      stageSocket.send({ type: "ping" });
      const pong = await stageSocket.waitFor((m) => m.type === "pong", {
        fromIndex: stagePingMark,
      });
      expect(typeof pong.serverNow).toBe("number");

      const stageErrMark = stageSocket.mark();
      stageSocket.send({ type: "room:end_game" });
      const stageErr = await stageSocket.waitFor(
        (m) => m.type === "error" && m.code === "STAGE_READ_ONLY",
        { fromIndex: stageErrMark },
      );
      expect(stageErr.code).toBe("STAGE_READ_ONLY");

      // Start the game: Ada is a playing GM, Bob is a player.
      const gmStartMark = gmSocket.mark();
      const bobStartMark = bobSocket.mark();
      const stageStartMark = stageSocket.mark();
      gmSocket.send({
        type: "room:start_game",
        gameId: "mock-secret",
        config: { secret: "top-secret" },
      });

      const gmSnap = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame?.view?.isPlayingGm === true,
        { fromIndex: gmStartMark },
      );
      expect(gmSnap.activeGame.view.secret).toBeNull();
      expect(gmSnap.activeGame.view.isModerator).toBe(false);
      expect(gmSnap.activeGame.view.viewerId).toBe(room.participantId);

      const bobSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame !== null &&
          m.activeGame.view?.viewerId === bob.participantId,
        { fromIndex: bobStartMark },
      );
      expect(bobSnap.activeGame.view.secret).toBeNull();
      expect(bobSnap.activeGame.view.isModerator).toBe(false);
      expect(bobSnap.activeGame.view.isPlayingGm).toBe(false);

      const stageSnap = await stageSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame?.view?.isStage === true,
        { fromIndex: stageStartMark },
      );
      expect(stageSnap.activeGame.view.secret).toBeNull();
      expect(stageSnap.activeGame.view.viewerKind).toBe("stage");
      expect(stageSnap.self).toEqual({ kind: "stage" });

      // Switching Ada to moderating reveals the secret only to her.
      const gmModMark = gmSocket.mark();
      const bobModMark = bobSocket.mark();
      const stageModMark = stageSocket.mark();
      gmSocket.send({ type: "room:set_gm_mode", gmMode: "moderating" });

      const gmModSnap = await gmSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.self?.kind === "participant" &&
          m.self?.gmMode === "moderating" &&
          m.activeGame !== null,
        { fromIndex: gmModMark },
      );
      expect(gmModSnap.activeGame.view.secret).toBe("top-secret");
      expect(gmModSnap.activeGame.view.isModerator).toBe(true);
      expect(gmModSnap.activeGame.view.isPlayingGm).toBe(false);

      const bobModSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          participantOf(m, room.participantId)?.gmMode === "moderating" &&
          m.activeGame !== null,
        { fromIndex: bobModMark },
      );
      expect(bobModSnap.activeGame.view.secret).toBeNull();
      expect(bobModSnap.activeGame.view.isModerator).toBe(false);

      const stageModSnap = await stageSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          participantOf(m, room.participantId)?.gmMode === "moderating" &&
          m.activeGame !== null,
        { fromIndex: stageModMark },
      );
      expect(stageModSnap.activeGame.view.secret).toBeNull();
      expect(stageModSnap.activeGame.view.isStage).toBe(true);

      // Switching back to playing hides the secret again immediately.
      const gmPlayMark = gmSocket.mark();
      gmSocket.send({ type: "room:set_gm_mode", gmMode: "playing" });
      const gmPlaySnap = await gmSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.self?.kind === "participant" &&
          m.self?.gmMode === "playing" &&
          m.activeGame !== null,
        { fromIndex: gmPlayMark },
      );
      expect(gmPlaySnap.activeGame.view.secret).toBeNull();
      expect(gmPlaySnap.activeGame.view.isPlayingGm).toBe(true);
    } finally {
      if (gmSocket) closeSockets(gmSocket);
      if (bobSocket) closeSockets(bobSocket);
      if (stageSocket) closeSockets(stageSocket);
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: full WebSocket round-trip, timers, commit_result, leaderboards      */
/* -------------------------------------------------------------------------- */

describe("gameplay round-trip", () => {
  it("runs a game with timers, actions, commit_result, and club leaderboard updates", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const adaAuth = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: {
          handle: "ada",
          displayName: "Ada Lovelace",
          pin: "1234",
          avatarColor: "cobalt",
          avatarIcon: "op_spark",
        },
      });
      expect(adaAuth.statusCode).toBe(200);
      const adaProfile = adaAuth.body.profile as { id: string; handle: string };
      const adaToken = adaAuth.body.token as string;

      const bobAuth = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: {
          handle: "bob",
          displayName: "Bob Ross",
          pin: "4321",
          avatarColor: "sage",
          avatarIcon: "op_shade",
        },
      });
      expect(bobAuth.statusCode).toBe(200);
      const bobProfile = bobAuth.body.profile as { id: string; handle: string };
      const bobToken = bobAuth.body.token as string;

      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: {
          nickname: "Ada Lovelace",
          roomName: "Game Night",
          clubProfileToken: adaToken,
        },
      });
      const room = created.body;

      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { clubProfileToken: bobToken },
      });
      expect(joined.statusCode).toBe(200);
      expect(joined.body.reconnected).toBe(false);
      const bob = joined.body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      // Start game with a short timer.
      const adaStartMark = adaSocket.mark();
      const bobStartMark = bobSocket.mark();
      adaSocket.send({
        type: "room:start_game",
        gameId: "mock-secret",
        config: { timerMs: 120 },
      });
      const startSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame !== null,
        { fromIndex: adaStartMark },
      );
      expect(startSnap.room.status).toBe("in_game");
      expect(startSnap.activeGame.timers).toHaveLength(1);
      expect(startSnap.activeGame.timers[0].timerId).toBe("tick");
      await bobSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame !== null,
        { fromIndex: bobStartMark },
      );

      // Timer expiration broadcasts a game:update with the timer removed.
      const timerUpdate = await bobSocket.waitFor(
        (m) => m.type === "game:update" && m.view?.timerFired === true,
        { fromIndex: bobStartMark, timeoutMs: 3000 },
      );
      expect(timerUpdate.timers).toEqual([]);
      expect(timerUpdate.view.round).toBe(1);
      expect(timerUpdate.view.secret).toBeNull();
      await adaSocket.waitFor(
        (m) => m.type === "game:update" && m.view?.timerFired === true,
        { fromIndex: adaStartMark, timeoutMs: 3000 },
      );

      // Actions: Bob guesses once, Ada guesses twice.
      const sendGuess = async (actor: TestSocket, actorId: string, expectedCount: number) => {
        const actorMark = actor.mark();
        const observer = actor === adaSocket ? bobSocket : adaSocket;
        const observerMark = observer?.mark() ?? 0;
        actor.send({ type: "game:action", action: { type: "guess", value: "x" } });
        const actorUpdate = await actor.waitFor(
          (m) => m.type === "game:update" && m.view?.guessesCount === expectedCount,
          { fromIndex: actorMark },
        );
        expect(actorUpdate.view.viewerId).toBe(actorId);
        if (observer) {
          await observer.waitFor(
            (m) => m.type === "game:update" && m.view?.guessesCount === expectedCount,
            { fromIndex: observerMark },
          );
        }
        return actorUpdate;
      };

      const bobGuess = await sendGuess(bobSocket, bob.participantId, 1);
      expect(bobGuess.view.secret).toBeNull();
      await sendGuess(adaSocket, room.participantId, 2);
      await sendGuess(adaSocket, room.participantId, 3);

      // Finish: commit_result updates session + club leaderboards via full snapshot.
      const bobFinishMark = bobSocket.mark();
      const adaFinishMark = adaSocket.mark();
      adaSocket.send({ type: "game:action", action: { type: "finish" } });

      const afterFinish = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame !== null &&
          m.room.gameHistoryCount === 1,
        { fromIndex: bobFinishMark },
      );
      expect(afterFinish.activeGame.isFinished).toBe(true);
      expect(afterFinish.activeGame.view.concluded).toBe(true);
      expect(afterFinish.sessionLeaderboard).toHaveLength(2);
      expect(afterFinish.sessionLeaderboard[0]).toMatchObject({
        participantId: room.participantId,
        nickname: "Ada Lovelace",
        sessionPoints: 10,
        gamesPlayed: 1,
        wins: 1,
        lastGameDelta: 10,
        rank: 1,
        clubProfileId: adaProfile.id,
      });
      expect(afterFinish.sessionLeaderboard[1]).toMatchObject({
        participantId: bob.participantId,
        nickname: "Bob Ross",
        sessionPoints: 7,
        gamesPlayed: 1,
        wins: 0,
        lastGameDelta: 7,
        rank: 2,
        clubProfileId: bobProfile.id,
      });

      await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame !== null &&
          m.room.gameHistoryCount === 1,
        { fromIndex: adaFinishMark },
      );

      // A second commit_result in the same game instance is ignored.
      const bobSecondFinishMark = bobSocket.mark();
      adaSocket.send({ type: "game:action", action: { type: "finish" } });
      const afterSecondFinish = await bobSocket.waitFor(
        (m) => m.type === "game:update" && m.view?.concluded === true,
        { fromIndex: bobSecondFinishMark },
      );
      expect(afterSecondFinish.type).toBe("game:update");

      const leaderboard = await injectJson(app, {
        method: "GET",
        url: "/api/club/leaderboard",
      });
      expect(leaderboard.statusCode).toBe(200);
      const entries = leaderboard.body.leaderboard as AnyMessage[];
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({
        profileId: adaProfile.id,
        handle: "ada",
        displayName: "Ada Lovelace",
        gamesPlayed: 1,
        wins: 1,
        podiums: 1,
        sessionCrowns: 1,
        totalSessionPoints: 10,
        winRate: 1,
      });
      expect(entries[0]?.gameBreakdown).toEqual([
        { gameId: "mock-secret", gamesPlayed: 1, wins: 1, podiums: 1, bestScore: 2 },
      ]);
      expect(entries[1]).toMatchObject({
        profileId: bobProfile.id,
        handle: "bob",
        displayName: "Bob Ross",
        gamesPlayed: 1,
        wins: 0,
        podiums: 1,
        sessionCrowns: 0,
        totalSessionPoints: 7,
        winRate: 0,
      });
      expect(entries[1]?.gameBreakdown).toEqual([
        { gameId: "mock-secret", gamesPlayed: 1, wins: 0, podiums: 1, bestScore: 1 },
      ]);

      const adaStats = await injectJson(app, {
        method: "GET",
        url: `/api/club/profiles/${adaProfile.id}/stats`,
      });
      expect(adaStats.statusCode).toBe(200);
      expect(adaStats.body.stats.wins).toBe(1);
      expect(adaStats.body.recentGames).toHaveLength(1);
      expect(adaStats.body.recentGames[0]).toMatchObject({
        gameId: "mock-secret",
        roomName: "Game Night",
        rank: 1,
        rawScore: 2,
        sessionPointsAwarded: 10,
      });

      const bobStats = await injectJson(app, {
        method: "GET",
        url: `/api/club/profiles/${bobProfile.id}/stats`,
      });
      expect(bobStats.body.recentGames[0]).toMatchObject({
        rank: 2,
        rawScore: 1,
        sessionPointsAwarded: 7,
      });

      // Ending the game returns the room to the lobby.
      const endMark = bobSocket.mark();
      adaSocket.send({ type: "room:end_game" });
      const lobbySnap = await bobSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby" && !m.activeGame,
        { fromIndex: endMark },
      );
      expect(lobbySnap.activeGame).toBeNull();
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (bobSocket) closeSockets(bobSocket);
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: club profiles & auth                                                */
/* -------------------------------------------------------------------------- */

describe("club profiles and auth", () => {
  it("creates profiles, rejects duplicates and wrong PINs, logs in, and links to participants", async () => {
    const { app } = await createTestApp();
    let hostSocket: TestSocket | undefined;
    try {
      const created = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: {
          handle: "Ada",
          displayName: "Ada Lovelace",
          pin: "1234",
          avatarColor: "cobalt",
          avatarIcon: "op_spark",
        },
      });
      expect(created.statusCode).toBe(200);
      const profile = created.body.profile as { id: string; handle: string; displayName: string };
      const token = created.body.token as string;
      expect(profile.handle).toBe("ada");
      expect(profile.displayName).toBe("Ada Lovelace");

      const duplicate = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "ADA", displayName: "Impostor", pin: "9999" },
      });
      expect(duplicate.statusCode).toBe(409);

      const wrongPin = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "ada", pin: "0000" },
      });
      expect(wrongPin.statusCode).toBe(401);

      const login = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "ADA", pin: "1234" },
      });
      expect(login.statusCode).toBe(200);
      expect(login.body.profile.id).toBe(profile.id);
      expect(typeof login.body.token).toBe("string");

      const me = await injectJson(app, {
        method: "GET",
        url: "/api/club/me",
        headers: { authorization: `Bearer ${login.body.token as string}` },
      });
      expect(me.statusCode).toBe(200);
      expect(me.body.profile).toMatchObject({ id: profile.id, handle: "ada" });

      const anonymousMe = await injectJson(app, { method: "GET", url: "/api/club/me" });
      expect(anonymousMe.statusCode).toBe(200);
      expect(anonymousMe.body.profile).toBeNull();

      // Join a room using only the club token (nickname falls back to displayName).
      const roomCreated = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Host" },
      });
      const room = roomCreated.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { clubProfileToken: token },
      });
      expect(joined.statusCode).toBe(200);
      const linkedId = joined.body.participantId;

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const initialSnap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      expect(participantOf(initialSnap, linkedId)).toMatchObject({
        nickname: "Ada Lovelace",
        clubProfileId: profile.id,
        clubHandle: "ada",
      });

      // Link, update, then unlink the host's own profile over WebSocket.
      let hostMark = hostSocket.mark();
      hostSocket.send({
        type: "room:update_profile",
        nickname: "Hostess",
        avatarColor: "plum",
        clubProfileToken: token,
      });
      const linkedSnap = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, room.participantId)?.clubHandle === "ada",
        { fromIndex: hostMark },
      );
      expect(participantOf(linkedSnap, room.participantId)).toMatchObject({
        nickname: "Hostess",
        avatarColor: "plum",
        clubProfileId: profile.id,
        clubHandle: "ada",
      });

      hostMark = hostSocket.mark();
      hostSocket.send({ type: "room:update_profile", clubProfileToken: null });
      const unlinkedSnap = await hostSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          participantOf(m, room.participantId)?.clubProfileId === null,
        { fromIndex: hostMark },
      );
      expect(participantOf(unlinkedSnap, room.participantId)?.clubHandle).toBeNull();

      const invalidToken = await injectJson(app, {
        method: "GET",
        url: "/api/club/me",
        headers: { authorization: "Bearer not-a-real-token" },
      });
      expect(invalidToken.body.profile).toBeNull();
    } finally {
      if (hostSocket) closeSockets(hostSocket);
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: content packs                                                       */
/* -------------------------------------------------------------------------- */

describe("content packs", () => {
  it("seeds builtin packs, supports full custom CRUD, and protects builtin packs", async () => {
    const { app, packService } = await createTestApp({ builtinPacks: [builtinTriviaPack] });
    try {
      const list = await injectJson(app, { method: "GET", url: "/api/packs" });
      expect(list.statusCode).toBe(200);
      expect(list.body.packs).toHaveLength(1);
      expect(list.body.packs[0]).toMatchObject({
        id: builtinTriviaPack.id,
        gameId: "trivia",
        isBuiltin: true,
        itemCount: 2,
      });

      const filtered = await injectJson(app, { method: "GET", url: "/api/packs?gameId=charades" });
      expect(filtered.body.packs).toEqual([]);

      const builtinFull = await injectJson(app, {
        method: "GET",
        url: `/api/packs/${builtinTriviaPack.id}`,
      });
      expect(builtinFull.statusCode).toBe(200);
      expect(builtinFull.body.items).toHaveLength(2);

      // Builtin packs cannot be updated or deleted.
      const updateBuiltin = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${builtinTriviaPack.id}`,
        payload: { title: "Hacked" },
      });
      expect(updateBuiltin.statusCode).toBe(403);
      const deleteBuiltin = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${builtinTriviaPack.id}`,
      });
      expect(deleteBuiltin.statusCode).toBe(403);

      // Create a custom trivia pack; missing item ids are generated and defaults applied.
      const created = await injectJson(app, {
        method: "POST",
        url: "/api/packs",
        payload: {
          gameId: "trivia",
          title: "Custom Trivia",
          description: "Written at the table",
          category: "Custom",
          items: [
            { type: "true_false", prompt: "The sky is blue.", correctBool: true },
            {
              id: "custom-q2",
              type: "open_text",
              prompt: "Name a primary color.",
              acceptedAnswers: ["red", "blue", "yellow"],
            },
          ],
        },
      });
      expect(created.statusCode).toBe(200);
      const customPack = created.body as AnyMessage;
      expect(customPack.isBuiltin).toBe(false);
      expect(customPack.itemCount).toBe(2);
      expect(typeof customPack.items[0].id).toBe("string");
      expect(customPack.items[0].id.length).toBeGreaterThan(0);
      expect(customPack.items[0].difficulty).toBe("medium");
      expect(customPack.items[1].id).toBe("custom-q2");

      // Update the custom pack.
      const updated = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${customPack.id as string}`,
        payload: {
          title: "Custom Trivia v2",
          description: "Edited",
          items: [
            { id: "only-q", type: "true_false", prompt: "Updated statement.", correctBool: false },
          ],
        },
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.body.title).toBe("Custom Trivia v2");
      expect(updated.body.itemCount).toBe(1);
      expect(updated.body.items[0].id).toBe("only-q");

      // Invalid items are rejected.
      const invalid = await injectJson(app, {
        method: "POST",
        url: "/api/packs",
        payload: {
          gameId: "charades",
          title: "Bad Charades",
          description: "",
          category: "General",
          items: [{ text: "Missing category" }],
        },
      });
      expect(invalid.statusCode).toBe(400);

      // Valid charades pack via import.
      const imported = await injectJson(app, {
        method: "POST",
        url: "/api/packs/import",
        payload: {
          gameId: "charades",
          title: "Imported Charades",
          items: [{ text: "Elephant", category: "Animals" }],
        },
      });
      expect(imported.statusCode).toBe(200);
      expect(imported.body.gameId).toBe("charades");
      expect(imported.body.items[0].id).toBeTruthy();
      expect(imported.body.description).toBe("");
      expect(imported.body.category).toBe("General");

      // Re-seeding refreshes builtin content without touching custom packs.
      packService.seedBuiltinPacks([
        {
          ...builtinTriviaPack,
          title: "General Knowledge v2",
          items: [builtinTriviaPack.items[0]!, builtinTriviaPack.items[1]!, {
            id: "q3",
            type: "open_text",
            prompt: "Name a gas.",
            acceptedAnswers: ["oxygen"],
            difficulty: "hard",
          }],
        },
      ]);
      const refreshed = await injectJson(app, {
        method: "GET",
        url: `/api/packs/${builtinTriviaPack.id}`,
      });
      expect(refreshed.body.title).toBe("General Knowledge v2");
      expect(refreshed.body.itemCount).toBe(3);
      expect(refreshed.body.isBuiltin).toBe(true);

      const customStillThere = await injectJson(app, {
        method: "GET",
        url: `/api/packs/${customPack.id as string}`,
      });
      expect(customStillThere.statusCode).toBe(200);
      expect(customStillThere.body.title).toBe("Custom Trivia v2");

      // Delete the custom pack.
      const removed = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${customPack.id as string}`,
      });
      expect(removed.statusCode).toBe(200);
      const missing = await injectJson(app, {
        method: "GET",
        url: `/api/packs/${customPack.id as string}`,
      });
      expect(missing.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("protects profile-owned packs while keeping guest packs editable", async () => {
    const { app } = await createTestApp();
    try {
      const ada = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "packada", displayName: "Ada", pin: "1234" },
      });
      const bob = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "packbob", displayName: "Bob", pin: "5678" },
      });
      expect(ada.statusCode).toBe(200);
      expect(bob.statusCode).toBe(200);
      const adaToken = ada.body.token as string;
      const bobToken = bob.body.token as string;

      const owned = await injectJson(app, {
        method: "POST",
        url: "/api/packs",
        payload: {
          gameId: "trivia",
          title: "Ada's Pack",
          description: "Owned by Ada",
          category: "Custom",
          clubProfileToken: adaToken,
          items: [{ id: "q1", type: "true_false", prompt: "Owned?", correctBool: true }],
        },
      });
      expect(owned.statusCode).toBe(200);
      expect(owned.body.authorProfileId).toBe(ada.body.profile.id);
      const packId = owned.body.id as string;

      // Unauthenticated edit/delete is rejected.
      const anonPut = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${packId}`,
        payload: { title: "Hijacked" },
      });
      expect(anonPut.statusCode).toBe(403);
      expect(anonPut.body.code).toBe("FORBIDDEN");
      const anonDelete = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${packId}`,
      });
      expect(anonDelete.statusCode).toBe(403);

      // Another signed-in profile cannot edit or delete it either.
      const bobPut = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${packId}`,
        payload: { title: "Bob's now" },
        headers: { authorization: `Bearer ${bobToken}` },
      });
      expect(bobPut.statusCode).toBe(403);
      const bobDelete = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${packId}`,
        headers: { "x-club-token": bobToken },
      });
      expect(bobDelete.statusCode).toBe(403);

      // The owner succeeds with a Bearer token (or the PUT body token).
      const ownerPut = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${packId}`,
        payload: { title: "Ada's Pack v2" },
        headers: { authorization: `Bearer ${adaToken}` },
      });
      expect(ownerPut.statusCode).toBe(200);
      expect(ownerPut.body.title).toBe("Ada's Pack v2");

      const ownerBodyPut = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${packId}`,
        payload: { title: "Ada's Pack v3", clubProfileToken: adaToken },
      });
      expect(ownerBodyPut.statusCode).toBe(200);
      expect(ownerBodyPut.body.title).toBe("Ada's Pack v3");

      const ownerDelete = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${packId}`,
        headers: { authorization: `Bearer ${adaToken}` },
      });
      expect(ownerDelete.statusCode).toBe(200);

      // Query-string tokens are no longer accepted on /api/club/me.
      const queryMe = await injectJson(app, {
        method: "GET",
        url: `/api/club/me?token=${encodeURIComponent(adaToken)}`,
      });
      expect(queryMe.body.profile).toBeNull();

      // Guest-created packs stay editable and deletable without a profile.
      const guestPack = await injectJson(app, {
        method: "POST",
        url: "/api/packs",
        payload: {
          gameId: "trivia",
          title: "Guest Pack",
          description: "",
          category: "General",
          items: [{ id: "g1", type: "true_false", prompt: "Guest?", correctBool: true }],
        },
      });
      expect(guestPack.statusCode).toBe(200);
      const guestId = guestPack.body.id as string;
      const guestPut = await injectJson(app, {
        method: "PUT",
        url: `/api/packs/${guestId}`,
        payload: { title: "Guest Pack v2" },
      });
      expect(guestPut.statusCode).toBe(200);
      const guestDelete = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${guestId}`,
      });
      expect(guestDelete.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: Big Screen TV pairing (/tv)                                         */
/* -------------------------------------------------------------------------- */

describe("Big Screen TV pairing (/tv)", () => {
  it("registers a waiting TV over WebSocket and beams a room to it", async () => {
    const { app } = await createTestApp();
    let tvSocket: TestSocket | null = null;
    try {
      const address = await app.listen({ port: 0, host: "127.0.0.1" });
      const wsBase = address.replace(/^http/, "ws");

      // Create a room to beam onto the TV.
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Zaza", roomName: "Lagos Friday Club" },
      });
      expect(created.statusCode).toBe(200);
      const roomCode = created.body.roomCode;

      // TV opens /ws/tv and gets a 4-character pairing code.
      tvSocket = await connectSocket(`${wsBase}/ws/tv`);
      const ready = await tvSocket.waitFor((m) => m.type === "tv:ready");
      const tvCode = String(ready.tvCode);
      expect(tvCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);

      // Heartbeat ping/pong keeps waiting TVs alive.
      const pingMark = tvSocket.mark();
      tvSocket.send({ type: "ping" });
      const pong = await tvSocket.waitFor((m) => m.type === "pong", { fromIndex: pingMark });
      expect(typeof pong.serverNow).toBe("number");

      // Phone checks TV status.
      const statusOk = await injectJson(app, {
        method: "GET",
        url: `/api/tv/${tvCode.toLowerCase()}`,
      });
      expect(statusOk.statusCode).toBe(200);
      expect(statusOk.body).toEqual({ ok: true, tvCode, connected: true });

      const statusMissing = await injectJson(app, {
        method: "GET",
        url: "/api/tv/ZZZZ",
      });
      expect(statusMissing.statusCode).toBe(404);

      // Pairing with a non-existent room fails cleanly.
      const badRoom = await injectJson(app, {
        method: "POST",
        url: `/api/tv/${tvCode}/pair`,
        payload: { roomCode: "ZZZZ" },
      });
      expect(badRoom.statusCode).toBe(404);
      expect(badRoom.body.code).toBe("ROOM_NOT_FOUND");

      // Pairing with the live room immediately beams `tv:open_room` to the waiting TV.
      const openMark = tvSocket.mark();
      const paired = await injectJson(app, {
        method: "POST",
        url: `/api/tv/${tvCode}/pair`,
        payload: { roomCode: roomCode.toLowerCase() },
      });
      expect(paired.statusCode).toBe(200);
      expect(paired.body).toEqual({
        ok: true,
        tvCode,
        roomCode,
        roomName: "Lagos Friday Club",
      });

      const openMsg = await tvSocket.waitFor((m) => m.type === "tv:open_room", {
        fromIndex: openMark,
      });
      expect(openMsg.roomCode).toBe(roomCode);
      expect(openMsg.roomName).toBe("Lagos Friday Club");

      // Disconnecting the TV frees the pairing code.
      tvSocket.close();
      tvSocket = null;
      await new Promise((r) => setTimeout(r, 80));

      const afterClose = await injectJson(app, {
        method: "GET",
        url: `/api/tv/${tvCode}`,
      });
      expect(afterClose.statusCode).toBe(404);
    } finally {
      if (tvSocket) closeSockets(tvSocket);
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: room-wide persistent teams                                          */
/* -------------------------------------------------------------------------- */

describe("Room-wide persistent teams", () => {
  it("enables, renames, shuffles, manually reassigns, and auto-balances participants while excluding moderating GMs", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Teams Table" },
      });
      const room = created.body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;
      const cy = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Cy" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const initialSnap = await adaSocket.waitFor((m) => m.type === "room:snapshot");
      expect(initialSnap.room.roomTeams.enabled).toBe(false);
      expect(initialSnap.room.roomTeams.teamCount).toBe(2);
      expect(initialSnap.room.roomTeams.teams).toHaveLength(2);
      expect(initialSnap.room.roomTeams.teams[0].name).toBe(TEAM_PRESETS[0].name);
      expect(initialSnap.room.roomTeams.teams[0].color).toBe(TEAM_PRESETS[0].colorId);
      expect(initialSnap.sessionTeamLeaderboard).toBeUndefined();

      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await bobSocket.waitFor((m) => m.type === "room:snapshot");
      const nonGmMark = bobSocket.mark();
      bobSocket.send({ type: "room:update_teams", enabled: true });
      const nonGmError = await bobSocket.waitFor(
        (m) => m.type === "error" && m.code === "NOT_GM",
        { fromIndex: nonGmMark },
      );
      expect(nonGmError.code).toBe("NOT_GM");

      // Enable and rename teams.
      let mark = adaSocket.mark();
      adaSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Red Rockets", "Blue Comets"],
      });
      const enabledSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.enabled === true &&
          m.room.roomTeams.teams[0]?.name === "Red Rockets",
        { fromIndex: mark },
      );
      expect(enabledSnap.room.roomTeams.teamCount).toBe(2);
      expect(enabledSnap.room.roomTeams.teams.map((t: AnyMessage) => t.name)).toEqual([
        "Red Rockets",
        "Blue Comets",
      ]);
      const enabledIds = enabledSnap.room.roomTeams.teams.flatMap(
        (t: AnyMessage) => t.memberIds as string[],
      );
      expect(enabledIds).toHaveLength(3);
      expect([...enabledIds].sort()).toEqual(
        [room.participantId, bob.participantId, cy.participantId].sort(),
      );
      const enabledSizes = enabledSnap.room.roomTeams.teams.map(
        (t: AnyMessage) => (t.memberIds as string[]).length,
      );
      expect(Math.max(...enabledSizes) - Math.min(...enabledSizes)).toBeLessThanOrEqual(1);
      expect(enabledSnap.sessionTeamLeaderboard).toHaveLength(2);

      // Shuffle competing participants evenly across teams.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_teams", shuffle: true });
      const shuffledSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.roomTeams.enabled === true,
        { fromIndex: mark },
      );
      const shuffledTeams = shuffledSnap.room.roomTeams.teams as AnyMessage[];
      expect(shuffledTeams.map((t) => t.name)).toEqual(["Red Rockets", "Blue Comets"]);
      const shuffledIds = shuffledTeams.flatMap((t) => t.memberIds as string[]);
      expect(shuffledIds).toHaveLength(3);
      expect([...shuffledIds].sort()).toEqual(
        [room.participantId, bob.participantId, cy.participantId].sort(),
      );
      const shuffledSizes = shuffledTeams.map((t) => (t.memberIds as string[]).length);
      expect(Math.max(...shuffledSizes) - Math.min(...shuffledSizes)).toBeLessThanOrEqual(1);

      // Manual reassignment moves Ada to the other team while keeping explicit assignments.
      const currentAdaTeam = shuffledTeams.find((t) =>
        (t.memberIds as string[]).includes(room.participantId),
      )?.id as string;
      const targetTeamId =
        currentAdaTeam === TEAM_PRESETS[0].id ? TEAM_PRESETS[1].id : TEAM_PRESETS[0].id;
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:update_teams",
        assignments: { [room.participantId]: targetTeamId },
      });
      const reassignedSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.teams.some(
            (t: AnyMessage) =>
              t.id === targetTeamId && (t.memberIds as string[]).includes(room.participantId),
          ),
        { fromIndex: mark },
      );
      const reassignedTeams = reassignedSnap.room.roomTeams.teams as AnyMessage[];
      const targetTeam = reassignedTeams.find((t) => t.id === targetTeamId);
      expect((targetTeam?.memberIds as string[]).includes(room.participantId)).toBe(true);
      const otherTeam = reassignedTeams.find((t) => t.id !== targetTeamId);
      expect((otherTeam?.memberIds as string[]).includes(room.participantId)).toBe(false);

      // A late joiner is auto-balanced onto whichever team currently has the fewest members.
      const preJoinMinSize = Math.min(
        ...reassignedTeams.map((t) => (t.memberIds as string[]).length),
      );
      const minTeamIds = reassignedTeams
        .filter((t) => (t.memberIds as string[]).length === preJoinMinSize)
        .map((t) => t.id as string);
      mark = adaSocket.mark();
      const dara = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Dara" },
        })
      ).body;
      const lateSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.participants.length === 4,
        { fromIndex: mark },
      );
      const lateTeams = lateSnap.room.roomTeams.teams as AnyMessage[];
      const lateIds = lateTeams.flatMap((t) => t.memberIds as string[]);
      expect(lateIds).toHaveLength(4);
      expect([...lateIds].sort()).toEqual(
        [room.participantId, bob.participantId, cy.participantId, dara.participantId].sort(),
      );
      const daraTeam = lateTeams.find((t) =>
        (t.memberIds as string[]).includes(dara.participantId),
      );
      expect(minTeamIds).toContain(daraTeam?.id);

      // Switching the GM to moderating removes her from teams entirely.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      const moderatingSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.self?.gmMode === "moderating",
        { fromIndex: mark },
      );
      const moderatingIds = moderatingSnap.room.roomTeams.teams.flatMap(
        (t: AnyMessage) => t.memberIds as string[],
      );
      expect(moderatingIds).not.toContain(room.participantId);
      expect(moderatingIds).toHaveLength(3);
      expect(new Set(moderatingIds).size).toBe(3);

      // Switching back to playing re-places the GM automatically.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:set_gm_mode", gmMode: "playing" });
      const playingSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.self?.gmMode === "playing",
        { fromIndex: mark },
      );
      const playingIds = playingSnap.room.roomTeams.teams.flatMap(
        (t: AnyMessage) => t.memberIds as string[],
      );
      expect(playingIds).toHaveLength(4);
      expect(playingIds).toContain(room.participantId);

      // Disabling room teams removes the session team leaderboard.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_teams", enabled: false });
      const disabledSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.roomTeams.enabled === false,
        { fromIndex: mark },
      );
      expect(disabledSnap.sessionTeamLeaderboard).toBeUndefined();
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (bobSocket) closeSockets(bobSocket);
      await app.close();
    }
  }, 15_000);

  it("persists room team configuration and assignments in SQLite across a restart", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "raucous-teams-test-"));
    const dbPath = path.join(dir, "raucous.db");
    try {
      let roomCode = "";
      let adaToken = "";
      let bobId = "";
      let cyId = "";

      const first = await createTestApp({ dbPath });
      let adaSocket: TestSocket | undefined;
      try {
        const created = await injectJson<CreateRoomResponse>(first.app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Persistent Teams" },
        });
        roomCode = created.body.roomCode;
        adaToken = created.body.deviceToken;
        const bob = (
          await injectJson<JoinRoomResponse>(first.app, {
            method: "POST",
            url: `/api/rooms/${roomCode}/join`,
            payload: { nickname: "Bob" },
          })
        ).body;
        bobId = bob.participantId;
        const cy = (
          await injectJson<JoinRoomResponse>(first.app, {
            method: "POST",
            url: `/api/rooms/${roomCode}/join`,
            payload: { nickname: "Cy" },
          })
        ).body;
        cyId = cy.participantId;

        const { wsUrl } = await listen(first.app);
        adaSocket = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(adaToken)}`,
        );
        await adaSocket.waitFor((m) => m.type === "room:snapshot");
        const mark = adaSocket.mark();
        adaSocket.send({
          type: "room:update_teams",
          enabled: true,
          teamCount: 3,
          teamNames: ["Alpha", "Beta", "Gamma"],
          assignments: { [bobId]: "cobalt-ravens" },
        });
        const savedSnap = await adaSocket.waitFor(
          (m) =>
            m.type === "room:snapshot" &&
            m.room.roomTeams.enabled === true &&
            m.room.roomTeams.teamCount === 3,
          { fromIndex: mark },
        );
        expect(
          savedSnap.room.roomTeams.teams.find((t: AnyMessage) => t.id === "cobalt-ravens")
            ?.memberIds,
        ).toEqual([bobId]);
      } finally {
        if (adaSocket) closeSockets(adaSocket);
        await first.app.close();
      }

      const second = await createTestApp({ dbPath });
      let restoredSocket: TestSocket | undefined;
      try {
        const { wsUrl } = await listen(second.app);
        restoredSocket = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(adaToken)}`,
        );
        const restoredSnap = await restoredSocket.waitFor((m) => m.type === "room:snapshot");
        expect(restoredSnap.room.roomTeams.enabled).toBe(true);
        expect(restoredSnap.room.roomTeams.teamCount).toBe(3);
        expect(restoredSnap.room.roomTeams.teams.map((t: AnyMessage) => t.name)).toEqual([
          "Alpha",
          "Beta",
          "Gamma",
        ]);
        const restoredTeams = restoredSnap.room.roomTeams.teams as AnyMessage[];
        expect(restoredTeams).toHaveLength(3);
        expect(
          restoredTeams.find((t) => t.id === "cobalt-ravens")?.memberIds,
        ).toEqual([bobId]);
        const restoredIds = restoredTeams.flatMap((t) => t.memberIds as string[]);
        expect(restoredIds).toHaveLength(3);
        expect(restoredIds).toContain(cyId);
        expect(restoredIds).toContain(restoredSnap.self.participantId);
        expect(restoredSnap.sessionTeamLeaderboard).toHaveLength(3);
      } finally {
        if (restoredSocket) closeSockets(restoredSocket);
        await second.app.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 15_000);

  it("syncs room teams into team games unless the game config sets useRoomTeams false", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Team Sync" },
      });
      const room = created.body;
      await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Cy" },
      });

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      await adaSocket.waitFor((m) => m.type === "room:snapshot");

      let mark = adaSocket.mark();
      adaSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Team One", "Team Two"],
      });
      const teamsSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.enabled === true &&
          m.room.roomTeams.teams[0]?.name === "Team One",
        { fromIndex: mark },
      );
      const expectedAssignments: Record<string, string> = {};
      for (const team of teamsSnap.room.roomTeams.teams as AnyMessage[]) {
        for (const id of team.memberIds as string[]) {
          expectedAssignments[id] = team.id as string;
        }
      }

      // Room teams are injected into a team-supporting game config.
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:start_game",
        gameId: "mock-teams",
        config: { label: "custom" },
      });
      const syncedSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame?.gameId === "mock-teams" &&
          m.activeGame?.view?.config?.label === "custom",
        { fromIndex: mark },
      );
      expect(syncedSnap.activeGame.view.config.teamCount).toBe(2);
      expect(syncedSnap.activeGame.view.config.teamNames).toEqual(["Team One", "Team Two"]);
      expect(syncedSnap.activeGame.view.config.teamAssignments).toEqual(expectedAssignments);

      // useRoomTeams: false keeps the game's own per-game team configuration.
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:start_game",
        gameId: "mock-teams",
        config: {
          label: "override",
          useRoomTeams: false,
          teamCount: 3,
          teamNames: ["Custom A", "Custom B", "Custom C"],
          teamAssignments: { [room.participantId]: "cobalt-ravens" },
        },
      });
      const overrideSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame?.gameId === "mock-teams" &&
          m.activeGame?.view?.config?.label === "override",
        { fromIndex: mark },
      );
      expect(overrideSnap.activeGame.view.config.useRoomTeams).toBe(false);
      expect(overrideSnap.activeGame.view.config.teamCount).toBe(3);
      expect(overrideSnap.activeGame.view.config.teamNames).toEqual([
        "Custom A",
        "Custom B",
        "Custom C",
      ]);
      expect(overrideSnap.activeGame.view.config.teamAssignments).toEqual({
        [room.participantId]: "cobalt-ravens",
      });

      // Games that do not support teams are never touched.
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:start_game",
        gameId: "mock-secret",
        config: { secret: "plain" },
      });
      const nonTeamSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame?.gameId === "mock-secret",
        { fromIndex: mark },
      );
      expect(nonTeamSnap.room.selectedGameConfig).toEqual({ secret: "plain" });
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      await app.close();
    }
  }, 15_000);


  it("keeps remaining players on their original room teams when a GM switches to moderating mid-game", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Frozen Teams" },
      });
      const room = created.body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;
      const cy = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Cy" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      await adaSocket.waitFor((m) => m.type === "room:snapshot");

      // Enable Room Teams without any manual shuffle or assignment: teams are
      // auto-balanced on the fly until a game starts.
      let mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_teams", enabled: true, teamCount: 2 });
      const teamsSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.enabled === true &&
          m.room.roomTeams.teams.length === 2,
        { fromIndex: mark },
      );
      const mapTeams = (snap: AnyMessage): Record<string, string> => {
        const result: Record<string, string> = {};
        for (const team of snap.room.roomTeams.teams as AnyMessage[]) {
          for (const id of team.memberIds as string[]) {
            result[id as string] = team.id as string;
          }
        }
        return result;
      };
      const beforeStart = mapTeams(teamsSnap);
      expect(beforeStart[room.participantId]).toBeTruthy();
      expect(beforeStart[bob.participantId]).toBeTruthy();
      expect(beforeStart[cy.participantId]).toBeTruthy();

      // Starting the game snapshots the auto-balanced placements explicitly.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:start_game", gameId: "mock-teams", config: { label: "frozen" } });
      const startedSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.activeGame?.gameId === "mock-teams" &&
          m.activeGame?.view?.config?.label === "frozen",
        { fromIndex: mark },
      );
      const afterStart = mapTeams(startedSnap);
      expect(afterStart).toEqual(beforeStart);

      // Mid-game, the Playing GM switches to Moderating. Without the snapshot,
      // re-balancing the remaining players would swap Bob and Cy between teams.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      const moderatingSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.self?.gmMode === "moderating" &&
          m.activeGame?.gameId === "mock-teams",
        { fromIndex: mark },
      );
      const afterSwitch = mapTeams(moderatingSnap);
      expect(afterSwitch[room.participantId]).toBeUndefined();
      expect(afterSwitch[bob.participantId]).toBe(beforeStart[bob.participantId]);
      expect(afterSwitch[cy.participantId]).toBe(beforeStart[cy.participantId]);

      // Switching back to Playing returns the GM to her frozen squad too.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:set_gm_mode", gmMode: "playing" });
      const playingSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.self?.gmMode === "playing",
        { fromIndex: mark },
      );
      expect(mapTeams(playingSnap)).toEqual(beforeStart);
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      await app.close();
    }
  }, 15_000);

  it("updates sessionTeamLeaderboard after a game commits", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let cySocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Team Standings" },
      });
      const room = created.body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;
      const cy = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Cy" },
        })
      ).body;
      const di = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Di" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      cySocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(cy.deviceToken)}`,
      );
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      await cySocket.waitFor((m) => m.type === "room:snapshot");

      let mark = adaSocket.mark();
      adaSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        assignments: {
          [room.participantId]: "terracotta-foxes",
          [bob.participantId]: "terracotta-foxes",
          [cy.participantId]: "sage-owls",
          [di.participantId]: "sage-owls",
        },
      });
      const teamsSnap = await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.enabled === true &&
          m.room.roomTeams.teams[0]?.memberIds?.length === 2 &&
          m.room.roomTeams.teams[1]?.memberIds?.length === 2,
        { fromIndex: mark },
      );
      expect(teamsSnap.sessionTeamLeaderboard).toHaveLength(2);
      expect(teamsSnap.sessionTeamLeaderboard[0]).toMatchObject({
        sessionPoints: 0,
        gamesPlayed: 0,
        wins: 0,
        lastGameDelta: 0,
      });

      // Start a non-team game; room teams still drive the session team leaderboard.
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:start_game",
        gameId: "mock-secret",
        config: { secret: "hidden" },
      });
      await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame?.gameId === "mock-secret",
        { fromIndex: mark },
      );

      const sendGuess = async (socket: TestSocket, expectedCount: number) => {
        const guessMark = socket.mark();
        socket.send({ type: "game:action", action: { type: "guess", value: "x" } });
        await socket.waitFor(
          (m) => m.type === "game:update" && m.view?.guessesCount === expectedCount,
          { fromIndex: guessMark },
        );
      };
      await sendGuess(cySocket, 1);
      await sendGuess(adaSocket, 2);
      await sendGuess(adaSocket, 3);

      // Finish: Ada (10) + Bob (5) = 15 for terracotta, Cy (7) + Di (3) = 10 for sage.
      mark = adaSocket.mark();
      adaSocket.send({ type: "game:action", action: { type: "finish" } });
      const finishedSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        { fromIndex: mark },
      );
      const teamBoard = finishedSnap.sessionTeamLeaderboard as AnyMessage[];
      expect(teamBoard).toHaveLength(2);
      // Team points are averaged per member: (10 + 5) / 2 = 8 and (7 + 3) / 2 = 5.
      expect(teamBoard[0]).toEqual({
        teamId: "terracotta-foxes",
        teamName: TEAM_PRESETS[0].name,
        color: TEAM_PRESETS[0].colorId,
        memberIds: [room.participantId, bob.participantId],
        sessionPoints: 8,
        gamesPlayed: 1,
        wins: 1,
        lastGameDelta: 8,
        rank: 1,
      });
      expect(teamBoard[1]).toEqual({
        teamId: "sage-owls",
        teamName: TEAM_PRESETS[1].name,
        color: TEAM_PRESETS[1].colorId,
        memberIds: [cy.participantId, di.participantId],
        sessionPoints: 5,
        gamesPlayed: 1,
        wins: 0,
        lastGameDelta: 5,
        rank: 2,
      });

      // Disabling teams removes the team leaderboard from subsequent snapshots.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_teams", enabled: false });
      const disabledSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.roomTeams.enabled === false,
        { fromIndex: mark },
      );
      expect(disabledSnap.sessionTeamLeaderboard).toBeUndefined();
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (cySocket) closeSockets(cySocket);
      await app.close();
    }
  }, 15_000);

  it("averages team points per member so uneven squads tie fairly", async () => {
    const { app } = await createTestApp();
    const sockets: TestSocket[] = [];
    try {
      const room = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Fair Squads" },
        })
      ).body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;
      const cy = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Cy" },
        })
      ).body;
      const di = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Di" },
        })
      ).body;
      const eve = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Eve" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      const adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      sockets.push(adaSocket);
      const otherSockets: TestSocket[] = [];
      for (const player of [bob, cy, di, eve]) {
        const sock = await connectSocket(
          `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(player.deviceToken)}`,
        );
        sockets.push(sock);
        otherSockets.push(sock);
      }
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      for (const sock of otherSockets) {
        await sock.waitFor((m) => m.type === "room:snapshot");
      }

      // Raw scoring so every guess is worth a point.
      let mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_settings", sessionScoringMode: "raw" });
      await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.sessionScoringMode === "raw",
        { fromIndex: mark },
      );

      // Uneven squads: 3 players vs 2 players.
      mark = adaSocket.mark();
      adaSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        assignments: {
          [room.participantId]: "terracotta-foxes",
          [bob.participantId]: "terracotta-foxes",
          [cy.participantId]: "terracotta-foxes",
          [di.participantId]: "sage-owls",
          [eve.participantId]: "sage-owls",
        },
      });
      await adaSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.roomTeams.enabled === true &&
          m.room.roomTeams.teams[0]?.memberIds?.length === 3 &&
          m.room.roomTeams.teams[1]?.memberIds?.length === 2,
        { fromIndex: mark },
      );

      mark = adaSocket.mark();
      adaSocket.send({ type: "room:start_game", gameId: "mock-secret", config: { secret: "fair" } });
      await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame?.gameId === "mock-secret",
        { fromIndex: mark },
      );

      const guessTwice = async (sock: TestSocket) => {
        for (let i = 0; i < 2; i += 1) {
          const guessMark = sock.mark();
          sock.send({ type: "game:action", action: { type: "guess", value: "x" } });
          await sock.waitFor((m) => m.type === "game:update", { fromIndex: guessMark });
        }
      };
      await guessTwice(adaSocket);
      for (const sock of otherSockets) {
        await guessTwice(sock);
      }

      // Every player ends on 2 points: the 3-person squad totals 6, the 2-person
      // squad totals 4, yet both average to 2 points per player.
      const finishMark = adaSocket.mark();
      adaSocket.send({ type: "game:action", action: { type: "finish" } });
      const finishedSnap = await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        { fromIndex: finishMark },
      );
      const teamBoard = finishedSnap.sessionTeamLeaderboard as AnyMessage[];
      expect(teamBoard).toHaveLength(2);
      for (const row of teamBoard) {
        expect(row.sessionPoints).toBe(2);
        expect(row.lastGameDelta).toBe(2);
        expect(row.gamesPlayed).toBe(1);
      }
      const byTeamId = new Map(teamBoard.map((row) => [row.teamId, row]));
      expect(byTeamId.get("terracotta-foxes")?.memberIds).toHaveLength(3);
      expect(byTeamId.get("sage-owls")?.memberIds).toHaveLength(2);
    } finally {
      for (const sock of sockets) closeSockets(sock);
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: sole-GM disconnect rescue                                           */
/* -------------------------------------------------------------------------- */

describe("sole-GM disconnect rescue", () => {
  it("blocks claim while GM is connected or in grace period, then allows it", async () => {
    const { app } = await createTestApp({ gmClaimGraceMs: 300 });
    let hostSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const room = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Rescue Room" },
        })
      ).body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const hostSnap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      expect(hostSnap.room.allGmsDisconnectedSince).toBeNull();

      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      // Claim while the GM is connected is rejected.
      let mark = bobSocket.mark();
      bobSocket.send({ type: "room:claim_gm" });
      const blockedConnected = await bobSocket.waitFor(
        (m) => m.type === "error" && m.code === "GM_CLAIM_NOT_READY",
        { fromIndex: mark },
      );
      expect(blockedConnected.code).toBe("GM_CLAIM_NOT_READY");

      // GM disconnects: snapshot reveals the grace timer has started.
      mark = bobSocket.mark();
      hostSocket.close();
      const rescueSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" && typeof m.room.allGmsDisconnectedSince === "number",
        { fromIndex: mark },
      );
      const since = rescueSnap.room.allGmsDisconnectedSince as number;

      // Immediate claim during the grace window is rejected with remaining seconds.
      mark = bobSocket.mark();
      bobSocket.send({ type: "room:claim_gm" });
      const blockedGrace = await bobSocket.waitFor(
        (m) => m.type === "error" && m.code === "GM_CLAIM_NOT_READY",
        { fromIndex: mark },
      );
      expect(String(blockedGrace.message)).toMatch(/\d+s/);

      // Wait out the remainder of the grace period, then claim succeeds.
      const waitMs = Math.max(0, since + 300 - Date.now()) + 60;
      await new Promise((resolve) => setTimeout(resolve, waitMs));

      mark = bobSocket.mark();
      bobSocket.send({ type: "room:claim_gm" });
      const claimedSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          participantOf(m, bob.participantId)?.isGm === true &&
          m.room.allGmsDisconnectedSince === null,
        { fromIndex: mark },
      );
      expect(participantOf(claimedSnap, bob.participantId)?.isGm).toBe(true);

      const toast = await bobSocket.waitFor(
        (m) => m.type === "room:toast" && String(m.message).includes("claimed Game Master"),
        { fromIndex: mark },
      );
      expect(toast.message).toBe("Bob claimed Game Master.");
    } finally {
      if (hostSocket) closeSockets(hostSocket);
      if (bobSocket) closeSockets(bobSocket);
      await app.close();
    }
  }, 15_000);
});

describe("original host GM protection", () => {
  it("prevents a promoted Co-GM from demoting or kicking the original host while allowing normal Co-GM actions", async () => {
    const { app } = await createTestApp();
    let hostSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    let carolSocket: TestSocket | undefined;

    try {
      const room = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Host Guard Room" },
        })
      ).body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;
      const carol = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Carol" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const initSnap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      expect(initSnap.room.hostParticipantId).toBe(room.participantId);
      expect(participantOf(initSnap, room.participantId)?.isHost).toBe(true);

      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      carolSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(carol.deviceToken)}`,
      );
      await carolSocket.waitFor((m) => m.type === "room:snapshot");

      // Original host promotes Bob to Co-GM.
      let mark = bobSocket.mark();
      hostSocket.send({
        type: "room:set_gm",
        targetParticipantId: bob.participantId,
        isGm: true,
      });
      const promotedSnap = await bobSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, bob.participantId)?.isGm === true,
        { fromIndex: mark },
      );
      expect(participantOf(promotedSnap, bob.participantId)?.isHost).toBe(false);
      expect(participantOf(promotedSnap, room.participantId)?.isHost).toBe(true);

      // Co-GM Bob cannot demote the original host.
      mark = bobSocket.mark();
      bobSocket.send({
        type: "room:set_gm",
        targetParticipantId: room.participantId,
        isGm: false,
      });
      const demoteErr = await bobSocket.waitFor(
        (m) => m.type === "error" && m.code === "CANNOT_DEMOTE_HOST",
        { fromIndex: mark },
      );
      expect(demoteErr.code).toBe("CANNOT_DEMOTE_HOST");

      // Co-GM Bob cannot kick the original host either.
      mark = bobSocket.mark();
      bobSocket.send({
        type: "room:kick_participant",
        targetParticipantId: room.participantId,
      });
      const kickErr = await bobSocket.waitFor(
        (m) => m.type === "error" && m.code === "CANNOT_KICK_HOST",
        { fromIndex: mark },
      );
      expect(kickErr.code).toBe("CANNOT_KICK_HOST");

      // Co-GM Bob can still promote and demote Carol.
      mark = bobSocket.mark();
      bobSocket.send({
        type: "room:set_gm",
        targetParticipantId: carol.participantId,
        isGm: true,
      });
      const carolPromoted = await bobSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, carol.participantId)?.isGm === true,
        { fromIndex: mark },
      );
      expect(participantOf(carolPromoted, room.participantId)?.isGm).toBe(true);

      mark = bobSocket.mark();
      bobSocket.send({
        type: "room:set_gm",
        targetParticipantId: carol.participantId,
        isGm: false,
      });
      await bobSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, carol.participantId)?.isGm === false,
        { fromIndex: mark },
      );

      // Original host can voluntarily step down when another GM exists, and can be restored.
      mark = hostSocket.mark();
      hostSocket.send({
        type: "room:set_gm",
        targetParticipantId: room.participantId,
        isGm: false,
      });
      const steppedDown = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, room.participantId)?.isGm === false,
        { fromIndex: mark },
      );
      expect(participantOf(steppedDown, room.participantId)?.isGm).toBe(false);

      mark = hostSocket.mark();
      bobSocket.send({
        type: "room:set_gm",
        targetParticipantId: room.participantId,
        isGm: true,
      });
      await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, room.participantId)?.isGm === true,
        { fromIndex: mark },
      );

      // Original host can demote Co-GM Bob cleanly.
      mark = hostSocket.mark();
      hostSocket.send({
        type: "room:set_gm",
        targetParticipantId: bob.participantId,
        isGm: false,
      });
      const bobDemoted = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && participantOf(m, bob.participantId)?.isGm === false,
        { fromIndex: mark },
      );
      expect(participantOf(bobDemoted, bob.participantId)?.isGm).toBe(false);
    } finally {
      closeSockets(...[hostSocket, bobSocket, carolSocket].filter((s): s is TestSocket => Boolean(s)));
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: idle room eviction                                                  */
/* -------------------------------------------------------------------------- */

describe("idle room eviction", () => {
  it("evicts rooms with no sockets or active games once the idle window passes", async () => {
    const { app, roomManager } = await createTestApp({
      idleRoomEvictMs: 60_000,
      sweepIntervalMs: 0,
    });
    try {
      await injectJson(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Idle One" },
      });
      await injectJson(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Idle Two" },
      });

      const now = Date.now();
      expect(roomManager.evictIdleRooms(now)).toBe(0);
      expect(roomManager.evictIdleRooms(now + 61_000)).toBe(2);
      expect(roomManager.evictIdleRooms(now + 61_000)).toBe(0);
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: HTTP rate limiting                                                  */
/* -------------------------------------------------------------------------- */

describe("HTTP rate limiting", () => {
  it("rate limits repeated login attempts per IP and handle", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 20; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/club/login",
          payload: { handle: "ghost", pin: "1234" },
        });
        expect(res.statusCode).toBe(401);
      }
      const limited = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "ghost", pin: "1234" },
      });
      expect(limited.statusCode).toBe(429);
      expect(limited.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: live crowd reactions                                                */
/* -------------------------------------------------------------------------- */

describe("live crowd reactions", () => {
  it("broadcasts reactions to participants and TV stage, and rate-limits bursts", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    let stageSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada" },
      });
      const room = created.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      const bob = joined.body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      stageSocket = await connectSocket(`${wsUrl}/ws/rooms/${room.roomCode}?mode=stage`);
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      await bobSocket.waitFor((m) => m.type === "room:snapshot");
      await stageSocket.waitFor((m) => m.type === "room:snapshot");

      const bobMark = bobSocket.mark();
      const stageMark = stageSocket.mark();

      // Burst of 5 within the 1s window: only the first 3 should broadcast.
      for (const reaction of ["fire", "laugh", "cap", "clap", "shock"]) {
        adaSocket.send({ type: "room:react", reaction });
      }

      await bobSocket.waitFor((m) => m.type === "room:reaction", { fromIndex: bobMark });
      await stageSocket.waitFor((m) => m.type === "room:reaction", { fromIndex: stageMark });
      await new Promise((resolve) => setTimeout(resolve, 200));

      const bobReactions = bobSocket.messages
        .slice(bobMark)
        .filter((m) => m.type === "room:reaction");
      const stageReactions = stageSocket.messages
        .slice(stageMark)
        .filter((m) => m.type === "room:reaction");
      expect(bobReactions).toHaveLength(3);
      expect(stageReactions).toHaveLength(3);
      expect(bobReactions.map((m) => m.reaction)).toEqual(["fire", "laugh", "cap"]);
      expect(stageReactions.map((m) => m.reaction)).toEqual(["fire", "laugh", "cap"]);
      expect(bobReactions[0]).toMatchObject({
        participantId: room.participantId,
        nickname: "Ada",
        reaction: "fire",
      });
      expect(typeof bobReactions[0]?.id).toBe("string");
      expect(typeof bobReactions[0]?.avatarColor).toBe("string");
      expect(typeof bobReactions[0]?.avatarIcon).toBe("string");
      expect(typeof bobReactions[0]?.timestamp).toBe("number");
      // Stage is connected and default reactionAudioMode is tv_only -> audioTarget should be "stage".
      expect(bobReactions[0]?.audioTarget).toBe("stage");
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (bobSocket) closeSockets(bobSocket);
      if (stageSocket) closeSockets(stageSocket);
      await app.close();
    }
  }, 15_000);

  it("routes reaction audioTarget by TV connection + GM-only reactionAudioMode toggle and persists across restart", async () => {
    const dbPath = path.join(tmpdir(), `raucous-react-audio-${Date.now()}-${Math.random().toString(16).slice(2)}.db`);
    let app1: FastifyInstance | null = null;
    let app2: FastifyInstance | null = null;
    let hostSocket: TestSocket | null = null;
    let guestSocket: TestSocket | null = null;
    let stageSocket: TestSocket | null = null;
    let hostSocket2: TestSocket | null = null;

    try {
      const created = await createApp({
        dbPath,
        logger: false,
        registry: createDefaultServerRegistry(),
      });
      app1 = created.app;
      await app1.listen({ port: 0, host: "127.0.0.1" });
      const addr1 = app1.server.address() as { port: number };
      const baseUrl1 = `http://127.0.0.1:${addr1.port}`;
      const wsUrl1 = `ws://127.0.0.1:${addr1.port}`;

      const createRes = await fetch(`${baseUrl1}/api/rooms`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname: "Ada", roomName: "Hype Routing" }),
      });
      const room = (await createRes.json()) as {
        roomCode: string;
        participantId: string;
        deviceToken: string;
      };
      const joinRes = await fetch(`${baseUrl1}/api/rooms/${room.roomCode}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname: "Bob" }),
      });
      const bob = (await joinRes.json()) as { deviceToken: string };

      hostSocket = await connectSocket(
        `${wsUrl1}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      guestSocket = await connectSocket(
        `${wsUrl1}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      const initSnap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      expect(initSnap.room.stageConnected).toBe(false);
      expect(initSnap.room.reactionAudioMode).toBe("tv_only");

      // 1) No TV connected -> reaction broadcasts audioTarget: "all" (all phones play)
      const noTvMark = guestSocket.mark();
      hostSocket.send({ type: "room:react", reaction: "boom" });
      const noTvReact = await guestSocket.waitFor((m) => m.type === "room:reaction", {
        fromIndex: noTvMark,
      });
      expect(noTvReact.audioTarget).toBe("all");

      // 2) TV Stage connects -> phones live-update stageConnected=true & audioTarget switches to "stage"
      const stageJoinMark = hostSocket.mark();
      stageSocket = await connectSocket(`${wsUrl1}/ws/rooms/${room.roomCode}?mode=stage`);
      await stageSocket.waitFor((m) => m.type === "room:snapshot");
      const tvSnap = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room?.stageConnected === true,
        { fromIndex: stageJoinMark },
      );
      expect(tvSnap.room.stageConnected).toBe(true);

      const tvOnlyMark = guestSocket.mark();
      hostSocket.send({ type: "room:react", reaction: "ehee" });
      const tvOnlyReact = await guestSocket.waitFor((m) => m.type === "room:reaction", {
        fromIndex: tvOnlyMark,
      });
      expect(tvOnlyReact.audioTarget).toBe("stage");

      // 3) Non-GM cannot toggle reactionAudioMode
      const errMark = guestSocket.mark();
      guestSocket.send({ type: "room:set_reaction_audio_mode", mode: "all_devices" });
      const errMsg = await guestSocket.waitFor((m) => m.type === "error", { fromIndex: errMark });
      expect(errMsg.code).toBe("NOT_GM");

      // 4) GM switches to "all_devices" -> audioTarget becomes "all" even while TV is connected
      const modeMark = hostSocket.mark();
      hostSocket.send({ type: "room:set_reaction_audio_mode", mode: "all_devices" });
      const modeSnap = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room?.reactionAudioMode === "all_devices",
        { fromIndex: modeMark },
      );
      expect(modeSnap.room.reactionAudioMode).toBe("all_devices");

      const allDevMark = guestSocket.mark();
      hostSocket.send({ type: "room:react", reaction: "win" });
      const allDevReact = await guestSocket.waitFor((m) => m.type === "room:reaction", {
        fromIndex: allDevMark,
      });
      expect(allDevReact.audioTarget).toBe("all");

      // 5) Switch back to "tv_only", then disconnect TV Stage -> falls back to "all" automatically
      hostSocket.send({ type: "room:set_reaction_audio_mode", mode: "tv_only" });
      await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room?.reactionAudioMode === "tv_only",
      );
      const discMark = hostSocket.mark();
      closeSockets(stageSocket);
      stageSocket = null;
      const afterDiscSnap = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room?.stageConnected === false,
        { fromIndex: discMark },
      );
      expect(afterDiscSnap.room.stageConnected).toBe(false);

      const fallbackMark = guestSocket.mark();
      guestSocket.send({ type: "room:react", reaction: "problems" });
      const fallbackReact = await guestSocket.waitFor((m) => m.type === "room:reaction", {
        fromIndex: fallbackMark,
      });
      expect(fallbackReact.audioTarget).toBe("all");

      // 6) Persist "all_devices" and verify SQLite rehydration after server restart
      hostSocket.send({ type: "room:set_reaction_audio_mode", mode: "all_devices" });
      await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room?.reactionAudioMode === "all_devices",
      );
      closeSockets(hostSocket);
      closeSockets(guestSocket);
      hostSocket = null;
      guestSocket = null;
      await app1.close();
      app1 = null;

      const restarted = await createApp({
        dbPath,
        logger: false,
        registry: createDefaultServerRegistry(),
      });
      app2 = restarted.app;
      await app2.listen({ port: 0, host: "127.0.0.1" });
      const addr2 = app2.server.address() as { port: number };
      hostSocket2 = await connectSocket(
        `ws://127.0.0.1:${addr2.port}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const restoredSnap = await hostSocket2.waitFor((m) => m.type === "room:snapshot");
      expect(restoredSnap.room.reactionAudioMode).toBe("all_devices");
    } finally {
      if (hostSocket) closeSockets(hostSocket);
      if (guestSocket) closeSockets(guestSocket);
      if (stageSocket) closeSockets(stageSocket);
      if (hostSocket2) closeSockets(hostSocket2);
      if (app1) await app1.close();
      if (app2) await app2.close();
      rmSync(dbPath, { force: true });
      rmSync(`${dbPath}-wal`, { force: true });
      rmSync(`${dbPath}-shm`, { force: true });
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: synchronized spin-the-wheel game picker                             */
/* -------------------------------------------------------------------------- */

describe("spin the wheel game picker", () => {
  it("blocks non-GMs, broadcasts wheel spins to phones and TV stage, and updates selectedGameId", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    let stageSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada" },
      });
      const room = created.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      const bob = joined.body;

      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      stageSocket = await connectSocket(`${wsUrl}/ws/rooms/${room.roomCode}?mode=stage`);
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      await bobSocket.waitFor((m) => m.type === "room:snapshot");
      await stageSocket.waitFor((m) => m.type === "room:snapshot");

      // Non-GM is rejected with NOT_GM (consistent with every other GM-only room mutation).
      let mark = bobSocket.mark();
      bobSocket.send({ type: "room:spin_wheel" });
      const forbidden = await bobSocket.waitFor((m) => m.type === "error", { fromIndex: mark });
      expect(forbidden.code).toBe("NOT_GM");

      // GM spins with duplicate + unknown game IDs filtered out.
      const bobMark = bobSocket.mark();
      const stageMark = stageSocket.mark();
      const adaMark = adaSocket.mark();
      adaSocket.send({
        type: "room:spin_wheel",
        gameIds: ["mock-secret", "mock-teams", "not-a-game", "mock-secret"],
      });

      const bobWheel = await bobSocket.waitFor((m) => m.type === "room:wheel_spin", {
        fromIndex: bobMark,
      });
      const stageWheel = await stageSocket.waitFor((m) => m.type === "room:wheel_spin", {
        fromIndex: stageMark,
      });
      const adaWheel = await adaSocket.waitFor((m) => m.type === "room:wheel_spin", {
        fromIndex: adaMark,
      });
      expect(bobWheel.candidates).toEqual(["mock-secret", "mock-teams"]);
      expect(["mock-secret", "mock-teams"]).toContain(bobWheel.winnerGameId);
      expect(bobWheel.durationMs).toBe(3800);
      expect(bobWheel.triggeredBy).toBe("Ada");
      expect(typeof bobWheel.spinId).toBe("string");
      expect(typeof bobWheel.startedAt).toBe("number");
      expect(stageWheel).toEqual(bobWheel);
      expect(adaWheel).toEqual(bobWheel);

      const snap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.selectedGameId === bobWheel.winnerGameId &&
          m.room.selectedGameConfig !== null,
        { fromIndex: bobMark },
      );
      expect(snap.room.selectedGameId).toBe(bobWheel.winnerGameId);

      // Spinning outside the lobby is rejected with INVALID_STATE.
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:start_game", gameId: "mock-secret" });
      await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "in_game",
        { fromIndex: mark },
      );
      mark = adaSocket.mark();
      adaSocket.send({ type: "room:spin_wheel" });
      const invalidState = await adaSocket.waitFor((m) => m.type === "error", {
        fromIndex: mark,
      });
      expect(invalidState.code).toBe("INVALID_STATE");
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (bobSocket) closeSockets(bobSocket);
      if (stageSocket) closeSockets(stageSocket);
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: session win streaks & previous rank                                 */
/* -------------------------------------------------------------------------- */

describe("session win streaks and previous rank", () => {
  it("tracks consecutive wins, resets on losses, persists across restarts, and exposes previousRank", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "raucous-streak-"));
    const dbPath = path.join(dir, "raucous.db");
    try {
      const first = await createTestApp({ dbPath });
      let adaSocket: TestSocket | undefined;
      let bobSocket: TestSocket | undefined;
      let roomCode = "";
      let adaToken = "";
      let bobToken = "";
      let adaId = "";
      let bobId = "";

      const leaderboardEntry = (snap: AnyMessage, participantId: string): AnyMessage => {
        const entries = snap.sessionLeaderboard as AnyMessage[];
        const entry = entries.find((e) => e.participantId === participantId);
        if (!entry) throw new Error(`Missing leaderboard entry for ${participantId}`);
        return entry;
      };

      try {
        const created = await injectJson<CreateRoomResponse>(first.app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada" },
        });
        roomCode = created.body.roomCode;
        adaToken = created.body.deviceToken;
        adaId = created.body.participantId;
        const joined = await injectJson<JoinRoomResponse>(first.app, {
          method: "POST",
          url: `/api/rooms/${roomCode}/join`,
          payload: { nickname: "Bob" },
        });
        bobToken = joined.body.deviceToken;
        bobId = joined.body.participantId;

        const { wsUrl } = await listen(first.app);
        adaSocket = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(adaToken)}`,
        );
        bobSocket = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(bobToken)}`,
        );
        await adaSocket.waitFor((m) => m.type === "room:snapshot");
        await bobSocket.waitFor((m) => m.type === "room:snapshot");

        // Raw scoring makes score totals predictable across games.
        let mark = adaSocket.mark();
        adaSocket.send({ type: "room:update_settings", sessionScoringMode: "raw" });
        await adaSocket.waitFor(
          (m) => m.type === "room:snapshot" && m.room.sessionScoringMode === "raw",
          { fromIndex: mark },
        );

        const playGame = async (
          adaGuesses: number,
          bobGuesses: number,
          expectedHistory: number,
        ): Promise<AnyMessage> => {
          let gameMark = bobSocket!.mark();
          adaSocket!.send({ type: "room:start_game", gameId: "mock-secret" });
          await bobSocket!.waitFor(
            (m) => m.type === "room:snapshot" && m.activeGame !== null,
            { fromIndex: gameMark },
          );

          let total = 0;
          for (let i = 0; i < adaGuesses; i += 1) {
            gameMark = bobSocket!.mark();
            total += 1;
            adaSocket!.send({ type: "game:action", action: { type: "guess", value: "x" } });
            await bobSocket!.waitFor(
              (m) => m.type === "game:update" && m.view?.guessesCount === total,
              { fromIndex: gameMark },
            );
          }
          for (let i = 0; i < bobGuesses; i += 1) {
            gameMark = bobSocket!.mark();
            total += 1;
            bobSocket!.send({ type: "game:action", action: { type: "guess", value: "x" } });
            await bobSocket!.waitFor(
              (m) => m.type === "game:update" && m.view?.guessesCount === total,
              { fromIndex: gameMark },
            );
          }

          gameMark = bobSocket!.mark();
          adaSocket!.send({ type: "game:action", action: { type: "finish" } });
          const finishSnap = await bobSocket!.waitFor(
            (m) =>
              m.type === "room:snapshot" &&
              m.activeGame !== null &&
              m.room.gameHistoryCount === expectedHistory,
            { fromIndex: gameMark },
          );

          const endMark = bobSocket!.mark();
          adaSocket!.send({ type: "room:end_game" });
          await bobSocket!.waitFor(
            (m) => m.type === "room:snapshot" && m.room.status === "lobby" && !m.activeGame,
            { fromIndex: endMark },
          );
          return finishSnap;
        };

        // Game 1: Ada wins. First game has no previousRank yet.
        const afterGame1 = await playGame(2, 1, 1);
        expect(leaderboardEntry(afterGame1, adaId)).toMatchObject({
          sessionPoints: 2,
          wins: 1,
          winStreak: 1,
          rank: 1,
        });
        expect(leaderboardEntry(afterGame1, adaId).previousRank).toBeUndefined();
        expect(leaderboardEntry(afterGame1, bobId)).toMatchObject({
          sessionPoints: 1,
          wins: 0,
          winStreak: 0,
          rank: 2,
        });
        expect(leaderboardEntry(afterGame1, bobId).previousRank).toBeUndefined();

        // Game 2: Ada wins again -> streak increments to 2, previousRank is populated.
        const afterGame2 = await playGame(2, 1, 2);
        expect(leaderboardEntry(afterGame2, adaId)).toMatchObject({
          sessionPoints: 4,
          wins: 2,
          winStreak: 2,
          rank: 1,
          previousRank: 1,
        });
        expect(leaderboardEntry(afterGame2, bobId)).toMatchObject({
          sessionPoints: 2,
          wins: 0,
          winStreak: 0,
          rank: 2,
          previousRank: 2,
        });
      } finally {
        if (adaSocket) closeSockets(adaSocket);
        if (bobSocket) closeSockets(bobSocket);
        await first.app.close();
      }

      // Restart with the same SQLite file: winStreak survives rehydration.
      const second = await createTestApp({ dbPath });
      let adaSocket2: TestSocket | undefined;
      let bobSocket2: TestSocket | undefined;
      try {
        const { wsUrl } = await listen(second.app);
        adaSocket2 = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(adaToken)}`,
        );
        bobSocket2 = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(bobToken)}`,
        );
        const hydratedSnap = await adaSocket2.waitFor((m) => m.type === "room:snapshot");
        await bobSocket2.waitFor((m) => m.type === "room:snapshot");

        const hydratedLeaderboard = hydratedSnap.sessionLeaderboard as AnyMessage[];
        const hydratedAda = hydratedLeaderboard.find((e) => e.participantId === adaId);
        expect(hydratedAda).toMatchObject({
          sessionPoints: 4,
          wins: 2,
          winStreak: 2,
          rank: 1,
        });
        expect(hydratedAda?.previousRank).toBeUndefined();

        // Game 3: Bob wins -> Ada's streak resets, Bob's streak begins, ranks swap.
        let mark = bobSocket2.mark();
        adaSocket2.send({ type: "room:start_game", gameId: "mock-secret" });
        await bobSocket2.waitFor(
          (m) => m.type === "room:snapshot" && m.activeGame !== null,
          { fromIndex: mark },
        );
        let total = 0;
        for (let i = 0; i < 5; i += 1) {
          mark = bobSocket2.mark();
          total += 1;
          bobSocket2.send({ type: "game:action", action: { type: "guess", value: "x" } });
          await bobSocket2.waitFor(
            (m) => m.type === "game:update" && m.view?.guessesCount === total,
            { fromIndex: mark },
          );
        }
        mark = bobSocket2.mark();
        adaSocket2.send({ type: "game:action", action: { type: "finish" } });
        const afterGame3 = await bobSocket2.waitFor(
          (m) =>
            m.type === "room:snapshot" &&
            m.activeGame !== null &&
            m.room.gameHistoryCount === 3,
          { fromIndex: mark },
        );

        const finalLeaderboard = afterGame3.sessionLeaderboard as AnyMessage[];
        const finalAda = finalLeaderboard.find((e) => e.participantId === adaId);
        const finalBob = finalLeaderboard.find((e) => e.participantId === bobId);
        expect(finalAda).toMatchObject({
          sessionPoints: 4,
          wins: 2,
          winStreak: 0,
          rank: 2,
          previousRank: 1,
        });
        expect(finalBob).toMatchObject({
          sessionPoints: 7,
          wins: 1,
          winStreak: 1,
          rank: 1,
          previousRank: 2,
        });
      } finally {
        if (adaSocket2) closeSockets(adaSocket2);
        if (bobSocket2) closeSockets(bobSocket2);
        await second.app.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 20_000);
});

describe("per-game config preservation", () => {
  it("preserves customized game config when returning to lobby or switching games", async () => {
    const registry = new ServerGameRegistry()
      .register(mockSecretModule)
      .register(mockTeamsModule);
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry,
      builtinPacks: [],
      logger: false,
    });
    let gmSocket: TestSocket | undefined;

    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Config Keep" },
      });
      const room = created.body;
      await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      const { wsUrl } = await listen(app);
      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      await gmSocket.waitFor((m) => m.type === "room:snapshot");

      // Select mock-secret and customize its secret + timerMs.
      let mark = gmSocket.mark();
      gmSocket.send({ type: "room:select_game", gameId: "mock-secret" });
      await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameId === "mock-secret",
        { fromIndex: mark },
      );

      mark = gmSocket.mark();
      gmSocket.send({
        type: "room:update_game_config",
        config: { secret: "LAGOS-GOLD", timerMs: 12000 },
      });
      const updated = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameConfig?.secret === "LAGOS-GOLD",
        { fromIndex: mark },
      );
      expect(updated.room.selectedGameConfig).toMatchObject({
        secret: "LAGOS-GOLD",
        timerMs: 12000,
      });

      // Start the game and return to lobby -> config must still be intact.
      mark = gmSocket.mark();
      gmSocket.send({ type: "room:start_game" });
      await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "in_game",
        { fromIndex: mark },
      );

      mark = gmSocket.mark();
      gmSocket.send({ type: "room:end_game", returnToLobby: true });
      const backToLobby = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby",
        { fromIndex: mark },
      );
      expect(backToLobby.room.selectedGameId).toBe("mock-secret");
      expect(backToLobby.room.selectedGameConfig).toMatchObject({
        secret: "LAGOS-GOLD",
        timerMs: 12000,
      });

      // Switch to mock-teams and switch back to mock-secret -> custom config is restored!
      mark = gmSocket.mark();
      gmSocket.send({ type: "room:select_game", gameId: "mock-teams" });
      await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameId === "mock-teams",
        { fromIndex: mark },
      );

      mark = gmSocket.mark();
      gmSocket.send({ type: "room:select_game", gameId: "mock-secret" });
      const switchedBack = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameId === "mock-secret",
        { fromIndex: mark },
      );
      expect(switchedBack.room.selectedGameConfig).toMatchObject({
        secret: "LAGOS-GOLD",
        timerMs: 12000,
      });
    } finally {
      if (gmSocket) closeSockets(gmSocket);
      await app.close();
    }
  });
});

describe("GM-only Close Room for Everyone (room:close_room)", () => {
  it("blocks non-GMs, lets a GM close an active room for everyone, persists closed status, and rejects new joins/sockets", async () => {
    const registry = new ServerGameRegistry().register(mockSecretModule);
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry,
      builtinPacks: [],
      logger: false,
    });
    let gmSocket: TestSocket | undefined;
    let playerSocket: TestSocket | undefined;
    let stageSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Close Test", gmMode: "playing" },
      });
      const room = created.body;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Tobi" },
      });

      const { wsUrl } = await listen(app);
      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      playerSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(joined.body.deviceToken)}`,
      );
      stageSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?mode=stage`,
      );

      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await playerSocket.waitFor((m) => m.type === "room:snapshot");
      await stageSocket.waitFor((m) => m.type === "room:snapshot");

      // Start an active game first so we verify closing works mid-game too.
      gmSocket.send({ type: "room:start_game", gameId: "mock-secret" });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.room.status === "in_game");

      // Non-GM attempt must be rejected with NOT_GM.
      playerSocket.send({ type: "room:close_room" });
      const errMsg = await playerSocket.waitFor((m) => m.type === "error");
      expect(errMsg.code).toBe("NOT_GM");

      // Track close codes on all three sockets.
      const gmClose = gmSocket.waitForClose();
      const playerClose = playerSocket.waitForClose();
      const stageClose = stageSocket.waitForClose();

      // GM closes the room for everyone.
      gmSocket.send({ type: "room:close_room" });

      const [gmErr, playerErr, stageErr] = await Promise.all([
        gmSocket.waitFor((m) => m.type === "error" && m.code === "ROOM_CLOSED"),
        playerSocket.waitFor((m) => m.type === "error" && m.code === "ROOM_CLOSED"),
        stageSocket.waitFor((m) => m.type === "error" && m.code === "ROOM_CLOSED"),
      ]);
      expect(gmErr.message).toContain("Ada closed this room");
      expect(playerErr.message).toContain("Ada closed this room");
      expect(stageErr.message).toContain("Ada closed this room");

      expect(await gmClose).toBe(4010);
      expect(await playerClose).toBe(4010);
      expect(await stageClose).toBe(4010);

      // Preview reports status "closed".
      const previewRes = await injectJson<{ status: string }>(app, {
        method: "GET",
        url: `/api/rooms/${room.roomCode}`,
      });
      expect(previewRes.statusCode).toBe(200);
      expect(previewRes.body.status).toBe("closed");

      // New join attempts are rejected with 409 ROOM_CLOSED.
      const joinRes = await injectJson<{ code?: string }>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Latecomer" },
      });
      expect(joinRes.statusCode).toBe(409);
      expect(joinRes.body.code).toBe("ROOM_CLOSED");

      // Late WebSocket reconnect immediately closes with 4010.
      const lateClose = await new Promise<number>((resolve) => {
        const ws = new WebSocket(
          `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(joined.body.deviceToken)}`,
        );
        ws.addEventListener("close", (event) => resolve(event.code));
      });
      expect(lateClose).toBe(4010);
    } finally {
      for (const s of [gmSocket, playerSocket, stageSocket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  });
});

describe("Player join chime routing (player_join)", () => {
  it("sends player_join cue to TV Stage and Host/GM sockets only (not guests or reconnects)", async () => {
    const registry = new ServerGameRegistry().register(mockSecretModule);
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry,
      builtinPacks: [],
      logger: false,
    });
    let gmSocket: TestSocket | undefined;
    let guestSocket: TestSocket | undefined;
    let stageSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada", roomName: "Chime Night" },
      });
      const room = created.body;
      const guest1 = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Tobi" },
      });

      const { wsUrl } = await listen(app);
      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      guestSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(guest1.body.deviceToken)}`,
      );
      stageSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?mode=stage`,
      );

      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await guestSocket.waitFor((m) => m.type === "room:snapshot");
      await stageSocket.waitFor((m) => m.type === "room:snapshot");

      const gmMark = gmSocket.mark();
      const guestMark = guestSocket.mark();
      const stageMark = stageSocket.mark();

      // New player joins -> GM & TV Stage get player_join cue; guest does not.
      const guest2 = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Kemi" },
      });
      expect(guest2.statusCode).toBe(200);

      const [gmCue, stageCue] = await Promise.all([
        gmSocket.waitFor((m) => m.type === "cue:sound" && m.cue === "player_join", { fromIndex: gmMark }),
        stageSocket.waitFor((m) => m.type === "cue:sound" && m.cue === "player_join", { fromIndex: stageMark }),
      ]);
      expect(gmCue.cue).toBe("player_join");
      expect(stageCue.cue).toBe("player_join");

      await guestSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.participants.length === 3,
        { fromIndex: guestMark },
      );
      const guestJoinCues = guestSocket.messages
        .slice(guestMark)
        .filter((m) => m.type === "cue:sound" && m.cue === "player_join");
      expect(guestJoinCues).toHaveLength(0);

      // Reconnecting with an existing deviceToken must NOT re-trigger player_join.
      const gmMark2 = gmSocket.mark();
      const rejoin = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { deviceToken: guest2.body.deviceToken, nickname: "Kemi" },
      });
      expect(rejoin.body.reconnected).toBe(true);
      await new Promise((r) => setTimeout(r, 80));
      const gmRejoinCues = gmSocket.messages
        .slice(gmMark2)
        .filter((m) => m.type === "cue:sound" && m.cue === "player_join");
      expect(gmRejoinCues).toHaveLength(0);
    } finally {
      for (const s of [gmSocket, guestSocket, stageSocket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  });
});

describe("Skip Setup default launch (config: {})", () => {
  it("resets edited game config to defaults while preserving active Room-Wide Teams", async () => {
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
      logger: false,
    });
    let gmSocket: TestSocket | undefined;
    let p2Socket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Host", roomName: "Skip Setup Test" },
      });
      const room = created.body;
      const p2 = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Guest" },
      });

      const { wsUrl } = await listen(app);
      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      p2Socket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(p2.body.deviceToken)}`,
      );
      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await p2Socket.waitFor((m) => m.type === "room:snapshot");

      // Enable Room-Wide Teams with custom squad names
      gmSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Lagos Lions", "Abuja Aces"],
      });
      await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.roomTeams?.enabled === true,
      );

      // Select Trivia and mutate custom settings (solo + 30 questions + 45s timer)
      gmSocket.send({ type: "room:select_game", gameId: "trivia" });
      await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameId === "trivia",
      );
      gmSocket.send({
        type: "room:update_game_config",
        config: { mode: "solo", questionCount: 30, timePerQuestionSec: 45, useRoomTeams: false },
      });
      await gmSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.selectedGameConfig?.questionCount === 30 &&
          m.room.selectedGameConfig?.mode === "solo",
      );

      // Trigger Skip Setup payload: room:start_game with empty config object {}
      const startMark = gmSocket.mark();
      gmSocket.send({ type: "room:start_game", gameId: "trivia", config: {} });
      const started = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.activeGame !== null,
        { fromIndex: startMark },
      );

      // Must reset questionCount/timePerQuestionSec back to defaults AND keep Room-Wide Teams
      expect(started.room.selectedGameConfig.questionCount).toBe(10);
      expect(started.room.selectedGameConfig.timePerQuestionSec).toBe(20);
      expect(started.room.selectedGameConfig.mode).toBe("teams");
      expect(started.activeGame.view.config.mode).toBe("teams");
      expect(started.activeGame.view.teams.map((t: { name: string }) => t.name)).toEqual([
        "Lagos Lions",
        "Abuja Aces",
      ]);
    } finally {
      for (const s of [gmSocket, p2Socket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  });
});

describe("Mid-game room:end_game commitScores option", () => {
  it("commits NPAT review-phase scores and Trivia team mid-game scores when commitScores=true, and discards when false", async () => {
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
      logger: false,
    });
    let gmSocket: TestSocket | undefined;
    let p2Socket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Zaza", roomName: "Score Tally Room" },
      });
      const room = created.body;
      const p2 = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${room.roomCode}/join`,
        payload: { nickname: "Tunde" },
      });

      const { wsUrl } = await listen(app);
      gmSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      p2Socket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(p2.body.deviceToken)}`,
      );
      await gmSocket.waitFor((m) => m.type === "room:snapshot");
      await p2Socket.waitFor((m) => m.type === "room:snapshot");

      // 1) NPAT: play Round 1 to review (Zaza answers 2 unique valid categories, Tunde blank),
      //    then leave early with commitScores: true -> MUST score review round and update Tonight's Session.
      gmSocket.send({
        type: "room:start_game",
        gameId: "npat",
        config: { roundCount: 4, writeSeconds: 45, reviewSeconds: 45 },
      });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.activeGame?.view?.phase === "intro");
      gmSocket.send({ type: "game:action", action: { type: "advance_phase", expectedPhase: "intro" } });
      await gmSocket.waitFor((m) => m.type === "game:update" && m.view?.phase === "letter_spin");
      gmSocket.send({ type: "game:action", action: { type: "advance_phase", expectedPhase: "letter_spin" } });
      const writingUpdate = await gmSocket.waitFor(
        (m) => m.type === "game:update" && m.view?.phase === "writing",
      );
      const letter: string = writingUpdate.view.roundLetter;
      const cats: Array<{ id: string }> = writingUpdate.view.categories;
      gmSocket.send({
        type: "game:action",
        action: {
          type: "lock_in",
          answers: { [cats[0]!.id]: `${letter}lpha`, [cats[1]!.id]: `${letter}buja` },
        },
      });
      p2Socket.send({ type: "game:action", action: { type: "lock_in", answers: {} } });
      await gmSocket.waitFor((m) => m.type === "game:update" && m.view?.phase === "review");

      const npatEndMark = gmSocket.mark();
      gmSocket.send({ type: "room:end_game", returnToLobby: true, commitScores: true });
      const afterNpat = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby" && m.activeGame === null,
        { fromIndex: npatEndMark },
      );

      expect(afterNpat.room.gameHistoryCount).toBe(1);
      const zazaAfterNpat = afterNpat.sessionLeaderboard.find(
        (e: { participantId: string }) => e.participantId === room.participantId,
      );
      const tundeAfterNpat = afterNpat.sessionLeaderboard.find(
        (e: { participantId: string }) => e.participantId === p2.body.participantId,
      );
      expect(zazaAfterNpat).toMatchObject({ sessionPoints: 10, gamesPlayed: 1, wins: 1 });
      expect(tundeAfterNpat).toMatchObject({ sessionPoints: 7, gamesPlayed: 1, wins: 0 });

      // 2) Trivia (Teams mode): start with 2 teams, play Q1 (discard with commitScores: false -> no change),
      //    then start again, answer Q1 so leaderboard has scores, and end early with commitScores: true -> must commit!
      gmSocket.send({
        type: "room:update_teams",
        enabled: true,
        teamCount: 2,
        teamNames: ["Team Zaza", "Team Tunde"],
      });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.room.roomTeams?.enabled === true);

      gmSocket.send({
        type: "room:start_game",
        gameId: "trivia",
        config: { mode: "teams", questionCount: 5, useRoomTeams: true, autoAdvanceOnAllAnswered: true },
      });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.activeGame?.view?.phase === "intro");
      const discardMark = gmSocket.mark();
      gmSocket.send({ type: "room:end_game", returnToLobby: true, commitScores: false });
      const afterDiscard = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby",
        { fromIndex: discardMark },
      );
      expect(afterDiscard.room.gameHistoryCount).toBe(1);

      // Start Trivia again in teams mode, score Q1 (matching the comment above), then end early with commitScores: true -> must commit!
      gmSocket.send({
        type: "room:start_game",
        gameId: "trivia",
        config: { mode: "teams", questionCount: 5, useRoomTeams: true, autoAdvanceOnAllAnswered: false },
      });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.activeGame?.view?.phase === "intro");
      gmSocket.send({ type: "game:action", action: { type: "gm_next", expectedPhase: "intro" } });
      await gmSocket.waitFor((m) => m.type === "game:update" && m.view?.phase === "question");
      gmSocket.send({ type: "game:action", action: { type: "gm_next", expectedPhase: "question" } });
      const revealUpdate = await gmSocket.waitFor(
        (m) => m.type === "game:update" && m.view?.phase === "reveal",
      );
      const firstTeamId: string = revealUpdate.view.teams[0].id;
      gmSocket.send({
        type: "game:action",
        action: { type: "gm_override_answer", teamId: firstTeamId, isCorrect: true },
      });
      await gmSocket.waitFor(
        (m) =>
          m.type === "game:update" &&
          Array.isArray(m.leaderboard?.entries) &&
          m.leaderboard.entries.some((e: { score: number }) => e.score > 0),
      );

      const triviaCommitMark = gmSocket.mark();
      gmSocket.send({ type: "room:end_game", returnToLobby: true, commitScores: true });
      const afterTriviaCommit = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby",
        { fromIndex: triviaCommitMark },
      );
      expect(afterTriviaCommit.room.gameHistoryCount).toBe(2);
      const zazaAfterTrivia = afterTriviaCommit.sessionLeaderboard.find(
        (e: { participantId: string }) => e.participantId === room.participantId,
      );
      expect(zazaAfterTrivia.gamesPlayed).toBe(2);
      expect(zazaAfterTrivia.sessionPoints).toBeGreaterThan(10);

      // 3) Ending a scoreless game from intro with commitScores: true must NOT award free session points or wins
      const ptsBeforeScoreless = zazaAfterTrivia.sessionPoints;
      const winsBeforeScoreless = zazaAfterTrivia.wins;
      gmSocket.send({
        type: "room:start_game",
        gameId: "trivia",
        config: { mode: "teams", questionCount: 5, useRoomTeams: true },
      });
      await gmSocket.waitFor((m) => m.type === "room:snapshot" && m.activeGame?.view?.phase === "intro");
      const scorelessMark = gmSocket.mark();
      gmSocket.send({ type: "room:end_game", returnToLobby: true, commitScores: true });
      const afterScoreless = await gmSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.status === "lobby",
        { fromIndex: scorelessMark },
      );
      const zazaAfterScoreless = afterScoreless.sessionLeaderboard.find(
        (e: { participantId: string }) => e.participantId === room.participantId,
      );
      expect(zazaAfterScoreless.sessionPoints).toBe(ptsBeforeScoreless);
      expect(zazaAfterScoreless.wins).toBe(winsBeforeScoreless);
    } finally {
      for (const s of [gmSocket, p2Socket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: room roster cap (64 participants)                                   */
/* -------------------------------------------------------------------------- */

describe("room roster cap", () => {
  it("rejects brand-new joins past 64 participants while letting existing seats return", async () => {
    const { app } = await createTestApp({ disableRateLimit: true });
    try {
      const host = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Host", roomName: "Packed House" },
        })
      ).body;

      for (let i = 2; i <= 64; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: `/api/rooms/${host.roomCode}/join`,
          payload: { nickname: `Player ${i}` },
        });
        expect(res.statusCode).toBe(200);
      }

      const overflow = await injectJson(app, {
        method: "POST",
        url: `/api/rooms/${host.roomCode}/join`,
        payload: { nickname: "Too Many" },
      });
      expect(overflow.statusCode).toBe(409);
      expect(overflow.body.code).toBe("ROOM_FULL");

      // An existing seat can still reconnect to a full room.
      const reconnect = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${host.roomCode}/join`,
        payload: { nickname: "Host", deviceToken: host.deviceToken },
      });
      expect(reconnect.statusCode).toBe(200);
      expect(reconnect.body.reconnected).toBe(true);
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: club-create & room-join HTTP rate limits                            */
/* -------------------------------------------------------------------------- */

describe("club-create and room-join rate limits", () => {
  it("caps club profile creation at 20 per 5 minutes per IP and joins at 60 per minute per IP", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 20; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/club/profiles",
          payload: { handle: `club_${i}`, displayName: `Club ${i}`, pin: "1234" },
        });
        expect(res.statusCode).toBe(200);
      }
      const blockedProfile = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "club_over", displayName: "Over", pin: "1234" },
      });
      expect(blockedProfile.statusCode).toBe(429);
      expect(blockedProfile.body.code).toBe("RATE_LIMITED");

      for (let i = 0; i < 60; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/rooms/ZZZZ/join",
          payload: { nickname: `Guest ${i}` },
        });
        expect(res.statusCode).toBe(404);
      }
      const blockedJoin = await injectJson(app, {
        method: "POST",
        url: "/api/rooms/ZZZZ/join",
        payload: { nickname: "Guest Over" },
      });
      expect(blockedJoin.statusCode).toBe(429);
      expect(blockedJoin.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: RateLimiter key-flood hardening                                     */
/* -------------------------------------------------------------------------- */

describe("RateLimiter key-flood hardening", () => {
  const rule = { max: 2, windowMs: 60_000 };
  const base = 10_000_000;

  it("sweeps expired buckets to admit new keys without lifting an active block", () => {
    const limiter = new RateLimiter(true);
    // Pin one actively blocked bucket.
    limiter.check("victim", rule, base);
    limiter.check("victim", rule, base);
    expect(limiter.check("victim", rule, base).allowed).toBe(false);

    // Flood the table with thousands of stale buckets from 10 minutes ago.
    for (let i = 0; i < MAX_RATE_LIMIT_KEYS; i += 1) {
      limiter.check(`stale-${i}`, rule, base - 600_000);
    }

    // The active block survived the flood.
    expect(limiter.check("victim", rule, base + 1_000).allowed).toBe(false);

    // Expired buckets were swept, so a newcomer still gets in.
    const newcomer = limiter.check("newcomer", rule, base + 1_000);
    expect(newcomer.allowed).toBe(true);
  });

  it("fails closed when every slot is pinned by an active blocked bucket", () => {
    const limiter = new RateLimiter(true);
    for (let i = 0; i < MAX_RATE_LIMIT_KEYS; i += 1) {
      limiter.check(`busy-${i}`, rule, base);
      limiter.check(`busy-${i}`, rule, base);
      expect(limiter.check(`busy-${i}`, rule, base).allowed).toBe(false);
    }

    const intruder = limiter.check("intruder", rule, base);
    expect(intruder.allowed).toBe(false);
    expect(intruder.retryAfterSeconds).toBeGreaterThan(0);

    // Existing blocked buckets stay blocked instead of being evicted.
    expect(limiter.check("busy-0", rule, base).allowed).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: GM rescue hands host rights to the rescued GM (AUD-06)              */
/* -------------------------------------------------------------------------- */

describe("GM rescue host handover", () => {
  it("transfers host ownership to the rescued GM so the abandoned seat can be kicked", async () => {
    const { app } = await createTestApp({ gmClaimGraceMs: 250 });
    let hostSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const room = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Handover Room" },
        })
      ).body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      const initialSnap = await hostSocket.waitFor((m) => m.type === "room:snapshot");
      // Server-driven rescue countdown metadata (AUD-13).
      expect(initialSnap.room.gmClaimGraceMs).toBe(250);
      expect(typeof initialSnap.room.serverNow).toBe("number");
      expect(initialSnap.room.hostParticipantId).toBe(room.participantId);

      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      let mark = bobSocket.mark();
      hostSocket.close();
      const rescueSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" && typeof m.room.allGmsDisconnectedSince === "number",
        { fromIndex: mark },
      );
      const since = rescueSnap.room.allGmsDisconnectedSince as number;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(0, since + 250 - Date.now()) + 60),
      );

      mark = bobSocket.mark();
      bobSocket.send({ type: "room:claim_gm" });
      const claimedSnap = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          participantOf(m, bob.participantId)?.isGm === true &&
          m.room.hostParticipantId === bob.participantId,
        { fromIndex: mark },
      );
      expect(participantOf(claimedSnap, bob.participantId)?.isHost).toBe(true);
      expect(participantOf(claimedSnap, room.participantId)?.isHost).toBe(false);

      // The abandoned offline seat is now kickable by the rescued GM.
      mark = bobSocket.mark();
      bobSocket.send({ type: "room:kick_participant", targetParticipantId: room.participantId });
      const afterKick = await bobSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          !m.room.participants.some(
            (p: { id: string }) => p.id === room.participantId,
          ),
        { fromIndex: mark },
      );
      expect(
        afterKick.room.participants.some((p: { id: string }) => p.id === room.participantId),
      ).toBe(false);
    } finally {
      for (const s of [hostSocket, bobSocket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: Room Teams smart defaults for debate (CG-4 / QZ-09)                 */
/* -------------------------------------------------------------------------- */

describe("Room Teams smart defaults for debate", () => {
  it("defaults untouched debate configs to teams mode while preserving explicit solo intent", async () => {
    const registry = new ServerGameRegistry();
    registry.register(mockDebateModule);
    const { app } = await createApp({
      dbPath: ":memory:",
      secret: "test-secret",
      registry,
      logger: false,
    });
    let hostSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const room = (
        await injectJson<CreateRoomResponse>(app, {
          method: "POST",
          url: "/api/rooms",
          payload: { nickname: "Ada", roomName: "Debate Room" },
        })
      ).body;
      const bob = (
        await injectJson<JoinRoomResponse>(app, {
          method: "POST",
          url: `/api/rooms/${room.roomCode}/join`,
          payload: { nickname: "Bob" },
        })
      ).body;

      const { wsUrl } = await listen(app);
      hostSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(room.deviceToken)}`,
      );
      await hostSocket.waitFor((m) => m.type === "room:snapshot");
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${room.roomCode}?token=${encodeURIComponent(bob.deviceToken)}`,
      );
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      let mark = hostSocket.mark();
      hostSocket.send({ type: "room:update_teams", enabled: true });
      await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.roomTeams?.enabled === true,
        { fromIndex: mark },
      );

      // No explicit config -> Debate follows Room Teams into "teams" mode.
      mark = hostSocket.mark();
      hostSocket.send({ type: "room:select_game", gameId: "debate" });
      const debateSnap = await hostSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.selectedGameId === "debate",
        { fromIndex: mark },
      );
      expect(debateSnap.room.selectedGameConfig.mode).toBe("teams");

      // Explicit solo stays solo.
      mark = hostSocket.mark();
      hostSocket.send({
        type: "room:update_game_config",
        config: { mode: "solo", useRoomTeams: true, teamCount: 2 },
      });
      const soloSnap = await hostSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" &&
          m.room.selectedGameConfig?.mode === "solo" &&
          m.room.selectedGameConfig?.useRoomTeams === true,
        { fromIndex: mark },
      );
      expect(soloSnap.room.selectedGameConfig.mode).toBe("solo");

      // Opting out of Room Teams is preserved too.
      mark = hostSocket.mark();
      hostSocket.send({
        type: "room:update_game_config",
        config: { mode: "solo", useRoomTeams: false, teamCount: 2 },
      });
      const optOutSnap = await hostSocket.waitFor(
        (m) =>
          m.type === "room:snapshot" && m.room.selectedGameConfig?.useRoomTeams === false,
        { fromIndex: mark },
      );
      expect(optOutSnap.room.selectedGameConfig.useRoomTeams).toBe(false);
    } finally {
      for (const s of [hostSocket, bobSocket]) {
        if (s) closeSockets(s);
      }
      await app.close();
    }
  }, 15_000);
});

/* -------------------------------------------------------------------------- */
/* Tests: club all-time 0-point wins/podiums (AUD-03)                         */
/* -------------------------------------------------------------------------- */

describe("club all-time leaderboard 0-point standings", () => {
  it("does not award wins or podiums for 0-score standings", async () => {
    const { app, db, clubService } = await createTestApp();
    try {
      const { profile } = await clubService.createProfile({
        handle: "zero_hero",
        displayName: "Zero Hero",
        pin: "1234",
      });
      const now = Date.now();
      db.insert(rooms)
        .values({
          id: "room_zero",
          code: "ZERO1",
          name: "Zero Room",
          status: "closed",
          sessionScoringMode: "placement",
          hostParticipantId: null,
          roomTeamsJson: null,
          reactionAudioMode: "tv_only",
          createdAt: now,
          closedAt: now,
        })
        .run();
      db.insert(gameResults)
        .values({
          id: "res_zero",
          roomId: "room_zero",
          gameId: "trivia",
          standingsJson: JSON.stringify([
            {
              participantId: "p1",
              clubProfileId: profile.id,
              nickname: "Zero Hero",
              rawScore: 0,
              rank: 1,
              sessionPointsAwarded: 0,
            },
            {
              participantId: "p2",
              clubProfileId: null,
              nickname: "Ghost",
              rawScore: 0,
              rank: 1,
              sessionPointsAwarded: 0,
            },
          ]),
          summary: "Scoreless game",
          finishedAt: now,
        })
        .run();

      const lb = await injectJson<{ leaderboard: ClubLeaderboardEntry[] }>(app, {
        method: "GET",
        url: "/api/club/leaderboard",
      });
      const entry = lb.body.leaderboard.find((e) => e.handle === "zero_hero");
      expect(entry?.gamesPlayed).toBe(1);
      expect(entry?.wins).toBe(0);
      expect(entry?.podiums).toBe(0);
      expect(entry?.gameBreakdown[0]?.wins).toBe(0);
      expect(entry?.gameBreakdown[0]?.podiums).toBe(0);

      const stats = await injectJson<{ stats: ClubLeaderboardEntry }>(app, {
        method: "GET",
        url: `/api/club/profiles/${profile.id}/stats`,
      });
      expect(stats.body.stats.wins).toBe(0);
      expect(stats.body.stats.podiums).toBe(0);

      // A positive score still earns the win and podium.
      db.insert(gameResults)
        .values({
          id: "res_scored",
          roomId: "room_zero",
          gameId: "trivia",
          standingsJson: JSON.stringify([
            {
              participantId: "p1",
              clubProfileId: profile.id,
              nickname: "Zero Hero",
              rawScore: 7,
              rank: 1,
              sessionPointsAwarded: 10,
            },
          ]),
          summary: "Scored game",
          finishedAt: now + 1,
        })
        .run();

      const lbAfter = await injectJson<{ leaderboard: ClubLeaderboardEntry[] }>(app, {
        method: "GET",
        url: "/api/club/leaderboard",
      });
      const scoredEntry = lbAfter.body.leaderboard.find((e) => e.handle === "zero_hero");
      expect(scoredEntry?.gamesPlayed).toBe(2);
      expect(scoredEntry?.wins).toBe(1);
      expect(scoredEntry?.podiums).toBe(1);
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: trustProxy resolution (AUD-08)                                      */
/* -------------------------------------------------------------------------- */

describe("trustProxy resolution", () => {
  it("trusts loopback proxies by default, ignores LAN X-Forwarded-For spoofing, and honours TRUST_PROXY overrides", async () => {
    const previous = process.env.TRUST_PROXY;
    const create = (
      app: FastifyInstance,
      handle: string,
      forwardedFor: string,
      remoteAddress?: string,
    ) =>
      injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle, displayName: "Proxy Test", pin: "1234" },
        headers: { "x-forwarded-for": forwardedFor },
        ...(remoteAddress ? { remoteAddress } : {}),
      });

    try {
      delete process.env.TRUST_PROXY;
      const trusted = (await createTestApp()).app;
      try {
        // Loopback reverse proxy is trusted: each forwarded client gets its own bucket.
        for (let i = 0; i < 20; i += 1) {
          const res = await create(trusted, `fwd_a_${i}`, "203.0.113.10");
          expect(res.statusCode).toBe(200);
        }
        const blocked = await create(trusted, "fwd_a_over", "203.0.113.10");
        expect(blocked.statusCode).toBe(429);
        expect(blocked.body.code).toBe("RATE_LIMITED");
        const otherClient = await create(trusted, "fwd_b_1", "203.0.113.11");
        expect(otherClient.statusCode).toBe(200);

        // LAN phones on 192.168.x.x are NOT trusted proxies: spoofing XFF cannot mint buckets.
        for (let i = 0; i < 20; i += 1) {
          const res = await create(
            trusted,
            `lan_spoof_${i}`,
            `198.51.100.${i + 1}`,
            "192.168.1.50",
          );
          expect(res.statusCode).toBe(200);
        }
        const lanBlocked = await create(
          trusted,
          "lan_spoof_over",
          "198.51.100.250",
          "192.168.1.50",
        );
        expect(lanBlocked.statusCode).toBe(429);
        expect(lanBlocked.body.code).toBe("RATE_LIMITED");
      } finally {
        await trusted.close();
      }

      process.env.TRUST_PROXY = "true";
      const blanket = (await createTestApp()).app;
      try {
        for (let i = 0; i < 21; i += 1) {
          const res = await create(
            blanket,
            `blanket_${i}`,
            `203.0.113.${i + 1}`,
            "192.168.1.50",
          );
          expect(res.statusCode).toBe(200);
        }
      } finally {
        await blanket.close();
      }

      process.env.TRUST_PROXY = "false";
      const untrusted = (await createTestApp()).app;
      try {
        for (let i = 0; i < 20; i += 1) {
          await create(untrusted, `raw_${i}`, `198.51.100.${i + 1}`);
        }
        // With trustProxy off, spoofed forwarded headers cannot mint new buckets.
        const blocked = await create(untrusted, "raw_over", "198.51.100.250");
        expect(blocked.statusCode).toBe(429);
        expect(blocked.body.code).toBe("RATE_LIMITED");
      } finally {
        await untrusted.close();
      }
    } finally {
      if (previous === undefined) {
        delete process.env.TRUST_PROXY;
      } else {
        process.env.TRUST_PROXY = previous;
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: signing secret resolution (CORE-01)                                 */
/* -------------------------------------------------------------------------- */

describe("signing secret resolution", () => {
  it("never falls back to a shared public secret when options/env are blank", async () => {
    const prevRaucous = process.env.RAUCOUS_SECRET;
    const prevGaggle = process.env.GAGGLE_SECRET;
    delete process.env.RAUCOUS_SECRET;
    delete process.env.GAGGLE_SECRET;
    const first = await createTestApp({ secret: "" });
    const second = await createTestApp({ secret: "   " });
    try {
      const registered = await injectJson(first.app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "secret_user", displayName: "Secret User", pin: "2468" },
      });
      expect(registered.statusCode).toBe(200);
      const token = registered.body.token as string;

      const meFirst = await injectJson(first.app, {
        method: "GET",
        url: "/api/club/me",
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(meFirst.statusCode).toBe(200);
      expect((meFirst.body.profile as { id?: string } | null)?.id).toBe(
        (registered.body.profile as { id?: string }).id,
      );

      // A different random per-process/per-instance secret rejects the token.
      const meSecond = await injectJson(second.app, {
        method: "GET",
        url: "/api/club/me",
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(meSecond.statusCode).toBe(200);
      expect(meSecond.body.profile).toBeNull();
    } finally {
      await first.app.close();
      await second.app.close();
      if (prevRaucous === undefined) delete process.env.RAUCOUS_SECRET;
      else process.env.RAUCOUS_SECRET = prevRaucous;
      if (prevGaggle === undefined) delete process.env.GAGGLE_SECRET;
      else process.env.GAGGLE_SECRET = prevGaggle;
    }
  });

  it("whitespace env secrets are treated as unset", async () => {
    const prevRaucous = process.env.RAUCOUS_SECRET;
    const prevGaggle = process.env.GAGGLE_SECRET;
    process.env.RAUCOUS_SECRET = "   ";
    delete process.env.GAGGLE_SECRET;
    const first = await createTestApp({ secret: "" });
    const second = await createTestApp({ secret: "" });
    try {
      const registered = await injectJson(first.app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "blank_env", displayName: "Blank Env", pin: "1234" },
      });
      expect(registered.statusCode).toBe(200);
      const meSecond = await injectJson(second.app, {
        method: "GET",
        url: "/api/club/me",
        headers: { Authorization: `Bearer ${registered.body.token as string}` },
      });
      expect((meSecond.body.profile as unknown) ?? null).toBeNull();
    } finally {
      await first.app.close();
      await second.app.close();
      if (prevRaucous === undefined) delete process.env.RAUCOUS_SECRET;
      else process.env.RAUCOUS_SECRET = prevRaucous;
      if (prevGaggle === undefined) delete process.env.GAGGLE_SECRET;
      else process.env.GAGGLE_SECRET = prevGaggle;
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: club PIN brute-force lockout (CORE-04)                              */
/* -------------------------------------------------------------------------- */

describe("club PIN lockout", () => {
  it("locks out after 10 failed attempts, returns 429 while locked, and resets on expiry/success", async () => {
    const { app, db } = await createTestApp({ disableRateLimit: true });
    try {
      const created = await injectJson(app, {
        method: "POST",
        url: "/api/club/profiles",
        payload: { handle: "pin_lock", displayName: "Lock Test", pin: "2468" },
      });
      expect(created.statusCode).toBe(200);

      for (let i = 0; i < 10; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/club/login",
          payload: { handle: "pin_lock", pin: "0000" },
        });
        expect(res.statusCode).toBe(401);
      }

      const locked = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "pin_lock", pin: "2468" },
      });
      expect(locked.statusCode).toBe(429);
      expect(locked.body.code).toBe("RATE_LIMITED");

      const lockedRow = db
        .select()
        .from(clubProfiles)
        .where(eq(clubProfiles.handle, "pin_lock"))
        .get();
      expect(lockedRow?.failedLoginAttempts).toBe(10);
      expect(lockedRow?.lockedUntil).toBeGreaterThan(Date.now());

      // Expire the lockout: a wrong attempt resets the counter to 1 and clears lockedUntil.
      db.update(clubProfiles)
        .set({ lockedUntil: Date.now() - 1_000 })
        .where(eq(clubProfiles.handle, "pin_lock"))
        .run();
      const wrongAfterExpiry = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "pin_lock", pin: "0000" },
      });
      expect(wrongAfterExpiry.statusCode).toBe(401);
      const afterExpiryRow = db
        .select()
        .from(clubProfiles)
        .where(eq(clubProfiles.handle, "pin_lock"))
        .get();
      expect(afterExpiryRow?.failedLoginAttempts).toBe(1);
      expect(afterExpiryRow?.lockedUntil).toBeNull();

      const success = await injectJson(app, {
        method: "POST",
        url: "/api/club/login",
        payload: { handle: "pin_lock", pin: "2468" },
      });
      expect(success.statusCode).toBe(200);
      const resetRow = db
        .select()
        .from(clubProfiles)
        .where(eq(clubProfiles.handle, "pin_lock"))
        .get();
      expect(resetRow?.failedLoginAttempts).toBe(0);
      expect(resetRow?.lockedUntil).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("rejects malformed stored PIN hashes without throwing", () => {
    expect(verifyPin("1234", "salt:")).toBe(false);
    expect(verifyPin("1234", "salt:zz")).toBe(false);
    expect(verifyPin("1234", "salt:not-hex-at-all")).toBe(false);
    expect(verifyPin("1234", ":abcd")).toBe(false);
    expect(verifyPin("1234", hashPin("1234"))).toBe(true);
    expect(verifyPin("0000", hashPin("1234"))).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: non-upgrade /ws/* returns 426 (CORE-17)                             */
/* -------------------------------------------------------------------------- */

describe("WebSocket upgrade requirement", () => {
  it("returns 426 UPGRADE_REQUIRED for plain HTTP GET /ws/tv and /ws/rooms/:code", async () => {
    const { app } = await createTestApp();
    try {
      const tv = await injectJson(app, { method: "GET", url: "/ws/tv" });
      expect(tv.statusCode).toBe(426);
      expect(tv.body).toEqual({ error: "Expected WebSocket upgrade", code: "UPGRADE_REQUIRED" });

      const room = await injectJson(app, { method: "GET", url: "/ws/rooms/ABCD" });
      expect(room.statusCode).toBe(426);
      expect(room.body).toEqual({
        error: "Expected WebSocket upgrade",
        code: "UPGRADE_REQUIRED",
      });
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: WS connection caps (CORE-03)                                        */
/* -------------------------------------------------------------------------- */

describe("WebSocket connection caps", () => {
  it("caps participant sockets at 6 and stage sockets at 8 with 4008 TOO_MANY_CONNECTIONS", async () => {
    const { app } = await createTestApp();
    const sockets: TestSocket[] = [];
    const overflow: TestSocket[] = [];
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Host" },
      });
      const roomCode = created.body.roomCode;
      const token = created.body.deviceToken;
      const { wsUrl } = await listen(app);

      for (let i = 0; i < 6; i += 1) {
        const socket = await connectSocket(
          `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(token)}`,
        );
        await socket.waitFor((m) => m.type === "room:snapshot");
        sockets.push(socket);
      }
      const extraParticipant = await connectSocket(
        `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(token)}`,
      );
      overflow.push(extraParticipant);
      expect(await extraParticipant.waitForClose()).toBe(4008);

      for (let i = 0; i < 8; i += 1) {
        const socket = await connectSocket(`${wsUrl}/ws/rooms/${roomCode}?mode=stage`);
        await socket.waitFor((m) => m.type === "room:snapshot");
        sockets.push(socket);
      }
      const extraStage = await connectSocket(`${wsUrl}/ws/rooms/${roomCode}?mode=stage`);
      overflow.push(extraStage);
      expect(await extraStage.waitForClose()).toBe(4008);
    } finally {
      closeSockets(...sockets, ...overflow);
      await app.close();
    }
  });

  it("caps waiting TV sockets at 256 in TvPairingHub with 4008 TOO_MANY_CONNECTIONS", () => {
    const hub = new TvPairingHub();
    try {
      const makeSocket = () => {
        const closed: { code?: number; reason?: string } = {};
        return {
          closed,
          socket: {
            readyState: 1,
            send: () => {},
            close: (code?: number, reason?: string) => {
              closed.code = code;
              closed.reason = reason;
            },
          },
        };
      };
      for (let i = 0; i < 256; i += 1) {
        const { socket } = makeSocket();
        expect(hub.attachTvSocket(socket)).toBeTruthy();
      }
      const overflow = makeSocket();
      expect(hub.attachTvSocket(overflow.socket)).toBeNull();
      expect(overflow.closed).toEqual({ code: 4008, reason: "TOO_MANY_CONNECTIONS" });
    } finally {
      hub.shutdown();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: TV pairing rate limits (CORE-05)                                    */
/* -------------------------------------------------------------------------- */

describe("TV pairing rate limits", () => {
  it("limits status at 30/min, pair at 15/min, and /ws/tv upgrades at 20/min per IP", async () => {
    const { app } = await createTestApp();
    const tvSockets: TestSocket[] = [];
    try {
      for (let i = 0; i < 30; i += 1) {
        const res = await injectJson(app, { method: "GET", url: "/api/tv/ZZZZ" });
        expect(res.statusCode).toBe(404);
      }
      const statusBlocked = await injectJson(app, { method: "GET", url: "/api/tv/ZZZZ" });
      expect(statusBlocked.statusCode).toBe(429);
      expect(statusBlocked.body.code).toBe("RATE_LIMITED");

      for (let i = 0; i < 15; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/tv/ZZZZ/pair",
          payload: { roomCode: "ABCD" },
        });
        expect(res.statusCode).toBe(404);
      }
      const pairBlocked = await injectJson(app, {
        method: "POST",
        url: "/api/tv/ZZZZ/pair",
        payload: { roomCode: "ABCD" },
      });
      expect(pairBlocked.statusCode).toBe(429);
      expect(pairBlocked.body.code).toBe("RATE_LIMITED");

      const { wsUrl } = await listen(app);
      for (let i = 0; i < 20; i += 1) {
        const socket = await connectSocket(`${wsUrl}/ws/tv`);
        await socket.waitFor((m) => m.type === "tv:ready");
        tvSockets.push(socket);
      }
      await expect(connectSocket(`${wsUrl}/ws/tv`)).rejects.toThrow(/WebSocket connection failed/);
    } finally {
      closeSockets(...tvSockets);
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: room WebSocket rate limits (CF-WS-DO-01)                            */
/* -------------------------------------------------------------------------- */

describe("room WebSocket rate limits", () => {
  it("caps /ws/rooms/:code at 40/min per IP per normalized room code", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 40; i += 1) {
        const code = i % 2 === 0 ? "ABCD" : "abcd";
        const res = await injectJson(app, {
          method: "GET",
          url: `/ws/rooms/${code}?mode=stage`,
          headers: { upgrade: "websocket" },
        });
        expect(res.statusCode).toBe(426);
      }
      const blocked = await injectJson(app, {
        method: "GET",
        url: "/ws/rooms/ABCD?mode=stage",
        headers: { upgrade: "websocket" },
      });
      expect(blocked.statusCode).toBe(429);
      expect(blocked.body.code).toBe("RATE_LIMITED");

      // Another room code from the same IP keeps its own budget.
      const otherRoom = await injectJson(app, {
        method: "GET",
        url: "/ws/rooms/WXYZ?mode=stage",
        headers: { upgrade: "websocket" },
      });
      expect(otherRoom.statusCode).toBe(426);
    } finally {
      await app.close();
    }
  });

  it("caps /ws/rooms/:code at 240/min per IP across all rooms", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 240; i += 1) {
        const code = `R${String(i).padStart(3, "0")}`;
        const res = await injectJson(app, {
          method: "GET",
          url: `/ws/rooms/${code}?mode=stage`,
          headers: { upgrade: "websocket" },
        });
        expect(res.statusCode).toBe(426);
      }
      const blocked = await injectJson(app, {
        method: "GET",
        url: "/ws/rooms/R999?mode=stage",
        headers: { upgrade: "websocket" },
      });
      expect(blocked.statusCode).toBe(429);
      expect(blocked.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: tie-aware previousRank (CORE-16)                                    */
/* -------------------------------------------------------------------------- */

describe("tie-aware previousRank", () => {
  it("shares previousRank when sessionPoints were tied before the next game", async () => {
    const { app } = await createTestApp();
    let adaSocket: TestSocket | undefined;
    let bobSocket: TestSocket | undefined;
    try {
      const created = await injectJson<CreateRoomResponse>(app, {
        method: "POST",
        url: "/api/rooms",
        payload: { nickname: "Ada" },
      });
      const roomCode = created.body.roomCode;
      const adaId = created.body.participantId;
      const joined = await injectJson<JoinRoomResponse>(app, {
        method: "POST",
        url: `/api/rooms/${roomCode}/join`,
        payload: { nickname: "Bob" },
      });
      const bobId = joined.body.participantId;
      const { wsUrl } = await listen(app);
      adaSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(created.body.deviceToken)}`,
      );
      bobSocket = await connectSocket(
        `${wsUrl}/ws/rooms/${roomCode}?token=${encodeURIComponent(joined.body.deviceToken)}`,
      );
      await adaSocket.waitFor((m) => m.type === "room:snapshot");
      await bobSocket.waitFor((m) => m.type === "room:snapshot");

      let mark = adaSocket.mark();
      adaSocket.send({ type: "room:update_settings", sessionScoringMode: "raw" });
      await adaSocket.waitFor(
        (m) => m.type === "room:snapshot" && m.room.sessionScoringMode === "raw",
        { fromIndex: mark },
      );

      const playGame = async (adaGuesses: number, bobGuesses: number, history: number) => {
        mark = bobSocket!.mark();
        adaSocket!.send({ type: "room:start_game", gameId: "mock-secret" });
        await bobSocket!.waitFor(
          (m) => m.type === "room:snapshot" && m.activeGame !== null,
          { fromIndex: mark },
        );
        let total = 0;
        for (let i = 0; i < adaGuesses; i += 1) {
          mark = bobSocket!.mark();
          total += 1;
          adaSocket!.send({ type: "game:action", action: { type: "guess", value: "x" } });
          await bobSocket!.waitFor(
            (m) => m.type === "game:update" && m.view?.guessesCount === total,
            { fromIndex: mark },
          );
        }
        for (let i = 0; i < bobGuesses; i += 1) {
          mark = bobSocket!.mark();
          total += 1;
          bobSocket!.send({ type: "game:action", action: { type: "guess", value: "x" } });
          await bobSocket!.waitFor(
            (m) => m.type === "game:update" && m.view?.guessesCount === total,
            { fromIndex: mark },
          );
        }
        mark = bobSocket!.mark();
        adaSocket!.send({ type: "game:action", action: { type: "finish" } });
        const snap = await bobSocket!.waitFor(
          (m) =>
            m.type === "room:snapshot" &&
            m.activeGame !== null &&
            m.room.gameHistoryCount === history,
          { fromIndex: mark },
        );
        const endMark = bobSocket!.mark();
        adaSocket!.send({ type: "room:end_game" });
        await bobSocket!.waitFor(
          (m) => m.type === "room:snapshot" && m.room.status === "lobby" && !m.activeGame,
          { fromIndex: endMark },
        );
        return snap;
      };

      // Game 1: 1 guess each -> raw mode awards 1 point to both (tied in session points).
      const afterGame1 = await playGame(1, 1, 1);
      const entries1 = afterGame1.sessionLeaderboard as AnyMessage[];
      expect(entries1.find((e) => e.participantId === adaId)?.sessionPoints).toBe(1);
      expect(entries1.find((e) => e.participantId === bobId)?.sessionPoints).toBe(1);
      expect(entries1.find((e) => e.participantId === adaId)?.rank).toBe(1);
      expect(entries1.find((e) => e.participantId === bobId)?.rank).toBe(1);

      // Game 2: prior standings were tied at 1 point -> both must share previousRank 1.
      const afterGame2 = await playGame(1, 0, 2);
      const entries2 = afterGame2.sessionLeaderboard as AnyMessage[];
      expect(entries2.find((e) => e.participantId === adaId)?.previousRank).toBe(1);
      expect(entries2.find((e) => e.participantId === bobId)?.previousRank).toBe(1);
    } finally {
      if (adaSocket) closeSockets(adaSocket);
      if (bobSocket) closeSockets(bobSocket);
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: SQLite additive migrations                                          */
/* -------------------------------------------------------------------------- */

describe("SQLite additive migrations", () => {
  it("adds closed_at (plus the other late columns) to a pre-existing rooms table", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "raucous-migrate-"));
    const dbPath = path.join(dir, "legacy.db");
    try {
      // Legacy rooms table that predates host_participant_id, room_teams_json,
      // reaction_audio_mode and closed_at.
      const legacy = new Database(dbPath);
      legacy.exec(`
        CREATE TABLE rooms (
          id TEXT PRIMARY KEY NOT NULL,
          code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          status TEXT NOT NULL,
          session_scoring_mode TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      legacy.close();

      const handle = createDatabase(dbPath);
      const columns = (
        handle.sqlite.prepare("PRAGMA table_info(rooms)").all() as Array<{ name: string }>
      ).map((c) => c.name);
      expect(columns).toContain("closed_at");
      expect(columns).toContain("host_participant_id");
      expect(columns).toContain("room_teams_json");
      expect(columns).toContain("reaction_audio_mode");

      // Writing a room with closed_at succeeds against the migrated table.
      handle.sqlite
        .prepare(
          `INSERT INTO rooms (id, code, name, status, session_scoring_mode, created_at, closed_at)
           VALUES ('r1', 'ABCD', 'Legacy Room', 'closed', 'placement', 1, 2)`,
        )
        .run();
      handle.close();

      // Re-opening is idempotent: closed_at is not duplicated.
      const reopened = createDatabase(dbPath);
      const reopenedCols = (
        reopened.sqlite.prepare("PRAGMA table_info(rooms)").all() as Array<{ name: string }>
      ).map((c) => c.name);
      expect(reopenedCols.filter((name) => name === "closed_at")).toHaveLength(1);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: pack-write & room-preview rate limits                               */
/* -------------------------------------------------------------------------- */

describe("pack-write and room-preview rate limits", () => {
  it("caps pack mutations at 60 per minute per IP across create/update/delete/import", async () => {
    const { app } = await createTestApp();
    try {
      const created = await injectJson<ContentPackFull>(app, {
        method: "POST",
        url: "/api/packs",
        payload: {
          gameId: "trivia",
          title: "Rate Limit Deck",
          description: "Pack-write rate limit fixture",
          category: "Custom",
          items: [{ type: "true_false", prompt: "Raucous is loud?", correctBool: true }],
        },
      });
      expect(created.statusCode).toBe(200);

      // Update and import share the same 60/min pack-write bucket.
      for (let i = 0; i < 59; i += 1) {
        const res = await injectJson(app, {
          method: "PUT",
          url: `/api/packs/${created.body.id}`,
          payload: { title: `Rate Limit Deck ${i}` },
        });
        expect(res.statusCode).toBe(200);
      }

      const blockedImport = await injectJson(app, {
        method: "POST",
        url: "/api/packs/import",
        payload: {
          gameId: "trivia",
          title: "Blocked Import",
          items: [{ type: "true_false", prompt: "Blocked?", correctBool: true }],
        },
      });
      expect(blockedImport.statusCode).toBe(429);
      expect(blockedImport.body.code).toBe("RATE_LIMITED");

      const blockedDelete = await injectJson(app, {
        method: "DELETE",
        url: `/api/packs/${created.body.id}`,
      });
      expect(blockedDelete.statusCode).toBe(429);
      expect(blockedDelete.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });

  it("caps room previews at 120 per minute per IP", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 120; i += 1) {
        const res = await injectJson(app, { method: "GET", url: "/api/rooms/ZZZZ" });
        expect(res.statusCode).toBe(404);
      }
      const blocked = await injectJson(app, { method: "GET", url: "/api/rooms/ZZZZ" });
      expect(blocked.statusCode).toBe(429);
      expect(blocked.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });

  it("keys the join rate-limit bucket on the normalized room code", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 60; i += 1) {
        const res = await injectJson(app, {
          method: "POST",
          url: "/api/rooms/ZZZZ/join",
          payload: { nickname: `Guest ${i}` },
        });
        expect(res.statusCode).toBe(404);
      }
      // A differently punctuated/cased spelling of the same code shares the bucket.
      const blocked = await injectJson(app, {
        method: "POST",
        url: "/api/rooms/zz-zz/join",
        payload: { nickname: "Guest Over" },
      });
      expect(blocked.statusCode).toBe(429);
      expect(blocked.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: club-read & pack-read rate limits (RATE-LB-02)                      */
/* -------------------------------------------------------------------------- */

describe("club-read and pack-read rate limits", () => {
  it("caps leaderboard + profile stats reads at 60 per minute per IP", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 59; i += 1) {
        const res = await injectJson(app, { method: "GET", url: "/api/club/leaderboard" });
        expect(res.statusCode).toBe(200);
      }
      const stats = await injectJson(app, {
        method: "GET",
        url: "/api/club/profiles/missing-profile/stats",
      });
      expect(stats.statusCode).toBe(404);

      const blockedLeaderboard = await injectJson(app, {
        method: "GET",
        url: "/api/club/leaderboard",
      });
      expect(blockedLeaderboard.statusCode).toBe(429);
      expect(blockedLeaderboard.body.code).toBe("RATE_LIMITED");

      const blockedStats = await injectJson(app, {
        method: "GET",
        url: "/api/club/profiles/missing-profile/stats",
      });
      expect(blockedStats.statusCode).toBe(429);
      expect(blockedStats.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });

  it("caps pack list + pack detail reads at 120 per minute per IP", async () => {
    const { app } = await createTestApp();
    try {
      for (let i = 0; i < 119; i += 1) {
        const res = await injectJson(app, { method: "GET", url: "/api/packs" });
        expect(res.statusCode).toBe(200);
      }
      const detail = await injectJson(app, { method: "GET", url: "/api/packs/missing-pack" });
      expect(detail.statusCode).toBe(404);

      const blockedList = await injectJson(app, { method: "GET", url: "/api/packs" });
      expect(blockedList.statusCode).toBe(429);
      expect(blockedList.body.code).toBe("RATE_LIMITED");

      const blockedDetail = await injectJson(app, {
        method: "GET",
        url: "/api/packs/missing-pack",
      });
      expect(blockedDetail.statusCode).toBe(429);
      expect(blockedDetail.body.code).toBe("RATE_LIMITED");
    } finally {
      await app.close();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Tests: JSON 404 parity                                                     */
/* -------------------------------------------------------------------------- */

describe("JSON 404 parity", () => {
  it("answers unmatched /api, /ws and client routes with JSON 404 when no static build is mounted", async () => {
    const { app } = await createTestApp();
    try {
      for (const url of ["/api/does-not-exist", "/api", "/ws/unknown", "/ws", "/room/ABCD"]) {
        const res = await injectJson(app, { method: "GET", url });
        expect(res.statusCode).toBe(404);
        expect(res.body).toEqual({ error: "Not found", code: "NOT_FOUND" });
      }
      const postRes = await injectJson(app, { method: "POST", url: "/api/nope" });
      expect(postRes.statusCode).toBe(404);
      expect(postRes.body).toEqual({ error: "Not found", code: "NOT_FOUND" });
    } finally {
      await app.close();
    }
  });
});
