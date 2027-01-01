import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tv,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import * as QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_MAX_LENGTH,
} from "@raucous/shared";
import type { RoomPreviewResponse } from "@raucous/shared";

import { ThemeToggle } from "../components/ThemeToggle";
import { RaucousLogo } from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import { useWakeLock } from "../hooks/useWakeLock";
import { ApiError, fetchRoomPreview } from "../lib/api";
import { getLastTvRoomCode, saveLastTvRoomCode } from "../lib/storage";

const TV_BTN =
  "inline-flex h-10 items-center gap-1.5 rounded-xl border border-felt-line bg-felt-card px-3 text-xs font-bold text-[#FAF6EF] transition-colors hover:border-terracotta cursor-pointer";

type TvSocketStatus = "connecting" | "ready" | "reconnecting" | "tuning";

function buildTvWsUrl(preferredCode: string | null): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const base = `${protocol}//${window.location.host}/ws/tv`;
  return preferredCode ? `${base}?code=${encodeURIComponent(preferredCode)}` : base;
}

export function TvPage() {
  const navigate = useNavigate();
  const { soundMuted, toggleSoundMuted } = useClubAuth();
  useWakeLock(true);

  /* -------------------------- Pairing WebSocket --------------------------- */
  const [tvCode, setTvCode] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<TvSocketStatus>("connecting");
  const [tuningTarget, setTuningTarget] = useState<{ roomCode: string; roomName: string } | null>(
    null,
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);

  const preferredCodeRef = useRef<string | null>(null);

  useEffect(() => {
    let closed = false;
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;
    let tuningTimer: number | null = null;
    let ws: WebSocket | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      setWsStatus((prev) => (prev === "tuning" ? prev : attempt === 0 ? "connecting" : "reconnecting"));
      ws = new WebSocket(buildTvWsUrl(preferredCodeRef.current));

      ws.onopen = () => {
        if (closed) return;
        attempt = 0;
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: "ping" }));
            } catch {
              /* ignore */
            }
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        if (closed || typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            tvCode?: string;
            roomCode?: string;
            roomName?: string;
          };
          if (msg.type === "tv:ready" && typeof msg.tvCode === "string") {
            preferredCodeRef.current = msg.tvCode;
            setTvCode(msg.tvCode);
            setWsStatus("ready");
          } else if (msg.type === "tv:open_room" && typeof msg.roomCode === "string") {
            const targetCode = msg.roomCode.toUpperCase();
            const targetName = msg.roomName ?? `Room ${targetCode}`;
            saveLastTvRoomCode(targetCode);
            setTuningTarget({ roomCode: targetCode, roomName: targetName });
            setWsStatus("tuning");
            tuningTimer = window.setTimeout(() => {
              if (!closed) {
                navigate(`/room/${targetCode}/stage`, { replace: false });
              }
            }, 550);
          }
        } catch {
          /* ignore non-JSON frames */
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed) return;
        attempt += 1;
        setWsStatus((prev) => (prev === "tuning" ? prev : "reconnecting"));
        const delay = Math.min(8000, 900 * Math.pow(1.5, Math.min(attempt, 6)));
        retryTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        /* onclose handles retry */
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (tuningTimer !== null) window.clearTimeout(tuningTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close(1000, "TV_UNMOUNT");
        } catch {
          /* ignore */
        }
      }
    };
  }, [navigate, reconnectTick]);

  const pairUrl = tvCode ? `${window.location.origin}/tv/link/${tvCode}` : "";

  useEffect(() => {
    let cancelled = false;
    if (!pairUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(pairUrl, {
      width: 480,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#111111", light: "#FFFFFF" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pairUrl]);

  /* -------------------------- Manual Room Code ---------------------------- */
  const [manualCode, setManualCode] = useState("");
  const [preview, setPreview] = useState<RoomPreviewResponse | null>(null);
  const [previewState, setPreviewState] = useState<"idle" | "loading" | "found" | "missing">(
    "idle",
  );

  const manualCodeValid = isValidRoomCode(manualCode);

  useEffect(() => {
    if (!manualCodeValid) {
      setPreview(null);
      setPreviewState("idle");
      return;
    }
    let cancelled = false;
    setPreviewState("loading");
    const timer = window.setTimeout(() => {
      fetchRoomPreview(manualCode)
        .then((res) => {
          if (cancelled) return;
          setPreview(res);
          setPreviewState("found");
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setPreview(null);
          if (err instanceof ApiError && err.status === 404) {
            setPreviewState("missing");
          } else {
            setPreviewState("idle");
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [manualCode, manualCodeValid]);

  /* ------------------------- Rejoin Last TV Room -------------------------- */
  const [lastRoom, setLastRoom] = useState<RoomPreviewResponse | null>(null);

  useEffect(() => {
    const saved = getLastTvRoomCode();
    if (!saved) return;
    let cancelled = false;
    fetchRoomPreview(saved)
      .then((res) => {
        if (!cancelled && res.status !== "closed") {
          setLastRoom(res);
        }
      })
      .catch(() => {
        /* stale room — ignore silently */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const launchStage = useCallback(
    (code: string) => {
      const clean = normalizeRoomCode(code);
      if (!isValidRoomCode(clean)) return;
      saveLastTvRoomCode(clean);
      navigate(`/room/${clean}/stage`);
    },
    [navigate],
  );

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (manualCodeValid) {
      launchStage(manualCode);
    }
  };

  /* ------------------------------ Fullscreen ------------------------------ */
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="bg-stage-felt flex min-h-dvh flex-col text-[#FAF6EF]">
      {/* Top TV Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-felt-line/80 px-5 py-3">
        <div className="flex items-center gap-3">
          <RaucousLogo size="md" tone="stage" subtitle="Play Loud · TV Launcher" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-felt-line bg-felt-card px-2.5 py-1 text-xs font-bold text-[#FAF6EF]">
            <span
              className={`h-2 w-2 rounded-full ${
                wsStatus === "ready" || wsStatus === "tuning"
                  ? "bg-sage"
                  : "animate-pulse bg-ochre"
              }`}
            />
            {wsStatus === "ready"
              ? "Ready to Pair"
              : wsStatus === "tuning"
                ? "Launching Room..."
                : "Connecting..."}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/" className={TV_BTN}>
            Phone Home
          </Link>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={TV_BTN}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            <span className="hidden sm:inline">
              {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            </span>
          </button>
          <ThemeToggle dark />
          <button
            type="button"
            onClick={toggleSoundMuted}
            className={TV_BTN}
            aria-label={soundMuted ? "Unmute sounds" : "Mute sounds"}
          >
            {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </header>

      {/* Main Living Room Grid */}
      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col justify-center gap-4 p-4 lg:px-10 lg:py-5">
        {tuningTarget ? (
          <div className="g-stage-card animate-pop mx-auto flex w-full max-w-xl flex-col items-center gap-4 p-10 text-center">
            <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-sage/25 text-[#8AE62E]">
              <CheckCircle2 size={36} />
            </span>
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B8AB9C]">
                TV Paired!
              </div>
              <h1 className="font-display mt-1 max-w-full break-words text-4xl font-black text-[#FAF6EF] [overflow-wrap:anywhere]">
                Opening {tuningTarget.roomName}
              </h1>
              <p className="mt-2 font-mono text-xl font-black tracking-[0.26em] text-ochre">
                ROOM {tuningTarget.roomCode}
              </p>
            </div>
            <Loader2 className="animate-spin text-terracotta" size={26} />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(340px,1.08fr)_1fr] lg:items-stretch">
            {/* Left: Scan QR with Phone (Zero TV Typing) */}
            <section className="g-stage-card flex flex-col items-center justify-between gap-4 p-5 sm:p-6 text-center">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/50 bg-terracotta/20 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#FFB199]">
                  <Smartphone size={13} /> Easiest Way · No TV Typing
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-black leading-tight text-[#FAF6EF]">
                  Beam a Room from Your Phone
                </h1>
                <p className="mx-auto max-w-md text-sm font-medium text-[#B8AB9C]">
                  Scan this QR code with the host&apos;s phone — or enter the TV code below inside
                  your room&apos;s <strong className="text-[#FAF6EF]">Share</strong> button.
                </p>
              </div>

              <div className="flex flex-col items-center gap-3">
                <div className="flex h-[216px] w-[216px] items-center justify-center rounded-2xl border-4 border-white bg-white p-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.4)]">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={tvCode ? `QR code to pair TV ${tvCode}` : "Loading TV pairing QR"}
                      width={196}
                      height={196}
                      className="h-full w-full rounded-lg object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-[#6D6258]">
                      <Loader2 className="animate-spin" size={28} />
                      <span className="text-xs font-bold">Generating TV code...</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B8AB9C]">
                    TV Pairing Code
                  </div>
                  <div className="flex items-center justify-center gap-3">
                    <span
                      data-testid="tv-pairing-code"
                      className="font-display tabular-nums text-4xl sm:text-5xl font-black tracking-[0.26em] indent-[0.26em] text-ochre"
                    >
                      {tvCode ?? "····"}
                    </span>
                    {wsStatus === "reconnecting" ? (
                      <button
                        type="button"
                        onClick={() => setReconnectTick((n) => n + 1)}
                        className={TV_BTN}
                        aria-label="Reconnect TV pairing"
                      >
                        <RefreshCw size={15} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#B8AB9C]">
                <QrCode size={14} className="text-terracotta" />
                <span>Bookmark</span>
                <code className="rounded-lg border border-felt-line bg-black/30 px-2 py-0.5 font-mono text-xs text-[#FAF6EF]">
                  {window.location.origin}/tv
                </code>
                <span>for one-click game nights.</span>
              </div>
            </section>

            {/* Right: Direct Room Code Entry + Rejoin Shortcut */}
            <section className="flex flex-col gap-4">
              <div className="g-stage-card flex flex-1 flex-col gap-4 p-5 sm:p-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                    <Tv size={14} className="text-terracotta" /> Or Type a Room Code
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-black leading-tight text-[#FAF6EF]">
                    Already hosting a table?
                  </h2>
                  <p className="text-sm font-medium text-[#B8AB9C]">
                    Enter the 4–10 character room code to jump straight onto the Big Screen Stage.
                  </p>
                </div>

                <div className="rounded-2xl border border-felt-line bg-black/25 p-4">
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                    <Sparkles size={12} className="text-terracotta" /> Pairing in 3 quick steps
                  </div>
                  <ol className="space-y-2.5 text-sm font-medium text-[#FAF6EF]">
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta/25 text-xs font-bold text-[#FFB199]">
                        1
                      </span>
                      <span>Open Raucous on your phone</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta/25 text-xs font-bold text-[#FFB199]">
                        2
                      </span>
                      <span>
                        Tap the <strong className="font-bold text-[#FAF6EF]">Room Code</strong> /{" "}
                        <strong className="font-bold text-[#FAF6EF]">Share</strong> button
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta/25 text-xs font-bold text-[#FFB199]">
                        3
                      </span>
                      <span>Enter the 4-letter TV code on the left</span>
                    </li>
                  </ol>
                </div>

                <form onSubmit={handleManualSubmit} className="mt-auto space-y-3">
                  <input
                    value={manualCode}
                    onChange={(event) =>
                      setManualCode(
                        normalizeRoomCode(event.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
                      )
                    }
                    placeholder="ABCD"
                    maxLength={ROOM_CODE_MAX_LENGTH}
                    inputMode="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Room code"
                    className={`font-display w-full rounded-2xl border-2 border-felt-line bg-black/35 px-4 py-4 text-center font-black uppercase text-[#FAF6EF] placeholder:text-[#B8AB9C] focus:border-terracotta focus:outline-none ${
                      manualCode.length > 7
                        ? "text-2xl tracking-[0.14em] indent-[0.14em]"
                        : manualCode.length > 5
                          ? "text-3xl tracking-[0.22em] indent-[0.22em]"
                          : "text-4xl tracking-[0.32em] indent-[0.32em]"
                    }`}
                  />

                  {previewState === "loading" ? (
                    <div className="flex items-center gap-2 text-sm font-medium text-[#B8AB9C]">
                      <Loader2 className="animate-spin" size={16} /> Looking up room {manualCode}...
                    </div>
                  ) : null}

                  {previewState === "found" && preview ? (
                    <div className="animate-pop flex items-center justify-between gap-3 rounded-2xl border border-sage/50 bg-sage/20 px-4 py-3">
                      <div className="min-w-0">
                        <div className="font-display truncate text-lg font-bold text-[#FAF6EF]">
                          {preview.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9BE8CB]">
                          <Users size={13} /> {preview.participantCount}{" "}
                          {preview.participantCount === 1 ? "player" : "players"} at the table
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-sage px-2.5 py-1 text-xs font-bold text-white">
                        Ready
                      </span>
                    </div>
                  ) : null}

                  {previewState === "missing" ? (
                    <div className="animate-pop rounded-2xl border border-terracotta/50 bg-terracotta/20 px-4 py-3 text-sm font-semibold text-[#FFB199]">
                      No open room with code {manualCode}. Double-check the host&apos;s phone!
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={!manualCodeValid}
                    className="btn-tactile inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-5 py-3 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    Open Big Screen Stage <ArrowRight size={18} />
                  </button>
                </form>
              </div>

              {lastRoom ? (
                <div className="g-stage-card animate-pop flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-ochre">
                      <Sparkles size={12} /> Still Live on This TV
                    </div>
                    <div className="font-display truncate text-xl font-bold text-[#FAF6EF]">
                      {lastRoom.name}{" "}
                      <span className="font-mono text-sm tracking-[0.16em] text-[#B8AB9C]">
                        ({lastRoom.code})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchStage(lastRoom.code)}
                    className="btn-tactile inline-flex items-center gap-1.5 rounded-xl bg-sage px-4 py-2.5 text-sm font-bold text-white cursor-pointer"
                  >
                    Rejoin Stage <ArrowRight size={15} />
                  </button>
                </div>
              ) : null}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
