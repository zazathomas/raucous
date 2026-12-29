import type {
  ActiveTimerPublic,
  AvatarColorId,
  AvatarIconId,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import {
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import {
  AlertCircle,
  Ban,
  Flag,
  Pause,
  Play,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type { NpatAnswerView } from "../shared/index.js";
import { DISPLAY_FONT_STACK, NPAT_CSS, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function NpatStyles() {
  return <style>{NPAT_CSS}</style>;
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

export function formatClock(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* Timer hook                                                                 */
/* -------------------------------------------------------------------------- */

export interface GameTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

export function useGameTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  timerId: string,
  fallbackDurationSec: number,
  viewPaused: boolean,
): GameTimerState {
  const timer = timers.find((t) => t.timerId === timerId) ?? null;
  const [tick, setTick] = useState(0);
  const syncedAtRef = useRef<number>(Date.now());
  const syncKey = `${serverNow}:${timer?.timerId ?? ""}:${timer?.startedAt ?? 0}:${
    timer?.endsAt ?? 0
  }:${timer?.remainingMs ?? 0}:${timer?.paused ?? false}`;

  useEffect(() => {
    syncedAtRef.current = Date.now();
    setTick((n) => n + 1);
  }, [syncKey]);

  useEffect(() => {
    if (!timer) return undefined;
    const id = window.setInterval(() => setTick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [timer?.timerId, timer?.startedAt, timer?.paused]);

  void tick;

  if (!timer) {
    const fallbackMs = Math.max(0, fallbackDurationSec) * 1000;
    return {
      active: false,
      remainingMs: fallbackMs,
      totalMs: fallbackMs,
      paused: false,
    };
  }

  const paused = timer.paused || viewPaused;
  const elapsed = paused ? 0 : Math.max(0, Date.now() - syncedAtRef.current);
  const remainingMs = Math.max(0, timer.remainingMs - elapsed);
  return {
    active: true,
    remainingMs,
    totalMs: timer.durationMs > 0 ? timer.durationMs : fallbackDurationSec * 1000,
    paused,
  };
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

/** Keep a writer's screen awake during the writing race. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return undefined;
    if (typeof navigator === "undefined" || typeof document === "undefined") return undefined;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return undefined;

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = () => {
      nav.wakeLock
        ?.request("screen")
        .then((lock) => {
          if (cancelled) {
            void lock.release().catch(() => undefined);
            return;
          }
          sentinel = lock;
        })
        .catch(() => undefined);
    };

    acquire();

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !sentinel) {
        acquire();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
    };
  }, [active]);
}

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

export function AvatarBadge({
  color,
  icon,
  size = 44,
  ringColor,
}: {
  color: AvatarColorId;
  icon: AvatarIconId;
  size?: number;
  ringColor?: string;
}) {
  const swatch = getAvatarColor(color);
  const glyph = getAvatarIcon(icon);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: swatch.hex,
        color: swatch.textHex,
        border: `2.5px solid ${ringColor ?? swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        lineHeight: 1,
        flexShrink: 0,
        boxShadow: "0 2px 6px rgba(31,26,23,0.18)",
      }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          overflow: "hidden",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OperativeAvatarSvg id={glyph.id} />
      </span>
    </span>
  );
}

export function LetterBadge({
  letter,
  size = 56,
  dark = false,
  spinning = false,
}: {
  letter: string;
  size?: number;
  dark?: boolean;
  spinning?: boolean;
}) {
  const display = letter.trim().toUpperCase() || "?";
  return (
    <span
      aria-label={`Round letter ${display}`}
      className={spinning ? "npat-spin-letter" : "npat-pop"}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: PALETTE.sageBtn,
        color: PALETTE.sageBtnText,
        border: `2px solid ${dark ? PALETTE.stageSage : PALETTE.sageBorder}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: DISPLAY_FONT_STACK,
        fontWeight: 900,
        fontSize: Math.round(size * 0.46),
        lineHeight: 1,
        letterSpacing: 0,
        overflow: "hidden",
        boxSizing: "border-box",
        padding: 0,
        boxShadow: dark ? "0 12px 30px rgba(0,0,0,0.35)" : "0 4px 0 #1F5B45",
        flexShrink: 0,
      }}
    >
      {display}
    </span>
  );
}

export function SectionTitle({
  children,
  hint,
  dark = false,
}: {
  children: ReactNode;
  hint?: string;
  dark?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        {children}
      </div>
      {hint ? (
        <div style={{ fontSize: 13, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export function PausedBanner({
  dark = false,
  canResume = false,
  onResume,
}: {
  dark?: boolean;
  canResume?: boolean;
  onResume?: () => void;
}) {
  return (
    <div
      className="npat-chip"
      style={{
        alignSelf: "center",
        background: dark ? "rgba(217, 155, 38, 0.2)" : PALETTE.ochreSoft,
        color: dark ? PALETTE.stageOchre : "#8A6012",
        border: `1px solid ${dark ? "rgba(217, 155, 38, 0.45)" : PALETTE.ochreBorder}`,
        padding: "7px 13px",
        fontSize: 13,
      }}
    >
      <Pause size={14} />
      Timer paused
      {canResume && onResume ? (
        <button
          type="button"
          className="npat-btn npat-btn-ochre"
          onClick={onResume}
          style={{ padding: "4px 10px", fontSize: 11, marginLeft: 4, minHeight: 40 }}
        >
          <Play size={11} /> Resume
        </button>
      ) : null}
    </div>
  );
}

export function CountdownDisplay({
  remainingMs,
  totalMs,
  paused,
  size = 64,
  dark = false,
  accent = PALETTE.sage,
  urgentThresholdMs = 10000,
}: {
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  size?: number;
  dark?: boolean;
  accent?: string;
  urgentThresholdMs?: number;
}) {
  const urgent = !paused && urgentThresholdMs > 0 && remainingMs <= urgentThresholdMs;
  const color = paused
    ? dark
      ? PALETTE.feltMuted
      : PALETTE.muted
    : urgent
      ? PALETTE.terracotta
      : dark
        ? PALETTE.feltText
        : PALETTE.espresso;
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        width: "100%",
      }}
    >
      <div
        className={`npat-tabular ${urgent ? "npat-clock-urgent" : ""}`}
        style={{
          fontSize: size,
          fontWeight: 900,
          lineHeight: 1,
          letterSpacing: "-0.02em",
          color,
        }}
      >
        {formatClock(remainingMs)}
      </div>
      <div
        style={{
          width: "100%",
          height: 9,
          borderRadius: 999,
          background: dark ? "rgba(255,255,255,0.12)" : PALETTE.cardAlt,
          overflow: "hidden",
          border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: "100%",
            borderRadius: 999,
            background: urgent ? PALETTE.terracotta : dark ? PALETTE.stageOchre : accent,
            transition: "width 0.12s linear",
          }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Answer evaluation badges                                                   */
/* -------------------------------------------------------------------------- */

export function AnswerResultBadge({
  answer,
  dark = false,
  compact = false,
}: {
  answer: NpatAnswerView;
  dark?: boolean;
  compact?: boolean;
}) {
  const padding = compact ? "2px 7px" : "4px 9px";
  // TV / dark surfaces (10-foot viewing distance) never drop below 12px.
  const fontSize = dark ? 12 : compact ? 10 : 11;

  if (!answer.hasAnswer) {
    return (
      <span
        className="npat-chip"
        style={{
          padding,
          fontSize,
          background: dark ? "rgba(255,255,255,0.07)" : PALETTE.cardAlt,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
          border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        }}
      >
        <AlertCircle size={11} /> Blank · 0
      </span>
    );
  }
  if (!answer.startsWithLetter) {
    return (
      <span
        className="npat-chip"
        style={{
          padding,
          fontSize,
          background: dark ? "rgba(224, 90, 58, 0.16)" : PALETTE.terracottaSoft,
          color: dark ? "#FFAD95" : PALETTE.terracotta,
          border: `1px solid ${dark ? "rgba(224, 90, 58, 0.4)" : PALETTE.terracottaBorder}`,
        }}
      >
        <AlertCircle size={11} /> Wrong letter · 0
      </span>
    );
  }
  if (answer.struck) {
    return (
      <span
        className="npat-chip npat-stamp"
        style={{
          padding,
          fontSize,
          background: dark ? PALETTE.terracotta : PALETTE.terracottaSoft,
          color: dark ? "#FFFFFF" : PALETTE.terracotta,
          border: `1px solid ${dark ? "transparent" : PALETTE.terracottaBorder}`,
          fontWeight: 800,
          letterSpacing: "0.04em",
        }}
      >
        <Ban size={11} /> CAPPED! · 0
      </span>
    );
  }
  if (answer.unique) {
    return (
      <span
        className="npat-chip"
        style={{
          padding,
          fontSize,
          background: dark ? "rgba(45, 122, 94, 0.35)" : PALETTE.sageSoft,
          color: dark ? "#9BE8CB" : PALETTE.sage,
          border: `1px solid ${dark ? "rgba(87, 174, 142, 0.55)" : PALETTE.sageBorder}`,
        }}
      >
        <Sparkles size={11} /> Unique +10
      </span>
    );
  }
  return (
    <span
      className="npat-chip"
      style={{
        padding,
        fontSize,
        background: dark ? "rgba(217, 155, 38, 0.2)" : PALETTE.ochreSoft,
        color: dark ? PALETTE.stageOchre : "#8A6012",
        border: `1px solid ${dark ? "rgba(217, 155, 38, 0.45)" : PALETTE.ochreBorder}`,
      }}
    >
      <Users size={11} /> Shared ×{answer.duplicateCount} · +5
    </span>
  );
}

export function FlaggedBadge({
  answer,
  dark = false,
  compact = false,
}: {
  answer: NpatAnswerView;
  dark?: boolean;
  compact?: boolean;
}) {
  if (!answer.flagged && !answer.gmStruck && answer.gmOverride === "none") return null;
  return (
    <span
      className="npat-chip"
      style={{
        padding: compact ? "2px 7px" : "4px 9px",
        fontSize: compact ? 10 : 11,
        background: dark ? "rgba(224, 90, 58, 0.18)" : PALETTE.terracottaSoft,
        color: dark ? "#FFAD95" : PALETTE.terracotta,
        border: `1px solid ${dark ? "rgba(224, 90, 58, 0.4)" : PALETTE.terracottaBorder}`,
      }}
    >
      <Flag size={11} /> Cap! call
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Leaderboard boards                                                         */
/* -------------------------------------------------------------------------- */

function rankBadgeStyle(rank: number, dark: boolean): CSSProperties {
  if (rank === 1) {
    return {
      background: PALETTE.ochre,
      color: PALETTE.espresso,
      border: "1px solid #B8841A",
    };
  }
  if (rank === 2) {
    return {
      background: dark ? "#3B332B" : PALETTE.cardAlt,
      color: dark ? PALETTE.feltText : PALETTE.espresso,
      border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.borderStrong}`,
    };
  }
  return {
    background: dark ? "#2C2520" : PALETTE.cream,
    color: dark ? PALETTE.feltMuted : PALETTE.muted,
    border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
  };
}

function LeaderboardRow({
  entry,
  unit,
  dark,
}: {
  entry: LeaderboardEntry;
  unit: string;
  dark: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: dark ? "12px 14px" : "10px 12px",
        borderRadius: 16,
        background: dark
          ? entry.rank === 1
            ? "rgba(217, 155, 38, 0.14)"
            : PALETTE.feltCardAlt
          : entry.rank === 1
            ? PALETTE.ochreSoft
            : PALETTE.cardAlt,
        border: `1px solid ${
          dark
            ? entry.rank === 1
              ? "rgba(217, 155, 38, 0.4)"
              : PALETTE.feltBorder
            : entry.rank === 1
              ? PALETTE.ochreBorder
              : PALETTE.border
        }`,
      }}
    >
      <span
        className="npat-tabular"
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13,
          fontWeight: 800,
          flexShrink: 0,
          ...rankBadgeStyle(entry.rank, dark),
        }}
      >
        {entry.rank}
      </span>

      {entry.avatarColor && entry.avatarIcon ? (
        <AvatarBadge color={entry.avatarColor} icon={entry.avatarIcon} size={32} />
      ) : null}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 700,
            fontSize: 15,
            color: textColor,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {entry.label}
        </div>
        {entry.badge ? (
          <div style={{ fontSize: 12, fontWeight: 700, color: mutedColor, marginTop: 2 }}>
            {entry.badge}
          </div>
        ) : null}
      </div>

      {entry.delta !== 0 ? (
        <span
          className="npat-chip npat-tabular"
          style={{
            background: entry.delta > 0 ? "rgba(45, 122, 94, 0.18)" : "rgba(224, 90, 58, 0.16)",
            color:
              entry.delta > 0
                ? dark
                  ? "#8FE0C0"
                  : PALETTE.sage
                : dark
                  ? "#FFAD95"
                  : PALETTE.terracotta,
            border: "none",
            padding: "3px 8px",
            fontSize: 12,
          }}
        >
          {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
        </span>
      ) : null}

      <span
        className="npat-tabular"
        style={{
          fontWeight: 800,
          fontSize: 18,
          color: textColor,
          minWidth: 46,
          textAlign: "right",
        }}
      >
        {entry.score}
        <span style={{ fontSize: 12, fontWeight: 700, color: mutedColor, marginLeft: 4 }}>
          {unit}
        </span>
      </span>
    </div>
  );
}

export function StandingsBoard({
  leaderboard,
  dark = false,
}: {
  leaderboard: LeaderboardSnapshot | null;
  dark?: boolean;
}) {
  if (!leaderboard || leaderboard.entries.length === 0) {
    const emptyColor = dark ? PALETTE.feltMuted : PALETTE.muted;
    return (
      <div
        className="npat-card"
        style={{
          padding: 20,
          textAlign: "center",
          color: emptyColor,
          background: dark ? PALETTE.feltCard : PALETTE.card,
          borderColor: dark ? PALETTE.feltBorder : PALETTE.border,
        }}
      >
        Scores will appear once the first round is scored.
      </div>
    );
  }

  const titleColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <h3 style={{ margin: 0, fontSize: dark ? 22 : 18, fontWeight: 800, color: titleColor, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
          {leaderboard.title}
        </h3>
        {leaderboard.subtitle ? (
          <span style={{ fontSize: 12, fontWeight: 600, color: mutedColor, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {leaderboard.subtitle}
          </span>
        ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {leaderboard.entries.map((entry) => (
          <LeaderboardRow key={entry.id} entry={entry} unit={leaderboard.unit} dark={dark} />
        ))}
      </div>
    </div>
  );
}
