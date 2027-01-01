import { getAvatarColor, getAvatarIcon } from "@raucous/shared";
import type { ActiveTimerPublic } from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { GameStageProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  Crown,
  Dices,
  Gift,
  Grid2x2,
  Lightbulb,
  ListChecks,
  Medal,
  Pause,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type {
  WordShakePlayerStanding,
  WordShakeSubmittedWordView,
  WordShakeTeamStanding,
  WordShakeView,
} from "../shared/index.js";
import {
  WORDSHAKE_ROUND_TIMER_ID,
  formatWordShakeTile,
  wordshakeTileValue,
} from "../shared/index.js";
import { ensureWordShakeTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local visual tokens                                                        */
/* -------------------------------------------------------------------------- */

const P = {
  felt: "var(--g-felt, #1C1815)",
  feltCard: "var(--g-felt-card, #27211C)",
  feltCardAlt: "var(--g-felt-card-alt, #312820)",
  feltBorder: "var(--g-felt-border, #3E342B)",
  feltText: "var(--g-felt-text, #F7F0E6)",
  feltMuted: "var(--g-felt-muted, #B9AA9A)",
  emerald: "var(--g-stage-sage, #57AE8E)",
  emeraldDeep: "var(--g-sage, #2D7A5E)",
  coral: "var(--g-stage-terracotta, #F0775F)",
  ochre: "var(--g-stage-ochre, #E7B44E)",
  cobalt: "var(--g-stage-cobalt, #7B9FE0)",
  tileFace: "var(--g-card, #FFFDF9)",
  tileInk: "var(--g-ink, #1F1A17)",
  tileMuted: "var(--g-muted, #6F635A)",
} as const;

const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

const TABULAR: CSSProperties = { fontVariantNumeric: "tabular-nums" };

const STAGE_CSS = `
@keyframes wshStageFloat {
  0%, 100% { transform: translateY(0) rotate(-2deg); }
  50% { transform: translateY(-10px) rotate(2deg); }
}
@keyframes wshStagePop {
  0% { transform: scale(0.92); opacity: 0.5; }
  60% { transform: scale(1.03); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes wshStagePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
.wsh-stage-float { animation: wshStageFloat 2.8s ease-in-out infinite; }
.wsh-stage-pop { animation: wshStagePop 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
.wsh-stage-pulse { animation: wshStagePulse 1.3s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .wsh-stage-float, .wsh-stage-pop, .wsh-stage-pulse { animation: none !important; }
}
`;

/* -------------------------------------------------------------------------- */
/* Timer hook                                                                 */
/* -------------------------------------------------------------------------- */

function formatSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}

function useStageTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  fallbackDurationSec: number,
  active: boolean,
): { remainingMs: number; totalMs: number; paused: boolean } {
  const timer = timers.find((t) => t.timerId === WORDSHAKE_ROUND_TIMER_ID) ?? null;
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

  if (!active) {
    return { remainingMs: 0, totalMs: fallbackDurationSec * 1000, paused: false };
  }
  if (!timer) {
    const fallbackMs = Math.max(0, fallbackDurationSec) * 1000;
    return { remainingMs: fallbackMs, totalMs: fallbackMs, paused: false };
  }
  const paused = timer.paused;
  const elapsed = paused ? 0 : Math.max(0, Date.now() - syncedAtRef.current);
  return {
    remainingMs: Math.max(0, timer.remainingMs - elapsed),
    totalMs: timer.durationMs > 0 ? timer.durationMs : fallbackDurationSec * 1000,
    paused,
  };
}

