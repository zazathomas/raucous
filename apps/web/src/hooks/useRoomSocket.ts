import type {
  ActiveGamePublic,
  AvatarColorId,
  AvatarIconId,
  ClientMessage,
  GameManifest,
  ReactionKind,
  RoomStatePublic,
  ServerMessage,
  SessionLeaderboardEntry,
  SessionTeamLeaderboardEntry,
  ViewerSelf,
} from "@raucous/shared";
import { useCallback, useEffect, useRef, useState } from "react";

import { clearRoomSession } from "../lib/storage";
import { playReactionSound, playSoundCue, preloadReactionSounds, unlockAudio } from "../lib/sound";

/* -------------------------------------------------------------------------- */
/* Public types                                                               */
/* -------------------------------------------------------------------------- */

export interface RoomSnapshotData {
  room: RoomStatePublic;
  self: ViewerSelf;
  availableGames: GameManifest[];
  sessionLeaderboard: SessionLeaderboardEntry[];
  sessionTeamLeaderboard?: SessionTeamLeaderboardEntry[];
  activeGame: ActiveGamePublic | null;
  serverNow: number;
}

export interface RoomToastItem {
  id: string;
  level: "info" | "success" | "warning" | "error";
  message: string;
}

/** Ephemeral crowd reaction broadcast over the room socket. */
export interface RoomReactionEvent {
  id: string;
  participantId: string;
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  reaction: ReactionKind;
  timestamp: number;
}

/** Server-authoritative spin of the Game-Night Wheel. */
export interface WheelSpinEvent {
  spinId: string;
  candidates: string[];
  winnerGameId: string;
  /** Server wall-clock start; informational only — animations anchor to receivedAtLocal. */
  startedAt: number;
  durationMs: number;
  triggeredBy: string;
  /** Client wall-clock time when this device received the spin broadcast. */
  receivedAtLocal: number;
}

export type RoomSocketStatus = "connecting" | "connected" | "reconnecting" | "error";

export type UseRoomSocketOptions =
  | { code: string; mode: "participant"; token: string | null }
  | { code: string; mode: "stage" };

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const PING_INTERVAL_MS = 15_000;
const BASE_RECONNECT_MS = 400;
const MAX_RECONNECT_MS = 8_000;
const MAX_RECONNECT_ATTEMPTS = 6;
const TOAST_TTL_MS = 4_500;
const STALE_SOCKET_MS = 25_000;
const MAX_VISIBLE_TOASTS = 4;
const MAX_REACTIONS = 24;
const REACTION_TTL_MS = 4_200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

let toastCounter = 0;

function nextToastId(): string {
  toastCounter += 1;
  return "toast-" + Date.now().toString(36) + "-" + toastCounter.toString(36);
}

/* -------------------------------------------------------------------------- */
/* Hook                                                                       */
/* -------------------------------------------------------------------------- */

