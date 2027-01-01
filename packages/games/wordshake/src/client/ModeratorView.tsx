import { getAvatarColor, getAvatarIcon } from "@raucous/shared";
import type { ActiveTimerPublic } from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Dices,
  Eye,
  Gift,
  Grid2x2,
  Lightbulb,
  ListChecks,
  Pause,
  Play,
  Radio,
  RotateCw,
  Sparkles,
  Square,
  Target,
  Timer,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type {
  WordShakeAction,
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
/* Local visual tokens (reads shared --g-* so Clubhouse + Riso both work)     */
/* -------------------------------------------------------------------------- */

const P = {
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F5EEE3)",
  ink: "var(--g-ink, #1F1A17)",
  muted: "var(--g-muted, #6F635A)",
  border: "var(--g-border, #E7DDCF)",
  borderStrong: "var(--g-border-strong, #D6C7B3)",
  emerald: "var(--g-sage, #0F8B6D)",
  emeraldSoft: "var(--g-sage-soft, #E3F4EF)",
  emeraldBorder: "var(--g-sage-border, #B7DFD4)",
  emeraldBtn: "var(--g-sage-btn, #0F8B6D)",
  emeraldBtnText: "var(--g-sage-btn-text, #FFFFFF)",
  coral: "var(--g-terracotta, #E05A47)",
  coralSoft: "var(--g-terracotta-soft, #FBE8E2)",
  coralBorder: "var(--g-terracotta-border, #F0BFB1)",
  coralDeep: "var(--g-rust, #B5442A)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  ochreBorder: "var(--g-ochre-border, #EBD39A)",
  dangerSoft: "var(--g-danger-soft, #F8E5E0)",
} as const;

const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

const TABULAR: CSSProperties = { fontVariantNumeric: "tabular-nums" };

/* -------------------------------------------------------------------------- */
/* Timer hook & formatting                                                    */
/* -------------------------------------------------------------------------- */

export function formatWordShakeSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}

export interface WordShakeTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

export function useWordShakeTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  fallbackDurationSec: number,
  phaseActive: boolean,
): WordShakeTimerState {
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
/* Small shared presentational pieces                                         */
/* -------------------------------------------------------------------------- */

function AvatarDot({
  color,
  icon,
  size = 30,
}: {
  color: string;
  icon: string;
  size?: number;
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

function Chip({
  children,
  tone = "neutral",
  style,
}: {
  children: ReactNode;
  tone?: "neutral" | "emerald" | "coral" | "ochre";
  style?: CSSProperties;
}) {
  const tones: Record<string, CSSProperties> = {
    neutral: {
      background: P.cardAlt,
      color: P.muted,
      border: `1px solid ${P.border}`,
    },
    emerald: {
      background: P.emeraldSoft,
      color: P.emerald,
      border: `1px solid ${P.emeraldBorder}`,
    },
    coral: {
      background: P.coralSoft,
      color: P.coralDeep,
      border: `1px solid ${P.coralBorder}`,
    },
    ochre: {
      background: P.ochreSoft,
      color: P.coralDeep,
      border: `1px solid ${P.ochreBorder}`,
    },
  };
  return (
    <span
      className="wsh-chip"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "5px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: "0.02em",
        lineHeight: 1.2,
        maxWidth: "100%",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
        ...tones[tone],
        ...style,
      }}
    >
      {children}
    </span>
  );
}

function ModCard({
  children,
  style,
  topAccent,
}: {
  children: ReactNode;
  style?: CSSProperties;
  topAccent?: string;
}) {
  return (
    <div
      className="wsh-card"
      style={{
        background: P.card,
        border: `1px solid ${P.border}`,
        borderRadius: 20,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        minWidth: 0,
        ...(topAccent ? { borderTop: `5px solid ${topAccent}` } : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function SectionHeader({
  icon,
  title,
  hint,
  right,
  tone = "emerald",
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  right?: ReactNode;
  tone?: "emerald" | "coral" | "ochre";
}) {
  const color =
    tone === "coral" ? P.coral : tone === "ochre" ? P.ochre : P.emerald;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            background: tone === "coral" ? P.coralSoft : tone === "ochre" ? P.ochreSoft : P.emeraldSoft,
            color,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: P.muted,
              lineHeight: 1.2,
            }}
          >
            {title}
          </div>
          {hint ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: P.muted, lineHeight: 1.3 }}>
              {hint}
            </div>
          ) : null}
        </div>
      </div>
      {right}
    </div>
  );
}

function Tile({
  letter,
  size = "md",
}: {
  letter: string;
  size?: "sm" | "md";
}) {
  const isQu = letter.toLowerCase() === "qu";
  const fontSize = size === "sm" ? 24 : 28;
  const valueSize = size === "sm" ? 10 : 11;
  return (
    <div
      className={`wsh-tile${isQu ? " wsh-tile-qu" : ""}`}
      aria-hidden="true"
      style={{
        position: "relative",
        aspectRatio: "1 / 1",
        width: "100%",
        height: "auto",
        borderRadius: 14,
        fontSize,
        minWidth: 0,
        minHeight: 0,
        ...(isQu
          ? {
              background: P.ochreSoft,
              border: `2px solid ${P.ochreBorder}`,
              boxShadow: "0 2px 0 rgba(31, 26, 23, 0.14)",
            }
          : {}),
      }}
    >
      <span className="wsh-tile-letter" style={{ fontFamily: FONT_DISPLAY, fontWeight: 900 }}>
        {formatWordShakeTile(letter)}
      </span>
      <span className="wsh-tile-value wsh-tabular" style={{ ...TABULAR }}>
        {wordshakeTileValue(letter)}
      </span>
    </div>
  );
}

