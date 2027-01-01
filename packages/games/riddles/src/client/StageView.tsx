import type { GameStageProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { getAvatarColor, getAvatarIcon } from "@raucous/shared";
import type { Difficulty } from "@raucous/shared";
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lightbulb,
  ListChecks,
  Medal,
  Pause,
  SkipForward,
  Swords,
  Timer,
  Trophy,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type {
  RiddlesOutcome,
  RiddlesParticipantSummary,
  RiddlesStageView,
  RiddlesTeamView,
} from "../shared/index.js";
import { JokerIcon } from "./JokerIcon.js";
import { ensureRiddlesStyles } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local visual tokens                                                        */
/* -------------------------------------------------------------------------- */

const STAGE = {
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
  plumDeep: "var(--g-plum, #8A3B6B)",
} as const;

const TINT = {
  neutralBg: "rgba(247, 241, 232, 0.07)",
  neutralStrongBg: "rgba(247, 241, 232, 0.12)",
  ochreBg: "rgba(231, 180, 78, 0.16)",
  ochreBorder: "rgba(231, 180, 78, 0.5)",
  terracottaBg: "rgba(224, 90, 58, 0.18)",
  terracottaBorder: "rgba(224, 90, 58, 0.54)",
  sageBg: "rgba(87, 174, 142, 0.16)",
  sageBorder: "rgba(87, 174, 142, 0.5)",
  cobaltBg: "rgba(123, 159, 224, 0.18)",
  cobaltBorder: "rgba(123, 159, 224, 0.5)",
  plumBg: "rgba(138, 59, 107, 0.3)",
  plumBorder: "rgba(194, 123, 164, 0.55)",
} as const;

const CORAL_TEXT = "#FFC4B3";
const SAGE_TEXT = "#A9EDD3";
const COBALT_TEXT = "#BFD4FF";

const FONT_BODY =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif)';
const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

const TABULAR: CSSProperties = { fontVariantNumeric: "tabular-nums" };

const STAGE_CSS = `
@keyframes rdlStageFloat {
  0%, 100% { transform: translateY(0) rotate(-3deg); }
  50% { transform: translateY(-8px) rotate(3deg); }
}
@keyframes rdlStagePop {
  0% { transform: scale(0.94); opacity: 0.45; }
  60% { transform: scale(1.025); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes rdlStagePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
.rdl-stage-float { animation: rdlStageFloat 3.2s ease-in-out infinite; }
.rdl-stage-pop { animation: rdlStagePop 0.36s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
.rdl-stage-pulse { animation: rdlStagePulse 0.9s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .rdl-stage-float, .rdl-stage-pop, .rdl-stage-pulse { animation: none !important; }
}
`;

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function formatSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}

function riddleFontSize(length: number): string {
  if (length > 230) return "clamp(19px, 3.3vh, 30px)";
  if (length > 170) return "clamp(21px, 3.9vh, 36px)";
  if (length > 110) return "clamp(24px, 4.6vh, 42px)";
  return "clamp(27px, 5.4vh, 52px)";
}

function answerFontSize(length: number): string {
  if (length > 44) return "clamp(24px, 4.2vh, 44px)";
  if (length > 26) return "clamp(28px, 5vh, 52px)";
  return "clamp(34px, 6vh, 64px)";
}

/** Picks readable foreground ink for an arbitrary squad hex color. */
function readableInk(hex: string | null | undefined): string {
  if (!hex) return "#FFFFFF";
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match || !match[1]) return "#FFFFFF";
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#1A1412" : "#FFFFFF";
}

function sortPlayers(
  players: readonly RiddlesParticipantSummary[],
): RiddlesParticipantSummary[] {
  return [...players].sort(
    (a, b) =>
      b.score - a.score ||
      b.solves - a.solves ||
      b.steals - a.steals ||
      b.bestStreak - a.bestStreak ||
      a.name.localeCompare(b.name),
  );
}

function sortTeams(teams: readonly RiddlesTeamView[]): RiddlesTeamView[] {
  return [...teams].sort(
    (a, b) =>
      b.score - a.score ||
      b.solves - a.solves ||
      b.steals - a.steals ||
      b.streak - a.streak ||
      a.index - b.index,
  );
}

/** Competition ranks for an ordered score list: equal scores share a rank. */
function tieRanks(scores: readonly number[]): number[] {
  const ranks: number[] = [];
  for (let i = 0; i < scores.length; i += 1) {
    const score = scores[i] ?? 0;
    const prevScore = i > 0 ? scores[i - 1] : undefined;
    ranks.push(prevScore === score ? (ranks[i - 1] ?? i + 1) : i + 1);
  }
  return ranks;
}

/** Joins the steal/turn queue into a compact, never-clipped "Up next" string. */
function buildUpNextText(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  const shown: string[] = [];
  let length = 0;
  for (const rawName of names) {
    if (shown.length >= 3) break;
    const name = rawName.length > 15 ? `${rawName.slice(0, 14)}…` : rawName;
    const addition = name.length + (shown.length > 0 ? 3 : 0);
    if (shown.length > 0 && length + addition > 25) break;
    shown.push(name);
    length += addition;
  }
  const remaining = names.length - shown.length;
  if (shown.length === 0) return null;
  return `${shown.join(" → ")}${remaining > 0 ? ` +${remaining}` : ""}`;
}

/* -------------------------------------------------------------------------- */
/* Chip / tone tokens                                                         */
/* -------------------------------------------------------------------------- */

type ChipTone = "neutral" | "plum" | "sage" | "coral" | "ochre" | "cobalt";

const CHIP_TONES: Record<ChipTone, CSSProperties> = {
  neutral: {
    background: TINT.neutralBg,
    color: STAGE.muted,
    border: `1px solid ${STAGE.border}`,
  },
  plum: {
    background: TINT.plumBg,
    color: STAGE.plum,
    border: `1px solid ${TINT.plumBorder}`,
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
    color: STAGE.ochre,
    border: `1px solid ${TINT.ochreBorder}`,
  },
  cobalt: {
    background: TINT.cobaltBg,
    color: COBALT_TEXT,
    border: `1px solid ${TINT.cobaltBorder}`,
  },
};

const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; tone: ChipTone }
> = {
  easy: { label: "Easy", tone: "sage" },
  medium: { label: "Medium", tone: "ochre" },
  hard: { label: "Hard", tone: "coral" },
};

const OUTCOME_META: Record<
  RiddlesOutcome,
  { headline: string; color: string; bg: string; border: string }
> = {
  solved: {
    headline: "CRACKED IT!",
    color: SAGE_TEXT,
    bg: TINT.sageBg,
    border: TINT.sageBorder,
  },
  stolen: {
    headline: "STOLEN!",
    color: STAGE.ochre,
    bg: TINT.terracottaBg,
    border: TINT.ochreBorder,
  },
  unsolved: {
    headline: "STUMPED BY THE JOKER!",
    color: STAGE.plum,
    bg: TINT.plumBg,
    border: TINT.plumBorder,
  },
  skipped: {
    headline: "SKIPPED",
    color: STAGE.muted,
    bg: TINT.neutralBg,
    border: STAGE.border,
  },
};

/* -------------------------------------------------------------------------- */
/* Presentational primitives                                                  */
/* -------------------------------------------------------------------------- */

