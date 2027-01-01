import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { getAvatarColor } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flag,
  Hourglass,
  Lightbulb,
  ListChecks,
  Pause,
  Play,
  ShieldAlert,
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

import { resolveOverrideConfirmTap } from "../shared/index.js";
import type {
  RiddlesAction,
  RiddlesAttemptView,
  RiddlesCardView,
  RiddlesModeratorSecret,
  RiddlesMode,
  RiddlesPlayerView as RiddlesPlayerViewState,
  RiddlesRevealView,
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
/* Shared presentational helpers                                              */
/* -------------------------------------------------------------------------- */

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
  size = 26,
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

function AttemptKindIcon({ kind }: { kind: RiddlesAttemptView["kind"] }) {
  if (kind === "correct") return <CheckCircle2 size={15} color={PALETTE.success} />;
  if (kind === "override") return <ShieldCheck size={15} color={PALETTE.success} />;
  if (kind === "pass") return <SkipForward size={15} color={PALETTE.goldText} />;
  if (kind === "timeout") return <Clock size={15} color={PALETTE.rust} />;
  return <X size={15} color={PALETTE.muted} />;
}

/* -------------------------------------------------------------------------- */
/* Host cards                                                                 */
/* -------------------------------------------------------------------------- */

function HostTurnBanner({ view }: { view: RiddlesPlayerViewState }) {
  const holder = view.turnHolder;
  if (!holder) return null;
  const isFreeForAll = view.mode === "free_for_all" || holder.kind === "all";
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
            style={{ fontSize: 12, fontWeight: 700, color: PALETTE.inkSoft, marginTop: 2 }}
          >
            Everyone can answer at once — fastest correct guess takes it.
          </div>
        </div>
      </div>
    );
  }

  const isTeam = holder.kind === "team";
  const label = isTeam ? (holder.teamName ?? "Squad") : `@${holder.participantName ?? "Player"}`;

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
            {isTeam ? " Let the squad huddle." : ""}
          </div>
          {holder.upNextNames.length > 0 ? (
            <div
              className="rdl-wrap"
              style={{ fontSize: 11, fontWeight: 700, lineHeight: 1.35, marginTop: 4, opacity: 0.92 }}
            >
              Up next to steal: {holder.upNextNames.join(" · ")}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="rdl-turn-banner" role="status">
      <span
        aria-hidden="true"
        style={{ display: "inline-flex", flexShrink: 0, marginTop: 1, color: PALETTE.muted }}
      >
        <Users size={18} />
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
          <span>{label} is up</span>
        </div>
        <div
          className="rdl-wrap"
          style={{ fontSize: 12, fontWeight: 700, color: PALETTE.inkSoft, marginTop: 2 }}
        >
          Turn clock is running — miss or pass opens a steal chance.
        </div>
      </div>
    </div>
  );
}

