import type { GameViewProps } from "@raucous/game-sdk";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Crown,
  Flag,
  Hourglass,
  ListChecks,
  Lock,
  Pause,
  PenLine,
  Play,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import type { NpatAction, NpatView } from "../shared/index.js";
import { npatAnswerStartsWithLetter, npatPhaseLabel } from "../shared/index.js";
import { GmControls, LockProgress, PodiumSummary, ReviewBoardList, RoundScoresList } from "./board.js";
import {
  CountdownDisplay,
  LetterBadge,
  NpatStyles,
  PausedBanner,
  SectionTitle,
  StandingsBoard,
  useGameTimer,
  useWakeLock,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Layout scraps                                                              */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="npat-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 14,
        minHeight: 320,
      }}
    >
      <NpatStyles />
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
      className="npat-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 13, ...style }}
    >
      {children}
    </div>
  );
}

function TopBar({
  view,
  onOpenLeaderboard,
}: {
  view: NpatView;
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
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          className="npat-chip"
          style={{
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: `1px solid ${PALETTE.sageBorder}`,
            padding: "5px 10px",
          }}
        >
          <ListChecks size={14} /> NPAT
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
          {npatPhaseLabel(view.phase)}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {view.paused ? (
          <span
            className="npat-chip"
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
            className="npat-btn npat-btn-dark"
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
/* Intro                                                                      */
/* -------------------------------------------------------------------------- */

function IntroPhase({ view, dispatch }: { view: NpatView; dispatch: (a: NpatAction) => void }) {
  const rules: Array<{
    icon: ReactNode;
    title: string;
    text: string;
    bg: string;
    fg: string;
    border: string;
  }> = [
    {
      icon: <Sparkles size={16} />,
      title: "Unique answer",
      text: "10 pts — nobody else wrote the same thing.",
      bg: PALETTE.sageSoft,
      fg: PALETTE.sage,
      border: PALETTE.sageBorder,
    },
    {
      icon: <Users size={16} />,
      title: "Shared duplicate",
      text: "5 pts — same answer as another player.",
      bg: PALETTE.ochreSoft,
      fg: "#8A6012",
      border: PALETTE.ochreBorder,
    },
    {
      icon: <AlertCircle size={16} />,
      title: "Blank or wrong letter",
      text: "0 pts — the first letter has to match the spin.",
      bg: PALETTE.cardAlt,
      fg: PALETTE.muted,
      border: PALETTE.border,
    },
  ];
  if (view.config.allowGroupVeto) {
    rules.push({
      icon: <Flag size={16} />,
      title: "Cap! veto",
      text: "Flag a bogus answer; if strikes beat keeps, it drops to 0 pts and the column recalculates.",
      bg: PALETTE.terracottaSoft,
      fg: PALETTE.rust,
      border: PALETTE.terracottaBorder,
    });
  }

  return (
    <>
      <PlayerCard style={{ borderTop: `5px solid ${PALETTE.sage}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            aria-hidden="true"
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              background: PALETTE.sageBtn,
              color: PALETTE.sageBtnText,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <PenLine size={24} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="npat-display" style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.1, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {view.packTitle}
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, marginTop: 2 }}>
              {view.categories.length} columns · {view.totalRounds} rounds ·{" "}
              {view.config.writeSeconds}s to write
            </div>
          </div>
        </div>

        <SectionTitle hint="How the notebook race is scored">Quick Rules</SectionTitle>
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
                background: rule.bg,
                border: `1px solid ${rule.border}`,
              }}
            >
              <span style={{ color: rule.fg, marginTop: 1, flexShrink: 0 }}>{rule.icon}</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: PALETTE.espresso }}>
                  {rule.title}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, marginTop: 1 }}>
                  {rule.text}
                </div>
              </div>
            </div>
          ))}
        </div>
      </PlayerCard>

      <PlayerCard>
        <SectionTitle hint="Every answer must start with the round letter.">
          Today&apos;s Columns
        </SectionTitle>
        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          {view.categories.map((category, index) => (
            <div
              key={category.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 11px",
                borderRadius: 12,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              <span
                className="npat-tabular"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  background: PALETTE.sageBtn,
                  color: PALETTE.sageBtnText,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                {index + 1}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>{category.label}</div>
                {category.placeholder ? (
                  <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                    {category.placeholder}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </PlayerCard>

      <div
        className="npat-card"
        style={{
          padding: 14,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          background: PALETTE.sageSoft,
          borderColor: PALETTE.sageBorder,
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            fontSize: 13,
            fontWeight: 700,
            color: PALETTE.sage,
          }}
        >
          <Hourglass size={15} />
          {view.canActAsGm
            ? "You are hosting — start the letter spin when the room is ready."
            : "Waiting for the host to spin the first letter…"}
        </span>
        {view.canAdvancePhase ? (
          <button
            type="button"
            className="npat-btn npat-btn-primary"
            onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
            style={{ padding: "10px 16px", fontSize: 14 }}
          >
            <Play size={15} /> Start Game
          </button>
        ) : null}
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Letter spin                                                                */
/* -------------------------------------------------------------------------- */

function LetterSpinPhase({
  view,
  timer,
  dispatch,
}: {
  view: NpatView;
  timer: GameTimerState;
  dispatch: (a: NpatAction) => void;
}) {
  const letter = view.roundLetter ?? "A";
  return (
    <PlayerCard style={{ alignItems: "center", textAlign: "center", gap: 16 }}>
      <span
        className="npat-chip"
        style={{
          background: PALETTE.ochreSoft,
          color: "#8A6012",
          border: `1px solid ${PALETTE.ochreBorder}`,
        }}
      >
        <Sparkles size={13} /> Round {view.roundNumber} letter spin
      </span>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <LetterBadge letter={letter} size={112} spinning />
        <div style={{ fontSize: 15, fontWeight: 800 }}>
          Every answer must start with{" "}
          <span style={{ color: PALETTE.sage, fontSize: 20 }}>{letter.toUpperCase()}</span>
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, maxWidth: 320 }}>
          Pens ready — you will have {view.config.writeSeconds} seconds to fill{" "}
          {view.categories.length} columns.
        </div>
      </div>

      <div style={{ width: "min(240px, 80%)" }}>
        <CountdownDisplay
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          paused={view.paused}
          size={44}
          accent={PALETTE.ochre}
          urgentThresholdMs={0}
        />
      </div>

      {view.paused ? (
        <PausedBanner
          canResume={view.canResumeTimer}
          onResume={() => dispatch({ type: "resume_timer" })}
        />
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
        {view.categories.map((category) => (
          <span
            key={category.id}
            className="npat-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
              fontSize: 11,
            }}
          >
            {category.label}
          </span>
        ))}
      </div>

    </PlayerCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Writing                                                                    */
/* -------------------------------------------------------------------------- */

function WritingPhase({
  view,
  timer,
  dispatch,
}: {
  view: NpatView;
  timer: GameTimerState;
  dispatch: (a: NpatAction) => void;
}) {
  const roundKey = `${view.roundNumber}:${view.roundLetter ?? ""}`;
  const serverAnswers = view.myAnswers ?? {};
  const serverStr = JSON.stringify(serverAnswers);

  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...serverAnswers }));
  const [locking, setLocking] = useState(false);
  const lastSentRef = useRef<string>("");
  const lastRoundKeyRef = useRef<string>(roundKey);
  const lockInRef = useRef(false);
  const lockTimerRef = useRef<number | null>(null);
  const draftsStr = JSON.stringify(drafts);

  const draftsMatchTrimmed = (a: Record<string, string>, b: Record<string, string>) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if ((a[key] ?? "").trim() !== (b[key] ?? "").trim()) return false;
    }
    return true;
  };

  useEffect(() => {
    if (lastRoundKeyRef.current !== roundKey) {
      lastRoundKeyRef.current = roundKey;
      lastSentRef.current = "";
      lockInRef.current = false;
      if (lockTimerRef.current !== null) {
        window.clearTimeout(lockTimerRef.current);
        lockTimerRef.current = null;
      }
      setLocking(false);
      setDrafts({ ...serverAnswers });
      return;
    }
    // Adopt server changes from a reconnect or host reset when no local edits are pending.
    if (
      serverStr !== lastSentRef.current &&
      draftsStr === lastSentRef.current &&
      !draftsMatchTrimmed(drafts, serverAnswers)
    ) {
      setDrafts({ ...serverAnswers });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundKey, serverStr]);

  useEffect(() => {
    if (!view.myLockedIn && !view.paused) return undefined;
    lockInRef.current = false;
    setLocking(false);
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
    return undefined;
  }, [view.myLockedIn, view.paused]);

  useEffect(() => {
    return () => {
      if (lockTimerRef.current !== null) {
        window.clearTimeout(lockTimerRef.current);
      }
    };
  }, []);

  const nearBuzzer = timer.active && !timer.paused && timer.remainingMs <= 3000;
  const buzzerImminent = timer.active && !timer.paused && timer.remainingMs <= 1200;

  useEffect(() => {
    if (!view.canWrite) return undefined;
    if (draftsStr === serverStr || draftsStr === lastSentRef.current) return undefined;
    if (buzzerImminent) {
      lastSentRef.current = draftsStr;
      dispatch({ type: "update_answers", answers: drafts });
      return undefined;
    }
    const delayMs = nearBuzzer ? 60 : 180;
    const handle = window.setTimeout(() => {
      lastSentRef.current = draftsStr;
      dispatch({ type: "update_answers", answers: drafts });
    }, delayMs);
    return () => window.clearTimeout(handle);
  }, [draftsStr, serverStr, view.canWrite, nearBuzzer, buzzerImminent, dispatch, drafts]);

  const setField = (categoryId: string, value: string) => {
    if (!view.canWrite) return;
    setDrafts((prev) => ({
      ...prev,
      [categoryId]: value.slice(0, view.answerMaxLength),
    }));
  };

  const handleLockIn = () => {
    if (!view.canLockIn || locking || lockInRef.current) return;
    lockInRef.current = true;
    setLocking(true);
    lastSentRef.current = draftsStr;
    dispatch({ type: "lock_in", answers: drafts });
    if (lockTimerRef.current !== null) window.clearTimeout(lockTimerRef.current);
    lockTimerRef.current = window.setTimeout(() => {
      lockInRef.current = false;
      setLocking(false);
      lockTimerRef.current = null;
    }, 400);
  };

  const filledCount = view.categories.filter(
    (category) => (drafts[category.id] ?? "").trim().length > 0,
  ).length;
  const goodCount = view.categories.filter((category) =>
    npatAnswerStartsWithLetter(drafts[category.id] ?? "", view.roundLetter ?? "A"),
  ).length;

  return (
    <>
      <PlayerCard>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LetterBadge letter={view.roundLetter ?? "A"} size={62} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
              Round {view.roundNumber} · Writing Race
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>
              Fill every column with{" "}
              <span style={{ color: PALETTE.sage }}>{view.roundLetter ?? "A"}</span>
            </div>
          </div>
          <div style={{ width: 116, flexShrink: 0 }}>
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={view.paused}
              size={40}
              accent={PALETTE.sage}
            />
          </div>
        </div>

        {view.paused ? (
          <PausedBanner
            canResume={view.canResumeTimer}
            onResume={() => dispatch({ type: "resume_timer" })}
          />
        ) : null}

        {view.isCompeting ? (
          <LockProgress view={view} />
        ) : (
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 12,
              padding: "9px 11px",
            }}
          >
            <strong>Hosting this round.</strong> Players are filling their sheets on their phones —
            open the Host view to watch live drafts.
          </div>
        )}
      </PlayerCard>

      {view.isCompeting ? (
        <PlayerCard>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <SectionTitle hint={`Answers must start with ${(view.roundLetter ?? "A").toUpperCase()} · drafts save as you type`}>
              Your Sheet
            </SectionTitle>
            <span
              className="npat-chip npat-tabular"
              style={{
                background: goodCount === view.categories.length ? PALETTE.sageSoft : PALETTE.cardAlt,
                color: goodCount === view.categories.length ? PALETTE.sage : PALETTE.muted,
                border: `1px solid ${goodCount === view.categories.length ? PALETTE.sageBorder : PALETTE.border}`,
              }}
            >
              <CheckCircle2 size={12} /> {goodCount} / {view.categories.length} on letter
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            {view.categories.map((category) => {
              const value = drafts[category.id] ?? "";
              const hasText = value.trim().length > 0;
              const onLetter = npatAnswerStartsWithLetter(value, view.roundLetter ?? "A");
              return (
                <div
                  key={category.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    padding: "10px 11px",
                    borderRadius: 14,
                    background: PALETTE.cardAlt,
                    border: `1.5px solid ${
                      hasText && !onLetter
                        ? PALETTE.terracottaBorder
                        : onLetter
                          ? PALETTE.sageBorder
                          : PALETTE.border
                    }`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <label
                      htmlFor={`npat-${category.id}`}
                      style={{ fontSize: 13, fontWeight: 800, color: PALETTE.espresso }}
                    >
                      {category.label}
                    </label>
                    {onLetter ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 800, color: PALETTE.sage }}>
                        <CheckCircle2 size={13} /> On {view.roundLetter ?? "A"}
                      </span>
                    ) : hasText ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 800, color: PALETTE.rust }}>
                        <AlertCircle size={13} /> Needs {view.roundLetter ?? "A"}
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                        Starts with {view.roundLetter ?? "A"}
                      </span>
                    )}
                  </div>
                  <input
                    id={`npat-${category.id}`}
                    className="npat-input"
                    type="text"
                    value={value}
                    maxLength={view.answerMaxLength}
                    placeholder={category.placeholder ?? `Type a ${category.label} starting with ${view.roundLetter ?? "A"}…`}
                    disabled={!view.canWrite}
                    autoComplete="off"
                    autoCapitalize="words"
                    spellCheck={false}
                    onChange={(event) => setField(category.id, event.target.value)}
                    onBlur={() => {
                      if (view.canWrite && draftsStr !== serverStr) {
                        lastSentRef.current = draftsStr;
                        dispatch({ type: "update_answers", answers: drafts });
                      }
                    }}
                    style={{
                      borderColor:
                        hasText && !onLetter
                          ? PALETTE.terracotta
                          : onLetter
                            ? PALETTE.sage
                            : PALETTE.borderStrong,
                      background: view.canWrite ? PALETTE.card : PALETTE.cardAlt,
                    }}
                  />
                  {category.hint ? (
                    <span style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                      {category.hint}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
              {filledCount} of {view.categories.length} columns filled
            </span>

            {view.myLockedIn ? (
              <span
                className="npat-chip"
                style={{
                  background: PALETTE.sageBtn,
                  color: PALETTE.sageBtnText,
                  border: `1px solid ${PALETTE.sage}`,
                  padding: "8px 13px",
                  fontSize: 13,
                }}
              >
                <Lock size={14} /> Locked in — waiting for the room
              </span>
            ) : (
              <button
                type="button"
                className="npat-btn npat-btn-primary"
                onClick={handleLockIn}
                disabled={!view.canLockIn || locking}
                style={{ padding: "11px 18px", fontSize: 14 }}
              >
                {locking ? <Clock size={15} /> : <Lock size={15} />}
                {locking ? "Locking in…" : "Lock In Answers"}
              </button>
            )}
          </div>
          {!view.canWrite && !view.myLockedIn ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.terracotta }}>
              {view.paused
                ? "The round is paused — wait for the host to resume."
                : "You are disconnected — reconnect to keep editing and lock in."}
            </div>
          ) : null}
        </PlayerCard>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Review                                                                     */
/* -------------------------------------------------------------------------- */

function ReviewPhase({
  view,
  timer,
  dispatch,
}: {
  view: NpatView;
  timer: GameTimerState;
  dispatch: (a: NpatAction) => void;
}) {
  return (
    <>
      <PlayerCard>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LetterBadge letter={view.roundLetter ?? "A"} size={56} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
              Round {view.roundNumber} · Cap! Review
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>
              {view.config.allowGroupVeto
                ? "Spot a bogus answer? Challenge it, then vote Cap! or Valid."
                : "Check the answers — the host settles any strikes."}
            </div>
          </div>
          <div style={{ width: 108, flexShrink: 0 }}>
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={view.paused}
              size={38}
              accent={PALETTE.terracotta}
            />
          </div>
        </div>

        {view.paused ? (
          <PausedBanner
            canResume={view.canResumeTimer}
            onResume={() => dispatch({ type: "resume_timer" })}
          />
        ) : null}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <Sparkles size={12} /> Unique 10 pts
          </span>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
            }}
          >
            <Users size={12} /> Shared 5 pts
          </span>
          <span
            className="npat-chip"
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
            }}
          >
            <Ban size={12} /> Capped 0 pts
          </span>
        </div>

        {view.vetoCases.length > 0 ? (
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.rust,
              background: PALETTE.terracottaSoft,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              borderRadius: 12,
              padding: "8px 11px",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Flag size={13} /> {view.vetoCases.length}{" "}
            {view.vetoCases.length === 1 ? "answer is" : "answers are"} under Cap! review
          </div>
        ) : null}
      </PlayerCard>

      <ReviewBoardList view={view} dispatch={dispatch} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Round scores                                                               */
/* -------------------------------------------------------------------------- */

function RoundScoresPhase({
  view,
  leaderboard,
}: {
  view: NpatView;
  leaderboard: GameViewProps<NpatView, NpatAction>["leaderboard"];
}) {
  const roundLeaders = view.roundScores.filter(
    (row) => row.rank === 1 && row.roundPoints > 0,
  );
  const topRoundPoints = view.roundScores.reduce(
    (best, row) => Math.max(best, row.roundPoints),
    0,
  );
  const roundWinners = view.roundScores.filter(
    (row) => row.roundPoints === topRoundPoints && topRoundPoints > 0,
  );

  return (
    <>
      <PlayerCard>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LetterBadge letter={view.roundLetter ?? "A"} size={56} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
              Round {view.roundNumber} of {view.totalRounds} · Scores
            </div>
            <div className="npat-display" style={{ fontSize: 22, fontWeight: 900, marginTop: 2 }}>
              Letter {view.roundLetter ?? "?"} Results
            </div>
          </div>
        </div>

        {roundWinners.length > 0 ? (
          <div
            className="npat-chip"
            style={{
              alignSelf: "flex-start",
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
              padding: "7px 12px",
              fontSize: 13,
            }}
          >
            <Crown size={14} /> Round crown:{" "}
            {roundWinners.map((row) => row.nickname).join(" & ")} — +{topRoundPoints} pts
          </div>
        ) : (
          <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
            {roundLeaders.length === 0
              ? "No points landed this round — next letter is your comeback."
              : "Round scores are in."}
          </div>
        )}
      </PlayerCard>

      <PlayerCard>
        <SectionTitle hint="Unique gems, shared answers, capped calls and misses.">
          Round Breakdown
        </SectionTitle>
        <RoundScoresList rows={view.roundScores} />
      </PlayerCard>

      <PlayerCard>
        <StandingsBoard leaderboard={leaderboard} />
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Final podium                                                               */
/* -------------------------------------------------------------------------- */

function PodiumPhase({
  view,
  onOpenLeaderboard,
}: {
  view: NpatView;
  onOpenLeaderboard?: () => void;
}) {
  if (!view.podium) {
    return (
      <PlayerCard>
        <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
          Final scores are on the way…
        </div>
      </PlayerCard>
    );
  }

  return (
    <>
      <PlayerCard>
        <PodiumSummary podium={view.podium} />
        {onOpenLeaderboard ? (
          <button
            type="button"
            className="npat-btn npat-btn-ghost"
            onClick={onOpenLeaderboard}
            style={{ padding: "9px 14px", fontSize: 13, minHeight: 40, alignSelf: "center" }}
          >
            <Trophy size={14} /> Open full leaderboard
          </button>
        ) : null}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Main PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  timers,
  leaderboard,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<NpatView, NpatAction>) {
  useWakeLock(view.phase === "writing" && view.canWrite);
  const letterSpinTimer = useGameTimer(
    timers,
    serverNow,
    "letter_spin",
    3,
    view.paused,
  );
  const writingTimer = useGameTimer(
    timers,
    serverNow,
    "writing",
    view.config.writeSeconds,
    view.paused,
  );
  const reviewTimer = useGameTimer(
    timers,
    serverNow,
    "review",
    view.config.reviewSeconds,
    view.paused,
  );

  let body: ReactNode = null;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} dispatch={dispatch} />;
      break;
    case "letter_spin":
      body = <LetterSpinPhase view={view} timer={letterSpinTimer} dispatch={dispatch} />;
      break;
    case "writing":
      body = <WritingPhase view={view} timer={writingTimer} dispatch={dispatch} />;
      break;
    case "review":
      body = <ReviewPhase view={view} timer={reviewTimer} dispatch={dispatch} />;
      break;
    case "round_scores":
      body = <RoundScoresPhase view={view} leaderboard={leaderboard} />;
      break;
    case "final_podium":
      body = <PodiumPhase view={view} onOpenLeaderboard={onOpenLeaderboard} />;
      break;
    default:
      body = null;
  }

  const topGmControls = view.phase === "review" || view.phase === "round_scores";

  return (
    <Scope>
      <TopBar view={view} onOpenLeaderboard={onOpenLeaderboard} />
      {topGmControls ? (
        <GmControls
          view={view}
          dispatch={dispatch}
          hideTimerControls={view.paused}
        />
      ) : null}
      {body}
      {!topGmControls ? (
        <GmControls
          view={view}
          dispatch={dispatch}
          hideAdvance={view.phase === "intro"}
          hideTimerControls={view.paused}
        />
      ) : null}
    </Scope>
  );
}