function StageAvatar({
  color,
  icon,
  size,
}: {
  color: string;
  icon: string;
  size: number;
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
        border: `2px solid ${swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
        lineHeight: 1,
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
        gap: "0.42em",
        padding: "0.32em 0.82em",
        borderRadius: 999,
        fontSize: "clamp(12px, 1.45vh, 18px)",
        fontWeight: 800,
        letterSpacing: "0.03em",
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        ...CHIP_TONES[tone],
        ...style,
      }}
    >
      {children}
    </span>
  );
}

function JokerMedallion({
  size,
  iconSize,
  float = false,
}: {
  size: number | string;
  iconSize: number;
  float?: boolean;
}) {
  return (
    <span
      className={float ? "rdl-stage-float" : undefined}
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "30%",
        background:
          "linear-gradient(150deg, rgba(138, 59, 107, 0.96), rgba(58, 23, 45, 0.96))",
        border: `2px solid ${TINT.plumBorder}`,
        color: STAGE.ochre,
        boxShadow: "0 14px 34px rgba(0, 0, 0, 0.42)",
        flexShrink: 0,
      }}
    >
      <JokerIcon size={iconSize} />
    </span>
  );
}

function SquadPill({
  name,
  color,
  fontSize,
}: {
  name: string;
  color: string | null;
  fontSize: string;
}) {
  const ink = readableInk(color);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.4em",
        padding: "0.24em 0.8em",
        borderRadius: 999,
        background: color ?? STAGE.plumDeep,
        color: ink,
        border: "1px solid rgba(255, 255, 255, 0.3)",
        boxShadow: "0 4px 14px rgba(0, 0, 0, 0.32)",
        fontSize,
        fontWeight: 900,
        letterSpacing: "0.01em",
        lineHeight: 1.15,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {name}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Countdown hook (self-contained: RiddlesStageView carries timer fields)     */
/* -------------------------------------------------------------------------- */

interface CountdownState {
  hasTimer: boolean;
  remainingMs: number;
  totalMs: number;
  fraction: number;
  urgent: boolean;
  ticking: boolean;
}

function useCountdown(view: RiddlesStageView, serverNow: number): CountdownState {
  const hasTimer =
    view.timerEndsAt !== null ||
    view.remainingMsWhenPaused !== null ||
    (view.timerTotalSeconds !== null && view.timerTotalSeconds > 0);
  const ticking =
    view.phase === "answering" && !view.paused && view.timerEndsAt !== null;

  const [nowLocal, setNowLocal] = useState<number>(() => Date.now());
  const anchorRef = useRef<{ serverNow: number; localAt: number }>({
    serverNow,
    localAt: Date.now(),
  });

  useEffect(() => {
    anchorRef.current = { serverNow, localAt: Date.now() };
    setNowLocal(Date.now());
  }, [
    serverNow,
    view.timerEndsAt,
    view.timerTotalSeconds,
    view.remainingMsWhenPaused,
    view.paused,
    view.phase,
    view.riddleIndex,
  ]);

  useEffect(() => {
    if (!ticking) return undefined;
    const id = window.setInterval(() => setNowLocal(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [ticking, view.timerEndsAt]);

  const serverEstimate =
    anchorRef.current.serverNow + (nowLocal - anchorRef.current.localAt);

  let remainingMs: number;
  if (view.paused) {
    remainingMs =
      view.remainingMsWhenPaused ??
      (view.timerEndsAt !== null
        ? Math.max(0, view.timerEndsAt - serverEstimate)
        : 0);
  } else if (view.timerEndsAt !== null) {
    remainingMs = Math.max(0, view.timerEndsAt - serverEstimate);
  } else {
    remainingMs = view.remainingMsWhenPaused ?? 0;
  }

  const totalMs =
    view.timerTotalSeconds !== null && view.timerTotalSeconds > 0
      ? view.timerTotalSeconds * 1000
      : Math.max(remainingMs, 1000);
  const fraction =
    totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  const urgent = ticking && hasTimer && remainingMs <= 8000;

  return { hasTimer, remainingMs, totalMs, fraction, urgent, ticking };
}

/* -------------------------------------------------------------------------- */
/* Header + paused ribbon                                                     */
/* -------------------------------------------------------------------------- */

function StageHeader({ view }: { view: RiddlesStageView }) {
  const progress =
    view.totalRiddles > 0
      ? Math.min(1, Math.max(0, view.riddleNumber / view.totalRiddles))
      : 0;

  return (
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
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(8px, 0.9vw, 14px)",
          minWidth: 0,
        }}
      >
        <JokerMedallion size={44} iconSize={24} />
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: "clamp(11px, 1.3vh, 16px)",
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: STAGE.ochre,
              whiteSpace: "nowrap",
            }}
          >
            Riddle {view.riddleNumber} of {view.totalRiddles}
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(20px, 2.9vh, 32px)",
              fontWeight: 900,
              lineHeight: 1.05,
              color: STAGE.text,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: "min(52vw, 640px)",
            }}
          >
            {view.modeLabel}
          </div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 5,
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: "clamp(11px, 1.35vh, 16px)",
            fontWeight: 900,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: STAGE.muted,
            ...TABULAR,
          }}
        >
          {view.riddleNumber} / {view.totalRiddles}
        </span>
        <div
          style={{
            width: "clamp(120px, 16vw, 240px)",
            height: "clamp(7px, 1vh, 11px)",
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
              background: `linear-gradient(90deg, ${STAGE.plum}, ${STAGE.ochre})`,
              transition: "width 300ms ease",
            }}
          />
        </div>
      </div>
    </div>
  );
}

function PausedRibbon() {
  return (
    <div
      className="rdl-stage-pop"
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: "clamp(6px, 0.9vh, 11px) 18px",
        borderRadius: 16,
        background: TINT.ochreBg,
        border: `1.5px solid ${TINT.ochreBorder}`,
        color: STAGE.ochre,
        fontWeight: 900,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        fontSize: "clamp(13px, 1.7vh, 20px)",
        flexShrink: 0,
      }}
    >
      <Pause size={20} aria-hidden="true" />
      Paused — timer frozen, host will resume shortly
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Turn / Steal banner                                                        */
/* -------------------------------------------------------------------------- */

function TurnBanner({ view }: { view: RiddlesStageView }) {
  const holder = view.turnHolder;
  const isFreeForAll = view.mode === "free_for_all";
  const isRace = isFreeForAll || !holder || holder.kind === "all";

  if (isRace) {
    return (
      <div
        className="rdl-stage-pop"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(10px, 1.1vw, 16px)",
          padding:
            "clamp(9px, 1.2vh, 15px) clamp(12px, 1.5vw, 20px)",
          borderRadius: 20,
          background: `linear-gradient(90deg, ${TINT.plumBg}, ${TINT.neutralBg})`,
          border: `1.5px solid ${TINT.plumBorder}`,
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
            width: 46,
            height: 46,
            borderRadius: 15,
            background: "rgba(231, 180, 78, 0.18)",
            border: `1px solid ${TINT.ochreBorder}`,
            color: STAGE.ochre,
            flexShrink: 0,
          }}
        >
          <Zap size={26} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(17px, 2.6vh, 28px)",
              fontWeight: 900,
              lineHeight: 1.1,
              color: STAGE.text,
              textTransform: "uppercase",
              letterSpacing: "0.01em",
            }}
          >
            {isFreeForAll
              ? "Everybody Race — First Right Answer Wins!"
              : "All Players Answer"}
          </div>
          <div
            style={{
              fontSize: "clamp(11px, 1.4vh, 17px)",
              fontWeight: 700,
              color: STAGE.muted,
              marginTop: 2,
            }}
          >
            {isFreeForAll
              ? "Fast fingers on the phones take the points — speed pays."
              : "Lock in your answer on your phone."}
          </div>
        </div>
        <StageChip tone="plum" style={{ flexShrink: 0 }}>
          <Users size={17} aria-hidden="true" />
          {view.players.length} racing
        </StageChip>
      </div>
    );
  }

  const isSteal = holder.isSteal;
  const isTeam = holder.kind === "team";
  const activeTeam =
    holder.teamIndex !== null
      ? view.teams.find((team) => team.index === holder.teamIndex) ?? null
      : null;
  const activePlayer = holder.participantId
    ? view.players.find(
        (player) => player.participantId === holder.participantId,
      ) ?? null
    : null;
  const holderName = isTeam
    ? holder.teamName ?? activeTeam?.name ?? "Team"
    : holder.participantName ?? activePlayer?.name ?? "Player";
  const squadColor = holder.teamColor ?? activeTeam?.color ?? null;

  const upNextText = buildUpNextText(holder.upNextNames);

  const identity = isTeam ? (
    <SquadPill
      name={holderName}
      color={squadColor}
      fontSize="clamp(15px, 2.2vh, 26px)"
    />
  ) : (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 9,
        minWidth: 0,
      }}
    >
      {activePlayer ? (
        <StageAvatar
          color={activePlayer.avatarColor}
          icon={activePlayer.avatarIcon}
          size={34}
        />
      ) : null}
      <span
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize: "clamp(17px, 2.4vh, 28px)",
          fontWeight: 900,
          color: STAGE.text,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {holderName}
      </span>
    </span>
  );

  return (
    <div
      className="rdl-stage-pop"
      key={`turn-${holder.kind}-${holder.participantId ?? holder.teamIndex ?? "x"}-${holder.isSteal ? "s" : "t"}`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "clamp(10px, 1.1vw, 16px)",
        padding: "clamp(9px, 1.2vh, 15px) clamp(12px, 1.5vw, 20px)",
        borderRadius: 20,
        background: isSteal
          ? `linear-gradient(90deg, ${TINT.terracottaBg}, rgba(231, 180, 78, 0.14))`
          : `linear-gradient(90deg, ${TINT.sageBg}, rgba(247, 241, 232, 0.04))`,
        border: `2px solid ${isSteal ? STAGE.ochre : TINT.sageBorder}`,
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
          width: 46,
          height: 46,
          borderRadius: 15,
          background: isSteal ? TINT.terracottaBg : TINT.sageBg,
          border: `1px solid ${isSteal ? TINT.terracottaBorder : TINT.sageBorder}`,
          color: isSteal ? STAGE.ochre : STAGE.sage,
          flexShrink: 0,
        }}
      >
        {isSteal ? <Swords size={26} /> : <Users size={26} />}
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: isSteal
                ? "clamp(20px, 3.1vh, 34px)"
                : "clamp(11px, 1.35vh, 16px)",
              fontWeight: 900,
              letterSpacing: isSteal ? "0.01em" : "0.18em",
              textTransform: "uppercase",
              lineHeight: 1.05,
              color: isSteal ? STAGE.ochre : SAGE_TEXT,
              whiteSpace: "nowrap",
            }}
          >
            {isSteal ? "STEAL CHANCE!" : "NOW ANSWERING"}
          </span>
          {isSteal ? (
            <StageChip tone="coral" style={{ flexShrink: 0 }}>
              Steal Step {holder.stealStep}
            </StageChip>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
            marginTop: isSteal ? 3 : 2,
          }}
        >
          {identity}
          <span
            style={{
              fontSize: "clamp(11px, 1.45vh, 18px)",
              fontWeight: 700,
              color: STAGE.muted,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              minWidth: 0,
            }}
          >
            {isSteal
              ? isTeam
                ? "any teammate can steal it!"
                : "can steal the riddle!"
              : isTeam
                ? activeTeam
                  ? `${activeTeam.memberNames.length} players · any teammate can answer`
                  : "any teammate can answer"
                : "answer on your phone"}
          </span>
        </div>
      </div>

      {upNextText ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 3,
            flexShrink: 0,
            maxWidth: "44%",
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: "clamp(9px, 1.15vh, 13px)",
              fontWeight: 900,
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              color: isSteal ? CORAL_TEXT : STAGE.muted,
              whiteSpace: "nowrap",
            }}
          >
            Up Next
          </span>
          <span
            style={{
              fontSize: "clamp(12px, 1.6vh, 19px)",
              fontWeight: 800,
              color: STAGE.text,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: "100%",
            }}
          >
            {upNextText}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Riddle hero card                                                           */
/* -------------------------------------------------------------------------- */

function RiddleCard({ view }: { view: RiddlesStageView }) {
  const riddle = view.currentRiddle;

  if (!riddle) {
    return (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          borderRadius: 26,
          background: STAGE.card,
          border: `1px solid ${STAGE.border}`,
          padding: 24,
        }}
      >
        <span style={{ color: STAGE.plum, display: "inline-flex" }} aria-hidden="true">
          <JokerIcon size={52} />
        </span>
        <span
          style={{
            fontSize: "clamp(16px, 2.2vh, 24px)",
            fontWeight: 800,
            color: STAGE.muted,
          }}
        >
          The Joker is fetching the next riddle…
        </span>
      </div>
    );
  }

  const diff = DIFFICULTY_META[riddle.difficulty] ?? DIFFICULTY_META.medium;
  const hintText = view.hintRevealed ? riddle.hint : null;

  return (
    <div
      className="rdl-stage-pop"
      key={riddle.id}
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.4vh, 16px)",
        padding: "clamp(16px, 2.1vw, 30px)",
        borderRadius: 26,
        background: STAGE.card,
        border: `1px solid ${STAGE.border}`,
        boxShadow: "var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4))",
        overflow: "hidden",
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <StageChip tone="plum">{riddle.category}</StageChip>
        <StageChip tone={diff.tone}>{diff.label}</StageChip>
        {view.hintRevealed ? (
          <StageChip tone="ochre">
            <Lightbulb size={15} aria-hidden="true" /> Hint used
          </StageChip>
        ) : null}
        <span
          style={{
            marginLeft: "auto",
            fontSize: "clamp(11px, 1.35vh, 16px)",
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: STAGE.muted,
            whiteSpace: "nowrap",
            ...TABULAR,
          }}
        >
          Riddle {view.riddleNumber} / {view.totalRiddles}
        </span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          padding: "clamp(2px, 0.5vh, 8px) 0",
          overflow: "hidden",
        }}
      >
        <p
          style={{
            margin: 0,
            width: "100%",
            fontFamily: FONT_DISPLAY,
            fontSize: riddleFontSize(riddle.riddle.length),
            fontWeight: 800,
            lineHeight: 1.18,
            letterSpacing: "-0.01em",
            color: STAGE.text,
            overflow: "hidden",
          }}
        >
          {riddle.riddle}
        </p>
      </div>

      {hintText ? (
        <div
          className="rdl-stage-pop"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 12,
            padding: "clamp(8px, 1.15vh, 14px) clamp(12px, 1.4vw, 18px)",
            borderRadius: 16,
            background: TINT.ochreBg,
            border: `1px solid ${TINT.ochreBorder}`,
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          <Lightbulb
            size={24}
            color={STAGE.ochre}
            style={{ flexShrink: 0, marginTop: 2 }}
            aria-hidden="true"
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "clamp(10px, 1.2vh, 14px)",
                fontWeight: 900,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color: STAGE.ochre,
              }}
            >
              Joker's Hint
            </div>
            <div
              style={{
                fontSize: "clamp(14px, 2vh, 22px)",
                fontWeight: 700,
                lineHeight: 1.3,
                color: STAGE.text,
              }}
            >
              {hintText}
            </div>
          </div>
        </div>
      ) : view.hintsEnabled ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexShrink: 0,
            fontSize: "clamp(11px, 1.35vh, 16px)",
            fontWeight: 700,
            color: STAGE.muted,
          }}
        >
          <Lightbulb size={15} aria-hidden="true" />
          Stuck? A Joker's Hint is waiting on your phone — it costs points.
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Missed guesses strip (turn_based / teams) + race ticker (free_for_all)     */
/* -------------------------------------------------------------------------- */

function MissedStrip({ view }: { view: RiddlesStageView }) {
  const missed = view.attempts.filter(
    (attempt) =>
      attempt.kind === "wrong" ||
      attempt.kind === "pass" ||
      attempt.kind === "timeout",
  );

  if (missed.length === 0) return null;

  const visible = missed.slice(0, 6);
  const overflow = missed.length - visible.length;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        flexShrink: 0,
        minWidth: 0,
        maxHeight: "clamp(58px, 10vh, 96px)",
        overflow: "hidden",
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          flexShrink: 0,
          height: "clamp(26px, 3.6vh, 40px)",
          fontSize: "clamp(10px, 1.2vh, 15px)",
          fontWeight: 900,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: CORAL_TEXT,
          whiteSpace: "nowrap",
        }}
      >
        <XCircle size={16} aria-hidden="true" />
        Missed Guesses
      </span>

      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: "clamp(5px, 0.7vh, 8px)",
          rowGap: "clamp(5px, 0.7vh, 8px)",
          minWidth: 0,
          overflow: "hidden",
          flexWrap: "wrap",
        }}
      >
        {visible.map((attempt) => {
          const who = attempt.teamName ?? attempt.participantName;
          const guess = attempt.guess?.trim() ?? "";
          const label =
            attempt.kind === "pass"
              ? `${who} passed`
              : attempt.kind === "timeout"
                ? `${who} timed out`
                : guess.length > 0
                  ? guess
                  : `${who} missed`;
          const isWrongGuess = attempt.kind === "wrong" && guess.length > 0;
          return (
            <span
              key={attempt.id}
              className="rdl-stage-pop"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "0.26em 0.75em",
                borderRadius: 999,
                background: TINT.terracottaBg,
                border: `1px solid ${TINT.terracottaBorder}`,
                color: CORAL_TEXT,
                fontSize: "clamp(12px, 1.6vh, 19px)",
                fontWeight: 800,
                whiteSpace: "nowrap",
                maxWidth: "clamp(150px, 19vw, 280px)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                flexShrink: 0,
              }}
            >
              {attempt.kind === "pass" ? (
                <SkipForward size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
              ) : attempt.kind === "timeout" ? (
                <Clock size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
              ) : (
                <X size={15} strokeWidth={3} aria-hidden="true" style={{ flexShrink: 0 }} />
              )}
              <span
                style={{
                  textDecoration: isWrongGuess ? "line-through" : undefined,
                  textDecorationThickness: 2,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {label}
              </span>
            </span>
          );
        })}
        {overflow > 0 ? (
          <span
            style={{
              flexShrink: 0,
              display: "inline-flex",
              alignItems: "center",
              height: "clamp(26px, 3.6vh, 40px)",
              fontSize: "clamp(11px, 1.35vh, 16px)",
              fontWeight: 800,
              color: STAGE.muted,
              whiteSpace: "nowrap",
            }}
          >
            +{overflow} more
          </span>
        ) : null}
      </div>
    </div>
  );
}

function RaceGuessTicker({ view }: { view: RiddlesStageView }) {
  const wrongCount = view.attempts.filter(
    (attempt) => attempt.kind === "wrong",
  ).length;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexShrink: 0,
        fontSize: "clamp(12px, 1.55vh, 18px)",
        fontWeight: 800,
        color: wrongCount > 0 ? CORAL_TEXT : STAGE.muted,
        minWidth: 0,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {wrongCount > 0 ? (
        <>
          <XCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
          {wrongCount} wrong {wrongCount === 1 ? "guess" : "guesses"} so far —
          keep firing!
        </>
      ) : (
        <>
          <Zap size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
          Lock your answer on your phone — first right guess takes the points.
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Timer bar                                                                  */
/* -------------------------------------------------------------------------- */

function TimerBar({
  view,
  countdown,
}: {
  view: RiddlesStageView;
  countdown: CountdownState;
}) {
  const { hasTimer, remainingMs, fraction, urgent, ticking } = countdown;
  const paused = view.paused;
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));

  const fillColor = paused
    ? STAGE.ochre
    : urgent
      ? STAGE.terracotta
      : fraction <= 0.5
        ? STAGE.ochre
        : STAGE.sage;
  const numberColor = paused ? STAGE.ochre : urgent ? CORAL_TEXT : STAGE.text;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "clamp(10px, 1.2vw, 18px)",
        padding:
          "clamp(8px, 1.1vh, 14px) clamp(12px, 1.6vw, 22px)",
        borderRadius: 18,
        background: STAGE.card,
        border: `1px solid ${urgent ? TINT.terracottaBorder : STAGE.border}`,
        flexShrink: 0,
        minWidth: 0,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          flexShrink: 0,
          fontSize: "clamp(11px, 1.35vh, 16px)",
          fontWeight: 900,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          color: paused ? STAGE.ochre : STAGE.muted,
          whiteSpace: "nowrap",
        }}
      >
        {paused ? (
          <Pause size={18} aria-hidden="true" />
        ) : (
          <Timer size={18} aria-hidden="true" />
        )}
        {paused ? "Paused" : hasTimer ? "Time Left" : "No Timer"}
      </span>

      <div
        style={{
          flex: 1,
          minWidth: 40,
          height: "clamp(10px, 1.6vh, 16px)",
          borderRadius: 999,
          background: "rgba(247, 241, 232, 0.1)",
          border: `1px solid ${STAGE.border}`,
          overflow: "hidden",
        }}
      >
        <div
          className={urgent ? "rdl-stage-pulse" : undefined}
          style={{
            width: hasTimer
              ? `${Math.round(fraction * 10000) / 100}%`
              : "100%",
            height: "100%",
            borderRadius: 999,
            background: hasTimer ? fillColor : "rgba(247, 241, 232, 0.16)",
            transition: ticking
              ? "width 120ms linear, background-color 250ms ease"
              : "background-color 250ms ease",
          }}
        />
      </div>

      {hasTimer ? (
        <span
          style={{
            flexShrink: 0,
            minWidth: "2.6ch",
            textAlign: "right",
            fontSize: "clamp(22px, 3.5vh, 38px)",
            fontWeight: 900,
            lineHeight: 1,
            color: numberColor,
            ...TABULAR,
          }}
        >
          {formatSeconds(remainingMs)}
        </span>
      ) : (
        <span
          style={{
            flexShrink: 0,
            fontSize: "clamp(12px, 1.6vh, 19px)",
            fontWeight: 800,
            color: STAGE.muted,
            whiteSpace: "nowrap",
          }}
        >
          Take your time
        </span>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Standings rail                                                             */
/* -------------------------------------------------------------------------- */

function ActiveTag({ isSteal }: { isSteal: boolean }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        padding: "0.14em 0.55em",
        borderRadius: 999,
        background: isSteal ? "rgba(224, 90, 58, 0.28)" : "rgba(87, 174, 142, 0.24)",
        border: `1px solid ${isSteal ? TINT.terracottaBorder : TINT.sageBorder}`,
        color: isSteal ? CORAL_TEXT : SAGE_TEXT,
        fontSize: "clamp(9px, 1.15vh, 13px)",
        fontWeight: 900,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        lineHeight: 1.25,
        whiteSpace: "nowrap",
      }}
    >
      {isSteal ? "Steal" : "Turn"}
    </span>
  );
}

function StreakBadge({ streak }: { streak: number }) {
  if (streak < 2) return null;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 2,
        flexShrink: 0,
        color: STAGE.ochre,
        fontSize: "clamp(11px, 1.35vh, 16px)",
        fontWeight: 900,
        ...TABULAR,
      }}
    >
      <Flame size={15} aria-hidden="true" />
      {streak}
    </span>
  );
}

function StandingsRail({
  view,
  heading,
}: {
  view: RiddlesStageView;
  heading?: string;
}) {
  const showTeams = view.mode === "teams" && view.teams.length > 0;
  const teams = useMemo(() => sortTeams(view.teams), [view.teams]);
  const players = useMemo(() => sortPlayers(view.players), [view.players]);

  const holder = view.turnHolder;
  const activeTeamIdx =
    holder && holder.kind === "team" ? holder.teamIndex : null;
  const activePlayerId =
    holder && holder.kind === "player" ? holder.participantId : null;
  const activeIsSteal = Boolean(holder?.isSteal);

  const teamLimit = 6;
  const playerLimit = 8;
  const visibleTeams = showTeams ? teams.slice(0, teamLimit) : [];
  const visiblePlayers = showTeams ? [] : players.slice(0, playerLimit);
  // Ties share the top rank so every tied leader gets the rank-1 highlight.
  const teamRanks = tieRanks(visibleTeams.map((team) => team.score));
  const playerRanks = tieRanks(visiblePlayers.map((player) => player.score));
  const overflow = showTeams
    ? Math.max(0, teams.length - visibleTeams.length)
    : Math.max(0, players.length - visiblePlayers.length);

  const rowBase: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "clamp(6px, 0.7vw, 11px)",
    padding:
      "clamp(6px, 0.85vh, 11px) clamp(8px, 0.8vw, 12px)",
    borderRadius: 14,
    minWidth: 0,
    flexShrink: 0,
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1vh, 12px)",
        minHeight: 0,
        minWidth: 0,
        borderRadius: 24,
        background: STAGE.card,
        border: `1px solid ${STAGE.border}`,
        padding:
          "clamp(12px, 1.6vh, 18px) clamp(12px, 1.2vw, 18px)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: "clamp(12px, 1.5vh, 18px)",
            fontWeight: 900,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: STAGE.ochre,
            whiteSpace: "nowrap",
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          <Trophy size={20} aria-hidden="true" style={{ flexShrink: 0 }} />
          {heading ?? (showTeams ? "Team Standings" : "Live Standings")}
        </span>
        <span
          style={{
            flexShrink: 0,
            fontSize: "clamp(10px, 1.25vh, 15px)",
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: STAGE.muted,
            whiteSpace: "nowrap",
            ...TABULAR,
          }}
        >
          {showTeams ? `${teams.length} teams` : `${players.length} players`}
        </span>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "clamp(5px, 0.75vh, 10px)",
          overflow: "hidden",
        }}
      >
        {showTeams
          ? visibleTeams.map((team, idx) => {
              const isActive =
                activeTeamIdx !== null && activeTeamIdx === team.index;
              const rank = teamRanks[idx] ?? idx + 1;
              return (
                <div
                  key={team.id}
                  style={{
                    ...rowBase,
                    flex: "1 1 0",
                    maxHeight: "clamp(64px, 13.5vh, 112px)",
                    minHeight: 0,
                    background: isActive
                      ? TINT.ochreBg
                      : STAGE.cardAlt,
                    border: isActive
                      ? `1.5px solid ${TINT.ochreBorder}`
                      : `1px solid ${STAGE.border}`,
                  }}
                >
                  <span
                    style={{
                      width: "1.5em",
                      flexShrink: 0,
                      textAlign: "center",
                      fontSize: "clamp(14px, 2.1vh, 24px)",
                      fontWeight: 900,
                      color: rank === 1 ? STAGE.ochre : STAGE.muted,
                      ...TABULAR,
                    }}
                  >
                    {rank}
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 7,
                      background: team.color,
                      border: "2px solid rgba(255, 255, 255, 0.24)",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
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
                          fontSize: "clamp(15px, 2.15vh, 25px)",
                          fontWeight: 900,
                          color: STAGE.text,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          minWidth: 0,
                        }}
                      >
                        {team.name}
                      </span>
                      <StreakBadge streak={team.streak} />
                      {isActive ? <ActiveTag isSteal={activeIsSteal} /> : null}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(11px, 1.35vh, 16px)",
                        fontWeight: 700,
                        color: STAGE.muted,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {team.memberNames.length > 0
                        ? team.memberNames.join(" · ")
                        : `${team.memberIds.length} players`}
                    </div>
                  </div>
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: "clamp(19px, 2.95vh, 32px)",
                      fontWeight: 900,
                      lineHeight: 1,
                      color: rank === 1 ? STAGE.ochre : STAGE.text,
                      ...TABULAR,
                    }}
                  >
                    {team.score}
                  </span>
                </div>
              );
            })
          : visiblePlayers.map((player, idx) => {
              const isActive =
                activePlayerId !== null &&
                activePlayerId === player.participantId;
              const rank = playerRanks[idx] ?? idx + 1;
              return (
                <div
                  key={player.participantId}
                  style={{
                    ...rowBase,
                    background: isActive ? TINT.ochreBg : STAGE.cardAlt,
                    border: isActive
                      ? `1.5px solid ${TINT.ochreBorder}`
                      : `1px solid ${STAGE.border}`,
                  }}
                >
                  <span
                    style={{
                      width: "1.5em",
                      flexShrink: 0,
                      textAlign: "center",
                      fontSize: "clamp(13px, 1.85vh, 22px)",
                      fontWeight: 900,
                      color: rank === 1 ? STAGE.ochre : STAGE.muted,
                      ...TABULAR,
                    }}
                  >
                    {rank}
                  </span>
                  <StageAvatar
                    color={player.avatarColor}
                    icon={player.avatarIcon}
                    size={34}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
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
                          fontSize: "clamp(14px, 1.95vh, 23px)",
                          fontWeight: 900,
                          color: STAGE.text,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          minWidth: 0,
                        }}
                      >
                        {player.name}
                      </span>
                      {!player.connected ? (
                        <span
                          title="Offline"
                          aria-hidden="true"
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 999,
                            background: STAGE.muted,
                            flexShrink: 0,
                          }}
                        />
                      ) : null}
                      <StreakBadge streak={player.streak} />
                      {isActive ? <ActiveTag isSteal={activeIsSteal} /> : null}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(10px, 1.25vh, 15px)",
                        fontWeight: 700,
                        color: STAGE.muted,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        ...TABULAR,
                      }}
                    >
                      {player.solves} solved
                      {player.steals > 0 ? ` · ${player.steals} steals` : ""}
                    </div>
                  </div>
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: "clamp(17px, 2.5vh, 28px)",
                      fontWeight: 900,
                      lineHeight: 1,
                      color: rank === 1 ? STAGE.ochre : STAGE.text,
                      ...TABULAR,
                    }}
                  >
                    {player.score}
                  </span>
                </div>
              );
            })}

        {showTeams && visibleTeams.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "clamp(13px, 1.6vh, 19px)",
              fontWeight: 700,
              color: STAGE.muted,
              textAlign: "center",
              padding: 12,
            }}
          >
            Squads will appear once the first riddle gets going.
          </div>
        ) : null}

        {!showTeams && visiblePlayers.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "clamp(13px, 1.6vh, 19px)",
              fontWeight: 700,
              color: STAGE.muted,
              textAlign: "center",
              padding: 12,
            }}
          >
            Players will appear once the first riddle gets going.
          </div>
        ) : null}
      </div>

      {overflow > 0 ? (
        <div
          style={{
            flexShrink: 0,
            textAlign: "center",
            fontSize: "clamp(11px, 1.3vh, 16px)",
            fontWeight: 800,
            letterSpacing: "0.06em",
            color: STAGE.muted,
            ...TABULAR,
          }}
        >
          +{overflow} more {showTeams ? "teams" : "players"}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: intro                                                               */
/* -------------------------------------------------------------------------- */

function IntroPhase({ view }: { view: RiddlesStageView }) {
  const showTeams = view.mode === "teams" && view.teams.length > 0;
  const teams = useMemo(() => sortTeams(view.teams), [view.teams]);
  const players = useMemo(() => sortPlayers(view.players), [view.players]);

  const readyCopy =
    view.mode === "free_for_all"
      ? "Phones ready — first right answer takes the points!"
      : view.mode === "solo"
        ? "Phones ready — crack as many riddles as you can!"
        : view.mode === "teams"
          ? "Phones ready — huddle up and crack the Joker's riddles!"
          : "Phones ready — the Joker is shuffling the first riddle.";

  return (
    <div
      className="rdl-stage-pop"
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "clamp(10px, 1.8vh, 22px)",
        textAlign: "center",
        padding: "0 clamp(4px, 1vw, 16px)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(14px, 2vw, 32px)",
        }}
      >
        <span
          className="rdl-stage-float"
          aria-hidden="true"
          style={{
            color: CORAL_TEXT,
            opacity: 0.75,
            display: "inline-flex",
            animationDelay: "0.4s",
          }}
        >
          <JokerIcon size={30} />
        </span>
        <span
          className="rdl-stage-float"
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "clamp(76px, 11.5vh, 116px)",
            height: "clamp(76px, 11.5vh, 116px)",
            borderRadius: "30%",
            background:
              "linear-gradient(150deg, rgba(138, 59, 107, 0.96), rgba(58, 23, 45, 0.96))",
            border: `2px solid ${TINT.plumBorder}`,
            color: STAGE.ochre,
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.45)",
            flexShrink: 0,
          }}
        >
          <JokerIcon size={64} />
        </span>
        <span
          className="rdl-stage-float"
          aria-hidden="true"
          style={{
            color: SAGE_TEXT,
            opacity: 0.75,
            display: "inline-flex",
            animationDelay: "0.9s",
          }}
        >
          <JokerIcon size={30} />
        </span>
      </div>

      <div>
        <div
          style={{
            fontSize: "clamp(12px, 1.5vh, 18px)",
            fontWeight: 900,
            letterSpacing: "0.24em",
            textTransform: "uppercase",
            color: STAGE.ochre,
          }}
        >
          The Joker's Challenge
        </div>
        <h1
          style={{
            margin: "4px 0 0",
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(42px, 8.2vh, 92px)",
            fontWeight: 900,
            lineHeight: 1,
            letterSpacing: "-0.025em",
            color: STAGE.text,
            textShadow: "0 6px 30px rgba(0, 0, 0, 0.45)",
          }}
        >
          Riddle Me This
        </h1>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "center",
          gap: "clamp(6px, 0.9vh, 12px)",
          maxWidth: "100%",
        }}
      >
        <StageChip tone="plum" style={{ fontSize: "clamp(13px, 1.6vh, 20px)" }}>
          <JokerIcon size={18} />
          {view.modeLabel}
        </StageChip>
        <StageChip tone="ochre" style={{ fontSize: "clamp(13px, 1.6vh, 20px)" }}>
          <ListChecks size={18} aria-hidden="true" />
          {view.totalRiddles} riddles
        </StageChip>
        <StageChip tone="sage" style={{ fontSize: "clamp(13px, 1.6vh, 20px)" }}>
          <Users size={18} aria-hidden="true" />
          {showTeams
            ? `${teams.length} ${teams.length === 1 ? "team" : "teams"}`
            : `${players.length} ${players.length === 1 ? "player" : "players"}`}
        </StageChip>
        {view.hintsEnabled ? (
          <StageChip style={{ fontSize: "clamp(13px, 1.6vh, 20px)" }}>
            <Lightbulb size={18} aria-hidden="true" />
            Hints on
          </StageChip>
        ) : (
          <StageChip style={{ fontSize: "clamp(13px, 1.6vh, 20px)" }}>
            <Lightbulb size={18} aria-hidden="true" />
            No hints — pure nerve
          </StageChip>
        )}
      </div>

      <div
        style={{
          width: "100%",
          maxWidth: "min(100%, 1080px)",
          maxHeight: "clamp(120px, 27vh, 250px)",
          overflow: "hidden",
          padding:
            "clamp(10px, 1.4vh, 18px) clamp(12px, 1.5vw, 22px)",
          borderRadius: 24,
          background: STAGE.card,
          border: `1px solid ${STAGE.border}`,
        }}
      >
        {showTeams ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.min(Math.max(teams.length, 1), 4)}, minmax(0, 1fr))`,
              gap: "clamp(8px, 1vw, 14px)",
            }}
          >
            {teams.map((team) => (
              <div
                key={team.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding:
                    "clamp(8px, 1.1vh, 14px) clamp(10px, 1vw, 16px)",
                  borderRadius: 16,
                  background: STAGE.cardAlt,
                  border: `1px solid ${STAGE.border}`,
                  textAlign: "left",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    minWidth: 0,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 5,
                      background: team.color,
                      border: "2px solid rgba(255, 255, 255, 0.22)",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: "clamp(15px, 2.1vh, 24px)",
                      fontWeight: 900,
                      color: STAGE.text,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {team.name}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: "clamp(11px, 1.4vh, 17px)",
                    fontWeight: 700,
                    color: STAGE.muted,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {team.memberNames.length > 0
                    ? team.memberNames.join(" · ")
                    : `${team.memberIds.length} players`}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: "clamp(6px, 0.8vh, 12px)",
            }}
          >
            {players.map((player) => (
              <span
                key={player.participantId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "0.3em 0.85em 0.3em 0.35em",
                  borderRadius: 999,
                  background: STAGE.cardAlt,
                  border: `1px solid ${STAGE.border}`,
                  fontSize: "clamp(13px, 1.6vh, 20px)",
                  fontWeight: 800,
                  color: STAGE.text,
                  maxWidth: "100%",
                }}
              >
                <StageAvatar
                  color={player.avatarColor}
                  icon={player.avatarIcon}
                  size={28}
                />
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {player.name}
                </span>
              </span>
            ))}
            {players.length === 0 ? (
              <span
                style={{
                  fontSize: "clamp(13px, 1.6vh, 19px)",
                  fontWeight: 700,
                  color: STAGE.muted,
                }}
              >
                Waiting for players to join…
              </span>
            ) : null}
          </div>
        )}
      </div>

      <div
        style={{
          fontSize: "clamp(13px, 1.6vh, 20px)",
          fontWeight: 700,
          color: STAGE.muted,
        }}
      >
        {readyCopy}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: answering                                                           */
