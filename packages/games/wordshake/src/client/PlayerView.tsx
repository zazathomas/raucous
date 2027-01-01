import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { ActiveTimerPublic } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  Ban,
  Check,
  Clock,
  CornerDownLeft,
  Crown,
  Dices,
  Eraser,
  Flag,
  Hourglass,
  Keyboard,
  LayoutGrid,
  ListChecks,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCw,
  Ruler,
  Sparkles,
  Star,
  Timer,
  Trophy,
  Type,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import {
  WORDSHAKE_ROUND_TIMER_ID,
  WORDSHAKE_THEME_BONUS,
  areTilesAdjacent,
  boardIndexToVisualIndex,
  findWordPathOnBoard,
  formatWordShakeTile,
  normalizeWordShakeWord,
  spellWordFromPath,
  visualIndexToBoardIndex,
  wordshakeBasePoints,
  wordshakePraiseForWord,
  wordshakeTileValue,
  type WordShakeAction,
  type WordShakeLengthBucket,
  type WordShakePlayerStanding,
  type WordShakeSubmittedWordView,
  type WordShakeTeamStanding,
  type WordShakeView,
} from "../shared/index.js";
import { PALETTE, ensureWordShakeTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Formatting, timer & wake-lock hooks                                        */
/* -------------------------------------------------------------------------- */

function formatClock(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

interface RoundTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

function useRoundTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  fallbackDurationSec: number,
  viewPaused: boolean,
): RoundTimerState {
  const timer = timers.find((t) => t.timerId === WORDSHAKE_ROUND_TIMER_ID) ?? null;
  const [, setTick] = useState(0);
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

function useWakeLock(active: boolean): void {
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
/* Presentational primitives                                                  */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="wsh-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        minHeight: 320,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      {children}
    </div>
  );
}

function PlayerCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className="wsh-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 13, ...style }}
    >
      {children}
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  hint,
  tone = PALETTE.accent,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: PALETTE.accentSoft,
          color: tone,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="wsh-wrap" style={{ fontWeight: 800, fontSize: 15, color: PALETTE.ink }}>
          {title}
        </div>
        {hint ? (
          <div
            className="wsh-wrap"
            style={{ fontSize: 12.5, color: PALETTE.muted, lineHeight: 1.35, marginTop: 2 }}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AvatarBadge({
  color,
  icon,
  size = 32,
}: {
  color: string;
  icon: string;
  size?: number;
}) {
  const swatch = getAvatarColor(color);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: swatch.hex,
        color: swatch.textHex,
        border: `2.5px solid ${swatch.softHex}`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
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
        <OperativeAvatarSvg id={icon} />
      </span>
    </span>
  );
}

function scoringModeLabel(view: WordShakeView): string {
  return view.config.scoringMode === "unique_only" ? "Unique Only" : "Keep All Words";
}

function phaseLabel(phase: WordShakeView["phase"]): string {
  switch (phase) {
    case "ready":
      return "Get Ready";
    case "playing":
      return "Word Race";
    case "round_reveal":
      return "Round Reveal";
    case "final_podium":
      return "Final Podium";
    default:
      return "";
  }
}

function gridLabel(gridSize: number): string {
  return gridSize === 3 ? "3×3" : "4×4";
}

function rankBadgeStyle(rank: number, scoreless = false): CSSProperties {
  if (!scoreless && rank === 1) {
    return {
      background: PALETTE.ochre,
      color: "var(--g-on-ochre, #FFFFFF)",
      border: "1px solid #B8841A",
    };
  }
  if (rank === 2) {
    return {
      background: PALETTE.cardAlt,
      color: PALETTE.ink,
      border: `1px solid ${PALETTE.borderStrong}`,
    };
  }
  return {
    background: PALETTE.cream,
    color: PALETTE.muted,
    border: `1px solid ${PALETTE.border}`,
  };
}

function sortPlayerStandings(
  players: readonly WordShakePlayerStanding[],
): WordShakePlayerStanding[] {
  return [...players].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0) ||
      a.nickname.localeCompare(b.nickname),
  );
}

function sortTeamStandings(
  teams: readonly WordShakeTeamStanding[],
): WordShakeTeamStanding[] {
  return [...teams].sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0) ||
      a.teamName.localeCompare(b.teamName),
  );
}

/** Shared tie ranks by score equality, matching engine ordering/scores. */
function computeTieRanks(rows: readonly { totalScore: number }[]): number[] {
  let previousScore: number | undefined;
  let previousRank = 0;
  return rows.map((row, index) => {
    const rank =
      previousScore !== undefined && row.totalScore === previousScore
        ? previousRank
        : index + 1;
    previousScore = row.totalScore;
    previousRank = rank;
    return rank;
  });
}