export function useRoomSocket(options: UseRoomSocketOptions): {
  status: RoomSocketStatus;
  errorCode: string | null;
  errorMessage: string | null;
  kicked: boolean;
  roomClosed: boolean;
  snapshot: RoomSnapshotData | null;
  toasts: RoomToastItem[];
  dismissToast: (id: string) => void;
  reactions: RoomReactionEvent[];
  activeWheelSpin: WheelSpinEvent | null;
  dismissWheelSpin: () => void;
  send: (msg: ClientMessage) => void;
  reconnectNow: () => void;
} {
  const code = options.code.trim().toUpperCase();
  const mode = options.mode;
  const token = options.mode === "participant" ? options.token : null;

  const [status, setStatus] = useState<RoomSocketStatus>("connecting");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [kicked, setKicked] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const [snapshot, setSnapshot] = useState<RoomSnapshotData | null>(null);
  const [toasts, setToasts] = useState<RoomToastItem[]>([]);
  const [reactions, setReactions] = useState<RoomReactionEvent[]>([]);
  const [activeWheelSpin, setActiveWheelSpin] = useState<WheelSpinEvent | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<(() => void) | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const reactionTimersRef = useRef<Map<string, number>>(new Map());

  /* ---------------------------------------------------------------- */
  /* Toasts                                                            */
  /* ---------------------------------------------------------------- */

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (level: RoomToastItem["level"], message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return;
      const id = nextToastId();
      setToasts((prev) => {
        const item: RoomToastItem = { id, level, message: trimmed };
        return [...prev, item].slice(-MAX_VISIBLE_TOASTS);
      });
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, TOAST_TTL_MS);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  const scheduleReactionRemoval = useCallback((id: string) => {
    const existing = reactionTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    const timer = window.setTimeout(() => {
      reactionTimersRef.current.delete(id);
      setReactions((prev) => prev.filter((item) => item.id !== id));
    }, REACTION_TTL_MS);
    reactionTimersRef.current.set(id, timer);
  }, []);

  const dismissWheelSpin = useCallback(() => {
    setActiveWheelSpin(null);
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    const reactionTimers = reactionTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
      for (const timer of reactionTimers.values()) {
        window.clearTimeout(timer);
      }
      reactionTimers.clear();
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* Connection lifecycle                                              */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!code) {
      setSnapshot(null);
      setStatus("error");
      setErrorCode("ROOM_NOT_FOUND");
      setErrorMessage("No room code was provided.");
      return;
    }
    if (mode === "participant" && !token) {
      setSnapshot(null);
      setStatus("error");
      setErrorCode("TOKEN_REQUIRED");
      setErrorMessage("No saved seat for this room on this device.");
      return;
    }

    let disposed = false;
    let attempt = 0;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let lastMessageAt = Date.now();
    let kickedLocal = false;
    let roomClosedLocal = false;

    setSnapshot(null);
    setErrorCode(null);
    setErrorMessage(null);
    setKicked(false);
    setRoomClosed(false);
    setStatus("connecting");
    const markKicked = (message?: string) => {
      kickedLocal = true;
      clearRoomSession(code);
      clearTimers();
      setKicked(true);
      setStatus("error");
      setErrorCode("KICKED");
      setErrorMessage(message?.trim() || "You were removed from the room.");
    };
    const markRoomClosed = (message?: string) => {
      if (roomClosedLocal) return;
      roomClosedLocal = true;
      if (mode === "participant") {
        clearRoomSession(code);
      }
      clearTimers();
      setRoomClosed(true);
      setStatus("error");
      setErrorCode("ROOM_CLOSED");
      setErrorMessage(message?.trim() || "The host closed this room for everyone.");
    };
    setReactions([]);
    setActiveWheelSpin(null);
    for (const timer of reactionTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    reactionTimersRef.current.clear();

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const detachSocket = () => {
      const current = ws;
      ws = null;
      socketRef.current = null;
      if (!current) return;
      current.onopen = null;
      current.onmessage = null;
      current.onerror = null;
      current.onclose = null;
      try {
        current.close();
      } catch {
        /* ignore */
      }
    };

    const buildUrl = (): string => {
      const scheme = window.location.protocol === "https:" ? "wss" : "ws";
      const base =
        scheme + "://" + window.location.host + "/ws/rooms/" + encodeURIComponent(code);
      if (mode === "stage") {
        return base + "?mode=stage";
      }
      return base + "?token=" + encodeURIComponent(token ?? "");
    };

    const scheduleReconnect = (immediate = false) => {
      if (disposed || kickedLocal) return;
      clearTimers();
      setStatus("reconnecting");
      const backoff = Math.min(MAX_RECONNECT_MS, BASE_RECONNECT_MS * Math.pow(2, attempt));
      attempt = Math.min(attempt + 1, MAX_RECONNECT_ATTEMPTS);
      const jitter = immediate ? 0 : Math.random() * 200;
      reconnectTimer = window.setTimeout(
        () => {
          reconnectTimer = null;
          open();
        },
        immediate ? 40 : backoff + jitter,
      );
    };

    const handleMessage = (raw: string) => {
      lastMessageAt = Date.now();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        return;
      }
      if (!isRecord(parsed) || typeof parsed.type !== "string") return;
      const msg = parsed as unknown as ServerMessage;

      switch (msg.type) {
        case "pong":
          break;
        case "room:snapshot": {
          setSnapshot({
            room: msg.room,
            self: msg.self,
            availableGames: msg.availableGames,
            sessionLeaderboard: msg.sessionLeaderboard,
            sessionTeamLeaderboard: msg.sessionTeamLeaderboard,
            activeGame: msg.activeGame,
            serverNow: msg.serverNow,
          });
          setErrorCode(null);
          setErrorMessage(null);
          if (msg.room.status === "in_game") {
            setActiveWheelSpin((prev) => (prev === null ? prev : null));
          }
          break;
        }
        case "game:update": {
          setSnapshot((prev) => {
            if (!prev) return prev;
            const base = prev.activeGame;
            if (!base || base.gameId !== msg.gameId) return prev;
            return {
              ...prev,
              serverNow: msg.serverNow,
              activeGame: {
                ...base,
                view: msg.view,
                leaderboard: msg.leaderboard,
                isFinished: msg.isFinished,
                timers: msg.timers,
              },
            };
          });
          break;
        }
        case "cue:sound": {
          playSoundCue(msg.cue);
          break;
        }
        case "room:toast": {
          pushToast(msg.level, msg.message);
          break;
        }
        case "room:reaction": {
          const event: RoomReactionEvent = {
            id: msg.id,
            participantId: msg.participantId,
            nickname: msg.nickname,
            avatarColor: msg.avatarColor,
            avatarIcon: msg.avatarIcon,
            reaction: msg.reaction,
            timestamp: msg.timestamp,
          };
          setReactions((prev) => [...prev, event].slice(-MAX_REACTIONS));
          scheduleReactionRemoval(event.id);
          if (mode === "stage" || msg.audioTarget !== "stage") {
            playReactionSound(msg.reaction);
          }
          break;
        }
        case "room:wheel_spin": {
          setActiveWheelSpin({
            spinId: msg.spinId,
            candidates: msg.candidates,
            winnerGameId: msg.winnerGameId,
            startedAt: msg.startedAt,
            durationMs: msg.durationMs,
            triggeredBy: msg.triggeredBy,
            receivedAtLocal: Date.now(),
          });
          break;
        }
        case "error": {
          if (msg.code === "KICKED") {
            markKicked(msg.message);
            break;
          }
          if (msg.code === "ROOM_CLOSED") {
            markRoomClosed(msg.message);
            break;
          }
          pushToast("error", msg.message);
          break;
        }
        default:
          break;
      }
    };

    const open = () => {
      if (disposed || kickedLocal || roomClosedLocal) return;
      detachSocket();
      if (typeof window === "undefined" || typeof WebSocket === "undefined") {
        setStatus("error");
        setErrorCode("UNSUPPORTED");
        setErrorMessage("WebSockets are not available in this browser.");
        return;
      }

      setStatus(attempt === 0 ? "connecting" : "reconnecting");

      let socket: WebSocket;
      try {
        socket = new WebSocket(buildUrl());
      } catch {
        scheduleReconnect();
        return;
      }
      ws = socket;
      socketRef.current = socket;

      socket.onopen = () => {
        if (disposed || ws !== socket) return;
        attempt = 0;
        lastMessageAt = Date.now();
        setStatus("connected");
        setErrorCode(null);
        setErrorMessage(null);
        preloadReactionSounds();
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws === socket && socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: "ping" }));
            } catch {
              /* ignore */
            }
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event: MessageEvent) => {
        if (disposed || ws !== socket) return;
        const data: unknown = event.data;
        if (typeof data === "string") {
          handleMessage(data);
        } else if (typeof Blob !== "undefined" && data instanceof Blob) {
          void data
            .text()
            .then((text) => {
              if (!disposed && ws === socket) handleMessage(text);
            })
            .catch(() => {});
        }
      };

      socket.onerror = () => {
        /* Browsers always follow with close; reconnect is handled there. */
      };

      socket.onclose = (event: CloseEvent) => {
        const wasActive = ws === socket;
        if (wasActive) {
          ws = null;
          socketRef.current = null;
        }
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed || !wasActive) return;

        if (event.code === 4003) {
          markKicked("You were removed from the room.");
          return;
        }
        if (event.code === 4010) {
          markRoomClosed();
          return;
        }
        if (event.code === 4004) {
          setStatus("error");
          setErrorCode("ROOM_NOT_FOUND");
          setErrorMessage("The host wrapped up this game night. Ask for a fresh code!");
          return;
        }
        if (event.code === 4001) {
          setStatus("error");
          setErrorCode("INVALID_TOKEN");
          setErrorMessage("Your seat in this room has expired. Rejoin to keep playing.");
          return;
        }
        scheduleReconnect();
      };
    };

    const reconnectNow = () => {
      if (disposed || kickedLocal || roomClosedLocal) return;
      clearTimers();
      detachSocket();
      attempt = 0;
      open();
    };
    reconnectRef.current = reconnectNow;

    const handleVisibility = () => {
      if (disposed || kickedLocal || roomClosedLocal) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        clearTimers();
        attempt = 0;
        open();
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        // iOS Safari can leave a half-open socket after backgrounding.
        if (Date.now() - lastMessageAt > STALE_SOCKET_MS) {
          reconnectNow();
        } else {
          try {
            ws.send(JSON.stringify({ type: "ping" }));
          } catch {
            /* ignore */
          }
        }
      }
    };

    const handleOnline = () => {
      if (disposed || kickedLocal || roomClosedLocal) return;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        clearTimers();
        attempt = 0;
        open();
      } else {
        try {
          ws.send(JSON.stringify({ type: "ping" }));
        } catch {
          /* ignore */
        }
      }
    };

    const handleFirstGesture = () => {
      unlockAudio();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("pointerdown", handleFirstGesture, { passive: true });

    open();

    return () => {
      disposed = true;
      clearTimers();
      detachSocket();
      if (reconnectRef.current === reconnectNow) {
        reconnectRef.current = null;
      }
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("pointerdown", handleFirstGesture);
    };
  }, [code, mode, token, pushToast, scheduleReactionRemoval]);

  /* ---------------------------------------------------------------- */
  /* Outbound                                                          */
  /* ---------------------------------------------------------------- */

  const send = useCallback((msg: ClientMessage) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(msg));
    } catch {
      /* ignore */
    }
  }, []);

  const reconnectNow = useCallback(() => {
    reconnectRef.current?.();
  }, []);

  return {
    status,
    errorCode,
    errorMessage,
    kicked,
    roomClosed,
    snapshot,
    toasts,
    dismissToast,
    reactions,
    activeWheelSpin,
    dismissWheelSpin,
    send,
    reconnectNow,
  };
}