/* -------------------------------------------------------------------------- */

function AnsweringColumn({
  view,
  countdown,
}: {
  view: RiddlesStageView;
  countdown: CountdownState;
}) {
  const showMissedStrip =
    view.mode === "turn_based" || view.mode === "teams";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.1vh, 14px)",
        minWidth: 0,
        minHeight: 0,
      }}
    >
      <TurnBanner view={view} />
      <RiddleCard view={view} />
      {showMissedStrip ? <MissedStrip view={view} /> : null}
      {view.mode === "free_for_all" ? <RaceGuessTicker view={view} /> : null}
      <TimerBar view={view} countdown={countdown} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: reveal                                                              */
/* -------------------------------------------------------------------------- */

function OutcomeIcon({ outcome, size }: { outcome: RiddlesOutcome; size: number }) {
  switch (outcome) {
    case "solved":
      return <CheckCircle2 size={size} aria-hidden="true" />;
    case "stolen":
      return <Swords size={size} aria-hidden="true" />;
    case "skipped":
      return <SkipForward size={size} aria-hidden="true" />;
    case "unsolved":
    default:
      return <JokerIcon size={size} />;
  }
}

function RevealColumn({ view }: { view: RiddlesStageView }) {
  const reveal = view.reveal;

  if (!reveal) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          borderRadius: 24,
          background: STAGE.card,
          border: `1px solid ${STAGE.border}`,
          padding: 24,
        }}
      >
        <span style={{ color: STAGE.ochre, display: "inline-flex" }} aria-hidden="true">
          <JokerIcon size={56} />
        </span>
        <span
          style={{
            fontSize: "clamp(18px, 2.4vh, 26px)",
            fontWeight: 800,
            color: STAGE.muted,
          }}
        >
          Revealing the answer…
        </span>
      </div>
    );
  }

  const outcomeMeta = OUTCOME_META[reveal.outcome] ?? OUTCOME_META.unsolved;
  const diff = view.currentRiddle
    ? DIFFICULTY_META[view.currentRiddle.difficulty] ?? DIFFICULTY_META.medium
    : null;

  const winnerTeam =
    reveal.winnerTeamIndex !== null
      ? view.teams.find((team) => team.index === reveal.winnerTeamIndex) ?? null
      : null;
  const winnerPlayer = reveal.winnerParticipantId
    ? view.players.find(
        (player) => player.participantId === reveal.winnerParticipantId,
      ) ?? null
    : null;
  const winnerLabel = reveal.winnerName ?? reveal.winnerTeamName ?? null;
  const winnerStreak = winnerTeam?.streak ?? winnerPlayer?.streak ?? 0;

  const aliases = reveal.aliases.filter(
    (alias) =>
      alias.trim().length > 0 &&
      alias.trim().toLowerCase() !== reveal.answer.trim().toLowerCase(),
  );

  const explanation = reveal.explanation?.trim();
  const winningGuess = reveal.winningGuess?.trim();

  const breakdownParts: string[] = [];
  if (reveal.breakdown) {
    breakdownParts.push(`Base +${reveal.breakdown.basePoints}`);
    if (reveal.breakdown.speedBonus > 0) {
      breakdownParts.push(`Speed +${reveal.breakdown.speedBonus}`);
    }
    if (reveal.breakdown.streakBonus > 0) {
      breakdownParts.push(`Streak +${reveal.breakdown.streakBonus}`);
    }
    if (reveal.breakdown.hintPenalty > 0) {
      breakdownParts.push(`Hint −${reveal.breakdown.hintPenalty}`);
    }
  }

  const miniChipStyle: CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    padding: "0.16em 0.62em",
    borderRadius: 999,
    background: "rgba(247, 241, 232, 0.1)",
    border: `1px solid ${STAGE.border}`,
    color: STAGE.text,
    fontSize: "clamp(10px, 1.3vh, 15px)",
    fontWeight: 800,
    whiteSpace: "nowrap",
    ...TABULAR,
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.1vh, 14px)",
        minWidth: 0,
        minHeight: 0,
      }}
    >
      {/* Outcome banner */}
      <div
        className="rdl-stage-pop"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(10px, 1.2vw, 18px)",
          padding:
            "clamp(10px, 1.4vh, 16px) clamp(14px, 1.8vw, 24px)",
          borderRadius: 22,
          background: outcomeMeta.bg,
          border: `2px solid ${outcomeMeta.border}`,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "clamp(46px, 6.6vh, 68px)",
            height: "clamp(46px, 6.6vh, 68px)",
            borderRadius: 18,
            background: "rgba(0, 0, 0, 0.24)",
            color: outcomeMeta.color,
            flexShrink: 0,
          }}
        >
          <OutcomeIcon outcome={reveal.outcome} size={34} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: "clamp(11px, 1.3vh, 16px)",
              fontWeight: 900,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: outcomeMeta.color,
            }}
          >
            Riddle {view.riddleNumber} Reveal · {view.modeLabel}
          </div>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(24px, 4.4vh, 48px)",
              fontWeight: 900,
              lineHeight: 1.04,
              letterSpacing: "-0.015em",
              color: outcomeMeta.color,
            }}
          >
            {outcomeMeta.headline}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
            flexShrink: 0,
          }}
        >
          {reveal.isSteal && reveal.outcome === "stolen" ? (
            <StageChip tone="coral">
              <Swords size={15} aria-hidden="true" /> STEAL
            </StageChip>
          ) : null}
          {reveal.overriddenByGm ? (
            <StageChip tone="neutral">Host override</StageChip>
          ) : null}
        </div>
      </div>

      {/* Answer card */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: "clamp(8px, 1.1vh, 14px)",
          padding: "clamp(16px, 2.1vw, 30px)",
          borderRadius: 26,
          background: STAGE.card,
          border: `1px solid ${STAGE.border}`,
          boxShadow: "var(--g-stage-card-shadow, 0 18px 44px rgba(0, 0, 0, 0.4))",
          overflow: "hidden",
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            flexShrink: 0,
          }}
        >
          {view.currentRiddle ? (
            <StageChip tone="plum">{view.currentRiddle.category}</StageChip>
          ) : null}
          {diff ? <StageChip tone={diff.tone}>{diff.label}</StageChip> : null}
          {reveal.hintUsed ? (
            <StageChip tone="ochre">
              <Lightbulb size={15} aria-hidden="true" /> Hint used
            </StageChip>
          ) : null}
          <span
            style={{
              marginLeft: "auto",
              fontSize: "clamp(11px, 1.35vh, 16px)",
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: STAGE.muted,
              whiteSpace: "nowrap",
              ...TABULAR,
            }}
          >
            Riddle {view.riddleNumber} / {view.totalRiddles}
          </span>
        </div>

        {view.currentRiddle ? (
          <div
            style={{
              flexShrink: 0,
              maxHeight: "clamp(48px, 9vh, 104px)",
              overflow: "hidden",
              fontSize: "clamp(14px, 1.95vh, 22px)",
              fontWeight: 600,
              lineHeight: 1.34,
              color: STAGE.muted,
            }}
          >
            {view.currentRiddle.riddle}
          </div>
        ) : null}

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: "clamp(4px, 0.8vh, 10px)",
            padding: "clamp(4px, 0.8vh, 10px) 0",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              fontSize: "clamp(11px, 1.4vh, 17px)",
              fontWeight: 900,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: STAGE.ochre,
            }}
          >
            The Answer
          </div>
          <div
            className="rdl-stage-pop"
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: answerFontSize(reveal.answer.length),
              fontWeight: 900,
              lineHeight: 1.05,
              letterSpacing: "-0.015em",
              color: STAGE.text,
              maxWidth: "100%",
              overflowWrap: "anywhere",
            }}
          >
            {reveal.answer ? reveal.answer.charAt(0).toUpperCase() + reveal.answer.slice(1) : "—"}
          </div>
          {aliases.length > 0 ? (
            <div
              style={{
                fontSize: "clamp(11px, 1.4vh, 16px)",
                fontWeight: 700,
                color: STAGE.muted,
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              Also accepted: {aliases.join(" · ")}
            </div>
          ) : null}
        </div>

        {explanation ? (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding:
                "clamp(8px, 1.1vh, 14px) clamp(12px, 1.4vw, 18px)",
              borderRadius: 16,
              background: TINT.neutralBg,
              border: `1px solid ${STAGE.border}`,
              flexShrink: 0,
              minWidth: 0,
            }}
          >
            <span
              style={{
                color: STAGE.plum,
                display: "inline-flex",
                flexShrink: 0,
                marginTop: 2,
              }}
              aria-hidden="true"
            >
              <JokerIcon size={22} />
            </span>
            <div
              style={{
                fontSize: "clamp(14px, 2vh, 22px)",
                fontWeight: 700,
                lineHeight: 1.3,
                color: STAGE.text,
              }}
            >
              {explanation}
            </div>
          </div>
        ) : null}
      </div>

      {/* Winner spotlight */}
      {winnerLabel ? (
        <div
          className="rdl-stage-pop"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(10px, 1.2vw, 16px)",
            padding:
              "clamp(10px, 1.3vh, 16px) clamp(14px, 1.6vw, 22px)",
            borderRadius: 20,
            background: TINT.ochreBg,
            border: `1.5px solid ${TINT.ochreBorder}`,
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          {winnerTeam ? (
            <span
              aria-hidden="true"
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                background: winnerTeam.color,
                border: "2px solid rgba(255, 255, 255, 0.28)",
                flexShrink: 0,
              }}
            />
          ) : winnerPlayer ? (
            <StageAvatar
              color={winnerPlayer.avatarColor}
              icon={winnerPlayer.avatarIcon}
              size={44}
            />
          ) : (
            <Crown size={34} color={STAGE.ochre} aria-hidden="true" />
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(18px, 2.7vh, 30px)",
                  fontWeight: 900,
                  lineHeight: 1.1,
                  color: STAGE.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  minWidth: 0,
                }}
              >
                {winnerLabel}
              </span>
              {winnerTeam &&
              reveal.winnerName &&
              reveal.winnerTeamName &&
              reveal.winnerName !== reveal.winnerTeamName ? (
                <SquadPill
                  name={winnerTeam.name}
                  color={winnerTeam.color}
                  fontSize="clamp(11px, 1.4vh, 16px)"
                />
              ) : null}
              {winnerStreak >= 2 ? (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                    flexShrink: 0,
                    color: STAGE.ochre,
                    fontSize: "clamp(11px, 1.4vh, 16px)",
                    fontWeight: 900,
                    whiteSpace: "nowrap",
                    ...TABULAR,
                  }}
                >
                  <Flame size={16} aria-hidden="true" />
                  {winnerStreak} in a row
                </span>
              ) : null}
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "4px 8px",
                marginTop: 5,
                minWidth: 0,
              }}
            >
              {breakdownParts.length > 0 ? (
                breakdownParts.map((part) => (
                  <span key={part} style={miniChipStyle}>
                    {part}
                  </span>
                ))
              ) : (
                <span style={miniChipStyle}>
                  {reveal.isSteal ? "Stolen riddle" : "Solved"}
                </span>
              )}
              {winningGuess &&
              winningGuess.toLowerCase() !==
                reveal.answer.trim().toLowerCase() ? (
                <span style={miniChipStyle}>“{winningGuess}”</span>
              ) : null}
            </div>
          </div>

          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div
              style={{
                fontSize: "clamp(24px, 4vh, 44px)",
                fontWeight: 900,
                lineHeight: 1,
                color: STAGE.ochre,
                ...TABULAR,
              }}
            >
              +{reveal.pointsAwarded}
            </div>
            <div
              style={{
                fontSize: "clamp(10px, 1.2vh, 14px)",
                fontWeight: 900,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: STAGE.ochre,
              }}
            >
              points
            </div>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            padding:
              "clamp(10px, 1.3vh, 16px) clamp(14px, 1.6vw, 22px)",
            borderRadius: 20,
            background: STAGE.card,
            border: `1px dashed ${STAGE.borderStrong}`,
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          <span
            style={{ color: STAGE.plum, display: "inline-flex" }}
            aria-hidden="true"
          >
            <JokerIcon size={24} />
          </span>
          <span
            style={{
              fontSize: "clamp(14px, 1.95vh, 22px)",
              fontWeight: 800,
              color: STAGE.muted,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {reveal.outcome === "skipped"
              ? "Riddle skipped by the host — no points on the board."
              : "Nobody cracked it — the Joker keeps the point this round."}
          </span>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: finished                                                            */
/* -------------------------------------------------------------------------- */

interface PodiumEntryView {
  key: string;
  name: string;
  score: number;
  rank: number;
  sub: string;
  teamColor: string | null;
  avatarColor: string | null;
  avatarIcon: string | null;
}

function toTeamEntry(team: RiddlesTeamView): Omit<PodiumEntryView, "rank"> {
  return {
    key: team.id,
    name: team.name,
    score: team.score,
    sub: `${team.memberNames.length} ${
      team.memberNames.length === 1 ? "player" : "players"
    } · ${team.solves} solved${
      team.steals > 0 ? ` · ${team.steals} steals` : ""
    }`,
    teamColor: team.color,
    avatarColor: null,
    avatarIcon: null,
  };
}

function toPlayerEntry(player: RiddlesParticipantSummary): Omit<PodiumEntryView, "rank"> {
  return {
    key: player.participantId,
    name: player.name,
    score: player.score,
    sub: `${player.solves} solved${
      player.steals > 0 ? ` · ${player.steals} steals` : ""
    }${player.bestStreak >= 2 ? ` · best ${player.bestStreak} streak` : ""}`,
    teamColor: null,
    avatarColor: player.avatarColor,
    avatarIcon: player.avatarIcon,
  };
}

function PodiumSlot({
  place,
  tone,
  glow,
  icon,
  plinthHeight,
  entry,
  delayMs,
}: {
  place: number;
  tone: string;
  glow: string;
  icon: ReactNode;
  plinthHeight: string;
  entry: PodiumEntryView | null;
  delayMs: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: "clamp(6px, 1vh, 12px)",
        minWidth: 0,
        minHeight: 0,
      }}
    >
      {entry ? (
        <div
          className="rdl-stage-pop"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(2px, 0.45vh, 6px)",
            minWidth: 0,
            maxWidth: "100%",
            animationDelay: `${delayMs}ms`,
          }}
        >
          <span
            style={{ color: tone, display: "inline-flex" }}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              maxWidth: "100%",
              minWidth: 0,
            }}
          >
            {entry.teamColor ? (
              <span
                aria-hidden="true"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 6,
                  background: entry.teamColor,
                  border: "2px solid rgba(255, 255, 255, 0.24)",
                  flexShrink: 0,
                }}
              />
            ) : entry.avatarColor && entry.avatarIcon ? (
              <StageAvatar
                color={entry.avatarColor}
                icon={entry.avatarIcon}
                size={38}
              />
            ) : null}
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(18px, 2.85vh, 34px)",
                fontWeight: 900,
                lineHeight: 1.1,
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {entry.name}
            </span>
          </div>
          <span
            style={{
              fontSize:
                place === 1
                  ? "clamp(40px, 7vh, 80px)"
                  : "clamp(32px, 5.4vh, 62px)",
              fontWeight: 900,
              lineHeight: 1,
              color: tone,
              ...TABULAR,
            }}
          >
            {entry.score}
          </span>
          <span
            style={{
              fontSize: "clamp(11px, 1.45vh, 18px)",
              fontWeight: 700,
              color: STAGE.muted,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {entry.sub}
          </span>
        </div>
      ) : null}
      <div
        style={{
          width: "100%",
          height: plinthHeight,
          borderRadius: "18px 18px 14px 14px",
          background: `linear-gradient(180deg, ${glow}, transparent)`,
          border: `2px solid ${tone}`,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          paddingTop: "clamp(6px, 1vh, 12px)",
          boxSizing: "border-box",
          minHeight: 0,
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontSize: "clamp(24px, 4vh, 48px)",
            fontWeight: 900,
            lineHeight: 1,
            color: tone,
            ...TABULAR,
          }}
        >
          {place}
        </span>
      </div>
    </div>
  );
}

