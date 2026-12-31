import type { GameManifest } from "@raucous/shared";
import { Check, Play, RotateCw, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { JSX, MouseEvent as ReactMouseEvent } from "react";

import type { WheelSpinEvent } from "../hooks/useRoomSocket";
import { hapticFanfare, hapticTap, hapticTick } from "../lib/haptics";
import { playSoundCue, unlockAudio } from "../lib/sound";
import { ConfettiBurst } from "./ConfettiBurst";
import { GameIcon } from "./ui";

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Geometry & helpers                                                         */
/* -------------------------------------------------------------------------- */

const SVG_SIZE = 320;
const CX = 160;
const CY = 160;
const WHEEL_R = 138;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function hashString(input: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

/** Deterministic landing jitter (fraction of a slice, -0.34..0.34) shared by TV & phones. */
function spinJitter(spinId: string): number {
  const hash = hashString(spinId);
  return ((hash % 1_001) / 1_000) * 0.68 - 0.34;
}

function pointOnWheel(radius: number, angleFromTopDeg: number): { x: number; y: number } {
  const rad = ((angleFromTopDeg - 90) * Math.PI) / 180;
  return { x: CX + radius * Math.cos(rad), y: CY + radius * Math.sin(rad) };
}

function contrastOn(hex: string): string {
  const cleaned = hex.trim().replace("#", "");
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : cleaned;
  if (full.length !== 6) return "#FAF6EF";
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  if (![r, g, b].every((value) => Number.isFinite(value))) return "#FAF6EF";
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1E1814" : "#FAF6EF";
}

const SHORT_NAME_OVERRIDES: Record<string, string> = {
  npat: "NPAT",
  nawho: "Most Likely",
  banter: "Banter",
  doordrink: "Do or Drink",
  wavelength: "On The Dial",
  wordshake: "Word Shake",
  riddles: "Riddles",
  lastpeek: "Last Peek",
  doodledrift: "Doodle Drift",
};

function shortName(gameId: string, name: string): string {
  const override = SHORT_NAME_OVERRIDES[gameId];
  if (override) return override;
  const cleaned = name.trim();
  if (cleaned.length <= 12) return cleaned;
  return cleaned.slice(0, 11).trimEnd() + "…";
}

interface WheelEntry {
  gameId: string;
  name: string;
  short: string;
  color: string;
  tagline: string;
  icon: string;
}

function toWheelEntry(gameId: string, manifest: GameManifest | null): WheelEntry {
  const name =
    manifest?.name ?? (gameId.length > 0 ? gameId.charAt(0).toUpperCase() + gameId.slice(1) : "Game");
  return {
    gameId,
    name,
    short: shortName(gameId, name),
    color: manifest?.accentColor ?? "#DF5435",
    tagline: manifest?.tagline ?? "",
    icon: manifest?.icon ?? "dice",
  };
}

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

export interface GameWheelModalProps {
  open: boolean;
  spin: WheelSpinEvent | null;
  manifests: readonly GameManifest[];
  isGm: boolean;
  dark?: boolean;
  /** Connected competing players (non-moderating). Games needing more are ineligible. */
  competingCount?: number;
  onSpin: (gameIds: string[]) => void;
  onPlayWinner?: (gameId: string) => void;
  onClose: () => void;
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function GameWheelModal({
  open,
  spin,
  manifests,
  isGm,
  dark = false,
  competingCount,
  onSpin,
  onPlayWinner,
  onClose,
}: GameWheelModalProps): JSX.Element | null {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => manifests.map((m) => m.id));
  const [ignoredSpinId, setIgnoredSpinId] = useState<string | null>(null);
  const [rotation, setRotation] = useState(0);
  const [landed, setLanded] = useState(false);
  const [burstTrigger, setBurstTrigger] = useState(0);
  const lastTickAtRef = useRef(0);

  const active = open || spin !== null;
  const effectiveSpin = spin !== null && spin.spinId !== ignoredSpinId ? spin : null;

  const isEligible = (manifest: GameManifest) =>
    competingCount === undefined || competingCount >= manifest.minPlayers;

  const eligibleIds = useMemo(
    () => manifests.filter(isEligible).map((m) => m.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manifests, competingCount],
  );
  const eligibleKey = eligibleIds.join(",");

  const idleSelected = useMemo(
    () => manifests.filter((m) => isEligible(m) && selectedIds.includes(m.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manifests, selectedIds, competingCount],
  );

  const wheelEntries = useMemo<WheelEntry[]>(() => {
    if (effectiveSpin) {
      return effectiveSpin.candidates.map((id) =>
        toWheelEntry(id, manifests.find((m) => m.id === id) ?? null),
      );
    }
    return idleSelected.map((m) => toWheelEntry(m.id, m));
  }, [effectiveSpin, idleSelected, manifests]);

  const winnerEntry = useMemo<WheelEntry | null>(() => {
    if (!effectiveSpin) return null;
    return (
      wheelEntries.find((entry) => entry.gameId === effectiveSpin.winnerGameId) ??
      toWheelEntry(effectiveSpin.winnerGameId, manifests.find((m) => m.id === effectiveSpin.winnerGameId) ?? null)
    );
  }, [effectiveSpin, wheelEntries, manifests]);

  /* ----------------------------- Effects ----------------------------- */

  // Reset the picker to all eligible games whenever the wheel opens idle or returns to idle.
  const spinKey = effectiveSpin?.spinId ?? null;
  useEffect(() => {
    if (!active) return;
    if (spinKey === null) {
      setSelectedIds(eligibleKey ? eligibleKey.split(",") : []);
    }
  }, [active, spinKey, eligibleKey]);

  useEffect(() => {
    if (spin === null) setIgnoredSpinId(null);
  }, [spin]);

  // Escape closes the modal.
  useEffect(() => {
    if (!active) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [active, onClose]);

  // Synced spin animation driven by server timestamps.
  useEffect(() => {
    if (!active || !effectiveSpin) {
      setRotation(0);
      setLanded(false);
      return;
    }

    const count = effectiveSpin.candidates.length;
    if (count === 0) return;

    setLanded(false);
    setRotation(0);

    const sliceAngle = 360 / count;
    const winnerIdx = Math.max(0, effectiveSpin.candidates.indexOf(effectiveSpin.winnerGameId));
    const jitter = spinJitter(effectiveSpin.spinId) * sliceAngle;
    const winnerOffset = (winnerIdx + 0.5) * sliceAngle + jitter;
    const turns = count > 8 ? 5 : 6;
    const target = turns * 360 + (360 - winnerOffset);
    const duration = Math.max(600, effectiveSpin.durationMs);
    const startedAt = effectiveSpin.startedAt;

    const fireLanding = () => {
      setLanded(true);
      setBurstTrigger((n) => n + 1);
      playSoundCue("fanfare");
      hapticFanfare();
    };

    if (prefersReducedMotion()) {
      setRotation(target);
      fireLanding();
      return;
    }

    let raf = 0;
    let finished = false;
    let lastBoundary = 0;
    lastTickAtRef.current = 0;

    const tick = () => {
      const now = Date.now();
      const elapsed = Math.max(0, now - startedAt);
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextRotation = target * eased;
      setRotation(nextRotation);

      const boundary = Math.floor(nextRotation / sliceAngle);
      if (boundary > lastBoundary && progress < 1) {
        lastBoundary = boundary;
        if (now - lastTickAtRef.current >= 28) {
          lastTickAtRef.current = now;
          playSoundCue("wheel_tick");
          hapticTick();
        }
      }

      if (progress >= 1) {
        if (!finished) {
          finished = true;
          fireLanding();
        }
        return;
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [active, effectiveSpin]);

  // On TV, auto-dismiss a few seconds after the winner is revealed.
  useEffect(() => {
    if (!dark || !active || !landed || !effectiveSpin) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, 5_500);
    return () => window.clearTimeout(timer);
  }, [dark, active, landed, effectiveSpin, onClose]);

  if (!active) return null;

  /* ----------------------------- Handlers ---------------------------- */

  const handleToggle = (gameId: string) => {
    const manifest = manifests.find((m) => m.id === gameId);
    if (manifest && !isEligible(manifest)) return;
    hapticTap();
    setSelectedIds((prev) =>
      prev.includes(gameId) ? prev.filter((id) => id !== gameId) : [...prev, gameId],
    );
  };

  const handleSpinClick = () => {
    if (idleSelected.length < 2) return;
    unlockAudio();
    hapticTap();
    onSpin(idleSelected.map((m) => m.id));
  };

  const handleSpinAgain = () => {
    unlockAudio();
    hapticTap();
    if (effectiveSpin) {
      setIgnoredSpinId(effectiveSpin.spinId);
    }
    setLanded(false);
    setRotation(0);
    setSelectedIds(eligibleIds);
  };

  const handlePlayWinner = () => {
    if (!winnerEntry || !onPlayWinner) return;
    hapticTap();
    onPlayWinner(winnerEntry.gameId);
  };

  // On TV, a tap anywhere on the card (that isn't a button) dismisses the result.
  const handleCardClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!dark || !landed) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button")) return;
    onClose();
  };

  /* ----------------------------- Geometry ---------------------------- */

  const sliceCount = wheelEntries.length;
  const sliceAngle = sliceCount > 0 ? 360 / sliceCount : 360;
  const labelFontSize = sliceCount <= 6 ? 14 : 12;
  // With 10+ slices, nudge labels slightly outward so 12px names still clear the hub.
  const labelRadius = WHEEL_R * (sliceCount > 9 ? 0.64 : 0.62);

  const pegPoints = Array.from({ length: 16 }, (_, index) => {
    const point = pointOnWheel(150, index * 22.5);
    return { ...point, bright: index % 2 === 0 };
  });

  const showPicker = effectiveSpin === null && isGm;
  const showWaiting = effectiveSpin === null && !isGm;
  const showWinner = landed && winnerEntry !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Game-Night Wheel"
    >
      <button
        type="button"
        aria-label="Close wheel"
        tabIndex={-1}
        onClick={onClose}
        className={cn(
          "absolute inset-0 h-full w-full cursor-default",
          dark ? "bg-black/75 backdrop-blur-sm" : "bg-ink/55 backdrop-blur-[2px]",
        )}
      />

      <div
        onClick={handleCardClick}
        className={cn(
          "animate-pop relative flex max-h-[94dvh] w-full flex-col overflow-hidden",
          dark
            ? "bg-stage-felt max-w-5xl rounded-[22px] border-2 border-[#FAF6EF] text-[#FAF6EF] shadow-[0_24px_70px_rgba(0,0,0,0.65)] sm:rounded-[28px]"
            : "g-sheet max-w-md rounded-3xl bg-cream text-ink",
        )}
      >
        {/* Header */}
        <div
          className={cn(
            "flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4",
            dark ? "border-b border-[#3D332B]" : "border-b border-line bg-card",
          )}
        >
          <div className="min-w-0">
            <p
              className={cn(
                "text-xs font-bold uppercase tracking-[0.16em]",
                dark ? "text-[#E7B44E]" : "text-terracotta",
              )}
            >
              Game-Night Wheel
            </p>
            <h2
              className={cn(
                "font-display truncate text-xl font-black leading-tight sm:text-2xl",
                dark ? "text-[#FAF6EF]" : "text-ink",
              )}
            >
              {showWinner
                ? "We have a winner!"
                : showPicker
                  ? "Pick tonight's next game"
                  : showWaiting
                    ? "Host is spinning…"
                    : effectiveSpin?.triggeredBy
                      ? `${effectiveSpin.triggeredBy} spun the wheel…`
                      : "Spinning the wheel…"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={cn(
              "-mr-1 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95",
              dark
                ? "text-[#FAF6EF]/75 hover:bg-[#2A221D] hover:text-[#FAF6EF]"
                : "text-stone hover:bg-card-alt hover:text-ink",
            )}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-6 sm:pt-5">
          {/* Wheel */}
          <div
            className={cn(
              "relative mx-auto w-full",
              dark ? "max-w-[300px] sm:max-w-[380px]" : "max-w-[290px]",
            )}
          >
            <svg
              viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
              className="h-auto w-full select-none"
              role="img"
              aria-label="Game selection wheel"
            >
              {/* Drop shadow ring */}
              <circle cx={CX} cy={CY + 4} r={148} fill="rgba(0,0,0,0.28)" />

              {/* Rotating slices + labels */}
              <g transform={`rotate(${rotation} ${CX} ${CY})`}>
                {sliceCount === 0 ? (
                  <circle cx={CX} cy={CY} r={WHEEL_R} fill={dark ? "#2A221D" : "#EFE8D6"} />
                ) : sliceCount === 1 ? (
                  <circle
                    cx={CX}
                    cy={CY}
                    r={WHEEL_R}
                    fill={wheelEntries[0]?.color ?? "#DF5435"}
                    stroke={dark ? "#1C1714" : "#FFFFFF"}
                    strokeWidth={2}
                  />
                ) : (
                  wheelEntries.map((entry, index) => {
                    const startAngle = index * sliceAngle;
                    const endAngle = startAngle + sliceAngle;
                    const start = pointOnWheel(WHEEL_R, startAngle);
                    const end = pointOnWheel(WHEEL_R, endAngle);
                    const largeArc = sliceAngle > 180 ? 1 : 0;
                    const path = `M ${CX} ${CY} L ${start.x} ${start.y} A ${WHEEL_R} ${WHEEL_R} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
                    const mid = startAngle + sliceAngle / 2;
                    const labelPoint = pointOnWheel(labelRadius, mid);
                    const labelRotation = mid > 180 ? mid + 90 : mid - 90;
                    return (
                      <g key={entry.gameId}>
                        <path
                          d={path}
                          fill={entry.color}
                          stroke={dark ? "#1C1714" : "#FFFFFF"}
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                        />
                        <text
                          x={labelPoint.x}
                          y={labelPoint.y}
                          transform={`rotate(${labelRotation} ${labelPoint.x} ${labelPoint.y})`}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={contrastOn(entry.color)}
                          fontSize={labelFontSize}
                          fontWeight={800}
                          style={{ pointerEvents: "none", letterSpacing: "0.01em" }}
                        >
                          {entry.short}
                        </text>
                      </g>
                    );
                  })
                )}
              </g>

              {/* Rim + peg lights */}
              <circle
                cx={CX}
                cy={CY}
                r={144}
                fill="none"
                stroke={dark ? "#FAF6EF" : "#1E1814"}
                strokeWidth={5}
              />
              {pegPoints.map((peg, index) => (
                <circle
                  key={index}
                  cx={peg.x}
                  cy={peg.y}
                  r={3.2}
                  fill={peg.bright ? "#FFD000" : dark ? "#FAF6EF" : "#E05A47"}
                  opacity={peg.bright ? 0.95 : 0.7}
                />
              ))}

              {/* Center hub cap */}
              <circle
                cx={CX}
                cy={CY}
                r={32}
                fill={dark ? "#1C1714" : "#FFFFFF"}
                stroke={dark ? "#FAF6EF" : "#1E1814"}
                strokeWidth={4}
              />
              <circle
                cx={CX}
                cy={CY}
                r={20}
                fill={dark ? "#DF5435" : "#E05A47"}
                stroke={dark ? "#1C1714" : "#FFFFFF"}
                strokeWidth={2}
              />
              <circle cx={CX} cy={CY} r={7} fill={dark ? "#FAF6EF" : "#FFFFFF"} opacity={0.9} />

              {/* Top pointer clapper */}
              <path
                d="M 160 39 L 143 8 L 177 8 Z"
                fill="#E6A23C"
                stroke={dark ? "#1C1714" : "#FFFFFF"}
                strokeWidth={3}
                strokeLinejoin="round"
              />
            </svg>

            <ConfettiBurst trigger={burstTrigger > 0 ? burstTrigger : null} dark={dark} />
          </div>

          {/* Waiting (non-GM idle) */}
          {showWaiting ? (
            <div
              className={cn(
                "mx-auto mt-3 flex max-w-sm items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-sm font-semibold",
                dark
                  ? "border-[#3D332B] bg-[#2A221D] text-[#B8AEA3]"
                  : "border-line bg-card text-stone",
              )}
            >
              <Sparkles
                className={cn("h-4 w-4 shrink-0", dark ? "text-[#E7B44E]" : "text-terracotta")}
                aria-hidden="true"
              />
              Waiting for the host to spin the wheel…
            </div>
          ) : null}

          {/* Winner card */}
          {showWinner && winnerEntry ? (
            <div
              className={cn(
                "animate-pop mx-auto mt-4 w-full max-w-md p-4 text-center",
                dark
                  ? "rounded-2xl border-2 border-[#FAF6EF] bg-[#1B1B1B] shadow-[5px_5px_0_#DF5435]"
                  : "g-card",
              )}
            >
              <p
                className={cn(
                  "text-xs font-bold uppercase tracking-[0.18em]",
                  dark ? "text-[#E7B44E]" : "text-terracotta",
                )}
              >
                The wheel has spoken
              </p>
              <div className="mt-2.5 flex items-center justify-center gap-3">
                <span
                  className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white"
                  style={{ backgroundColor: winnerEntry.color }}
                >
                  <GameIcon icon={winnerEntry.icon} className="h-7 w-7" />
                </span>
                <div className="min-w-0 text-left">
                  <h3
                    className={cn(
                      "font-display truncate text-2xl font-black leading-tight",
                      dark ? "text-[#FAF6EF]" : "text-ink",
                    )}
                  >
                    {winnerEntry.name}
                  </h3>
                  {winnerEntry.tagline ? (
                    <p
                      className={cn(
                        "mt-0.5 line-clamp-2 text-sm leading-snug",
                        dark ? "text-[#B8AEA3]" : "text-stone",
                      )}
                    >
                      {winnerEntry.tagline}
                    </p>
                  ) : null}
                </div>
              </div>

              {isGm && onPlayWinner ? (
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handlePlayWinner}
                    className={cn(
                      "btn-tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2",
                      dark
                        ? "border-2 border-[#FAF6EF] bg-[#DF5435] text-white hover:brightness-105"
                        : "border border-transparent bg-terracotta text-white hover:brightness-95",
                    )}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Configure &amp; Play
                  </button>
                  <button
                    type="button"
                    onClick={handleSpinAgain}
                    className={cn(
                      "btn-tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2",
                      dark
                        ? "border-2 border-[#5A4E44] bg-[#2A221D] text-[#FAF6EF] hover:border-[#FAF6EF]"
                        : "border border-line-strong bg-card text-ink hover:bg-card-alt",
                    )}
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                    Spin Again
                  </button>
                </div>
              ) : (
                <p
                  className={cn(
                    "mt-5 font-display text-lg font-black",
                    dark ? "text-[#FAF6EF]" : "text-ink",
                  )}
                >
                  Next up: <span style={{ color: winnerEntry.color }}>{winnerEntry.name}</span>!
                </p>
              )}

              {isGm && !onPlayWinner ? (
                <button
                  type="button"
                  onClick={handleSpinAgain}
                  className={cn(
                    "btn-tactile mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2",
                    dark
                      ? "border-2 border-[#FAF6EF] bg-[#DF5435] text-white hover:brightness-105"
                      : "border border-transparent bg-terracotta text-white hover:brightness-95",
                  )}
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                  Spin Again
                </button>
              ) : null}
            </div>
          ) : null}

          {/* GM picker */}
          {showPicker ? (
            <div className="mx-auto mt-4 w-full max-w-md">
              <p
                className={cn(
                  "mb-2 text-center text-xs font-bold uppercase tracking-[0.12em]",
                  dark ? "text-[#B8AEA3]" : "text-stone",
                )}
              >
                Pick at least 2 games · {idleSelected.length} selected
              </p>
              <div className="grid max-h-[30dvh] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                {manifests.map((manifest) => {
                  const ineligible = !isEligible(manifest);
                  const checked = !ineligible && selectedIds.includes(manifest.id);
                  return (
                    <button
                      key={manifest.id}
                      type="button"
                      onClick={() => handleToggle(manifest.id)}
                      disabled={ineligible}
                      aria-disabled={ineligible || undefined}
                      aria-pressed={checked}
                      className={cn(
                        "flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40",
                        dark
                          ? "border-[#3D332B] bg-[#2A221D] text-[#FAF6EF]"
                          : "border-line bg-card text-ink",
                        checked &&
                          (dark ? "border-[#FAF6EF]" : "border-ink/60 bg-card-alt"),
                        ineligible && "cursor-not-allowed opacity-45",
                      )}
                      style={checked ? { boxShadow: "0 0 0 2px " + manifest.accentColor + "66" } : undefined}
                    >
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: manifest.accentColor }}
                      >
                        <GameIcon icon={manifest.icon} className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold leading-tight">
                          {manifest.name}
                        </span>
                        <span
                          className={cn(
                            "block truncate text-xs leading-tight",
                            ineligible
                              ? dark
                                ? "font-bold text-[#E7B44E]"
                                : "font-bold text-terracotta"
                              : dark
                                ? "text-[#B8AEA3]"
                                : "text-stone",
                          )}
                        >
                          {ineligible
                            ? `${manifest.minPlayers}+ players`
                            : manifest.tagline}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
                          checked
                            ? dark
                              ? "border-[#FAF6EF] bg-[#DF5435] text-white"
                              : "border-ink bg-terracotta text-white"
                            : dark
                              ? "border-[#5A4E44] text-transparent"
                              : "border-line-strong text-transparent",
                        )}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* GM spinner footer */}
        {showPicker ? (
          <div
            className={cn(
              "shrink-0 px-4 py-3.5 sm:px-6",
              dark ? "border-t border-[#3D332B]" : "border-t border-line bg-card",
            )}
          >
            <button
              type="button"
              onClick={handleSpinClick}
              disabled={idleSelected.length < 2}
              className={cn(
                "btn-tactile inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-black transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
                dark
                  ? "border-2 border-[#FAF6EF] bg-[#DF5435] text-white hover:brightness-105"
                  : "border border-transparent bg-terracotta text-white hover:brightness-95",
              )}
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              {idleSelected.length < 2
                ? "Pick at least 2 games"
                : `Spin the Wheel! (${idleSelected.length})`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
