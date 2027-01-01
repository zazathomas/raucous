import { randomBytes } from "node:crypto";

import type { SocketLike } from "./rooms/roomManager.js";

/**
 * Unambiguous 4-character TV pairing code alphabet (no 0/O, 1/I/L).
 */
const TV_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TV_CODE_LENGTH = 4;
const MAX_WAITING_TV_SOCKETS = 256;

export interface TvOpenRoomPayload {
  roomCode: string;
  roomName: string;
}

interface WaitingTvEntry {
  tvCode: string;
  socket: SocketLike;
  createdAt: number;
}

export function normalizeTvCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, TV_CODE_LENGTH);
}

function isValidTvCode(code: string): boolean {
  if (code.length !== TV_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!TV_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

function generateTvCode(existing: ReadonlyMap<string, WaitingTvEntry>): string {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const bytes = randomBytes(TV_CODE_LENGTH);
    let code = "";
    for (let i = 0; i < TV_CODE_LENGTH; i += 1) {
      code += TV_CODE_ALPHABET[bytes[i]! % TV_CODE_ALPHABET.length];
    }
    if (!existing.has(code)) {
      return code;
    }
  }
  throw new Error("Could not allocate a unique TV pairing code.");
}

function safeSend(socket: SocketLike, payload: unknown): boolean {
  try {
    if (socket.readyState !== undefined && socket.readyState !== 1) {
      return false;
    }
    socket.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lightweight in-memory pairing hub for bookmarkable `/tv` screens.
 *
 * Flow:
 * 1. TV opens `/tv` -> connects WS `/ws/tv` -> receives `{ type: "tv:ready", tvCode }`.
 * 2. Host scans the TV QR (`/tv/link/:tvCode`) or enters `tvCode` in Room Share modal.
 * 3. Phone calls `POST /api/tv/:tvCode/pair` with `{ roomCode }`.
 * 4. Hub sends `{ type: "tv:open_room", roomCode, roomName }` to the waiting TV socket,
 *    and the TV navigates straight into `/room/:roomCode/stage`.
 */
export class TvPairingHub {
  private readonly byCode = new Map<string, WaitingTvEntry>();
  private readonly bySocket = new Map<SocketLike, string>();

  attachTvSocket(socket: SocketLike, preferredCode?: string): string | null {
    // Detach any prior registration for this exact socket.
    this.detachTvSocket(socket);

    if (this.byCode.size >= MAX_WAITING_TV_SOCKETS) {
      try {
        socket.close(4008, "TOO_MANY_CONNECTIONS");
      } catch {
        /* ignore */
      }
      return null;
    }

    const normalizedPreferred = preferredCode ? normalizeTvCode(preferredCode) : "";
    const tvCode =
      isValidTvCode(normalizedPreferred) && !this.byCode.has(normalizedPreferred)
        ? normalizedPreferred
        : generateTvCode(this.byCode);

    this.byCode.set(tvCode, { tvCode, socket, createdAt: Date.now() });
    this.bySocket.set(socket, tvCode);

    safeSend(socket, { type: "tv:ready", tvCode });
    return tvCode;
  }

  detachTvSocket(socket: SocketLike): void {
    const code = this.bySocket.get(socket);
    if (!code) return;
    this.bySocket.delete(socket);
    const entry = this.byCode.get(code);
    if (entry && entry.socket === socket) {
      this.byCode.delete(code);
    }
  }

  handleTvMessage(socket: SocketLike, rawData: unknown): void {
    let text = "";
    if (typeof rawData === "string") {
      text = rawData;
    } else if (Buffer.isBuffer(rawData)) {
      text = rawData.toString("utf8");
    } else if (rawData instanceof ArrayBuffer) {
      text = Buffer.from(rawData).toString("utf8");
    }
    if (!text) return;

    try {
      const parsed = JSON.parse(text) as { type?: unknown };
      if (parsed && parsed.type === "ping") {
        safeSend(socket, { type: "pong", serverNow: Date.now() });
      }
    } catch {
      /* ignore malformed frames */
    }
  }

  hasWaitingTv(rawCode: string): string | null {
    const code = normalizeTvCode(rawCode);
    if (!code) return null;
    const entry = this.byCode.get(code);
    if (!entry) return null;
    if (entry.socket.readyState !== undefined && entry.socket.readyState !== 1) {
      this.detachTvSocket(entry.socket);
      return null;
    }
    return code;
  }

  sendRoomToTv(rawTvCode: string, payload: TvOpenRoomPayload): boolean {
    const code = this.hasWaitingTv(rawTvCode);
    if (!code) return false;
    const entry = this.byCode.get(code);
    if (!entry) return false;
    return safeSend(entry.socket, {
      type: "tv:open_room",
      roomCode: payload.roomCode,
      roomName: payload.roomName,
    });
  }

  shutdown(): void {
    for (const entry of this.byCode.values()) {
      try {
        entry.socket.close(1001, "SERVER_SHUTDOWN");
      } catch {
        /* ignore */
      }
    }
    this.byCode.clear();
    this.bySocket.clear();
  }
}