/* -------------------------------------------------------------------------- */
/* Small presentational pieces                                                */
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
  tone?: "neutral" | "emerald" | "coral" | "ochre" | "cobalt";
  style?: CSSProperties;
}) {
  const tones: Record<string, CSSProperties> = {
    neutral: {
      background: "rgba(255,255,255,0.06)",
      color: P.feltMuted,
      border: `1px solid ${P.feltBorder}`,
    },
    emerald: {
      background: "rgba(87, 174, 142, 0.2)",
      color: "#A9EDD3",
      border: "1px solid rgba(87, 174, 142, 0.5)",
    },
    coral: {
      background: "rgba(240, 119, 95, 0.2)",
      color: "#FFC4B3",
      border: "1px solid rgba(240, 119, 95, 0.5)",
    },
    ochre: {
      background: "rgba(231, 180, 78, 0.2)",
      color: "#F4D696",
      border: "1px solid rgba(231, 180, 78, 0.5)",
    },
    cobalt: {
      background: "rgba(123, 159, 224, 0.2)",
      color: "#BFD4FF",
      border: "1px solid rgba(123, 159, 224, 0.5)",
    },
  };
  return (
    <span
      className="wsh-chip"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.45em",
        padding: "0.32em 0.8em",
        borderRadius: 999,
        fontSize: "clamp(12px, 1.25vh, 17px)",
        fontWeight: 800,
        letterSpacing: "0.03em",
        lineHeight: 1.2,
        whiteSpace: "nowrap",
        maxWidth: "100%",
        ...tones[tone],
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
      className="wsh-felt-card"
      style={{
        background: P.feltCard,
        border: `1px solid ${P.feltBorder}`,
        borderRadius: 22,
        padding: "clamp(10px, 1.5vh, 18px) clamp(12px, 1.4vw, 20px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(6px, 1vh, 12px)",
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

function ColumnTitle({
  icon,
  title,
  right,
}: {
  icon: ReactNode;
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
        <span style={{ color: P.ochre, display: "inline-flex", flexShrink: 0 }}>{icon}</span>
        <span
          style={{
            fontSize: "clamp(12px, 1.2vw, 17px)",
            fontWeight: 900,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: P.feltText,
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

function StageTile({ letter, gridSize }: { letter: string; gridSize: number }) {
  const isQu = letter.toLowerCase() === "qu";
  const fontSize =
    gridSize === 4 ? "clamp(22px, 4.6vh, 54px)" : "clamp(34px, 7vh, 82px)";
  const valueSize = gridSize === 4 ? "clamp(9px, 1.35vh, 15px)" : "clamp(11px, 1.7vh, 19px)";
  return (
    <div
      className={`wsh-tile${isQu ? " wsh-tile-qu" : ""}`}
      aria-hidden="true"
      style={{
        position: "relative",
        aspectRatio: "1 / 1",
        width: "100%",
        height: "auto",
        borderRadius: 18,
        color: P.tileInk,
        fontSize,
        boxShadow: "0 6px 0 rgba(0, 0, 0, 0.34), 0 14px 28px rgba(0, 0, 0, 0.3)",
        minWidth: 0,
        minHeight: 0,
        boxSizing: "border-box",
        ...(isQu
          ? {
              background: "#FBF2DD",
              border: "2px solid #EBD39A",
            }
          : {}),
      }}
    >
      <span
        className="wsh-tile-letter"
        style={{ fontFamily: FONT_DISPLAY, fontWeight: 900 }}
      >
        {formatWordShakeTile(letter)}
      </span>
      <span className="wsh-tile-value wsh-tabular" style={{ fontSize: valueSize, ...TABULAR }}>
        {wordshakeTileValue(letter)}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sorting helpers                                                            */
/* -------------------------------------------------------------------------- */

function sortPlayers(players: readonly WordShakePlayerStanding[]): WordShakePlayerStanding[] {
  return [...players].sort((a, b) => {
    if (b.roundWordCount !== a.roundWordCount) return b.roundWordCount - a.roundWordCount;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.nickname.localeCompare(b.nickname);
  });
}

function sortTeams(teams: readonly WordShakeTeamStanding[]): WordShakeTeamStanding[] {
  return [...teams].sort((a, b) => {
    if (b.roundWordCount !== a.roundWordCount) return b.roundWordCount - a.roundWordCount;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.teamName.localeCompare(b.teamName);
  });
}

function sortByTotalPlayers(
  players: readonly WordShakePlayerStanding[],
): WordShakePlayerStanding[] {
  return [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const uniqueDelta = (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0);
    if (uniqueDelta !== 0) return uniqueDelta;
    return a.nickname.localeCompare(b.nickname);
  });
}

function sortByTotalTeams(teams: readonly WordShakeTeamStanding[]): WordShakeTeamStanding[] {
  return [...teams].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const uniqueDelta = (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0);
    if (uniqueDelta !== 0) return uniqueDelta;
    return a.teamName.localeCompare(b.teamName);
  });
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

/**
 * Live race tie ranks: ordering is round words first, then total score, so only
 * rows equal on both keys share a rank (and keep the rank-1 highlight).
 */
function computeRaceTieRanks(
  rows: readonly { roundWordCount: number; totalScore: number }[],
): number[] {
  let previousKey: string | undefined;
  let previousRank = 0;
  return rows.map((row, index) => {
    const key = `${row.roundWordCount}:${row.totalScore}`;
    const rank = previousKey !== undefined && key === previousKey ? previousRank : index + 1;
    previousKey = key;
    previousRank = rank;
    return rank;
  });
}

function topFindsForPlayer(player: WordShakePlayerStanding): WordShakeSubmittedWordView[] {
  const words = player.words ?? [];
  return [...words]
    .filter((w) => !w.cancelled)
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);
}

function topFindsForTeam(team: WordShakeTeamStanding): WordShakeSubmittedWordView[] {
  const words = team.words ?? [];
  return [...words]
    .filter((w) => !w.cancelled)
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);
}

/* -------------------------------------------------------------------------- */
/* Stage view                                                                 */
/* -------------------------------------------------------------------------- */

export function WordShakeStageView({
  view,
  timers,
  serverNow,
}: GameStageProps<WordShakeView>) {
  useEffect(() => {
    ensureWordShakeTheme();
  }, []);

  const { config, reveal, awards } = view;
  const phaseActive = view.phase === "playing";
  const timer = useStageTimer(timers, serverNow, config.roundSeconds, phaseActive);
  const urgent = timer.remainingMs <= 10000 && !timer.paused && phaseActive;
  const progress = timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;

  const isTeamsMode = config.mode === "teams" && view.teams.length > 0;

  const liveRacePlayers = useMemo(() => sortPlayers(view.players), [view.players]);
  const liveRaceTeams = useMemo(() => sortTeams(view.teams), [view.teams]);

  const revealPlayers = useMemo(
    () => sortByTotalPlayers(reveal?.standings ?? view.players),
    [reveal?.standings, view.players],
  );
  const revealTeams = useMemo(
    () => sortByTotalTeams(reveal?.teamStandings ?? view.teams),
    [reveal?.teamStandings, view.teams],
  );
  const revealUsesTeams = isTeamsMode || revealTeams.length > 0;

  const podiumPlayers = useMemo(() => sortByTotalPlayers(view.players), [view.players]);
  const podiumTeams = useMemo(() => sortByTotalTeams(view.teams), [view.teams]);

  const histogramMax = useMemo(() => {
    const totals = view.lengthBuckets.map((b) => b.totalPossible);
    return Math.max(1, ...totals);
  }, [view.lengthBuckets]);

  let body: ReactNode = null;

  /* ------------------------------- READY ------------------------------- */
  if (view.phase === "ready") {
    body = (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "clamp(10px, 2vh, 22px)",
          textAlign: "center",
          padding: "0 clamp(4px, 1vw, 16px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "clamp(8px, 1.2vw, 16px)" }}>
          <Dices
            size={44}
            color={P.emerald}
            className="wsh-stage-float"
            aria-hidden="true"
          />
          <StageChip tone="emerald" style={{ fontSize: "clamp(13px, 1.6vh, 20px)", letterSpacing: "0.18em" }}>
            ROUND {view.roundNumber} OF {view.totalRounds}
          </StageChip>
          <Dices
            size={44}
            color={P.coral}
            className="wsh-stage-float"
            style={{ animationDelay: "0.5s" }}
            aria-hidden="true"
          />
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(38px, 7.2vh, 84px)",
            fontWeight: 900,
            lineHeight: 1.02,
            letterSpacing: "-0.02em",
            color: P.feltText,
            textShadow: "0 6px 30px rgba(0, 0, 0, 0.45)",
            maxWidth: "100%",
          }}
        >
          Shaking the Dice...
        </h1>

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
          <StageChip tone="emerald" style={{ fontSize: "clamp(13px, 1.5vh, 19px)" }}>
            <Grid2x2 size={18} /> {config.gridSize}×{config.gridSize} Grid
          </StageChip>
          <StageChip style={{ fontSize: "clamp(13px, 1.5vh, 19px)" }}>
            <ListChecks size={18} /> {config.minWordLength}+ letters
          </StageChip>
          <StageChip
            tone={config.scoringMode === "unique_only" ? "emerald" : "ochre"}
            style={{ fontSize: "clamp(13px, 1.5vh, 19px)" }}
          >
            <Sparkles size={18} />
            {config.scoringMode === "unique_only" ? "Unique Words Only" : "Keep All Words"}
          </StageChip>
          <StageChip style={{ fontSize: "clamp(13px, 1.5vh, 19px)" }}>
            <Timer size={18} /> {config.roundSeconds}s
          </StageChip>
        </div>

        {view.packTitles.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: "clamp(6px, 0.8vh, 10px)",
              maxWidth: "100%",
            }}
          >
            {view.packTitles.map((title) => (
              <StageChip key={title} tone="coral" style={{ fontSize: "clamp(12px, 1.35vh, 17px)" }}>
                <Gift size={16} /> {title}
              </StageChip>
            ))}
          </div>
        ) : (
          <StageChip style={{ fontSize: "clamp(12px, 1.35vh, 17px)" }}>
            <Dices size={16} /> Classic Shake — pure shaken dice
          </StageChip>
        )}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "clamp(5px, 0.7vh, 10px)",
            maxWidth: "min(100%, 1100px)",
            maxHeight: "clamp(90px, 18vh, 190px)",
            overflow: "hidden",
            marginTop: "clamp(2px, 1vh, 10px)",
          }}
        >
          {isTeamsMode
            ? view.teams.map((team) => (
                <StageChip
                  key={team.teamId}
                  style={{ paddingLeft: "0.5em", fontSize: "clamp(12px, 1.35vh, 17px)" }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 4,
                      background: team.color,
                      flexShrink: 0,
                    }}
                  />
                  {team.teamName}
                  <span style={{ opacity: 0.7 }}>· {team.memberNames.length}</span>
                </StageChip>
              ))
            : view.players.map((player) => (
                <StageChip
                  key={player.participantId}
                  style={{ paddingLeft: "0.35em", fontSize: "clamp(12px, 1.35vh, 17px)" }}
                >
                  <StageAvatar color={player.avatarColor} icon={player.avatarIcon} size={24} />
                  {player.nickname}
                </StageChip>
              ))}
        </div>

        <div
          style={{
            fontSize: "clamp(13px, 1.5vh, 19px)",
            fontWeight: 700,
            color: P.feltMuted,
            letterSpacing: "0.04em",
          }}
        >
          Phones up — the board drops the moment the host shakes.
        </div>
      </div>
    );
  } else if (view.phase === "playing") {
    /* ------------------------------- PLAYING ------------------------------- */
    const raceTeams = liveRaceTeams.slice(0, 8);
    const racePlayers = liveRacePlayers.slice(0, 8);
    // Live race ordering is round words then total score — ties share a rank.
    const raceTeamRanks = computeRaceTieRanks(raceTeams);
    const racePlayerRanks = computeRaceTieRanks(racePlayers);
    const raceCount = isTeamsMode ? liveRaceTeams.length : liveRacePlayers.length;
    const extraCount = isTeamsMode
      ? Math.max(0, liveRaceTeams.length - 8)
      : Math.max(0, liveRacePlayers.length - 8);

    body = (
      <>
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.35fr) minmax(280px, 0.85fr)",
            gap: "clamp(10px, 1.6vw, 24px)",
            alignItems: "stretch",
          }}
        >
          {/* Left: board + timer + histogram */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "clamp(6px, 1.2vh, 14px)",
              minHeight: 0,
              minWidth: 0,
            }}
          >
            <div
              style={{
                position: "relative",
                flex: 1,
                minHeight: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                role="img"
                aria-label={`${view.gridSize} by ${view.gridSize} letter board`}
                style={{
                  width: view.gridSize === 4 ? "min(100%, 48vh)" : "min(100%, 42vh)",
                  maxWidth: "100%",
                  aspectRatio: "1 / 1",
                  maxHeight: "100%",
                  display: "grid",
                  gridTemplateColumns: `repeat(${view.gridSize}, minmax(0, 1fr))`,
                  gap: view.gridSize === 4 ? "clamp(6px, 1.1vh, 12px)" : "clamp(8px, 1.4vh, 15px)",
                }}
              >
                {view.board.map((letter, idx) => (
                  <StageTile key={`${view.roundVersion}-${idx}-${letter}`} letter={letter} gridSize={view.gridSize} />
                ))}
              </div>

              {view.paused ? (
                <div
                  className="wsh-stage-pop"
                  role="status"
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(18, 16, 14, 0.55)",
                    borderRadius: 24,
                  }}
                >
                  <span
                    className="wsh-chip"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "0.4em 1.1em",
                      borderRadius: 999,
                      background: P.ochre,
                      color: "#1F1A17",
                      border: "2px solid #FBF2DD",
                      fontSize: "clamp(18px, 3.4vh, 40px)",
                      fontWeight: 900,
                      letterSpacing: "0.12em",
                      boxShadow: "0 12px 34px rgba(0,0,0,0.45)",
                    }}
                  >
                    <Pause size={30} /> PAUSED
                  </span>
                </div>
              ) : null}
            </div>

            {/* Timer row */}
            <div
              className="wsh-felt-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(10px, 1.4vw, 22px)",
                padding: "clamp(8px, 1.3vh, 14px) clamp(12px, 1.6vw, 22px)",
                borderRadius: 20,
                background: P.feltCard,
                border: `1px solid ${P.feltBorder}`,
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              <span
                className="wsh-tabular"
                aria-label="Time remaining"
                style={{
                  fontSize: "clamp(40px, 8.4vh, 86px)",
                  fontWeight: 900,
                  lineHeight: 1,
                  letterSpacing: "-0.04em",
                  color: view.paused ? P.ochre : urgent ? P.coral : P.feltText,
                  ...TABULAR,
                  flexShrink: 0,
                  minWidth: "clamp(110px, 13vw, 220px)",
                }}
              >
                {formatSeconds(timer.remainingMs)}
              </span>
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    fontSize: "clamp(12px, 1.5vh, 18px)",
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: P.feltMuted,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <Timer size={18} /> Round {view.roundNumber}/{view.totalRounds}
                  </span>
                  <span
                    style={{
                      color: view.paused ? P.ochre : urgent ? P.coral : P.emerald,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    {view.paused ? <Pause size={18} /> : <Sparkles size={18} />}
                    {view.paused
                      ? "Paused"
                      : config.scoringMode === "unique_only"
                        ? "Unique Only"
                        : "Keep All"}
                  </span>
                </div>
                <div
                  style={{
                    height: "clamp(10px, 1.7vh, 18px)",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.1)",
                    border: `1px solid ${P.feltBorder}`,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${progress * 100}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: view.paused ? P.ochre : urgent ? P.coral : P.emerald,
                      transition: "width 0.12s linear",
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Board word-length histogram */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${Math.max(1, view.lengthBuckets.length)}, minmax(0, 1fr))`,
                gap: "clamp(5px, 0.8vw, 10px)",
                flexShrink: 0,
                minWidth: 0,
              }}
            >
              {view.lengthBuckets.map((bucket) => {
                const ratio = Math.max(0.08, bucket.totalPossible / histogramMax);
                return (
                  <div
                    key={bucket.length}
                    style={{
                      background: P.feltCard,
                      border: `1px solid ${P.feltBorder}`,
                      borderRadius: 14,
                      padding: "clamp(5px, 0.8vh, 10px) clamp(7px, 0.9vw, 12px)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: "clamp(11px, 1.35vh, 16px)",
                          fontWeight: 900,
                          letterSpacing: "0.06em",
                          color: P.feltMuted,
                        }}
                      >
                        {bucket.label}
                      </span>
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: "clamp(14px, 1.9vh, 22px)",
                          fontWeight: 900,
                          color: P.feltText,
                          ...TABULAR,
                        }}
                      >
                        {bucket.totalPossible}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: "rgba(255,255,255,0.08)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.round(ratio * 100)}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: P.emerald,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Hunter Race */}
          <FeltCard style={{ minHeight: 0, overflow: "hidden" }}>
            <ColumnTitle
              icon={<Users size={20} />}
              title={isTeamsMode ? "Team Race" : "Hunter Race"}
              right={
                <StageChip tone="emerald">
                  <span className="wsh-tabular" style={TABULAR}>
                    {isTeamsMode
                      ? view.teams.reduce((sum, t) => sum + t.roundWordCount, 0)
                      : view.players.reduce((sum, p) => sum + p.roundWordCount, 0)}{" "}
                    words
                  </span>
                </StageChip>
              }
            />

            {view.themeWordCountOnBoard > 0 ? (
              <StageChip
                tone="coral"
                style={{
                  alignSelf: "flex-start",
                  fontSize: "clamp(11px, 1.3vh, 16px)",
                  whiteSpace: "normal",
                }}
              >
                <Gift size={15} /> {view.themeWordCountOnBoard} hidden theme{" "}
                {view.themeWordCountOnBoard === 1 ? "word" : "words"}
              </StageChip>
            ) : null}

            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                gap: "clamp(5px, 0.8vh, 10px)",
                overflow: "hidden",
              }}
            >
              {isTeamsMode
                ? raceTeams.map((team, idx) => {
                    const rank = raceTeamRanks[idx] ?? idx + 1;
                    const isTop = rank === 1;
                    return (
                    <div
                      key={team.teamId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "clamp(7px, 0.7vw, 12px)",
                        padding: "clamp(6px, 0.9vh, 12px) clamp(8px, 0.8vw, 14px)",
                        borderRadius: 16,
                        background:
                          isTop ? "rgba(87, 174, 142, 0.16)" : P.feltCardAlt,
                        border: `1px solid ${
                          isTop ? "rgba(87, 174, 142, 0.45)" : P.feltBorder
                        }`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: "clamp(13px, 1.7vh, 20px)",
                          fontWeight: 900,
                          color: isTop ? P.ochre : P.feltMuted,
                          width: "1.4em",
                          textAlign: "center",
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {rank}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: "clamp(14px, 1.6vw, 22px)",
                          height: "clamp(14px, 1.6vw, 22px)",
                          borderRadius: 6,
                          background: team.color,
                          border: "2px solid rgba(255,255,255,0.55)",
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: "clamp(14px, 1.9vh, 22px)",
                            fontWeight: 900,
                            color: P.feltText,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {team.teamName}
                        </div>
                        <div
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 700,
                            color: P.feltMuted,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {team.totalScore} total pts
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(16px, 2.3vh, 28px)",
                            fontWeight: 900,
                            color: P.emerald,
                            lineHeight: 1.05,
                            ...TABULAR,
                          }}
                        >
                          {team.roundWordCount}{" "}
                          <span style={{ fontSize: "0.55em", color: P.feltMuted }}>
                            {team.roundWordCount === 1 ? "word" : "words"}
                          </span>
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 800,
                            color:
                              config.scoringMode === "keep_all" ? P.ochre : P.feltMuted,
                            ...TABULAR,
                          }}
                        >
                          {config.scoringMode === "keep_all" && team.roundScore !== null
                            ? `+${team.roundScore} pts`
                            : config.scoringMode === "keep_all"
                              ? "0 pts"
                              : "Secret until buzzer"}
                        </div>
                      </div>
                    </div>
                    );
                  })
                : racePlayers.map((player, idx) => {
                    const rank = racePlayerRanks[idx] ?? idx + 1;
                    const isTop = rank === 1;
                    return (
                    <div
                      key={player.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "clamp(7px, 0.7vw, 12px)",
                        padding: "clamp(6px, 0.9vh, 12px) clamp(8px, 0.8vw, 14px)",
                        borderRadius: 16,
                        background:
                          isTop ? "rgba(87, 174, 142, 0.16)" : P.feltCardAlt,
                        border: `1px solid ${
                          isTop ? "rgba(87, 174, 142, 0.45)" : P.feltBorder
                        }`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: "clamp(13px, 1.7vh, 20px)",
                          fontWeight: 900,
                          color: isTop ? P.ochre : P.feltMuted,
                          width: "1.4em",
                          textAlign: "center",
                          flexShrink: 0,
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
                            fontSize: "clamp(14px, 1.9vh, 22px)",
                            fontWeight: 900,
                            color: P.feltText,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {player.nickname}
                        </div>
                        <div
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 700,
                            color: P.feltMuted,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {player.teamName ? `${player.teamName} · ` : ""}
                          {player.totalScore} total pts
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(16px, 2.3vh, 28px)",
                            fontWeight: 900,
                            color: P.emerald,
                            lineHeight: 1.05,
                            ...TABULAR,
                          }}
                        >
                          {player.roundWordCount}{" "}
                          <span style={{ fontSize: "0.55em", color: P.feltMuted }}>
                            {player.roundWordCount === 1 ? "word" : "words"}
                          </span>
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 800,
                            color:
                              config.scoringMode === "keep_all" ? P.ochre : P.feltMuted,
                            ...TABULAR,
                          }}
                        >
                          {config.scoringMode === "keep_all" && player.roundScore !== null
                            ? `+${player.roundScore} pts`
                            : config.scoringMode === "keep_all"
                              ? "0 pts"
                              : "Secret until buzzer"}
                        </div>
                      </div>
                    </div>
                    );
                  })}

              {raceCount === 0 ? (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "clamp(13px, 1.6vh, 19px)",
                    fontWeight: 700,
                    color: P.feltMuted,
                    textAlign: "center",
                    padding: 12,
                  }}
                >
                  Waiting for hunters to start finding words...
                </div>
              ) : null}

              {extraCount > 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    fontSize: "clamp(11px, 1.3vh, 16px)",
                    fontWeight: 800,
                    color: P.feltMuted,
                    letterSpacing: "0.06em",
                  }}
                >
                  +{extraCount} more {isTeamsMode ? "teams" : "hunters"} racing
                </div>
              ) : null}
            </div>
          </FeltCard>
        </div>
      </>
    );
  } else if (view.phase === "round_reveal") {
    /* ------------------------------ ROUND REVEAL ------------------------------ */
    const longest = reveal?.longestWordFound ?? null;
    const best = reveal?.highestScoringWord ?? null;
    const standingsForReveal = revealUsesTeams ? revealTeams.slice(0, 4) : revealPlayers.slice(0, 6);
    const revealRanks = computeTieRanks(standingsForReveal);
    const hiddenPlayersCount = revealPlayers.length - revealPlayers.slice(0, 6).length;
    const hiddenTeamsCount = revealTeams.length - revealTeams.slice(0, 4).length;
    const cancelled = reveal?.cancelledDuplicates ?? [];
    const missed = reveal?.missedTopWords ?? [];
    const themeWords = reveal?.themeWordsOnBoard ?? [];

    body = (
      <>
        {/* Top reveal banner */}
        <div
          className="wsh-stage-pop"
          style={{
            display: "flex",
            alignItems: "stretch",
            justifyContent: "space-between",
            gap: "clamp(8px, 1.2vw, 18px)",
            flexShrink: 0,
            minWidth: 0,
          }}
        >
          <div
            className="wsh-felt-card"
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 4,
              padding: "clamp(8px, 1.2vh, 14px) clamp(12px, 1.6vw, 22px)",
              borderRadius: 20,
              background: P.feltCard,
              border: `1px solid ${P.feltBorder}`,
              minWidth: 0,
              flex: "0 1 auto",
            }}
          >
            <span
              style={{
                fontSize: "clamp(11px, 1.25vh, 16px)",
                fontWeight: 900,
                letterSpacing: "0.16em",
                color: P.emerald,
                textTransform: "uppercase",
              }}
            >
              Round {view.roundNumber} Reveal
            </span>
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(24px, 4vh, 48px)",
                fontWeight: 900,
                lineHeight: 1.05,
                color: P.feltText,
                letterSpacing: "-0.02em",
                whiteSpace: "nowrap",
              }}
            >
              Board Unlocked
            </span>
            <span
              className="wsh-tabular"
              style={{
                fontSize: "clamp(11px, 1.3vh, 16px)",
                fontWeight: 700,
                color: P.feltMuted,
                ...TABULAR,
              }}
            >
              {reveal?.totalBoardWords ?? 0} words on board ·{" "}
              {config.scoringMode === "unique_only" ? "Unique Only" : "Keep All Words"}
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "clamp(8px, 1vw, 14px)",
              flex: "1 1 auto",
              minWidth: 0,
            }}
          >
            <div
              className="wsh-felt-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(8px, 0.9vw, 14px)",
                padding: "clamp(8px, 1.2vh, 14px) clamp(10px, 1.2vw, 18px)",
                borderRadius: 20,
                background: "rgba(87, 174, 142, 0.14)",
                border: "1px solid rgba(87, 174, 142, 0.42)",
                minWidth: 0,
              }}
            >
              <Trophy size={34} color={P.emerald} style={{ flexShrink: 0 }} aria-hidden="true" />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "clamp(10px, 1.2vh, 15px)",
                    fontWeight: 900,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: P.emerald,
                  }}
                >
                  Longest Word
                </div>
                <div
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(18px, 3vh, 36px)",
                    fontWeight: 900,
                    lineHeight: 1.1,
                    color: P.feltText,
                    textTransform: "uppercase",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {longest ? longest.word : "—"}
                </div>
                <div
                  className="wsh-tabular"
                  style={{
                    fontSize: "clamp(10px, 1.25vh, 15px)",
                    fontWeight: 700,
                    color: P.feltMuted,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    ...TABULAR,
                  }}
                >
                  {longest ? `${longest.ownerName} · +${longest.points} pts` : "No finds"}
                </div>
              </div>
            </div>

            <div
              className="wsh-felt-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(8px, 0.9vw, 14px)",
                padding: "clamp(8px, 1.2vh, 14px) clamp(10px, 1.2vw, 18px)",
                borderRadius: 20,
                background: "rgba(231, 180, 78, 0.14)",
                border: "1px solid rgba(231, 180, 78, 0.42)",
                minWidth: 0,
              }}
            >
              <Crown size={34} color={P.ochre} style={{ flexShrink: 0 }} aria-hidden="true" />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "clamp(10px, 1.2vh, 15px)",
                    fontWeight: 900,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: P.ochre,
                  }}
                >
                  Best Word
                </div>
                <div
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(18px, 3vh, 36px)",
                    fontWeight: 900,
                    lineHeight: 1.1,
                    color: P.feltText,
                    textTransform: "uppercase",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {best ? best.word : "—"}
                </div>
                <div
                  className="wsh-tabular"
                  style={{
                    fontSize: "clamp(10px, 1.25vh, 15px)",
                    fontWeight: 700,
                    color: P.feltMuted,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    ...TABULAR,
                  }}
                >
                  {best ? `${best.ownerName} · +${best.points} pts` : "No finds"}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3-column reveal grid */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "clamp(8px, 1.2vw, 16px)",
            alignItems: "stretch",
          }}
        >
          {/* Column 1: Standings & Top Unique Finds */}
          <FeltCard style={{ overflow: "hidden" }}>
            <ColumnTitle
              icon={<Trophy size={20} />}
              title="Standings & Top Finds"
            />
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                gap: "clamp(5px, 0.8vh, 9px)",
                overflow: "hidden",
              }}
            >
              {standingsForReveal.length === 0 ? (
                <div style={{ fontSize: "clamp(12px, 1.4vh, 17px)", color: P.feltMuted, fontWeight: 700 }}>
                  No standings recorded.
                </div>
              ) : revealUsesTeams ? (
                (standingsForReveal as WordShakeTeamStanding[]).map((team, idx) => {
                  const finds = topFindsForTeam(team);
                  const rank = revealRanks[idx] ?? idx + 1;
                  const isTop = rank === 1;
                  return (
                    <div
                      key={team.teamId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "clamp(5px, 0.8vh, 10px) clamp(7px, 0.7vw, 12px)",
                        borderRadius: 14,
                        background: isTop ? "rgba(231, 180, 78, 0.14)" : P.feltCardAlt,
                        border: `1px solid ${
                          isTop ? "rgba(231, 180, 78, 0.4)" : P.feltBorder
                        }`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          width: "1.5em",
                          fontSize: "clamp(12px, 1.6vh, 19px)",
                          fontWeight: 900,
                          color: isTop ? P.ochre : P.feltMuted,
                          textAlign: "center",
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {rank}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 4,
                          background: team.color,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "baseline",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <span
                            style={{
                              fontSize: "clamp(13px, 1.7vh, 20px)",
                              fontWeight: 900,
                              color: P.feltText,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {team.teamName}
                          </span>
                          <span
                            className="wsh-tabular"
                            style={{
                              fontSize: "clamp(14px, 1.9vh, 22px)",
                              fontWeight: 900,
                              color: P.feltText,
                              flexShrink: 0,
                              ...TABULAR,
                            }}
                          >
                            {team.totalScore}
                          </span>
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 700,
                            color: P.feltMuted,
                            ...TABULAR,
                          }}
                        >
                          +{team.roundScore ?? 0} this round · {team.roundWordCount}{" "}
                          {team.roundWordCount === 1 ? "word" : "words"}
                        </div>
                        {finds.length > 0 ? (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 3 }}>
                            {finds.map((w, wi) => (
                              <span
                                key={`${w.word}-${wi}`}
                                className="wsh-tabular"
                                style={{
                                  fontSize: "clamp(9px, 1.1vh, 13px)",
                                  fontWeight: 800,
                                  textTransform: "uppercase",
                                  color: P.feltText,
                                  background: "rgba(255,255,255,0.08)",
                                  border: `1px solid ${P.feltBorder}`,
                                  borderRadius: 6,
                                  padding: "1px 5px",
                                  ...TABULAR,
                                }}
                              >
                                {w.word} +{w.points}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              ) : (
                (standingsForReveal as WordShakePlayerStanding[]).map((player, idx) => {
                  const finds = topFindsForPlayer(player);
                  const rank = revealRanks[idx] ?? idx + 1;
                  const isTop = rank === 1;
                  return (
                    <div
                      key={player.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "clamp(5px, 0.8vh, 10px) clamp(7px, 0.7vw, 12px)",
                        borderRadius: 14,
                        background: isTop ? "rgba(231, 180, 78, 0.14)" : P.feltCardAlt,
                        border: `1px solid ${
                          isTop ? "rgba(231, 180, 78, 0.4)" : P.feltBorder
                        }`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          width: "1.5em",
                          fontSize: "clamp(12px, 1.6vh, 19px)",
                          fontWeight: 900,
                          color: isTop ? P.ochre : P.feltMuted,
                          textAlign: "center",
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {rank}
                      </span>
                      <StageAvatar color={player.avatarColor} icon={player.avatarIcon} size={28} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "baseline",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <span
                            style={{
                              fontSize: "clamp(13px, 1.7vh, 20px)",
                              fontWeight: 900,
                              color: P.feltText,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {player.nickname}
                          </span>
                          <span
                            className="wsh-tabular"
                            style={{
                              fontSize: "clamp(14px, 1.9vh, 22px)",
                              fontWeight: 900,
                              color: P.feltText,
                              flexShrink: 0,
                              ...TABULAR,
                            }}
                          >
                            {player.totalScore}
                          </span>
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{
                            fontSize: "clamp(10px, 1.25vh, 15px)",
                            fontWeight: 700,
                            color: P.feltMuted,
                            ...TABULAR,
                          }}
                        >
                          +{player.roundScore ?? 0} this round · {player.roundWordCount}{" "}
                          {player.roundWordCount === 1 ? "word" : "words"}
                        </div>
                        {finds.length > 0 ? (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 3 }}>
                            {finds.map((w, wi) => (
                              <span
                                key={`${w.word}-${wi}`}
                                className="wsh-tabular"
                                style={{
                                  fontSize: "clamp(9px, 1.1vh, 13px)",
                                  fontWeight: 800,
                                  textTransform: "uppercase",
                                  color: P.feltText,
                                  background: "rgba(255,255,255,0.08)",
                                  border: `1px solid ${P.feltBorder}`,
                                  borderRadius: 6,
                                  padding: "1px 5px",
                                  ...TABULAR,
                                }}
                              >
                                {w.word} +{w.points}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
              {standingsForReveal.length > 0 ? (
                revealUsesTeams ? (
                  hiddenTeamsCount > 0 ? (
                    <div
                      style={{
                        textAlign: "center",
                        fontSize: "clamp(11px, 1.3vh, 16px)",
                        fontWeight: 800,
                        color: P.feltMuted,
                        letterSpacing: "0.06em",
                        flexShrink: 0,
                      }}
                    >
                      +{hiddenTeamsCount} more teams
                    </div>
                  ) : null
                ) : hiddenPlayersCount > 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      fontSize: "clamp(11px, 1.3vh, 16px)",
                      fontWeight: 800,
                      color: P.feltMuted,
                      letterSpacing: "0.06em",
                      flexShrink: 0,
                    }}
                  >
                    +{hiddenPlayersCount} more players
                  </div>
                ) : null
              ) : null}
            </div>
          </FeltCard>

          {/* Column 2: Cancelled Duplicates */}
          <FeltCard style={{ overflow: "hidden" }}>
            <ColumnTitle
              icon={<XCircle size={20} />}
              title="Cancelled Duplicates"
              right={
                <StageChip tone="coral">
                  <span className="wsh-tabular" style={TABULAR}>
                    {cancelled.length}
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
                gap: "clamp(5px, 0.8vh, 9px)",
                overflow: "hidden",
              }}
            >
              {config.scoringMode === "keep_all" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: "clamp(12px, 1.45vh, 18px)",
                    fontWeight: 700,
                    color: P.feltMuted,
                    lineHeight: 1.35,
                  }}
                >
                  <CheckCircle2 size={20} color={P.emerald} style={{ flexShrink: 0 }} />
                  Keep All Words mode — every hunter keeps credit for shared finds.
                </div>
              ) : cancelled.length === 0 ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: "clamp(13px, 1.6vh, 20px)",
                    fontWeight: 800,
                    color: P.emerald,
                    lineHeight: 1.35,
                  }}
                >
                  <CheckCircle2 size={22} style={{ flexShrink: 0 }} />
                  Zero collisions — every word stayed unique!
                </div>
              ) : (
                cancelled.slice(0, 6).map((group) => (
                  <div
                    key={group.word}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "clamp(5px, 0.8vh, 10px) clamp(7px, 0.7vw, 12px)",
                      borderRadius: 14,
                      background: "rgba(240, 119, 95, 0.12)",
                      border: "1px solid rgba(240, 119, 95, 0.36)",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "clamp(13px, 1.7vh, 20px)",
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#FFC4B3",
                          textDecoration: "line-through",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {group.word}
                      </div>
                      <div
                        style={{
                          fontSize: "clamp(10px, 1.25vh, 15px)",
                          fontWeight: 700,
                          color: P.feltMuted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {group.foundBy.join(" + ")}
                      </div>
                    </div>
                    <span
                      className="wsh-tabular"
                      style={{
                        fontSize: "clamp(11px, 1.35vh, 17px)",
                        fontWeight: 900,
                        color: "#FFC4B3",
                        flexShrink: 0,
                        ...TABULAR,
                      }}
                    >
                      −{group.basePoints}
                    </span>
                  </div>
                ))
              )}
            </div>
          </FeltCard>

          {/* Column 3: Top Missed Words + Revealed Theme Bonus Words */}
          <FeltCard style={{ overflow: "hidden" }}>
            <ColumnTitle icon={<Lightbulb size={20} />} title="Top Missed Words" />
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "clamp(4px, 0.5vw, 8px)",
                overflow: "hidden",
                maxHeight: "34%",
                flexShrink: 0,
              }}
            >
              {missed.length === 0 ? (
                <span style={{ fontSize: "clamp(12px, 1.4vh, 17px)", fontWeight: 700, color: P.feltMuted }}>
                  Nothing missed — the room swept the grid!
                </span>
              ) : (
                missed.slice(0, 10).map((word, idx) => (
                  <span
                    key={`${word.word}-${idx}`}
                    className="wsh-chip wsh-tabular"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "0.25em 0.65em",
                      borderRadius: 999,
                      background: word.isThemeBonus
                        ? "rgba(231, 180, 78, 0.2)"
                        : "rgba(255,255,255,0.07)",
                      border: `1px solid ${
                        word.isThemeBonus ? "rgba(231, 180, 78, 0.45)" : P.feltBorder
                      }`,
                      color: P.feltText,
                      fontSize: "clamp(10px, 1.2vh, 15px)",
                      fontWeight: 800,
                      ...TABULAR,
                    }}
                  >
                    {word.isThemeBonus ? <Gift size={12} color={P.ochre} /> : null}
                    <span style={{ textTransform: "uppercase" }}>{word.word}</span>
                    <span style={{ color: P.emerald, fontWeight: 900 }}>+{word.points}</span>
                  </span>
                ))
              )}
            </div>

            <div
              style={{
                height: 1,
                background: P.feltBorder,
                flexShrink: 0,
                margin: "2px 0",
              }}
            />

            <ColumnTitle
              icon={<Gift size={20} />}
              title="Theme Bonus Words"
              right={
                themeWords.length > 0 ? (
                  <StageChip tone="ochre">
                    <span className="wsh-tabular" style={TABULAR}>
                      {themeWords.length}
                    </span>
                  </StageChip>
                ) : null
              }
            />
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                gap: "clamp(4px, 0.7vh, 8px)",
                overflow: "hidden",
              }}
            >
              {themeWords.length === 0 ? (
                <span style={{ fontSize: "clamp(12px, 1.4vh, 17px)", fontWeight: 700, color: P.feltMuted }}>
                  {config.packIds.length > 0
                    ? "No theme words were seeded this round."
                    : "Classic shake — no theme packs active."}
                </span>
              ) : (
                themeWords.slice(0, 5).map((entry) => (
                  <div
                    key={entry.word}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "clamp(4px, 0.65vh, 8px) clamp(7px, 0.7vw, 12px)",
                      borderRadius: 12,
                      background: "rgba(231, 180, 78, 0.12)",
                      border: "1px solid rgba(231, 180, 78, 0.35)",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "clamp(12px, 1.55vh, 18px)",
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#F4D696",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {entry.word}
                      </div>
                      {entry.hint ? (
                        <div
                          style={{
                            fontSize: "clamp(9px, 1.15vh, 14px)",
                            fontWeight: 700,
                            color: P.feltMuted,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {entry.hint}
                        </div>
                      ) : null}
                    </div>
                    <span
                      style={{
                        fontSize: "clamp(9px, 1.15vh, 14px)",
                        fontWeight: 800,
                        color: entry.foundBy.length > 0 ? P.emerald : P.feltMuted,
                        textAlign: "right",
                        flexShrink: 0,
                        maxWidth: "48%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {entry.foundBy.length > 0 ? entry.foundBy.join(", ") : "missed"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </FeltCard>
        </div>
      </>
    );
  } else {
    /* ------------------------------ FINAL PODIUM ------------------------------ */
    const standings = isTeamsMode ? podiumTeams : podiumPlayers;
    const tieRanks = computeTieRanks(standings);
    const leaders = standings.filter((_, idx) => (tieRanks[idx] ?? idx + 1) === 1);
    const scoreless = (leaders[0]?.totalScore ?? 0) <= 0;
    // Scoreless matches fall back to positional places so nobody gets gold at 0 pts.
    const ranks = scoreless ? standings.map((_, idx) => idx + 1) : tieRanks;
    const top3 = standings.slice(0, 3);
    const rest = standings.slice(3, 8);
    const restRanks = ranks.slice(3, 8);
    const first = top3[0] ?? null;
    const second = top3[1] ?? null;
    const third = top3[2] ?? null;
    const firstPlace = first ? (ranks[0] ?? 1) : 1;
    const secondPlace = second ? (ranks[1] ?? 2) : 2;
    const thirdPlace = third ? (ranks[2] ?? 3) : 3;
    const toneFor = (place: number): string =>
      scoreless ? "#C9C4BB" : place === 1 ? P.ochre : place === 2 ? "#C9C4BB" : "#D89A6A";
    const medalFor = (place: number, size: number): ReactNode =>
      !scoreless && place === 1 ? <Crown size={size} /> : <Medal size={size} />;

    const isTeamStanding = (
      entry: WordShakeTeamStanding | WordShakePlayerStanding,
    ): entry is WordShakeTeamStanding => "memberNames" in entry;
    const labelFor = (
      entry: WordShakeTeamStanding | WordShakePlayerStanding,
    ): string => (isTeamStanding(entry) ? entry.teamName : entry.nickname);
    const subFor = (
      entry: WordShakeTeamStanding | WordShakePlayerStanding,
    ): string =>
      isTeamStanding(entry)
        ? `${entry.memberNames.length} ${entry.memberNames.length === 1 ? "player" : "players"}`
        : entry.bestWord
          ? `Best: ${entry.bestWord.word.toUpperCase()}`
          : `${entry.roundWordCount} ${entry.roundWordCount === 1 ? "word" : "words"}`;
    const colorFor = (entry: WordShakeTeamStanding | WordShakePlayerStanding): string =>
      isTeamStanding(entry)
        ? entry.color
        : getAvatarColor(entry.avatarColor).hex;

    const PodiumBlock = ({
      entry,
      place,
      height,
      tone,
      medal,
    }: {
      entry: WordShakeTeamStanding | WordShakePlayerStanding | null;
      place: number;
      height: string;
      tone: string;
      medal: ReactNode;
    }) => (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 8,
          minWidth: 0,
          minHeight: 0,
        }}
      >
        {entry ? (
          <div
            className="wsh-stage-pop"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              minWidth: 0,
              maxWidth: "100%",
            }}
          >
            <span style={{ color: tone, display: "inline-flex" }} aria-hidden="true">
              {medal}
            </span>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                maxWidth: "100%",
              }}
            >
              {isTeamStanding(entry) ? (
                <span
                  aria-hidden="true"
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 5,
                    background: entry.color,
                    flexShrink: 0,
                  }}
                />
              ) : (
                <StageAvatar color={entry.avatarColor} icon={entry.avatarIcon} size={30} />
              )}
              <span
                style={{
                  fontSize: "clamp(15px, 2.1vh, 24px)",
                  fontWeight: 900,
                  color: P.feltText,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {labelFor(entry)}
              </span>
            </div>
            <span
              className="wsh-tabular"
              style={{
                fontSize: "clamp(26px, 4.4vh, 52px)",
                fontWeight: 900,
                lineHeight: 1,
                color: tone,
                ...TABULAR,
              }}
            >
              {entry.totalScore}
            </span>
            <span
              style={{
                fontSize: "clamp(10px, 1.2vh, 15px)",
                fontWeight: 700,
                color: P.feltMuted,
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {subFor(entry)}
            </span>
          </div>
        ) : null}
        <div
          style={{
            width: "100%",
            height,
            borderRadius: "16px 16px 12px 12px",
            background: `linear-gradient(180deg, ${tone}44, ${tone}18)`,
            border: `2px solid ${tone}`,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: 10,
            boxSizing: "border-box",
            minHeight: 0,
          }}
        >
          <span
            className="wsh-tabular"
            style={{
              fontSize: "clamp(22px, 3.6vh, 44px)",
              fontWeight: 900,
              color: tone,
              lineHeight: 1,
              ...TABULAR,
            }}
          >
            {place}
          </span>
        </div>
      </div>
    );

    body = (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: "clamp(8px, 1.4vh, 16px)",
          alignItems: "stretch",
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
            <Trophy size={38} color={P.ochre} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: "clamp(11px, 1.3vh, 16px)",
                  fontWeight: 900,
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  color: P.ochre,
                }}
              >
                Final Podium
              </div>
              <div
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(24px, 4vh, 48px)",
                  fontWeight: 900,
                  lineHeight: 1.05,
                  color: P.feltText,
                  letterSpacing: "-0.02em",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {first
                  ? scoreless
                    ? "No winner"
                    : leaders.length > 1
                      ? `${leaders.map(labelFor).join(" & ")} Tie!`
                      : `${labelFor(first)} Takes It!`
                  : "Match Complete"}
              </div>
            </div>
          </div>
          <StageChip tone="ochre" style={{ fontSize: "clamp(12px, 1.4vh, 18px)" }}>
            {view.totalRounds} {view.totalRounds === 1 ? "round" : "rounds"} played
          </StageChip>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 0.85fr)",
            gap: "clamp(10px, 1.6vw, 24px)",
            alignItems: "stretch",
          }}
        >
          {/* Podium */}
          <FeltCard style={{ minHeight: 0, overflow: "hidden" }}>
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: "clamp(8px, 1.2vw, 18px)",
                alignItems: "end",
              }}
            >
              <PodiumBlock
                entry={second}
                place={secondPlace}
                height="clamp(58px, 13vh, 130px)"
                tone={toneFor(secondPlace)}
                medal={medalFor(secondPlace, 34)}
              />
              <PodiumBlock
                entry={first}
                place={firstPlace}
                height="clamp(82px, 20vh, 200px)"
                tone={toneFor(firstPlace)}
                medal={medalFor(firstPlace, 42)}
              />
              <PodiumBlock
                entry={third}
                place={thirdPlace}
                height="clamp(44px, 9vh, 96px)"
                tone={toneFor(thirdPlace)}
                medal={medalFor(thirdPlace, 30)}
              />
            </div>
          </FeltCard>

          {/* Awards + rest of rankings */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "clamp(8px, 1.2vh, 14px)",
              minHeight: 0,
              minWidth: 0,
            }}
          >
            <FeltCard style={{ flexShrink: 0, overflow: "hidden" }}>
              <ColumnTitle icon={<Sparkles size={20} />} title="Match Awards" />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "clamp(6px, 0.8vw, 10px)",
                }}
              >
                {[
                  {
                    label: "Longest Word",
                    icon: <Target size={16} />,
                    value: awards?.longestWord
                      ? `${awards.longestWord.word.toUpperCase()} +${awards.longestWord.points}`
                      : "—",
                    owner: awards?.longestWord?.ownerName ?? "",
                  },
                  {
                    label: "Best Word",
                    icon: <Crown size={16} />,
                    value: awards?.bestWord
                      ? `${awards.bestWord.word.toUpperCase()} +${awards.bestWord.points}`
                      : "—",
                    owner: awards?.bestWord?.ownerName ?? "",
                  },
                  {
                    label: "Most Unique",
                    icon: <CheckCircle2 size={16} />,
                    value: awards?.mostUniqueWords
                      ? `${awards.mostUniqueWords.count} words`
                      : "—",
                    owner: awards?.mostUniqueWords?.ownerName ?? "",
                  },
                  {
                    label: "Most Cancelled",
                    icon: <XCircle size={16} />,
                    value: awards?.mostCancelledWords
                      ? `${awards.mostCancelledWords.count} cancelled`
                      : "—",
                    owner: awards?.mostCancelledWords?.ownerName ?? "",
                  },
                ].map((award) => (
                  <div
                    key={award.label}
                    style={{
                      background: P.feltCardAlt,
                      border: `1px solid ${P.feltBorder}`,
                      borderRadius: 14,
                      padding: "clamp(6px, 0.9vh, 10px) clamp(8px, 0.8vw, 12px)",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: "clamp(9px, 1.15vh, 14px)",
                        fontWeight: 900,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: P.ochre,
                      }}
                    >
                      {award.icon} {award.label}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(12px, 1.5vh, 18px)",
                        fontWeight: 900,
                        color: P.feltText,
                        marginTop: 2,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {award.value}
                    </div>
                    {award.owner ? (
                      <div
                        style={{
                          fontSize: "clamp(9px, 1.1vh, 13px)",
                          fontWeight: 700,
                          color: P.feltMuted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {award.owner}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </FeltCard>

            {rest.length > 0 ? (
              <FeltCard style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
                <ColumnTitle icon={<Users size={20} />} title="Also Hunting" />
                <div
                  style={{
                    flex: 1,
                    minHeight: 0,
                    display: "flex",
                    flexDirection: "column",
                    gap: "clamp(4px, 0.6vh, 8px)",
                    overflow: "hidden",
                  }}
                >
                  {rest.map((entry, idx) => (
                    <div
                      key={isTeamStanding(entry) ? entry.teamId : entry.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "clamp(4px, 0.6vh, 8px) clamp(7px, 0.7vw, 12px)",
                        borderRadius: 12,
                        background: P.feltCardAlt,
                        border: `1px solid ${P.feltBorder}`,
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: "clamp(11px, 1.3vh, 16px)",
                          fontWeight: 900,
                          color: P.feltMuted,
                          width: "1.5em",
                          textAlign: "center",
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {restRanks[idx] ?? idx + 4}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 4,
                          background: colorFor(entry),
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: "clamp(12px, 1.5vh, 18px)",
                          fontWeight: 800,
                          color: P.feltText,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {labelFor(entry)}
                      </span>
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: "clamp(13px, 1.6vh, 19px)",
                          fontWeight: 900,
                          color: P.feltText,
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        {entry.totalScore}
                      </span>
                    </div>
                  ))}
                </div>
              </FeltCard>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="wsh-scope wsh-felt wsh-stage"
      style={{
        height: "100%",
        maxHeight: "100%",
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vh, 14px)",
        padding: "clamp(8px, 1.4vh, 18px) clamp(14px, 2vw, 28px)",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 16% 0%, rgba(15, 139, 109, 0.32), transparent 48%), radial-gradient(circle at 86% 8%, rgba(224, 90, 71, 0.2), transparent 44%), var(--g-felt, #1C1815)",
        color: "var(--g-felt-text, #F7F0E6)",
        fontFamily:
          'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", system-ui, sans-serif)',
      }}
    >
      <style>{STAGE_CSS}</style>
      {body}
    </div>
  );
}
