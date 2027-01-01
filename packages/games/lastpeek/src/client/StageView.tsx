import type { GameStageProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { ActiveTimerPublic } from "@raucous/shared";
import { getAvatarColor, getAvatarIcon, TEAM_PRESETS } from "@raucous/shared";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ArrowRight,
  Award,
  Ban,
  CheckCircle2,
  Crosshair,
  Crown,
  Eye,
  Flame,
  Grid2x2,
  ListChecks,
  MapPin,
  Medal,
  Pause,
  Radio,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  Wind,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type {
  LastPeekAward,
  LastPeekEscapeOutcome,
  LastPeekExchangeResolution,
  LastPeekHighlight,
  LastPeekPlayerPublic,
  LastPeekShotOutcome,
  LastPeekTeamStanding,
  LastPeekView,
  WindowIndex,
} from "../shared/index.js";
import {
  LASTPEEK_AIM_TIMER_ID,
  LASTPEEK_REVEAL_TIMER_ID,
  WINDOW_LETTERS,
} from "../shared/index.js";
import { ensureLastPeekTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local visual tokens                                                        */
/* -------------------------------------------------------------------------- */

const STAGE = {
  felt: "var(--g-felt, #1C1815)",
  card: "var(--g-felt-card, #26201C)",
  cardAlt: "var(--g-felt-card-alt, #302822)",
  border: "var(--g-felt-border, #3D332B)",
  borderStrong: "var(--g-felt-border-strong, rgba(247, 241, 232, 0.24))",
  text: "var(--g-felt-text, #F7F1E8)",
  muted: "var(--g-felt-muted, #B8AEA3)",
  terracotta: "var(--g-stage-terracotta, #E05A3A)",
  sage: "var(--g-stage-sage, #57AE8E)",
  ochre: "var(--g-stage-ochre, #E7B44E)",
  cobalt: "var(--g-stage-cobalt, #7B9FE0)",
  plum: "var(--g-stage-plum, #C27BA4)",
} as const;

const BORDER_W = "var(--g-border-w, 1px)";

const TINT = {
  neutralBg: "rgba(247, 241, 232, 0.07)",
  neutralStrongBg: "rgba(247, 241, 232, 0.12)",
  terracottaBg: "rgba(224, 90, 58, 0.18)",
  terracottaBorder: "rgba(224, 90, 58, 0.55)",
  sageBg: "rgba(87, 174, 142, 0.16)",
  sageBorder: "rgba(87, 174, 142, 0.52)",
  ochreBg: "rgba(231, 180, 78, 0.16)",
  ochreBorder: "rgba(231, 180, 78, 0.52)",
  cobaltBg: "rgba(123, 159, 224, 0.16)",
  cobaltBorder: "rgba(123, 159, 224, 0.5)",
  plumBg: "rgba(194, 123, 164, 0.18)",
  plumBorder: "rgba(194, 123, 164, 0.52)",
} as const;

const CORAL_TEXT = "#FFC4B3";
const SAGE_TEXT = "#A9EDD3";
const COBALT_TEXT = "#BFD4FF";
const OCHRE_TEXT = "#F6D992";
const GOLD_TEXT = "#FFE08A";

const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';
const FONT_BODY =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif)';

const TABULAR: CSSProperties = { fontVariantNumeric: "tabular-nums" };

const STAGE_CSS = `
@keyframes lpTvPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
@keyframes lpTvPop {
  0% { transform: scale(0.86); opacity: 0.35; }
  62% { transform: scale(1.05); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes lpTvDraw {
  from { stroke-dashoffset: 1; opacity: 0.25; }
  to { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes lpTvDashFlow {
  to { stroke-dashoffset: -0.22; }
}
@keyframes lpTvGlow {
  0%, 100% { opacity: 0.72; }
  50% { opacity: 1; }
}
@keyframes lpTvUrgent {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.06); opacity: 0.78; }
}
.lp-tv-pulse { animation: lpTvPulse 1.1s ease-in-out infinite; }
.lp-tv-pop { animation: lpTvPop 0.34s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
.lp-tv-urgent { animation: lpTvUrgent 0.62s ease-in-out infinite; }
.lp-tv-draw { animation: lpTvDraw 0.52s cubic-bezier(0.2, 0.8, 0.25, 1) both; }
.lp-tv-dash-flow { animation: lpTvDashFlow 1.1s linear infinite; }
.lp-tv-glow { animation: lpTvGlow 1.5s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .lp-tv-pulse, .lp-tv-pop, .lp-tv-urgent, .lp-tv-draw, .lp-tv-dash-flow, .lp-tv-glow {
    animation: none !important;
  }
}
`;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function formatSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}

function readableInk(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match || !match[1]) return "#FFFFFF";
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1A1412" : "#FFFFFF";
}

interface ResolvedColor {
  hex: string;
  ink: string;
  soft: string;
}

function resolveColor(raw: string | null | undefined): ResolvedColor {
  if (!raw) {
    return { hex: STAGE.cobalt, ink: "#FFFFFF", soft: "rgba(123, 159, 224, 0.24)" };
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("#")) {
    return { hex: trimmed, ink: readableInk(trimmed), soft: `${trimmed}33` };
  }
  const swatch = getAvatarColor(trimmed);
  return { hex: swatch.hex, ink: swatch.textHex, soft: swatch.softHex };
}

function windowName(arena: LastPeekView["arena"], idx: WindowIndex): string {
  return arena.windowLabels[idx] ?? ["Left", "Center", "Right"][idx] ?? "Window";
}

interface SideSummary {
  id: string;
  sideIndex: number;
  name: string;
  color: ResolvedColor;
  score: number;
  hits: number;
  dodges: number;
  players: LastPeekPlayerPublic[];
}

function teamSideOrder(
  view: LastPeekView,
  team: LastPeekTeamStanding,
  fallbackIndex: number,
): number {
  const presetIdx = TEAM_PRESETS.findIndex((preset) => preset.id === team.teamId);
  if (presetIdx >= 0) return presetIdx;
  const configuredNames = view.config.teamNames ?? [];
  const nameIdx = configuredNames.findIndex(
    (name) => name.trim().toLowerCase() === team.name.trim().toLowerCase(),
  );
  if (nameIdx >= 0) return nameIdx;
  return TEAM_PRESETS.length + fallbackIndex;
}

function buildTeamSides(view: LastPeekView): SideSummary[] | null {
  if (view.mode !== "teams" || view.teamStandings.length < 1) return null;
  const ordered = view.teamStandings
    .map((team, index) => ({ team, order: teamSideOrder(view, team, index) }))
    .sort((a, b) => a.order - b.order)
    .map(({ team }) => team);
  const sides: SideSummary[] = ordered.map((team, index) => {
    const memberSet = new Set(team.memberIds);
    const players = view.players.filter(
      (player) =>
        memberSet.has(player.id) ||
        player.teamId === team.teamId ||
        (player.teamId === null &&
          team.memberIds.length === 0 &&
          player.teamName !== null &&
          player.teamName === team.name),
    );
    return {
      id: team.teamId,
      sideIndex: teamSideOrder(view, team, index),
      name: team.name,
      color: resolveColor(team.color),
      score: team.score,
      hits: team.hits,
      dodges: team.dodges,
      players,
    };
  });
  // Defensive fallback: if team membership was not projected, split the roster evenly.
  if (sides.length > 0 && sides.every((side) => side.players.length === 0)) {
    view.players.forEach((player, index) => {
      const side = sides[index % sides.length];
      if (side) side.players.push(player);
    });
  }
  return sides;
}

interface SquadRingNode {
  side: SideSummary;
  player: LastPeekPlayerPublic;
  xPct: number;
  yPct: number;
}

/**
 * Lay out every operative around an ellipse grouped by squad (contiguous arc
 * bands with breathing room between squads) so 3–4 squads never overlap.
 */
function buildSquadRingNodes(sides: readonly SideSummary[]): SquadRingNode[] {
  const groups = sides
    .map((side) => ({ side, players: side.players }))
    .filter((group) => group.players.length > 0);
  const totalPlayers = groups.reduce((sum, group) => sum + group.players.length, 0);
  if (totalPlayers === 0) return [];
  const gapSlots = 0.55;
  const totalSlots = totalPlayers + Math.max(0, groups.length - 1) * gapSlots;
  const nodes: SquadRingNode[] = [];
  let cursor = 0;
  for (const group of groups) {
    group.players.forEach((player, idx) => {
      const t = (cursor + idx) / totalSlots;
      const angle = -Math.PI / 2 + t * Math.PI * 2;
      nodes.push({
        side: group.side,
        player,
        xPct: 50 + Math.cos(angle) * 40,
        yPct: 50 + Math.sin(angle) * 37,
      });
    });
    cursor += group.players.length + gapSlots;
  }
  return nodes;
}

/* -------------------------------------------------------------------------- */
/* Timer hook                                                                 */
/* -------------------------------------------------------------------------- */

interface PeekTimerState {
  hasTimer: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

function usePeekTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  timerId: string,
  fallbackSeconds: number,
  active: boolean,
): PeekTimerState {
  const timer = timers.find((t) => t.timerId === timerId) ?? null;
  const [tick, setTick] = useState(0);
  const syncedAtRef = useRef<number>(Date.now());
  const syncKey = `${serverNow}:${timerId}:${timer?.timerId ?? ""}:${timer?.startedAt ?? 0}:${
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

  const fallbackMs = Math.max(0, fallbackSeconds) * 1000;
  if (!active) {
    return { hasTimer: false, remainingMs: fallbackMs, totalMs: fallbackMs, paused: false };
  }
  if (!timer) {
    return { hasTimer: false, remainingMs: fallbackMs, totalMs: fallbackMs, paused: false };
  }
  const paused = timer.paused;
  const elapsed = paused ? 0 : Math.max(0, Date.now() - syncedAtRef.current);
  return {
    hasTimer: true,
    remainingMs: Math.max(0, timer.remainingMs - elapsed),
    totalMs: timer.durationMs > 0 ? timer.durationMs : fallbackMs,
    paused,
  };
}

/* -------------------------------------------------------------------------- */
/* Presentational primitives                                                  */
/* -------------------------------------------------------------------------- */

function StageAvatar({
  color,
  icon,
  size,
  ringColor,
}: {
  color: string;
  icon: string;
  size: number;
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
        border: `${ringColor ? 3 : 2}px solid ${ringColor ?? swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
        lineHeight: 1,
        boxSizing: "border-box",
      }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <OperativeAvatarSvg id={glyph.id} />
      </span>
    </span>
  );
}

type ChipTone = "neutral" | "sage" | "coral" | "ochre" | "cobalt" | "plum";

const CHIP_TONES: Record<ChipTone, CSSProperties> = {
  neutral: {
    background: TINT.neutralBg,
    color: STAGE.muted,
    border: `1px solid ${STAGE.border}`,
  },
  sage: {
    background: TINT.sageBg,
    color: SAGE_TEXT,
    border: `1px solid ${TINT.sageBorder}`,
  },
  coral: {
    background: TINT.terracottaBg,
    color: CORAL_TEXT,
    border: `1px solid ${TINT.terracottaBorder}`,
  },
  ochre: {
    background: TINT.ochreBg,
    color: OCHRE_TEXT,
    border: `1px solid ${TINT.ochreBorder}`,
  },
  cobalt: {
    background: TINT.cobaltBg,
    color: COBALT_TEXT,
    border: `1px solid ${TINT.cobaltBorder}`,
  },
  plum: {
    background: TINT.plumBg,
    color: STAGE.plum,
    border: `1px solid ${TINT.plumBorder}`,
  },
};

function StageChip({
  children,
  tone = "neutral",
  style,
}: {
  children: ReactNode;
  tone?: ChipTone;
  style?: CSSProperties;
}) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4em",
        padding: "0.3em 0.78em",
        borderRadius: 999,
        fontSize: "clamp(11px, 1.35vh, 16px)",
        fontWeight: 800,
        letterSpacing: "0.04em",
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        minWidth: 0,
        ...CHIP_TONES[tone],
        ...style,
      }}
    >
      {children}
    </span>
  );
}

function FeltCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        background: STAGE.card,
        border: `${BORDER_W} solid ${STAGE.border}`,
        borderRadius: 20,
        padding: "clamp(8px, 1.25vh, 14px) clamp(10px, 1.15vw, 18px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(6px, 0.9vh, 11px)",
        minWidth: 0,
        minHeight: 0,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
  right,
}: {
  icon: LucideIcon;
  title: string;
  right?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        minWidth: 0,
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span style={{ color: STAGE.ochre, display: "inline-flex", flexShrink: 0 }}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <span
          style={{
            fontSize: "clamp(11px, 1.25vw, 16px)",
            fontWeight: 900,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: STAGE.text,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {title}
        </span>
      </div>
      {right}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Window pips & bunker wall                                                  */
/* -------------------------------------------------------------------------- */

function MiniWindowPips({
  player,
  compact,
}: {
  player: LastPeekPlayerPublic;
  compact?: boolean;
}) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: compact ? 3 : 4 }}>
      {WINDOW_LETTERS.map((letter, index) => {
        const w = index as WindowIndex;
        const overheated = player.overheatedWindow === w;
        const hot = player.hotWindow === w && !overheated;
        const borderColor = overheated
          ? STAGE.terracotta
          : hot
            ? STAGE.ochre
            : STAGE.border;
        const background = overheated
          ? "rgba(224, 90, 58, 0.28)"
          : hot
            ? "rgba(231, 180, 78, 0.24)"
            : "rgba(247, 241, 232, 0.06)";
        const color = overheated ? CORAL_TEXT : hot ? OCHRE_TEXT : STAGE.muted;
        return (
          <span
            key={letter}
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 2,
              minWidth: compact ? 24 : 28,
              height: compact ? 20 : 24,
              padding: "0 4px",
              borderRadius: 6,
              background,
              border: `1.5px solid ${borderColor}`,
              color,
              fontSize: compact ? 10 : 12,
              fontWeight: 900,
              lineHeight: 1,
              flexShrink: 0,
              boxSizing: "border-box",
            }}
          >
            {letter}
            {overheated ? (
              <Ban size={compact ? 9 : 11} strokeWidth={3} aria-hidden="true" />
            ) : hot ? (
              <Flame size={compact ? 9 : 11} strokeWidth={3} aria-hidden="true" />
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

function BunkerWall({
  player,
  arena,
}: {
  player: LastPeekPlayerPublic;
  arena: LastPeekView["arena"];
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "clamp(5px, 0.7vw, 10px)", width: "100%" }}>
      {WINDOW_LETTERS.map((letter, index) => {
        const w = index as WindowIndex;
        const overheated = player.overheatedWindow === w;
        const hot = player.hotWindow === w && !overheated;
        const accent = overheated ? STAGE.terracotta : hot ? STAGE.ochre : STAGE.borderStrong;
        return (
          <div
            key={letter}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              padding: "clamp(6px, 0.9vh, 10px) 4px",
              borderRadius: 14,
              background: overheated
                ? "rgba(224, 90, 58, 0.16)"
                : hot
                  ? "rgba(231, 180, 78, 0.15)"
                  : STAGE.cardAlt,
              border: `1.5px solid ${accent}`,
              minWidth: 0,
              minHeight: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(18px, 3vh, 30px)",
                fontWeight: 900,
                lineHeight: 1,
                color: overheated ? CORAL_TEXT : hot ? OCHRE_TEXT : STAGE.text,
              }}
            >
              {letter}
            </span>
            <span
              style={{
                fontSize: "clamp(9px, 1.2vh, 14px)",
                fontWeight: 800,
                letterSpacing: "0.04em",
                color: STAGE.muted,
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {windowName(arena, w)}
            </span>
            {overheated ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  fontSize: "clamp(8px, 1.05vh, 12px)",
                  fontWeight: 900,
                  color: CORAL_TEXT,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  whiteSpace: "nowrap",
                }}
              >
                <Ban size={11} aria-hidden="true" /> Locked
              </span>
            ) : hot ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  fontSize: "clamp(8px, 1.05vh, 12px)",
                  fontWeight: 900,
                  color: OCHRE_TEXT,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  whiteSpace: "nowrap",
                }}
              >
                <Flame size={11} aria-hidden="true" /> Hot +1
              </span>
            ) : (
              <span
                style={{
                  fontSize: "clamp(8px, 1.05vh, 12px)",
                  fontWeight: 800,
                  color: STAGE.muted,
                  opacity: 0.65,
                  whiteSpace: "nowrap",
                }}
              >
                Open
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function LockStatus({
  locked,
  connected,
  compact,
}: {
  locked: boolean;
  connected: boolean;
  compact?: boolean;
}) {
  const size = compact ? 13 : 16;
  if (!connected) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          fontSize: compact ? 10 : 12,
          fontWeight: 900,
          letterSpacing: "0.06em",
          color: STAGE.muted,
          whiteSpace: "nowrap",
        }}
      >
        <XCircle size={size} aria-hidden="true" /> OFFLINE
      </span>
    );
  }
  if (locked) {
    return (
      <span
        className="lp-tv-pop"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          fontSize: compact ? 10 : 12,
          fontWeight: 900,
          letterSpacing: "0.06em",
          color: SAGE_TEXT,
          whiteSpace: "nowrap",
        }}
      >
        <CheckCircle2 size={size} strokeWidth={3} aria-hidden="true" /> LOCKED
      </span>
    );
  }
  return (
    <span
      className="lp-tv-pulse"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontSize: compact ? 10 : 12,
        fontWeight: 900,
        letterSpacing: "0.06em",
        color: OCHRE_TEXT,
        whiteSpace: "nowrap",
      }}
    >
      <Radio size={size} aria-hidden="true" /> AIMING…
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Arena strip                                                                */
/* -------------------------------------------------------------------------- */