function FinishedPhase({ view }: { view: RiddlesStageView }) {
  const showTeams = view.mode === "teams" && view.teams.length > 0;
  const teams = useMemo(() => sortTeams(view.teams), [view.teams]);
  const players = useMemo(() => sortPlayers(view.players), [view.players]);

  const ordered = showTeams ? teams.map(toTeamEntry) : players.map(toPlayerEntry);
  const tieRankList = tieRanks(ordered.map((entry) => entry.score));
  const rawLeaders = ordered.filter((_, idx) => (tieRankList[idx] ?? idx + 1) === 1);
  const scoreless = (rawLeaders[0]?.score ?? 0) <= 0;
  // Scoreless matches fall back to positional places so nobody gets gold at 0 pts.
  const entries: PodiumEntryView[] = ordered.map((entry, idx) => ({
    ...entry,
    rank: scoreless ? idx + 1 : (tieRankList[idx] ?? idx + 1),
  }));
  const leaders = entries.filter((entry) => entry.rank === 1);

  const first = entries[0] ?? null;
  const second = entries[1] ?? null;
  const third = entries[2] ?? null;
  const rest = entries.slice(3);

  const slotLook = (
    entry: PodiumEntryView | null,
    fallbackPlace: number,
    iconSize: number,
  ): { place: number; tone: string; glow: string; icon: ReactNode } => {
    const place = entry?.rank ?? fallbackPlace;
    if (place === 1 && !scoreless) {
      return {
        place,
        tone: STAGE.ochre,
        glow: "rgba(231, 180, 78, 0.3)",
        icon: <Crown size={iconSize} />,
      };
    }
    if (place === 2) {
      return {
        place,
        tone: STAGE.cobalt,
        glow: "rgba(123, 159, 224, 0.26)",
        icon: <Medal size={iconSize} />,
      };
    }
    if (place === 3) {
      return {
        place,
        tone: "#F0A58E",
        glow: "rgba(224, 90, 58, 0.26)",
        icon: <Medal size={iconSize} />,
      };
    }
    return {
      place,
      tone: "#C9C4BB",
      glow: "rgba(201, 196, 187, 0.22)",
      icon: <Medal size={iconSize} />,
    };
  };
  const firstSlot = slotLook(first, 1, 46);
  const secondSlot = slotLook(second, 2, 38);
  const thirdSlot = slotLook(third, 3, 36);

  const awards = view.awards;

  return (
    <div
      className="rdl-stage-pop"
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vh, 14px)",
        alignItems: "stretch",
        minWidth: 0,
      }}
    >
      {/* Header */}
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
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(8px, 0.9vw, 14px)",
            minWidth: 0,
          }}
        >
          <JokerMedallion size={48} iconSize={28} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "clamp(11px, 1.3vh, 16px)",
                fontWeight: 900,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                color: STAGE.ochre,
                whiteSpace: "nowrap",
              }}
            >
              Final Podium · {view.modeLabel}
            </div>
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(24px, 4vh, 46px)",
                fontWeight: 900,
                lineHeight: 1.04,
                letterSpacing: "-0.02em",
                color: STAGE.text,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: "min(56vw, 760px)",
              }}
            >
              {first
                ? scoreless
                  ? "Nobody Cracked the Board!"
                  : leaders.length > 1
                    ? `${leaders.map((entry) => entry.name).join(" & ")} Share the Crown!`
                    : `${first.name} Takes the Crown!`
                : "Riddle Me This — That's a Wrap!"}
            </div>
          </div>
        </div>

        {view.summaryText ? (
          <div
            style={{
              maxWidth: "40%",
              padding:
                "clamp(6px, 0.9vh, 12px) clamp(10px, 1.2vw, 18px)",
              borderRadius: 16,
              background: TINT.ochreBg,
              border: `1px solid ${TINT.ochreBorder}`,
              color: STAGE.text,
              fontSize: "clamp(12px, 1.55vh, 18px)",
              fontWeight: 700,
              textAlign: "right",
              flexShrink: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {view.summaryText}
          </div>
        ) : (
          <StageChip tone="plum" style={{ flexShrink: 0 }}>
            <ListChecks size={17} aria-hidden="true" />
            {view.totalRiddles} riddles played
          </StageChip>
        )}
      </div>

      {/* Podium */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr) minmax(0, 1fr)",
          gap: "clamp(10px, 1.6vw, 24px)",
          alignItems: "end",
        }}
      >
        <PodiumSlot
          place={secondSlot.place}
          tone={secondSlot.tone}
          glow={secondSlot.glow}
          icon={secondSlot.icon}
          plinthHeight="clamp(84px, 18vh, 175px)"
          entry={second}
          delayMs={140}
        />
        <PodiumSlot
          place={firstSlot.place}
          tone={firstSlot.tone}
          glow={firstSlot.glow}
          icon={firstSlot.icon}
          plinthHeight="clamp(120px, 26vh, 260px)"
          entry={first}
          delayMs={0}
        />
        <PodiumSlot
          place={thirdSlot.place}
          tone={thirdSlot.tone}
          glow={thirdSlot.glow}
          icon={thirdSlot.icon}
          plinthHeight="clamp(64px, 14vh, 130px)"
          entry={third}
          delayMs={280}
        />
      </div>

      {/* Rest of the table */}
      {rest.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "clamp(6px, 0.8vw, 10px)",
            flexShrink: 0,
          }}
        >
          {rest.slice(0, 6).map((entry) => (
            <span
              key={entry.key}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "0.28em 0.8em",
                borderRadius: 999,
                background: STAGE.cardAlt,
                border: `1px solid ${STAGE.border}`,
                fontSize: "clamp(12px, 1.55vh, 18px)",
                fontWeight: 800,
                color: STAGE.text,
                whiteSpace: "nowrap",
                maxWidth: "clamp(180px, 22vw, 300px)",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              <span style={{ color: STAGE.muted, ...TABULAR }}>
                {entry.rank}
              </span>
              <span
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {entry.name}
              </span>
              <span style={{ color: STAGE.ochre, ...TABULAR }}>
                {entry.score}
              </span>
            </span>
          ))}
          {rest.length > 6 ? (
            <span
              style={{
                fontSize: "clamp(11px, 1.35vh, 16px)",
                fontWeight: 800,
                color: STAGE.muted,
                whiteSpace: "nowrap",
                ...TABULAR,
              }}
            >
              +{rest.length - 6} more
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Joker Awards */}
      {awards.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(awards.length, 6)}, minmax(0, 1fr))`,
            gap: "clamp(8px, 1vw, 14px)",
            flexShrink: 0,
          }}
        >
          {awards.slice(0, 6).map((award) => (
            <div
              key={award.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding:
                  "clamp(8px, 1.1vh, 14px) clamp(10px, 1vw, 16px)",
                borderRadius: 18,
                background: STAGE.card,
                border: `1px solid ${TINT.ochreBorder}`,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "clamp(10px, 1.2vh, 15px)",
                  fontWeight: 900,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: STAGE.ochre,
                  minWidth: 0,
                }}
              >
                <Award size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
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
                  fontSize: "clamp(17px, 2.3vh, 26px)",
                  fontWeight: 900,
                  lineHeight: 1.1,
                  color: STAGE.text,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {award.winnerName}
              </div>
              <div
                style={{
                  fontSize: "clamp(11px, 1.35vh, 16px)",
                  fontWeight: 700,
                  color: STAGE.muted,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {award.detail}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Stage view                                                                 */
/* -------------------------------------------------------------------------- */

export function RiddlesStageView({
  view,
  serverNow,
}: GameStageProps<RiddlesStageView>) {
  useEffect(() => {
    ensureRiddlesStyles();
  }, []);

  const countdown = useCountdown(view, serverNow);
  const isBattlePhase = view.phase === "answering" || view.phase === "reveal";

  return (
    <div
      className="rdl-stage"
      style={{
        height: "100%",
        maxHeight: "100%",
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vh, 14px)",
        padding:
          "clamp(8px, 1.4vh, 18px) clamp(14px, 2vw, 28px)",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 14% 0%, rgba(138, 59, 107, 0.34), transparent 46%), radial-gradient(circle at 88% 6%, rgba(231, 180, 78, 0.16), transparent 42%), var(--g-felt, #1C1815)",
        color: STAGE.text,
        fontFamily: FONT_BODY,
      }}
    >
      <style id="raucous-riddles-stage-styles">{STAGE_CSS}</style>

      {view.phase === "intro" ? <IntroPhase view={view} /> : null}

      {isBattlePhase ? (
        <>
          <StageHeader view={view} />
          {view.paused ? <PausedRibbon /> : null}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: "minmax(0, 2.05fr) minmax(0, 1fr)",
              gap: "clamp(10px, 1.4vw, 20px)",
              alignItems: "stretch",
            }}
          >
            {view.phase === "answering" ? (
              <AnsweringColumn view={view} countdown={countdown} />
            ) : (
              <RevealColumn view={view} />
            )}
            <StandingsRail view={view} />
          </div>
        </>
      ) : null}

      {view.phase === "finished" ? <FinishedPhase view={view} /> : null}
    </div>
  );
}
