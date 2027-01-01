import type {
  ActiveTimerPublic,
  AvatarColorId,
  AvatarIconId,
  DoOrDrinkCardType,
  DoOrDrinkSpice,
  LeaderboardEntry,
  LeaderboardSnapshot,
} from "@raucous/shared";
import {
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Crown,
  Flame,
  GlassWater,
  Heart,
  Leaf,
  Megaphone,
  Pause,
  Play,
  Shield,
  SkipForward,
  ThumbsUp,
  Timer,
  Trophy,
  Users,
  Wine,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  doOrDrinkCanSkipCard,
  doOrDrinkShotChampionLabel,
  doOrDrinkSpiceLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTotalCounterLabel,
  doOrDrinkTookLabel,
  doOrDrinkUnitLabel,
} from "../shared/index.js";
import type {
  DoOrDrinkAction,
  DoOrDrinkCardPublic,
  DoOrDrinkReaction,
  DoOrDrinkReactionPublic,
  DoOrDrinkRoundResultPublic,
  DoOrDrinkView,
} from "../shared/index.js";
import { DOORDRINK_CSS, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function DoOrDrinkStyles() {
  return <style>{DOORDRINK_CSS}</style>;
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

export function formatSeconds(remainingMs: number): string {
  return String(Math.max(0, Math.ceil(remainingMs / 1000)));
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
        boxShadow: "0 2px 6px rgba(30, 24, 20, 0.18)",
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

const SPICE_META: Record<
  DoOrDrinkSpice,
  { icon: LucideIcon; bg: string; fg: string; border: string; darkFg: string }
> = {
  chill: {
    icon: Leaf,
    bg: PALETTE.sageSoft,
    fg: PALETTE.sage,
    border: PALETTE.sageBorder,
    darkFg: PALETTE.stageSage,
  },
  chaos: {
    icon: Zap,
    bg: PALETTE.ochreSoft,
    fg: "#8A6012",
    border: PALETTE.ochreBorder,
    darkFg: PALETTE.stageOchre,
  },
  spicy: {
    icon: Flame,
    bg: PALETTE.terracottaSoft,
    fg: "#A63A1F",
    border: PALETTE.terracottaBorder,
    darkFg: PALETTE.stageTerracotta,
  },
};

export function SpicePill({
  spice,
  dark = false,
  compact = false,
}: {
  spice: DoOrDrinkSpice;
  dark?: boolean;
  compact?: boolean;
}) {
  const meta = SPICE_META[spice];
  const Icon = meta.icon;
  const compactSize = compact ? (dark ? 13 : 11) : undefined;
  return (
    <span
      className="doordrink-chip"
      style={
        dark
          ? {
              background: "rgba(255,255,255,0.08)",
              color: meta.darkFg,
              border: `1px solid ${PALETTE.feltBorder}`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
          : {
              background: meta.bg,
              color: meta.fg,
              border: `1px solid ${meta.border}`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
      }
    >
      <Icon size={compact ? (dark ? 14 : 12) : 14} strokeWidth={2.5} />
      {doOrDrinkSpiceLabel(spice)}
    </span>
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
  const compactSize = compact ? (dark ? 13 : 11) : undefined;
  return (
    <span
      className="doordrink-chip"
      style={
        dark
          ? {
              background: "rgba(201, 59, 82, 0.26)",
              color: "#FFC5CE",
              border: "1px solid rgba(201, 59, 82, 0.55)",
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
          : {
              background: PALETTE.crimsonSoft,
              color: PALETTE.crimsonDark,
              border: `1px solid ${PALETTE.crimsonBorder}`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
      }
    >
      {label}
    </span>
  );
}

export function CardTypePill({
  type,
  dark = false,
  compact = false,
}: {
  type: DoOrDrinkCardType;
  dark?: boolean;
  compact?: boolean;
}) {
  const isSolo = type === "solo";
  const Icon = isSolo ? Megaphone : Users;
  const label = isSolo ? "Solo Hot-Seat" : "Table-Wide";
  const compactSize = compact ? (dark ? 13 : 11) : undefined;
  return (
    <span
      className="doordrink-chip"
      style={
        dark
          ? {
              background: isSolo ? "rgba(201, 59, 82, 0.34)" : "rgba(123, 159, 224, 0.22)",
              color: isSolo ? "#FFD0D7" : "#C7DCFF",
              border: `1px solid ${
                isSolo ? "rgba(232, 100, 122, 0.65)" : "rgba(123, 159, 224, 0.55)"
              }`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
          : {
              background: isSolo ? PALETTE.crimson : PALETTE.cobalt,
              color: "#FFFFFF",
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
      }
    >
      <Icon size={compact ? (dark ? 14 : 11) : 13} strokeWidth={2.5} />
      {label}
    </span>
  );
}

export function ShotPill({
  shots,
  nonAlcoholMode,
  dark = false,
  compact = false,
}: {
  shots: number;
  nonAlcoholMode: boolean;
  dark?: boolean;
  compact?: boolean;
}) {
  const Icon = nonAlcoholMode ? Shield : GlassWater;
  const label = doOrDrinkTakeLabel(shots, nonAlcoholMode);
  const compactSize = compact ? (dark ? 13 : 11) : undefined;
  return (
    <span
      className="doordrink-chip doordrink-tabular tabular-nums"
      style={
        dark
          ? {
              background: nonAlcoholMode
                ? "rgba(87, 174, 142, 0.2)"
                : "rgba(223, 84, 53, 0.24)",
              color: nonAlcoholMode ? PALETTE.stageSage : "#FFB8A6",
              border: `1px solid ${
                nonAlcoholMode ? "rgba(87, 174, 142, 0.55)" : "rgba(223, 84, 53, 0.55)"
              }`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
          : {
              background: nonAlcoholMode ? PALETTE.sageSoft : PALETTE.terracottaSoft,
              color: nonAlcoholMode ? PALETTE.sage : "#A63A1F",
              border: `1px solid ${
                nonAlcoholMode ? PALETTE.sageBorder : PALETTE.terracottaBorder
              }`,
              ...(compactSize ? { padding: "3px 9px", fontSize: compactSize } : {}),
            }
      }
    >
      <Icon size={compact ? (dark ? 14 : 12) : 14} strokeWidth={2.5} />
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
        <div style={{ fontSize: 13, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export function CardBlock({
  card,
  nonAlcoholMode,
  dark = false,
  large = true,
  eyebrow,
  spotlightName,
}: {
  card: DoOrDrinkCardPublic;
  nonAlcoholMode: boolean;
  dark?: boolean;
  large?: boolean;
  eyebrow?: string;
  spotlightName?: string | null;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {eyebrow ? (
          <span
            style={{
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: "0.14em",
              color: dark ? PALETTE.stageOchre : PALETTE.muted,
            }}
          >
            {eyebrow}
          </span>
        ) : null}
        <CardTypePill type={card.type} dark={dark} compact />
        <CategoryChip label={card.category} dark={dark} compact />
        <SpicePill spice={card.spice} dark={dark} compact />
        <ShotPill
          shots={card.shots}
          nonAlcoholMode={nonAlcoholMode}
          dark={dark}
          compact
        />
      </div>
      {card.type === "solo" && spotlightName ? (
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: dark ? PALETTE.stageCrimson : PALETTE.crimson,
            minWidth: 0,
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          Hot Seat: {spotlightName}
        </div>
      ) : null}
      <div
        className="doordrink-display"
        style={{
          fontSize: large ? 24 : 19,
          fontWeight: 800,
          lineHeight: 1.14,
          letterSpacing: "-0.01em",
          color: dark ? PALETTE.feltText : PALETTE.ink,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {card.prompt}
      </div>
    </div>
  );
}

export function CountdownDisplay({
  remainingMs,
  totalMs,
  paused,
  size = 64,
  dark = false,
  accent = PALETTE.crimson,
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
        className={`doordrink-tabular tabular-nums ${urgent ? "doordrink-clock-urgent" : ""}`}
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
            background: urgent ? PALETTE.terracotta : accent,
            transition: "width 0.12s linear",
          }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Live crowd reactions                                                       */
/* -------------------------------------------------------------------------- */

const REACTION_META: Record<
  DoOrDrinkReaction,
  { icon: LucideIcon; label: string; nonAlcoholLabel: string; bg: string; fg: string; border: string; darkFg: string }
> = {
  respect: {
    icon: ThumbsUp,
    label: "Respect",
    nonAlcoholLabel: "Respect",
    bg: PALETTE.sageSoft,
    fg: PALETTE.sage,
    border: PALETTE.sageBorder,
    darkFg: PALETTE.stageSage,
  },
  shots: {
    icon: Wine,
    label: "Shots!",
    nonAlcoholLabel: "Passes!",
    bg: PALETTE.terracottaSoft,
    fg: "#A63A1F",
    border: PALETTE.terracottaBorder,
    darkFg: "#FF8A75",
  },
  no_cap: {
    icon: Heart,
    label: "No Cap",
    nonAlcoholLabel: "No Cap",
    bg: PALETTE.crimsonSoft,
    fg: PALETTE.crimsonDark,
    border: PALETTE.crimsonBorder,
    darkFg: PALETTE.stageCrimson,
  },
};

export function reactionLabel(reaction: DoOrDrinkReaction, nonAlcoholMode: boolean): string {
  const meta = REACTION_META[reaction];
  return nonAlcoholMode ? meta.nonAlcoholLabel : meta.label;
}

export function ReactionButtons({
  view,
  dispatch,
  dark = false,
  compact = false,
}: {
  view: DoOrDrinkView;
  dispatch: (action: DoOrDrinkAction) => void;
  dark?: boolean;
  compact?: boolean;
}) {
  if (!view.canReact) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 900,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        Crowd Reaction
      </span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["respect", "shots", "no_cap"] as const).map((reaction) => {
          const meta = REACTION_META[reaction];
          const Icon = reaction === "shots" && view.config.nonAlcoholMode ? Shield : meta.icon;
          const active = view.myReaction === reaction;
          return (
            <button
              key={reaction}
              type="button"
              className="doordrink-btn"
              onClick={() => dispatch({ type: "react", reaction })}
              aria-pressed={active}
              style={{
                flex: compact ? "0 1 auto" : "1 1 84px",
                padding: compact ? "6px 10px" : "8px 10px",
                fontSize: compact ? 11 : 12,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                background: active
                  ? dark
                    ? meta.darkFg
                    : meta.fg
                  : dark
                    ? PALETTE.feltCardAlt
                    : meta.bg,
                color: active
                  ? dark
                    ? PALETTE.felt
                    : "#FFFFFF"
                  : dark
                    ? meta.darkFg
                    : meta.fg,
                border: `1px solid ${
                  active ? meta.fg : dark ? PALETTE.feltBorder : meta.border
                }`,
              }}
            >
              <Icon size={compact ? 12 : 14} strokeWidth={2.4} />
              {reactionLabel(reaction, view.config.nonAlcoholMode)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ReactionStrip({
  reactions,
  nonAlcoholMode,
  dark = false,
  compact = false,
}: {
  reactions: DoOrDrinkReactionPublic[];
  nonAlcoholMode: boolean;
  dark?: boolean;
  compact?: boolean;
}) {
  if (reactions.length === 0) {
    return (
      <div
        style={{
          fontSize: dark ? 13 : compact ? 12 : 12,
          fontWeight: 700,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        No crowd reactions yet — tap one to hype the table.
      </div>
    );
  }

  const counts: Record<DoOrDrinkReaction, number> = { respect: 0, shots: 0, no_cap: 0 };
  for (const entry of reactions) {
    counts[entry.reaction] += 1;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["respect", "shots", "no_cap"] as const).map((reaction) => {
          const count = counts[reaction];
          if (count === 0) return null;
          const meta = REACTION_META[reaction];
          const Icon = reaction === "shots" && nonAlcoholMode ? Shield : meta.icon;
          return (
            <span
              key={reaction}
              className="doordrink-chip doordrink-tabular tabular-nums"
              style={
                dark
                  ? {
                      background: "rgba(255,255,255,0.08)",
                      color: meta.darkFg,
                      border: `1px solid ${PALETTE.feltBorder}`,
                    }
                  : {
                      background: meta.bg,
                      color: meta.fg,
                      border: `1px solid ${meta.border}`,
                    }
              }
            >
              <Icon size={compact ? 12 : 14} strokeWidth={2.5} />
              {reactionLabel(reaction, nonAlcoholMode)} · {count}
            </span>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {reactions.map((entry) => {
          const meta = REACTION_META[entry.reaction];
          const Icon =
            entry.reaction === "shots" && nonAlcoholMode ? Shield : meta.icon;
          return (
            <span
              key={entry.playerId}
              className="doordrink-chip doordrink-pop"
              style={{
                background: dark ? "rgba(255,255,255,0.07)" : PALETTE.card,
                color: dark ? PALETTE.feltText : PALETTE.espresso,
                border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
                padding: "2px 8px 2px 3px",
                fontSize: dark ? 13 : compact ? 12 : 12,
                gap: 5,
              }}
            >
              <AvatarBadge
                color={entry.avatarColor}
                icon={entry.avatarIcon}
                size={compact ? 17 : 19}
                ringColor="transparent"
              />
              {entry.nickname}
              <Icon
                size={12}
                color={dark ? meta.darkFg : meta.fg}
                strokeWidth={2.5}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared result presentation                                                 */
/* -------------------------------------------------------------------------- */

export function TableResultList({
  result,
  nonAlcoholMode,
  dark = false,
  compact = false,
}: {
  result: DoOrDrinkRoundResultPublic;
  nonAlcoholMode: boolean;
  dark?: boolean;
  compact?: boolean;
}) {
  if (result.tableEntries.length === 0) {
    return (
      <div
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        Nobody was at the table for this card.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 6 : 8 }}>
      {result.tableEntries.map((entry) => {
        const isSafe = entry.choice === "safe";
        const isShot = entry.choice === "shot";
        const choiceLabel = isSafe
          ? "Safe"
          : isShot
            ? doOrDrinkTookLabel(nonAlcoholMode)
            : "No answer";
        const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
        const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
        return (
          <div
            key={entry.playerId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: compact ? 8 : 10,
              padding: compact ? "7px 9px" : "9px 11px",
              borderRadius: compact ? 12 : 14,
              background: isSafe
                ? dark
                  ? "rgba(87, 174, 142, 0.14)"
                  : PALETTE.sageSoft
                : isShot
                  ? dark
                    ? "rgba(223, 84, 53, 0.14)"
                    : PALETTE.terracottaSoft
                  : dark
                    ? PALETTE.feltCardAlt
                    : PALETTE.cardAlt,
              border: `1px solid ${
                isSafe
                  ? dark
                    ? "rgba(87, 174, 142, 0.45)"
                    : PALETTE.sageBorder
                  : isShot
                    ? dark
                      ? "rgba(223, 84, 53, 0.45)"
                      : PALETTE.terracottaBorder
                    : dark
                      ? PALETTE.feltBorder
                      : PALETTE.border
              }`,
            }}
          >
            <AvatarBadge
              color={entry.avatarColor}
              icon={entry.avatarIcon}
              size={compact ? 28 : 32}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: compact ? 13 : 14,
                  fontWeight: 800,
                  color: textColor,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {entry.nickname}
              </div>
              <div
                style={{
                  fontSize: compact ? 13 : dark ? 13 : 12,
                  fontWeight: 700,
                  color: mutedColor,
                }}
              >
                {choiceLabel}
              </div>
            </div>
            <div
              className="doordrink-tabular tabular-nums"
              style={{
                fontSize: compact ? 12 : 13,
                fontWeight: 900,
                color: isSafe
                  ? dark
                    ? PALETTE.stageSage
                    : PALETTE.sage
                  : isShot
                    ? dark
                      ? "#FFAD95"
                      : PALETTE.rust
                    : mutedColor,
                whiteSpace: "nowrap",
                textAlign: "right",
              }}
            >
              {isSafe
                ? `+${entry.pointsAwarded} pts`
                : isShot
                  ? `${entry.shotsTaken} ${doOrDrinkUnitLabel(entry.shotsTaken, nonAlcoholMode)}`
                  : "0 pts"}
            </div>
          </div>
        );
      })}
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
  nonAlcoholMode,
}: {
  entry: LeaderboardEntry;
  rank: number;
  scoreless: boolean;
  unit: string;
  dark: boolean;
  nonAlcoholMode: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const isGold = !scoreless && rank === 1 && entry.score > 0;
  const daresRaw = entry.meta?.daresCompleted;
  const dares = typeof daresRaw === "number" ? daresRaw : 0;
  const shotsRaw = entry.meta?.shotsTaken;
  const shots = typeof shotsRaw === "number" ? shotsRaw : 0;
  const subtitleParts: string[] = [];
  if (entry.badge) subtitleParts.push(entry.badge);
  if (dares > 0) subtitleParts.push(`${dares} ${dares === 1 ? "dare" : "dares"}`);
  if (shots > 0) {
    subtitleParts.push(
      `${shots} ${doOrDrinkUnitLabel(shots, nonAlcoholMode)}`,
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: dark ? "11px 14px" : "10px 12px",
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
        className="doordrink-tabular tabular-nums"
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

      {entry.avatarColor && entry.avatarIcon ? (
        <AvatarBadge color={entry.avatarColor} icon={entry.avatarIcon} size={32} />
      ) : null}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 700,
            fontSize: 15,
            color: textColor,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {isGold ? <Crown size={14} color={PALETTE.ochre} strokeWidth={2.6} /> : null}
          {entry.label}
        </div>
        {subtitleParts.length > 0 ? (
          <div style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginTop: 2 }}>
            {subtitleParts.join(" · ")}
          </div>
        ) : null}
      </div>

      {entry.delta !== 0 ? (
        <span
          className="doordrink-chip doordrink-tabular tabular-nums"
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
        className="doordrink-tabular tabular-nums"
        style={{
          fontWeight: 800,
          fontSize: 18,
          color: textColor,
          minWidth: 46,
          textAlign: "right",
        }}
      >
        {entry.score}
        <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginLeft: 4 }}>
          {unit}
        </span>
      </span>
    </div>
  );
}

export function StandingsBoard({
  leaderboard,
  dark = false,
  nonAlcoholMode = false,
  emptyMessage = "Scores will appear once the table starts taking dares.",
  maxEntries,
}: {
  leaderboard: LeaderboardSnapshot | null;
  dark?: boolean;
  nonAlcoholMode?: boolean;
  emptyMessage?: string;
  maxEntries?: number;
}) {
  if (
    !leaderboard ||
    (leaderboard.entries.length === 0 && !leaderboard.secondaryEntries?.length)
  ) {
    const emptyColor = dark ? PALETTE.feltMuted : PALETTE.muted;
    return (
      <div
        className="doordrink-card"
        style={{
          padding: 20,
          textAlign: "center",
          color: emptyColor,
          background: dark ? PALETTE.feltCard : PALETTE.card,
          borderColor: dark ? PALETTE.feltBorder : PALETTE.border,
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  const titleColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const entries = maxEntries ? leaderboard.entries.slice(0, maxEntries) : leaderboard.entries;
  const topScore = leaderboard.entries.reduce((max, entry) => Math.max(max, entry.score), 0);
  const scoreless = leaderboard.entries.length > 0 && topScore <= 0;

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
          <h3 style={{ margin: 0, fontSize: dark ? 24 : 18, fontWeight: 800, color: titleColor, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {leaderboard.title}
          </h3>
          {leaderboard.subtitle ? (
            <span style={{ fontSize: 12, fontWeight: 600, color: mutedColor, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {leaderboard.subtitle}
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
          {entries.map((entry, index) => (
            <LeaderboardRow
              key={entry.id}
              entry={entry}
              rank={scoreless ? index + 1 : entry.rank}
              scoreless={scoreless}
              unit={leaderboard.unit}
              dark={dark}
              nonAlcoholMode={nonAlcoholMode}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Party award callout                                                        */
/* -------------------------------------------------------------------------- */

export function AwardCard({
  title,
  subtitle,
  names,
  countText,
  icon: Icon,
  dark = false,
  accent = "crimson",
}: {
  title: string;
  subtitle: string;
  names: string[];
  countText: string;
  icon: LucideIcon;
  dark?: boolean;
  accent?: "crimson" | "sage" | "ochre";
}) {
  const hasWinner = names.length > 0;
  const accentBg =
    accent === "sage" ? PALETTE.sage : accent === "ochre" ? PALETTE.ochre : PALETTE.crimson;
  const iconFg = accent === "ochre" ? "var(--g-on-ochre, #FFFFFF)" : "#FFFFFF";
  return (
    <div
      className={dark ? "doordrink-felt-card" : "doordrink-card"}
      style={{
        padding: dark ? "clamp(12px, 1.6vw, 20px)" : 14,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        borderColor: hasWinner
          ? dark
            ? accent === "sage"
              ? PALETTE.stageSage
              : accent === "ochre"
                ? PALETTE.stageOchre
                : PALETTE.stageCrimson
            : accent === "sage"
              ? PALETTE.sageBorder
              : accent === "ochre"
                ? PALETTE.ochreBorder
                : PALETTE.crimsonBorder
          : dark
            ? PALETTE.feltBorder
            : PALETTE.border,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span
          style={{
            width: 34,
            height: 34,
            borderRadius: 11,
            background: hasWinner ? accentBg : dark ? PALETTE.feltCardAlt : PALETTE.cardAlt,
            color: hasWinner
              ? iconFg
              : dark
                ? PALETTE.feltMuted
                : PALETTE.muted,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon size={18} strokeWidth={2.4} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: dark ? PALETTE.feltMuted : PALETTE.muted,
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: dark ? PALETTE.feltMuted : PALETTE.muted,
            }}
          >
            {subtitle}
          </div>
        </div>
      </div>
      {hasWinner ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            className="doordrink-display"
            style={{
              fontSize: dark ? "clamp(20px, 2.4vw, 30px)" : 22,
              fontWeight: 900,
              lineHeight: 1.05,
              color: dark ? PALETTE.feltText : PALETTE.ink,
            }}
          >
            {names.join(" & ")}
          </span>
          <span
            className="doordrink-chip doordrink-tabular tabular-nums"
            style={{
              background: accentBg,
              color: iconFg,
              fontWeight: 800,
            }}
          >
            {countText}
          </span>
        </div>
      ) : (
        <div
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: dark ? PALETTE.feltMuted : PALETTE.muted,
          }}
        >
          Nobody claimed this crown tonight.
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* GM controls (shared by PlayerView and ModeratorView)                       */
/* -------------------------------------------------------------------------- */

export function GmControls({
  view,
  dispatch,
}: {
  view: DoOrDrinkView;
  dispatch: (action: DoOrDrinkAction) => void;
}) {
  const [skipLatchCardId, setSkipLatchCardId] = useState<string | null>(null);
  const skipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentCardKey = view.card?.id ?? "__no_card__";

  useEffect(() => {
    if (skipLatchCardId !== null && skipLatchCardId !== currentCardKey) {
      setSkipLatchCardId(null);
    }
  }, [currentCardKey, skipLatchCardId]);

  useEffect(() => {
    return () => {
      if (skipTimerRef.current !== null) clearTimeout(skipTimerRef.current);
    };
  }, []);

  if (!view.canActAsGm || view.phase === "final_podium") return null;

  const canPause = view.phase === "card_active" && view.config.turnSeconds > 0;
  const canSkip = view.phase === "intro" || view.phase === "card_active";
  const skipLatched = !doOrDrinkCanSkipCard(skipLatchCardId, view.card?.id);
  const handleSkipCard = () => {
    if (skipLatched) return;
    setSkipLatchCardId(currentCardKey);
    dispatch({ type: "gm_skip_card", expectedCardId: view.card?.id });
    if (skipTimerRef.current !== null) clearTimeout(skipTimerRef.current);
    skipTimerRef.current = setTimeout(() => setSkipLatchCardId(null), 1200);
  };
  const isLastRound = view.roundNumber >= view.totalRounds;
  const isSoloActive =
    view.phase === "card_active" && view.card?.type === "solo";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: PALETTE.card,
        border: `1px dashed ${PALETTE.borderStrong}`,
        borderRadius: 16,
        padding: "8px 10px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: PALETTE.muted,
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            marginRight: "auto",
          }}
        >
          <Timer size={13} /> GM Controls
        </span>

        {canPause ? (
          <button
            type="button"
            className="doordrink-btn doordrink-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {view.paused ? <Play size={13} /> : <Pause size={13} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
        ) : null}

        {canSkip ? (
          <button
            type="button"
            className="doordrink-btn doordrink-btn-ghost"
            onClick={handleSkipCard}
            disabled={skipLatched}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <SkipForward size={13} />
            Skip Card
          </button>
        ) : null}

        {isSoloActive ? (
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {view.isSpotlight
              ? "You're in the hot seat — resolve your card above."
              : "Hot seat is live — resolve with the GM override buttons above."}
          </span>
        ) : (
          <button
            type="button"
            className="doordrink-btn doordrink-btn-ochre"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              padding: "8px 14px",
              fontSize: 13,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {view.phase === "intro"
              ? "Start Game"
              : view.phase === "card_active"
                ? "Reveal Answers"
                : isLastRound
                  ? "See Final Podium"
                  : "Next Card"}
            {view.phase === "intro" ? <Play size={14} /> : <ArrowRight size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}

export function ShareHighlightPills({
  safeCount,
  shotCount,
  missedCount,
  nonAlcoholMode,
}: {
  safeCount: number;
  shotCount: number;
  missedCount: number;
  nonAlcoholMode: boolean;
}) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      <span
        className="doordrink-chip doordrink-tabular tabular-nums"
        style={{
          background: PALETTE.sageSoft,
          color: PALETTE.sage,
          border: `1px solid ${PALETTE.sageBorder}`,
        }}
      >
        <Check size={12} strokeWidth={3} />
        Safe · {safeCount}
      </span>
      <span
        className="doordrink-chip doordrink-tabular tabular-nums"
        style={{
          background: PALETTE.terracottaSoft,
          color: "#A63A1F",
          border: `1px solid ${PALETTE.terracottaBorder}`,
        }}
      >
        {nonAlcoholMode ? <Shield size={12} strokeWidth={2.5} /> : <Wine size={12} strokeWidth={2.5} />}
        {nonAlcoholMode ? "Passes" : "Shots"} · {shotCount}
      </span>
      {missedCount > 0 ? (
        <span
          className="doordrink-chip doordrink-tabular tabular-nums"
          style={{
            background: PALETTE.cardAlt,
            color: PALETTE.muted,
            border: `1px solid ${PALETTE.border}`,
          }}
        >
          No answer · {missedCount}
        </span>
      ) : null}
    </div>
  );
}

export const DOORDRINK_ICONS = {
  GlassWater,
  Wine,
  Shield,
  BadgeCheck,
  Crown,
  Trophy,
  Flame,
} as const;

export { doOrDrinkShotChampionLabel, doOrDrinkTakeLabel, doOrDrinkTotalCounterLabel, doOrDrinkTookLabel };