function ArenaStrip({
  view,
  timer,
  paused,
  urgent,
  phaseActive,
}: {
  view: LastPeekView;
  timer: PeekTimerState;
  paused: boolean;
  urgent: boolean;
  phaseActive: boolean;
}) {
  const exchangeLabel =
    view.phase === "briefing"
      ? `Briefing · ${view.totalExchanges} exchanges`
      : `Exchange ${view.exchangeNumber} / ${view.totalExchanges}`;
  const progress =
    view.totalExchanges > 0
      ? Math.max(0, Math.min(1, view.exchangeNumber / view.totalExchanges))
      : 0;

  const displayMs = timer.remainingMs;
  const timerText =
    view.phase === "briefing"
      ? `${view.config.aimSeconds}s`
      : phaseActive
        ? formatSeconds(displayMs)
        : `${view.totalExchanges}`;
  const timerLabel =
    paused
      ? "Paused"
      : view.phase === "aiming"
        ? "Aim clock"
        : view.phase === "reveal"
          ? "Reveal"
          : view.phase === "briefing"
            ? "Per exchange"
            : "Exchanges";
  const timerColor = paused
    ? STAGE.ochre
    : urgent
      ? CORAL_TEXT
      : view.phase === "briefing"
        ? STAGE.muted
        : STAGE.text;

  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        gap: "clamp(8px, 1vw, 16px)",
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      {/* Arena badge */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(7px, 0.8vw, 12px)",
          padding: "clamp(5px, 0.8vh, 9px) clamp(9px, 1vw, 15px)",
          borderRadius: 16,
          background: STAGE.card,
          border: `${BORDER_W} solid ${STAGE.border}`,
          minWidth: 0,
          flex: "1 1 auto",
          maxWidth: "min(46%, 560px)",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "clamp(32px, 4.4vh, 44px)",
            height: "clamp(32px, 4.4vh, 44px)",
            borderRadius: 12,
            background: TINT.terracottaBg,
            border: `1px solid ${TINT.terracottaBorder}`,
            color: STAGE.terracotta,
            flexShrink: 0,
          }}
        >
          <Crosshair size={22} aria-hidden="true" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(16px, 2.4vh, 26px)",
                fontWeight: 900,
                lineHeight: 1.05,
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {view.arena.name}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              fontSize: "clamp(10px, 1.25vh, 15px)",
              fontWeight: 700,
              color: STAGE.muted,
              minWidth: 0,
            }}
          >
            <MapPin size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {view.arena.location}
            </span>
          </div>
        </div>
      </div>

      {/* Exchange progress */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
          minWidth: 0,
          flex: "0 1 auto",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            fontSize: "clamp(11px, 1.35vh, 16px)",
            fontWeight: 900,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: STAGE.text,
            whiteSpace: "nowrap",
            ...TABULAR,
          }}
        >
          <ListChecks size={16} aria-hidden="true" style={{ color: STAGE.ochre, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{exchangeLabel}</span>
        </div>
        <div
          style={{
            height: 7,
            width: "clamp(110px, 16vw, 220px)",
            maxWidth: "100%",
            borderRadius: 999,
            background: "rgba(247, 241, 232, 0.1)",
            border: `1px solid ${STAGE.border}`,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: "100%",
              borderRadius: 999,
              background: STAGE.ochre,
              transition: "width 240ms ease",
            }}
          />
        </div>
      </div>

      {/* Format pill */}
      <StageChip tone="cobalt" style={{ fontSize: "clamp(11px, 1.4vh, 17px)", flexShrink: 0 }}>
        {view.formatLabel === "Squad Battle" ? (
          <Users size={15} aria-hidden="true" />
        ) : view.formatLabel === "1v1 Duel" ? (
          <Swords size={15} aria-hidden="true" />
        ) : (
          <Crosshair size={15} aria-hidden="true" />
        )}
        {view.formatLabel}
      </StageChip>

      {view.paused ? (
        <StageChip tone="ochre" style={{ fontSize: "clamp(11px, 1.35vh, 16px)", flexShrink: 0 }}>
          <Pause size={15} aria-hidden="true" /> Paused
        </StageChip>
      ) : null}

      {/* Huge countdown timer */}
      <div
        style={{
          marginLeft: "auto",
          display: "flex",
          alignItems: "center",
          gap: "clamp(7px, 0.8vw, 12px)",
          padding: "clamp(4px, 0.7vh, 8px) clamp(10px, 1.1vw, 18px)",
          borderRadius: 18,
          background: urgent ? "rgba(224, 90, 58, 0.16)" : STAGE.card,
          border: `${BORDER_W} solid ${urgent ? STAGE.terracotta : STAGE.border}`,
          flexShrink: 0,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            color: paused ? STAGE.ochre : urgent ? CORAL_TEXT : STAGE.sage,
          }}
        >
          {view.phase === "podium" ? (
            <Trophy size={26} aria-hidden="true" />
          ) : paused ? (
            <Pause size={26} aria-hidden="true" />
          ) : (
            <Timer size={26} aria-hidden="true" />
          )}
        </span>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 0 }}>
          <span
            style={{
              fontSize: "clamp(8px, 1.05vh, 12px)",
              fontWeight: 900,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: STAGE.muted,
              whiteSpace: "nowrap",
              lineHeight: 1.1,
            }}
          >
            {timerLabel}
          </span>
          <span
            className={urgent ? "lp-tv-urgent" : undefined}
            style={{
              fontSize: "clamp(32px, 5.6vh, 58px)",
              fontWeight: 900,
              lineHeight: 0.95,
              letterSpacing: "-0.03em",
              color: timerColor,
              whiteSpace: "nowrap",
              ...TABULAR,
            }}
          >
            {timerText}
          </span>
        </div>
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Briefing phase                                                             */
/* -------------------------------------------------------------------------- */

function LegendCard({
  icon: Icon,
  title,
  body,
  tone,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  tone: "ochre" | "coral" | "sage";
}) {
  const color = tone === "ochre" ? OCHRE_TEXT : tone === "coral" ? CORAL_TEXT : SAGE_TEXT;
  const bg =
    tone === "ochre" ? TINT.ochreBg : tone === "coral" ? TINT.terracottaBg : TINT.sageBg;
  const border =
    tone === "ochre"
      ? TINT.ochreBorder
      : tone === "coral"
        ? TINT.terracottaBorder
        : TINT.sageBorder;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "clamp(8px, 1vw, 14px)",
        padding: "clamp(8px, 1.2vh, 14px) clamp(10px, 1.1vw, 16px)",
        borderRadius: 16,
        background: STAGE.cardAlt,
        border: `1px solid ${border}`,
        minWidth: 0,
        minHeight: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "clamp(36px, 6.4vh, 58px)",
          height: "clamp(36px, 6.4vh, 58px)",
          borderRadius: 14,
          background: bg,
          border: `1px solid ${border}`,
          color,
          flexShrink: 0,
        }}
      >
        <Icon size={28} aria-hidden="true" />
      </span>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: "clamp(12px, 1.65vh, 20px)",
            fontWeight: 900,
            letterSpacing: "0.04em",
            color: STAGE.text,
            lineHeight: 1.15,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: 2,
            fontSize: "clamp(10px, 1.35vh, 16px)",
            fontWeight: 700,
            lineHeight: 1.25,
            color: STAGE.muted,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {body}
        </div>
      </div>
    </div>
  );
}

function TeamBriefCard({ side }: { side: SideSummary }) {
  const crowded = side.players.length > 4;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(5px, 0.8vh, 9px)",
        padding: "clamp(8px, 1.2vh, 14px) clamp(10px, 1.1vw, 16px)",
        borderRadius: 18,
        background: STAGE.cardAlt,
        border: `${BORDER_W} solid ${side.color.hex}`,
        borderTop: `4px solid ${side.color.hex}`,
        minWidth: 0,
        minHeight: 0,
        height: "100%",
        flex: "1 1 0",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            width: 14,
            height: 14,
            borderRadius: 5,
            background: side.color.hex,
            border: "2px solid rgba(255,255,255,0.25)",
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(16px, 2.4vh, 26px)",
            fontWeight: 900,
            lineHeight: 1.05,
            color: STAGE.text,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            minWidth: 0,
            flex: 1,
          }}
        >
          {side.name}
        </span>
        <span
          style={{
            fontSize: "clamp(10px, 1.3vh, 15px)",
            fontWeight: 900,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: STAGE.muted,
            whiteSpace: "nowrap",
            ...TABULAR,
          }}
        >
          {side.players.length} {side.players.length === 1 ? "op" : "ops"}
        </span>
      </div>

      {side.players.length > 0 ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: crowded
              ? "repeat(auto-fit, minmax(120px, 1fr))"
              : "minmax(0, 1fr)",
            gap: "clamp(4px, 0.55vh, 7px)",
            alignContent: "start",
          }}
        >
          {side.players.map((player) => (
            <div
              key={player.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(5px, 0.5vw, 9px)",
                padding: "clamp(3px, 0.45vh, 6px) clamp(5px, 0.5vw, 8px)",
                borderRadius: 12,
                background: "rgba(247, 241, 232, 0.05)",
                border: `1px solid ${STAGE.border}`,
                minWidth: 0,
              }}
            >
              <StageAvatar
                color={player.avatarColor}
                icon={player.avatarIcon}
                size={crowded ? 26 : 32}
              />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: "clamp(11px, 1.5vh, 18px)",
                  fontWeight: 800,
                  color: STAGE.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {player.nickname}
              </span>
              {!player.connected ? (
                <XCircle size={14} color={STAGE.muted} aria-hidden="true" />
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "clamp(11px, 1.4vh, 16px)",
            fontWeight: 700,
            color: STAGE.muted,
          }}
        >
          Squad forming…
        </div>
      )}
    </div>
  );
}