function HostRiddleCard({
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
      <article className="rdl-riddle-card" style={{ padding: 18, textAlign: "center" }}>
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
          marginBottom: 9,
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
        <span
          className="rdl-chip"
          style={{
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            borderColor: PALETTE.cobaltBorder,
            padding: "3px 8px",
            fontSize: 10,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          Read Aloud
        </span>
      </div>
      <p
        className="rdl-display rdl-wrap"
        style={{
          margin: 0,
          fontSize: "clamp(17px, 4.6vw, 21px)",
          fontWeight: 600,
          lineHeight: 1.36,
          color: PALETTE.ink,
        }}
      >
        {card.riddle}
      </p>
      {hintRevealed && card.hint ? (
        <div
          className="rdl-clue rdl-slide-up"
          role="note"
          style={{ marginTop: 11, display: "flex", alignItems: "flex-start", gap: 8 }}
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
              Revealed Joker's Clue
            </div>
            <div
              className="rdl-wrap"
              style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.4, color: PALETTE.ink, marginTop: 2 }}
            >
              {card.hint}
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function HostSpoilerCard({
  secret,
  hintRevealed,
  hintsEnabled,
}: {
  secret: RiddlesModeratorSecret | null;
  hintRevealed: boolean;
  hintsEnabled: boolean;
}) {
  if (!secret) {
    return (
      <div
        className="rdl-card"
        style={{
          padding: 13,
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: PALETTE.cardAlt,
          fontSize: 12.5,
          fontWeight: 700,
          color: PALETTE.muted,
        }}
      >
        <Eye size={15} style={{ flexShrink: 0 }} />
        <span className="rdl-wrap">
          Spoilers are hidden for this view. Use Moderating GM mode to read answers aloud.
        </span>
      </div>
    );
  }
  return (
    <section className="rdl-spoiler-card rdl-slide-up" aria-label="Host spoiler card">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: PALETTE.goldText,
          }}
        >
          <Eye size={14} /> Host Spoiler Card
        </span>
        <span
          className="rdl-chip"
          style={{
            background: PALETTE.goldSoft,
            color: PALETTE.goldText,
            borderColor: PALETTE.goldBorder,
            padding: "2px 8px",
            fontSize: 10.5,
            fontWeight: 800,
          }}
        >
          Keep players out of sight
        </span>
      </div>

      <div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Answer
        </div>
        <div
          className="rdl-display rdl-wrap"
          style={{
            fontSize: 24,
            fontWeight: 900,
            lineHeight: 1.1,
            color: PALETTE.accentStrong,
            marginTop: 1,
          }}
        >
          {secret.answer}
        </div>
      </div>

      {secret.aliases.length > 0 ? (
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Also accepted
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {secret.aliases.map((alias) => (
              <span
                key={alias}
                className="rdl-chip"
                style={{
                  background: PALETTE.card,
                  color: PALETTE.ink,
                  borderColor: PALETTE.border,
                  padding: "2px 8px",
                  fontSize: 11.5,
                }}
              >
                {alias}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Hint ·{" "}
          {hintRevealed
            ? "already revealed"
            : hintsEnabled
              ? "ready to reveal"
              : "hints disabled"}
        </div>
        <div
          className="rdl-wrap"
          style={{
            fontSize: 13,
            fontWeight: 700,
            lineHeight: 1.4,
            color: PALETTE.ink,
            marginTop: 2,
          }}
        >
          {secret.hint}
        </div>
      </div>

      {secret.explanation ? (
        <div>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Explanation
          </div>
          <div
            className="rdl-wrap"
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              lineHeight: 1.45,
              color: PALETTE.inkSoft,
              marginTop: 2,
            }}
          >
            {secret.explanation}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function GuessesCard({
  view,
  canOverride,
  dispatch,
}: {
  view: RiddlesPlayerViewState;
  canOverride: boolean;
  dispatch: (action: RiddlesAction) => void;
}) {
  const attempts = view.attempts;
  const isReveal = view.phase === "reveal";
  const overrideConfirm = useArmedKey(
    `mod-override:${view.riddleIndex}:${view.phase}:${attempts.length}`,
  );
  return (
    <div
      className="rdl-card"
      style={{ padding: "12px 13px", display: "flex", flexDirection: "column", gap: 8 }}
    >
      <SectionLabel
        icon={<ListChecks size={15} />}
        title={isReveal ? "Guesses This Riddle" : "Live Guesses"}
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
            {attempts.length}
          </span>
        }
      />
      {attempts.length === 0 ? (
        <div style={{ fontSize: 12.5, fontWeight: 600, color: PALETTE.muted }}>
          {isReveal
            ? "No one got a guess in on this one."
            : "No guesses yet — the room is thinking."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
          {attempts.map((attempt) => {
            const good = attempt.kind === "correct" || attempt.kind === "override";
            const guessText = attempt.guess
              ? `“${attempt.guess}”`
              : attempt.kind === "pass"
                ? "Passed"
                : attempt.kind === "timeout"
                  ? "Timed out"
                  : attempt.kind === "wrong"
                    ? "Wrong guess (hidden until reveal)"
                    : "—";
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
                        textDecoration:
                          attempt.kind === "wrong" && isReveal ? "line-through" : "none",
                        lineHeight: 1.35,
                      }}
                    >
                      {guessText}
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
  );
}

/* -------------------------------------------------------------------------- */
/* Phase panels                                                               */
/* -------------------------------------------------------------------------- */

function HostIntro({
  view,
  dispatch,
  canHost,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
  canHost: boolean;
}) {
  const useTeams = view.mode === "teams" && view.teams.length > 0;
  return (
    <>
      <div
        className="rdl-card rdl-slide-up"
        style={{
          padding: "16px 14px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          textAlign: "center",
          background: `linear-gradient(180deg, ${PALETTE.card} 0%, color-mix(in srgb, ${PALETTE.card} 86%, ${PALETTE.gold}) 100%)`,
        }}
      >
        <span
          className="rdl-joker-badge rdl-float"
          style={{ width: 62, height: 62 }}
          aria-hidden="true"
        >
          <JokerIcon size={32} />
        </span>
        <span
          className="rdl-chip"
          style={{
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            borderColor: PALETTE.cobaltBorder,
            padding: "4px 10px",
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          <ShieldAlert size={13} /> Host Console
        </span>
        <h1
          className="rdl-display rdl-wrap"
          style={{ margin: 0, fontSize: "clamp(21px, 6vw, 26px)", fontWeight: 900, lineHeight: 1.08, color: PALETTE.ink }}
        >
          Riddle Me This
        </h1>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            flexWrap: "wrap",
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
            <Lightbulb size={12} /> {view.hintsEnabled ? "Hints on" : "No hints"}
          </span>
        </div>
        <p
          className="rdl-wrap"
          style={{
            margin: 0,
            fontSize: 12.5,
            fontWeight: 600,
            color: PALETTE.inkSoft,
            lineHeight: 1.45,
            maxWidth: 330,
          }}
        >
          Read the riddle aloud, peek at the Host Spoiler Card, and let the room race or take
          turns. Pause anytime the table needs a breather.
        </p>
      </div>

      <div
        className="rdl-card"
        style={{ padding: 13, display: "flex", flexDirection: "column", gap: 8 }}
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
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {view.teams.map((team) => (
              <span
                key={team.id}
                className="rdl-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.ink,
                  borderColor: PALETTE.border,
                  padding: "4px 9px 4px 7px",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    background: team.color,
                    flexShrink: 0,
                  }}
                />
                <span className="rdl-wrap">
                  {team.name}
                  {team.memberNames.length > 0 ? ` · ${team.memberNames.join(", ")}` : ""}
                </span>
              </span>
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
                <span className="rdl-wrap">{player.name}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {canHost ? (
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
          }}
        >
          <Hourglass size={15} style={{ flexShrink: 0 }} />
          <span className="rdl-wrap">Waiting for a host to deal the first riddle…</span>
        </div>
      )}
    </>
  );
}

function HostAnswering({
  view,
  dispatch,
  canHost,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
  canHost: boolean;
}) {
  const skipConfirm = useArmedFlag(`mod-skip:${view.riddleIndex}:${view.phase}`);
  const endConfirm = useArmedFlag(`mod-end:${view.riddleIndex}:${view.phase}`);

  const handleSkip = () => {
    if (!canHost) return;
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
    if (!canHost) return;
    if (!endConfirm.armed) {
      endConfirm.arm();
      return;
    }
    endConfirm.disarm();
    dispatch({ type: "gm_end_game" });
  };

  return (
    <>
      <HostTurnBanner view={view} />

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
                The clock is frozen — resume whenever the table is ready.
              </div>
            </div>
          </div>
          {canHost ? (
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

      {canHost ? (
        <div style={{ display: "flex", gap: 8, minWidth: 0 }}>
          <button
            type="button"
            className="rdl-btn rdl-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            {view.paused ? <Play size={15} /> : <Pause size={15} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="rdl-btn rdl-btn-ghost"
            onClick={() => dispatch({ type: "use_hint" })}
            disabled={!view.canRequestHint || !view.hintsEnabled || view.hintRevealed}
            title={
              !view.canRequestHint && view.hintsEnabled && !view.hintRevealed
                ? "Only the active player or squad can reveal hints in this mode."
                : undefined
            }
            aria-label={
              view.hintRevealed
                ? "Hint already revealed"
                : "Reveal the Joker's Clue to the room (30-point penalty)"
            }
            style={{ flex: 1, minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            {view.hintRevealed ? (
              <Check size={15} />
            ) : (
              <Lightbulb size={15} color={PALETTE.goldText} />
            )}
            <span className="rdl-wrap">
              {view.hintRevealed
                ? "Hint Revealed"
                : view.hintsEnabled
                  ? "Reveal Hint"
                  : "Hints Off"}
            </span>
          </button>
        </div>
      ) : null}

      <HostRiddleCard
        card={view.currentRiddle}
        hintRevealed={view.hintRevealed}
        hintsEnabled={view.hintsEnabled}
      />

      <HostSpoilerCard
        secret={view.moderatorSecret}
        hintRevealed={view.hintRevealed}
        hintsEnabled={view.hintsEnabled}
      />

      <GuessesCard view={view} canOverride={false} dispatch={dispatch} />

      {canHost ? (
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

function HostReveal({
  view,
  dispatch,
  canHost,
}: {
  view: RiddlesPlayerViewState;
  dispatch: (action: RiddlesAction) => void;
  canHost: boolean;
}) {
  const endConfirm = useArmedFlag(`mod-reveal-end:${view.riddleIndex}:${view.phase}`);
  const reveal = view.reveal;
  const nextLockRef = useRef(0);
  const handleNext = () => {
    if (!canHost) return;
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
    canHost && !view.paused && !reveal.overriddenByGm && reveal.outcome === "unsolved";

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
    subline = "Nobody cracked this one — accept a close guess below or let the Joker keep it.";
  }

  const handleEnd = () => {
    if (!canHost) return;
    if (!endConfirm.armed) {
      endConfirm.arm();
      return;
    }
    endConfirm.disarm();
    dispatch({ type: "gm_end_game" });
  };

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
          {reveal.answer}
        </div>
        {reveal.aliases.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              alignItems: "center",
              marginTop: 9,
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
                Streak +{breakdown.streakBonus}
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

      <GuessesCard view={view} canOverride={canOverride} dispatch={dispatch} />

      {canHost ? (
        <>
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
          <button
            type="button"
            className={`rdl-btn ${endConfirm.armed ? "rdl-btn-armed" : "rdl-btn-danger"}`}
            onClick={handleEnd}
            aria-label={endConfirm.armed ? "Confirm end game" : "End game"}
            style={{ width: "100%", minHeight: 44, padding: "8px 12px", fontSize: 12.5 }}
          >
            {endConfirm.armed ? <Check size={15} /> : <Flag size={15} />}
            <span className="rdl-wrap">{endConfirm.armed ? "Confirm End Game" : "End Game"}</span>
          </button>
        </>
      ) : null}
    </>
  );
}

function HostFinished({ view }: { view: RiddlesPlayerViewState }) {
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
                      style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}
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
            {sortedPlayers.map((player, index) => {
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
                  <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={26} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="rdl-wrap"
                      style={{ fontSize: 14, fontWeight: 800, color: PALETTE.ink }}
                    >
                      {player.name}
                    </div>
                    <div
                      className="rdl-tabular"
                      style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}
                    >
                      {player.solves} solved · {player.steals} steals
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
            })}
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
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 145px), 1fr))",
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
/* Main ModeratorView                                                         */
/* -------------------------------------------------------------------------- */

export function RiddlesModeratorView({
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
  const canHost = view.canActAsGm || view.isModerating || view.isGm;

  let body: ReactNode = null;
  switch (view.phase) {
    case "intro":
      body = <HostIntro view={view} dispatch={dispatch} canHost={canHost} />;
      break;
    case "answering":
      body = <HostAnswering view={view} dispatch={dispatch} canHost={canHost} />;
      break;
    case "reveal":
      body = <HostReveal view={view} dispatch={dispatch} canHost={canHost} />;
      break;
    case "finished":
      body = <HostFinished view={view} />;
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
        <span
          className="rdl-chip"
          style={{
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            borderColor: PALETTE.cobaltBorder,
            padding: "5px 10px",
          }}
        >
          <ShieldAlert size={14} /> Host View
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          {view.phase === "answering" && remainingMs != null ? (
            <TimerPill remainingMs={remainingMs} totalMs={totalMs} />
          ) : null}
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
            <JokerIcon size={13} />{" "}
            {view.phase === "finished"
              ? "Finale"
              : `Riddle ${view.riddleNumber}/${view.totalRiddles}`}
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
      </div>
      {body}
    </div>
  );
}

export const ModeratorView = RiddlesModeratorView;
