/**
 * REST client and fixture lifecycle tracker (packs + rooms).
 * Ensures every suite cleans up ONLY the packs/rooms it created.
 */
import { BASE_URL, sleep } from "./config.mjs";

export async function req(pathname, opts = {}) {
  const url = `${BASE_URL}${pathname}`;
  const headers = {
    Accept: "application/json",
    ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(opts.headers || {}),
  };
  const res = await fetch(url, {
    method: opts.method || "GET",
    headers,
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, json, headers: res.headers };
}

export async function apiJson(pathname, opts = {}) {
  const r = await req(pathname, opts);
  if (!r.ok) {
    const err = new Error(`${opts.method || "GET"} ${pathname} -> ${r.status}: ${JSON.stringify(r.json)}`);
    err.status = r.status;
    err.body = r.json;
    throw err;
  }
  return r.json;
}

export async function checkHealth() {
  let r;
  try {
    r = await req("/api/health");
  } catch (err) {
    throw new Error(`Server unreachable at ${BASE_URL}/api/health: ${err.message}`);
  }
  if (!r.ok || !r.json || r.json.ok !== true || typeof r.json.games !== "number" || r.json.games < 1) {
    throw new Error(
      `Health check failed at ${BASE_URL}/api/health — expected {ok:true,games:N>=1}, got status=${r.status} body=${JSON.stringify(r.json)}`,
    );
  }
  return r.json;
}

export async function createRoom(roomCode, nickname, extra = {}) {
  // Handle transient 429 rate-limit gently if many suites run back-to-back.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const r = await req("/api/rooms", {
      method: "POST",
      body: { roomCode, nickname, ...extra },
    });
    if (r.ok) return r.json;
    if (r.status === 429 && attempt < 2) {
      const m = String(r.json?.error || "").match(/(\d+)s/);
      const waitSec = Math.min(20, Math.max(2, Number(m?.[1] || 3)));
      await sleep(waitSec * 1000);
      continue;
    }
    const err = new Error(`POST /api/rooms (${roomCode}) -> ${r.status}: ${JSON.stringify(r.json)}`);
    err.status = r.status;
    err.body = r.json;
    throw err;
  }
  throw new Error(`POST /api/rooms (${roomCode}) failed after retries`);
}

export async function joinRoom(roomCode, nickname, extra = {}) {
  return apiJson(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
    method: "POST",
    body: { nickname, ...extra },
  });
}

export async function getRoomPreview(roomCode) {
  return req(`/api/rooms/${encodeURIComponent(roomCode)}`);
}

export async function listGames() {
  const data = await apiJson("/api/games");
  return data.games || [];
}

export async function listPacks(gameId) {
  const qs = gameId ? `?gameId=${encodeURIComponent(gameId)}` : "";
  const data = await apiJson(`/api/packs${qs}`);
  return data.packs || [];
}

export async function getPack(packId) {
  return apiJson(`/api/packs/${encodeURIComponent(packId)}`);
}

export async function createPack(payload) {
  return apiJson("/api/packs", { method: "POST", body: payload });
}

export async function deletePack(packId, token = null) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return req(`/api/packs/${encodeURIComponent(packId)}`, { method: "DELETE", headers });
}

/**
 * Tracks custom fixture packs, open WS clients, and rooms created by a single suite
 * so `cleanup()` reliably closes rooms & deletes ONLY its own packs.
 */
export class FixtureTracker {
  constructor() {
    this.packIds = [];
    this.rooms = []; // { roomCode, hostToken }
    this.clients = [];
    this.contexts = [];
  }

  trackPack(packId, token = null) {
    if (packId) this.packIds.push({ id: packId, token });
    return packId;
  }

  trackRoom(roomCode, hostToken) {
    if (roomCode && hostToken) this.rooms.push({ roomCode, hostToken });
  }

  trackClient(client) {
    if (client) this.clients.push(client);
    return client;
  }

  trackContext(ctx) {
    if (ctx) this.contexts.push(ctx);
    return ctx;
  }

  async createPack(payload) {
    const pack = await createPack(payload);
    this.trackPack(pack.id, payload.clubProfileToken || null);
    return pack;
  }

  async createRoom(roomCode, nickname, extra = {}) {
    const room = await createRoom(roomCode, nickname, extra);
    this.trackRoom(room.roomCode, room.deviceToken);
    return room;
  }

  async cleanup({ closeRooms = true } = {}) {
    // 1. Close tracked browser contexts
    for (const ctx of this.contexts) {
      try {
        await ctx.close();
      } catch {
        /* ignore */
      }
    }
    this.contexts.length = 0;

    // 2. Close rooms via host WS if requested (best-effort)
    if (closeRooms) {
      for (const { roomCode, hostToken } of this.rooms) {
        try {
          const { RoomClient } = await import("./ws.mjs");
          const c = new RoomClient(`cleanup-${roomCode}`, roomCode, hostToken);
          await c.connect(2500);
          if (c.ws && c.ws.readyState === 1 && c.room?.status !== "closed") {
            c.send({ type: "room:close_room" });
            await sleep(120);
          }
          c.close();
        } catch {
          /* ignore */
        }
      }
    }
    this.rooms.length = 0;

    // 3. Close any tracked raw WS clients
    for (const c of this.clients) {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    }
    this.clients.length = 0;

    // 4. Delete ONLY fixture packs created by this suite
    for (const { id, token } of this.packIds) {
      try {
        await deletePack(id, token);
      } catch {
        /* ignore */
      }
    }
    this.packIds.length = 0;
  }
}