function BriefingPhase({ view }: { view: LastPeekView }) {
  const sides = useMemo(() => buildTeamSides(view), [view]);
  const labels = view.arena.windowLabels;

  return (
    <div
      className="lp-tv-pop"
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vh, 14px)",
      }}
    >
      {/* Arena briefing banner */}
      <div
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: "clamp(10px, 1.4vw, 22px)",
          padding: "clamp(10px, 1.5vh, 18px) clamp(12px, 1.5vw, 24px)",
          borderRadius: 22,
          background:
            "linear-gradient(122deg, rgba(224, 90, 58, 0.22), rgba(231, 180, 78, 0.08) 46%, rgba(87, 174, 142, 0.14))",
          border: `${BORDER_W} solid ${TINT.terracottaBorder}`,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <div
          style={{
            flex: "1 1 0",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              fontSize: "clamp(10px, 1.3vh, 15px)",
              fontWeight: 900,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
              color: STAGE.ochre,
              whiteSpace: "nowrap",
            }}
          >
            <Sparkles size={14} aria-hidden="true" /> Arena briefing
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(24px, 4.2vh, 46px)",
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: STAGE.text,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {view.arena.name}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              fontSize: "clamp(11px, 1.45vh, 17px)",
              fontWeight: 800,
              color: STAGE.muted,
              minWidth: 0,
            }}
          >
            <MapPin size={14} aria-hidden="true" style={{ flexShrink: 0, color: STAGE.terracotta }} />
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {view.arena.location}
            </span>
          </div>
          <div
            style={{
              marginTop: 2,
              fontSize: "clamp(11px, 1.55vh, 19px)",
              fontWeight: 700,
              lineHeight: 1.28,
              color: STAGE.text,
              opacity: 0.88,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {view.arena.flavor}
          </div>
        </div>

        {/* Named cover windows */}
        <div
          style={{
            flex: "0 1 46%",
            minWidth: 0,
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "clamp(6px, 0.8vw, 12px)",
            alignItems: "stretch",
          }}
        >
          {WINDOW_LETTERS.map((letter, index) => {
            const w = index as WindowIndex;
            return (
              <div
                key={letter}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  padding: "clamp(6px, 1vh, 12px) 4px",
                  borderRadius: 16,
                  background: STAGE.card,
                  border: `1.5px solid ${STAGE.borderStrong}`,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: "clamp(9px, 1.15vh, 13px)",
                    fontWeight: 900,
                    letterSpacing: "0.14em",
                    color: STAGE.muted,
                    textTransform: "uppercase",
                  }}
                >
                  Cover {w + 1}
                </span>
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(26px, 5vh, 54px)",
                    fontWeight: 900,
                    lineHeight: 1,
                    color: STAGE.ochre,
                  }}
                >
                  {letter}
                </span>
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(12px, 1.8vh, 21px)",
                    fontWeight: 800,
                    color: STAGE.text,
                    maxWidth: "100%",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {labels[w]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Squad / roster */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: "clamp(6px, 0.9vh, 10px)",
        }}
      >
        <SectionTitle
          icon={Users}
          title={
            sides
              ? sides.length === 2
                ? "Squad Matchup"
                : sides.length === 1
                  ? (sides[0]!.name)
                  : `${sides.length}-Squad Battle`
              : "Operatives On The Floor"
          }
          right={
            <StageChip tone="neutral">
              <span style={TABULAR}>
                {view.formatLabel === "1v1 Duel"
                  ? `${view.players.length} duelists`
                  : `${view.players.length} ${view.players.length === 1 ? "operative" : "operatives"}`}
              </span>
            </StageChip>
          }
        />

        {sides ? (
          sides.length === 1 ? (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                display: "flex",
                alignItems: "stretch",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              <div style={{ width: "100%", maxWidth: 760, minHeight: 0, display: "flex" }}>
                <TeamBriefCard side={sides[0]!} />
              </div>
            </div>
          ) : sides.length === 2 ? (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
                alignItems: "stretch",
                gap: "clamp(8px, 1vw, 16px)",
                overflow: "hidden",
              }}
            >
              <TeamBriefCard side={sides[0]!} />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(20px, 3.4vh, 38px)",
                  fontWeight: 900,
                  color: STAGE.ochre,
                  letterSpacing: "-0.02em",
                }}
              >
                VS
              </div>
              <TeamBriefCard side={sides[1]!} />
            </div>
          ) : (
            <div
              style={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                display: "grid",
                gridTemplateColumns: `repeat(${sides.length === 3 ? 3 : 2}, minmax(0, 1fr))`,
                gridTemplateRows:
                  sides.length === 4
                    ? "repeat(2, minmax(0, 1fr))"
                    : "minmax(0, 1fr)",
                alignItems: "stretch",
                gap: "clamp(6px, 0.8vw, 11px)",
                overflow: "hidden",
              }}
            >
              {sides.map((side) => (
                <TeamBriefCard key={side.id} side={side} />
              ))}
            </div>
          )
        ) : (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "clamp(6px, 0.8vw, 12px)",
              alignContent: "start",
              overflow: "hidden",
            }}
          >
            {view.players.map((player) => (
              <div
                key={player.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "clamp(7px, 0.8vw, 12px)",
                  padding: "clamp(6px, 0.9vh, 11px) clamp(8px, 0.9vw, 13px)",
                  borderRadius: 16,
                  background: STAGE.card,
                  border: `1px solid ${STAGE.border}`,
                  minWidth: 0,
                }}
              >
                <StageAvatar
                  color={player.avatarColor}
                  icon={player.avatarIcon}
                  size={44}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: "clamp(13px, 1.85vh, 21px)",
                      fontWeight: 900,
                      color: STAGE.text,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {player.nickname}
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(10px, 1.2vh, 14px)",
                      fontWeight: 800,
                      color: player.connected ? STAGE.sage : STAGE.muted,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {player.connected ? "Ready" : "Offline"}
                  </div>
                </div>
              </div>
            ))}
            {view.players.length === 0 ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 20,
                  fontSize: "clamp(14px, 1.9vh, 22px)",
                  fontWeight: 800,
                  color: STAGE.muted,
                }}
              >
                Waiting for operatives to take their positions…
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Tactical legend */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "clamp(8px, 1vw, 14px)",
          flexShrink: 0,
        }}
      >
        <LegendCard
          icon={Grid2x2}
          tone="ochre"
          title="3 Cover Windows"
          body="Pick L, C, or R each exchange. Your overheated window locks you out for the round."
        />
        <LegendCard
          icon={Flame}
          tone="coral"
          title="Hot Window +1 / +2"
          body="Peek the glowing hot window to bank +1 — or snipe a rival sitting in it for +2."
        />
        <LegendCard
          icon={Zap}
          tone="sage"
          title="1× Overcharge +4"
          body="Burn your once-per-match Overcharge to turn a locked hit into a +4 blast."
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Aiming phase                                                               */
/* -------------------------------------------------------------------------- */

function ReadinessRing({
  lockedCount,
  activeCount,
  size,
}: {
  lockedCount: number;
  activeCount: number;
  size: number;
}) {
  const safeActive = Math.max(1, activeCount);
  const fraction = Math.max(0, Math.min(1, lockedCount / safeActive));
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - fraction);
  const ringColor = fraction >= 1 ? STAGE.sage : fraction > 0 ? STAGE.ochre : STAGE.border;

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      role="img"
      aria-label={`${lockedCount} of ${activeCount} operatives locked in`}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 120 120"
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}
      >
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="9"
          style={{ stroke: "rgba(247, 241, 232, 0.12)" }}
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            stroke: ringColor,
            transition: "stroke-dashoffset 260ms ease, stroke 220ms ease",
          }}
        />
      </svg>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1,
        }}
      >
        <span
          className={fraction >= 1 ? "lp-tv-pop" : undefined}
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: size * 0.28,
            fontWeight: 900,
            lineHeight: 1,
            color: fraction >= 1 ? SAGE_TEXT : STAGE.text,
            ...TABULAR,
          }}
        >
          {lockedCount}
        </span>
        <span
          style={{
            fontSize: Math.max(10, size * 0.085),
            fontWeight: 900,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: STAGE.muted,
            whiteSpace: "nowrap",
          }}
        >
          / {activeCount} locked
        </span>
      </div>
    </div>
  );
}

