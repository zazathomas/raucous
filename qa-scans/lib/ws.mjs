/**
 * Raw WebSocket room client & multi-player table helper.
 * Records every parsed and raw incoming frame for deterministic secret & state audits.
 */
import { WS_BASE, makeRoomCode, sleep } from "./config.mjs";
import { joinRoom } from "./api.mjs";

export class RoomClient {
  constructor(label, roomCode, token, { stage = false } = {}) {
    this.label = label;
    this.roomCode = roomCode;
    this.token = token;
    this.stage = stage;
    this.ws = null;
    this.frames = [];
    this.rawFrames = [];
    this.errors = [];
    this.toasts = [];
    this.reactions = [];
    this.wheelSpins = [];
    this.cues = [];
    this.snapshot = null;
    this.self = null;
    this.room = null;
    this.activeGame = null;
    this.view = null;
    this.timers = [];
    this.leaderboard = null;
    this.isFinished = false;
    this.sessionLeaderboard = null;
    this.sessionTeamLeaderboard = null;
    this.closed = false;
    this.closeCode = null;
    this.closeReason = "";
    this._waiters = [];
  }

  connect(timeoutMs = 8000) {
    const url = this.stage
      ? `${WS_BASE}/ws/rooms/${encodeURIComponent(this.roomCode)}?mode=stage`
      : `${WS_BASE}/ws/rooms/${encodeURIComponent(this.roomCode)}?token=${encodeURIComponent(this.token || "")}`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener("message", (ev) => {
      const raw = typeof ev.data === "string" ? ev.data : String(ev.data);
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        this.errors.push({ code: "PARSE_ERROR", message: raw.slice(0, 120) });
        return;
      }
      const at = Date.now();
      this.frames.push(msg);
      this.rawFrames.push({ at, raw, msg });
      this._absorb(msg);
      this._notify();
    });

    this.ws.addEventListener("close", (ev) => {
      this.closed = true;
      this.closeCode = ev.code;
      this.closeReason = ev.reason || "";
      this._notify();
    });

    this.ws.addEventListener("error", () => {
      this.errors.push({ code: "WS_ERROR", message: "WebSocket error event" });
      this._notify();
    });

    return this.waitFor((c) => c.self !== null || c.closed, timeoutMs, `${this.label} connect`);
  }

  _absorb(msg) {
    if (msg.type === "room:snapshot") {
      this.snapshot = msg;
      this.self = msg.self;
      this.room = msg.room;
      this.sessionLeaderboard = msg.sessionLeaderboard;
      this.sessionTeamLeaderboard = msg.sessionTeamLeaderboard ?? null;
      this.activeGame = msg.activeGame;
      if (msg.activeGame) {
        this.view = msg.activeGame.view;
        this.timers = msg.activeGame.timers || [];
        this.leaderboard = msg.activeGame.leaderboard;
        this.isFinished = msg.activeGame.isFinished;
      } else {
        this.view = null;
        this.timers = [];
        this.leaderboard = null;
        this.isFinished = false;
      }
    } else if (msg.type === "game:update") {
      this.view = msg.view;
      this.timers = msg.timers || [];
      this.leaderboard = msg.leaderboard;
      this.isFinished = msg.isFinished;
      if (this.activeGame) {
        this.activeGame = {
          ...this.activeGame,
          gameId: msg.gameId,
          view: msg.view,
          leaderboard: msg.leaderboard,
          isFinished: msg.isFinished,
          timers: msg.timers || [],
        };
      }
    } else if (msg.type === "error") {
      this.errors.push({ code: msg.code, message: msg.message, at: Date.now() });
    } else if (msg.type === "room:toast") {
      this.toasts.push(msg);
    } else if (msg.type === "room:reaction") {
      this.reactions.push(msg);
    } else if (msg.type === "room:wheel_spin") {
      this.wheelSpins.push(msg);
    } else if (msg.type === "cue:sound") {
      this.cues.push(msg.cue);
    }
  }

  _notify() {
    const pending = this._waiters;
    this._waiters = [];
    for (const w of pending) {
      let ok = false;
      try {
        ok = Boolean(w.pred(this));
      } catch {
        ok = false;
      }
      if (ok) {
        clearTimeout(w.timer);
        w.resolve(true);
      } else {
        this._waiters.push(w);
      }
    }
  }

  send(msg) {
    if (!this.ws || this.ws.readyState !== 1) {
      throw new Error(`[${this.label}] cannot send while readyState=${this.ws?.readyState}`);
    }
    this.ws.send(JSON.stringify(msg));
  }

  action(action) {
    this.send({ type: "game:action", action });
  }

  waitFor(pred, timeoutMs = 6000, label = "condition") {
    try {
      if (pred(this)) return Promise.resolve(true);
    } catch {
      /* ignore */
    }
    return new Promise((resolve) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => {
        this._waiters = this._waiters.filter((x) => x !== w);
        resolve(false);
      }, timeoutMs);
      this._waiters.push(w);
    });
  }

  waitView(pred, timeoutMs = 6000, label = "view") {
    return this.waitFor((c) => c.view !== null && pred(c.view, c), timeoutMs, label);
  }

  waitPhase(phase, timeoutMs = 7000) {
    return this.waitView((v) => v?.phase === phase, timeoutMs, `phase=${phase}`);
  }

  async sendExpectError(msg, timeoutMs = 4000) {
    const before = this.errors.length;
    this.send(msg);
    const got = await this.waitFor((c) => c.errors.length > before, timeoutMs, "error frame");
    return got ? this.errors[this.errors.length - 1] : null;
  }

  async actExpectError(action, timeoutMs = 4000) {
    return this.sendExpectError({ type: "game:action", action }, timeoutMs);
  }

  async actAndWait(action, pred, timeoutMs = 5000) {
    const before = this.frames.length;
    this.action(action);
    if (pred) return this.waitView(pred, timeoutMs);
    return this.waitFor((c) => c.frames.length > before, timeoutMs);
  }

  markFrameIndex() {
    return this.rawFrames.length;
  }

  close() {
    try {
      if (this.ws) this.ws.close();
    } catch {
      /* ignore */
    }
    this.closed = true;
  }
}

/**
 * Creates a room, joins players, connects raw WS clients (+ optional stage),
 * and registers everything with the FixtureTracker.
 */
export async function setupRoomTable(tracker, { tag = "X", roomName = "QA Scan Table", names = ["Host", "P2", "P3"], stage = true, roomCode = null } = {}) {
  const code = roomCode || makeRoomCode(tag);
  const hostRest = await tracker.createRoom(code, names[0], { roomName });
  const seats = [{ nickname: names[0], isHost: true, ...hostRest }];

  for (const nick of names.slice(1)) {
    const joined = await joinRoom(code, nick);
    seats.push({ nickname: nick, isHost: false, ...joined });
  }

  const clients = [];
  for (const s of seats) {
    const c = tracker.trackClient(new RoomClient(s.nickname, code, s.deviceToken));
    await c.connect();
    clients.push(c);
  }

  let stageClient = null;
  if (stage) {
    stageClient = tracker.trackClient(new RoomClient("stage", code, null, { stage: true }));
    await stageClient.connect();
  }

  const byId = new Map();
  const byName = new Map();
  seats.forEach((s, i) => {
    byId.set(s.participantId, clients[i]);
    byName.set(s.nickname, clients[i]);
  });

  await sleep(120);

  return {
    roomCode: code,
    seats,
    clients,
    host: clients[0],
    guests: clients.slice(1),
    stage: stageClient,
    all: stageClient ? [...clients, stageClient] : [...clients],
    byId,
    byName,
  };
}