function BoardPreview({
  board,
  gridSize,
}: {
  board: readonly string[];
  gridSize: number;
}) {
  if (board.length === 0) {
    return (
      <div
        style={{
          borderRadius: 16,
          border: `1.5px dashed ${P.borderStrong}`,
          background: P.cardAlt,
          padding: "18px 12px",
          textAlign: "center",
          fontSize: 13,
          fontWeight: 700,
          color: P.muted,
        }}
      >
        The grid has not been shaken yet.
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={`${gridSize} by ${gridSize} letter board preview`}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
        gap: gridSize === 4 ? 6 : 8,
      }}
    >
      {board.map((letter, idx) => (
        <Tile key={`${idx}-${letter}`} letter={letter} size={gridSize === 4 ? "md" : "md"} />
      ))}
    </div>
  );
}

function ConfirmActionButton({
  label,
  confirmLabel,
  icon,
  disabled = false,
  onConfirm,
  tone = "ghost",
}: {
  label: string;
  confirmLabel: string;
  icon: ReactNode;
  disabled?: boolean;
  onConfirm: () => void;
  tone?: "ghost" | "coral";
}) {
  const [armed, setArmed] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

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

  return (
    <button
      type="button"
      className={`wsh-btn${armed ? " wsh-btn-primary" : " wsh-btn-ghost"}`}
      onClick={handleClick}
      disabled={disabled}
      aria-live="polite"
      style={{
        flex: "1 1 130px",
        minHeight: 46,
        padding: "11px 12px",
        borderRadius: 14,
        border: `1px solid ${armed ? P.coralBorder : P.borderStrong}`,
        background: armed ? P.coral : P.card,
        color: armed ? "#FFFFFF" : P.ink,
        fontSize: 13,
        fontWeight: 800,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.45 : 1,
        boxShadow: disabled ? "none" : "0 3px 0 rgba(31, 26, 23, 0.14)",
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Standings sorting & rows                                                   */
/* -------------------------------------------------------------------------- */

function sortedPlayers(players: readonly WordShakePlayerStanding[]): WordShakePlayerStanding[] {
  return [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const uniqueDelta = (b.uniqueWordCount ?? 0) - (a.uniqueWordCount ?? 0);
    if (uniqueDelta !== 0) return uniqueDelta;
    return a.nickname.localeCompare(b.nickname);
  });
}

function sortedTeams(teams: readonly WordShakeTeamStanding[]): WordShakeTeamStanding[] {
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

function rankStyle(rank: number, scoreless = false): CSSProperties {
  if (!scoreless && rank === 1) {
    return {
      background: P.ochre,
      color: "var(--g-on-ochre, #FFFFFF)",
      border: `1px solid ${P.ochreBorder}`,
    };
  }
  if (rank === 2) {
    return {
      background: P.cardAlt,
      color: P.ink,
      border: `1px solid ${P.borderStrong}`,
    };
  }
  return {
    background: P.cream,
    color: P.muted,
    border: `1px solid ${P.border}`,
  };
}

function scoreLabel(score: number | null, scoringMode: WordShakeView["config"]["scoringMode"]): string {
  if (score !== null) return `${score} pts`;
  return scoringMode === "unique_only" ? "Pending reveal" : "0 pts";
}

/* -------------------------------------------------------------------------- */
/* Moderator view                                                             */
/* -------------------------------------------------------------------------- */

export function WordShakeModeratorView({
  view,
  timers,
  serverNow,
  dispatch,
}: GameViewProps<WordShakeView, WordShakeAction>) {
  useEffect(() => {
    ensureWordShakeTheme();
  }, []);

  const phaseActive = view.phase === "playing";
  const timer = useWordShakeTimer(
    timers,
    serverNow,
    view.config.roundSeconds,
    phaseActive,
  );

  const { config, reveal, awards, moderatorSpoiler } = view;
  const isTeamsMode = config.mode === "teams" && view.teams.length > 0;
  const hasPacks = config.packIds.length > 0 || view.packTitles.length > 0;

  const feedNewestFirst = useMemo(() => {
    const feed = moderatorSpoiler?.feed ?? [];
    return [...feed].sort((a, b) => b.submittedAt - a.submittedAt);
  }, [moderatorSpoiler?.feed]);

  const orderedPlayers = useMemo(() => sortedPlayers(view.players), [view.players]);
  const orderedTeams = useMemo(() => sortedTeams(view.teams), [view.teams]);

  const revealPlayers = useMemo(
    () => sortedPlayers(reveal?.standings ?? []),
    [reveal?.standings],
  );
  const revealTeams = useMemo(
    () => sortedTeams(reveal?.teamStandings ?? []),
    [reveal?.teamStandings],
  );
  const revealUsesTeams = isTeamsMode || revealTeams.length > 0;

  const orderedPlayerRanks = useMemo(
    () => computeTieRanks(orderedPlayers),
    [orderedPlayers],
  );
  const orderedTeamRanks = useMemo(() => computeTieRanks(orderedTeams), [orderedTeams]);
  const revealPlayerRanks = useMemo(
    () => computeTieRanks(revealPlayers),
    [revealPlayers],
  );
  const revealTeamRanks = useMemo(() => computeTieRanks(revealTeams), [revealTeams]);

  // All-zero standings have no rank-1 champion: use positional ranks and no gold.
  const playersScoreless = orderedPlayers.length > 0 && (orderedPlayers[0]?.totalScore ?? 0) <= 0;
  const teamsScoreless = orderedTeams.length > 0 && (orderedTeams[0]?.totalScore ?? 0) <= 0;
  const revealPlayersScoreless =
    revealPlayers.length > 0 && (revealPlayers[0]?.totalScore ?? 0) <= 0;
  const revealTeamsScoreless =
    revealTeams.length > 0 && (revealTeams[0]?.totalScore ?? 0) <= 0;

  const rematchLockRef = useRef(0);
  const [rematchLocking, setRematchLocking] = useState(false);
  const rematchTimeoutRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (rematchTimeoutRef.current) window.clearTimeout(rematchTimeoutRef.current);
    },
    [],
  );
  const handleRematch = () => {
    const now = Date.now();
    if (now - rematchLockRef.current < 350) return;
    rematchLockRef.current = now;
    setRematchLocking(true);
    dispatch({ type: "gm_rematch" });
    rematchTimeoutRef.current = window.setTimeout(
      () => setRematchLocking(false),
      500,
    );
  };

  const timerUrgent = timer.remainingMs <= 10000 && !timer.paused && phaseActive;
  const timerProgress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;

  const wordsByOwner = (words: readonly WordShakeSubmittedWordView[] | undefined) =>
    words ?? [];

  return (
    <div
      className="wsh-scope"
      style={{
        background: P.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxWidth: "100%",
        overflowX: "hidden",
        boxSizing: "border-box",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "0 2px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
          <span
            aria-hidden="true"
            style={{
              width: 34,
              height: 34,
              borderRadius: 11,
              background: P.emeraldSoft,
              color: P.emerald,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Radio size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: P.ink, lineHeight: 1.2 }}>
              Host Control Deck
            </div>
            <div
              className="wsh-tabular"
              style={{ fontSize: 11, fontWeight: 700, color: P.muted, ...TABULAR }}
            >
              Round {view.roundNumber}/{view.totalRounds} ·{" "}
              {config.scoringMode === "unique_only" ? "Unique Only" : "Keep All"}
            </div>
          </div>
        </div>
        <Chip tone="emerald">
          <Eye size={13} /> Moderator
        </Chip>
      </div>

      {/* ------------------------------ READY ------------------------------ */}
      {view.phase === "ready" ? (
        <>
          <ModCard topAccent={P.emerald}>
            <SectionHeader
              icon={<Dices size={18} />}
              title="Round Overview"
              hint="Every phone is waiting on your shake."
              right={
                <Chip tone="emerald">
                  <Timer size={13} /> {config.roundSeconds}s
                </Chip>
              }
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <Chip tone="emerald">
                <Grid2x2 size={13} /> {config.gridSize}×{config.gridSize} Grid
              </Chip>
              <Chip>
                <ListChecks size={13} /> Min {config.minWordLength} letters
              </Chip>
              <Chip tone={config.scoringMode === "unique_only" ? "emerald" : "ochre"}>
                <Sparkles size={13} />
                {config.scoringMode === "unique_only"
                  ? "Unique Words Only"
                  : "Keep All Words"}
              </Chip>
              <Chip>
                <Users size={13} /> {config.mode === "teams" ? "Teams" : "Solo Hunt"}
              </Chip>
              <Chip>
                <Trophy size={13} /> {config.roundCount}{" "}
                {config.roundCount === 1 ? "round" : "rounds"}
              </Chip>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                background: P.cardAlt,
                border: `1px solid ${P.border}`,
                borderRadius: 14,
                padding: "10px 12px",
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: P.muted,
                }}
              >
                Active Theme Packs
              </div>
              {view.packTitles.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {view.packTitles.map((title) => (
                    <Chip key={title} tone="ochre">
                      <Gift size={13} /> {title}
                    </Chip>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                  {hasPacks
                    ? "Theme packs armed — bonus words will be seeded on the grid."
                    : "Classic Shake — pure shaken dice, no theme packs."}
                </div>
              )}
            </div>

            <div style={{ fontSize: 12, fontWeight: 600, color: P.muted, lineHeight: 1.45 }}>
              {config.scoringMode === "unique_only"
                ? "Unique Only: words submitted by more than one hunter cancel out at reveal."
                : "Keep All Words: every valid find scores for whoever found it."}{" "}
              {config.minWordLength === 3
                ? "3-letter words are allowed."
                : "4+ letter words only."}
            </div>
          </ModCard>

          <button
            type="button"
            className="wsh-btn wsh-btn-primary"
            onClick={() => dispatch({ type: "gm_start_round", expectedPhase: "ready" })}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              width: "100%",
              minHeight: 58,
              padding: "16px 18px",
              borderRadius: 18,
              border: `1px solid ${P.emeraldBorder}`,
              background: P.emeraldBtn,
              color: P.emeraldBtnText,
              fontSize: 17,
              fontWeight: 900,
              letterSpacing: "0.01em",
              cursor: "pointer",
              boxShadow: "0 4px 0 rgba(15, 78, 61, 0.35)",
            }}
          >
            <Dices size={22} /> Shake &amp; Start Round
          </button>

          <ModCard>
            <SectionHeader
              icon={<Users size={17} />}
              title="Hunters In The Room"
              hint={`${view.players.length} ${
                view.players.length === 1 ? "player" : "players"
              } ready`}
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {view.players.length === 0 ? (
                <span style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                  No players joined yet.
                </span>
              ) : (
                view.players.map((p) => (
                  <Chip key={p.participantId} style={{ paddingLeft: 5 }}>
                    <AvatarDot color={p.avatarColor} icon={p.avatarIcon} size={22} />
                    <span style={{ overflowWrap: "anywhere" }}>{p.nickname}</span>
                    {!p.connected ? (
                      <span style={{ opacity: 0.65 }}>· offline</span>
                    ) : null}
                  </Chip>
                ))
              )}
            </div>
          </ModCard>
        </>
      ) : null}

      {/* ------------------------------ PLAYING ------------------------------ */}
      {view.phase === "playing" ? (
        <>
          {/* Timer + controls */}
          <ModCard topAccent={view.paused ? P.ochre : P.emerald} style={{ gap: 10 }}>
            <SectionHeader
              icon={<Timer size={18} />}
              title="Round Clock"
              hint={
                view.paused
                  ? "Paused — every phone is frozen."
                  : "Countdown across all devices."
              }
              right={
                <Chip tone={view.paused ? "ochre" : timerUrgent ? "coral" : "emerald"}>
                  {view.paused ? "PAUSED" : timerUrgent ? "HURRY!" : "LIVE"}
                </Chip>
              }
            />
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                className="wsh-tabular"
                aria-label="Time remaining"
                style={{
                  fontSize: 46,
                  fontWeight: 900,
                  lineHeight: 1,
                  letterSpacing: "-0.04em",
                  color: view.paused ? P.coralDeep : timerUrgent ? P.coral : P.ink,
                  ...TABULAR,
                  flexShrink: 0,
                }}
              >
                {formatWordShakeSeconds(timer.remainingMs)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    height: 12,
                    borderRadius: 999,
                    background: P.cardAlt,
                    border: `1px solid ${P.border}`,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${timerProgress * 100}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: view.paused
                        ? P.ochre
                        : timerUrgent
                          ? P.coral
                          : P.emerald,
                      transition: "width 0.12s linear",
                    }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`wsh-btn ${view.paused ? "wsh-btn-sage" : "wsh-btn-ghost"}`}
                onClick={() => dispatch({ type: "gm_pause_toggle" })}
                aria-label={view.paused ? "Resume round" : "Pause round"}
                style={{
                  flex: "1 1 130px",
                  minHeight: 46,
                  padding: "11px 12px",
                  borderRadius: 14,
                  border: `1px solid ${view.paused ? P.emeraldBorder : P.borderStrong}`,
                  background: view.paused ? P.emeraldBtn : P.card,
                  color: view.paused ? P.emeraldBtnText : P.ink,
                  fontSize: 13,
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  cursor: "pointer",
                  boxShadow: "0 3px 0 rgba(31, 26, 23, 0.14)",
                }}
              >
                {view.paused ? <Play size={15} /> : <Pause size={15} />}
                {view.paused ? "Resume Round" : "Pause Round"}
              </button>
              <ConfirmActionButton
                label="End Round Early"
                confirmLabel="Tap again to end"
                icon={<Square size={14} />}
                tone="coral"
                onConfirm={() =>
                  dispatch({ type: "gm_end_round", expectedPhase: "playing" })
                }
              />
            </div>
          </ModCard>

          {/* Board preview */}
          <ModCard>
            <SectionHeader
              icon={<Grid2x2 size={17} />}
              title="Board Preview"
              hint="Read-only — matches every player's grid."
              right={
                view.themeWordCountOnBoard > 0 ? (
                  <Chip tone="ochre">
                    <Gift size={13} /> {view.themeWordCountOnBoard} theme{" "}
                    {view.themeWordCountOnBoard === 1 ? "word" : "words"}
                  </Chip>
                ) : null
              }
            />
            <BoardPreview board={view.board} gridSize={view.gridSize} />
          </ModCard>

          {/* Host spoiler panel */}
          <ModCard topAccent={P.coral}>
            <SectionHeader
              icon={<Eye size={17} />}
              title="Host Spoilers"
              hint="Never shown on the Big Screen."
              tone="coral"
              right={
                <Chip tone="coral" style={{ letterSpacing: "0.05em" }}>
                  <AlertTriangle size={12} /> MODERATOR ONLY
                </Chip>
              }
            />

            {/* Seeded theme bonus words */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: P.muted,
                }}
              >
                Seeded Theme Bonus Words (+25)
              </div>
              {moderatorSpoiler && moderatorSpoiler.seededThemeWords.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {moderatorSpoiler.seededThemeWords.map((entry) => (
                    <div
                      key={entry.word}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 8,
                        background: P.ochreSoft,
                        border: `1px solid ${P.ochreBorder}`,
                        borderRadius: 12,
                        padding: "7px 10px",
                        minWidth: 0,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                        <Lightbulb size={14} color={P.coralDeep} aria-hidden="true" />
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 900,
                            letterSpacing: "0.04em",
                            textTransform: "uppercase",
                            color: P.coralDeep,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          {entry.word}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: P.muted,
                          textAlign: "right",
                          minWidth: 0,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {entry.hint ?? ""}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                  {hasPacks
                    ? "No theme bonus words were seeded on this grid."
                    : "Classic mode — no theme packs active."}
                </div>
              )}
            </div>

            {/* Top possible words */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: P.muted,
                }}
              >
                Top Possible Words · Commentary Cheat Sheet
              </div>
              {moderatorSpoiler && moderatorSpoiler.topBoardWords.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {moderatorSpoiler.topBoardWords.slice(0, 14).map((entry, idx) => (
                    <span
                      key={`${entry.word}-${idx}`}
                      className="wsh-chip wsh-tabular"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 9px",
                        borderRadius: 999,
                        background: P.emeraldSoft,
                        border: `1px solid ${P.emeraldBorder}`,
                        color: P.ink,
                        fontSize: 12,
                        fontWeight: 800,
                        ...TABULAR,
                      }}
                    >
                      <span style={{ textTransform: "uppercase" }}>{entry.word}</span>
                      <span style={{ color: P.emerald, fontWeight: 900 }}>
                        {entry.points}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                  No board analysis yet.
                </div>
              )}
            </div>

            {/* Live submissions feed */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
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
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: P.muted,
                  }}
                >
                  Live Submissions Feed
                </span>
                <Chip>
                  <span className="wsh-tabular" style={TABULAR}>
                    {feedNewestFirst.length} found
                  </span>
                </Chip>
              </div>
              {feedNewestFirst.length === 0 ? (
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: P.muted,
                    background: P.cardAlt,
                    border: `1px solid ${P.border}`,
                    borderRadius: 12,
                    padding: "10px 12px",
                  }}
                >
                  No words submitted yet — the room is still scanning the grid.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {feedNewestFirst.slice(0, 24).map((entry, idx) => (
                    <div
                      key={`${entry.ownerId}-${entry.word}-${entry.submittedAt}-${idx}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        background: P.cardAlt,
                        border: `1px solid ${P.border}`,
                        borderRadius: 11,
                        padding: "6px 10px",
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "baseline",
                          gap: 7,
                          minWidth: 0,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 900,
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                            color: P.ink,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {entry.word}
                        </span>
                        {entry.isThemeBonus ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                              fontSize: 10,
                              fontWeight: 900,
                              color: P.coralDeep,
                              background: P.ochreSoft,
                              border: `1px solid ${P.ochreBorder}`,
                              borderRadius: 999,
                              padding: "1px 6px",
                            }}
                          >
                            <Sparkles size={10} /> THEME
                          </span>
                        ) : null}
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: P.muted,
                            overflowWrap: "anywhere",
                          }}
                        >
                          {entry.ownerName}
                          {entry.teamName ? ` · ${entry.teamName}` : ""}
                        </span>
                      </div>
                      <span
                        className="wsh-tabular"
                        style={{
                          fontSize: 13,
                          fontWeight: 900,
                          color: P.emerald,
                          flexShrink: 0,
                          ...TABULAR,
                        }}
                      >
                        +{entry.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </ModCard>

          {/* Live word-count table */}
          <ModCard>
            <SectionHeader
              icon={<Users size={17} />}
              title={isTeamsMode ? "Live Team Word Counts" : "Live Hunter Word Counts"}
              hint="Word counts refresh in real time; strings stay secret."
            />
            {isTeamsMode ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {orderedTeams.map((team, idx) => (
                  <div
                    key={team.teamId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      background: P.cardAlt,
                      border: `1px solid ${P.border}`,
                      borderRadius: 13,
                      padding: "8px 10px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      className="wsh-tabular"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 8,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 12,
                        fontWeight: 800,
                        flexShrink: 0,
                        ...TABULAR,
                        ...rankStyle(
                          teamsScoreless ? idx + 1 : (orderedTeamRanks[idx] ?? idx + 1),
                          teamsScoreless,
                        ),
                      }}
                    >
                      {teamsScoreless ? idx + 1 : (orderedTeamRanks[idx] ?? idx + 1)}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 4,
                        background: team.color,
                        border: "1.5px solid rgba(255,255,255,0.6)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          color: P.ink,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {team.teamName}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: P.muted,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {team.memberNames.join(", ") || "No members"}
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div
                        className="wsh-tabular"
                        style={{ fontSize: 14, fontWeight: 900, color: P.emerald, ...TABULAR }}
                      >
                        {team.roundWordCount}{" "}
                        {team.roundWordCount === 1 ? "word" : "words"}
                      </div>
                      <div
                        className="wsh-tabular"
                        style={{ fontSize: 11, fontWeight: 700, color: P.muted, ...TABULAR }}
                      >
                        {scoreLabel(team.roundScore, config.scoringMode)} · {team.totalScore} total
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {orderedPlayers.length === 0 ? (
                  <span style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                    No players in the room yet.
                  </span>
                ) : (
                  orderedPlayers.map((player, idx) => (
                    <div
                      key={player.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        background: P.cardAlt,
                        border: `1px solid ${P.border}`,
                        borderRadius: 13,
                        padding: "8px 10px",
                        minWidth: 0,
                        opacity: player.connected ? 1 : 0.6,
                      }}
                    >
                      <span
                        className="wsh-tabular"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 8,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 12,
                          fontWeight: 800,
                          flexShrink: 0,
                          ...TABULAR,
                          ...rankStyle(
                            playersScoreless
                              ? idx + 1
                              : (orderedPlayerRanks[idx] ?? idx + 1),
                            playersScoreless,
                          ),
                        }}
                      >
                        {playersScoreless ? idx + 1 : (orderedPlayerRanks[idx] ?? idx + 1)}
                      </span>
                      <AvatarDot color={player.avatarColor} icon={player.avatarIcon} size={28} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            color: P.ink,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {player.nickname}
                          {player.isGm ? (
                            <span style={{ fontSize: 11, fontWeight: 700, color: P.muted }}>
                              {" "}
                              · GM
                            </span>
                          ) : null}
                        </div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: P.muted }}>
                          {player.teamName ?? (player.connected ? "Hunting" : "Offline")}
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <div
                          className="wsh-tabular"
                          style={{ fontSize: 14, fontWeight: 900, color: P.emerald, ...TABULAR }}
                        >
                          {player.roundWordCount}{" "}
                          {player.roundWordCount === 1 ? "word" : "words"}
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{ fontSize: 11, fontWeight: 700, color: P.muted, ...TABULAR }}
                        >
                          {scoreLabel(player.roundScore, config.scoringMode)} ·{" "}
                          {player.totalScore} total
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </ModCard>
        </>
      ) : null}

      {/* --------------------------- ROUND REVEAL --------------------------- */}
      {view.phase === "round_reveal" ? (
        <>
          <ModCard topAccent={P.ochre}>
            <SectionHeader
              icon={<Trophy size={18} />}
              title={`Round ${view.roundNumber} Reveal`}
              hint={`${reveal?.totalBoardWords ?? 0} total words on the board`}
              tone="ochre"
              right={
                <Chip tone={config.scoringMode === "unique_only" ? "emerald" : "ochre"}>
                  {config.scoringMode === "unique_only" ? "Unique Only" : "Keep All"}
                </Chip>
              }
            />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              <div
                style={{
                  background: P.emeraldSoft,
                  border: `1px solid ${P.emeraldBorder}`,
                  borderRadius: 14,
                  padding: "10px 12px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: P.emerald,
                  }}
                >
                  Longest Word
                </div>
                {reveal?.longestWordFound ? (
                  <>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: 900,
                        color: P.ink,
                        textTransform: "uppercase",
                        overflowWrap: "break-word",
                        lineHeight: 1.15,
                        marginTop: 2,
                      }}
                    >
                      {reveal.longestWordFound.word}
                    </div>
                    <div className="wsh-tabular" style={{ fontSize: 11.5, fontWeight: 700, color: P.muted, ...TABULAR }}>
                      {reveal.longestWordFound.ownerName} · +{reveal.longestWordFound.points}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, fontWeight: 600, color: P.muted, marginTop: 2 }}>
                    No valid words found.
                  </div>
                )}
              </div>

              <div
                style={{
                  background: P.ochreSoft,
                  border: `1px solid ${P.ochreBorder}`,
                  borderRadius: 14,
                  padding: "10px 12px",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: P.coralDeep,
                  }}
                >
                  Best Word
                </div>
                {reveal?.highestScoringWord ? (
                  <>
                    <div
                      style={{
                        fontSize: 16,
                        fontWeight: 900,
                        color: P.ink,
                        textTransform: "uppercase",
                        overflowWrap: "break-word",
                        lineHeight: 1.15,
                        marginTop: 2,
                      }}
                    >
                      {reveal.highestScoringWord.word}
                    </div>
                    <div className="wsh-tabular" style={{ fontSize: 11.5, fontWeight: 700, color: P.muted, ...TABULAR }}>
                      {reveal.highestScoringWord.ownerName} · +
                      {reveal.highestScoringWord.points}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, fontWeight: 600, color: P.muted, marginTop: 2 }}>
                    No scoring words yet.
                  </div>
                )}
              </div>
            </div>

            {reveal && reveal.themeWordsOnBoard.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: P.muted,
                  }}
                >
                  Theme Bonus Words Revealed
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {reveal.themeWordsOnBoard.map((entry) => (
                    <Chip key={entry.word} tone="ochre">
                      <Gift size={12} />
                      <span style={{ textTransform: "uppercase", fontWeight: 900 }}>
                        {entry.word}
                      </span>
                      <span style={{ opacity: 0.85 }}>
                        {entry.foundBy.length > 0
                          ? `· ${entry.foundBy.join(", ")}`
                          : "· missed"}
                      </span>
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}
          </ModCard>

          {/* Cancelled duplicates */}
          <ModCard>
            <SectionHeader
              icon={<XCircle size={17} />}
              title="Cancelled Duplicates"
              hint={
                config.scoringMode === "unique_only"
                  ? "Words found by more than one hunter cancel out."
                  : "Keep All Words mode — nothing cancels."
              }
              tone="coral"
              right={
                <Chip tone={config.scoringMode === "unique_only" ? "coral" : "neutral"}>
                  <span className="wsh-tabular" style={TABULAR}>
                    {reveal?.cancelledDuplicates.length ?? 0}
                  </span>
                </Chip>
              }
            />
            {config.scoringMode === "keep_all" ? (
              <div style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                Keep All Words mode is active — every hunter keeps credit for shared finds.
              </div>
            ) : (reveal?.cancelledDuplicates.length ?? 0) === 0 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: 13,
                  fontWeight: 700,
                  color: P.emerald,
                }}
              >
                <CheckCircle2 size={16} /> Zero collisions — every word stayed unique!
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(reveal?.cancelledDuplicates ?? []).map((group) => (
                  <div
                    key={group.word}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      background: P.dangerSoft,
                      border: `1px solid ${P.coralBorder}`,
                      borderRadius: 12,
                      padding: "7px 10px",
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 900,
                          textTransform: "uppercase",
                          letterSpacing: "0.03em",
                          color: P.coralDeep,
                          textDecoration: "line-through",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {group.word}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: P.muted,
                          overflowWrap: "anywhere",
                        }}
                      >
                        Found by {group.foundBy.join(" & ")}
                        {group.isThemeBonus ? " · theme bonus lost" : ""}
                      </div>
                    </div>
                    <span
                      className="wsh-tabular"
                      style={{
                        fontSize: 12,
                        fontWeight: 900,
                        color: P.coralDeep,
                        flexShrink: 0,
                        ...TABULAR,
                      }}
                    >
                      −{group.basePoints}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </ModCard>

          {/* Top missed words */}
          <ModCard>
            <SectionHeader
              icon={<Lightbulb size={17} />}
              title="Top Missed Words"
              hint="Share these for the next round's strategy."
              tone="ochre"
            />
            {(reveal?.missedTopWords.length ?? 0) === 0 ? (
              <div style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                Nothing missed worth calling out — the room swept the board!
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(reveal?.missedTopWords ?? []).map((word, idx) => (
                  <span
                    key={`${word.word}-${idx}`}
                    className="wsh-chip wsh-tabular"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "5px 10px",
                      borderRadius: 999,
                      background: word.isThemeBonus ? P.ochreSoft : P.cardAlt,
                      border: `1px solid ${word.isThemeBonus ? P.ochreBorder : P.border}`,
                      fontSize: 12,
                      fontWeight: 800,
                      color: P.ink,
                      ...TABULAR,
                    }}
                  >
                    {word.isThemeBonus ? <Gift size={12} color={P.coralDeep} /> : null}
                    <span style={{ textTransform: "uppercase" }}>{word.word}</span>
                    <span style={{ color: P.emerald, fontWeight: 900 }}>+{word.points}</span>
                  </span>
                ))}
              </div>
            )}
          </ModCard>

          {/* Standings */}
          <ModCard>
            <SectionHeader
              icon={<Users size={17} />}
              title="Round Standings"
              hint="Totals after this round."
            />
            {revealUsesTeams ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {revealTeams.map((team, idx) => (
                  <div
                    key={team.teamId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      background: P.cardAlt,
                      border: `1px solid ${P.border}`,
                      borderRadius: 13,
                      padding: "8px 10px",
                      minWidth: 0,
                    }}
                  >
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
                        ...TABULAR,
                        ...rankStyle(
                          revealTeamsScoreless ? idx + 1 : (revealTeamRanks[idx] ?? idx + 1),
                          revealTeamsScoreless,
                        ),
                      }}
                    >
                      {revealTeamsScoreless ? idx + 1 : (revealTeamRanks[idx] ?? idx + 1)}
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
                          fontSize: 14,
                          fontWeight: 800,
                          color: P.ink,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {team.teamName}
                      </div>
                      <div
                        className="wsh-tabular"
                        style={{ fontSize: 11, fontWeight: 700, color: P.muted, ...TABULAR }}
                      >
                        {team.roundWordCount} {team.roundWordCount === 1 ? "word" : "words"} · +
                        {team.roundScore ?? 0} this round
                        {team.cancelledWordCount ? ` · ${team.cancelledWordCount} cancelled` : ""}
                      </div>
                    </div>
                    <span
                      className="wsh-tabular"
                      style={{ fontSize: 18, fontWeight: 900, color: P.ink, flexShrink: 0, ...TABULAR }}
                    >
                      {team.totalScore}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {revealPlayers.length === 0 ? (
                  <span style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                    Standings appear once players start submitting.
                  </span>
                ) : (
                  revealPlayers.map((player, idx) => (
                    <div
                      key={player.participantId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        background: P.cardAlt,
                        border: `1px solid ${P.border}`,
                        borderRadius: 13,
                        padding: "8px 10px",
                        minWidth: 0,
                      }}
                    >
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
                          ...TABULAR,
                          ...rankStyle(
                            revealPlayersScoreless
                              ? idx + 1
                              : (revealPlayerRanks[idx] ?? idx + 1),
                            revealPlayersScoreless,
                          ),
                        }}
                      >
                        {revealPlayersScoreless ? idx + 1 : (revealPlayerRanks[idx] ?? idx + 1)}
                      </span>
                      <AvatarDot color={player.avatarColor} icon={player.avatarIcon} size={28} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            color: P.ink,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {player.nickname}
                        </div>
                        <div
                          className="wsh-tabular"
                          style={{ fontSize: 11, fontWeight: 700, color: P.muted, ...TABULAR }}
                        >
                          {player.roundWordCount} {player.roundWordCount === 1 ? "word" : "words"} · +
                          {player.roundScore ?? 0} this round
                          {player.cancelledWordCount
                            ? ` · ${player.cancelledWordCount} cancelled`
                            : ""}
                        </div>
                        {wordsByOwner(player.words).length > 0 ? (
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 4,
                              marginTop: 4,
                            }}
                          >
                            {wordsByOwner(player.words)
                              .filter((w) => !w.cancelled)
                              .slice(0, 6)
                              .map((w, wi) => (
                                <span
                                  key={`${w.word}-${wi}`}
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 800,
                                    textTransform: "uppercase",
                                    color: P.ink,
                                    background: P.card,
                                    border: `1px solid ${P.border}`,
                                    borderRadius: 6,
                                    padding: "1px 5px",
                                  }}
                                >
                                  {w.word} +{w.points}
                                </span>
                              ))}
                          </div>
                        ) : null}
                      </div>
                      <span
                        className="wsh-tabular"
                        style={{ fontSize: 18, fontWeight: 900, color: P.ink, flexShrink: 0, ...TABULAR }}
                      >
                        {player.totalScore}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </ModCard>

          <button
            type="button"
            className="wsh-btn wsh-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: "round_reveal" })}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 9,
              width: "100%",
              minHeight: 56,
              padding: "15px 18px",
              borderRadius: 18,
              border: `1px solid ${P.emeraldBorder}`,
              background: P.emeraldBtn,
              color: P.emeraldBtnText,
              fontSize: 16,
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 4px 0 rgba(15, 78, 61, 0.35)",
            }}
          >
            {view.roundNumber >= view.totalRounds ? (
              <>
                <Trophy size={20} /> Final Podium
              </>
            ) : (
              <>
                Next Round <ArrowRight size={18} />
              </>
            )}
          </button>
        </>
      ) : null}

      {/* ---------------------------- FINAL PODIUM ---------------------------- */}
      {view.phase === "final_podium" ? (
        <>
          <ModCard topAccent={P.ochre}>
            <SectionHeader
              icon={<Trophy size={18} />}
              title="Final Podium"
              hint={
                awards?.winnerLabel === "No winner"
                  ? (awards.summary ?? "No winner")
                  : `${view.totalRounds} ${
                      view.totalRounds === 1 ? "round" : "rounds"
                    } complete`
              }
              tone="ochre"
            />
          </ModCard>

          <ModCard>
            <SectionHeader
              icon={<Sparkles size={17} />}
              title="Match Awards"
              hint="Bragging rights from across the match."
              tone="ochre"
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {[
                {
                  label: "Longest Word",
                  icon: <Target size={15} />,
                  value: awards?.longestWord
                    ? `${awards.longestWord.word.toUpperCase()} · +${awards.longestWord.points}`
                    : "—",
                  owner: awards?.longestWord?.ownerName ?? null,
                },
                {
                  label: "Best Word",
                  icon: <Crown size={15} />,
                  value: awards?.bestWord
                    ? `${awards.bestWord.word.toUpperCase()} · +${awards.bestWord.points}`
                    : "—",
                  owner: awards?.bestWord?.ownerName ?? null,
                },
                {
                  label: "Most Unique Words",
                  icon: <CheckCircle2 size={15} />,
                  value: awards?.mostUniqueWords
                    ? `${awards.mostUniqueWords.count} words`
                    : "—",
                  owner: awards?.mostUniqueWords?.ownerName ?? null,
                },
                {
                  label: "Most Cancelled Words",
                  icon: <XCircle size={15} />,
                  value: awards?.mostCancelledWords
                    ? `${awards.mostCancelledWords.count} cancelled`
                    : "—",
                  owner: awards?.mostCancelledWords?.ownerName ?? null,
                },
              ].map((award) => (
                <div
                  key={award.label}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    background: P.cardAlt,
                    border: `1px solid ${P.border}`,
                    borderRadius: 13,
                    padding: "9px 11px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 9,
                        background: P.ochreSoft,
                        color: P.coralDeep,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {award.icon}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          letterSpacing: "0.07em",
                          textTransform: "uppercase",
                          color: P.muted,
                        }}
                      >
                        {award.label}
                      </div>
                      <div
                        style={{
                          fontSize: 13.5,
                          fontWeight: 800,
                          color: P.ink,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {award.value}
                      </div>
                    </div>
                  </div>
                  {award.owner ? (
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 800,
                        color: P.muted,
                        textAlign: "right",
                        minWidth: 0,
                        overflowWrap: "anywhere",
                        flexShrink: 0,
                        maxWidth: "40%",
                      }}
                    >
                      {award.owner}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </ModCard>

          <ModCard>
            <SectionHeader
              icon={<Users size={17} />}
              title="Final Standings"
              hint="Every round combined."
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {(isTeamsMode ? orderedTeams : orderedPlayers).length === 0 ? (
                <span style={{ fontSize: 12, fontWeight: 600, color: P.muted }}>
                  No standings to show.
                </span>
              ) : isTeamsMode ? (
                orderedTeams.map((team, idx) => {
                  const rank = teamsScoreless ? idx + 1 : (orderedTeamRanks[idx] ?? idx + 1);
                  const isGold = !teamsScoreless && rank === 1;
                  return (
                  <div
                    key={team.teamId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      background: isGold ? P.ochreSoft : P.cardAlt,
                      border: `1px solid ${isGold ? P.ochreBorder : P.border}`,
                      borderRadius: 13,
                      padding: "9px 11px",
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
                        fontSize: 13,
                        fontWeight: 900,
                        flexShrink: 0,
                        ...TABULAR,
                        ...rankStyle(rank, teamsScoreless),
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
                          fontSize: 15,
                          fontWeight: 800,
                          color: P.ink,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {team.teamName}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: P.muted }}>
                        {team.memberNames.join(", ") || `${team.memberIds.length} players`}
                      </div>
                    </div>
                    <span
                      className="wsh-tabular"
                      style={{ fontSize: 20, fontWeight: 900, color: P.ink, flexShrink: 0, ...TABULAR }}
                    >
                      {team.totalScore}
                    </span>
                  </div>
                  );
                })
              ) : (
                orderedPlayers.map((player, idx) => {
                  const rank = playersScoreless ? idx + 1 : (orderedPlayerRanks[idx] ?? idx + 1);
                  const isGold = !playersScoreless && rank === 1;
                  return (
                  <div
                    key={player.participantId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      background: isGold ? P.ochreSoft : P.cardAlt,
                      border: `1px solid ${isGold ? P.ochreBorder : P.border}`,
                      borderRadius: 13,
                      padding: "9px 11px",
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
                        fontSize: 13,
                        fontWeight: 900,
                        flexShrink: 0,
                        ...TABULAR,
                        ...rankStyle(rank, playersScoreless),
                      }}
                    >
                      {rank}
                    </span>
                    <AvatarDot color={player.avatarColor} icon={player.avatarIcon} size={30} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 800,
                          color: P.ink,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {player.nickname}
                      </div>
                      {player.bestWord ? (
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: P.muted,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Best: {player.bestWord.word.toUpperCase()} (+
                          {player.bestWord.points})
                        </div>
                      ) : null}
                    </div>
                    <span
                      className="wsh-tabular"
                      style={{ fontSize: 20, fontWeight: 900, color: P.ink, flexShrink: 0, ...TABULAR }}
                    >
                      {player.totalScore}
                    </span>
                  </div>
                  );
                })
              )}
            </div>
          </ModCard>

          <button
            type="button"
            className="wsh-btn wsh-btn-primary"
            onClick={handleRematch}
            disabled={rematchLocking}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 9,
              width: "100%",
              minHeight: 56,
              padding: "15px 18px",
              borderRadius: 18,
              border: `1px solid ${P.emeraldBorder}`,
              background: P.emeraldBtn,
              color: P.emeraldBtnText,
              fontSize: 16,
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 4px 0 rgba(15, 78, 61, 0.35)",
            }}
          >
            <RotateCw size={18} /> Play Again
          </button>
        </>
      ) : null}
    </div>
  );
}
