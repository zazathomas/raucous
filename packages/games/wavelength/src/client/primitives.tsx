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
  Trophy,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type { WavelengthTier } from "../shared/index.js";
import { wavelengthPointsForTier, wavelengthTierLabel } from "../shared/index.js";
import { FONT_DISPLAY, PALETTE, WAVELENGTH_CSS } from "./theme.js";

/** Matches WAVELENGTH_TIMER_ID on the server (“round”). */
export const WAVELENGTH_CLIENT_TIMER_ID = "round";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function WavelengthStyles() {
  return <style>{WAVELENGTH_CSS}</style>;
}

/* -------------------------------------------------------------------------- */
/* Formatting & timer hook                                                    */
/* -------------------------------------------------------------------------- */

/** Lowercase compact countdown like `35s` (never `35S`). */
export function formatSeconds(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${totalSec}s`;
}

export interface WavelengthTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

export function useWavelengthTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  fallbackDurationSec: number,
  phaseActive: boolean,
): WavelengthTimerState {
  const timer = timers.find((t) => t.timerId === WAVELENGTH_CLIENT_TIMER_ID) ?? null;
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

  if (!phaseActive) {
    return { active: false, remainingMs: 0, totalMs: fallbackDurationSec * 1000, paused: false };
  }

  if (!timer) {
    const fallbackMs = Math.max(0, fallbackDurationSec) * 1000;
    return {
      active: false,
      remainingMs: fallbackMs,
      totalMs: fallbackMs,
      paused: false,
    };
  }

  const paused = timer.paused;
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

export function CategoryChip({
  label,
  dark = false,
  compact = false,
}: {
  label: string;
  dark?: boolean;
  compact?: boolean;
}) {
  return (
    <span
      className="wl-chip"
      style={{
        ...(dark
          ? {
              background: "rgba(224, 90, 71, 0.24)",
              color: "#FFC4B3",
              border: "1px solid rgba(224, 90, 71, 0.5)",
            }
          : {
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
            }),
        ...(compact
          ? { fontSize: 10.5, padding: "3px 8px", lineHeight: 1.15, maxHeight: 46, overflow: "hidden" }
          : {}),
        flexShrink: 1,
        minWidth: 0,
        maxWidth: "100%",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
      }}
    >
      {label}
    </span>
  );
}

export function CountdownPill({
  remainingMs,
  totalMs,
  size = 54,
  dark = false,
  accent = PALETTE.accent,
  label,
}: {
  remainingMs: number;
  totalMs: number;
  size?: number;
  dark?: boolean;
  accent?: string;
  label?: string;
}) {
  const urgent = remainingMs <= 10000;
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  const color = urgent
    ? dark
      ? PALETTE.stageAccent
      : PALETTE.terracotta
    : dark
      ? PALETTE.feltText
      : PALETTE.espresso;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: dark ? PALETTE.feltCard : PALETTE.card,
        border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        borderRadius: 16,
        padding: "7px 12px",
      }}
    >
      <div
        className={`wl-tabular ${urgent ? "wl-clock-urgent" : ""}`}
        style={{
          fontSize: size,
          fontWeight: 900,
          lineHeight: 1,
          letterSpacing: "-0.03em",
          color,
          whiteSpace: "nowrap",
        }}
      >
        {formatSeconds(remainingMs)}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
        {label ? (
          <span
            style={{
              fontSize: dark ? 13 : 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: dark ? PALETTE.feltMuted : PALETTE.muted,
            }}
          >
            {label}
          </span>
        ) : null}
        <div
          style={{
            height: 9,
            borderRadius: 999,
            background: dark ? "rgba(255,255,255,0.12)" : PALETTE.cardAlt,
            border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
            overflow: "hidden",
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
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Tier badges                                                                */
/* -------------------------------------------------------------------------- */

export const TIER_META: Record<
  WavelengthTier,
  {
    label: string;
    points: number;
    lightBg: string;
    lightFg: string;
    lightBorder: string;
    darkBg: string;
    darkFg: string;
  }
> = {
  bullseye: {
    label: "BULLSEYE",
    points: wavelengthPointsForTier("bullseye"),
    lightBg: PALETTE.terracottaSoft,
    lightFg: PALETTE.rust,
    lightBorder: PALETTE.terracottaBorder,
    darkBg: "rgba(255, 122, 99, 0.24)",
    darkFg: "#FFC4B3",
  },
  close: {
    label: "CLOSE",
    points: wavelengthPointsForTier("close"),
    lightBg: PALETTE.ochreSoft,
    lightFg: PALETTE.rust,
    lightBorder: PALETTE.ochreBorder,
    darkBg: "rgba(231, 180, 78, 0.22)",
    darkFg: "#F4D696",
  },
  near: {
    label: "NEAR",
    points: wavelengthPointsForTier("near"),
    lightBg: PALETTE.sageSoft,
    lightFg: PALETTE.sage,
    lightBorder: PALETTE.sageBorder,
    darkBg: "rgba(87, 174, 142, 0.22)",
    darkFg: "#9BE8CB",
  },
  miss: {
    label: "MISS",
    points: 0,
    lightBg: PALETTE.cardAlt,
    lightFg: PALETTE.muted,
    lightBorder: PALETTE.border,
    darkBg: "rgba(255,255,255,0.07)",
    darkFg: PALETTE.feltMuted,
  },
};

export function TierBadge({
  tier,
  points,
  dark = false,
  size = "md",
}: {
  tier: WavelengthTier;
  points?: number;
  dark?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const meta = TIER_META[tier];
  const shownPoints = points ?? meta.points;
  const fontSize = size === "lg" ? 18 : size === "sm" ? 11 : 13;
  return (
    <span
      className="wl-chip wl-tabular wl-pop"
      style={{
        background: dark ? meta.darkBg : meta.lightBg,
        color: dark ? meta.darkFg : meta.lightFg,
        border: `1px solid ${dark ? "rgba(255,255,255,0.12)" : meta.lightBorder}`,
        fontSize,
        fontWeight: 900,
        letterSpacing: "0.04em",
        padding: size === "lg" ? "8px 16px" : undefined,
      }}
    >
      <Trophy size={fontSize + 1} />
      {meta.label}
      {tier !== "miss" ? (
        <span style={{ opacity: 0.92 }}>+{shownPoints}</span>
      ) : (
        <span style={{ opacity: 0.85 }}>{wavelengthTierLabel(tier)}</span>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Standings board                                                            */
/* -------------------------------------------------------------------------- */

function rankBadgeStyle(rank: number, dark: boolean, scoreless = false): CSSProperties {
  if (!scoreless && rank === 1) {
    return {
      background: PALETTE.ochre,
      color: "var(--g-on-ochre, #FFFFFF)",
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
  rank,
  scoreless,
  unit,
  dark,
}: {
  entry: LeaderboardEntry;
  rank: number;
  scoreless: boolean;
  unit: string;
  dark: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const isGold = !scoreless && rank === 1 && entry.score > 0;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: dark ? "12px 14px" : "10px 12px",
        borderRadius: 16,
        background: dark
          ? isGold
            ? "rgba(217, 155, 38, 0.14)"
            : PALETTE.feltCardAlt
          : isGold
            ? PALETTE.ochreSoft
            : PALETTE.cardAlt,
        border: `1px solid ${
          dark
            ? isGold
              ? "rgba(217, 155, 38, 0.4)"
              : PALETTE.feltBorder
            : isGold
              ? PALETTE.ochreBorder
              : PALETTE.border
        }`,
      }}
    >
      <span
        className="wl-tabular"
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
          ...rankBadgeStyle(rank, dark, scoreless),
        }}
      >
        {rank}
      </span>

      {entry.teamColor ? (
        <span
          aria-hidden="true"
          style={{
            width: 22,
            height: 22,
            borderRadius: 8,
            background: entry.teamColor,
            border: "2px solid rgba(255,255,255,0.55)",
            flexShrink: 0,
          }}
        />
      ) : entry.avatarColor && entry.avatarIcon ? (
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
        {entry.memberIds && entry.memberIds.length > 0 ? (
          <div style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginTop: 2 }}>
            {entry.memberIds.length} {entry.memberIds.length === 1 ? "player" : "players"}
            {entry.badge ? ` · ${entry.badge}` : ""}
          </div>
        ) : entry.badge ? (
          <div style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginTop: 2 }}>
            {entry.badge}
          </div>
        ) : null}
      </div>

      {entry.delta !== 0 ? (
        <span
          className="wl-chip wl-tabular"
          style={{
            background: entry.delta > 0 ? PALETTE.sageSoft : PALETTE.terracottaSoft,
            color: entry.delta > 0 ? "#1B5E46" : PALETTE.rust,
            border: "none",
            padding: "3px 8px",
          }}
        >
          {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
        </span>
      ) : null}

      <span
        className="wl-tabular"
        style={{
          display: "inline-flex",
          alignItems: "baseline",
          gap: 4,
          fontWeight: 900,
          fontSize: 20,
          color: textColor,
          flexShrink: 0,
        }}
      >
        {entry.score}
        <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor }}>{unit}</span>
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
    return (
      <div
        style={{
          padding: 20,
          textAlign: "center",
          fontSize: 14,
          fontWeight: 700,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        Standings appear after the first round resolves.
      </div>
    );
  }
  const topScore = leaderboard.entries.reduce(
    (max, entry) => Math.max(max, entry.score),
    0,
  );
  const scoreless = topScore <= 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize: 18,
          fontWeight: 900,
          color: dark ? PALETTE.feltText : PALETTE.espresso,
          minWidth: 0,
          maxWidth: "100%",
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {leaderboard.title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {leaderboard.entries.map((entry, index) => (
          <LeaderboardRow
            key={entry.id}
            entry={entry}
            rank={scoreless ? index + 1 : entry.rank}
            scoreless={scoreless}
            unit={leaderboard.unit}
            dark={dark}
          />
        ))}
      </div>
    </div>
  );
}
/* -------------------------------------------------------------------------- */
/* Two-tap confirm button (host + playing-GM overrides)                       */
/* -------------------------------------------------------------------------- */

export function ConfirmButton({
  label,
  confirmLabel,
  icon,
  disabled,
  onConfirm,
  variant = "ghost",
  resetKey,
}: {
  label: string;
  confirmLabel: string;
  icon: ReactNode;
  disabled: boolean;
  onConfirm: () => void;
  variant?: "ghost" | "primary" | "sage";
  resetKey?: string | number;
}) {
  const [armed, setArmed] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    setArmed(false);
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, [resetKey]);

  useEffect(() => {
    if (disabled && armed) {
      setArmed(false);
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    }
  }, [disabled, armed]);

  const handleClick = () => {
    if (disabled) return;
    if (armed) {
      setArmed(false);
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      onConfirm();
      return;
    }
    setArmed(true);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => setArmed(false), 3000);
  };

  const cls =
    variant === "primary"
      ? "wl-btn wl-btn-primary"
      : variant === "sage"
        ? "wl-btn wl-btn-sage"
        : "wl-btn wl-btn-ghost";

  return (
    <button
      type="button"
      className={cls}
      disabled={disabled}
      onClick={handleClick}
      style={{
        flex: "1 1 120px",
        padding: "11px 12px",
        fontSize: 13,
        minHeight: 44,
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </button>
  );
}