function ReadinessProgress({
  lockedCount,
  activeCount,
}: {
  lockedCount: number;
  activeCount: number;
}) {
  const fraction = activeCount > 0 ? Math.max(0, Math.min(1, lockedCount / activeCount)) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, width: "100%", minWidth: 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          fontSize: "clamp(10px, 1.25vh, 15px)",
          fontWeight: 900,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: STAGE.muted,
          whiteSpace: "nowrap",
          ...TABULAR,
        }}
      >
        <span>Readiness</span>
        <span style={{ color: fraction >= 1 ? SAGE_TEXT : OCHRE_TEXT }}>
          {lockedCount} / {activeCount} locked
        </span>
      </div>
      <div
        style={{
          height: "clamp(8px, 1.3vh, 14px)",
          borderRadius: 999,
          background: "rgba(247, 241, 232, 0.1)",
          border: `1px solid ${STAGE.border}`,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${Math.round(fraction * 100)}%`,
            height: "100%",
            borderRadius: 999,
            background:
              fraction >= 1
                ? STAGE.sage
                : `linear-gradient(90deg, ${STAGE.ochre}, ${STAGE.terracotta})`,
            transition: "width 260ms ease",
          }}
        />
      </div>
    </div>
  );
}

function PreviousHighlightTicker({ highlight }: { highlight: LastPeekHighlight | null | undefined }) {
  if (!highlight) return null;
  const meta = HIGHLIGHT_META[highlight.kind];
  const MetaIcon = meta.icon;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "clamp(6px, 0.85vh, 10px) clamp(8px, 0.9vw, 12px)",
        borderRadius: 14,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        minWidth: 0,
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      <span style={{ color: meta.ink, display: "inline-flex", flexShrink: 0 }} aria-hidden="true">
        <MetaIcon size={18} />
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          style={{
            fontSize: "clamp(8px, 1.05vh, 12px)",
            fontWeight: 900,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: meta.ink,
            opacity: 0.85,
            whiteSpace: "nowrap",
          }}
        >
          Last exchange
        </div>
        <div
          style={{
            fontSize: "clamp(11px, 1.45vh, 17px)",
            fontWeight: 900,
            color: STAGE.text,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {highlight.headline}
        </div>
      </div>
    </div>
  );
}

function OperativeCard({
  player,
  compact,
  accent,
}: {
  player: LastPeekPlayerPublic;
  compact: boolean;
  accent?: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: compact ? 4 : 6,
        padding: compact
          ? "clamp(4px, 0.65vh, 8px) clamp(6px, 0.65vw, 10px)"
          : "clamp(6px, 0.9vh, 11px) clamp(8px, 0.8vw, 13px)",
        borderRadius: 14,
        background: STAGE.cardAlt,
        border: `1px solid ${player.hasLocked ? TINT.sageBorder : STAGE.border}`,
        borderLeft: accent ? `4px solid ${accent}` : undefined,
        minWidth: 0,
        minHeight: 0,
        opacity: player.connected ? 1 : 0.6,
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: compact ? 6 : 8,
          minWidth: 0,
        }}
      >
        <StageAvatar
          color={player.avatarColor}
          icon={player.avatarIcon}
          size={compact ? 28 : 38}
          ringColor={player.hasLocked ? STAGE.sage : undefined}
        />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: compact
              ? "clamp(11px, 1.5vh, 17px)"
              : "clamp(13px, 1.85vh, 21px)",
            fontWeight: 900,
            color: STAGE.text,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {player.nickname}
        </span>
        <span
          style={{
            flexShrink: 0,
            fontSize: compact
              ? "clamp(13px, 1.8vh, 20px)"
              : "clamp(16px, 2.3vh, 27px)",
            fontWeight: 900,
            lineHeight: 1,
            color: STAGE.ochre,
            ...TABULAR,
          }}
        >
          {player.score}
        </span>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          minWidth: 0,
        }}
      >
        <MiniWindowPips player={player} compact={compact} />
        <LockStatus locked={player.hasLocked} connected={player.connected} compact={compact} />
      </div>
    </div>
  );
}

function PausedBanner() {
  return (
    <div
      className="lp-tv-pop"
      role="status"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "0.35em 1em",
        borderRadius: 999,
        background: TINT.ochreBg,
        border: `1.5px solid ${STAGE.ochre}`,
        color: OCHRE_TEXT,
        fontSize: "clamp(12px, 1.6vh, 19px)",
        fontWeight: 900,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
      }}
    >
      <Pause size={18} aria-hidden="true" /> Clock paused
    </div>
  );
}

function AimingPhase({
  view,
  timer,
  paused,
}: {
  view: LastPeekView;
  timer: PeekTimerState;
  paused: boolean;
}) {
  const sides = useMemo(() => buildTeamSides(view), [view]);
  const isDuel = view.formatLabel === "1v1 Duel" && view.players.length <= 2;
  const isSquad = Boolean(sides) && view.formatLabel === "Squad Battle";

  const ffaColumns = useMemo(() => {
    const left: LastPeekPlayerPublic[] = [];
    const right: LastPeekPlayerPublic[] = [];
    view.players.forEach((player, index) => {
      if (index % 2 === 0) left.push(player);
      else right.push(player);
    });
    return { left, right };
  }, [view.players]);

  const phaseHeading = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "clamp(10px, 1.2vw, 18px)",
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "clamp(8px, 0.9vw, 14px)", minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "clamp(40px, 6.4vh, 58px)",
            height: "clamp(40px, 6.4vh, 58px)",
            borderRadius: 16,
            background: TINT.ochreBg,
            border: `1px solid ${TINT.ochreBorder}`,
            color: STAGE.ochre,
            flexShrink: 0,
          }}
        >
          <Crosshair size={28} className="lp-tv-pulse" aria-hidden="true" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: "clamp(10px, 1.25vh, 15px)",
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: STAGE.ochre,
              whiteSpace: "nowrap",
            }}
          >
            Exchange {view.exchangeNumber} · Aim phase
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(22px, 3.8vh, 42px)",
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: STAGE.text,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            Locking Targets…
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {paused ? <PausedBanner /> : null}
        <StageChip tone={view.lockedCount >= view.activeCount && view.activeCount > 0 ? "sage" : "ochre"}>
          <span style={TABULAR}>
            {view.lockedCount} / {view.activeCount} locked
          </span>
        </StageChip>
      </div>
    </div>
  );

  if (isDuel) {
    const leftPlayer = view.players[0] ?? null;
    const rightPlayer = view.players[1] ?? null;
    const seconds = formatSeconds(timer.remainingMs);
    const urgent = !paused && timer.remainingMs <= 4000;
    const renderDuelist = (player: LastPeekPlayerPublic | null) => {
      if (!player) {
        return (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "clamp(12px, 1.6vh, 18px)",
              fontWeight: 800,
              color: STAGE.muted,
            }}
          >
            Awaiting duelist…
          </div>
        );
      }
      return (
        <div
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "clamp(6px, 1vh, 12px)",
            padding: "clamp(10px, 1.6vh, 18px) clamp(10px, 1.2vw, 20px)",
            borderRadius: 20,
            background: STAGE.card,
            border: `${BORDER_W} solid ${player.hasLocked ? TINT.sageBorder : STAGE.border}`,
            boxShadow: player.hasLocked ? "0 0 0 1px rgba(87, 174, 142, 0.28) inset" : undefined,
            opacity: player.connected ? 1 : 0.65,
            boxSizing: "border-box",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, maxWidth: "100%" }}>
            <StageAvatar
              color={player.avatarColor}
              icon={player.avatarIcon}
              size={64}
              ringColor={player.hasLocked ? STAGE.sage : undefined}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(18px, 2.8vh, 32px)",
                  fontWeight: 900,
                  lineHeight: 1.05,
                  color: STAGE.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {player.nickname}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(26px, 4.4vh, 48px)",
                    fontWeight: 900,
                    lineHeight: 1,
                    color: STAGE.ochre,
                    ...TABULAR,
                  }}
                >
                  {player.score}
                </span>
                <span
                  style={{
                    fontSize: "clamp(9px, 1.15vh, 13px)",
                    fontWeight: 900,
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    color: STAGE.muted,
                  }}
                >
                  pts
                </span>
                {player.hitStreak >= 2 ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      fontSize: "clamp(10px, 1.3vh, 15px)",
                      fontWeight: 900,
                      color: OCHRE_TEXT,
                      ...TABULAR,
                    }}
                  >
                    <Flame size={13} aria-hidden="true" /> {player.hitStreak}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div style={{ width: "100%", minWidth: 0 }}>
            <div
              style={{
                marginBottom: 4,
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: STAGE.muted,
                textAlign: "center",
              }}
            >
              Bunker wall
            </div>
            <BunkerWall player={player} arena={view.arena} />
          </div>

          <div style={{ width: "100%", minWidth: 0 }}>
            <div
              style={{
                marginBottom: 4,
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: STAGE.muted,
                textAlign: "center",
              }}
            >
              Recent peeks
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                flexWrap: "nowrap",
                overflow: "hidden",
                minWidth: 0,
              }}
            >
              {player.recentPeeks.length > 0 ? (
                player.recentPeeks.slice(-5).map((peek, idx) => (
                  <span
                    key={`${idx}-${peek}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: 24,
                      height: 24,
                      padding: "0 6px",
                      borderRadius: 8,
                      background: TINT.neutralBg,
                      border: `1px solid ${STAGE.border}`,
                      fontSize: "clamp(10px, 1.3vh, 14px)",
                      fontWeight: 900,
                      color: STAGE.muted,
                      flexShrink: 0,
                    }}
                  >
                    {WINDOW_LETTERS[peek]}
                  </span>
                ))
              ) : (
                <span
                  style={{
                    fontSize: "clamp(10px, 1.3vh, 15px)",
                    fontWeight: 800,
                    color: STAGE.muted,
                    whiteSpace: "nowrap",
                  }}
                >
                  No peeks logged yet
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "0.35em 1em",
              borderRadius: 999,
              background: player.hasLocked ? TINT.sageBg : TINT.ochreBg,
              border: `1.5px solid ${player.hasLocked ? TINT.sageBorder : TINT.ochreBorder}`,
            }}
          >
            <LockStatus locked={player.hasLocked} connected={player.connected} />
          </div>
        </div>
      );
    };

    return (
      <div
        className="lp-tv-pop"
        style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "clamp(8px, 1.1vh, 13px)" }}
      >
        {phaseHeading}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(170px, 0.32fr) minmax(0, 1fr)",
            gap: "clamp(10px, 1.2vw, 18px)",
            alignItems: "stretch",
          }}
        >
          {renderDuelist(leftPlayer)}

          {/* VS center countdown */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "clamp(6px, 1.1vh, 12px)",
              padding: "clamp(8px, 1.2vh, 14px) clamp(6px, 0.8vw, 12px)",
              borderRadius: 20,
              background:
                "linear-gradient(180deg, rgba(224, 90, 58, 0.16), rgba(231, 180, 78, 0.08))",
              border: `${BORDER_W} solid ${TINT.terracottaBorder}`,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(26px, 5vh, 52px)",
                fontWeight: 900,
                lineHeight: 1,
                color: STAGE.ochre,
                letterSpacing: "-0.02em",
              }}
            >
              VS
            </span>
            <div
              className={urgent ? "lp-tv-urgent" : undefined}
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(40px, 8.4vh, 86px)",
                fontWeight: 900,
                lineHeight: 0.95,
                letterSpacing: "-0.04em",
                color: paused ? STAGE.ochre : urgent ? CORAL_TEXT : STAGE.text,
                ...TABULAR,
              }}
            >
              {seconds}
            </div>
            <div
              style={{
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color: STAGE.muted,
              }}
            >
              {paused ? "Paused" : "Aim clock"}
            </div>
            <div
              style={{
                width: "100%",
                height: 8,
                borderRadius: 999,
                background: "rgba(247, 241, 232, 0.12)",
                border: `1px solid ${STAGE.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${
                    timer.totalMs > 0
                      ? Math.round(Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) * 100)
                      : 0
                  }%`,
                  height: "100%",
                  borderRadius: 999,
                  background: urgent ? STAGE.terracotta : STAGE.sage,
                  transition: "width 120ms linear",
                }}
              />
            </div>
            <ReadinessProgress lockedCount={view.lockedCount} activeCount={view.activeCount} />
            <PreviousHighlightTicker highlight={view.previousHighlight} />
          </div>

          {renderDuelist(rightPlayer)}
        </div>
      </div>
    );
  }

  if (isSquad && sides && sides.length === 2) {
    const renderSide = (side: SideSummary, align: "left" | "right") => {
      const crowded = side.players.length > 4;
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "clamp(5px, 0.8vh, 9px)",
            minWidth: 0,
            minHeight: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: align === "right" ? "flex-end" : "flex-start",
              gap: 8,
              padding: "clamp(5px, 0.75vh, 9px) clamp(8px, 0.9vw, 13px)",
              borderRadius: 14,
              background: STAGE.card,
              border: `1px solid ${side.color.hex}`,
              borderTop: `4px solid ${side.color.hex}`,
              flexShrink: 0,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(15px, 2.2vh, 24px)",
                fontWeight: 900,
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {side.name}
            </span>
            <span
              style={{
                fontSize: "clamp(14px, 2vh, 22px)",
                fontWeight: 900,
                color: STAGE.ochre,
                flexShrink: 0,
                ...TABULAR,
              }}
            >
              {side.score}
            </span>
          </div>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: crowded ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
              gap: "clamp(5px, 0.7vh, 9px)",
              alignContent: "start",
              overflow: "hidden",
            }}
          >
            {side.players.map((player) => (
              <OperativeCard
                key={player.id}
                player={player}
                compact={crowded}
                accent={side.color.hex}
              />
            ))}
            {side.players.length === 0 ? (
              <div
                style={{
                  padding: 12,
                  textAlign: "center",
                  fontSize: "clamp(11px, 1.4vh, 16px)",
                  fontWeight: 700,
                  color: STAGE.muted,
                }}
              >
                Squad forming…
              </div>
            ) : null}
          </div>
        </div>
      );
    };

    return (
      <div
        className="lp-tv-pop"
        style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "clamp(8px, 1.1vh, 13px)" }}
      >
        {phaseHeading}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(210px, 0.38fr) minmax(0, 1fr)",
            gap: "clamp(10px, 1.2vw, 18px)",
            alignItems: "stretch",
          }}
        >
          {renderSide(sides[0]!, "left")}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "clamp(8px, 1.1vh, 13px)",
              padding: "clamp(10px, 1.4vh, 16px) clamp(8px, 0.9vw, 14px)",
              borderRadius: 20,
              background: STAGE.card,
              border: `${BORDER_W} solid ${STAGE.border}`,
              minWidth: 0,
            }}
          >
            <div
              style={{
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: STAGE.ochre,
                textAlign: "center",
              }}
            >
              Lock-in radar
            </div>
            <ReadinessRing
              lockedCount={view.lockedCount}
              activeCount={view.activeCount}
              size={Math.max(140, Math.min(220, view.activeCount * 24 + 70))}
            />
            <ReadinessProgress lockedCount={view.lockedCount} activeCount={view.activeCount} />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                flexWrap: "wrap",
                fontSize: "clamp(9px, 1.2vh, 14px)",
                fontWeight: 800,
                color: STAGE.muted,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Flame size={13} color={STAGE.ochre} aria-hidden="true" /> Hot window
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Ban size={13} color={STAGE.terracotta} aria-hidden="true" /> Overheated
              </span>
            </div>
            <PreviousHighlightTicker highlight={view.previousHighlight} />
          </div>

          {renderSide(sides[1]!, "right")}
        </div>
      </div>
    );
  }

  if (isSquad && sides && sides.length > 2) {
    const ringNodes = buildSquadRingNodes(sides);
    return (
      <div
        className="lp-tv-pop"
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: "clamp(6px, 0.9vh, 11px)",
        }}
      >
        {phaseHeading}

        {/* Squad legend */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "clamp(5px, 0.6vw, 9px)",
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          {sides.map((side) => (
            <span
              key={side.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "0.24em 0.68em",
                borderRadius: 999,
                background: STAGE.card,
                border: `1.5px solid ${side.color.hex}`,
                fontSize: "clamp(10px, 1.35vh, 16px)",
                fontWeight: 900,
                color: STAGE.text,
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 3,
                  background: side.color.hex,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  maxWidth: "18ch",
                }}
              >
                {side.name}
              </span>
              <span style={{ color: STAGE.ochre, ...TABULAR }}>{side.score}</span>
            </span>
          ))}
        </div>

        <div
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            borderRadius: 20,
            background:
              "radial-gradient(circle at 50% 48%, rgba(224, 90, 58, 0.12), transparent 62%), rgba(12, 10, 8, 0.32)",
            border: `1px solid ${STAGE.border}`,
            overflow: "hidden",
          }}
        >
          {/* Center lock-in radar */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: "translate(-50%, -50%)",
              width: "clamp(210px, 23vw, 290px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "clamp(5px, 0.8vh, 9px)",
              padding: "clamp(8px, 1.1vh, 13px) clamp(8px, 0.8vw, 13px)",
              borderRadius: 20,
              background: STAGE.card,
              border: `${BORDER_W} solid ${STAGE.border}`,
              minWidth: 0,
              zIndex: 3,
            }}
          >
            <div
              style={{
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: STAGE.ochre,
                textAlign: "center",
              }}
            >
              Lock-in radar
            </div>
            <ReadinessRing
              lockedCount={view.lockedCount}
              activeCount={view.activeCount}
              size={Math.max(112, Math.min(168, view.activeCount * 14 + 78))}
            />
            <ReadinessProgress lockedCount={view.lockedCount} activeCount={view.activeCount} />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                flexWrap: "wrap",
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 800,
                color: STAGE.muted,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Flame size={12} color={STAGE.ochre} aria-hidden="true" /> Hot
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Ban size={12} color={STAGE.terracotta} aria-hidden="true" /> Overheated
              </span>
            </div>
            <PreviousHighlightTicker highlight={view.previousHighlight} />
          </div>

          {/* Operatives around the ring, grouped by squad */}
          {ringNodes.map(({ side, player, xPct, yPct }) => (
            <div
              key={player.id}
              style={{
                position: "absolute",
                left: `${xPct}%`,
                top: `${yPct}%`,
                transform: "translate(-50%, -50%)",
                width: "clamp(100px, 10vw, 136px)",
                padding: "clamp(4px, 0.55vh, 7px) clamp(5px, 0.55vw, 8px)",
                borderRadius: 13,
                background: "rgba(38, 32, 28, 0.94)",
                border: `1.5px solid ${player.hasLocked ? TINT.sageBorder : STAGE.border}`,
                borderLeft: `4px solid ${side.color.hex}`,
                boxShadow: player.hasLocked
                  ? "0 0 0 1px rgba(87, 174, 142, 0.28), 0 6px 16px rgba(0, 0, 0, 0.35)"
                  : "0 6px 16px rgba(0, 0, 0, 0.35)",
                opacity: player.connected ? 1 : 0.6,
                boxSizing: "border-box",
                zIndex: 2,
                minWidth: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                <StageAvatar
                  color={player.avatarColor}
                  icon={player.avatarIcon}
                  size={24}
                  ringColor={player.hasLocked ? STAGE.sage : undefined}
                />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: "clamp(10px, 1.35vh, 15px)",
                    fontWeight: 900,
                    color: STAGE.text,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {player.nickname}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 5,
                  marginTop: 3,
                  minWidth: 0,
                }}
              >
                <MiniWindowPips player={player} compact />
                <span
                  style={{
                    fontSize: "clamp(13px, 1.8vh, 20px)",
                    fontWeight: 900,
                    lineHeight: 1,
                    color: STAGE.ochre,
                    flexShrink: 0,
                    ...TABULAR,
                  }}
                >
                  {player.score}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  marginTop: 2,
                }}
              >
                <LockStatus locked={player.hasLocked} connected={player.connected} compact />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Free-for-All (and any non-team, non-duel format).
  const renderFlank = (list: LastPeekPlayerPublic[]) => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gap: "clamp(5px, 0.75vh, 9px)",
        alignContent: "center",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {list.map((player) => (
        <OperativeCard
          key={player.id}
          player={player}
          compact={view.players.length > 6}
        />
      ))}
    </div>
  );

  return (
    <div
      className="lp-tv-pop"
      style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "clamp(8px, 1.1vh, 13px)" }}
    >
      {phaseHeading}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(210px, 0.38fr) minmax(0, 1fr)",
          gap: "clamp(10px, 1.2vw, 18px)",
          alignItems: "stretch",
        }}
      >
        {renderFlank(ffaColumns.left)}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "clamp(8px, 1.1vh, 13px)",
            padding: "clamp(10px, 1.4vh, 16px) clamp(8px, 0.9vw, 14px)",
            borderRadius: 20,
            background: STAGE.card,
            border: `${BORDER_W} solid ${STAGE.border}`,
            minWidth: 0,
          }}
        >
          <div
            style={{
              fontSize: "clamp(9px, 1.15vh, 13px)",
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: STAGE.ochre,
              textAlign: "center",
            }}
          >
            Readiness radar
          </div>
          <ReadinessRing
            lockedCount={view.lockedCount}
            activeCount={view.activeCount}
            size={Math.max(150, Math.min(230, view.activeCount * 22 + 78))}
          />
          <ReadinessProgress lockedCount={view.lockedCount} activeCount={view.activeCount} />
          <PreviousHighlightTicker highlight={view.previousHighlight} />
          {!view.previousHighlight ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: "clamp(10px, 1.3vh, 15px)",
                fontWeight: 800,
                color: STAGE.muted,
                textAlign: "center",
                lineHeight: 1.3,
              }}
            >
              <Eye size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
              Pick a cover window and a rival before the clock hits zero.
            </div>
          ) : null}
        </div>

        {renderFlank(ffaColumns.right)}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Highlight banner metadata                                                  */
/* -------------------------------------------------------------------------- */

interface HighlightMeta {
  ink: string;
  bg: string;
  border: string;
  glow: string;
  icon: LucideIcon;
}

const HIGHLIGHT_META: Record<LastPeekHighlight["kind"], HighlightMeta> = {
  overcharge_hit: {
    ink: GOLD_TEXT,
    bg: "linear-gradient(120deg, rgba(224, 48, 36, 0.42), rgba(255, 196, 74, 0.26))",
    border: "rgba(255, 208, 110, 0.88)",
    glow: "0 0 34px rgba(255, 178, 64, 0.45)",
    icon: Zap,
  },
  clean_escape: {
    ink: SAGE_TEXT,
    bg: "linear-gradient(120deg, rgba(47, 138, 104, 0.34), rgba(87, 174, 142, 0.12))",
    border: TINT.sageBorder,
    glow: "0 0 28px rgba(87, 174, 142, 0.32)",
    icon: ShieldCheck,
  },
  crossfire: {
    ink: OCHRE_TEXT,
    bg: "linear-gradient(120deg, rgba(231, 180, 78, 0.3), rgba(224, 90, 58, 0.14))",
    border: TINT.ochreBorder,
    glow: "0 0 28px rgba(231, 180, 78, 0.34)",
    icon: Swords,
  },
  streak: {
    ink: GOLD_TEXT,
    bg: "linear-gradient(120deg, rgba(231, 180, 78, 0.34), rgba(224, 90, 58, 0.18))",
    border: TINT.ochreBorder,
    glow: "0 0 28px rgba(231, 180, 78, 0.34)",
    icon: Flame,
  },
  multi_hit: {
    ink: OCHRE_TEXT,
    bg: "linear-gradient(120deg, rgba(231, 180, 78, 0.28), rgba(123, 159, 224, 0.16))",
    border: TINT.ochreBorder,
    glow: "0 0 26px rgba(231, 180, 78, 0.3)",
    icon: Target,
  },
  whiff: {
    ink: CORAL_TEXT,
    bg: "linear-gradient(120deg, rgba(224, 90, 58, 0.28), rgba(247, 241, 232, 0.05))",
    border: TINT.terracottaBorder,
    glow: "0 0 22px rgba(224, 90, 58, 0.26)",
    icon: Wind,
  },
  standoff: {
    ink: COBALT_TEXT,
    bg: "linear-gradient(120deg, rgba(123, 159, 224, 0.24), rgba(247, 241, 232, 0.04))",
    border: TINT.cobaltBorder,
    glow: "0 0 22px rgba(123, 159, 224, 0.24)",
    icon: Activity,
  },
};

/* -------------------------------------------------------------------------- */
/* Reveal phase                                                               */
/* -------------------------------------------------------------------------- */

type RevealLayout = "squad" | "duel" | "ffa";

interface ArenaPoint {
  x: number;
  y: number;
}

const ARENA_W = 1000;
const ARENA_H = 460;

