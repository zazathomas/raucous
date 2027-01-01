import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { getAvatarColor } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  CornerDownLeft,
  Crown,
  Eye,
  Flag,
  Flame,
  Hourglass,
  Lightbulb,
  ListChecks,
  Pause,
  Play,
  ShieldCheck,
  SkipForward,
  Star,
  Swords,
  Tag,
  Trophy,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import {
  RIDDLES_MANIFEST,
  resolveOverrideConfirmTap,
  type RiddlesAction,
  type RiddlesAttemptView,
  type RiddlesCardView,
  type RiddlesMode,
  type RiddlesPlayerView as RiddlesPlayerViewState,
  type RiddlesRevealView,
} from "../shared/index.js";
import { JokerIcon } from "./JokerIcon.js";
import { ensureRiddlesStyles, PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Clock, timer & confirmation hooks                                          */
/* -------------------------------------------------------------------------- */

function useRiddlesNow(serverNow: number): number {
  const offsetRef = useRef<number>(serverNow - Date.now());
  const [, setTick] = useState(0);

  useEffect(() => {
    offsetRef.current = serverNow - Date.now();
    setTick((n) => n + 1);
  }, [serverNow]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const id = window.setInterval(() => setTick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, []);

  return Date.now() + offsetRef.current;
}

function formatSeconds(remainingMs: number): string {
  return `${Math.max(0, Math.ceil(remainingMs / 1000))}s`;
}

function computeRemainingMs(view: RiddlesPlayerViewState, now: number): number | null {
  if (view.phase !== "answering") return null;
  if (view.paused) {
    if (view.remainingMsWhenPaused != null) return Math.max(0, view.remainingMsWhenPaused);
    if (view.timerTotalSeconds != null) return view.timerTotalSeconds * 1000;
    return null;
  }
  if (view.timerEndsAt != null) return Math.max(0, view.timerEndsAt - now);
  if (view.timerTotalSeconds != null) return view.timerTotalSeconds * 1000;
  return null;
}

function useArmedFlag(resetKey: string, durationMs = 3500) {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clear = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    clear();
    setArmed(false);
  }, [resetKey]);

  useEffect(() => () => clear(), []);

  const arm = () => {
    clear();
    setArmed(true);
    timerRef.current = window.setTimeout(() => {
      setArmed(false);
      timerRef.current = null;
    }, durationMs);
  };

  const disarm = () => {
    clear();
    setArmed(false);
  };

  return { armed, arm, disarm };
}

function useArmedKey(resetKey: string, durationMs = 4000) {
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clear = () => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    clear();
    setArmedKey(null);
  }, [resetKey]);

  useEffect(() => () => clear(), []);

  const armKey = (key: string) => {
    clear();
    setArmedKey(key);
    timerRef.current = window.setTimeout(() => {
      setArmedKey(null);
      timerRef.current = null;
    }, durationMs);
  };

  const disarm = () => {
    clear();
    setArmedKey(null);
  };

  return { armedKey, armKey, disarm };
}

/* -------------------------------------------------------------------------- */
/* Small presentational helpers                                               */
/* -------------------------------------------------------------------------- */

const MODE_BLURBS: Record<RiddlesMode, string> = {
  solo: "One player against the Joker's clock. Crack each riddle before time runs out.",
  turn_based: "Players rotate riddle by riddle. A miss or pass opens a steal chance for the next in line.",
  teams: "Squads rotate together. A miss or pass hands the next squad a timed steal chance.",
  free_for_all: "Everyone races at once. The fastest correct answer takes the points and a speed bonus.",
};

const MODE_NAMES: Record<RiddlesMode, string> = {
  solo: "Solo",
  turn_based: "Turn-by-Turn",
  teams: "Groups",
  free_for_all: "Free-for-All",
};

function difficultyMeta(difficulty: RiddlesCardView["difficulty"]): {
  label: string;
  bg: string;
  fg: string;
  border: string;
} {
  if (difficulty === "easy") {
    return {
      label: "Easy",
      bg: PALETTE.successSoft,
      fg: PALETTE.success,
      border: PALETTE.successBorder,
    };
  }
  if (difficulty === "hard") {
    return {
      label: "Hard",
      bg: PALETTE.dangerSoft,
      fg: PALETTE.rust,
      border: PALETTE.dangerBorder,
    };
  }
  return {
    label: "Medium",
    bg: PALETTE.goldSoft,
    fg: PALETTE.goldText,
    border: PALETTE.goldBorder,
  };
}

function AvatarBadge({
  color,
  icon,
  size = 28,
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
        border: `2px solid ${swatch.softHex}`,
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

function SectionLabel({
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
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11.5,
          fontWeight: 800,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: PALETTE.muted,
          minWidth: 0,
        }}
      >
        <span aria-hidden="true" style={{ display: "inline-flex", color: PALETTE.accentStrong }}>
          {icon}
        </span>
        <span className="rdl-wrap">{title}</span>
      </span>
      {right}
    </div>
  );
}

