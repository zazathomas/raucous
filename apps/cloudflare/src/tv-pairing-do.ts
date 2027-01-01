import { DurableObject } from "cloudflare:workers";

import type { Env } from "./env";

const TV_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TV_CODE_LENGTH = 4;
const MAX_WAITING_TV_SOCKETS = 256;

interface TvSocketAttachment {
  tvCode: string;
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

function generateTvCode(existing: ReadonlySet<string>): string {
  const buf = new Uint8Array(TV_CODE_LENGTH);
  for (let attempt = 0; attempt < 64; attempt += 1) {
    crypto.getRandomValues(buf);
    let code = "";
    for (let i = 0; i < TV_CODE_LENGTH; i += 1) {
      code += TV_CODE_ALPHABET[buf[i]! % TV_CODE_ALPHABET.length];
    }
    if (!existing.has(code)) return code;
  }
  throw new Error("Could not allocate a unique TV pairing code.");
}

function safeSend(ws: WebSocket, payload: unknown): boolean {
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Hibernatable WebSocket Durable Object coordinating bookmarkable `/tv` screens.
 *
 * Heartbeat `{"type":"ping"}` frames are answered automatically at the edge via
 * `setWebSocketAutoResponse` without waking the DO (0 GB-s while waiting to pair!).
 */
export class TvPairingDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'),
    );
  }

  private getActiveCodes(): Map<string, WebSocket> {
    const map = new Map<string, WebSocket>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as TvSocketAttachment | null;
      if (att?.tvCode) {
        map.set(att.tvCode, ws);
      }
    }
    return map;
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket connect: /ws/tv?code=...
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const preferred = url.searchParams.get("code") ?? undefined;
      const active = this.getActiveCodes();
      if (active.size >= MAX_WAITING_TV_SOCKETS) {
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
        this.ctx.acceptWebSocket(server);
        try {
          server.close(4008, "TOO_MANY_CONNECTIONS");
        } catch {
          /* ignore */
        }
        return new Response(null, { status: 101, webSocket: client });
      }
      const normalizedPreferred = preferred ? normalizeTvCode(preferred) : "";
      const tvCode =
        isValidTvCode(normalizedPreferred) && !active.has(normalizedPreferred)
          ? normalizedPreferred
          : generateTvCode(new Set(active.keys()));

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

      this.ctx.acceptWebSocket(server);
      const attachment: TvSocketAttachment = { tvCode, createdAt: Date.now() };
      server.serializeAttachment(attachment);
      safeSend(server, { type: "tv:ready", tvCode });

      return new Response(null, { status: 101, webSocket: client });
    }

    // Internal status check: GET /status/:tvCode
    if (request.method === "GET" && url.pathname.startsWith("/status/")) {
      const code = normalizeTvCode(url.pathname.slice("/status/".length));
      const active = this.getActiveCodes();
      if (!code || !active.has(code)) {
        return Response.json(
          {
            error: "No TV is waiting with that code. Check the screen and try again.",
            code: "TV_NOT_FOUND",
          },
          { status: 404 },
        );
      }
      return Response.json({ ok: true, tvCode: code, connected: true });
    }

    // Internal pair dispatch: POST /pair/:tvCode { roomCode, roomName }
    if (request.method === "POST" && url.pathname.startsWith("/pair/")) {
      const code = normalizeTvCode(url.pathname.slice("/pair/".length));
      const active = this.getActiveCodes();
      const ws = code ? active.get(code) : undefined;
      if (!ws) {
        return Response.json(
          {
            error: "No TV is waiting with that code. Make sure /tv is open on the big screen.",
            code: "TV_NOT_FOUND",
          },
          { status: 404 },
        );
      }

      const body = (await request.json()) as { roomCode: string; roomName: string };
      const sent = safeSend(ws, {
        type: "tv:open_room",
        roomCode: body.roomCode,
        roomName: body.roomName,
      });
      if (!sent) {
        return Response.json(
          {
            error: "That TV disconnected right as we sent the room. Refresh /tv and try again.",
            code: "TV_NOT_FOUND",
          },
          { status: 404 },
        );
      }
      return Response.json({
        ok: true,
        tvCode: code,
        roomCode: body.roomCode,
        roomName: body.roomName,
      });
    }

    return Response.json({ error: "Not found", code: "NOT_FOUND" }, { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    try {
      const parsed = JSON.parse(text) as { type?: unknown };
      if (parsed?.type === "ping") {
        safeSend(ws, { type: "pong", serverNow: Date.now() });
      }
    } catch {
      /* ignore malformed frames */
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      /* ignore */
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "SOCKET_ERROR");
    } catch {
      /* ignore */
    }
  }
}