function layoutBank(
  map: Map<string, ArenaPoint>,
  list: LastPeekPlayerPublic[],
  x: number,
) {
  const total = list.length;
  list.forEach((player, idx) => {
    const y = total <= 1 ? ARENA_H / 2 : 46 + (idx * (ARENA_H - 92)) / (total - 1);
    map.set(player.id, { x, y });
  });
}

function buildArenaPositions(
  players: LastPeekPlayerPublic[],
  layout: RevealLayout,
  sides: SideSummary[] | null,
): Map<string, ArenaPoint> {
  const map = new Map<string, ArenaPoint>();
  const n = players.length;
  if (n === 0) return map;

  if (layout === "duel") {
    const left = players[0];
    const right = players[1];
    if (left) map.set(left.id, { x: 215, y: ARENA_H / 2 });
    if (right) map.set(right.id, { x: ARENA_W - 215, y: ARENA_H / 2 });
    // Any unexpected extras drop into the bottom row.
    players.slice(2).forEach((player, idx) => {
      map.set(player.id, { x: 300 + idx * 100, y: ARENA_H - 46 });
    });
    return map;
  }

  if (layout === "squad" && sides && sides.length >= 1) {
    if (sides.length === 2) {
      layoutBank(map, sides[0]!.players, 138);
      layoutBank(map, sides[1]!.players, ARENA_W - 138);
    } else {
      const groups = sides
        .map((side) => side.players)
        .filter((groupPlayers) => groupPlayers.length > 0);
      const totalPlayers = groups.reduce((sum, groupPlayers) => sum + groupPlayers.length, 0);
      if (totalPlayers > 0) {
        const cx = ARENA_W / 2;
        const cy = ARENA_H / 2;
        const rx = 390;
        const ry = 184;
        const gapSlots = 0.55;
        const totalSlots = totalPlayers + Math.max(0, groups.length - 1) * gapSlots;
        let cursor = 0;
        for (const groupPlayers of groups) {
          groupPlayers.forEach((player, idx) => {
            const t = (cursor + idx) / totalSlots;
            const angle = -Math.PI / 2 + t * Math.PI * 2;
            map.set(player.id, {
              x: cx + Math.cos(angle) * rx,
              y: cy + Math.sin(angle) * ry,
            });
          });
          cursor += groupPlayers.length + gapSlots;
        }
      }
    }
    // Defensive: any unassigned operative sits along the bottom edge.
    const leftovers = players.filter((player) => !map.has(player.id));
    leftovers.forEach((player, idx) => {
      const x = leftovers.length <= 1
        ? ARENA_W / 2
        : 180 + (idx * (ARENA_W - 360)) / (leftovers.length - 1);
      map.set(player.id, { x, y: ARENA_H - 40 });
    });
    return map;
  }

  if (layout === "ffa" && n <= 8) {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    const rx = 356;
    const ry = 162;
    const startAngle = -Math.PI / 2;
    players.forEach((player, idx) => {
      const angle = startAngle + (idx * Math.PI * 2) / n;
      map.set(player.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      });
    });
    return map;
  }

  // Two-bank layout: crowded FFA.
  const leftCount = Math.ceil(n / 2);
  layoutBank(map, players.slice(0, leftCount), 138);
  layoutBank(map, players.slice(leftCount), ARENA_W - 138);
  return map;
}

function ShotArcSvg({
  resolution,
  positions,
}: {
  resolution: LastPeekExchangeResolution;
  positions: Map<string, ArenaPoint>;
}) {
  const shots = resolution.shots;
  const highlightIds = new Set(resolution.highlight.involvedIds);

  return (
    <svg
      viewBox={`0 0 ${ARENA_W} ${ARENA_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
        pointerEvents: "none",
      }}
    >
      <defs>
        <linearGradient id="lp-hit-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFE08A" />
          <stop offset="55%" stopColor="#F6A03B" />
          <stop offset="100%" stopColor="#E0432B" />
        </linearGradient>
        <linearGradient id="lp-overcharge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFF0B8" />
          <stop offset="50%" stopColor="#FFC13B" />
          <stop offset="100%" stopColor="#E63946" />
        </linearGradient>
        <filter id="lp-tracer-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Tactical arena grid */}
      <g style={{ stroke: "rgba(247, 241, 232, 0.08)" }} strokeWidth="1" vectorEffect="non-scaling-stroke">
        {[0.2, 0.4, 0.6, 0.8].map((p) => (
          <line key={`v-${p}`} x1={ARENA_W * p} y1="10" x2={ARENA_W * p} y2={ARENA_H - 10} />
        ))}
        {[0.25, 0.5, 0.75].map((p) => (
          <line key={`h-${p}`} x1="14" y1={ARENA_H * p} x2={ARENA_W - 14} y2={ARENA_H * p} />
        ))}
        <line x1={ARENA_W / 2} y1="12" x2={ARENA_W / 2} y2={ARENA_H - 12} strokeDasharray="8 10" />
      </g>
      <ellipse
        cx={ARENA_W / 2}
        cy={ARENA_H / 2}
        rx="170"
        ry="80"
        fill="none"
        style={{ stroke: "rgba(247, 241, 232, 0.08)" }}
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />

      {/* Shot arcs */}
      {shots.map((shot, idx) => {
        const from = positions.get(shot.attackerId);
        const to = positions.get(shot.targetId);
        if (!from || !to) return null;

        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = -dy / dist;
        const ny = dx / dist;
        const midX = (from.x + to.x) / 2;
        const midY = (from.y + to.y) / 2;
        const bend = Math.min(96, Math.max(26, dist * 0.2)) * (0.85 + ((idx % 3) * 0.1));
        let cx = midX + nx * bend;
        let cy = midY + ny * bend - Math.min(40, dist * 0.06);
        // Top/bottom lanes bow inward toward the arena center so the quadratic
        // control point never leaves the viewBox and clips flat along an edge.
        if (midY < ARENA_H * 0.35) {
          cy = midY + Math.max(Math.abs(ny) * bend, bend * 0.75);
        } else if (midY > ARENA_H * 0.65) {
          cy = midY - Math.max(Math.abs(ny) * bend, bend * 0.75);
        }
        cx = Math.max(36, Math.min(ARENA_W - 36, cx));
        cy = Math.max(36, Math.min(ARENA_H - 36, cy));
        const path = `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
        const isOvercharge = shot.hit && shot.overcharged;
        const isHit = shot.hit;
        const emphasized = highlightIds.has(shot.attackerId) || highlightIds.has(shot.targetId);

        if (isHit) {
          return (
            <g key={`shot-${idx}`}>
              {isOvercharge ? (
                <path
                  d={path}
                  fill="none"
                  pathLength={1}
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeWidth="18"
                  className="lp-tv-glow"
                  style={{
                    stroke: "rgba(255, 178, 64, 0.35)",
                    filter: "blur(6px)",
                    strokeDasharray: 1,
                    animation: "lpTvDraw 0.52s cubic-bezier(0.2, 0.8, 0.25, 1) both",
                  }}
                />
              ) : null}
              <path
                d={path}
                fill="none"
                pathLength={1}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeWidth={isOvercharge ? 13 : emphasized ? 8 : 6.5}
                className="lp-tv-draw"
                style={{
                  stroke: isOvercharge ? "url(#lp-overcharge-grad)" : "url(#lp-hit-grad)",
                  filter: "url(#lp-tracer-glow)",
                  strokeDasharray: 1,
                  strokeDashoffset: 0,
                }}
              />
            </g>
          );
        }

        // Missed shot / deflected off a window or clean escape.
        return (
          <path
            key={`shot-${idx}`}
            d={path}
            fill="none"
            pathLength={1}
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeWidth={emphasized ? 5 : 4}
            className="lp-tv-dash-flow"
            style={{
              stroke: shot.mutualCrossfire ? STAGE.ochre : CORAL_TEXT,
              opacity: 0.72,
              strokeDasharray: "0.035 0.025",
              animation: "lpTvDashFlow 1.1s linear infinite",
            }}
          />
        );
      })}
    </svg>
  );
}

const STAR_POINTS = (() => {
  const spikes = 8;
  const outer = 24;
  const inner = 9;
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / spikes - Math.PI / 2;
    pts.push(`${(Math.cos(angle) * r).toFixed(2)},${(Math.sin(angle) * r).toFixed(2)}`);
  }
  return pts.join(" ");
})();

function ImpactBurst({
  point,
  shot,
}: {
  point: ArenaPoint;
  shot: LastPeekShotOutcome;
}) {
  if (!shot.hit) return null;
  const over = shot.overcharged;
  const size = over ? 92 : 64;
  const gold = "#FFE08A";
  const crimson = "#E0432B";

  return (
    <div
      className="lp-tv-pop"
      aria-hidden="true"
      style={{
        position: "absolute",
        left: `${(point.x / ARENA_W) * 100}%`,
        top: `${(point.y / ARENA_H) * 100}%`,
        width: size,
        height: size,
        transform: "translate(-50%, -50%)",
        pointerEvents: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg viewBox="-30 -30 60 60" width="100%" height="100%" style={{ position: "absolute", inset: 0 }}>
        <polygon
          points={STAR_POINTS}
          style={{
            fill: over ? gold : "#FFD166",
            stroke: crimson,
            strokeWidth: over ? 3 : 2,
            filter: over
              ? "drop-shadow(0 0 12px rgba(255, 190, 70, 0.95))"
              : "drop-shadow(0 0 7px rgba(255, 160, 60, 0.75))",
          }}
        />
        <circle cx="0" cy="0" r={over ? 8 : 6} fill="#FFF8E1" />
      </svg>
      <span
        style={{
          position: "relative",
          fontFamily: FONT_DISPLAY,
          fontSize: over ? 28 : 21,
          fontWeight: 900,
          lineHeight: 1,
          color: over ? "#FFF4C8" : "#FFFFFF",
          textShadow:
            "0 2px 0 rgba(120, 24, 12, 0.95), 0 0 12px rgba(255, 170, 60, 0.85)",
          ...TABULAR,
        }}
      >
        +{shot.overcharged ? 4 : shot.pointsAwarded}
      </span>
    </div>
  );
}

interface PlayerRevealBadge {
  label: string;
  tone: ChipTone;
  delta: number;
  icon: LucideIcon;
}

function resolvePlayerBadge(
  player: LastPeekPlayerPublic,
  resolution: LastPeekExchangeResolution,
): PlayerRevealBadge | null {
  const shot = resolution.shots.find((s) => s.attackerId === player.id);
  const escape = resolution.escapes.find((e) => e.participantId === player.id);
  const delta = resolution.scoreDeltas[player.id] ?? 0;

  if (shot?.hit && shot.overcharged) {
    return { label: "+4 OVERCHARGE", tone: "ochre", delta, icon: Zap };
  }
  if (shot?.hit) {
    const points = shot.pointsAwarded;
    return {
      label: `+${points} HIT${shot.streakBonus > 0 ? ` · +${shot.streakBonus} STREAK` : ""}`,
      tone: "ochre",
      delta,
      icon: Crosshair,
    };
  }
  if (escape?.cleanEscape) {
    return { label: "+2 ESCAPE", tone: "sage", delta, icon: ShieldCheck };
  }
  if (escape?.hotWindow && escape.bonusPoints > 0) {
    return { label: "+1 HOT", tone: "coral", delta, icon: Flame };
  }
  if (escape) {
    return { label: "DODGED!", tone: "cobalt", delta, icon: Wind };
  }
  if (shot && !shot.hit) {
    return { label: "MISS", tone: "neutral", delta, icon: XCircle };
  }
  if (delta > 0) {
    return { label: `+${delta}`, tone: "neutral", delta, icon: Sparkles };
  }
  return null;
}

function FeedEventChip({
  badge,
  label,
}: {
  badge: PlayerRevealBadge;
  label: string;
}) {
  const Icon = badge.icon;
  return (
    <span
      className="lp-tv-pop"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "0.24em 0.62em",
        borderRadius: 10,
        fontSize: "clamp(10px, 1.28vh, 15px)",
        fontWeight: 900,
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        minWidth: 0,
        ...CHIP_TONES[badge.tone],
      }}
    >
      <Icon size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          minWidth: 0,
        }}
      >
        {label}
      </span>
    </span>
  );
}