function rankBadgeStyle(rank: number, scoreless = false): {
  background: string;
  color: string;
  border: string;
} {
  if (!scoreless && rank === 1) {
    return {
      background: PALETTE.gold,
      color: "var(--g-on-ochre, #FFFFFF)",
      border: `1px solid var(--rdl-gold-border, #EBD39A)`,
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

/** Shared tie ranks by score equality, matching engine rankScoreEntries. */
function computeTieRanks(rows: readonly { score: number }[]): number[] {
  let previousScore: number | undefined;
  let previousRank = 0;
  return rows.map((row, index) => {
    const rank =
      previousScore !== undefined && row.score === previousScore
        ? previousRank
        : index + 1;
    previousScore = row.score;
    previousRank = rank;
    return rank;
  });
}

function TimerPill({
  remainingMs,
  totalMs,
}: {
  remainingMs: number;
  totalMs: number;
}) {
  const urgent =
    remainingMs <= 10_000 || (totalMs > 0 && remainingMs / totalMs <= 0.25);
  return (
    <span
      role="timer"
      aria-label={`${Math.max(0, Math.ceil(remainingMs / 1000))} seconds remaining`}
      className={`rdl-timer-pill rdl-tabular${urgent ? " rdl-timer-pill--urgent" : ""}`}
    >
      <Clock size={13} /> {formatSeconds(remainingMs)}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Top bar                                                                    */
/* -------------------------------------------------------------------------- */

function TopBar({
  view,
  dispatch,
  remainingMs,
  totalMs,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
  remainingMs: number | null;
  totalMs: number;
}) {
  const myPlayer = view.players.find((p) => p.participantId === view.viewerId);
  const myTeam =
    view.mode === "teams" && view.viewerTeamIndex != null
      ? view.teams.find((team) => team.index === view.viewerTeamIndex)
      : undefined;
  const score = myTeam ? myTeam.score : (myPlayer?.score ?? 0);
  const streak = myTeam ? myTeam.streak : (myPlayer?.streak ?? 0);
  const hasScoreBadge = Boolean(myTeam || myPlayer);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 7,
        flexWrap: "wrap",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
        <span
          className="rdl-chip"
          style={{
            background: PALETTE.accentSoft,
            color: PALETTE.accentStrong,
            borderColor: PALETTE.accentBorder,
            padding: "5px 10px",
          }}
        >
          <JokerIcon size={14} />
          {view.phase === "finished" ? (
            "Finale"
          ) : (
            <span className="rdl-tabular">
              Riddle {view.riddleNumber}/{view.totalRiddles}
            </span>
          )}
        </span>
        {view.paused ? (
          <span
            className="rdl-chip"
            style={{
              background: PALETTE.goldSoft,
              color: PALETTE.goldText,
              borderColor: PALETTE.goldBorder,
              padding: "4px 9px",
            }}
          >
            <Pause size={12} /> Paused
          </span>
        ) : null}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
        {view.phase === "answering" && remainingMs != null ? (
          <TimerPill remainingMs={remainingMs} totalMs={totalMs} />
        ) : null}
        {hasScoreBadge ? (
          <span
            className="rdl-chip rdl-tabular"
            style={{
              background: PALETTE.card,
              color: PALETTE.ink,
              borderColor: PALETTE.border,
              padding: "5px 9px",
              fontWeight: 800,
            }}
          >
            <Star size={12} color={PALETTE.goldText} /> {score} pts
          </span>
        ) : null}
        {hasScoreBadge && streak > 0 ? (
          <span
            className="rdl-chip rdl-tabular"
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              borderColor: PALETTE.terracottaBorder,
              padding: "4px 8px",
              fontWeight: 800,
            }}
          >
            <Flame size={12} /> {streak}
          </span>
        ) : null}
        {view.canActAsGm && view.phase === "answering" ? (
          <button
            type="button"
            className="rdl-btn rdl-btn-ghost"
            aria-label={view.paused ? "Resume game" : "Pause game"}
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ minHeight: 44, padding: "6px 10px", fontSize: 12 }}
          >
            {view.paused ? <Play size={14} /> : <Pause size={14} />}
            <span>{view.paused ? "Resume" : "Pause"}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Riddle card & attempt chips                                                */
/* -------------------------------------------------------------------------- */

function RiddleCard({
  card,
  hintRevealed,
  hintsEnabled,
}: {
  card: RiddlesCardView | null;
  hintRevealed: boolean;
  hintsEnabled: boolean;
}) {
  if (!card) {
    return (
      <article className="rdl-riddle-card rdl-slide-up" style={{ padding: 20, textAlign: "center" }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: PALETTE.muted }}>
          Shuffling the Joker's deck…
        </div>
      </article>
    );
  }
  const diff = difficultyMeta(card.difficulty);
  return (
    <article className="rdl-riddle-card rdl-slide-up" aria-label="Current riddle">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 7,
          flexWrap: "wrap",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          <span
            className="rdl-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.ink,
              borderColor: PALETTE.border,
              padding: "3px 9px",
              fontSize: 11,
            }}
          >
            <Tag size={11} /> {card.category}
          </span>
          <span
            className="rdl-chip"
            style={{
              background: diff.bg,
              color: diff.fg,
              borderColor: diff.border,
              padding: "3px 9px",
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            {diff.label}
          </span>
        </div>
        {hintRevealed ? (
          <span
            className="rdl-chip rdl-tabular"
            style={{
              background: PALETTE.goldSoft,
              color: PALETTE.goldText,
              borderColor: PALETTE.goldBorder,
              padding: "3px 8px",
              fontSize: 10.5,
            }}
          >
            <Lightbulb size={11} /> Hint -30 pts
          </span>
        ) : hintsEnabled ? (
          <span
            className="rdl-chip"
            style={{
              background: "transparent",
              color: PALETTE.muted,
              borderColor: PALETTE.border,
              padding: "3px 8px",
              fontSize: 10.5,
            }}
          >
            <Lightbulb size={11} /> Hint on
          </span>
        ) : null}
      </div>

      <p
        className="rdl-display rdl-wrap"
        style={{
          margin: 0,
          fontSize: "clamp(18px, 4.8vw, 22px)",
          fontWeight: 600,
          lineHeight: 1.36,
          color: PALETTE.ink,
          letterSpacing: "-0.005em",
        }}
      >
        {card.riddle}
      </p>

      {hintRevealed && card.hint ? (
        <div
          className="rdl-clue rdl-slide-up"
          role="note"
          style={{ marginTop: 12, display: "flex", alignItems: "flex-start", gap: 8 }}
        >
          <Lightbulb
            size={16}
            color={PALETTE.goldText}
            style={{ flexShrink: 0, marginTop: 1 }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.goldText,
              }}
            >
              Joker's Clue
            </div>
            <div
              className="rdl-wrap"
              style={{
                fontSize: 13.5,
                fontWeight: 700,
                lineHeight: 1.4,
                color: PALETTE.ink,
                marginTop: 2,
              }}
            >
              {card.hint}
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function attemptKindClass(kind: RiddlesAttemptView["kind"]): string {
  switch (kind) {
    case "pass":
      return "rdl-attempt-chip--pass";
    case "timeout":
      return "rdl-attempt-chip--timeout";
    case "correct":
      return "rdl-attempt-chip--correct";
    case "override":
      return "rdl-attempt-chip--override";
    default:
      return "rdl-attempt-chip--wrong";
  }
}

function AttemptChip({ attempt }: { attempt: RiddlesAttemptView }) {
  const name = attempt.teamName ?? attempt.participantName;
  const cls = attemptKindClass(attempt.kind);
  let content: ReactNode;
  if (attempt.kind === "wrong") {
    content = (
      <>
        <X size={11} />
        <span style={{ fontWeight: 800 }}>{name}:</span>
        <span className="rdl-attempt-guess">“{attempt.guess ?? "…"}”</span>
      </>
    );
  } else if (attempt.kind === "pass") {
    content = (
      <>
        <SkipForward size={11} />
        <span style={{ fontWeight: 800 }}>{name}</span> passed
      </>
    );
  } else if (attempt.kind === "timeout") {
    content = (
      <>
        <Clock size={11} />
        <span style={{ fontWeight: 800 }}>{name}</span> timed out
      </>
    );
  } else {
    content = (
      <>
        <CheckCircle2 size={11} />
        <span style={{ fontWeight: 800 }}>{name}</span>
        {attempt.guess ? `: “${attempt.guess}”` : ""}
      </>
    );
  }
  return (
    <span className={`rdl-attempt-chip ${cls}`} title={attempt.isSteal ? "Steal attempt" : undefined}>
      {attempt.isSteal ? <Swords size={11} /> : null}
      {content}
    </span>
  );
}

function AttemptKindIcon({ kind }: { kind: RiddlesAttemptView["kind"] }) {
  if (kind === "correct") return <CheckCircle2 size={15} color={PALETTE.success} />;
  if (kind === "override") return <ShieldCheck size={15} color={PALETTE.success} />;
  if (kind === "pass") return <SkipForward size={15} color={PALETTE.goldText} />;
  if (kind === "timeout") return <Clock size={15} color={PALETTE.rust} />;
  return <XCircle size={15} color={PALETTE.muted} />;
}

/* -------------------------------------------------------------------------- */
/* Phase: Intro                                                               */
/* -------------------------------------------------------------------------- */

function IntroPhase({
  view,
  dispatch,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
}) {
  const useTeams = view.mode === "teams" && view.teams.length > 0;

  return (
    <>
      <div
        className="rdl-card rdl-slide-up"
        style={{
          padding: "18px 15px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 9,
          textAlign: "center",
          background: `linear-gradient(180deg, ${PALETTE.card} 0%, color-mix(in srgb, ${PALETTE.card} 86%, ${PALETTE.gold}) 100%)`,
        }}
      >
        <span
          className="rdl-joker-badge rdl-float"
          style={{ width: 68, height: 68 }}
          aria-hidden="true"
        >
          <JokerIcon size={36} />
        </span>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            flexWrap: "wrap",
            minWidth: 0,
          }}
        >
          <span
            className="rdl-chip rdl-tabular"
            style={{
              background: PALETTE.accentSoft,
              color: PALETTE.accentStrong,
              borderColor: PALETTE.accentBorder,
              padding: "4px 9px",
              fontSize: 11.5,
            }}
          >
            <JokerIcon size={12} /> {view.totalRiddles} riddles
          </span>
          <span
            className="rdl-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.ink,
              borderColor: PALETTE.border,
              padding: "4px 9px",
              fontSize: 11.5,
            }}
          >
            {MODE_NAMES[view.mode] ?? view.modeLabel}
          </span>
          <span
            className="rdl-chip"
            style={{
              background: PALETTE.card,
              color: PALETTE.ink,
              borderColor: PALETTE.border,
              padding: "4px 9px",
              fontSize: 11.5,
            }}
          >
            <Lightbulb size={12} /> {view.hintsEnabled ? "Hints on (-30 pts)" : "No hints"}
          </span>
        </div>
        <h1
          className="rdl-display rdl-wrap"
          style={{
            margin: 0,
            fontSize: "clamp(22px, 6.2vw, 27px)",
            fontWeight: 900,
            lineHeight: 1.08,
            color: PALETTE.ink,
          }}
        >
          Riddle Me This
        </h1>
        <p
          className="rdl-wrap"
          style={{
            margin: 0,
            fontSize: 13,
            fontWeight: 600,
            color: PALETTE.inkSoft,
            lineHeight: 1.45,
            maxWidth: 340,
          }}
        >
          {MODE_BLURBS[view.mode] ?? RIDDLES_MANIFEST.tagline}
        </p>
      </div>

      <div
        className="rdl-card"
        style={{ padding: 13, display: "flex", flexDirection: "column", gap: 9 }}
      >
        <SectionLabel
          icon={<Users size={15} />}
          title={useTeams ? "Squads in the Room" : "Players at the Table"}
          right={
            <span
              className="rdl-chip rdl-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.ink,
                borderColor: PALETTE.border,
                padding: "3px 8px",
                fontSize: 11,
              }}
            >
              {useTeams ? `${view.teams.length} squads` : `${view.players.length} players`}
            </span>
          }
        />
        {useTeams ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
              gap: 8,
              minWidth: 0,
            }}
          >
            {view.teams.map((team) => (
              <div
                key={team.id}
                style={{
                  background: PALETTE.cardAlt,
                  border: `1px solid ${PALETTE.border}`,
                  borderLeft: `4px solid ${team.color}`,
                  borderRadius: 12,
                  padding: "8px 10px",
                  minWidth: 0,
                }}
              >
                <div className="rdl-wrap" style={{ fontSize: 13.5, fontWeight: 800, color: PALETTE.ink }}>
                  {team.name}
                </div>
                <div
                  className="rdl-wrap"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: PALETTE.muted,
                    lineHeight: 1.35,
                    marginTop: 2,
                  }}
                >
                  {team.memberNames.join(", ") || "No members yet"}
                </div>
              </div>
            ))}
          </div>
        ) : view.players.length === 0 ? (
          <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for players to join…
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {view.players.map((player) => (
              <span
                key={player.participantId}
                className="rdl-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.ink,
                  borderColor: PALETTE.border,
                  padding: "4px 10px 4px 5px",
                  opacity: player.connected ? 1 : 0.6,
                }}
              >
                <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={22} />
                <span className="rdl-wrap">
                  {player.name}
                  {player.participantId === view.viewerId ? " (you)" : ""}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {view.canActAsGm ? (
        <button
          type="button"
          className="rdl-btn rdl-btn-primary"
          onClick={() => dispatch({ type: "gm_start", expectedPhase: "intro" })}
          style={{ width: "100%", minHeight: 54, padding: "12px 18px", fontSize: 16, fontWeight: 800 }}
        >
          <JokerIcon size={18} /> Deal First Riddle
        </button>
      ) : (
        <div
          className="rdl-card"
          role="status"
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
          <Hourglass size={16} style={{ flexShrink: 0 }} />
          <span className="rdl-wrap">Waiting for the host to deal the first riddle…</span>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Answering                                                           */
/* -------------------------------------------------------------------------- */

function TurnBanner({ view }: { view: RiddlesPlayerViewState }) {
  const holder = view.turnHolder;
  const isFreeForAll = view.mode === "free_for_all" || holder?.kind === "all";

  if (isFreeForAll) {
    return (
      <div
        className="rdl-turn-banner rdl-turn-banner--mine"
        role="status"
        style={{ alignItems: "center" }}
      >
        <span
          aria-hidden="true"
          style={{ display: "inline-flex", color: PALETTE.accentStrong, flexShrink: 0 }}
        >
          <Zap size={18} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            className="rdl-display rdl-wrap"
            style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.15, color: PALETTE.ink }}
          >
            Free-for-All Race
          </div>
          <div
            className="rdl-wrap"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.inkSoft,
              marginTop: 2,
              lineHeight: 1.35,
            }}
          >
            Fastest correct answer takes it — speed bonus up to +50 pts!
          </div>
        </div>
      </div>
    );
  }

  if (!holder) return null;

  const isTeam = holder.kind === "team";
  const label = isTeam ? (holder.teamName ?? "Squad") : `@${holder.participantName ?? "Player"}`;
  const isMine = isTeam
    ? view.viewerTeamIndex != null && holder.teamIndex === view.viewerTeamIndex
    : holder.kind === "player" && holder.participantId === view.viewerId;

  if (holder.isSteal) {
    return (
      <div className="rdl-steal-banner rdl-steal" role="status">
        <span aria-hidden="true" style={{ display: "inline-flex", flexShrink: 0, marginTop: 1 }}>
          <Swords size={20} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            className="rdl-display rdl-wrap"
            style={{ fontSize: 16, fontWeight: 900, letterSpacing: "0.04em", lineHeight: 1.1 }}
          >
            STEAL CHANCE!
          </div>
          <div
            className="rdl-wrap"
            style={{ fontSize: 12.5, fontWeight: 800, lineHeight: 1.35, marginTop: 3 }}
          >
            {label} can steal it!
            {isMine
              ? view.mode === "teams"
                ? " Your squad is up — huddle & fire!"
                : " That's you — fire your answer!"
              : ""}
          </div>
          {holder.upNextNames.length > 0 ? (
            <div
              className="rdl-wrap"
              style={{
                fontSize: 11,
                fontWeight: 700,
                lineHeight: 1.35,
                marginTop: 4,
                opacity: 0.92,
              }}
            >
              Up next to steal: {holder.upNextNames.join(" · ")}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rdl-turn-banner${isMine ? " rdl-turn-banner--mine" : ""}`}
      role="status"
    >
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          flexShrink: 0,
          marginTop: 1,
          color: isMine ? PALETTE.accentStrong : PALETTE.muted,
        }}
      >
        {isMine ? <Star size={18} /> : <Users size={18} />}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div
          className="rdl-display rdl-wrap"
          style={{
            fontSize: 15,
            fontWeight: 900,
            lineHeight: 1.15,
            color: PALETTE.ink,
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          {isTeam && holder.teamColor ? (
            <span
              aria-hidden="true"
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: holder.teamColor,
                border: "1.5px solid rgba(255, 255, 255, 0.7)",
                flexShrink: 0,
              }}
            />
          ) : null}
          <span>
            {isMine
              ? view.mode === "teams"
                ? "Your squad's turn!"
                : "Your turn!"
              : `${label}'s turn`}
          </span>
        </div>
        <div
          className="rdl-wrap"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.inkSoft,
            marginTop: 2,
            lineHeight: 1.35,
          }}
        >
          {isMine
            ? view.mode === "teams"
              ? "Your squad is up — huddle & fire!"
              : "Crack the riddle before the clock runs out."
            : "Miss or pass and the next in line gets a steal chance."}
        </div>
      </div>
    </div>
  );
}

function AnsweringPhase({
  view,
  dispatch,
  remainingMs,
  totalMs,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
  remainingMs: number | null;
  totalMs: number;
}) {
  const [guess, setGuess] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const skipConfirm = useArmedFlag(`skip:${view.riddleIndex}:${view.phase}`);
  const endConfirm = useArmedFlag(`end:${view.riddleIndex}:${view.phase}`);

  const holder = view.turnHolder;
  const isFreeForAll = view.mode === "free_for_all" || holder?.kind === "all";
  const canAnswer = view.canAnswerNow && !view.paused;

  useEffect(() => {
    setGuess("");
  }, [view.riddleIndex]);

  useEffect(() => {
    if (!canAnswer) setGuess("");
  }, [canAnswer]);

  useEffect(() => {
    if (!canAnswer) return undefined;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [canAnswer, view.riddleIndex, holder?.participantId, holder?.teamIndex, holder?.isSteal]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canAnswer) return;
    const trimmed = guess.trim();
    if (!trimmed) return;
    dispatch({ type: "submit_answer", guess: trimmed });
    setGuess("");
    inputRef.current?.focus();
  };

  const missedAttempts = view.attempts.filter(
    (a) => a.kind === "wrong" || a.kind === "pass" || a.kind === "timeout",
  );
  const showSharedMisses =
    (view.mode === "turn_based" || view.mode === "teams") && missedAttempts.length > 0;
  const showPrivateMisses =
    view.mode !== "turn_based" &&
    view.mode !== "teams" &&
    view.myWrongGuesses.length > 0;

  const spectatorText = (() => {
    if (!holder || holder.kind === "all" || isFreeForAll) {
      if (isFreeForAll && view.myWrongGuesses.length > 0) {
        return "Out of guesses for this riddle — waiting for the reveal!";
      }
      return "Waiting for the next riddle…";
    }
    if (holder.kind === "team") {
      return `Waiting on ${holder.teamName ?? "squad"}… get ready to steal!`;
    }
    if (view.mode === "solo") {
      return `Waiting on @${holder.participantName ?? "player"}…`;
    }
    return `Waiting on @${holder.participantName ?? "player"}… get ready to steal!`;
  })();

  const handleSkip = () => {
    if (!view.canActAsGm) return;
    if (!skipConfirm.armed) {
      skipConfirm.arm();
      return;
    }
    skipConfirm.disarm();
    dispatch({
      type: "gm_skip_riddle",
      expectedPhase: "answering",
      expectedRiddleIndex: view.riddleIndex,
    });
  };

  const handleEnd = () => {
    if (!view.canActAsGm) return;
    if (!endConfirm.armed) {
      endConfirm.arm();
      return;
    }
    endConfirm.disarm();
    dispatch({ type: "gm_end_game" });
  };

  return (
    <>
      <TurnBanner view={view} />

      {view.paused ? (
        <div className="rdl-paused-banner" role="status">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
            <Pause size={17} style={{ flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>Game paused</div>
              <div
                className="rdl-wrap"
                style={{ fontSize: 11.5, fontWeight: 600, color: PALETTE.inkSoft, lineHeight: 1.35 }}
              >
                The Joker is holding the clock — answers are locked until the host resumes.
              </div>
            </div>
          </div>
          {view.canActAsGm ? (
            <button
              type="button"
              className="rdl-btn rdl-btn-primary"
              onClick={() => dispatch({ type: "gm_pause_toggle" })}
              style={{ minHeight: 44, padding: "8px 12px", fontSize: 12.5, flexShrink: 0 }}
            >
              <Play size={14} /> Resume
            </button>
          ) : null}
        </div>
      ) : null}

      <RiddleCard
        card={view.currentRiddle}
        hintRevealed={view.hintRevealed}
        hintsEnabled={view.hintsEnabled}
      />

      {showSharedMisses ? (
        <div
          className="rdl-card"
          style={{
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 7,
            background: PALETTE.cardAlt,
          }}
        >
          <SectionLabel
            icon={<XCircle size={14} />}
            title="Missed Guesses"
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {missedAttempts.map((attempt) => (
              <AttemptChip key={attempt.id} attempt={attempt} />
            ))}
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.35 }}>
            Don't repeat these — steal with something fresh!
          </div>
        </div>
      ) : null}

      {showPrivateMisses ? (
        <div
          className="rdl-card"
          style={{
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 7,
            background: PALETTE.cardAlt,
          }}
        >
          <SectionLabel icon={<XCircle size={14} />} title="Your Wrong Guesses" />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {view.myWrongGuesses.map((wrong, index) => (
              <span
                key={`${wrong}-${index}`}
                className="rdl-attempt-chip rdl-attempt-chip--wrong"
              >
                <X size={11} />
                <span className="rdl-attempt-guess">{wrong}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {canAnswer ? (
        <form
          className="rdl-card rdl-slide-up"
          onSubmit={handleSubmit}
          style={{ padding: 12, display: "flex", flexDirection: "column", gap: 9 }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label
              htmlFor="rdl-answer-input"
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              {isFreeForAll
                ? "Your Answer"
                : view.mode === "teams"
                  ? "Your Squad's Answer"
                  : "Lock in Your Answer"}
            </label>
            <input
              ref={inputRef}
              id="rdl-answer-input"
              className="rdl-input"
              type="text"
              value={guess}
              onChange={(event) => setGuess(event.target.value)}
              placeholder="Type your answer…"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="send"
              maxLength={120}
              aria-label="Your answer"
            />
          </div>
          <button
            type="submit"
            className="rdl-btn rdl-btn-primary"
            disabled={guess.trim().length === 0}
            style={{ width: "100%", minHeight: 50, padding: "10px 16px", fontSize: 15.5, fontWeight: 800 }}
          >
            <CornerDownLeft size={17} /> Submit
          </button>

          {view.canRequestHint || view.canPassNow ? (
            <div style={{ display: "flex", gap: 8, minWidth: 0 }}>
              {view.canRequestHint ? (
                <button
                  type="button"
                  className="rdl-btn rdl-btn-ghost"
                  onClick={() => dispatch({ type: "use_hint" })}
                  style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
                >
                  <Lightbulb size={15} color={PALETTE.goldText} /> Hint (-30 pts)
                </button>
              ) : null}
              {view.canPassNow ? (
                <button
                  type="button"
                  className="rdl-btn rdl-btn-ghost"
                  onClick={() => dispatch({ type: "pass_turn" })}
                  style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
                >
                  <SkipForward size={15} /> Pass
                </button>
              ) : null}
            </div>
          ) : null}

          {view.canPassNow && (view.mode === "turn_based" || view.mode === "teams") ? (
            <div
              className="rdl-wrap"
              style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.4 }}
            >
              Passing opens a steal chance for the next{" "}
              {view.mode === "teams" ? "squad" : "player"}.
            </div>
          ) : null}
        </form>
      ) : !view.paused ? (
        <div
          className="rdl-card"
          role="status"
          style={{
            padding: "11px 13px",
            display: "flex",
            alignItems: "flex-start",
            gap: 9,
            background: PALETTE.cardAlt,
          }}
        >
          <Eye size={16} color={PALETTE.muted} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ minWidth: 0 }}>
            <div
              className="rdl-wrap"
              style={{ fontSize: 13, fontWeight: 800, color: PALETTE.ink, lineHeight: 1.35 }}
            >
              {spectatorText}
            </div>
            {holder && holder.upNextNames.length > 0 ? (
              <div
                className="rdl-wrap"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: PALETTE.muted,
                  marginTop: 3,
                  lineHeight: 1.35,
                }}
              >
                Up next: {holder.upNextNames.join(" · ")}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {view.canActAsGm ? (
        <div style={{ display: "flex", gap: 8, alignItems: "stretch", minWidth: 0 }}>
          <button
            type="button"
            className={`rdl-btn ${skipConfirm.armed ? "rdl-btn-armed" : "rdl-btn-ghost"}`}
            onClick={handleSkip}
            disabled={view.paused}
            aria-label={skipConfirm.armed ? "Confirm skip riddle" : "Skip riddle"}
            style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            {skipConfirm.armed ? <Check size={15} /> : <SkipForward size={15} />}
            <span className="rdl-wrap">{skipConfirm.armed ? "Tap to Confirm" : "Skip Riddle"}</span>
          </button>
          <button
            type="button"
            className={`rdl-btn ${endConfirm.armed ? "rdl-btn-armed" : "rdl-btn-danger"}`}
            onClick={handleEnd}
            aria-label={endConfirm.armed ? "Confirm end game" : "End game"}
            style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            {endConfirm.armed ? <Check size={15} /> : <Flag size={15} />}
            <span className="rdl-wrap">{endConfirm.armed ? "Confirm End" : "End Game"}</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Reveal                                                              */
/* -------------------------------------------------------------------------- */

function outcomeMeta(reveal: RiddlesRevealView): {
  className: string;
  title: string;
  icon: ReactNode;
} {
  switch (reveal.outcome) {
    case "solved":
      return {
        className: "rdl-outcome rdl-outcome--solved",
        title: "CRACKED IT!",
        icon: <CheckCircle2 size={22} />,
      };
    case "stolen":
      return {
        className: "rdl-outcome rdl-outcome--stolen",
        title: "STOLEN!",
        icon: <Swords size={22} />,
      };
    case "skipped":
      return {
        className: "rdl-outcome rdl-outcome--skipped",
        title: "SKIPPED",
        icon: <SkipForward size={22} />,
      };
    case "unsolved":
    default:
      return {
        className: "rdl-outcome rdl-outcome--unsolved",
        title: "JOKER WINS THIS ONE!",
        icon: <JokerIcon size={22} />,
      };
  }
}

function RevealPhase({
  view,
  dispatch,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
}) {
  const reveal = view.reveal;
  const overrideConfirm = useArmedKey(
    `override:${view.riddleIndex}:${view.phase}:${view.attempts.length}`,
  );
  const nextLockRef = useRef(0);
  const handleNext = () => {
    if (!view.canActAsGm) return;
    const now = Date.now();
    if (now - nextLockRef.current < 350) return;
    nextLockRef.current = now;
    dispatch({
      type: "gm_next",
      expectedPhase: "reveal",
      expectedRiddleIndex: view.riddleIndex,
    });
  };

  if (!reveal) {
    return (
      <div className="rdl-card" style={{ padding: 16, textAlign: "center" }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: PALETTE.muted }}>
          Waiting for the reveal…
        </div>
      </div>
    );
  }

  const meta = outcomeMeta(reveal);
  const winnerLabel = reveal.winnerTeamName ?? reveal.winnerName;
  const lastRiddle = view.riddleIndex >= view.totalRiddles - 1;
  const canOverride =
    view.canActAsGm && !view.paused && !reveal.overriddenByGm && reveal.outcome === "unsolved";

  let subline: ReactNode;
  if (reveal.outcome === "solved" || reveal.outcome === "stolen") {
    subline = (
      <>
        <strong>{winnerLabel ?? "Someone"}</strong>{" "}
        {reveal.outcome === "stolen" ? "stole" : "cracked"} it
        {reveal.winningGuess ? <> with “{reveal.winningGuess}”</> : null}.
      </>
    );
  } else if (reveal.outcome === "skipped") {
    subline = "The host skipped this riddle.";
  } else {
    subline = "Nobody cracked this one — the Joker keeps the point.";
  }

  const breakdown = reveal.breakdown;

  return (
    <>
      <div className={`${meta.className} rdl-slide-up`} role="status">
        <span aria-hidden="true" style={{ display: "inline-flex", flexShrink: 0, marginTop: 1 }}>
          {meta.icon}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            className="rdl-display rdl-wrap"
            style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.1 }}
          >
            {meta.title}
          </div>
          <div
            className="rdl-wrap"
            style={{
              fontSize: 12.5,
              fontWeight: 700,
              color: PALETTE.ink,
              marginTop: 3,
              lineHeight: 1.4,
            }}
          >
            {subline}
          </div>
        </div>
        {reveal.overriddenByGm ? (
          <span
            className="rdl-chip"
            style={{
              background: PALETTE.goldSoft,
              color: PALETTE.goldText,
              borderColor: PALETTE.goldBorder,
              padding: "3px 8px",
              fontSize: 10.5,
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={11} /> Host accepted
          </span>
        ) : null}
      </div>

      <article className="rdl-riddle-card rdl-slide-up" aria-label="Riddle answer">
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: PALETTE.muted,
            marginBottom: 4,
          }}
        >
          The Answer
        </div>
        <div
          className="rdl-display rdl-wrap"
          style={{
            fontSize: "clamp(24px, 7vw, 32px)",
            fontWeight: 900,
            lineHeight: 1.1,
            color: PALETTE.accentStrong,
          }}
        >
          {reveal.answer ? reveal.answer.charAt(0).toUpperCase() + reveal.answer.slice(1) : "—"}
        </div>
        {reveal.aliases.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              alignItems: "center",
              marginTop: 9,
              minWidth: 0,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
              Also accepted:
            </span>
            {reveal.aliases.map((alias) => (
              <span
                key={alias}
                className="rdl-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.ink,
                  borderColor: PALETTE.border,
                  padding: "2px 8px",
                  fontSize: 11,
                }}
              >
                {alias}
              </span>
            ))}
          </div>
        ) : null}
        {reveal.explanation ? (
          <p
            className="rdl-wrap"
            style={{
              margin: "10px 0 0",
              fontSize: 13.5,
              fontWeight: 600,
              lineHeight: 1.45,
              color: PALETTE.inkSoft,
            }}
          >
            {reveal.explanation}
          </p>
        ) : null}
      </article>

      {breakdown && reveal.pointsAwarded > 0 ? (
        <div
          className="rdl-card"
          style={{ padding: "11px 12px", display: "flex", flexDirection: "column", gap: 8 }}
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
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Points Breakdown
            </span>
            <span
              className="rdl-chip rdl-tabular"
              style={{
                background: PALETTE.successSoft,
                color: PALETTE.success,
                borderColor: PALETTE.successBorder,
                fontSize: 14,
                fontWeight: 900,
                padding: "4px 11px",
              }}
            >
              +{reveal.pointsAwarded} pts
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <span
              className="rdl-chip rdl-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.ink,
                borderColor: PALETTE.border,
                fontSize: 11.5,
                padding: "3px 9px",
              }}
            >
              Base +{breakdown.basePoints}
            </span>
            {breakdown.speedBonus > 0 ? (
              <span
                className="rdl-chip rdl-tabular"
                style={{
                  background: PALETTE.accentSoft,
                  color: PALETTE.accentStrong,
                  borderColor: PALETTE.accentBorder,
                  fontSize: 11.5,
                  padding: "3px 9px",
                }}
              >
                <Zap size={11} /> Speed +{breakdown.speedBonus}
              </span>
            ) : null}
            {breakdown.streakBonus > 0 ? (
              <span
                className="rdl-chip rdl-tabular"
                style={{
                  background: PALETTE.terracottaSoft,
                  color: PALETTE.rust,
                  borderColor: PALETTE.terracottaBorder,
                  fontSize: 11.5,
                  padding: "3px 9px",
                }}
              >
                <Flame size={11} /> Streak +{breakdown.streakBonus}
              </span>
            ) : null}
            {breakdown.hintPenalty > 0 ? (
              <span
                className="rdl-chip rdl-tabular"
                style={{
                  background: PALETTE.dangerSoft,
                  color: PALETTE.rust,
                  borderColor: PALETTE.dangerBorder,
                  fontSize: 11.5,
                  padding: "3px 9px",
                }}
              >
                <Lightbulb size={11} /> Hint -{breakdown.hintPenalty}
              </span>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          className="rdl-card"
          style={{
            padding: "10px 12px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.cardAlt,
            fontSize: 12.5,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          <XCircle size={15} style={{ flexShrink: 0 }} />
          <span className="rdl-wrap">No points awarded for this riddle.</span>
        </div>
      )}

      <div
        className="rdl-card"
        style={{ padding: "12px 13px", display: "flex", flexDirection: "column", gap: 8 }}
      >
        <SectionLabel
          icon={<ListChecks size={15} />}
          title="Guesses This Riddle"
          right={
            <span
              className="rdl-chip rdl-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.ink,
                borderColor: PALETTE.border,
                padding: "3px 8px",
                fontSize: 11,
              }}
            >
              {view.attempts.length}
            </span>
          }
        />
        {view.attempts.length === 0 ? (
          <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted }}>
            No one got a guess in on this one.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
            {view.attempts.map((attempt) => {
              const good = attempt.kind === "correct" || attempt.kind === "override";
              return (
                <div
                  key={attempt.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 7,
                    padding: "7px 9px",
                    borderRadius: 12,
                    background: good ? PALETTE.successSoft : PALETTE.cardAlt,
                    border: `1px solid ${good ? PALETTE.successBorder : PALETTE.border}`,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <AttemptKindIcon kind={attempt.kind} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        className="rdl-wrap"
                        style={{ fontSize: 12.5, fontWeight: 800, color: PALETTE.ink }}
                      >
                        {attempt.teamName ?? attempt.participantName}
                        {attempt.isSteal ? (
                          <span style={{ fontWeight: 700, color: PALETTE.rust }}> · steal</span>
                        ) : null}
                      </div>
                      <div
                        className="rdl-wrap"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: attempt.kind === "wrong" ? PALETTE.muted : PALETTE.inkSoft,
                          textDecoration: attempt.kind === "wrong" ? "line-through" : "none",
                          lineHeight: 1.35,
                        }}
                      >
                        {attempt.guess
                          ? `“${attempt.guess}”`
                          : attempt.kind === "pass"
                            ? "Passed"
                            : attempt.kind === "timeout"
                              ? "Timed out"
                              : "—"}
                      </div>
                    </div>
                  </div>
                  {canOverride && attempt.guess && attempt.guess.trim().length > 0 ? (
                    <button
                      type="button"
                      className={`rdl-btn ${
                        overrideConfirm.armedKey === attempt.id
                          ? "rdl-btn-armed"
                          : "rdl-btn-gold"
                      }`}
                      onClick={() => {
                        const next = resolveOverrideConfirmTap(
                          overrideConfirm.armedKey,
                          attempt.id,
                        );
                        if (next.confirmed) {
                          overrideConfirm.disarm();
                          dispatch({ type: "gm_override_accept", attemptId: attempt.id });
                        } else if (next.armedAttemptId) {
                          overrideConfirm.armKey(next.armedAttemptId);
                        }
                      }}
                      aria-label={
                        overrideConfirm.armedKey === attempt.id
                          ? `Confirm accepting ${attempt.participantName}'s answer`
                          : `Accept ${attempt.participantName}'s answer anyway`
                      }
                      style={{
                        minHeight: 44,
                        padding: "6px 10px",
                        fontSize: 11.5,
                        flexShrink: 0,
                      }}
                    >
                      <Check size={13} />{" "}
                      {overrideConfirm.armedKey === attempt.id
                        ? "Confirm? Accept Answer"
                        : "Accept Anyway"}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {view.canActAsGm ? (
        <button
          type="button"
          className="rdl-btn rdl-btn-primary"
          onClick={handleNext}
          style={{
            width: "100%",
            minHeight: 52,
            padding: "11px 16px",
            fontSize: 15.5,
            fontWeight: 800,
          }}
        >
          {lastRiddle ? <Trophy size={17} /> : <ArrowRight size={17} />}
          {lastRiddle ? "Final Podium" : "Next Riddle"}
        </button>
      ) : (
        <div
          className="rdl-card"
          role="status"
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
          <span className="rdl-wrap">Waiting for the host to continue…</span>
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase: Finished                                                            */
/* -------------------------------------------------------------------------- */

function FinishedPhase({ view }: { view: RiddlesPlayerViewState }) {
  const useTeams = view.mode === "teams" && view.teams.length > 0;
  const sortedTeams = [...view.teams].sort(
    (a, b) => b.score - a.score || b.solves - a.solves || b.steals - a.steals,
  );
  const sortedPlayers = [...view.players].sort(
    (a, b) =>
      b.score - a.score || b.solves - a.solves || b.steals - a.steals || b.bestStreak - a.bestStreak,
  );
  const topScore = useTeams ? (sortedTeams[0]?.score ?? 0) : (sortedPlayers[0]?.score ?? 0);
  const winners =
    topScore > 0
      ? useTeams
        ? sortedTeams.filter((team) => team.score === topScore).map((team) => team.name)
        : sortedPlayers
            .filter((player) => player.score === topScore)
            .map((player) => player.name)
      : [];

  const summaryText =
    view.summaryText?.trim() ||
    `${view.totalRiddles} riddles · ${MODE_NAMES[view.mode] ?? view.modeLabel} · ${topScore} top pts`;
  const scoreless = topScore <= 0;
  const teamRanks = scoreless
    ? sortedTeams.map((_, index) => index + 1)
    : computeTieRanks(sortedTeams);
  const playerRanks = scoreless
    ? sortedPlayers.map((_, index) => index + 1)
    : computeTieRanks(sortedPlayers);

  return (
    <>
      <div
        className="rdl-card rdl-slide-up"
        style={{
          padding: "18px 15px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          textAlign: "center",
          background: `linear-gradient(180deg, ${PALETTE.card} 0%, color-mix(in srgb, ${PALETTE.card} 82%, ${PALETTE.gold}) 100%)`,
        }}
      >
        <span
          className="rdl-joker-badge rdl-pop"
          style={{ width: 58, height: 58 }}
          aria-hidden="true"
        >
          {topScore > 0 ? <Crown size={30} /> : <JokerIcon size={30} />}
        </span>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: PALETTE.goldText,
          }}
        >
          {topScore > 0
            ? useTeams
              ? winners.length > 1
                ? "Winning Squads"
                : "Winning Squad"
              : winners.length > 1
                ? "Riddle Champions"
                : "Riddle Champion"
            : "Joker's Draw"}
        </div>
        <div
          className="rdl-display rdl-wrap"
          style={{ fontSize: "clamp(23px, 6.8vw, 29px)", fontWeight: 900, lineHeight: 1.1, color: PALETTE.ink }}
        >
          {winners.length > 0 ? winners.join(" & ") : "The Joker held the deck!"}
        </div>
        {topScore > 0 ? (
          <span
            className="rdl-chip rdl-tabular"
            style={{
              background: PALETTE.card,
              color: PALETTE.ink,
              borderColor: PALETTE.goldBorder,
              fontSize: 13.5,
              fontWeight: 800,
              padding: "5px 12px",
            }}
          >
            <Star size={13} color={PALETTE.goldText} /> {topScore} pts
          </span>
        ) : null}
        <div
          className="rdl-wrap"
          style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.4 }}
        >
          {summaryText}
        </div>
      </div>

      <div
        className="rdl-card"
        style={{ padding: "12px 13px", display: "flex", flexDirection: "column", gap: 8 }}
      >
        <SectionLabel
          icon={<Trophy size={15} />}
          title="Final Standings"
          right={
            <span
              className="rdl-chip rdl-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.ink,
                borderColor: PALETTE.border,
                padding: "3px 8px",
                fontSize: 11,
              }}
            >
              {useTeams ? `${sortedTeams.length} squads` : `${sortedPlayers.length} players`}
            </span>
          }
        />
        {useTeams ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0 }}>
            {sortedTeams.map((team, index) => {
              const rank = teamRanks[index] ?? index + 1;
              const isGold = !scoreless && rank === 1;
              const rankStyle = rankBadgeStyle(rank, scoreless);
              return (
                <div
                  key={team.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    background: isGold ? PALETTE.goldSoft : PALETTE.cardAlt,
                    border: `1px solid ${isGold ? PALETTE.goldBorder : PALETTE.border}`,
                    borderRadius: 13,
                    padding: "8px 10px",
                    minWidth: 0,
                  }}
                >
                  <span
                    className="rdl-tabular"
                    style={{
                      width: 25,
                      height: 25,
                      borderRadius: 8,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 800,
                      flexShrink: 0,
                      background: rankStyle.background,
                      color: rankStyle.color,
                      border: rankStyle.border,
                    }}
                  >
                    {rank}
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      background: team.color,
                      border: "1.5px solid rgba(255, 255, 255, 0.7)",
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="rdl-wrap"
                      style={{ fontSize: 14, fontWeight: 800, color: PALETTE.ink }}
                    >
                      {team.name}
                    </div>
                    <div
                      className="rdl-wrap"
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: PALETTE.muted,
                        lineHeight: 1.35,
                      }}
                    >
                      {team.memberNames.join(", ") || "No members"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div
                      className="rdl-tabular"
                      style={{ fontSize: 14.5, fontWeight: 900, color: PALETTE.accentStrong }}
                    >
                      {team.score} pts
                    </div>
                    <div
                      className="rdl-tabular"
                      style={{ fontSize: 10.5, fontWeight: 700, color: PALETTE.muted }}
                    >
                      {team.solves} solved · {team.steals} steals
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 7, minWidth: 0 }}>
            {sortedPlayers.length === 0 ? (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted }}>
                No players in this round.
              </div>
            ) : (
              sortedPlayers.map((player, index) => {
                const rank = playerRanks[index] ?? index + 1;
                const isGold = !scoreless && rank === 1;
                const rankStyle = rankBadgeStyle(rank, scoreless);
                return (
                  <div
                    key={player.participantId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      background: isGold ? PALETTE.goldSoft : PALETTE.cardAlt,
                      border: `1px solid ${isGold ? PALETTE.goldBorder : PALETTE.border}`,
                      borderRadius: 13,
                      padding: "8px 10px",
                      minWidth: 0,
                      opacity: player.connected ? 1 : 0.65,
                    }}
                  >
                    <span
                      className="rdl-tabular"
                      style={{
                        width: 25,
                        height: 25,
                        borderRadius: 8,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 12,
                        fontWeight: 800,
                        flexShrink: 0,
                        background: rankStyle.background,
                        color: rankStyle.color,
                        border: rankStyle.border,
                      }}
                    >
                      {rank}
                    </span>
                    <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={28} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        className="rdl-wrap"
                        style={{ fontSize: 14, fontWeight: 800, color: PALETTE.ink }}
                      >
                        {player.name}
                        {player.participantId === view.viewerId ? " (you)" : ""}
                      </div>
                      <div
                        className="rdl-tabular"
                        style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}
                      >
                        {player.solves} solved · {player.steals} steals
                        {player.bestStreak >= 2 ? ` · best streak ${player.bestStreak}` : ""}
                      </div>
                    </div>
                    <div
                      className="rdl-tabular"
                      style={{
                        fontSize: 14.5,
                        fontWeight: 900,
                        color: PALETTE.accentStrong,
                        flexShrink: 0,
                      }}
                    >
                      {player.score} pts
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {view.awards.length > 0 ? (
        <div
          className="rdl-card"
          style={{ padding: "12px 13px", display: "flex", flexDirection: "column", gap: 9 }}
        >
          <SectionLabel icon={<Award size={15} />} title="Riddle Awards" />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
              gap: 9,
              minWidth: 0,
            }}
          >
            {view.awards.map((award) => (
              <div
                key={award.id}
                style={{
                  background: PALETTE.cardAlt,
                  border: `1px solid ${PALETTE.border}`,
                  borderTop: `3px solid ${PALETTE.gold}`,
                  borderRadius: 13,
                  padding: "10px 11px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    letterSpacing: "0.07em",
                    textTransform: "uppercase",
                    color: PALETTE.goldText,
                  }}
                >
                  {award.title}
                </div>
                <div
                  className="rdl-wrap"
                  style={{ fontSize: 14, fontWeight: 900, color: PALETTE.ink, lineHeight: 1.2 }}
                >
                  {award.winnerName}
                </div>
                <div
                  className="rdl-wrap"
                  style={{ fontSize: 11.5, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.35 }}
                >
                  {award.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Main PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function RiddlesPlayerView({
  view,
  dispatch,
  serverNow,
}: GameViewProps<RiddlesPlayerViewState, RiddlesAction>) {
  useEffect(() => {
    ensureRiddlesStyles();
  }, []);

  const now = useRiddlesNow(serverNow);
  const remainingMs = computeRemainingMs(view, now);
  const totalMs = (view.timerTotalSeconds ?? 0) * 1000;

  let body: ReactNode = null;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} dispatch={dispatch} />;
      break;
    case "answering":
      body = (
        <AnsweringPhase
          view={view}
          dispatch={dispatch}
          remainingMs={remainingMs}
          totalMs={totalMs}
        />
      );
      break;
    case "reveal":
      body = <RevealPhase view={view} dispatch={dispatch} />;
      break;
    case "finished":
      body = <FinishedPhase view={view} />;
      break;
    default:
      body = (
        <div className="rdl-card" style={{ padding: 16, textAlign: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for the next Riddle Me This moment…
          </div>
        </div>
      );
  }

  return (
    <div
      className="rdl-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 11,
        minHeight: 320,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      {view.phase !== "intro" ? (
        <TopBar
          view={view}
          dispatch={dispatch}
          remainingMs={remainingMs}
          totalMs={totalMs}
        />
      ) : null}
      {body}
    </div>
  );
}

export const PlayerView = RiddlesPlayerView;