function TopBar({
  view,
  onOpenLeaderboard,
}: {
  view: WordShakeView;
  onOpenLeaderboard?: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        padding: "0 2px",
        flexWrap: "wrap",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
        <span
          className="wsh-chip"
          style={{
            background: PALETTE.accentSoft,
            color: PALETTE.accentStrong,
            border: `1px solid ${PALETTE.accentBorder}`,
            padding: "5px 10px",
          }}
        >
          <Dices size={14} /> Word Shake
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
            minWidth: 0,
          }}
        >
          <span className="wsh-tabular">
            Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{phaseLabel(view.phase)}</span>
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {view.paused ? (
          <span
            className="wsh-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
            }}
          >
            <Pause size={12} /> Paused
          </span>
        ) : null}
        {onOpenLeaderboard ? (
          <button
            type="button"
            className="wsh-btn wsh-btn-ghost"
            onClick={onOpenLeaderboard}
            style={{ padding: "6px 12px", fontSize: 12, minHeight: 40 }}
          >
            <Trophy size={13} /> Scores
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Word chips                                                                 */
/* -------------------------------------------------------------------------- */

function MyWordChip({ entry }: { entry: WordShakeSubmittedWordView }) {
  return (
    <span
      className="wsh-chip wsh-tabular"
      style={{
        background: entry.isThemeBonus ? PALETTE.ochreSoft : PALETTE.cardAlt,
        color: PALETTE.ink,
        border: `1px solid ${entry.isThemeBonus ? PALETTE.ochreBorder : PALETTE.border}`,
        padding: "4px 10px",
      }}
    >
      {entry.isThemeBonus ? <Star size={11} color={PALETTE.ochre} /> : null}
      {!entry.isThemeBonus && entry.isRareWord ? <Sparkles size={11} color={PALETTE.plum} /> : null}
      <span style={{ fontWeight: 800, letterSpacing: "0.03em" }}>{entry.word.toUpperCase()}</span>
      <span
        style={{
          fontWeight: 800,
          color: entry.isThemeBonus ? "#8A6012" : PALETTE.accentStrong,
        }}
      >
        +{entry.points}
      </span>
    </span>
  );
}

function BreakdownWordChip({ entry }: { entry: WordShakeSubmittedWordView }) {
  const cancelled = entry.cancelled === true;
  const owners = entry.duplicateOwners?.filter((name) => name.trim().length > 0) ?? [];
  const title = cancelled
    ? owners.length > 0
      ? `Duplicate — also found by ${owners.join(", ")}`
      : "Duplicate — cancelled"
    : entry.isThemeBonus
      ? `Theme bonus (+${WORDSHAKE_THEME_BONUS})`
      : `Worth ${entry.points} pts`;

  return (
    <span
      className="wsh-chip wsh-tabular"
      title={title}
      style={{
        background: cancelled
          ? PALETTE.terracottaSoft
          : entry.isThemeBonus
            ? PALETTE.ochreSoft
            : PALETTE.cardAlt,
        color: cancelled ? PALETTE.rust : PALETTE.ink,
        border: `1px solid ${
          cancelled
            ? PALETTE.rust
            : entry.isThemeBonus
              ? PALETTE.ochreBorder
              : PALETTE.border
        }`,
        padding: "4px 10px",
      }}
    >
      {entry.isThemeBonus ? <Star size={11} color={PALETTE.ochre} /> : null}
      <span
        style={{
          fontWeight: 800,
          letterSpacing: "0.03em",
          textDecoration: cancelled ? "line-through" : "none",
        }}
      >
        {entry.word.toUpperCase()}
      </span>
      <span style={{ fontWeight: 800 }}>{cancelled ? "0 pts" : `+${entry.points}`}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Ready                                                               */
/* -------------------------------------------------------------------------- */

function ReadyPhase({
  view,
  dispatch,
}: {
  view: WordShakeView;
  dispatch: (a: WordShakeAction) => void;
}) {
  const lockRef = useRef(0);
  const [locking, setLocking] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const handleStart = () => {
    if (!view.canActAsGm) return;
    const now = Date.now();
    if (now - lockRef.current < 350) return;
    lockRef.current = now;
    setLocking(true);
    dispatch({ type: "gm_start_round", expectedPhase: "ready" });
    timeoutRef.current = window.setTimeout(() => setLocking(false), 500);
  };

  const uniqueOnly = view.config.scoringMode === "unique_only";
  const rules: Array<{ icon: ReactNode; title: string; text: string }> = [
    {
      icon: <Type size={16} />,
      title: "Three ways to trace",
      text: "Swipe across touching tiles in any direction, tap them one by one, or just type on a keyboard. No tile twice.",
    },
    {
      icon: <Zap size={16} />,
      title: "Longer words multiply",
      text: "Letter values add up, then multiply: 3–4L = 1×, 5L = 2×, 6L = 3×, 7L = 4×, 8+L = 5×.",
    },
    {
      icon: uniqueOnly ? <Users size={16} /> : <Check size={16} />,
      title: uniqueOnly ? "Unique Only — duplicates cancel" : "Keep All Words — full marks",
      text: uniqueOnly
        ? "If two or more players find the same word, it cancels out for everyone at reveal."
        : "Every valid word keeps its full score, even when friends find it too.",
    },
  ];
  if (view.packTitles.length > 0) {
    rules.push({
      icon: <Star size={16} />,
      title: `Theme bonus +${WORDSHAKE_THEME_BONUS} pts`,
      text: "Bonus theme words are hidden on every board — spot one for an extra +25 pts.",
    });
  }

  const metaChipStyle: CSSProperties = {
    background: PALETTE.cardAlt,
    color: PALETTE.ink,
    border: `1px solid ${PALETTE.border}`,
  };

  return (
    <>
      <PlayerCard style={{ borderTop: `5px solid ${PALETTE.accent}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <span
            aria-hidden="true"
            className="wsh-float"
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              background: PALETTE.accent,
              color: "#FFFFFF",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: `0 4px 0 ${PALETTE.accentShadow}`,
            }}
          >
            <Dices size={26} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              <span className="wsh-tabular">
                Round {view.roundNumber} of {view.totalRounds}
              </span>
            </div>
            <div
              className="wsh-display wsh-wrap"
              style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.1, marginTop: 2 }}
            >
              Shake the Board
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted, marginTop: 3 }}>
              Word Shake · {gridLabel(view.gridSize)} grid · {view.config.minWordLength}+ letters
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <span className="wsh-chip wsh-tabular" style={metaChipStyle}>
            <LayoutGrid size={12} /> {gridLabel(view.gridSize)} {view.gridSize === 4 ? "Classic" : "Sprint"}
          </span>
          <span className="wsh-chip wsh-tabular" style={metaChipStyle}>
            <Type size={12} /> {view.config.minWordLength}+ letters
          </span>
          <span className="wsh-chip wsh-tabular" style={metaChipStyle}>
            <Timer size={12} /> {view.config.roundSeconds}s
          </span>
          <span
            className="wsh-chip"
            style={{
              background: uniqueOnly ? PALETTE.accentSoft : PALETTE.sageSoft,
              color: uniqueOnly ? PALETTE.accentStrong : PALETTE.sage,
              border: `1px solid ${uniqueOnly ? PALETTE.accentBorder : PALETTE.sageBorder}`,
            }}
          >
            {uniqueOnly ? <Sparkles size={12} /> : <Check size={12} />} {scoringModeLabel(view)}
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
          {view.packTitles.length > 0 ? (
            view.packTitles.map((title) => (
              <span
                key={title}
                className="wsh-chip wsh-wrap"
                style={{
                  background: PALETTE.ochreSoft,
                  color: "#8A6012",
                  border: `1px solid ${PALETTE.ochreBorder}`,
                }}
              >
                <Star size={12} /> {title}
              </span>
            ))
          ) : (
            <span
              className="wsh-chip wsh-wrap"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              <Dices size={12} /> Classic Pure Dice — no bonus packs
            </span>
          )}
          {view.themeWordCountOnBoard > 0 ? (
            <span
              className="wsh-chip wsh-tabular"
              style={{
                background: PALETTE.ochreSoft,
                color: "#8A6012",
                border: `1px solid ${PALETTE.ochreBorder}`,
              }}
            >
              <Star size={12} /> {view.themeWordCountOnBoard} theme{" "}
              {view.themeWordCountOnBoard === 1 ? "word" : "words"} hidden
            </span>
          ) : null}
        </div>
      </PlayerCard>

      {view.canActAsGm ? (
        <PlayerCard style={{ background: PALETTE.accentSoft, borderColor: PALETTE.accentBorder, padding: 12, gap: 9 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 7,
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.accentStrong,
            }}
          >
            <Hourglass size={15} />
            You are hosting — shake the dice and start Round {view.roundNumber} when the room is
            ready.
          </div>
          <button
            type="button"
            className="wsh-btn wsh-btn-primary"
            onClick={handleStart}
            disabled={locking}
            style={{ width: "100%", minHeight: 52, padding: "12px 18px", fontSize: 16, fontWeight: 800 }}
          >
            <Dices size={18} /> Shake &amp; Start Round
          </button>
        </PlayerCard>
      ) : (
        <div
          className="wsh-card"
          style={{
            padding: 14,
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: PALETTE.cardAlt,
            borderColor: PALETTE.border,
          }}
        >
          <Hourglass size={17} color={PALETTE.muted} style={{ flexShrink: 0 }} />
          <span
            className="wsh-wrap"
            style={{ fontSize: 13, fontWeight: 700, color: PALETTE.muted, lineHeight: 1.4 }}
          >
            Waiting for the host to shake the board and start Round {view.roundNumber}…
          </span>
        </div>
      )}

      <PlayerCard>
        <SectionTitle
          icon={<ListChecks size={17} />}
          title="Quick Rules"
          hint="How the shaken grid round is scored."
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rules.map((rule) => (
            <div
              key={rule.title}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: "9px 11px",
                borderRadius: 13,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              <span style={{ color: PALETTE.accent, marginTop: 1, flexShrink: 0 }}>{rule.icon}</span>
              <div style={{ minWidth: 0 }}>
                <div className="wsh-wrap" style={{ fontSize: 13, fontWeight: 800, color: PALETTE.ink }}>
                  {rule.title}
                </div>
                <div
                  className="wsh-wrap"
                  style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, marginTop: 1, lineHeight: 1.4 }}
                >
                  {rule.text}
                </div>
              </div>
            </div>
          ))}
        </div>
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Playing                                                             */
/* -------------------------------------------------------------------------- */

type FeedbackTone = "good" | "theme" | "bad" | "info";

interface FeedbackState {
  tone: FeedbackTone;
  title: string;
  detail?: string;
  seq: number;
}

interface PendingSubmission {
  word: string;
  path: number[];
  timer: number;
}

function feedbackStyles(tone: FeedbackTone): { bg: string; border: string; fg: string } {
  switch (tone) {
    case "good":
      return { bg: PALETTE.accentSoft, border: PALETTE.accent, fg: PALETTE.accentStrong };
    case "theme":
      return { bg: PALETTE.ochreSoft, border: PALETTE.ochre, fg: "#8A6012" };
    case "bad":
      return { bg: PALETTE.terracottaSoft, border: PALETTE.rust, fg: PALETTE.rust };
    default:
      return { bg: PALETTE.cardAlt, border: PALETTE.border, fg: PALETTE.muted };
  }
}

function BoardOverlay({
  gridSize,
  rotation,
  path,
}: {
  gridSize: number;
  rotation: number;
  path: readonly number[];
}) {
  if (path.length === 0) return null;
  const points = path.map((idx) => {
    const vis = boardIndexToVisualIndex(idx, gridSize, rotation);
    const col = vis % gridSize;
    const row = Math.floor(vis / gridSize);
    return { x: col + 0.5, y: row + 0.5 };
  });
  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
  const strokeWidth = gridSize === 4 ? 0.16 : 0.18;
  return (
    <svg
      className="wsh-svg-overlay"
      viewBox={`0 0 ${gridSize} ${gridSize}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {points.length >= 2 ? (
        <polyline
          points={polyline}
          fill="none"
          stroke="#0A6650"
          strokeOpacity="0.88"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}

function HistogramCard({
  buckets,
  foundCount,
}: {
  buckets: readonly WordShakeLengthBucket[];
  foundCount: number;
}) {
  const totalPossible = buckets.reduce((sum, bucket) => sum + bucket.totalPossible, 0);
  return (
    <PlayerCard style={{ gap: 9, padding: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Word Lengths
        </span>
        <span
          className="wsh-chip wsh-tabular"
          style={{
            background: PALETTE.cardAlt,
            color: PALETTE.ink,
            border: `1px solid ${PALETTE.border}`,
            padding: "3px 9px",
            fontSize: 11,
          }}
        >
          <ListChecks size={12} />{" "}
          {totalPossible > 0 ? `${foundCount}/${totalPossible} found` : `${foundCount} found`}
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${Math.max(buckets.length, 1)}, minmax(0, 1fr))`,
          gap: 8,
          alignItems: "end",
        }}
      >
        {buckets.map((bucket) => {
          const ratio =
            bucket.totalPossible > 0 ? Math.min(1, bucket.myFound / bucket.totalPossible) : 0;
          const fillPct = bucket.myFound > 0 ? Math.max(14, Math.round(ratio * 100)) : 0;
          return (
            <div
              key={bucket.length}
              title={`${bucket.label}: found ${bucket.myFound} of ${bucket.totalPossible} possible`}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                minWidth: 0,
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: "100%",
                  maxWidth: 32,
                  height: 44,
                  borderRadius: 9,
                  background: PALETTE.cardAlt,
                  border: `1px solid ${PALETTE.border}`,
                  display: "flex",
                  alignItems: "flex-end",
                  overflow: "hidden",
                  padding: 2,
                  boxSizing: "border-box",
                }}
              >
                <div
                  style={{
                    width: "100%",
                    height: `${fillPct}%`,
                    borderRadius: 6,
                    background: PALETTE.accent,
                    transition: "height 180ms ease",
                  }}
                />
              </div>
              <span
                className="wsh-tabular"
                style={{ fontSize: 11.5, fontWeight: 800, color: PALETTE.ink }}
              >
                {bucket.label}
              </span>
              <span
                className="wsh-tabular"
                style={{ fontSize: 10.5, fontWeight: 700, color: PALETTE.muted }}
              >
                {bucket.myFound}/{bucket.totalPossible}
              </span>
            </div>
          );
        })}
      </div>
    </PlayerCard>
  );
}

function PlayingPhase({
  view,
  timer,
  dispatch,
}: {
  view: WordShakeView;
  timer: RoundTimerState;
  dispatch: (a: WordShakeAction) => void;
}) {
  const board = view.board;
  const gridSize = view.gridSize;
  const minWordLength = view.config.minWordLength;
  const canInput = view.canSubmit && !view.paused && !view.isModerating;
  const roundKey = `${view.roundNumber}:${view.roundVersion}`;

  /* ----------------------------- Input state ---------------------------- */

  const [rotation, setRotation] = useState(0);
  const [inputMode, setInputMode] = useState<"path" | "typed">("path");
  const [path, setPath] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const pathRef = useRef<number[]>([]);
  const typedRef = useRef("");
  const inputModeRef = useRef<"path" | "typed">("path");

  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const [flash, setFlash] = useState<{ kind: "good" | "bad"; indices: number[] } | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [burstOn, setBurstOn] = useState(false);
  const burstTimerRef = useRef<number | null>(null);

  const [endArmed, setEndArmed] = useState(false);
  const endTimerRef = useRef<number | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    moved: boolean;
    tapAction: "none" | "submit" | "pop";
  } | null>(null);
  const pendingRef = useRef<PendingSubmission | null>(null);
  const seenRef = useRef<{ roundKey: string; keys: Set<string> }>({
    roundKey: "",
    keys: new Set(),
  });

  const applyPath = (next: number[]) => {
    pathRef.current = next;
    setPath(next);
    typedRef.current = "";
    setTyped("");
    inputModeRef.current = "path";
    setInputMode("path");
  };

  const applyTyped = (next: string) => {
    typedRef.current = next;
    setTyped(next);
    inputModeRef.current = "typed";
    setInputMode("typed");
    pathRef.current = [];
    setPath([]);
  };

  const clearInput = () => {
    applyPath([]);
  };

  const showFeedback = (tone: FeedbackTone, title: string, detail?: string) => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setFeedback({ tone, title, detail, seq: Date.now() });
    feedbackTimerRef.current = window.setTimeout(
      () => setFeedback(null),
      tone === "bad" ? 1400 : 1550,
    );
  };

  const triggerFlash = (kind: "good" | "bad", indices: readonly number[]) => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setFlash({ kind, indices: [...indices] });
    flashTimerRef.current = window.setTimeout(() => setFlash(null), 540);
  };

  const triggerBurst = () => {
    if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
    setBurstOn(false);
    window.requestAnimationFrame(() => setBurstOn(true));
    burstTimerRef.current = window.setTimeout(() => setBurstOn(false), 680);
  };

  const submitWord = (rawWord: string, pathForSubmit?: readonly number[]) => {
    if (!canInput) return;
    const word = normalizeWordShakeWord(rawWord);
    const idxs = pathForSubmit ? [...pathForSubmit] : [];
    if (word.length === 0) return;
    if (word.length < minWordLength) {
      showFeedback("bad", "Too short", `${minWordLength}+ letters needed`);
      triggerFlash("bad", idxs);
      return;
    }
    if (view.myWords.some((entry) => entry.word === word)) {
      showFeedback("bad", "Already found!", word.toUpperCase());
      triggerFlash("bad", idxs);
      clearInput();
      return;
    }

    let validPath: number[] | undefined;
    if (idxs.length > 0 && spellWordFromPath(board, idxs) === word) {
      validPath = idxs;
    } else {
      validPath = findWordPathOnBoard(board, gridSize, word, false) ?? undefined;
    }
    if (!validPath) {
      showFeedback("bad", "Not on the board", word.toUpperCase());
      triggerFlash("bad", idxs);
      clearInput();
      return;
    }

    if (pendingRef.current) {
      if (pendingRef.current.word === word) return;
      window.clearTimeout(pendingRef.current.timer);
      pendingRef.current = null;
    }
    const timerId = window.setTimeout(() => {
      if (pendingRef.current && pendingRef.current.word === word) {
        pendingRef.current = null;
        // The server can reject for many reasons (round ended, paused, duplicate
        // race), so never claim the word is missing from the dictionary here.
        showFeedback("bad", "Word not accepted", word.toUpperCase());
        triggerFlash("bad", idxs);
      }
    }, 900);
    pendingRef.current = { word, path: [...validPath], timer: timerId };
    dispatch({ type: "submit_word", word, path: validPath });
    clearInput();
  };

  const submitCurrent = () => {
    if (!canInput) return;
    if (inputModeRef.current === "typed") {
      const word = normalizeWordShakeWord(typedRef.current);
      if (word.length === 0) return;
      const fullPath = findWordPathOnBoard(board, gridSize, word, false);
      if (word.length >= minWordLength && !fullPath) {
        showFeedback("bad", "Not on the board", word.toUpperCase());
        triggerFlash("bad", []);
        return;
      }
      submitWord(word, fullPath ?? undefined);
      return;
    }
    const cur = pathRef.current;
    if (cur.length === 0) return;
    submitWord(spellWordFromPath(board, cur), cur);
  };

  /* --------------------------- Derived preview -------------------------- */

  const typedPath =
    inputMode === "typed" ? (findWordPathOnBoard(board, gridSize, typed, true) ?? []) : [];
  const activePath = inputMode === "typed" ? typedPath : path;
  const previewWord =
    inputMode === "typed" ? normalizeWordShakeWord(typed) : spellWordFromPath(board, path);
  const previewLetters =
    inputMode === "typed"
      ? previewWord.split("").map((ch) => ch.toUpperCase())
      : path.map((idx) => formatWordShakeTile(board[idx] ?? ""));
  const previewPoints = previewWord.length > 0 ? wordshakeBasePoints(previewWord) : 0;
  const minLenMet = previewWord.length >= minWordLength;
  const pathIndexSet = new Set(activePath);
  const lastIndex = activePath.length > 0 ? activePath[activePath.length - 1]! : -1;

  /* --------------------------- Latest refs for events ------------------- */

  const actionsRef = useRef({
    applyPath,
    applyTyped,
    clearInput,
    submitCurrent,
    showFeedback,
    triggerFlash,
  });
  actionsRef.current = { applyPath, applyTyped, clearInput, submitCurrent, showFeedback, triggerFlash };

  /* --------------------------- Round reset / unmount -------------------- */

  useEffect(() => {
    setRotation(0);
    setFeedback(null);
    setFlash(null);
    setBurstOn(false);
    setEndArmed(false);
    dragRef.current = null;
    pathRef.current = [];
    setPath([]);
    typedRef.current = "";
    setTyped("");
    inputModeRef.current = "path";
    setInputMode("path");
    if (pendingRef.current) {
      window.clearTimeout(pendingRef.current.timer);
      pendingRef.current = null;
    }
    if (endTimerRef.current) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey]);

  useEffect(
    () => () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (burstTimerRef.current) window.clearTimeout(burstTimerRef.current);
      if (endTimerRef.current) window.clearTimeout(endTimerRef.current);
      if (pendingRef.current) window.clearTimeout(pendingRef.current.timer);
    },
    [],
  );

  /* ------------------------ Success detection via myWords --------------- */

  useEffect(() => {
    if (seenRef.current.roundKey !== roundKey) {
      seenRef.current = {
        roundKey,
        keys: new Set(view.myWords.map((w) => `${w.word}:${w.submittedAt}`)),
      };
      return;
    }
    const known = seenRef.current.keys;
    const fresh: WordShakeSubmittedWordView[] = [];
    for (const entry of view.myWords) {
      const key = `${entry.word}:${entry.submittedAt}`;
      if (!known.has(key)) {
        known.add(key);
        fresh.push(entry);
      }
    }
    if (fresh.length === 0) return;
    const latest = fresh[fresh.length - 1]!;
    const pending = pendingRef.current;
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingRef.current = null;
    }
    const praise =
      latest.praise && latest.praise.trim().length > 0
        ? latest.praise.trim()
        : wordshakePraiseForWord(latest.word, latest.isThemeBonus);
    const pointsText = `+${latest.points}`;
    if (latest.isThemeBonus) {
      actionsRef.current.showFeedback("theme", `THEME BONUS! ${pointsText}`, latest.word.toUpperCase());
    } else {
      actionsRef.current.showFeedback("good", `${praise} ${pointsText}`, latest.word.toUpperCase());
    }
    const flashPath = pending?.path ?? [];
    if (flashPath.length > 0) {
      actionsRef.current.triggerFlash("good", flashPath);
    }
    if (latest.isThemeBonus || latest.word.length >= 7 || flashPath.length >= 7) {
      triggerBurst();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, view.myWords]);

  /* --------------------------- Keyboard input --------------------------- */

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (view.phase !== "playing" || !canInput) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (event.key === "Escape") {
        event.preventDefault();
        actionsRef.current.clearInput();
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        if (inputModeRef.current === "typed") {
          const next = typedRef.current.slice(0, -1);
          if (next.length === 0) actionsRef.current.clearInput();
          else actionsRef.current.applyTyped(next);
        } else {
          const cur = pathRef.current;
          if (cur.length > 0) actionsRef.current.applyPath(cur.slice(0, -1));
        }
        return;
      }
      if (event.key === "Enter") {
        if (typedRef.current.length > 0 || pathRef.current.length > 0) {
          event.preventDefault();
          actionsRef.current.submitCurrent();
        }
        return;
      }
      if (event.key.length !== 1) return;
      const ch = event.key.toLowerCase();
      if (ch < "a" || ch > "z") return;
      event.preventDefault();

      const base = inputModeRef.current === "typed" ? typedRef.current : "";
      if (base.length >= 16) return;
      const next = base + ch;
      const candidate = findWordPathOnBoard(board, gridSize, next, true);
      if (!candidate) {
        actionsRef.current.showFeedback("bad", "No path on board", next.toUpperCase());
        actionsRef.current.triggerFlash("bad", []);
        return;
      }
      actionsRef.current.applyTyped(next);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [view.phase, canInput, board, gridSize]);

  /* ----------------------------- Pointer input -------------------------- */

  const hitTestTile = (clientX: number, clientY: number, isDrag = false): number | null => {
    const grid = gridRef.current;
    if (!grid) return null;
    if (!isDrag && typeof document !== "undefined" && typeof document.elementFromPoint === "function") {
      const el = document.elementFromPoint(clientX, clientY);
      const cell = el?.closest?.("[data-wsh-tile]") as HTMLElement | null;
      if (cell && grid.contains(cell)) {
        const raw = cell.dataset.wshTile;
        const idx = raw !== undefined ? Number(raw) : Number.NaN;
        if (Number.isInteger(idx) && idx >= 0 && idx < board.length) return idx;
      }
    }
    // Inner-circle hit zone (~82% diameter = 0.41 radius) during drag so diagonal
    // swipes glide cleanly across tile corners without clipping orthogonal neighbors.
    const cells = grid.querySelectorAll<HTMLElement>("[data-wsh-tile]");
    let bestIdx: number | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestSize = 0;
    cells.forEach((cellEl) => {
      const rect = cellEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestSize = Math.min(rect.width, rect.height);
        const raw = cellEl.dataset.wshTile;
        const idx = raw !== undefined ? Number(raw) : Number.NaN;
        bestIdx = Number.isInteger(idx) ? idx : null;
      }
    });
    const maxRadiusRatio = isDrag ? 0.41 : 0.56;
    if (bestIdx !== null && bestSize > 0 && bestDist <= bestSize * maxRadiusRatio) return bestIdx;
    return null;
  };

  const handleGridPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!canInput) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const idx = hitTestTile(event.clientX, event.clientY);
    if (idx === null) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }

    const cur = inputModeRef.current === "path" ? pathRef.current : [];
    let tapAction: "none" | "submit" | "pop" = "none";
    if (cur.length > 0) {
      const last = cur[cur.length - 1]!;
      if (idx === last) {
        tapAction = spellWordFromPath(board, cur).length >= minWordLength ? "submit" : "none";
        applyPath(cur);
      } else if (cur.length >= 2 && idx === cur[cur.length - 2]) {
        tapAction = "pop";
        applyPath(cur.slice(0, -1));
      } else if (!cur.includes(idx) && areTilesAdjacent(last, idx, gridSize)) {
        applyPath([...cur, idx]);
      } else {
        applyPath([idx]);
      }
    } else {
      applyPath([idx]);
    }
    dragRef.current = { pointerId: event.pointerId, moved: false, tapAction };
  };

  const handleGridPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !canInput) return;
    if (drag.pointerId !== event.pointerId) return;
    const idx = hitTestTile(event.clientX, event.clientY, true);
    if (idx === null) return;
    const cur = pathRef.current;
    if (cur.length === 0) {
      applyPath([idx]);
      drag.moved = true;
      return;
    }
    const last = cur[cur.length - 1]!;
    if (idx === last) return;
    if (cur.length >= 2 && idx === cur[cur.length - 2]) {
      applyPath(cur.slice(0, -1));
      drag.moved = true;
      return;
    }
    if (!cur.includes(idx) && areTilesAdjacent(last, idx, gridSize)) {
      applyPath([...cur, idx]);
      drag.moved = true;
    }
  };

  const finishGridDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* ignore */
    }
    const cur = pathRef.current;
    const spelled = spellWordFromPath(board, cur);
    if (drag.moved) {
      if (spelled.length >= minWordLength) {
        submitWord(spelled, cur);
      }
      return;
    }
    if (drag.tapAction === "submit" && spelled.length >= minWordLength) {
      submitWord(spelled, cur);
    }
  };

  const handleGridPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  /* ------------------------------ GM actions ---------------------------- */

  const handlePauseToggle = () => {
    if (!view.canActAsGm || view.isModerating) return;
    dispatch({ type: "gm_pause_toggle" });
  };

  const handleEndRound = () => {
    if (!view.canActAsGm || view.isModerating) return;
    if (endArmed) {
      setEndArmed(false);
      if (endTimerRef.current) {
        window.clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
      dispatch({ type: "gm_end_round", expectedPhase: "playing" });
      return;
    }
    setEndArmed(true);
    endTimerRef.current = window.setTimeout(() => setEndArmed(false), 3000);
  };

  /* -------------------------------- Render ------------------------------ */

  const uniqueOnly = view.config.scoringMode === "unique_only";
  const urgent = timer.active && !timer.paused && timer.remainingMs <= 10000;
  const timeProgress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;
  const sortedWords = view.myWords
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.submittedAt - a.entry.submittedAt || b.index - a.index)
    .map((item) => item.entry);

  const feedbackLook = feedback ? feedbackStyles(feedback.tone) : null;

  return (
    <>
      {/* HUD */}
      <PlayerCard style={{ padding: "9px 11px", gap: 7 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
            <span
              className="wsh-chip wsh-tabular"
              style={{
                background: PALETTE.accentSoft,
                color: PALETTE.accentStrong,
                border: `1px solid ${PALETTE.accentBorder}`,
              }}
            >
              <LayoutGrid size={12} /> Round {view.roundNumber}/{view.totalRounds}
            </span>
            <span
              className="wsh-chip"
              style={{
                background: uniqueOnly ? PALETTE.accentSoft : PALETTE.sageSoft,
                color: uniqueOnly ? PALETTE.accentStrong : PALETTE.sage,
                border: `1px solid ${uniqueOnly ? PALETTE.accentBorder : PALETTE.sageBorder}`,
              }}
            >
              {uniqueOnly ? <Sparkles size={12} /> : <Check size={12} />} {scoringModeLabel(view)}
            </span>
            {view.themeWordCountOnBoard > 0 ? (
              <span
                className="wsh-chip wsh-tabular"
                style={{
                  background: PALETTE.ochreSoft,
                  color: "#8A6012",
                  border: `1px solid ${PALETTE.ochreBorder}`,
                }}
              >
                <Star size={12} /> {view.themeWordCountOnBoard} theme
              </span>
            ) : null}
          </div>

          <span
            role="timer"
            aria-label={`${Math.ceil(Math.max(0, timer.remainingMs) / 1000)}s remaining`}
            className={`wsh-tabular${urgent ? " wsh-clock-urgent" : ""}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 22,
              fontWeight: 900,
              lineHeight: 1,
              color: view.paused ? PALETTE.muted : urgent ? PALETTE.terracotta : PALETTE.ink,
              flexShrink: 0,
            }}
          >
            <Clock size={17} color={urgent ? PALETTE.terracotta : PALETTE.muted} />
            {formatClock(timer.remainingMs)}
          </span>
        </div>

        <div
          aria-hidden="true"
          style={{
            height: 6,
            borderRadius: 999,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${timeProgress * 100}%`,
              height: "100%",
              borderRadius: 999,
              background: urgent ? PALETTE.terracotta : PALETTE.accent,
              transition: "width 0.12s linear",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
              {uniqueOnly ? "Potential" : "Score"}
            </span>
            <span
              className="wsh-tabular"
              style={{ fontSize: 22, fontWeight: 900, color: PALETTE.accentStrong, lineHeight: 1 }}
            >
              {view.myTentativePoints}
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>pts</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
            {view.myTeamName ? (
              <span
                className="wsh-chip wsh-wrap"
                style={{
                  background: PALETTE.cobaltSoft,
                  color: PALETTE.cobalt,
                  border: `1px solid ${PALETTE.cobaltBorder}`,
                }}
              >
                <Users size={12} /> {view.myTeamName}
              </span>
            ) : null}
            <span
              className="wsh-chip wsh-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.ink,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              {view.myWords.length} {view.myWords.length === 1 ? "word" : "words"}
            </span>
          </div>
        </div>
      </PlayerCard>

      {view.paused ? (
        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            flexWrap: "wrap",
            padding: "8px 12px",
            borderRadius: 14,
            background: PALETTE.ochreSoft,
            border: `1.5px solid ${PALETTE.ochreBorder}`,
            color: "#8A6012",
            fontSize: 12.5,
            fontWeight: 800,
          }}
        >
          <Pause size={15} /> Round paused — the timer is frozen. Input is locked until the host
          resumes.
        </div>
      ) : null}

      {!view.isCompeting ? (
        <div
          className="wsh-card"
          style={{
            padding: "8px 12px",
            fontSize: 12.5,
            fontWeight: 700,
            color: PALETTE.muted,
            lineHeight: 1.45,
          }}
        >
          <strong>Hosting this round.</strong> You are in moderating mode, so the board is for
          reference — open the Host view to watch live words come in.
        </div>
      ) : null}

      {/* Live preview + praise bar */}
      <div
        role="status"
        aria-live="polite"
        className="wsh-card"
        style={{
          padding: "7px 12px",
          minHeight: 48,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          background: feedbackLook ? feedbackLook.bg : PALETTE.card,
          borderColor: feedbackLook ? feedbackLook.border : PALETTE.border,
          borderWidth: feedbackLook ? 1.5 : undefined,
        }}
      >
        {feedback && feedbackLook ? (
          <div
            key={feedback.seq}
            className="wsh-praise"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              width: "100%",
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                className="wsh-display wsh-wrap"
                style={{
                  fontSize: 19,
                  fontWeight: 900,
                  lineHeight: 1.1,
                  color: feedbackLook.fg,
                }}
              >
                {feedback.title}
              </div>
              {feedback.detail ? (
                <div
                  className="wsh-wrap"
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    color: PALETTE.muted,
                    marginTop: 2,
                  }}
                >
                  {feedback.detail}
                </div>
              ) : null}
            </div>
            <span style={{ color: feedbackLook.fg, flexShrink: 0 }} aria-hidden="true">
              {feedback.tone === "bad" ? (
                <X size={20} />
              ) : feedback.tone === "theme" ? (
                <Star size={20} />
              ) : (
                <Sparkles size={20} />
              )}
            </span>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              width: "100%",
              minWidth: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
              {previewLetters.length > 0 ? (
                <span
                  className="wsh-display wsh-wrap"
                  style={{
                    fontSize: 20,
                    fontWeight: 900,
                    letterSpacing: "0.1em",
                    color: minLenMet ? PALETTE.accentStrong : PALETTE.ink,
                    lineHeight: 1.15,
                    minWidth: 0,
                  }}
                >
                  {previewLetters.join(" ")}
                </span>
              ) : (
                <span
                  className="wsh-wrap"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: PALETTE.muted,
                    lineHeight: 1.35,
                  }}
                >
                  <Keyboard size={14} /> Swipe, tap, or type a word…
                </span>
              )}
            </div>
            {previewWord.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-end",
                  gap: 2,
                  flexShrink: 0,
                }}
              >
                <span
                  className="wsh-tabular"
                  style={{
                    fontSize: 17,
                    fontWeight: 900,
                    color: minLenMet ? PALETTE.accentStrong : PALETTE.muted,
                    lineHeight: 1,
                  }}
                >
                  +{previewPoints} pts
                </span>
                <span
                  className="wsh-tabular"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: minLenMet ? PALETTE.sage : PALETTE.muted,
                  }}
                >
                  {minLenMet
                    ? previewWord.length >= 5
                      ? `${previewWord.length}L multiplier ${previewWord.length === 5 ? "2×" : previewWord.length === 6 ? "3×" : previewWord.length === 7 ? "4×" : "5×"}`
                      : "Ready to submit"
                    : `${previewWord.length}/${minWordLength} letters`}
                </span>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Board + action strip */}
      <div
        key={roundKey}
        className={`wsh-board-wrap${burstOn ? " wsh-shake-burst" : ""}`}
      >
        <div
          ref={gridRef}
          className={`wsh-board-grid${canInput ? "" : " wsh-board-grid--static"}`}
          data-grid={String(gridSize)}
          role="grid"
          aria-label={`Letter board ${gridSize} by ${gridSize}`}
          style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}
          onPointerDown={handleGridPointerDown}
          onPointerMove={handleGridPointerMove}
          onPointerUp={finishGridDrag}
          onPointerCancel={handleGridPointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        >
          {Array.from({ length: gridSize * gridSize }, (_unused, visualIndex) => {
            const boardIndex = visualIndexToBoardIndex(visualIndex, gridSize, rotation);
            const tile = board[boardIndex] ?? "";
            const display = formatWordShakeTile(tile);
            const value = wordshakeTileValue(tile);
            const isSelected = pathIndexSet.has(boardIndex);
            const isLast = boardIndex === lastIndex;
            const flashGood = flash?.kind === "good" && flash.indices.includes(boardIndex);
            const flashBad = flash?.kind === "bad" && flash.indices.includes(boardIndex);
            const tileClass = [
              "wsh-tile",
              isSelected ? "wsh-tile--selected" : "",
              isLast ? "wsh-tile--last" : "",
              flashGood ? "wsh-tile--flash-good" : "",
              flashBad ? "wsh-tile--flash-bad" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={`${boardIndex}-${visualIndex}`}
                type="button"
                className="wsh-board-cell"
                data-wsh-tile={boardIndex}
                tabIndex={-1}
                aria-disabled={canInput ? undefined : true}
                aria-label={`Tile ${display}, ${value} ${value === 1 ? "point" : "points"}${
                  isSelected ? ", selected" : ""
                }`}
                aria-pressed={isSelected}
              >
                <span className={tileClass}>
                  <span
                    className="wsh-tile-letter"
                    style={{ fontSize: display.length > 1 ? "0.7em" : "1em" }}
                  >
                    {display}
                  </span>
                  <span className="wsh-tile-value" aria-hidden="true">
                    {value}
                  </span>
                </span>
              </button>
            );
          })}
          <BoardOverlay gridSize={gridSize} rotation={rotation} path={activePath} />
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "stretch", minWidth: 0 }}>
        <button
          type="button"
          className="wsh-btn wsh-btn-ghost"
          onClick={() => setRotation((r) => (r + 1) % 4)}
          aria-label="Rotate board 90 degrees"
          style={{ flex: "0 0 auto", minHeight: 44, padding: "9px 11px", fontSize: 12.5 }}
        >
          <RotateCw size={15} /> Rotate
        </button>
        <button
          type="button"
          className="wsh-btn wsh-btn-ghost"
          onClick={clearInput}
          disabled={!canInput || previewWord.length === 0}
          style={{ flex: "0 0 auto", minHeight: 44, padding: "9px 11px", fontSize: 12.5 }}
        >
          <Eraser size={15} /> Clear
        </button>
        <button
          type="button"
          className="wsh-btn wsh-btn-primary"
          onClick={submitCurrent}
          disabled={!canInput || !minLenMet}
          style={{ flex: 1, minHeight: 44, padding: "9px 14px", fontSize: 14, fontWeight: 800 }}
        >
          <CornerDownLeft size={16} /> Submit
        </button>
      </div>

      {view.canActAsGm && !view.isModerating ? (
        <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
          <button
            type="button"
            className="wsh-btn wsh-btn-ochre"
            onClick={handlePauseToggle}
            style={{ flex: 1, minHeight: 44, padding: "9px 12px", fontSize: 13 }}
          >
            {view.paused ? <Play size={15} /> : <Pause size={15} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className={`wsh-btn${endArmed ? " wsh-btn-armed" : " wsh-btn-danger"}`}
            onClick={handleEndRound}
            aria-label={endArmed ? "Confirm end round" : "End round"}
            style={{ flex: 1, minHeight: 44, padding: "9px 12px", fontSize: 13 }}
          >
            {endArmed ? (
              <>
                <Check size={15} /> Confirm End Round
              </>
            ) : (
              <>
                <Flag size={15} /> End Round
              </>
            )}
          </button>
        </div>
      ) : null}

      <HistogramCard buckets={view.lengthBuckets} foundCount={view.myWords.length} />

      {/* My found words strip */}
      <PlayerCard style={{ gap: 9, padding: 12 }}>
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
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Your Words
          </span>
          <span
            className="wsh-chip wsh-tabular"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.ink,
              border: `1px solid ${PALETTE.border}`,
              padding: "3px 9px",
              fontSize: 11,
            }}
          >
            {view.myWords.length} found
          </span>
        </div>
        {sortedWords.length === 0 ? (
          <div
            className="wsh-wrap"
            style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.45 }}
          >
            No words yet — trace your first word on the board above. Newest finds land here first.
          </div>
        ) : (
          <div
            className="wsh-scroll"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              maxHeight: 150,
              overflowY: "auto",
              paddingRight: 2,
              minWidth: 0,
            }}
          >
            {sortedWords.map((entry) => (
              <MyWordChip key={`${entry.word}:${entry.submittedAt}`} entry={entry} />
            ))}
          </div>
        )}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Round Reveal                                                        */
/* -------------------------------------------------------------------------- */

function WordBreakdownList({ words }: { words: readonly WordShakeSubmittedWordView[] }) {
  if (words.length === 0) {
    return (
      <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
        No words found this round.
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
      {words.map((entry, index) => (
        <BreakdownWordChip key={`${entry.word}:${entry.submittedAt}:${index}`} entry={entry} />
      ))}
    </div>
  );
}

function StaticMiniBoard({ board, gridSize }: { board: readonly string[]; gridSize: number }) {
  const lettersLabel = board.map((tile) => formatWordShakeTile(tile)).join(", ");
  return (
    <div className="wsh-board-mini">
      <div
        className="wsh-board-wrap"
        role="img"
        aria-label={`Round board letters: ${lettersLabel}`}
      >
        <div
          className="wsh-board-grid wsh-board-grid--static"
          data-grid={String(gridSize)}
          style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: gridSize * gridSize }, (_unused, index) => {
            const tile = board[index] ?? "";
            const display = formatWordShakeTile(tile);
            const value = wordshakeTileValue(tile);
            return (
              <div key={index} className="wsh-board-cell" style={{ cursor: "default" }}>
                <span className="wsh-tile">
                  <span
                    className="wsh-tile-letter"
                    style={{ fontSize: display.length > 1 ? "0.7em" : "1em" }}
                  >
                    {display}
                  </span>
                  <span className="wsh-tile-value" aria-hidden="true">
                    {value}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PlayerRevealRow({
  standing,
  rank,
}: {
  standing: WordShakePlayerStanding;
  rank: number;
}) {
  const roundDelta = standing.roundScore;
  const isGold = rank === 1 && standing.totalScore > 0;
  return (
    <div
      style={{
        padding: "11px 12px",
        borderRadius: 16,
        background: isGold ? PALETTE.ochreSoft : PALETTE.cardAlt,
        border: `1px solid ${isGold ? PALETTE.ochreBorder : PALETTE.border}`,
        display: "flex",
        flexDirection: "column",
        gap: 9,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
        <span
          className="wsh-tabular"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            fontWeight: 900,
            flexShrink: 0,
            ...rankBadgeStyle(rank, standing.totalScore <= 0),
          }}
        >
          {rank}
        </span>
        <AvatarBadge color={standing.avatarColor} icon={standing.avatarIcon} size={30} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            className="wsh-wrap"
            style={{ fontSize: 14, fontWeight: 800, color: PALETTE.ink, lineHeight: 1.2 }}
          >
            {standing.nickname}
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}>
            {standing.teamName ? `${standing.teamName} · ` : ""}
            {standing.roundWordCount} {standing.roundWordCount === 1 ? "word" : "words"}
            {standing.connected ? "" : " · offline"}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            className="wsh-tabular"
            style={{ fontSize: 16, fontWeight: 900, color: PALETTE.ink, lineHeight: 1 }}
          >
            {standing.totalScore}
            <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginLeft: 3 }}>
              pts
            </span>
          </div>
          {roundDelta !== null ? (
            <div
              className="wsh-tabular"
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                color: roundDelta > 0 ? PALETTE.accentStrong : PALETTE.muted,
                marginTop: 2,
              }}
            >
              {roundDelta > 0 ? `+${roundDelta}` : "+0"} this round
            </div>
          ) : null}
        </div>
      </div>
      <WordBreakdownList words={standing.words ?? []} />
    </div>
  );
}

function TeamRevealRow({
  team,
  rank,
}: {
  team: WordShakeTeamStanding;
  rank: number;
}) {
  const swatch = getAvatarColor(team.color);
  const roundDelta = team.roundScore;
  return (
    <div
      style={{
        padding: "11px 12px",
        borderRadius: 16,
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        borderTop: `4px solid ${swatch.hex}`,
        display: "flex",
        flexDirection: "column",
        gap: 9,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
        <span
          className="wsh-tabular"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            fontWeight: 900,
            flexShrink: 0,
            ...rankBadgeStyle(rank, team.totalScore <= 0),
          }}
        >
          {rank}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            className="wsh-wrap"
            style={{ fontSize: 15, fontWeight: 800, color: PALETTE.ink, lineHeight: 1.2 }}
          >
            {team.teamName}
          </div>
          <div className="wsh-wrap" style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}>
            {team.memberNames.length > 0 ? team.memberNames.join(", ") : "No members"}
            {team.roundWordCount > 0
              ? ` · ${team.roundWordCount} ${team.roundWordCount === 1 ? "word" : "words"}`
              : ""}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            className="wsh-tabular"
            style={{ fontSize: 16, fontWeight: 900, color: PALETTE.ink, lineHeight: 1 }}
          >
            {team.totalScore}
            <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginLeft: 3 }}>
              pts
            </span>
          </div>
          {roundDelta !== null ? (
            <div
              className="wsh-tabular"
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                color: roundDelta > 0 ? PALETTE.accentStrong : PALETTE.muted,
                marginTop: 2,
              }}
            >
              {roundDelta > 0 ? `+${roundDelta}` : "+0"} this round
            </div>
          ) : null}
        </div>
      </div>
      <WordBreakdownList words={team.words ?? []} />
    </div>
  );
}

function RoundRevealPhase({
  view,
  dispatch,
}: {
  view: WordShakeView;
  dispatch: (a: WordShakeAction) => void;
}) {
  const reveal = view.reveal;
  const isTeams = view.config.mode === "teams";
  const isLastRound = view.roundNumber >= view.totalRounds;
  const lockRef = useRef(0);
  const [locking, setLocking] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const handleNext = () => {
    if (!view.canActAsGm) return;
    const now = Date.now();
    if (now - lockRef.current < 350) return;
    lockRef.current = now;
    setLocking(true);
    dispatch({ type: "gm_next", expectedPhase: "round_reveal" });
    timeoutRef.current = window.setTimeout(() => setLocking(false), 500);
  };

  const uniqueOnly = view.config.scoringMode === "unique_only";
  const sortedTeams = sortTeamStandings(reveal ? reveal.teamStandings : view.teams);
  const sortedPlayers = sortPlayerStandings(reveal ? reveal.standings : view.players);
  const revealScoreless =
    (sortedTeams.length > 0 && (sortedTeams[0]?.totalScore ?? 0) <= 0) ||
    (sortedTeams.length === 0 && sortedPlayers.length > 0 && (sortedPlayers[0]?.totalScore ?? 0) <= 0);
  const teamRanks = revealScoreless
    ? sortedTeams.map((_, index) => index + 1)
    : computeTieRanks(sortedTeams);
  const playerRanks = revealScoreless
    ? sortedPlayers.map((_, index) => index + 1)
    : computeTieRanks(sortedPlayers);

  const themeWords = reveal?.themeWordsOnBoard ?? [];
  const cancelled = reveal?.cancelledDuplicates ?? [];
  const missed = reveal?.missedTopWords ?? [];

  return (
    <>
      <PlayerCard style={{ borderTop: `5px solid ${PALETTE.accent}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <span
            aria-hidden="true"
            style={{
              width: 50,
              height: 50,
              borderRadius: 16,
              background: PALETTE.accentSoft,
              color: PALETTE.accentStrong,
              border: `1px solid ${PALETTE.accentBorder}`,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Dices size={24} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              <span className="wsh-tabular">
                Round {view.roundNumber} of {view.totalRounds}
              </span>{" "}
              · Round Reveal
            </div>
            <div
              className="wsh-display wsh-wrap"
              style={{ fontSize: 23, fontWeight: 900, lineHeight: 1.1, marginTop: 2 }}
            >
              Words on the Board
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted, marginTop: 3 }}>
              {reveal ? `${reveal.totalBoardWords} words hidden` : "Tallying the words"} ·{" "}
              {scoringModeLabel(view)}
            </div>
          </div>
        </div>

        {reveal ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
            {reveal.longestWordFound ? (
              <span
                className="wsh-chip wsh-wrap wsh-tabular"
                style={{
                  background: PALETTE.cobaltSoft,
                  color: PALETTE.cobalt,
                  border: `1px solid ${PALETTE.cobaltBorder}`,
                  flexWrap: "wrap",
                  maxWidth: "100%",
                  borderRadius: 12,
                }}
              >
                <Ruler size={12} style={{ flexShrink: 0 }} />
                <strong style={{ whiteSpace: "nowrap" }}>Longest:</strong>{" "}
                <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>
                  {reveal.longestWordFound.word.toUpperCase()}
                </span>{" "}
                <span style={{ whiteSpace: "nowrap" }}>+{reveal.longestWordFound.points}</span>
                <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>
                  · {reveal.longestWordFound.ownerName}
                </span>
              </span>
            ) : null}
            {reveal.highestScoringWord ? (
              <span
                className="wsh-chip wsh-wrap wsh-tabular"
                style={{
                  background: PALETTE.ochreSoft,
                  color: "#8A6012",
                  border: `1px solid ${PALETTE.ochreBorder}`,
                  flexWrap: "wrap",
                  maxWidth: "100%",
                  borderRadius: 12,
                }}
              >
                <Crown size={12} style={{ flexShrink: 0 }} />
                <strong style={{ whiteSpace: "nowrap" }}>Best:</strong>{" "}
                <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>
                  {reveal.highestScoringWord.word.toUpperCase()}
                </span>{" "}
                <span style={{ whiteSpace: "nowrap" }}>+{reveal.highestScoringWord.points}</span>
                <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>
                  · {reveal.highestScoringWord.ownerName}
                </span>
              </span>
            ) : null}
          </div>
        ) : null}
      </PlayerCard>

      {themeWords.length > 0 ? (
        <PlayerCard>
          <SectionTitle
            icon={<Star size={17} />}
            tone={PALETTE.ochre}
            title="Active Theme Words on Board"
            hint={`Each woven theme word was worth an extra +${WORDSHAKE_THEME_BONUS} pts.`}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {themeWords.map((item) => (
              <div
                key={item.word}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "9px 11px",
                  borderRadius: 13,
                  background: PALETTE.ochreSoft,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                  minWidth: 0,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      className="wsh-wrap"
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        letterSpacing: "0.04em",
                        color: PALETTE.ink,
                      }}
                    >
                      {item.word.toUpperCase()}
                    </span>
                    <span
                      className="wsh-chip wsh-tabular"
                      style={{
                        background: PALETTE.card,
                        color: "#8A6012",
                        border: `1px solid ${PALETTE.ochreBorder}`,
                        padding: "1px 7px",
                        fontSize: 10.5,
                      }}
                    >
                      +{WORDSHAKE_THEME_BONUS}
                    </span>
                  </div>
                  {item.hint ? (
                    <div
                      className="wsh-wrap"
                      style={{ fontSize: 11.5, fontWeight: 600, color: PALETTE.muted, marginTop: 2 }}
                    >
                      Hint: {item.hint}
                    </div>
                  ) : null}
                </div>
                <div
                  className="wsh-wrap"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: PALETTE.muted,
                    textAlign: "right",
                    maxWidth: "46%",
                    flexShrink: 0,
                  }}
                >
                  {item.foundBy.length > 0 ? (
                    item.foundBy.join(", ")
                  ) : (
                    <span style={{ color: PALETTE.rust }}>Nobody found it</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </PlayerCard>
      ) : null}

      {uniqueOnly && cancelled.length > 0 ? (
        <PlayerCard>
          <SectionTitle
            icon={<Ban size={17} />}
            tone={PALETTE.terracotta}
            title="Cancelled Duplicates"
            hint="Same word from more than one side — struck out and worth 0 pts for everyone."
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {cancelled.map((group) => (
              <div
                key={group.word}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  padding: "8px 11px",
                  borderRadius: 12,
                  background: PALETTE.terracottaSoft,
                  border: `1px solid ${PALETTE.rust}`,
                  minWidth: 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                  {group.isThemeBonus ? <Star size={12} color={PALETTE.ochre} /> : null}
                  <span
                    className="wsh-wrap wsh-tabular"
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      letterSpacing: "0.04em",
                      color: PALETTE.rust,
                      textDecoration: "line-through",
                    }}
                  >
                    {group.word.toUpperCase()}
                  </span>
                  <span
                    className="wsh-chip wsh-tabular"
                    style={{
                      background: PALETTE.card,
                      color: PALETTE.rust,
                      border: `1px solid ${PALETTE.rust}`,
                      padding: "1px 7px",
                      fontSize: 10.5,
                    }}
                  >
                    0 pts
                  </span>
                </div>
                <div
                  className="wsh-wrap"
                  style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted, minWidth: 0 }}
                >
                  Found by {group.foundBy.join(", ")}
                </div>
              </div>
            ))}
          </div>
        </PlayerCard>
      ) : null}

      <PlayerCard>
        <SectionTitle
          icon={<Trophy size={17} />}
          title="Standings & Words"
          hint={
            isTeams
              ? "Team word lists after duplicates resolved, with round delta and match total."
              : "Player word lists after duplicates resolved, with round delta and match total."
          }
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {isTeams
            ? sortedTeams.map((team, index) => (
                <TeamRevealRow
                  key={team.teamId}
                  team={team}
                  rank={teamRanks[index] ?? index + 1}
                />
              ))
            : sortedPlayers.map((standing, index) => (
                <PlayerRevealRow
                  key={standing.participantId}
                  standing={standing}
                  rank={playerRanks[index] ?? index + 1}
                />
              ))}
        </div>
      </PlayerCard>

      {missed.length > 0 ? (
        <PlayerCard>
          <SectionTitle
            icon={<Hourglass size={17} />}
            tone={PALETTE.cobalt}
            title="Top Missed Words"
            hint="High-value words nobody spotted — scan the board below to trace them."
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
            {missed.map((item) => (
              <span
                key={item.word}
                className="wsh-chip wsh-wrap wsh-tabular"
                title={item.hint ? `Hint: ${item.hint}` : undefined}
                style={{
                  background: item.isThemeBonus ? PALETTE.ochreSoft : PALETTE.cardAlt,
                  color: PALETTE.ink,
                  border: `1px solid ${item.isThemeBonus ? PALETTE.ochreBorder : PALETTE.border}`,
                }}
              >
                {item.isThemeBonus ? <Star size={11} color={PALETTE.ochre} /> : null}
                <span style={{ fontWeight: 800, letterSpacing: "0.03em" }}>
                  {item.word.toUpperCase()}
                </span>
                <span style={{ fontWeight: 800, color: PALETTE.accentStrong }}>+{item.points}</span>
              </span>
            ))}
          </div>
          {missed.some((item) => item.hint) ? (
            <div
              className="wsh-wrap"
              style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.45 }}
            >
              {missed
                .filter((item) => item.hint)
                .map((item) => `${item.word.toUpperCase()}: ${item.hint}`)
                .join(" · ")}
            </div>
          ) : null}
        </PlayerCard>
      ) : null}

      {view.board.length > 0 ? (
        <PlayerCard>
          <SectionTitle
            icon={<LayoutGrid size={17} />}
            title="Round Board"
            hint="Trace the missed words with your eyes."
          />
          <StaticMiniBoard board={view.board} gridSize={view.gridSize} />
        </PlayerCard>
      ) : null}

      {view.canActAsGm ? (
        <button
          type="button"
          className="wsh-btn wsh-btn-primary"
          onClick={handleNext}
          disabled={locking}
          style={{ width: "100%", minHeight: 52, padding: "12px 18px", fontSize: 16, fontWeight: 800 }}
        >
          {isLastRound ? (
            <>
              See Final Podium <Trophy size={18} />
            </>
          ) : (
            <>
              Next Round <ArrowRight size={18} />
            </>
          )}
        </button>
      ) : (
        <div
          className="wsh-card"
          style={{
            padding: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            background: PALETTE.cardAlt,
            fontSize: 13,
            fontWeight: 700,
            color: PALETTE.muted,
            textAlign: "center",
          }}
        >
          <Hourglass size={15} style={{ flexShrink: 0 }} />
          <span className="wsh-wrap">
            Waiting for the host to continue
            {isLastRound ? " to the final podium" : " to the next round"}…
          </span>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Final Podium                                                        */
/* -------------------------------------------------------------------------- */

function AwardTile({
  icon,
  label,
  value,
  sub,
  tone = PALETTE.accent,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  sub?: string;
  tone?: string;
}) {
  return (
    <div
      style={{
        padding: "11px 12px",
        borderRadius: 15,
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        display: "flex",
        flexDirection: "column",
        gap: 5,
        minWidth: 0,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: PALETTE.muted,
        }}
      >
        <span style={{ color: tone, display: "inline-flex" }}>{icon}</span>
        {label}
      </span>
      <span
        className="wsh-display wsh-wrap wsh-tabular"
        style={{ fontSize: 17, fontWeight: 900, color: PALETTE.ink, lineHeight: 1.15 }}
      >
        {value}
      </span>
      {sub ? (
        <span className="wsh-wrap" style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
          {sub}
        </span>
      ) : null}
    </div>
  );
}

function FinalPodiumPhase({
  view,
  dispatch,
  onOpenLeaderboard,
}: {
  view: WordShakeView;
  dispatch: (a: WordShakeAction) => void;
  onOpenLeaderboard?: () => void;
}) {
  const isTeams = view.config.mode === "teams";
  const sortedTeams = sortTeamStandings(view.teams);
  const sortedPlayers = sortPlayerStandings(view.players);
  const topScore = isTeams
    ? (sortedTeams[0]?.totalScore ?? 0)
    : (sortedPlayers[0]?.totalScore ?? 0);
  const scoreless = topScore <= 0;
  const teamRanks = scoreless
    ? sortedTeams.map((_, index) => index + 1)
    : computeTieRanks(sortedTeams);
  const playerRanks = scoreless
    ? sortedPlayers.map((_, index) => index + 1)
    : computeTieRanks(sortedPlayers);
  const winnerNames = scoreless
    ? []
    : isTeams
      ? sortedTeams
          .filter((team) => team.totalScore === topScore)
          .map((team) => team.teamName)
      : sortedPlayers
          .filter((player) => player.totalScore === topScore)
          .map((player) => player.nickname);
  const hasStandings = isTeams ? sortedTeams.length > 0 : sortedPlayers.length > 0;
  const awards = view.awards;
  const winnerLabel = awards?.winnerLabel;
  const noWinner = winnerLabel === "No winner" || scoreless;

  const lockRef = useRef(0);
  const [locking, setLocking] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  const handleRematch = () => {
    if (!view.canActAsGm) return;
    const now = Date.now();
    if (now - lockRef.current < 350) return;
    lockRef.current = now;
    setLocking(true);
    dispatch({ type: "gm_rematch" });
    timeoutRef.current = window.setTimeout(() => setLocking(false), 500);
  };

  return (
    <>
      <PlayerCard
        style={{
          alignItems: "center",
          textAlign: "center",
          background: scoreless ? PALETTE.cardAlt : PALETTE.ochreSoft,
          borderColor: scoreless ? PALETTE.border : PALETTE.ochreBorder,
          gap: 10,
        }}
      >
        <span
          aria-hidden="true"
          className="wsh-pop"
          style={{
            width: 62,
            height: 62,
            borderRadius: "50%",
            background: scoreless ? PALETTE.card : PALETTE.ochre,
            color: scoreless ? PALETTE.muted : "var(--g-on-ochre, #FFFFFF)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: scoreless ? "none" : "0 4px 0 #A87518",
          }}
        >
          <Trophy size={32} />
        </span>
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: scoreless ? PALETTE.muted : "#8A6012",
          }}
        >
          {noWinner
            ? "Game Result"
            : winnerNames.length > 1
              ? "Match Champions"
              : "Match Champion"}
        </div>
        {hasStandings ? (
          <>
            <div
              className="wsh-display wsh-wrap"
              style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.12, color: PALETTE.ink }}
            >
              {noWinner
                ? "No winner"
                : winnerNames.length > 0
                  ? winnerNames.join(" & ")
                  : "—"}
            </div>
            {noWinner && awards?.summary ? (
              <div className="wsh-wrap" style={{ fontSize: 13, fontWeight: 700, color: PALETTE.muted }}>
                {awards.summary}
              </div>
            ) : null}
            <div
              className="wsh-chip wsh-tabular"
              style={{
                background: PALETTE.card,
                color: PALETTE.ink,
                border: `1px solid ${scoreless ? PALETTE.border : PALETTE.ochreBorder}`,
                fontSize: 14,
                fontWeight: 800,
                padding: "6px 13px",
              }}
            >
              <Star size={14} color={scoreless ? PALETTE.muted : PALETTE.ochre} />{" "}
              {topScore} pts ·{" "}
              {view.totalRounds} {view.totalRounds === 1 ? "round" : "rounds"} · {scoringModeLabel(view)}
            </div>
            {isTeams && !scoreless ? (
              <div className="wsh-wrap" style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
                {sortedTeams
                  .filter((team) => team.totalScore === topScore)
                  .map((team) => team.memberNames.join(", "))
                  .join(" · ")}
              </div>
            ) : null}
          </>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Final scores are on the way…
          </div>
        )}
      </PlayerCard>

      {view.canActAsGm ? (
        <button
          type="button"
          className="wsh-btn wsh-btn-primary"
          onClick={handleRematch}
          disabled={locking}
          style={{ width: "100%", minHeight: 52, padding: "12px 18px", fontSize: 16, fontWeight: 800 }}
        >
          <RefreshCw size={17} /> Play Again
        </button>
      ) : (
        <div
          className="wsh-card"
          style={{
            padding: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            background: PALETTE.cardAlt,
            fontSize: 13,
            fontWeight: 700,
            color: PALETTE.muted,
            textAlign: "center",
          }}
        >
          <Hourglass size={15} style={{ flexShrink: 0 }} />
          <span className="wsh-wrap">Waiting for the host to start a rematch…</span>
        </div>
      )}

      {awards ? (
        <PlayerCard>
          <SectionTitle
            icon={<Award size={17} />}
            title="Match Awards"
            hint="Superlatives from across every round."
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
              gap: 10,
            }}
          >
            <AwardTile
              icon={<Ruler size={14} />}
              label="Longest Word"
              tone={PALETTE.cobalt}
              value={awards.longestWord ? awards.longestWord.word.toUpperCase() : "—"}
              sub={
                awards.longestWord
                  ? `+${awards.longestWord.points} pts · ${awards.longestWord.ownerName}`
                  : "No words found"
              }
            />
            <AwardTile
              icon={<Crown size={14} />}
              label="Best Word"
              tone={PALETTE.ochre}
              value={awards.bestWord ? awards.bestWord.word.toUpperCase() : "—"}
              sub={
                awards.bestWord
                  ? `+${awards.bestWord.points} pts · ${awards.bestWord.ownerName}`
                  : "No words found"
              }
            />
            <AwardTile
              icon={<Sparkles size={14} />}
              label="Most Unique Words"
              tone={PALETTE.accent}
              value={
                awards.mostUniqueWords ? `${awards.mostUniqueWords.count}` : "—"
              }
              sub={awards.mostUniqueWords ? awards.mostUniqueWords.ownerName : "No unique words"}
            />
            <AwardTile
              icon={<Repeat size={14} />}
              label="Most Cancelled Words"
              tone={PALETTE.terracotta}
              value={
                awards.mostCancelledWords ? `${awards.mostCancelledWords.count}` : "—"
              }
              sub={awards.mostCancelledWords ? awards.mostCancelledWords.ownerName : "No collisions"}
            />
          </div>
        </PlayerCard>
      ) : null}

      {hasStandings ? (
        <PlayerCard>
          <SectionTitle
            icon={<Trophy size={17} />}
            title="Final Standings"
            hint={isTeams ? "Teams ranked by total word points." : "Players ranked by total word points."}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {isTeams
              ? sortedTeams.map((team, index) => {
                  const swatch = getAvatarColor(team.color);
                  const rank = teamRanks[index] ?? index + 1;
                  const isGold = !scoreless && rank === 1;
                  return (
                    <div
                      key={team.teamId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 15,
                        background: isGold ? PALETTE.ochreSoft : PALETTE.cardAlt,
                        border: `1px solid ${isGold ? PALETTE.ochreBorder : PALETTE.border}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 12.5,
                          fontWeight: 900,
                          flexShrink: 0,
                          ...rankBadgeStyle(rank, scoreless),
                        }}
                      >
                        {rank}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 12,
                          height: 30,
                          borderRadius: 4,
                          background: swatch.hex,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          className="wsh-wrap"
                          style={{ fontSize: 14.5, fontWeight: 800, color: PALETTE.ink }}
                        >
                          {team.teamName}
                        </div>
                        <div
                          className="wsh-wrap"
                          style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}
                        >
                          {team.memberNames.length > 0 ? team.memberNames.join(", ") : "No members"}
                        </div>
                      </div>
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: 18,
                          fontWeight: 900,
                          color: PALETTE.ink,
                          flexShrink: 0,
                        }}
                      >
                        {team.totalScore}
                        <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginLeft: 3 }}>
                          pts
                        </span>
                      </span>
                    </div>
                  );
                })
              : sortedPlayers.map((player, index) => {
                  const rank = playerRanks[index] ?? index + 1;
                  const isGold = !scoreless && rank === 1;
                  return (
                    <div
                      key={player.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 15,
                        background: isGold ? PALETTE.ochreSoft : PALETTE.cardAlt,
                        border: `1px solid ${isGold ? PALETTE.ochreBorder : PALETTE.border}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 12.5,
                          fontWeight: 900,
                          flexShrink: 0,
                          ...rankBadgeStyle(rank, scoreless),
                        }}
                      >
                        {rank}
                      </span>
                      <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={32} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          className="wsh-wrap"
                          style={{ fontSize: 14.5, fontWeight: 800, color: PALETTE.ink }}
                        >
                          {player.nickname}
                        </div>
                        <div
                          className="wsh-wrap"
                          style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.muted }}
                        >
                          {player.teamName ? `${player.teamName} · ` : ""}
                          {player.bestWord
                            ? `Best: ${player.bestWord.word.toUpperCase()} (+${player.bestWord.points})`
                            : "No words found"}
                        </div>
                      </div>
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: 18,
                          fontWeight: 900,
                          color: PALETTE.ink,
                          flexShrink: 0,
                        }}
                      >
                        {player.totalScore}
                        <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginLeft: 3 }}>
                          pts
                        </span>
                      </span>
                    </div>
                  );
                })}
          </div>
        </PlayerCard>
      ) : null}

      {onOpenLeaderboard ? (
        <button
          type="button"
          className="wsh-btn wsh-btn-ghost"
          onClick={onOpenLeaderboard}
          style={{ padding: "9px 14px", fontSize: 13, minHeight: 44, alignSelf: "center" }}
        >
          <Trophy size={14} /> Open full leaderboard
        </button>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Main PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function WordShakePlayerView({
  view,
  timers,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<WordShakeView, WordShakeAction>) {
  useEffect(() => {
    ensureWordShakeTheme();
  }, []);

  useWakeLock(view.phase === "playing" && !view.paused);
  const roundTimer = useRoundTimer(
    timers,
    serverNow,
    view.config.roundSeconds,
    view.paused,
  );

  let body: ReactNode = null;
  switch (view.phase) {
    case "ready":
      body = <ReadyPhase view={view} dispatch={dispatch} />;
      break;
    case "playing":
      body = <PlayingPhase view={view} timer={roundTimer} dispatch={dispatch} />;
      break;
    case "round_reveal":
      body = <RoundRevealPhase view={view} dispatch={dispatch} />;
      break;
    case "final_podium":
      body = (
        <FinalPodiumPhase view={view} dispatch={dispatch} onOpenLeaderboard={onOpenLeaderboard} />
      );
      break;
    default:
      body = (
        <PlayerCard>
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for the next Word Shake moment…
          </div>
        </PlayerCard>
      );
  }

  return (
    <Scope>
      {view.phase !== "playing" ? (
        <TopBar view={view} onOpenLeaderboard={onOpenLeaderboard} />
      ) : null}
      {body}
    </Scope>
  );
}

export const PlayerView = WordShakePlayerView;