function TeamScoreBar({
  sides,
  deltas,
}: {
  sides: readonly SideSummary[];
  deltas: Record<string, number>;
}) {
  const maxScore = Math.max(1, ...sides.map((side) => side.score));
  if (sides.length === 1) {
    const side = sides[0]!;
    const delta = deltas[side.id] ?? 0;
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            width: "100%",
            maxWidth: 620,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "center",
              gap: 7,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(14px, 2.1vh, 23px)",
                fontWeight: 900,
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {side.name}
            </span>
            <span
              style={{
                fontSize: "clamp(18px, 2.8vh, 32px)",
                fontWeight: 900,
                lineHeight: 1,
                color: STAGE.ochre,
                flexShrink: 0,
                ...TABULAR,
              }}
            >
              {side.score}
            </span>
            {delta > 0 ? (
              <span
                className="lp-tv-pop"
                style={{
                  fontSize: "clamp(11px, 1.5vh, 17px)",
                  fontWeight: 900,
                  color: SAGE_TEXT,
                  flexShrink: 0,
                  ...TABULAR,
                }}
              >
                +{delta}
              </span>
            ) : null}
          </div>
          <div
            style={{
              height: "clamp(7px, 1.15vh, 12px)",
              borderRadius: 999,
              background: "rgba(247, 241, 232, 0.1)",
              border: `1px solid ${STAGE.border}`,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.round((Math.max(0, side.score) / maxScore) * 100)}%`,
                height: "100%",
                borderRadius: 999,
                background: side.color.hex,
                transition: "width 320ms ease",
              }}
            />
          </div>
        </div>
      </div>
    );
  }
  if (sides.length === 2) {
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
          alignItems: "center",
          gap: "clamp(8px, 1vw, 14px)",
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        {sides.map((side, sideIdx) => {
          const delta = deltas[side.id] ?? 0;
          const isRight = sideIdx === 1;
          return (
            <div
              key={side.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                minWidth: 0,
                order: isRight ? 3 : 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: isRight ? "flex-end" : "flex-start",
                  gap: 7,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(14px, 2.1vh, 23px)",
                    fontWeight: 900,
                    color: STAGE.text,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    minWidth: 0,
                  }}
                >
                  {side.name}
                </span>
                <span
                  style={{
                    fontSize: "clamp(18px, 2.8vh, 32px)",
                    fontWeight: 900,
                    lineHeight: 1,
                    color: STAGE.ochre,
                    flexShrink: 0,
                    ...TABULAR,
                  }}
                >
                  {side.score}
                </span>
                {delta > 0 ? (
                  <span
                    className="lp-tv-pop"
                    style={{
                      fontSize: "clamp(11px, 1.5vh, 17px)",
                      fontWeight: 900,
                      color: SAGE_TEXT,
                      flexShrink: 0,
                      ...TABULAR,
                    }}
                  >
                    +{delta}
                  </span>
                ) : null}
              </div>
              <div
                style={{
                  height: "clamp(7px, 1.15vh, 12px)",
                  borderRadius: 999,
                  background: "rgba(247, 241, 232, 0.1)",
                  border: `1px solid ${STAGE.border}`,
                  overflow: "hidden",
                  display: "flex",
                  justifyContent: isRight ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    width: `${Math.round((Math.max(0, side.score) / maxScore) * 100)}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: side.color.hex,
                    transition: "width 320ms ease",
                  }}
                />
              </div>
            </div>
          );
        })}
        <span
          style={{
            order: 2,
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(14px, 2.1vh, 23px)",
            fontWeight: 900,
            color: STAGE.muted,
            flexShrink: 0,
          }}
        >
          VS
        </span>
      </div>
    );
  }

  const compact = sides.length >= 4;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${sides.length === 3 ? 3 : 2}, minmax(0, 1fr))`,
        gap: compact ? "clamp(5px, 0.6vw, 9px)" : "clamp(8px, 1vw, 14px)",
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      {sides.map((side) => {
        const delta = deltas[side.id] ?? 0;
        return (
          <div
            key={side.id}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: compact ? 3 : 4,
              padding: compact
                ? "clamp(4px, 0.6vh, 7px) clamp(6px, 0.6vw, 9px)"
                : "clamp(5px, 0.75vh, 9px) clamp(7px, 0.7vw, 11px)",
              borderRadius: 12,
              background: STAGE.cardAlt,
              border: `1px solid ${STAGE.border}`,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: compact ? 4 : 6,
                minWidth: 0,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: compact ? 9 : 11,
                  height: compact ? 9 : 11,
                  borderRadius: 3,
                  background: side.color.hex,
                  flexShrink: 0,
                  alignSelf: "center",
                }}
              />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontFamily: FONT_DISPLAY,
                  fontSize: compact
                    ? "clamp(10px, 1.35vh, 15px)"
                    : "clamp(11px, 1.5vh, 18px)",
                  fontWeight: 900,
                  color: STAGE.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {side.name}
              </span>
              <span
                style={{
                  fontSize: compact
                    ? "clamp(14px, 2vh, 22px)"
                    : "clamp(16px, 2.3vh, 26px)",
                  fontWeight: 900,
                  lineHeight: 1,
                  color: STAGE.ochre,
                  flexShrink: 0,
                  ...TABULAR,
                }}
              >
                {side.score}
              </span>
              {delta > 0 ? (
                <span
                  className="lp-tv-pop"
                  style={{
                    fontSize: compact
                      ? "clamp(9px, 1.15vh, 13px)"
                      : "clamp(10px, 1.35vh, 15px)",
                    fontWeight: 900,
                    color: SAGE_TEXT,
                    flexShrink: 0,
                    ...TABULAR,
                  }}
                >
                  +{delta}
                </span>
              ) : null}
            </div>
            <div
              style={{
                height: compact ? "clamp(5px, 0.8vh, 8px)" : "clamp(6px, 1vh, 10px)",
                borderRadius: 999,
                background: "rgba(247, 241, 232, 0.1)",
                border: `1px solid ${STAGE.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.round((Math.max(0, side.score) / maxScore) * 100)}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: side.color.hex,
                  transition: "width 320ms ease",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RevealNode({
  player,
  point,
  badge,
  highlight,
  big,
  compact,
  squadColor,
}: {
  player: LastPeekPlayerPublic;
  point: ArenaPoint;
  badge: PlayerRevealBadge | null;
  highlight: LastPeekHighlight;
  big: boolean;
  compact?: boolean;
  squadColor?: string;
}) {
  const focused =
    highlight.focusParticipantId === player.id || highlight.involvedIds.includes(player.id);
  const isEscape = badge?.tone === "sage";
  const BadgeIcon = badge?.icon ?? null;
  const borderColor =
    highlight.focusParticipantId === player.id
      ? STAGE.ochre
      : badge?.tone === "ochre"
        ? STAGE.ochre
        : badge?.tone === "sage"
          ? STAGE.sage
          : badge?.tone === "coral"
            ? STAGE.terracotta
            : badge?.tone === "cobalt"
              ? STAGE.cobalt
              : STAGE.border;

  return (
    <div
      style={{
        position: "absolute",
        left: `${(point.x / ARENA_W) * 100}%`,
        top: `${(point.y / ARENA_H) * 100}%`,
        transform: "translate(-50%, -50%)",
        width: big
          ? "clamp(150px, 15vw, 200px)"
          : compact
            ? "clamp(92px, 9vw, 122px)"
            : "clamp(104px, 10.6vw, 148px)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: compact ? 2 : 4,
        padding: big
          ? "10px 12px"
          : compact
            ? "4px 6px"
            : "6px 8px",
        borderRadius: compact ? 13 : 16,
        background: "rgba(38, 32, 28, 0.92)",
        border: `2px solid ${focused ? borderColor : STAGE.border}`,
        borderTop: squadColor ? `4px solid ${squadColor}` : undefined,
        boxShadow: isEscape
          ? "0 0 0 2px rgba(87, 174, 142, 0.55), 0 0 24px rgba(87, 174, 142, 0.45)"
          : focused
            ? `0 0 22px ${highlight.focusParticipantId === player.id ? "rgba(255, 196, 74, 0.5)" : "rgba(87, 174, 142, 0.28)"}`
            : "0 8px 20px rgba(0, 0, 0, 0.35)",
        opacity: player.connected ? 1 : 0.7,
        boxSizing: "border-box",
        zIndex: 2,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: big ? 8 : compact ? 4 : 5,
          minWidth: 0,
          width: "100%",
        }}
      >
        <StageAvatar
          color={player.avatarColor}
          icon={player.avatarIcon}
          size={big ? 46 : compact ? 22 : 28}
          ringColor={badge ? borderColor : undefined}
        />
        <div style={{ minWidth: 0, flex: 1, textAlign: "left" }}>
          <div
            style={{
              fontSize: big
                ? "clamp(14px, 2vh, 21px)"
                : compact
                  ? "clamp(9px, 1.15vh, 13px)"
                  : "clamp(10px, 1.35vh, 15px)",
              fontWeight: 900,
              color: STAGE.text,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              lineHeight: 1.1,
            }}
          >
            {player.nickname}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 5,
              ...TABULAR,
            }}
          >
            <span
              style={{
                fontSize: big
                  ? "clamp(22px, 3.6vh, 38px)"
                  : compact
                    ? "clamp(12px, 1.65vh, 18px)"
                    : "clamp(14px, 2vh, 22px)",
                fontWeight: 900,
                lineHeight: 1,
                color: STAGE.ochre,
              }}
            >
              {player.score}
            </span>
            {badge && badge.delta > 0 ? (
              <span
                style={{
                  fontSize: big ? "clamp(12px, 1.6vh, 18px)" : "clamp(9px, 1.2vh, 13px)",
                  fontWeight: 900,
                  color: SAGE_TEXT,
                }}
              >
                +{badge.delta}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      {badge ? (
        <span
          className="lp-tv-pop"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
            padding: "0.15em 0.55em",
            borderRadius: 999,
            fontSize: big
              ? "clamp(10px, 1.25vh, 14px)"
              : compact
                ? "clamp(7.5px, 0.98vh, 11px)"
                : "clamp(8px, 1.08vh, 12px)",
            fontWeight: 900,
            letterSpacing: "0.02em",
            lineHeight: 1.25,
            whiteSpace: "nowrap",
            maxWidth: "100%",
            overflow: "hidden",
            ...CHIP_TONES[badge.tone],
          }}
        >
          {BadgeIcon ? (
            <BadgeIcon size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
          ) : null}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{badge.label}</span>
        </span>
      ) : null}
    </div>
  );
}

