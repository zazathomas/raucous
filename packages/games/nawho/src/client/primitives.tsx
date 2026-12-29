import type {
  ActiveTimerPublic,
  AvatarColorId,
  AvatarIconId,
  LeaderboardEntry,
  LeaderboardSnapshot,
  NaWhoSpice,
} from "@raucous/shared";
import {
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import {
  Crown,
  Flame,
  Leaf,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import { naWhoSpiceLabel } from "../shared/index.js";
import type { NaWhoRevealPublic, NaWhoTargetTally } from "../shared/index.js";
import { NAWHO_CSS, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stylesheet                                                                 */
/* -------------------------------------------------------------------------- */

export function NaWhoStyles() {
  return <style>{NAWHO_CSS}</style>;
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
  NaWhoSpice,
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
  spice: NaWhoSpice;
  dark?: boolean;
  compact?: boolean;
}) {
  const meta = SPICE_META[spice];
  const Icon = meta.icon;
  const fontSize = dark ? 13 : compact ? 12 : undefined;
  return (
    <span
      className="nawho-chip"
      style={
        dark
          ? {
              background: "rgba(255,255,255,0.08)",
              color: meta.darkFg,
              border: `1px solid ${PALETTE.feltBorder}`,
              ...(compact ? { padding: "3px 9px" } : {}),
              ...(fontSize ? { fontSize } : {}),
            }
          : {
              background: meta.bg,
              color: meta.fg,
              border: `1px solid ${meta.border}`,
              ...(compact ? { padding: "3px 9px" } : {}),
              ...(fontSize ? { fontSize } : {}),
            }
      }
    >
      <Icon size={compact ? (dark ? 14 : 12) : 14} strokeWidth={2.5} />
      {naWhoSpiceLabel(spice)}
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
  const fontSize = dark ? 13 : compact ? 12 : undefined;
  return (
    <span
      className="nawho-chip"
      style={
        dark
          ? {
              background: "rgba(217, 155, 38, 0.24)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.5)",
              ...(compact ? { padding: "3px 9px" } : {}),
              ...(fontSize ? { fontSize } : {}),
            }
          : {
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
              ...(compact ? { padding: "3px 9px" } : {}),
              ...(fontSize ? { fontSize } : {}),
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
        <div style={{ fontSize: 13, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>
          {hint}
        </div>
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
  accent = PALETTE.ochre,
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
        className={`nawho-tabular tabular-nums ${urgent ? "nawho-clock-urgent" : ""}`}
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
/* Reveal vote bars (shared by Player / Moderator / Stage)                    */
/* -------------------------------------------------------------------------- */

function TallyRow({
  tally,
  dark,
  compact,
  showVoters,
}: {
  tally: NaWhoTargetTally;
  dark: boolean;
  compact: boolean;
  showVoters: boolean;
}) {
  const barColor = tally.isWinner
    ? dark
      ? PALETTE.stageOchre
      : PALETTE.ochre
    : dark
      ? PALETTE.stageCobalt
      : PALETTE.cobalt;
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const fillWidth = Math.max(tally.voteCount > 0 ? 8 : 0, tally.percent);

  return (
    <div
      style={{
        padding: compact ? "8px 10px" : "10px 12px",
        borderRadius: compact ? 12 : 16,
        background: tally.isWinner
          ? dark
            ? "rgba(231, 180, 78, 0.14)"
            : PALETTE.ochreSoft
          : dark
            ? PALETTE.feltCardAlt
            : PALETTE.cardAlt,
        border: `1.5px solid ${
          tally.isWinner
            ? dark
              ? "rgba(231, 180, 78, 0.5)"
              : PALETTE.ochreBorder
            : dark
              ? PALETTE.feltBorder
              : PALETTE.border
        }`,
        display: "flex",
        flexDirection: "column",
        gap: compact ? 6 : 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: compact ? 8 : 10 }}>
        <AvatarBadge
          color={tally.avatarColor}
          icon={tally.avatarIcon}
          size={compact ? 32 : 38}
          ringColor={tally.isWinner ? PALETTE.ochre : undefined}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontWeight: 800,
                fontSize: compact ? 14 : 15,
                color: textColor,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {tally.nickname}
            </span>
            {tally.isWinner ? (
              <span
                className="nawho-chip"
                style={{
                  background: dark ? PALETTE.stageOchre : PALETTE.ochre,
                  color: dark ? PALETTE.felt : PALETTE.onOchre,
                  padding: "2px 8px",
                  fontSize: dark ? 13 : 10,
                  letterSpacing: "0.06em",
                }}
              >
                <Crown size={12} strokeWidth={2.6} />
                CROWNED
              </span>
            ) : null}
          </div>
        </div>
        <div
          style={{
            textAlign: "right",
            lineHeight: 1.15,
            flexShrink: 0,
          }}
        >
          <div
            className="nawho-tabular tabular-nums"
            style={{
              fontWeight: 900,
              fontSize: compact ? 17 : 20,
              color: tally.isWinner ? (dark ? PALETTE.stageOchre : "#8A6012") : textColor,
            }}
          >
            {tally.voteCount}
            <span
              style={{
                fontSize: dark ? 13 : 11,
                fontWeight: 700,
                color: mutedColor,
                marginLeft: 3,
              }}
            >
              {tally.voteCount === 1 ? "vote" : "votes"}
            </span>
          </div>
          <div
            className="nawho-tabular tabular-nums"
            style={{ fontSize: dark ? 13 : 11, fontWeight: 700, color: mutedColor }}
          >
            {tally.percent}%
          </div>
        </div>
      </div>

      <div
        style={{
          width: "100%",
          height: compact ? 10 : 14,
          borderRadius: 999,
          background: dark ? "rgba(255,255,255,0.09)" : "rgba(30, 24, 20, 0.08)",
          overflow: "hidden",
        }}
      >
        <div
          className="nawho-grow-bar"
          style={{
            width: `${fillWidth}%`,
            height: "100%",
            borderRadius: 999,
            background: barColor,
          }}
        />
      </div>

      {showVoters && tally.voters.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {tally.voters.map((voter) => (
            <span
              key={voter.voterId}
              className="nawho-chip"
              style={{
                background: dark ? "rgba(255,255,255,0.07)" : PALETTE.card,
                color: textColor,
                border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
                padding: "2px 8px 2px 3px",
                fontSize: dark ? 13 : 11,
                gap: 5,
              }}
            >
              <AvatarBadge
                color={voter.avatarColor}
                icon={voter.avatarIcon}
                size={18}
                ringColor="transparent"
              />
              {voter.nickname}
              {voter.pointsAwarded > 0 ? (
                <span
                  className="nawho-tabular tabular-nums"
                  style={{
                    fontWeight: 800,
                    color: dark ? "#7BE0A8" : PALETTE.sage,
                  }}
                >
                  +{voter.pointsAwarded}
                </span>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function VoteTallyBars({
  reveal,
  dark = false,
  compact = false,
  showVoters = true,
  maxRows,
}: {
  reveal: NaWhoRevealPublic;
  dark?: boolean;
  compact?: boolean;
  showVoters?: boolean;
  maxRows?: number;
}) {
  const tallies = reveal.tallies;
  if (tallies.length === 0) {
    return (
      <div
        style={{
          padding: compact ? 12 : 16,
          textAlign: "center",
          fontSize: 13,
          fontWeight: 600,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
          background: dark ? PALETTE.feltCardAlt : PALETTE.cardAlt,
          borderRadius: 14,
          border: `1px dashed ${dark ? PALETTE.feltBorder : PALETTE.borderStrong}`,
        }}
      >
        Nobody voted before the clock ran out — free pass for the table!
      </div>
    );
  }

  const visible = maxRows ? tallies.slice(0, maxRows) : tallies;
  const hiddenCount = tallies.length - visible.length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 6 : 8 }}>
      {visible.map((tally) => (
        <TallyRow
          key={tally.targetId}
          tally={tally}
          dark={dark}
          compact={compact}
          showVoters={showVoters}
        />
      ))}
      {hiddenCount > 0 ? (
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: dark ? PALETTE.feltMuted : PALETTE.muted,
            textAlign: "center",
            paddingTop: 2,
          }}
        >
          +{hiddenCount} more {hiddenCount === 1 ? "pick" : "picks"} on the board
        </div>
      ) : null}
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
  unit,
  dark,
}: {
  entry: LeaderboardEntry;
  unit: string;
  dark: boolean;
}) {
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;
  const crownedRaw = entry.meta?.timesCrowned;
  const crowned = typeof crownedRaw === "number" ? crownedRaw : 0;
  const subtitleParts: string[] = [];
  if (entry.badge) subtitleParts.push(entry.badge);
  if (crowned > 0) subtitleParts.push(`${crowned}x crowned`);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: dark ? "11px 14px" : "10px 12px",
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
        className="nawho-tabular tabular-nums"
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
          {entry.rank === 1 && entry.score > 0 ? (
            <Crown size={14} color={PALETTE.ochre} strokeWidth={2.6} />
          ) : null}
          {entry.label}
        </div>
        {subtitleParts.length > 0 ? (
          <div
            style={{
              fontSize: dark ? 13 : 11,
              fontWeight: 700,
              color: mutedColor,
              marginTop: 2,
            }}
          >
            {subtitleParts.join(" · ")}
          </div>
        ) : null}
      </div>

      {entry.delta !== 0 ? (
        <span
          className="nawho-chip nawho-tabular tabular-nums"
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
            fontSize: dark ? 13 : 11,
          }}
        >
          {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
        </span>
      ) : null}

      <span
        className="nawho-tabular tabular-nums"
        style={{
          fontWeight: 800,
          fontSize: 18,
          color: textColor,
          minWidth: 46,
          textAlign: "right",
        }}
      >
        {entry.score}
        <span
          style={{ fontSize: dark ? 13 : 11, fontWeight: 700, color: mutedColor, marginLeft: 4 }}
        >
          {unit}
        </span>
      </span>
    </div>
  );
}

export function StandingsBoard({
  leaderboard,
  dark = false,
  emptyMessage = "Scores will appear here once the table starts pointing fingers.",
  maxEntries,
}: {
  leaderboard: LeaderboardSnapshot | null;
  dark?: boolean;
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
        className="nawho-card"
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
          {entries.map((entry) => (
            <LeaderboardRow key={entry.id} entry={entry} unit={leaderboard.unit} dark={dark} />
          ))}
        </div>
      </div>

      {leaderboard.secondaryTitle && leaderboard.secondaryEntries ? (
        <div>
          <h4
            style={{
              margin: 0,
              fontSize: 13,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: mutedColor,
            }}
          >
            {leaderboard.secondaryTitle}
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            {leaderboard.secondaryEntries.map((entry) => (
              <LeaderboardRow key={entry.id} entry={entry} unit={leaderboard.unit} dark={dark} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
