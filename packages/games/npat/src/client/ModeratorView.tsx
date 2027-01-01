import type { GameViewProps } from "@raucous/game-sdk";
import {
  Check,
  Clock,
  Crown,
  ListChecks,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { ReactNode } from "react";

import type { NpatAction, NpatView } from "../shared/index.js";
import { npatPhaseLabel } from "../shared/index.js";
import { GmControls, LockProgress, PodiumSummary, ReviewBoardList, RoundScoresList } from "./board.js";
import {
  AvatarBadge,
  CountdownDisplay,
  LetterBadge,
  NpatStyles,
  PausedBanner,
  SectionTitle,
  StandingsBoard,
  useGameTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

function ModeratorScope({ children }: { children: ReactNode }) {
  return (
    <div
      className="npat-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <NpatStyles />
      {children}
    </div>
  );
}

function HostHeader({ view }: { view: NpatView }) {
  return (
    <div
      className="npat-card"
      style={{
        padding: 14,
        display: "flex",
        alignItems: "center",
        gap: 11,
        background: PALETTE.sageSoft,
        borderColor: PALETTE.sageBorder,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          background: PALETTE.sageBtn,
          color: PALETTE.sageBtnText,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <ShieldAlert size={19} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: PALETTE.sage }}>
          NPAT Host Desk
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
          Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
          {npatPhaseLabel(view.phase)} · {view.packTitle} · {view.connectedCompetitorCount}{" "}
          {view.connectedCompetitorCount === 1 ? "player" : "players"}
        </div>
      </div>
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
    </div>
  );
}

function DraftsBoard({ view }: { view: NpatView }) {
  const rows = view.moderatorAnswers ?? [];
  if (rows.length === 0) {
    return (
      <div
        className="npat-card"
        style={{ padding: 16, fontSize: 13, fontWeight: 600, color: PALETTE.muted }}
      >
        No competing players are in this round yet.
      </div>
    );
  }

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
        gap: 10,
      }}
    >
      {rows.map((row) => {
        const filled = view.categories.filter(
          (category) => (row.answers[category.id] ?? "").trim().length > 0,
        ).length;
        return (
          <div
            key={row.participantId}
            className="npat-card"
            style={{
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              borderColor: row.lockedIn
                ? PALETTE.sage
                : row.submitted
                  ? PALETTE.ochreBorder
                  : PALETTE.border,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  display: "inline-flex",
                  flexShrink: 0,
                  opacity: row.connected ? 1 : 0.55,
                }}
              >
                <AvatarBadge
                  color={row.avatarColor}
                  icon={row.avatarIcon}
                  size={30}
                  ringColor={row.lockedIn ? PALETTE.sage : undefined}
                />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {row.nickname}
                  {!row.connected ? (
                    <span style={{ color: PALETTE.rust, fontWeight: 700 }}> · away</span>
                  ) : null}
                </div>
                <div style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>
                  {filled} / {view.categories.length} filled
                </div>
              </div>
              <span
                className="npat-chip"
                style={{
                  padding: "2px 7px",
                  fontSize: 10,
                  background: row.lockedIn
                    ? PALETTE.sageBtn
                    : row.submitted
                      ? PALETTE.ochreSoft
                      : PALETTE.cardAlt,
                  color: row.lockedIn
                    ? PALETTE.sageBtnText
                    : row.submitted
                      ? "#8A6012"
                      : PALETTE.muted,
                  border: `1px solid ${
                    row.lockedIn
                      ? PALETTE.sage
                      : row.submitted
                        ? PALETTE.ochreBorder
                        : PALETTE.border
                  }`,
                }}
              >
                {row.lockedIn ? <Lock size={10} /> : row.submitted ? <Check size={10} /> : <Clock size={10} />}
                {row.lockedIn ? "Locked" : row.submitted ? "Draft" : "Waiting"}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {view.categories.map((category) => {
                const value = (row.answers[category.id] ?? "").trim();
                return (
                  <div
                    key={category.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 1,
                      padding: "5px 7px",
                      borderRadius: 9,
                      background: PALETTE.cardAlt,
                      border: `1px solid ${PALETTE.border}`,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 800,
                        letterSpacing: "0.05em",
                        textTransform: "uppercase",
                        color: PALETTE.muted,
                      }}
                    >
                      {category.label}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: value.length > 0 ? PALETTE.espresso : PALETTE.muted,
                        fontStyle: value.length > 0 ? "normal" : "italic",
                      }}
                    >
                      {value.length > 0 ? value : "—"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ModeratorView({
  view,
  timers,
  leaderboard,
  dispatch,
  serverNow,
}: GameViewProps<NpatView, NpatAction>) {
  const letterSpinTimer = useGameTimer(timers, serverNow, "letter_spin", 3, view.paused);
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

  const nextLabel =
    view.phase === "round_scores" && view.roundNumber >= view.totalRounds
      ? "See Final Podium"
      : view.phase === "intro"
        ? "Start Game"
        : view.phase === "letter_spin"
          ? "Start Writing"
          : view.phase === "writing"
            ? "Open Review"
            : view.phase === "review"
              ? "Lock & Score"
              : "Next Round";

  let content: ReactNode = null;

  if (view.phase === "intro") {
    content = (
      <>
        <div
          className="npat-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            borderTop: `5px solid ${PALETTE.sage}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <span
              aria-hidden="true"
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                background: PALETTE.sageBtn,
                color: PALETTE.sageBtnText,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ListChecks size={21} />
            </span>
            <div style={{ flex: 1, minWidth: 0, maxWidth: "100%" }}>
              <div className="npat-display" style={{ fontSize: 20, fontWeight: 900, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {view.packTitle}
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
                {view.categories.length} columns · {view.totalRounds} rounds ·{" "}
                {view.config.writeSeconds}s write / {view.config.reviewSeconds}s review
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {view.categories.map((category) => (
              <span
                key={category.id}
                className="npat-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.espresso,
                  border: `1px solid ${PALETTE.border}`,
                }}
              >
                {category.label}
              </span>
            ))}
          </div>

          <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.45 }}>
            Scouting report: each spin picks a fresh letter from A–Y (no Q, V, X, Z). Unique valid
            answers score 10, shared duplicates score 5, blank or wrong-letter answers score 0.
            {view.config.allowGroupVeto
              ? " Group veto is ON: players can challenge answers, and a strike majority drops an answer to 0 and recalculates its column."
              : " Group veto is OFF: only you can strike answers during review."}
          </div>

          <button
            type="button"
            className="npat-btn npat-btn-primary"
            onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
            style={{ padding: "12px 18px", fontSize: 14, alignSelf: "flex-start" }}
          >
            <Play size={15} /> Start Game
          </button>
        </div>
      </>
    );
  } else if (view.phase === "letter_spin") {
    content = (
      <div
        className="npat-card"
        style={{
          padding: 18,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          textAlign: "center",
        }}
      >
        <LetterBadge letter={view.roundLetter ?? "A"} size={110} spinning />
        <div style={{ fontSize: 16, fontWeight: 900 }}>
          Round {view.roundNumber} letter: {view.roundLetter ?? "A"}
        </div>
        <div style={{ width: "min(240px, 80%)" }}>
          <CountdownDisplay
            remainingMs={letterSpinTimer.remainingMs}
            totalMs={letterSpinTimer.totalMs}
            paused={view.paused}
            size={40}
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
        <button
          type="button"
          className="npat-btn npat-btn-primary"
          onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
          style={{ padding: "10px 16px", fontSize: 13 }}
        >
          <Check size={14} /> Start Writing
        </button>
      </div>
    );
  } else if (view.phase === "writing") {
    content = (
      <>
        <div className="npat-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LetterBadge letter={view.roundLetter ?? "A"} size={58} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
                Round {view.roundNumber} · Live Drafts
              </div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                Monitoring {view.connectedCompetitorCount} connected{" "}
                {view.connectedCompetitorCount === 1 ? "player" : "players"}
              </div>
            </div>
            <div style={{ width: 112, flexShrink: 0 }}>
              <CountdownDisplay
                remainingMs={writingTimer.remainingMs}
                totalMs={writingTimer.totalMs}
                paused={view.paused}
                size={38}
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
          <LockProgress view={view} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="npat-btn npat-btn-primary"
              onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
              style={{ padding: "9px 14px", fontSize: 12 }}
            >
              <Check size={13} /> Open Review
            </button>
            {view.canPauseTimer ? (
              <button
                type="button"
                className="npat-btn npat-btn-ghost"
                onClick={() => dispatch({ type: "pause_timer" })}
                style={{ padding: "9px 12px", fontSize: 12, minHeight: 40 }}
              >
                <Pause size={13} /> Pause
              </button>
            ) : null}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <SectionTitle hint="Only you (moderating GM) can see live drafts during writing.">
            Live Player Sheets
          </SectionTitle>
          <DraftsBoard view={view} />
        </div>
      </>
    );
  } else if (view.phase === "review") {
    content = (
      <>
        <div className="npat-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LetterBadge letter={view.roundLetter ?? "A"} size={56} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
                Round {view.roundNumber} · Cap! Review Desk
              </div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                {view.vetoCases.length > 0
                  ? `${view.vetoCases.length} Cap! ${view.vetoCases.length === 1 ? "case" : "cases"} in play`
                  : "No challenges yet — strike bogus answers if needed."}
              </div>
            </div>
            <div style={{ width: 108, flexShrink: 0 }}>
              <CountdownDisplay
                remainingMs={reviewTimer.remainingMs}
                totalMs={reviewTimer.totalMs}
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
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="npat-btn npat-btn-primary"
              onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
              style={{ padding: "9px 14px", fontSize: 12 }}
            >
              <Check size={13} /> Lock &amp; Score
            </button>
            {view.canPauseTimer ? (
              <button
                type="button"
                className="npat-btn npat-btn-ghost"
                onClick={() => dispatch({ type: "pause_timer" })}
                style={{ padding: "9px 12px", fontSize: 12, minHeight: 40 }}
              >
                <Pause size={13} /> Pause
              </button>
            ) : null}
          </div>
        </div>

        <ReviewBoardList view={view} dispatch={dispatch} />
      </>
    );
  } else if (view.phase === "round_scores") {
    const topRound = view.roundScores.reduce((best, row) => Math.max(best, row.roundPoints), 0);
    const roundWinners = view.roundScores.filter((row) => row.roundPoints === topRound && topRound > 0);
    content = (
      <>
        <div className="npat-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LetterBadge letter={view.roundLetter ?? "A"} size={56} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
                Round {view.roundNumber} of {view.totalRounds} · Locked Scores
              </div>
              <div className="npat-display" style={{ fontSize: 21, fontWeight: 900 }}>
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
                padding: "6px 11px",
              }}
            >
              <Crown size={13} /> {roundWinners.map((row) => row.nickname).join(" & ")} led with +
              {topRound} pts
            </div>
          ) : null}
          <button
            type="button"
            className="npat-btn npat-btn-primary"
            onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
            style={{ padding: "10px 16px", fontSize: 13, alignSelf: "flex-start" }}
          >
            {view.roundNumber >= view.totalRounds ? <Trophy size={14} /> : <Sparkles size={14} />}
            {nextLabel}
          </button>
        </div>

        <div className="npat-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <SectionTitle hint="Unique = 10, shared = 5, capped/missed = 0.">
            Round Breakdown
          </SectionTitle>
          <RoundScoresList rows={view.roundScores} />
        </div>

        <div className="npat-card" style={{ padding: 16 }}>
          <StandingsBoard leaderboard={leaderboard} />
        </div>
      </>
    );
  } else {
    content = (
      <div className="npat-card" style={{ padding: 18 }}>
        {view.podium ? (
          <PodiumSummary podium={view.podium} />
        ) : (
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Final scores are being tallied…
          </div>
        )}
      </div>
    );
  }

  return (
    <ModeratorScope>
      <HostHeader view={view} />
      {content}
      <GmControls view={view} dispatch={dispatch} hideAdvance hideTimerControls />
    </ModeratorScope>
  );
}