function RevealPhase({
  view,
  resolution,
}: {
  view: LastPeekView;
  resolution: LastPeekExchangeResolution | null;
}) {
  const sides = useMemo(() => buildTeamSides(view), [view]);
  const highlight: LastPeekHighlight =
    resolution?.highlight ?? {
      kind: "standoff",
      headline: "Simultaneous Fire!",
      subline: "Exchange results are coming through.",
      focusParticipantId: null,
      involvedIds: [],
    };
  const meta = HIGHLIGHT_META[highlight.kind] ?? HIGHLIGHT_META.standoff;
  const HighlightIcon = meta.icon;

  const layout: RevealLayout =
    view.formatLabel === "Squad Battle" && sides
      ? "squad"
      : view.formatLabel === "1v1 Duel"
        ? "duel"
        : "ffa";

  const positions = useMemo(
    () => buildArenaPositions(view.players, layout, sides),
    [view.players, layout, sides],
  );

  const badges = useMemo(() => {
    const map = new Map<string, PlayerRevealBadge | null>();
    if (!resolution) return map;
    view.players.forEach((player) => {
      map.set(player.id, resolvePlayerBadge(player, resolution));
    });
    return map;
  }, [view.players, resolution]);

  const feedEvents = useMemo(() => {
    if (!resolution) return [];
    const entries: Array<{ id: string; label: string; badge: PlayerRevealBadge }> = [];
    resolution.shots.forEach((shot, idx) => {
      if (shot.hit) {
        const badge: PlayerRevealBadge = shot.overcharged
          ? { label: "+4 OVERCHARGE", tone: "ochre", delta: shot.pointsAwarded, icon: Zap }
          : {
              label: `+${shot.pointsAwarded} HIT${shot.streakBonus > 0 ? ` · +${shot.streakBonus} STREAK` : ""}`,
              tone: "ochre",
              delta: shot.pointsAwarded + shot.streakBonus,
              icon: Crosshair,
            };
        entries.push({
          id: `shot-${idx}`,
          label: `${shot.attackerName} → ${shot.targetName}`,
          badge,
        });
      } else {
        entries.push({
          id: `shot-${idx}`,
          label: `${shot.attackerName} → ${shot.targetName}`,
          badge: {
            label: shot.mutualCrossfire ? "CROSSFIRE MISS" : "MISS",
            tone: shot.mutualCrossfire ? "ochre" : "neutral",
            delta: 0,
            icon: shot.mutualCrossfire ? Swords : XCircle,
          },
        });
      }
    });
    resolution.escapes.forEach((escape: LastPeekEscapeOutcome, idx) => {
      let badge: PlayerRevealBadge;
      if (escape.cleanEscape) {
        badge = { label: "+2 ESCAPE", tone: "sage", delta: escape.bonusPoints, icon: ShieldCheck };
      } else if (escape.hotWindow && escape.bonusPoints > 0) {
        badge = { label: "+1 HOT", tone: "coral", delta: escape.bonusPoints, icon: Flame };
      } else {
        badge = { label: "DODGED!", tone: "cobalt", delta: escape.bonusPoints, icon: Wind };
      }
      entries.push({
        id: `escape-${idx}`,
        label: escape.nickname,
        badge,
      });
    });
    return entries;
  }, [resolution]);

  const standingsTop = useMemo(() => {
    const source =
      view.standings.length > 0
        ? view.standings
        : view.players.map((player, idx) => ({ ...player, rank: idx + 1 }));
    return [...source].sort((a, b) => a.rank - b.rank || b.score - a.score);
  }, [view.players, view.standings]);

  const visibleStandings = sides ? [] : standingsTop.slice(0, 4);
  const visibleFeed = feedEvents.slice(0, 10);
  const hiddenFeed = Math.max(0, feedEvents.length - visibleFeed.length);
  const scoreDeltas = resolution?.scoreDeltas ?? {};
  const teamDeltas = resolution?.teamScoreDeltas ?? {};
  const deltaStripPlayers = useMemo(() => {
    const list = [...view.players];
    list.sort((a, b) => {
      const da = scoreDeltas[a.id] ?? 0;
      const db = scoreDeltas[b.id] ?? 0;
      if (db !== da) return db - da;
      return b.score - a.score;
    });
    return list.slice(0, 7);
  }, [view.players, scoreDeltas]);
  const hiddenDeltas = Math.max(0, view.players.length - deltaStripPlayers.length);

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.1vh, 13px)",
      }}
    >
      {/* Centerpiece highlight banner */}
      <div
        key={`highlight-${resolution?.exchangeNumber ?? 0}-${highlight.kind}-${highlight.headline}`}
        className="lp-tv-pop"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(10px, 1.3vw, 20px)",
          padding: "clamp(8px, 1.25vh, 15px) clamp(12px, 1.5vw, 24px)",
          borderRadius: 20,
          background: meta.bg,
          border: `2px solid ${meta.border}`,
          boxShadow: meta.glow,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "clamp(46px, 8vh, 74px)",
            height: "clamp(46px, 8vh, 74px)",
            borderRadius: 18,
            background: "rgba(18, 14, 12, 0.36)",
            border: `1.5px solid ${meta.border}`,
            color: meta.ink,
            flexShrink: 0,
          }}
        >
          <HighlightIcon size={36} aria-hidden="true" />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: "clamp(10px, 1.3vh, 15px)",
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: meta.ink,
              whiteSpace: "nowrap",
            }}
          >
            <Swords size={14} aria-hidden="true" />
            Exchange {resolution?.exchangeNumber ?? view.exchangeNumber} · Simultaneous fire!
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(22px, 4.4vh, 50px)",
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: meta.ink,
              textShadow: "0 3px 18px rgba(0, 0, 0, 0.45)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {highlight.headline}
          </div>
          <div
            style={{
              fontSize: "clamp(11px, 1.55vh, 19px)",
              fontWeight: 800,
              color: STAGE.text,
              opacity: 0.92,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {highlight.subline}
          </div>
        </div>
        <span
          style={{
            display: "inline-flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 2,
            flexShrink: 0,
            textAlign: "right",
          }}
        >
          <span
            style={{
              fontSize: "clamp(9px, 1.15vh, 13px)",
              fontWeight: 900,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: meta.ink,
              opacity: 0.85,
              whiteSpace: "nowrap",
            }}
          >
            {view.phase === "podium" ? "Final exchange" : "Fire!"}
          </span>
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(18px, 2.9vh, 34px)",
              fontWeight: 900,
              lineHeight: 1,
              color: STAGE.text,
              whiteSpace: "nowrap",
              ...TABULAR,
            }}
          >
            {view.exchangeNumber} / {view.totalExchanges}
          </span>
        </span>
      </div>

      {/* Arena + live feed */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(280px, 0.4fr)",
          gap: "clamp(10px, 1.2vw, 18px)",
          alignItems: "stretch",
        }}
      >
        {/* Left: scoreboard + shot-arc arena + score delta strip */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "clamp(5px, 0.75vh, 9px)",
            padding: "clamp(8px, 1.1vh, 13px) clamp(10px, 1.1vw, 16px)",
            borderRadius: 20,
            background: STAGE.card,
            border: `${BORDER_W} solid ${STAGE.border}`,
            minWidth: 0,
            minHeight: 0,
            boxSizing: "border-box",
          }}
        >
          {/* Live top scoreboard bar */}
          {sides ? (
            <TeamScoreBar sides={sides} deltas={teamDeltas} />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(6px, 0.8vw, 12px)",
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "clamp(10px, 1.3vh, 15px)",
                  fontWeight: 900,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: STAGE.ochre,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                <TrendingUp size={15} aria-hidden="true" /> Top
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  minWidth: 0,
                  flex: 1,
                  overflow: "hidden",
                }}
              >
                {visibleStandings.map((player, idx) => {
                  const delta = scoreDeltas[player.id] ?? 0;
                  return (
                    <span
                      key={player.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "0.2em 0.6em 0.2em 0.3em",
                        borderRadius: 999,
                        background: idx === 0 ? TINT.ochreBg : TINT.neutralBg,
                        border: `1px solid ${idx === 0 ? TINT.ochreBorder : STAGE.border}`,
                        fontSize: "clamp(10px, 1.35vh, 16px)",
                        fontWeight: 900,
                        color: STAGE.text,
                        whiteSpace: "nowrap",
                        minWidth: 0,
                        flexShrink: 1,
                      }}
                    >
                      <StageAvatar
                        color={player.avatarColor}
                        icon={player.avatarIcon}
                        size={22}
                      />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: "11ch",
                        }}
                      >
                        {player.nickname}
                      </span>
                      <span style={{ color: STAGE.ochre, ...TABULAR }}>{player.score}</span>
                      {delta > 0 ? (
                        <span style={{ color: SAGE_TEXT, ...TABULAR }}>+{delta}</span>
                      ) : null}
                    </span>
                  );
                })}
              </div>
              <span
                style={{
                  fontSize: "clamp(10px, 1.25vh, 14px)",
                  fontWeight: 800,
                  color: STAGE.muted,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  ...TABULAR,
                }}
              >
                {view.formatLabel}
              </span>
            </div>
          )}

          {/* Shot-arc arena */}
          <div
            role="img"
            aria-label={`Shot arc arena for exchange ${resolution?.exchangeNumber ?? view.exchangeNumber}`}
            style={{
              position: "relative",
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              borderRadius: 16,
              background:
                "radial-gradient(circle at 50% 46%, rgba(224, 90, 58, 0.12), transparent 62%), rgba(12, 10, 8, 0.34)",
              border: `1px solid ${STAGE.border}`,
              overflow: "hidden",
            }}
          >
            {resolution ? <ShotArcSvg resolution={resolution} positions={positions} /> : null}

            {layout === "duel" ? (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  transform: "translate(-50%, -50%)",
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(40px, 9vh, 96px)",
                  fontWeight: 900,
                  color: "rgba(247, 241, 232, 0.08)",
                  letterSpacing: "-0.04em",
                  pointerEvents: "none",
                }}
              >
                VS
              </span>
            ) : null}

            {resolution
              ? resolution.shots.map((shot, idx) => {
                  if (!shot.hit) return null;
                  const targetPoint = positions.get(shot.targetId);
                  if (!targetPoint) return null;
                  return (
                    <ImpactBurst
                      key={`burst-${idx}`}
                      point={targetPoint}
                      shot={shot}
                    />
                  );
                })
              : null}

            {view.players.map((player) => {
              const point = positions.get(player.id);
              if (!point) return null;
              const squadColor =
                layout === "squad" && sides && sides.length > 2
                  ? sides.find((side) =>
                      side.players.some((entry) => entry.id === player.id),
                    )?.color.hex
                  : undefined;
              return (
                <RevealNode
                  key={player.id}
                  player={player}
                  point={point}
                  badge={badges.get(player.id) ?? null}
                  highlight={highlight}
                  big={layout === "duel"}
                  compact={layout === "squad" && (sides?.length ?? 0) > 2}
                  squadColor={squadColor}
                />
              );
            })}

            {view.players.length === 0 ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "clamp(13px, 1.7vh, 20px)",
                  fontWeight: 800,
                  color: STAGE.muted,
                }}
              >
                Waiting for shot data…
              </div>
            ) : null}
          </div>

          {/* Score delta strip */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexShrink: 0,
              minWidth: 0,
              overflow: "hidden",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                flexShrink: 0,
                fontSize: "clamp(9px, 1.15vh, 13px)",
                fontWeight: 900,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: STAGE.muted,
                whiteSpace: "nowrap",
              }}
            >
              <Sparkles size={13} aria-hidden="true" /> Deltas
            </span>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.max(1, deltaStripPlayers.length)}, minmax(0, 1fr))`,
                gap: 5,
                flex: 1,
                minWidth: 0,
              }}
            >
              {deltaStripPlayers.map((player) => {
                const badge = badges.get(player.id) ?? null;
                const delta = scoreDeltas[player.id] ?? 0;
                return (
                  <span
                    key={player.id}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                      padding: "0.22em 0.5em",
                      borderRadius: 10,
                      background: badge ? CHIP_TONES[badge.tone].background : TINT.neutralBg,
                      border: badge ? CHIP_TONES[badge.tone].border : `1px solid ${STAGE.border}`,
                      color: badge ? CHIP_TONES[badge.tone].color : STAGE.muted,
                      fontSize: "clamp(9px, 1.2vh, 14px)",
                      fontWeight: 900,
                      whiteSpace: "nowrap",
                      minWidth: 0,
                      overflow: "hidden",
                      ...TABULAR,
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        minWidth: 0,
                      }}
                    >
                      {player.nickname}
                    </span>
                    {delta > 0 ? <span>+{delta}</span> : <span style={{ opacity: 0.7 }}>0</span>}
                  </span>
                );
              })}
            </div>
            {hiddenDeltas > 0 ? (
              <span
                style={{
                  fontSize: "clamp(9px, 1.15vh, 13px)",
                  fontWeight: 900,
                  color: STAGE.muted,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  ...TABULAR,
                }}
              >
                +{hiddenDeltas}
              </span>
            ) : null}
          </div>
        </div>

        {/* Right: live action feed + updated standings */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "clamp(6px, 0.9vh, 11px)",
            minWidth: 0,
            minHeight: 0,
          }}
        >
          <FeltCard style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            <SectionTitle
              icon={Activity}
              title="Live Action"
              right={
                <StageChip tone="coral" style={{ fontSize: "clamp(9px, 1.15vh, 13px)" }}>
                  <span style={TABULAR}>{feedEvents.length}</span> events
                </StageChip>
              }
            />
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                gap: 5,
                overflow: "hidden",
              }}
            >
              {visibleFeed.length > 0 ? (
                visibleFeed.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      minWidth: 0,
                      padding: "2px 0",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: "clamp(10px, 1.3vh, 15px)",
                        fontWeight: 800,
                        color: STAGE.text,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <ArrowRight size={12} aria-hidden="true" style={{ flexShrink: 0, opacity: 0.6 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                        {entry.label}
                      </span>
                    </span>
                    <FeedEventChip badge={entry.badge} label={entry.badge.label} />
                  </div>
                ))
              ) : (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "clamp(11px, 1.4vh, 16px)",
                    fontWeight: 800,
                    color: STAGE.muted,
                    textAlign: "center",
                  }}
                >
                  No shots fired this exchange.
                </div>
              )}
              {hiddenFeed > 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    fontSize: "clamp(9px, 1.15vh, 13px)",
                    fontWeight: 900,
                    color: STAGE.muted,
                    letterSpacing: "0.06em",
                    ...TABULAR,
                  }}
                >
                  +{hiddenFeed} more results
                </div>
              ) : null}
            </div>
          </FeltCard>

          {/* Updated standings / team scoreboard */}
          <FeltCard style={{ flexShrink: 0 }}>
            <SectionTitle
              icon={sides ? Trophy : Medal}
              title={sides ? "Team Scoreboard" : "Updated Standings"}
              right={
                <StageChip tone="ochre" style={{ fontSize: "clamp(9px, 1.15vh, 13px)" }}>
                  <span style={TABULAR}>
                    {sides
                      ? `${sides.length} ${sides.length === 1 ? "squad" : "squads"}`
                      : `Top ${visibleStandings.length}`}
                  </span>
                </StageChip>
              }
            />
            <div
              style={{
                display: sides && sides.length >= 4 ? "grid" : "flex",
                gridTemplateColumns:
                  sides && sides.length >= 4
                    ? "repeat(2, minmax(0, 1fr))"
                    : undefined,
                flexDirection: "column",
                gap: sides && sides.length >= 4 ? 3 : 4,
                minWidth: 0,
              }}
            >
              {sides ? (
                sides.map((side) => {
                  const delta = teamDeltas[side.id] ?? 0;
                  const compactSquadRow = sides.length >= 4;
                  return (
                    <div
                      key={side.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: compactSquadRow ? 5 : 8,
                        padding: compactSquadRow
                          ? "clamp(2px, 0.35vh, 4px) clamp(4px, 0.45vw, 7px)"
                          : "clamp(3px, 0.5vh, 6px) clamp(6px, 0.7vw, 10px)",
                        borderRadius: 11,
                        background: STAGE.cardAlt,
                        border: `1px solid ${STAGE.border}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: compactSquadRow ? 9 : 12,
                          height: compactSquadRow ? 9 : 12,
                          borderRadius: 4,
                          background: side.color.hex,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: compactSquadRow
                            ? "clamp(10px, 1.25vh, 14px)"
                            : "clamp(11px, 1.5vh, 17px)",
                          fontWeight: 900,
                          color: STAGE.text,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {side.name}
                      </span>
                      {delta > 0 ? (
                        <span
                          style={{
                            fontSize: compactSquadRow
                              ? "clamp(9px, 1.15vh, 12px)"
                              : "clamp(10px, 1.35vh, 15px)",
                            fontWeight: 900,
                            color: SAGE_TEXT,
                            flexShrink: 0,
                            ...TABULAR,
                          }}
                        >
                          +{delta}
                        </span>
                      ) : null}
                      <span
                        style={{
                          fontSize: compactSquadRow
                            ? "clamp(12px, 1.7vh, 18px)"
                            : "clamp(15px, 2.1vh, 24px)",
                          fontWeight: 900,
                          lineHeight: 1,
                          color: STAGE.ochre,
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {side.score}
                      </span>
                    </div>
                  );
                })
              ) : (
                visibleStandings.map((player, idx) => {
                  const delta = scoreDeltas[player.id] ?? 0;
                  return (
                    <div
                      key={player.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        padding: "clamp(2px, 0.4vh, 5px) clamp(5px, 0.6vw, 8px)",
                        borderRadius: 11,
                        background: idx === 0 ? TINT.ochreBg : STAGE.cardAlt,
                        border: `1px solid ${idx === 0 ? TINT.ochreBorder : STAGE.border}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          width: "1.4em",
                          flexShrink: 0,
                          textAlign: "center",
                          fontSize: "clamp(11px, 1.45vh, 16px)",
                          fontWeight: 900,
                          color: idx === 0 ? STAGE.ochre : STAGE.muted,
                          ...TABULAR,
                        }}
                      >
                        {player.rank || idx + 1}
                      </span>
                      <StageAvatar
                        color={player.avatarColor}
                        icon={player.avatarIcon}
                        size={26}
                      />
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: "clamp(11px, 1.5vh, 18px)",
                          fontWeight: 900,
                          color: STAGE.text,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {player.nickname}
                      </span>
                      {delta > 0 ? (
                        <span
                          style={{
                            fontSize: "clamp(10px, 1.3vh, 15px)",
                            fontWeight: 900,
                            color: SAGE_TEXT,
                            flexShrink: 0,
                            ...TABULAR,
                          }}
                        >
                          +{delta}
                        </span>
                      ) : null}
                      <span
                        style={{
                          fontSize: "clamp(15px, 2.1vh, 24px)",
                          fontWeight: 900,
                          lineHeight: 1,
                          color: STAGE.ochre,
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {player.score}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </FeltCard>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Podium phase                                                               */
/* -------------------------------------------------------------------------- */

function awardIcon(award: LastPeekAward): LucideIcon {
  const key = `${award.id} ${award.title}`.toLowerCase();
  if (key.includes("deadeye") || key.includes("sniper") || key.includes("shot")) return Target;
  if (key.includes("ghost") || key.includes("escape") || key.includes("elusive")) return Wind;
  if (key.includes("daredevil") || key.includes("hot") || key.includes("risk")) return Flame;
  if (key.includes("clutch") || key.includes("overcharge")) return Zap;
  return Award;
}

function PodiumPhase({ view }: { view: LastPeekView }) {
  const sides = useMemo(() => buildTeamSides(view), [view]);
  const standings = useMemo(() => {
    const source =
      view.standings.length > 0
        ? view.standings
        : view.players.map((player, idx) => ({ ...player, rank: idx + 1 }));
    return [...source].sort(
      (a, b) => a.rank - b.rank || b.score - a.score || a.nickname.localeCompare(b.nickname),
    );
  }, [view.players, view.standings]);
  const topScore = Math.max(
    0,
    ...standings.map((player) => player.score),
    ...view.teamStandings.map((team) => team.score),
  );
  const scoreless = topScore <= 0;
  const leaders = scoreless ? [] : standings.filter((player) => player.rank === 1);
  const spotlightLeaders = !scoreless && leaders.length > 0 ? leaders : [];
  const winner = spotlightLeaders[0] ?? null;
  const sortedSides = sides ? [...sides].sort((a, b) => b.score - a.score) : null;
  const topSideScore = sortedSides ? Math.max(...sortedSides.map((side) => side.score)) : 0;
  const sideLeaders = new Set(
    sortedSides && !scoreless && topSideScore > 0
      ? sortedSides.filter((side) => side.score === topSideScore).map((side) => side.id)
      : [],
  );
  const playerCount = standings.length;

  return (
    <div
      className="lp-tv-pop"
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vh, 14px)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <Trophy size={36} color={STAGE.ochre} aria-hidden="true" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "clamp(10px, 1.25vh, 15px)",
                fontWeight: 900,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: STAGE.ochre,
                whiteSpace: "nowrap",
              }}
            >
              Final shootout standings
            </div>
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(22px, 3.8vh, 42px)",
                fontWeight: 900,
                lineHeight: 1.04,
                letterSpacing: "-0.02em",
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {scoreless
                ? "No Points Scored"
                : sides
                  ? sides.length === 2
                    ? `${sides[0]!.name} vs ${sides[1]!.name}`
                    : sides.length === 1
                      ? sides[0]!.name
                      : `${sides.length}-Squad Battle`
                  : leaders.length > 1
                    ? `${leaders.map((leader) => leader.nickname).join(" & ")} Share The Arena!`
                    : winner
                      ? `${winner.nickname} Takes The Arena!`
                      : "Match Complete"}
            </div>
          </div>
        </div>
        <StageChip tone="ochre">
          <ListChecks size={15} aria-hidden="true" />
          <span style={TABULAR}>
            {view.totalExchanges} exchanges · {view.formatLabel}
          </span>
        </StageChip>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: sides ? "minmax(0, 1fr)" : "minmax(0, 1.15fr) minmax(0, 0.85fr)",
          gap: "clamp(10px, 1.3vw, 18px)",
          alignItems: "stretch",
        }}
      >
        {sides ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                sides.length === 1
                  ? "minmax(0, 1fr)"
                  : sides.length === 3
                    ? "repeat(3, minmax(0, 1fr))"
                    : "repeat(2, minmax(0, 1fr))",
              gridTemplateRows:
                sides.length === 4
                  ? "repeat(2, minmax(0, 1fr))"
                  : "minmax(0, 1fr)",
              justifyItems: sides.length === 1 ? "center" : undefined,
              alignItems: "stretch",
              gap:
                sides.length >= 4
                  ? "clamp(6px, 0.8vw, 10px)"
                  : "clamp(10px, 1.3vw, 18px)",
              minHeight: 0,
              overflow: "hidden",
            }}
          >
            {sortedSides?.map((side) => {
              const compact = sides.length >= 4;
              return (
                <div
                  key={side.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: compact ? 5 : 8,
                    padding: compact
                      ? "clamp(7px, 0.9vh, 11px) clamp(8px, 0.8vw, 12px)"
                      : "clamp(10px, 1.4vh, 16px) clamp(12px, 1.3vw, 18px)",
                    borderRadius: compact ? 16 : 20,
                    background: STAGE.card,
                    border: `${BORDER_W} solid ${sideLeaders.has(side.id) ? STAGE.ochre : STAGE.border}`,
                    borderTop: `${compact ? 4 : 5}px solid ${side.color.hex}`,
                    width: sides.length === 1 ? "100%" : undefined,
                    maxWidth: sides.length === 1 ? 760 : undefined,
                    minWidth: 0,
                    minHeight: 0,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: compact ? 7 : 10,
                      minWidth: 0,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: compact ? 14 : 18,
                        height: compact ? 14 : 18,
                        borderRadius: compact ? 5 : 6,
                        background: side.color.hex,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontFamily: FONT_DISPLAY,
                        fontSize: compact
                          ? "clamp(15px, 2.2vh, 24px)"
                          : "clamp(20px, 3vh, 34px)",
                        fontWeight: 900,
                        color: STAGE.text,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {side.name}
                    </span>
                    {sideLeaders.has(side.id) ? (
                      <Crown
                        size={compact ? 20 : 26}
                        color={STAGE.ochre}
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                      />
                    ) : null}
                    <span
                      style={{
                        fontSize: compact
                          ? "clamp(20px, 3.2vh, 34px)"
                          : "clamp(26px, 4.4vh, 48px)",
                        fontWeight: 900,
                        lineHeight: 1,
                        color: sideLeaders.has(side.id) ? STAGE.ochre : STAGE.text,
                        flexShrink: 0,
                        ...TABULAR,
                      }}
                    >
                      {side.score}
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: compact ? 6 : 10,
                      fontSize: compact
                        ? "clamp(9px, 1.15vh, 13px)"
                        : "clamp(11px, 1.4vh, 16px)",
                      fontWeight: 800,
                      color: STAGE.muted,
                      ...TABULAR,
                    }}
                  >
                    <span>{side.players.length} operatives</span>
                    <span>· {side.hits} hits</span>
                    <span>· {side.dodges} dodges</span>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      minHeight: 0,
                      display: "grid",
                      gridTemplateColumns: compact
                        ? "repeat(auto-fit, minmax(112px, 1fr))"
                        : "repeat(auto-fit, minmax(140px, 1fr))",
                      gap: compact ? 4 : 5,
                      alignContent: "start",
                      overflow: "hidden",
                    }}
                  >
                    {side.players.map((player) => {
                      const delta = view.lastResolution?.scoreDeltas[player.id] ?? 0;
                      return (
                        <div
                          key={player.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: compact ? 5 : 6,
                            padding: compact ? "3px 6px" : "4px 7px",
                            borderRadius: 12,
                            background: STAGE.cardAlt,
                            border: `1px solid ${STAGE.border}`,
                            minWidth: 0,
                          }}
                        >
                          <StageAvatar
                            color={player.avatarColor}
                            icon={player.avatarIcon}
                            size={compact ? 22 : 28}
                          />
                          <span
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: compact
                                ? "clamp(10px, 1.3vh, 15px)"
                                : "clamp(11px, 1.5vh, 17px)",
                              fontWeight: 800,
                              color: STAGE.text,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {player.nickname}
                          </span>
                          {delta > 0 ? (
                            <span
                              style={{
                                fontSize: compact
                                  ? "clamp(8px, 1.05vh, 12px)"
                                  : "clamp(9px, 1.2vh, 13px)",
                                fontWeight: 900,
                                color: SAGE_TEXT,
                                ...TABULAR,
                              }}
                            >
                              +{delta}
                            </span>
                          ) : null}
                          <span
                            style={{
                              fontSize: compact
                                ? "clamp(12px, 1.6vh, 18px)"
                                : "clamp(13px, 1.8vh, 20px)",
                              fontWeight: 900,
                              color: scoreless ? STAGE.muted : STAGE.ochre,
                              flexShrink: 0,
                              ...TABULAR,
                            }}
                          >
                            {player.score}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            {/* Final standings list */}
            <FeltCard style={{ minHeight: 0, overflow: "hidden" }}>
              <SectionTitle
                icon={Medal}
                title="Final Standings"
                right={
                  <StageChip tone="neutral">
                    <span style={TABULAR}>
                      {playerCount} {playerCount === 1 ? "operative" : "operatives"}
                    </span>
                  </StageChip>
                }
              />
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "clamp(4px, 0.7vh, 9px)",
                  overflow: "hidden",
                }}
              >
                {standings.slice(0, 8).map((player, idx) => {
                  const rank = scoreless ? idx + 1 : player.rank || idx + 1;
                  const isGold = !scoreless && rank === 1;
                  const isPodium = !scoreless && rank <= 3;
                  const rankColor = isGold
                    ? STAGE.ochre
                    : !scoreless && rank === 2
                      ? "#C9C4BB"
                      : !scoreless && rank === 3
                        ? "#D89A6A"
                        : STAGE.muted;
                  return (
                    <div
                      key={player.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "clamp(6px, 0.7vw, 11px)",
                        padding: "clamp(5px, 0.8vh, 10px) clamp(7px, 0.8vw, 12px)",
                        borderRadius: 14,
                        background: isGold ? TINT.ochreBg : STAGE.cardAlt,
                        border: `1px solid ${isGold ? TINT.ochreBorder : STAGE.border}`,
                        minWidth: 0,
                        flex: 1,
                        maxHeight: "clamp(54px, 10.5vh, 92px)",
                      }}
                    >
                      <span
                        style={{
                          width: "1.6em",
                          flexShrink: 0,
                          textAlign: "center",
                          fontSize: isPodium
                            ? "clamp(17px, 2.5vh, 28px)"
                            : "clamp(13px, 1.8vh, 20px)",
                          fontWeight: 900,
                          color: rankColor,
                          ...TABULAR,
                        }}
                      >
                        {rank}
                      </span>
                      <StageAvatar
                        color={player.avatarColor}
                        icon={player.avatarIcon}
                        size={42}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "clamp(14px, 2vh, 22px)",
                            fontWeight: 900,
                            color: STAGE.text,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {player.nickname}
                        </div>
                        <div
                          style={{
                            fontSize: "clamp(9px, 1.25vh, 15px)",
                            fontWeight: 800,
                            color: STAGE.muted,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            ...TABULAR,
                          }}
                        >
                          {player.hits} hits · {player.dodges} dodges · {player.hotSurvivals} hot
                          saves · best streak {player.bestStreak}
                        </div>
                      </div>
                      {isGold ? (
                        <Crown size={24} color={STAGE.ochre} aria-hidden="true" style={{ flexShrink: 0 }} />
                      ) : null}
                      <span
                        style={{
                          fontSize: "clamp(22px, 3.4vh, 38px)",
                          fontWeight: 900,
                          lineHeight: 1,
                          color: isGold ? STAGE.ochre : STAGE.text,
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {player.score}
                      </span>
                    </div>
                  );
                })}
              </div>
              {playerCount > 8 ? (
                <div
                  style={{
                    textAlign: "center",
                    fontSize: "clamp(10px, 1.25vh, 14px)",
                    fontWeight: 800,
                    color: STAGE.muted,
                    ...TABULAR,
                  }}
                >
                  +{playerCount - 8} more operatives
                </div>
              ) : null}
            </FeltCard>

            {/* Winner spotlight */}
            <FeltCard
              style={{
                background: scoreless
                  ? STAGE.cardAlt
                  : "linear-gradient(150deg, rgba(231, 180, 78, 0.18), rgba(224, 90, 58, 0.1))",
                border: `2px solid ${scoreless ? STAGE.border : TINT.ochreBorder}`,
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                gap: 8,
              }}
            >
              {scoreless ? (
                <>
                  <div
                    style={{
                      fontSize: "clamp(10px, 1.3vh, 15px)",
                      fontWeight: 900,
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      color: STAGE.muted,
                    }}
                  >
                    No Points Scored
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_DISPLAY,
                      fontSize: "clamp(20px, 3vh, 34px)",
                      fontWeight: 900,
                      lineHeight: 1.08,
                      color: STAGE.text,
                    }}
                  >
                    Nobody found the mark
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(11px, 1.4vh, 16px)",
                      fontWeight: 800,
                      color: STAGE.muted,
                    }}
                  >
                    Run it back with a rematch.
                  </div>
                </>
              ) : winner ? (
                <>
                  <Crown size={44} color={STAGE.ochre} aria-hidden="true" />
                  <div
                    style={{
                      fontSize: "clamp(10px, 1.3vh, 15px)",
                      fontWeight: 900,
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      color: STAGE.ochre,
                    }}
                  >
                    {leaders.length > 1 ? "Tied Champions" : "Arena Champion"}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 10,
                      flexWrap: "wrap",
                      maxWidth: "100%",
                    }}
                  >
                    {spotlightLeaders.map((leader) => (
                      <StageAvatar
                        key={leader.id}
                        color={leader.avatarColor}
                        icon={leader.avatarIcon}
                        size={spotlightLeaders.length > 1 ? 64 : 84}
                        ringColor={STAGE.ochre}
                      />
                    ))}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_DISPLAY,
                      fontSize: "clamp(24px, 4vh, 44px)",
                      fontWeight: 900,
                      lineHeight: 1.05,
                      color: STAGE.text,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      maxWidth: "100%",
                    }}
                  >
                    {spotlightLeaders.map((leader) => leader.nickname).join(" & ")}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_DISPLAY,
                      fontSize: "clamp(32px, 6vh, 64px)",
                      fontWeight: 900,
                      lineHeight: 1,
                      color: STAGE.ochre,
                      ...TABULAR,
                    }}
                  >
                    {winner.score}
                    <span
                      style={{
                        marginLeft: 6,
                        fontSize: "0.3em",
                        fontWeight: 900,
                        letterSpacing: "0.14em",
                        textTransform: "uppercase",
                        color: STAGE.muted,
                      }}
                    >
                      pts
                    </span>
                  </div>
                  {spotlightLeaders.length === 1 ? (
                    <div
                      style={{
                        fontSize: "clamp(11px, 1.4vh, 16px)",
                        fontWeight: 800,
                        color: STAGE.muted,
                        ...TABULAR,
                      }}
                    >
                      {winner.overchargeHits > 0
                        ? `${winner.overchargeHits} overcharge hit${winner.overchargeHits === 1 ? "" : "s"} · `
                        : ""}
                      best streak {winner.bestStreak}
                    </div>
                  ) : null}
                </>
              ) : (
                <div
                  style={{
                    fontSize: "clamp(14px, 1.8vh, 20px)",
                    fontWeight: 800,
                    color: STAGE.muted,
                  }}
                >
                  No operatives on the board.
                </div>
              )}
            </FeltCard>
          </>
        )}
      </div>

      {/* MVP Awards row */}
      {view.awards.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(view.awards.length, 4)}, minmax(0, 1fr))`,
            gap: "clamp(8px, 1vw, 14px)",
            flexShrink: 0,
          }}
        >
          {view.awards.slice(0, 4).map((award) => {
            const Icon = awardIcon(award);
            return (
              <div
                key={award.id}
                className="lp-tv-pop"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "clamp(7px, 0.8vw, 12px)",
                  padding: "clamp(7px, 1vh, 12px) clamp(9px, 1vw, 14px)",
                  borderRadius: 18,
                  background: STAGE.card,
                  border: `1px solid ${TINT.ochreBorder}`,
                  minWidth: 0,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "clamp(36px, 5.6vh, 50px)",
                    height: "clamp(36px, 5.6vh, 50px)",
                    borderRadius: 14,
                    background: TINT.ochreBg,
                    border: `1px solid ${TINT.ochreBorder}`,
                    color: STAGE.ochre,
                    flexShrink: 0,
                  }}
                >
                  <Icon size={24} aria-hidden="true" />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: "clamp(9px, 1.15vh, 13px)",
                      fontWeight: 900,
                      letterSpacing: "0.12em",
                      textTransform: "uppercase",
                      color: STAGE.ochre,
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {award.title}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_DISPLAY,
                      fontSize: "clamp(14px, 2vh, 23px)",
                      fontWeight: 900,
                      lineHeight: 1.1,
                      color: STAGE.text,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {award.nickname}
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(9px, 1.2vh, 14px)",
                      fontWeight: 800,
                      color: STAGE.muted,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      ...TABULAR,
                    }}
                  >
                    {award.stat}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Stage view                                                                 */
/* -------------------------------------------------------------------------- */

export function StageView({
  view,
  timers,
  serverNow,
}: GameStageProps<LastPeekView>) {
  useEffect(() => {
    ensureLastPeekTheme();
  }, []);

  const phaseActive = view.phase === "aiming" || view.phase === "reveal";
  const isAim = view.phase === "aiming";
  const timerId = isAim ? LASTPEEK_AIM_TIMER_ID : LASTPEEK_REVEAL_TIMER_ID;
  const fallbackSeconds = isAim ? view.config.aimSeconds : view.config.revealSeconds;
  const timer = usePeekTimer(timers, serverNow, timerId, fallbackSeconds, phaseActive);
  const paused = view.paused || (phaseActive && timer.paused);
  const urgent = phaseActive && !paused && timer.remainingMs <= 4000;

  return (
    <div
      className="lp-scope lp-stage"
      style={{
        height: "100%",
        maxHeight: "100%",
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.15vh, 13px)",
        padding: "clamp(8px, 1.35vh, 16px) clamp(12px, 1.8vw, 26px)",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 12% 0%, rgba(224, 90, 58, 0.24), transparent 46%), radial-gradient(circle at 88% 6%, rgba(231, 180, 78, 0.14), transparent 44%), radial-gradient(circle at 50% 110%, rgba(47, 93, 168, 0.2), transparent 50%), var(--g-felt, #1C1815)",
        color: STAGE.text,
        fontFamily: FONT_BODY,
        position: "relative",
      }}
    >
      <style>{STAGE_CSS}</style>

      <ArenaStrip
        view={view}
        timer={timer}
        paused={paused}
        urgent={urgent}
        phaseActive={phaseActive}
      />

      {view.phase === "briefing" ? <BriefingPhase view={view} /> : null}
      {view.phase === "aiming" ? (
        <AimingPhase view={view} timer={timer} paused={paused} />
      ) : null}
      {view.phase === "reveal" ? (
        <RevealPhase view={view} resolution={view.lastResolution} />
      ) : null}
      {view.phase === "podium" ? <PodiumPhase view={view} /> : null}

      {/* Paused veil for live phases */}
      {view.paused && phaseActive ? (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            background: "rgba(12, 10, 8, 0.28)",
          }}
        />
      ) : null}
    </div>
  );
}
