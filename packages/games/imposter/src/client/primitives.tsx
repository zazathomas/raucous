import type {
  ActiveTimerPublic,
  AvatarColorId,
  AvatarIconId,
  Difficulty,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import {
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import { imposterDifficultyLabel } from "../shared/index.js";
import { IMPOSTER_CSS, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function ImposterStyles() {
  return <style>{IMPOSTER_CSS}</style>;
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
/* Hooks                                                                      */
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
    const fallbackMs = fallbackDurationSec * 1000;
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

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
/* -------------------------------------------------------------------------- */

export function AvatarBadge({
  color,
  icon,
  size = 44,
  ringColor,
  muted = false,
}: {
  color: AvatarColorId;
  icon: AvatarIconId;
  size?: number;
  ringColor?: string;
  muted?: boolean;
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
        background: muted ? PALETTE.borderStrong : swatch.hex,
        color: muted ? PALETTE.card : swatch.textHex,
        border: `2.5px solid ${ringColor ?? swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        lineHeight: 1,
        flexShrink: 0,
        boxShadow: "0 2px 6px rgba(31,26,23,0.18)",
        opacity: muted ? 0.7 : 1,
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

const DIFFICULTY_STYLES: Record<Difficulty, { bg: string; fg: string; border: string }> = {
  easy: { bg: PALETTE.sageSoft, fg: PALETTE.sage, border: "#BFE0D3" },
  medium: { bg: PALETTE.ochreSoft, fg: "#8A6012", border: "#EBD39A" },
  hard: { bg: PALETTE.terracottaSoft, fg: "#A63A1F", border: "#F0BFB1" },
};

export function DifficultyPill({
  difficulty,
  dark = false,
}: {
  difficulty: Difficulty;
  dark?: boolean;
}) {
  const style = DIFFICULTY_STYLES[difficulty];
  return (
    <span
      className="imposter-chip"
      style={
        dark
          ? {
              background: "rgba(255,255,255,0.08)",
              color: PALETTE.feltText,
              border: `1px solid ${PALETTE.feltBorder}`,
            }
          : {
              background: style.bg,
              color: style.fg,
              border: `1px solid ${style.border}`,
            }
      }
    >
      {imposterDifficultyLabel(difficulty)}
    </span>
  );
}

export function CategoryChip({ label, dark = false }: { label: string; dark?: boolean }) {
  return (
    <span
      className="imposter-chip"
      style={
        dark
          ? {
              background: "rgba(217, 155, 38, 0.16)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.35)",
            }
          : {
              background: PALETTE.cardAlt,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.border}`,
            }
      }
    >
      {label}
    </span>
  );
}

export function SectionTitle({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: PALETTE.muted,
        }}
      >
        {children}
      </div>
      {hint ? <div style={{ fontSize: 13, color: PALETTE.muted }}>{hint}</div> : null}
    </div>
  );
}

export function CountdownDisplay({
  remainingMs,
  totalMs,
  paused,
  size = 64,
  dark = false,
  accent = PALETTE.plum,
}: {
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  size?: number;
  dark?: boolean;
  accent?: string;
}) {
  const urgent = !paused && remainingMs <= 10000;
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
        className={`imposter-tabular ${urgent ? "imposter-clock-urgent" : ""}`}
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
            background: urgent ? PALETTE.terracotta : dark ? PALETTE.ochre : accent,
            transition: "width 0.12s linear",
          }}
        />
      </div>
    </div>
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
              ? "#EBD39A"
              : PALETTE.border
        }`,
      }}
    >
      <span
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
          className="imposter-chip"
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
        className="imposter-tabular"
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
        className="imposter-card"
        style={{
          padding: 20,
          textAlign: "center",
          color: emptyColor,
          background: dark ? PALETTE.feltCard : PALETTE.card,
          borderColor: dark ? PALETTE.feltBorder : PALETTE.border,
        }}
      >
        Scores will appear here once the clue circle wraps.
      </div>
    );
  }

  const titleColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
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
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
          {leaderboard.entries.map((entry) => (
            <LeaderboardRow key={entry.id} entry={entry} unit={leaderboard.unit} dark={dark} />
          ))}
        </div>
      </div>
    </div>
  );
}
