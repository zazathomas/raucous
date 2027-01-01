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
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  Flame,
  Lock,
  Pause,
  Play,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type {
  BanterAction,
  BanterMatchupResultPublic,
  BanterPhase,
  BanterPodiumView,
  BanterPromptPublic,
  BanterRoundSummaryView,
  BanterRoundType,
  BanterScoreRow,
  BanterView,
} from "../shared/index.js";
import { banterMatchupKindLabel, banterRoundTypeLabel } from "../shared/index.js";
import { BANTER_CSS, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function BanterStyles() {
  return <style>{BANTER_CSS}</style>;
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

export function RoundTypeChip({
  roundType,
  dark = false,
}: {
  roundType: BanterRoundType;
  dark?: boolean;
}) {
  const isFinal = roundType === "final";
  return (
    <span
      className="banter-chip"
      style={
        dark
          ? {
              background: isFinal ? "rgba(231, 180, 78, 0.24)" : "rgba(194, 123, 164, 0.26)",
              color: isFinal ? "#F4D696" : "#F4CFE4",
              border: `1px solid ${isFinal ? "rgba(231, 180, 78, 0.55)" : "rgba(194, 123, 164, 0.55)"}`,
              letterSpacing: "0.06em",
            }
          : {
              background: isFinal ? PALETTE.ochreSoft : PALETTE.plumSoft,
              color: isFinal ? "#8A6012" : PALETTE.plum,
              border: `1px solid ${isFinal ? PALETTE.ochreBorder : PALETTE.borderStrong}`,
              letterSpacing: "0.04em",
            }
      }
    >
      {isFinal ? <Flame size={13} strokeWidth={2.5} /> : <Sparkles size={13} strokeWidth={2.5} />}
      {banterRoundTypeLabel(roundType)}
    </span>
  );
}

export function CategoryChip({ label, dark = false }: { label: string; dark?: boolean }) {
  return (
    <span
      className="banter-chip"
      style={
        dark
          ? {
              background: "rgba(194, 123, 164, 0.32)",
              color: "#F3CDE3",
              border: "1px solid rgba(194, 123, 164, 0.6)",
            }
          : {
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              border: `1px solid ${PALETTE.borderStrong}`,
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
        <div style={{ fontSize: 13, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>{hint}</div>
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
        className={`banter-tabular ${urgent ? "banter-clock-urgent" : ""}`}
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

export function ProgressMeter({
  value,
  total,
  dark = false,
  accent = PALETTE.plum,
  height = 10,
}: {
  value: number;
  total: number;
  dark?: boolean;
  accent?: string;
  height?: number;
}) {
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((value / total) * 100))) : 0;
  return (
    <div
      style={{
        width: "100%",
        height,
        borderRadius: 999,
        background: dark ? "rgba(255,255,255,0.12)" : PALETTE.cardAlt,
        border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          borderRadius: 999,
          background: accent,
          transition: "width 0.25s ease",
        }}
      />
    </div>
  );
}

export function PausedBanner({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className="banter-chip"
      style={{
        alignSelf: "center",
        background: dark ? "rgba(231, 180, 78, 0.22)" : PALETTE.ochreSoft,
        color: dark ? "#F4D696" : "#8A6012",
        border: `1px solid ${dark ? "rgba(231, 180, 78, 0.45)" : PALETTE.ochreBorder}`,
        padding: "7px 14px",
        fontSize: 13,
      }}
    >
      <Pause size={13} /> Paused by GM — hold that punchline!
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Leaderboard boards                                                         */
/* -------------------------------------------------------------------------- */

function rankBadgeStyle(rank: number, dark: boolean, scoreless = false): CSSProperties {
  if (!scoreless && rank === 1) {
    return {
      background: PALETTE.ochre,
      color: PALETTE.onOchre,
      border: "1px solid color-mix(in srgb, #B8841A 70%, #000)",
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
            ? "rgba(231, 180, 78, 0.14)"
            : PALETTE.feltCardAlt
          : entry.rank === 1
            ? PALETTE.ochreSoft
            : PALETTE.cardAlt,
        border: `1px solid ${
          dark
            ? entry.rank === 1
              ? "rgba(231, 180, 78, 0.4)"
              : PALETTE.feltBorder
            : entry.rank === 1
              ? PALETTE.ochreBorder
              : PALETTE.border
        }`,
      }}
    >
      <span
        className="banter-tabular"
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
        <AvatarBadge
          color={entry.avatarColor}
          icon={entry.avatarIcon}
          size={32}
          ringColor={dark ? entry.teamColor : undefined}
        />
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
          <div style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginTop: 2 }}>
            {entry.badge}
          </div>
        ) : null}
      </div>

      {entry.delta !== 0 ? (
        <span
          className="banter-chip banter-tabular"
          style={{
            background: entry.delta > 0 ? PALETTE.sageSoft : PALETTE.terracottaSoft,
            color: entry.delta > 0 ? "#1B5E46" : PALETTE.rust,
            border: "none",
            padding: "3px 8px",
            fontSize: 11,
          }}
        >
          {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
        </span>
      ) : null}

      <span
        className="banter-tabular"
        style={{
          fontWeight: 800,
          fontSize: 18,
          color: textColor,
          minWidth: 46,
          textAlign: "right",
        }}
      >
        {entry.score}
        <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginLeft: 4 }}>{unit}</span>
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
        className="banter-card"
        style={{
          padding: 20,
          textAlign: "center",
          color: emptyColor,
          background: dark ? PALETTE.feltCard : PALETTE.card,
          borderColor: dark ? PALETTE.feltBorder : PALETTE.border,
        }}
      >
        Scores will appear here once the punchlines start landing.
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

/* -------------------------------------------------------------------------- */
/* Prompt & reveal boards                                                     */
/* -------------------------------------------------------------------------- */

export function PromptBanner({
  prompt,
  dark = false,
  compact = false,
  big = false,
  label,
}: {
  prompt: BanterPromptPublic;
  dark?: boolean;
  compact?: boolean;
  big?: boolean;
  label?: string;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  return (
    <div
      className="banter-pop"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: big ? 8 : compact ? 5 : 10,
        alignItems: "center",
        textAlign: "center",
        padding: big ? "4px 2px" : compact ? "2px 2px" : "4px 2px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        {label ? (
          <span
            className="banter-chip"
            style={
              dark
                ? {
                    background: "rgba(255,255,255,0.08)",
                    color: PALETTE.feltMuted,
                    border: `1px solid ${PALETTE.feltBorder}`,
                    letterSpacing: "0.08em",
                    fontSize: big ? 15 : dark ? 13 : 12,
                  }
                : {
                    background: PALETTE.cardAlt,
                    color: PALETTE.muted,
                    border: `1px solid ${PALETTE.border}`,
                    letterSpacing: "0.08em",
                  }
            }
          >
            {label}
          </span>
        ) : null}
        <CategoryChip label={prompt.category} dark={dark} />
      </div>
      <div
        className="banter-display"
        style={{
          fontSize: big ? "clamp(20px, min(2.5vw, 3.8vh), 36px)" : compact ? 18 : 25,
          fontWeight: 800,
          lineHeight: 1.14,
          color: textColor,
          maxWidth: "min(980px, 100%)",
          minWidth: 0,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {prompt.prompt}
      </div>
    </div>
  );
}

export function RevealBoard({
  reveal,
  dark = false,
  compact = false,
  big = false,
}: {
  reveal: BanterMatchupResultPublic;
  dark?: boolean;
  compact?: boolean;
  big?: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const winnerCount = reveal.winnerAuthorIds.length;
  // TV reveal: 2+ captions sit in a 2-column grid so duels and 3-4 caption
  // all-in boards fit inside the 1280×800 TV viewport without clipping.
  const gridMode = big && reveal.entries.length >= 2;
  const denseGrid = big && reveal.entries.length >= 3;
  const scrollableBoard = gridMode && reveal.entries.length >= 5;
  const revealColumns = big && reveal.entries.length >= 5 ? 3 : 2;

  return (
    <div
      style={{
        display: gridMode ? "grid" : "flex",
        gridTemplateColumns: gridMode ? `repeat(${revealColumns}, minmax(0, 1fr))` : undefined,
        flexDirection: gridMode ? undefined : "column",
        gap: gridMode ? (denseGrid ? 8 : 12) : big ? 10 : compact ? 8 : 12,
        ...(big
          ? {
              maxHeight: "100%",
              overflow: "hidden" as const,
            }
          : {}),
        ...(scrollableBoard
          ? {
              overflowY: "auto" as const,
              paddingRight: 4,
              minHeight: 0,
              flex: 1,
            }
          : {}),
      }}
    >
      {reveal.entries.map((entry, index) => {
        const letter = String.fromCharCode(65 + index);
        const isTop = entry.isWinner && !entry.isBlank;
        const barColor = entry.isCleanSweep
          ? PALETTE.ochre
          : isTop
            ? PALETTE.sage
            : entry.isBlank
              ? PALETTE.borderStrong
              : PALETTE.plum;
        return (
          <div
            key={entry.captionId}
            className={entry.isCleanSweep ? "banter-slide-up" : undefined}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: denseGrid ? 6 : big ? 9 : compact ? 9 : 12,
              padding: denseGrid
                ? "8px 10px"
                : big
                  ? "12px 16px"
                  : compact
                    ? "10px 12px"
                    : "13px 14px",
              borderRadius: denseGrid ? 12 : 16,
              background: dark
                ? entry.isCleanSweep
                  ? "rgba(231, 180, 78, 0.14)"
                  : entry.isOwn
                    ? "rgba(194, 123, 164, 0.16)"
                    : PALETTE.feltCardAlt
                : entry.isCleanSweep
                  ? PALETTE.ochreSoft
                  : entry.isOwn
                    ? PALETTE.plumSoft
                    : PALETTE.cardAlt,
              border: `1.5px solid ${
                dark
                  ? entry.isCleanSweep
                    ? "rgba(231, 180, 78, 0.5)"
                    : entry.isOwn
                      ? "rgba(194, 123, 164, 0.55)"
                      : PALETTE.feltBorder
                  : entry.isCleanSweep
                    ? PALETTE.ochreBorder
                    : entry.isOwn
                      ? PALETTE.borderStrong
                      : PALETTE.border
              }`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <span
                  style={{
                    width: denseGrid ? 22 : big ? 34 : 24,
                    height: denseGrid ? 22 : big ? 34 : 24,
                    borderRadius: denseGrid ? 8 : big ? 11 : 8,
                    background: dark ? "rgba(255,255,255,0.1)" : PALETTE.card,
                    border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
                    color: mutedColor,
                    fontSize: denseGrid ? 12 : big ? 17 : 12,
                    fontWeight: 800,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {letter}
                </span>
                {!entry.isBlank ? (
                  <AvatarBadge
                    color={entry.avatarColor}
                    icon={entry.avatarIcon}
                    size={denseGrid ? 24 : big ? 40 : compact ? 26 : 30}
                  />
                ) : null}
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: denseGrid ? 14 : big ? 20 : compact ? 13 : 14,
                    color: textColor,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {entry.isBlank ? "No caption" : entry.authorName}
                </span>
                {entry.isOwn ? (
                  <span
                    className="banter-chip"
                    style={{
                      background: dark ? "rgba(194, 123, 164, 0.3)" : PALETTE.plum,
                      color: "#FFFFFF",
                      border: "none",
                      padding: denseGrid ? "2px 8px" : big ? "3px 10px" : "2px 8px",
                      fontSize: denseGrid ? 12 : big ? 13 : 10,
                      flexShrink: 0,
                      whiteSpace: "nowrap",
                    }}
                  >
                    You
                  </span>
                ) : null}
              </div>
              <span
                className="banter-tabular"
                style={{
                  fontWeight: 900,
                  fontSize: denseGrid ? 20 : big ? 32 : compact ? 16 : 19,
                  color: entry.pointsAwarded > 0 ? textColor : mutedColor,
                  whiteSpace: "nowrap",
                }}
              >
                {entry.pointsAwarded > 0 ? `+${entry.pointsAwarded}` : "0"}
                <span
                  style={{
                    fontSize: denseGrid ? 12 : big ? 14 : 11,
                    fontWeight: 700,
                    color: mutedColor,
                    marginLeft: 4,
                  }}
                >
                  pts
                </span>
              </span>
            </div>

            <div
              className={entry.isBlank ? undefined : "banter-display"}
              style={{
                fontSize: denseGrid ? (reveal.entries.length >= 5 ? 13 : 15) : big ? 27 : compact ? 16 : 18,
                fontWeight: entry.isBlank ? 600 : 700,
                lineHeight: denseGrid ? 1.2 : 1.3,
                fontStyle: entry.isBlank ? "italic" : "normal",
                color: entry.isBlank ? mutedColor : textColor,
                wordBreak: "break-word",
              }}
            >
              {entry.text}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <ProgressMeter
                  value={entry.votePercent}
                  total={100}
                  dark={dark}
                  accent={barColor}
                  height={denseGrid ? 6 : big ? 13 : 8}
                />
              </div>
              <span
                className="banter-tabular"
                style={{
                  fontSize: denseGrid ? 12 : big ? 16 : 12,
                  fontWeight: 800,
                  color: mutedColor,
                  whiteSpace: "nowrap",
                }}
              >
                {entry.voteCount} {entry.voteCount === 1 ? "vote" : "votes"} · {entry.votePercent}%
              </span>
            </div>

            {entry.isCleanSweep || (isTop && !entry.isCleanSweep) || entry.pointsAwarded > 0 ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {entry.isCleanSweep ? (
                  <span
                    className="banter-chip banter-stamp"
                    style={{
                      background: PALETTE.ochre,
                      color: PALETTE.onOchre,
                      border: `1px solid color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`,
                      fontSize: denseGrid ? 12 : big ? 15 : 11,
                      letterSpacing: "0.05em",
                      boxShadow: "0 2px 0 rgba(0,0,0,0.16)",
                    }}
                  >
                    <Zap size={denseGrid ? 13 : big ? 17 : 13} strokeWidth={2.6} /> KNOCKOUT ·
                    CLEAN SWEEP +{entry.knockoutBonus}
                  </span>
                ) : null}
                {isTop && !entry.isCleanSweep ? (
                  <span
                    className="banter-chip"
                    style={{
                      background: dark ? "rgba(87, 174, 142, 0.24)" : PALETTE.sageSoft,
                      color: dark ? "#A8E7CD" : PALETTE.sage,
                      border: `1px solid ${dark ? "rgba(87, 174, 142, 0.55)" : PALETTE.sageBorder}`,
                      fontSize: denseGrid ? 12 : big ? 15 : 11,
                    }}
                  >
                    <Crown size={denseGrid ? 12 : big ? 16 : 12} strokeWidth={2.5} />
                    {winnerCount > 1 ? "Tied top" : "Winner"}
                  </span>
                ) : null}
                {entry.pointsAwarded > 0 ? (
                  <span
                    style={{
                      fontSize: denseGrid ? 12 : big ? 15 : 11,
                      fontWeight: 700,
                      color: mutedColor,
                    }}
                  >
                    {entry.voteCount} × {reveal.perVotePoints} pts
                    {entry.knockoutBonus > 0 ? ` + ${entry.knockoutBonus} bonus` : ""}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Score table & podium                                                       */
/* -------------------------------------------------------------------------- */

export function ScoreTable({
  rows,
  roundTopPoints,
  dark = false,
  compact = false,
  big = false,
}: {
  rows: BanterScoreRow[];
  /** When provided and 0, rows render a clean +0 cell instead of repeating "no points this round". */
  roundTopPoints?: number;
  dark?: boolean;
  compact?: boolean;
  big?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div
        style={{
          fontSize: 13,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
          textAlign: "center",
          padding: 12,
        }}
      >
        No scores yet.
      </div>
    );
  }
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  // All-zero standings have no rank-1 champion: use positional ranks and no gold.
  const topScore = rows.reduce((max, row) => Math.max(max, row.score), 0);
  const scoreless = topScore <= 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: big ? 10 : compact ? 6 : 8 }}>
      {rows.map((row, index) => {
        const rank = scoreless ? index + 1 : row.rank;
        const isGold = !scoreless && rank === 1;
        const movedUp =
          row.previousRank !== undefined && row.previousRank > rank && row.previousRank > 1;
        const movedDown = row.previousRank !== undefined && row.previousRank < rank;
        return (
          <div
            key={row.participantId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: big ? 14 : compact ? 8 : 10,
              padding: big ? "10px 14px" : compact ? "8px 10px" : "9px 12px",
              borderRadius: 14,
              background: dark
                ? isGold
                  ? "rgba(231, 180, 78, 0.14)"
                  : PALETTE.feltCardAlt
                : isGold
                  ? PALETTE.ochreSoft
                  : row.isMe
                    ? PALETTE.plumSoft
                    : PALETTE.cardAlt,
              border: `1.5px solid ${
                dark
                  ? row.isMe
                    ? "rgba(194, 123, 164, 0.6)"
                    : isGold
                      ? "rgba(231, 180, 78, 0.4)"
                      : PALETTE.feltBorder
                  : row.isMe
                    ? PALETTE.plum
                    : isGold
                      ? PALETTE.ochreBorder
                      : PALETTE.border
              }`,
            }}
          >
            <span
              className="banter-tabular"
              style={{
                width: big ? 34 : compact ? 26 : 28,
                height: big ? 34 : compact ? 26 : 28,
                borderRadius: 9,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: big ? 16 : 12,
                fontWeight: 800,
                flexShrink: 0,
                ...rankBadgeStyle(rank, dark, scoreless),
              }}
            >
              {rank}
            </span>
            <AvatarBadge
              color={row.avatarColor}
              icon={row.avatarIcon}
              size={big ? 40 : compact ? 26 : 30}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: big ? 19 : compact ? 13 : 14,
                  color: textColor,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {row.nickname}
                {row.isMe ? (
                  <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor }}> · you</span>
                ) : null}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: big ? 13 : 11,
                  fontWeight: 700,
                  color: mutedColor,
                }}
              >
                {movedUp ? <ArrowUp size={11} color={PALETTE.sage} /> : null}
                {movedDown ? <ArrowDown size={11} color={PALETTE.terracotta} /> : null}
                {roundTopPoints === 0 ? (
                  <span className="banter-tabular">0 pts this round</span>
                ) : (
                  <span className="banter-tabular">
                    {row.roundPoints > 0 ? `+${row.roundPoints} this round` : "no points this round"}
                  </span>
                )}
              </div>
            </div>
            <span
              className="banter-tabular"
              style={{
                fontWeight: 900,
                fontSize: big ? 27 : compact ? 16 : 18,
                color: textColor,
                whiteSpace: "nowrap",
              }}
            >
              {row.score}
              <span
                style={{
                  fontSize: big ? 13 : 10,
                  fontWeight: 700,
                  color: mutedColor,
                  marginLeft: 3,
                }}
              >
                pts
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function PodiumBoard({
  podium,
  dark = false,
  big = false,
}: {
  podium: BanterPodiumView;
  dark?: boolean;
  big?: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  // A zero-point podium has no champion to crown; ties get a joint chip label.
  const topScore = podium.standings.reduce((max, row) => Math.max(max, row.score), 0);
  const scoreless = podium.standings.length > 0 && topScore <= 0;
  const championLabel = scoreless
    ? "NO POINTS SCORED"
    : podium.winnerNames.length > 1
      ? "JOINT CHAMPIONS"
      : "BANTER CHAMPION";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: big ? 22 : 16 }}>
      <div
        className="banter-pop"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: big ? 12 : 8,
          textAlign: "center",
          padding: big ? "10px 4px" : "6px 4px",
        }}
      >
        <span
          className="banter-chip"
          style={{
            background: scoreless
              ? dark
                ? PALETTE.feltCardAlt
                : PALETTE.cardAlt
              : PALETTE.ochre,
            color: scoreless ? mutedColor : PALETTE.onOchre,
            border: `1px solid ${
              scoreless
                ? dark
                  ? PALETTE.feltBorder
                  : PALETTE.border
                : `color-mix(in srgb, ${PALETTE.ochre} 65%, #000)`
            }`,
            fontSize: big ? 16 : 12,
            letterSpacing: "0.08em",
            padding: big ? "8px 18px" : "6px 13px",
          }}
        >
          {scoreless ? null : <Trophy size={big ? 19 : 14} strokeWidth={2.5} />}{" "}
          {championLabel}
        </span>
        <div
          className="banter-display"
          style={{
            fontSize: big ? 62 : dark ? 36 : 28,
            fontWeight: 900,
            lineHeight: 1.05,
            color: textColor,
          }}
        >
          {podium.winnerLabel}
        </div>
        <div
          style={{
            fontSize: big ? 21 : dark ? 17 : 14,
            fontWeight: 600,
            color: mutedColor,
            maxWidth: 640,
          }}
        >
          {podium.summary}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: big ? 12 : 8,
        }}
      >
        {podium.highlights.map((highlight) => (
          <div
            key={highlight.label}
            style={{
              padding: big ? "14px 16px" : "10px 12px",
              borderRadius: 14,
              background: dark ? PALETTE.feltCardAlt : PALETTE.cardAlt,
              border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div
              style={{
                fontSize: big ? 12 : 10,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: mutedColor,
              }}
            >
              {highlight.label}
            </div>
            <div style={{ fontSize: big ? 18 : 13, fontWeight: 800, color: textColor }}>
              {highlight.value}
            </div>
          </div>
        ))}
      </div>

      <ScoreTable rows={podium.standings} dark={dark} big={big} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Round recap                                                                */
/* -------------------------------------------------------------------------- */

export function RoundRecapList({
  summary,
  dark = false,
}: {
  summary: BanterRoundSummaryView;
  dark?: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  if (summary.matchups.length === 0) {
    return (
      <div style={{ fontSize: 12, fontWeight: 600, color: mutedColor }}>
        No clashes were played in this round.
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {summary.matchups.map((matchup) => {
        const winners = matchup.entries.filter((entry) => entry.isWinner && !entry.isBlank);
        return (
          <div
            key={matchup.matchupIndex}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              padding: "9px 11px",
              borderRadius: 14,
              background: dark ? PALETTE.feltCardAlt : PALETTE.cardAlt,
              border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: dark ? 13 : 11,
                  fontWeight: 800,
                  color: dark ? "#F3CDE3" : PALETTE.plum,
                }}
              >
                Clash {matchup.matchupIndex + 1} · {banterMatchupKindLabel(matchup.kind, matchup.entries.length)}
              </span>
              {matchup.cleanSweep ? (
                <span
                  className="banter-chip"
                  style={{
                    background: PALETTE.ochre,
                    color: PALETTE.onOchre,
                    border: "none",
                    fontSize: dark ? 13 : 10,
                    padding: "2px 8px",
                  }}
                >
                  <Zap size={11} /> Knockout
                </span>
              ) : matchup.totalVotes === 0 ? (
                <span
                  style={{
                    fontSize: dark ? 13 : 10,
                    fontWeight: 700,
                    color: mutedColor,
                  }}
                >
                  No votes cast
                </span>
              ) : null}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: mutedColor, lineHeight: 1.3, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {matchup.prompt.prompt}
            </div>
            {winners.length > 0 ? (
              winners.map((entry) => (
                <div
                  key={entry.captionId}
                  style={{ display: "flex", alignItems: "flex-start", gap: 7 }}
                >
                  <Crown
                    size={14}
                    color={dark ? PALETTE.stageSage : PALETTE.sage}
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: dark ? 13 : 12, fontWeight: 800, color: textColor }}>
                      {entry.authorName}
                      <span style={{ color: mutedColor, fontWeight: 700 }}>
                        {" "}
                        · {entry.voteCount} {entry.voteCount === 1 ? "vote" : "votes"} · +
                        {entry.pointsAwarded}
                      </span>
                    </div>
                    <div
                      className="banter-display"
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: textColor,
                        wordBreak: "break-word",
                      }}
                    >
                      “{entry.text}”
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ fontSize: 12, fontWeight: 600, color: mutedColor }}>
                {matchup.totalVotes === 0
                  ? "Nobody cast a vote in this clash."
                  : "The room split the votes — no single winner."}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared GM controls                                                         */
/* -------------------------------------------------------------------------- */

export function gmNextLabel(view: BanterView): string {
  switch (view.phase) {
    case "intro":
      return "Start Writing";
    case "writing":
      return "Close Writing";
    case "voting":
      return "Reveal Votes";
    case "matchup_reveal":
      return view.currentMatchupIndex + 1 < view.matchupCount ? "Next Clash" : "Round Scores";
    case "round_scores":
      return view.roundNumber < view.totalRounds ? "Next Round" : "See Final Podium";
    case "final_podium":
      return "Game Complete";
  }
}

export function nextButtonClass(view: BanterView): string {
  switch (view.phase) {
    case "intro":
      return "banter-btn banter-btn-primary";
    case "writing":
      return "banter-btn banter-btn-sage";
    case "voting":
      return "banter-btn banter-btn-ochre";
    case "matchup_reveal":
    case "round_scores":
      return "banter-btn banter-btn-primary";
    default:
      return "banter-btn banter-btn-ghost";
  }
}

export function GmControlBar({
  view,
  dispatch,
  style,
}: {
  view: BanterView;
  dispatch: GameViewProps<BanterView, BanterAction>["dispatch"];
  style?: CSSProperties;
}) {
  if (!view.canActAsGm) return null;
  if (view.phase === "final_podium") return null;
  const activeTimer = view.phase === "writing" || view.phase === "voting";
  const CurrentIcon: LucideIcon =
    view.phase === "intro"
      ? Sparkles
      : view.phase === "writing"
        ? Check
        : view.phase === "voting"
          ? Crown
          : view.phase === "matchup_reveal"
            ? Swords
            : Trophy;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
        justifyContent: "center",
        padding: "10px 12px",
        borderRadius: 16,
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        ...style,
      }}
    >
      <span
        className="banter-chip"
        style={{
          background: PALETTE.card,
          color: PALETTE.muted,
          border: `1px solid ${PALETTE.border}`,
          marginRight: "auto",
        }}
      >
        <Lock size={12} /> GM controls
      </span>

      {activeTimer ? (
        <button
          type="button"
          className="banter-btn banter-btn-ghost"
          onClick={() => dispatch({ type: "gm_pause_toggle" })}
          style={{ padding: "9px 13px", fontSize: 13 }}
        >
          {view.paused ? <Play size={14} /> : <Pause size={14} />}
          {view.paused ? "Resume" : "Pause"}
        </button>
      ) : null}

      <button
        type="button"
        className={nextButtonClass(view)}
        onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
        style={{ padding: "9px 15px", fontSize: 13 }}
      >
        <CurrentIcon size={14} />
        {gmNextLabel(view)}
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Misc shared bits                                                           */
/* -------------------------------------------------------------------------- */

export function PhaseTag({
  phase,
  dark = false,
}: {
  phase: BanterPhase;
  dark?: boolean;
}) {
  const labels: Record<BanterPhase, string> = {
    intro: "Get Ready",
    writing: "Writing Punchlines",
    voting: "Room Voting",
    matchup_reveal: "Reveal",
    round_scores: "Round Scores",
    final_podium: "Final Podium",
  };
  const isLive = phase === "writing" || phase === "voting";
  return (
    <span
      className="banter-chip"
      style={{
        background: isLive
          ? dark
            ? "rgba(87, 174, 142, 0.24)"
            : PALETTE.sageSoft
          : dark
            ? "rgba(194, 123, 164, 0.24)"
            : PALETTE.plumSoft,
        color: isLive ? (dark ? "#A8E7CD" : PALETTE.sage) : dark ? "#F3CDE3" : PALETTE.plum,
        border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        letterSpacing: "0.06em",
        fontSize: dark ? 13 : 12,
      }}
    >
      {labels[phase]}
    </span>
  );
}

export function YouPromptHint({ dark = false }: { dark?: boolean }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontWeight: 700,
        color: dark ? PALETTE.feltMuted : PALETTE.muted,
      }}
    >
      <Star size={12} style={{ flexShrink: 0 }} />
      Only you can see this prompt
    </span>
  );
}
