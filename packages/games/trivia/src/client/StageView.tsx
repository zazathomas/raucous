import type { GameStageProps } from "@raucous/game-sdk";
import { isCompetingParticipant } from "@raucous/game-sdk";
import {
  Brain,
  Check,
  Clock,
  Crown,
  Flame,
  Pause,
  Trophy,
  Users,
  X,
} from "lucide-react";

import type { TriviaProjectedQuestion, TriviaView } from "../shared";
import {
  AvatarBadge,
  FONT_BODY,
  FONT_DISPLAY,
  Keyframes,
  STAGE,
  TimerBar,
  answerPalette,
  findQuestionTimer,
  formatSeconds,
  remainingMsFor,
  useServerNow,
} from "./ui";

function correctLabel(question: TriviaProjectedQuestion): string {
  if (question.type === "multiple_choice") {
    const option =
      question.correctIndex !== undefined ? question.options?.[question.correctIndex] : undefined;
    return option ?? "—";
  }
  if (question.type === "true_false") {
    return question.correctBool ? "True" : "False";
  }
  const accepted = question.acceptedAnswers ?? [];
  return accepted.length > 0 ? accepted.slice(0, 3).join(" / ") : "—";
}

function stageTitle(phase: TriviaView["phase"]): string {
  switch (phase) {
    case "intro":
      return "Get ready";
    case "question":
      return "Question";
    case "reveal":
      return "Answer Reveal";
    case "leaderboard":
      return "Leaderboard";
    default:
      return "Podium";
  }
}

export function StageView({
  view,
  participants,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<TriviaView>) {
  const timer = findQuestionTimer(timers);
  const live = view.phase === "question" && !view.paused;
  const now = useServerNow(serverNow, live);
  const remainingMs = remainingMsFor(timer, now);
  const durationMs = timer?.durationMs ?? view.config.timePerQuestionSec * 1000;

  const competing = participants.filter((participant) =>
    isCompetingParticipant({ isGm: participant.isGm, gmMode: participant.gmMode }),
  );
  const answeredSet = new Set(view.answeredParticipantIds);
  const isTeams = view.config.mode === "teams";
  const answeredTeamSet = new Set(view.answeredTeamIds);
  const question = view.currentQuestion;
  const urgent = view.phase === "question" && !view.paused && remainingMs <= 5000;

  return (
    <div
      className="trivia-stage trivia-scope"
      style={{
        minHeight: "calc(100dvh - 68px)",
        boxSizing: "border-box",
        padding: "clamp(10px, 1.3vw, 18px) clamp(12px, 1.6vw, 22px)",
        background:
          "radial-gradient(1200px 700px at 50% -10%, rgba(224,90,58,0.18), transparent 60%), #1C1815",
        color: STAGE.text,
        fontFamily: FONT_BODY,
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1vw, 14px)",
      }}
    >
      <Keyframes />

      {/* Top strip — badge + progress only. Room code & join URL live in StagePage's TV bar. */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "6px 14px 6px 6px",
            borderRadius: 16,
            background: "rgba(247,241,232,0.06)",
            border: `1px solid ${STAGE.border}`,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 34,
              height: 34,
              borderRadius: 11,
              background: STAGE.terracotta,
              color: "#FFFFFF",
              boxShadow: "0 4px 0 rgba(120, 42, 24, 0.7)",
            }}
          >
            <Brain size={19} />
          </span>
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontWeight: 700,
              fontSize: "clamp(16px, 1.8vw, 22px)",
              letterSpacing: 0.2,
            }}
          >
            Trivia
          </span>
        </span>

        <span
          style={{
            padding: "8px 14px",
            borderRadius: 14,
            background: "rgba(247,241,232,0.07)",
            border: `1px solid ${STAGE.border}`,
            fontSize: 14,
            fontWeight: 800,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {view.phase === "intro"
            ? `${view.totalQuestions} questions`
            : `Q ${Math.min(view.questionIndex + 1, view.totalQuestions)} / ${view.totalQuestions}`}
        </span>
      </div>

      {/* Intro */}
      {view.phase === "intro" ? (
        <div
          className="trivia-fade-up"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 22,
          }}
        >
          <div
            className="trivia-pop"
            style={{
              width: 96,
              height: 96,
              borderRadius: 30,
              background: STAGE.terracotta,
              color: "#FFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 8px 0 rgba(120, 42, 24, 0.7)",
            }}
          >
            <Brain size={48} />
          </div>
          <h1
            style={{
              margin: 0,
              fontFamily: FONT_DISPLAY,
              fontSize: "clamp(42px, 6vw, 84px)",
              lineHeight: 1.05,
              letterSpacing: -1,
            }}
          >
            Trivia Night
          </h1>
          <p style={{ margin: 0, fontSize: "clamp(16px, 2vw, 26px)", color: STAGE.stone }}>
            {view.totalQuestions} questions · {view.config.timePerQuestionSec} seconds each ·{" "}
            {view.config.scoringMode === "speed" ? "speed scoring" : "flat scoring"}
          </p>
          {view.selectedSubcategories.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 10,
              }}
            >
              {view.selectedSubcategories.map((subcategory) => (
                <span
                  key={subcategory}
                  style={{
                    padding: "8px 18px",
                    borderRadius: 999,
                    background: "rgba(224,90,58,0.16)",
                    border: "1px solid rgba(224,90,58,0.45)",
                    color: "#F6B6A5",
                    fontSize: "clamp(13px, 1.3vw, 18px)",
                    fontWeight: 800,
                  }}
                >
                  {subcategory}
                </span>
              ))}
            </div>
          ) : null}
          {isTeams && view.teams.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 10,
              }}
            >
              {view.teams.map((team) => (
                <span
                  key={team.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 16px",
                    borderRadius: 999,
                    background: STAGE.card,
                    border: `1.5px solid ${team.colorHex}`,
                    fontSize: "clamp(13px, 1.3vw, 18px)",
                    fontWeight: 800,
                    color: STAGE.text,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      background: team.colorHex,
                      display: "inline-block",
                    }}
                  />
                  {team.name}
                </span>
              ))}
            </div>
          ) : null}
          <div style={{ fontSize: "clamp(14px, 1.6vw, 20px)", color: STAGE.stone }}>
            {isTeams
              ? "Huddle with your squad — one teammate locks in the shared answer. Streaks earn bonus points!"
              : "Grab your phone, pick an answer, beat the clock. Streaks earn bonus points!"}
          </div>
        </div>
      ) : null}

      {/* Question */}
      {view.phase === "question" && question ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "clamp(10px, 1.4vw, 16px)" }}>
          <div
            className="trivia-fade-up"
            style={{
              background: STAGE.card,
              border: `1px solid ${STAGE.border}`,
              borderRadius: 24,
              padding: "clamp(14px, 1.6vw, 22px)",
              display: "flex",
              flexDirection: "column",
              gap: "clamp(10px, 1.2vw, 16px)",
              flex: 1,
              justifyContent: "center",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {question.subcategory ? (
                <span
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    background: "rgba(224,90,58,0.2)",
                    border: "1px solid rgba(224,90,58,0.5)",
                    fontSize: 14,
                    fontWeight: 800,
                    color: "#F6B6A5",
                  }}
                >
                  {question.subcategory}
                </span>
              ) : null}
              {question.category &&
              question.category.trim().toLowerCase() !==
                (question.subcategory ?? "").trim().toLowerCase() ? (
                <span
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    background: "rgba(247,241,232,0.08)",
                    border: `1px solid ${STAGE.border}`,
                    fontSize: 14,
                    fontWeight: 700,
                    color: STAGE.stone,
                  }}
                >
                  {question.category}
                </span>
              ) : null}
              <span
                style={{
                  padding: "6px 14px",
                  borderRadius: 999,
                  background: "rgba(231,180,78,0.16)",
                  border: "1px solid rgba(231,180,78,0.4)",
                  fontSize: 14,
                  fontWeight: 700,
                  color: STAGE.ochre,
                  textTransform: "capitalize",
                }}
              >
                {question.difficulty}
              </span>
              {question.pointsMultiplier > 1 ? (
                <span
                  style={{
                    padding: "6px 14px",
                    borderRadius: 999,
                    background: "rgba(194,123,164,0.18)",
                    border: "1px solid rgba(194,123,164,0.4)",
                    fontSize: 14,
                    fontWeight: 800,
                    color: "#E2B5CF",
                  }}
                >
                  {question.pointsMultiplier}× points
                </span>
              ) : null}
              {view.paused ? (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 14px",
                    borderRadius: 999,
                    background: "rgba(231,180,78,0.2)",
                    border: "1px solid rgba(231,180,78,0.5)",
                    color: STAGE.ochre,
                    fontSize: 14,
                    fontWeight: 800,
                  }}
                >
                  <Pause size={15} /> Paused by host
                </span>
              ) : null}
            </div>

            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(22px, 2.8vw, 40px)",
                fontWeight: 700,
                lineHeight: 1.16,
                letterSpacing: -0.4,
              }}
            >
              {question.prompt}
            </div>

            {question.type === "multiple_choice" ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "clamp(10px, 1.3vw, 16px)",
                }}
              >
                {(question.options ?? []).map((option, index) => {
                  const palette = answerPalette(index);
                  return (
                    <div
                      key={`stage-opt-${index}`}
                      className="trivia-fade-up"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                        padding: "clamp(8px, 1vw, 14px) clamp(10px, 1.2vw, 18px)",
                        borderRadius: 16,
                        background: "rgba(247,241,232,0.05)",
                        border: `1px solid ${STAGE.border}`,
                        animationDelay: `${index * 60}ms`,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "clamp(40px, 3.6vw, 58px)",
                          height: "clamp(40px, 3.6vw, 58px)",
                          borderRadius: 16,
                          background: palette.bg,
                          color: palette.fg,
                          fontWeight: 900,
                          fontSize: "clamp(20px, 2vw, 28px)",
                          flexShrink: 0,
                        }}
                      >
                        {palette.key}
                      </span>
                      <span
                        style={{
                          fontSize: "clamp(15px, 1.6vw, 22px)",
                          fontWeight: 700,
                          lineHeight: 1.25,
                        }}
                      >
                        {option}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : question.type === "true_false" ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "clamp(12px, 1.6vw, 20px)" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 14,
                    padding: "clamp(12px, 1.6vw, 22px)",
                    borderRadius: 20,
                    background: "rgba(87,174,142,0.16)",
                    border: "1px solid rgba(87,174,142,0.45)",
                    color: STAGE.sage,
                    fontSize: "clamp(22px, 2.4vw, 34px)",
                    fontWeight: 900,
                  }}
                >
                  <Check size={38} strokeWidth={3} /> True
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 14,
                    padding: "clamp(12px, 1.6vw, 22px)",
                    borderRadius: 20,
                    background: "rgba(224,90,58,0.16)",
                    border: "1px solid rgba(224,90,58,0.45)",
                    color: "#F0927B",
                    fontSize: "clamp(22px, 2.4vw, 34px)",
                    fontWeight: 900,
                  }}
                >
                  <X size={38} strokeWidth={3} /> False
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: "clamp(16px, 2vw, 28px)",
                  borderRadius: 20,
                  background: "rgba(247,241,232,0.05)",
                  border: `1px dashed ${STAGE.borderStrong}`,
                  fontSize: "clamp(16px, 2vw, 26px)",
                  color: STAGE.stone,
                  textAlign: "center",
                  fontWeight: 600,
                }}
              >
                {isTeams
                  ? "Huddle with your squad — type one shared answer on any teammate's phone!"
                  : "Type your answer on your phone and lock it in!"}
              </div>
            )}
          </div>

          {/* Countdown + live submissions */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(220px, 0.9fr) minmax(280px, 1.4fr)",
              gap: "clamp(12px, 1.6vw, 22px)",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "14px 20px",
                borderRadius: 20,
                background: STAGE.card,
                border: `1px solid ${STAGE.border}`,
              }}
            >
              <Clock size={28} color={urgent ? STAGE.terracotta : STAGE.stone} />
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: "clamp(24px, 2.6vw, 36px)",
                  fontVariantNumeric: "tabular-nums",
                  // Keep the unit lowercase — "20s" must never become "20S" (reads like 205).
                  textTransform: "none",
                  color: urgent ? STAGE.terracotta : STAGE.text,
                  minWidth: 70,
                }}
              >
                {view.paused ? "—" : `${formatSeconds(remainingMs)}s`}
              </span>
              <div style={{ flex: 1 }}>
                <TimerBar
                  remainingMs={view.paused ? durationMs : remainingMs}
                  durationMs={durationMs}
                  dark
                  height={16}
                />
              </div>
            </div>

            <div
              style={{
                padding: "12px 18px",
                borderRadius: 20,
                background: STAGE.card,
                border: `1px solid ${STAGE.border}`,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span style={{ fontWeight: 800 }}>{isTeams ? "Teams locked in" : "Locked in"}</span>
                <span style={{ color: STAGE.stone, fontVariantNumeric: "tabular-nums" }}>
                  {view.answeredCount} / {view.totalCompeting}
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {isTeams
                  ? view.teams.map((team) => {
                      const answered = answeredTeamSet.has(team.id) || team.lockedIn;
                      return (
                        <div
                          key={team.id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "6px 12px",
                            borderRadius: 999,
                            background: answered
                              ? "rgba(87,174,142,0.2)"
                              : "rgba(247,241,232,0.06)",
                            border: `1px solid ${answered ? STAGE.sage : STAGE.border}`,
                            color: answered ? STAGE.text : STAGE.stone,
                            fontSize: 14,
                            fontWeight: 700,
                            transition: "background-color 200ms ease, border-color 200ms ease",
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: "50%",
                              background: team.colorHex,
                              opacity: answered ? 1 : 0.55,
                              display: "inline-block",
                            }}
                          />
                          {team.name}
                          {answered ? (
                            <Check size={14} color={STAGE.sage} strokeWidth={3} />
                          ) : null}
                        </div>
                      );
                    })
                  : competing.map((participant) => {
                      const answered = answeredSet.has(participant.id);
                      return (
                        <div
                          key={participant.id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            padding: "5px 11px 5px 6px",
                            borderRadius: 999,
                            background: answered
                              ? "rgba(87,174,142,0.2)"
                              : "rgba(247,241,232,0.06)",
                            border: `1px solid ${answered ? STAGE.sage : STAGE.border}`,
                            color: answered ? STAGE.text : STAGE.stone,
                            fontSize: 14,
                            fontWeight: 700,
                            transition: "background-color 200ms ease, border-color 200ms ease",
                          }}
                        >
                          <AvatarBadge
                            colorId={participant.avatarColor}
                            iconId={participant.avatarIcon}
                            size={26}
                            dim={!answered}
                          />
                          {participant.nickname}
                          {answered ? (
                            <Check size={14} color={STAGE.sage} strokeWidth={3} />
                          ) : null}
                        </div>
                      );
                    })}
                {isTeams
                  ? view.teams.length === 0 && (
                      <span style={{ fontSize: 14, color: STAGE.stone }}>Waiting for squads…</span>
                    )
                  : competing.length === 0 && (
                      <span style={{ fontSize: 14, color: STAGE.stone }}>Waiting for players…</span>
                    )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Reveal */}
      {view.phase === "reveal" && question ? (
        <div
          className="trivia-fade-up"
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            minWidth: 0,
            width: "100%",
            boxSizing: "border-box",
            gap: "clamp(10px, 1.2vw, 16px)",
            alignContent: "start",
          }}
        >
          <div
            style={{
              background: STAGE.card,
              border: `1px solid ${STAGE.border}`,
              borderRadius: 24,
              padding: "clamp(12px, 1.4vw, 18px) clamp(14px, 1.8vw, 24px)",
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              minWidth: 0,
              overflow: "hidden",
              boxSizing: "border-box",
              gap: 10,
            }}
          >
            <div
              style={{
                fontSize: 14,
                textTransform: "uppercase",
                letterSpacing: 1.4,
                color: "#FFAD95",
                fontWeight: 800,
              }}
            >
              {stageTitle(view.phase)}
            </div>
            {question.subcategory ||
            (question.category &&
              question.category.trim().toLowerCase() !==
                (question.subcategory ?? "").trim().toLowerCase()) ? (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {question.subcategory ? (
                  <span
                    style={{
                      padding: "6px 14px",
                      borderRadius: 999,
                      background: "rgba(224,90,58,0.2)",
                      border: "1px solid rgba(224,90,58,0.5)",
                      fontSize: "clamp(12px, 1.1vw, 16px)",
                      fontWeight: 800,
                      color: "#F6B6A5",
                    }}
                  >
                    {question.subcategory}
                  </span>
                ) : null}
                {question.category &&
                question.category.trim().toLowerCase() !==
                  (question.subcategory ?? "").trim().toLowerCase() ? (
                  <span
                    style={{
                      padding: "6px 14px",
                      borderRadius: 999,
                      background: "rgba(247,241,232,0.08)",
                      border: `1px solid ${STAGE.border}`,
                      fontSize: "clamp(12px, 1.1vw, 16px)",
                      fontWeight: 700,
                      color: STAGE.stone,
                    }}
                  >
                    {question.category}
                  </span>
                ) : null}
              </div>
            ) : null}
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: "clamp(18px, 2vw, 28px)", fontWeight: 700, lineHeight: 1.2 }}>
              {question.prompt}
            </div>
            <div
              className="trivia-pop"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "clamp(8px, 1vw, 14px) clamp(12px, 1.4vw, 20px)",
                borderRadius: 18,
                background: "rgba(87,174,142,0.16)",
                border: "1.5px solid rgba(87,174,142,0.55)",
                color: "#A9E2CC",
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontSize: "clamp(20px, 2.4vw, 34px)",
              }}
            >
              <Check size={30} strokeWidth={3} />
              {correctLabel(question)}
            </div>
            {question.explanation ? (
              <div style={{ fontSize: "clamp(13px, 1.2vw, 17px)", color: STAGE.stone, lineHeight: 1.4 }}>
                {question.explanation}
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                question.type === "open_text"
                  ? "minmax(0, 1fr)"
                  : "minmax(0, 1fr) minmax(0, 1fr)",
              minWidth: 0,
              width: "100%",
              boxSizing: "border-box",
              gap: "clamp(10px, 1.2vw, 16px)",
              alignItems: "start",
            }}
          >
            {/* Distribution */}
            {(() => {
              const reveal = view.reveal;
              if (!reveal) return null;
              const rows: Array<{ label: string; count: number; correct: boolean; color: string }> = [];
              if (question.type === "multiple_choice" && reveal.optionCounts) {
                (question.options ?? []).forEach((option, index) => {
                  const palette = answerPalette(index);
                  rows.push({
                    label: `${palette.key}. ${option}`,
                    count: reveal.optionCounts?.[index] ?? 0,
                    correct: index === question.correctIndex,
                    color: palette.bg,
                  });
                });
              } else if (question.type === "true_false") {
                rows.push({
                  label: "True",
                  count: reveal.trueCount ?? 0,
                  correct: question.correctBool === true,
                  color: STAGE.sage,
                });
                rows.push({
                  label: "False",
                  count: reveal.falseCount ?? 0,
                  correct: question.correctBool === false,
                  color: STAGE.terracotta,
                });
              }
              if (rows.length === 0) return null;
              const maxCount = Math.max(1, ...rows.map((row) => row.count));
              return (
                <div
                  style={{
                    background: STAGE.card,
                    border: `1px solid ${STAGE.border}`,
                    borderRadius: 20,
                    padding: "clamp(10px, 1.2vw, 16px)",
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr)",
                    minWidth: 0,
                    overflow: "hidden",
                    boxSizing: "border-box",
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 14, color: STAGE.stone }}>
                    {isTeams ? "How the squads answered" : "How the room answered"}
                  </div>
                  {rows.map((row) => (
                    <div key={row.label} style={{ display: "grid", gap: 6 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          fontSize: "clamp(12px, 1.1vw, 15px)",
                          fontWeight: 700,
                          color: row.correct ? "#A9E2CC" : STAGE.stone,
                        }}
                      >
                        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{row.label}</span>
                        <span style={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{row.count}</span>
                      </div>
                      <div
                        style={{
                          height: 12,
                          borderRadius: 8,
                          background: "rgba(247,241,232,0.08)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${(row.count / maxCount) * 100}%`,
                            height: "100%",
                            borderRadius: 10,
                            background: row.color,
                            opacity: row.correct ? 1 : 0.55,
                            transition: "width 650ms cubic-bezier(.2,.8,.2,1)",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Player results */}
            <div
              style={{
                background: STAGE.card,
                border: `1px solid ${STAGE.border}`,
                borderRadius: 20,
                padding: "clamp(10px, 1.2vw, 16px)",
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr)",
                minWidth: 0,
                overflow: "hidden",
                boxSizing: "border-box",
                gap: 6,
                alignContent: "start",
                ...(question.type === "open_text"
                  ? { maxWidth: 760, width: "100%", margin: "0 auto" }
                  : null),
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14, color: STAGE.stone }}>
                {isTeams ? "Team results" : "Round results"}
              </div>
              <div style={{ display: "grid", gap: 6 }}>
                {isTeams
                  ? (view.reveal?.teamResults ?? []).map((result) => (
                      <div
                        key={result.teamId}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "6px 10px",
                          borderRadius: 12,
                          minWidth: 0,
                          maxWidth: "100%",
                          overflow: "hidden",
                          boxSizing: "border-box",
                          background: result.isCorrect
                            ? "rgba(87,174,142,0.14)"
                            : "rgba(247,241,232,0.04)",
                          border: `1px solid ${
                            result.isCorrect ? "rgba(87,174,142,0.4)" : STAGE.border
                          }`,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 9,
                            background: result.colorHex,
                            color: "#FFFFFF",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Users size={15} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: 14 }}>
                            {result.teamName}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: STAGE.stone,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {result.answered ? result.answerDisplay : "No answer"}
                            {result.submitterNickname
                              ? ` · via ${result.submitterNickname}`
                              : ""}
                          </div>
                        </div>
                        {result.streak >= 2 ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: STAGE.ochre,
                            }}
                          >
                            <Flame size={15} /> {result.streak}
                          </span>
                        ) : null}
                        {result.isCorrect ? (
                          <span
                            style={{
                              fontWeight: 900,
                              fontSize: 16.5,
                              color: STAGE.sage,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            +{result.pointsAwarded}
                          </span>
                        ) : (
                          <X size={18} color={STAGE.terracotta} />
                        )}
                      </div>
                    ))
                  : (view.reveal?.playerResults ?? []).map((result) => (
                      <div
                        key={result.participantId}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "5px 10px",
                          borderRadius: 12,
                          minWidth: 0,
                          maxWidth: "100%",
                          overflow: "hidden",
                          boxSizing: "border-box",
                          background: result.isCorrect
                            ? "rgba(87,174,142,0.14)"
                            : "rgba(247,241,232,0.04)",
                          border: `1px solid ${
                            result.isCorrect ? "rgba(87,174,142,0.4)" : STAGE.border
                          }`,
                        }}
                      >
                        <AvatarBadge
                          colorId={result.avatarColor}
                          iconId={result.avatarIcon}
                          size={28}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: 14 }}>
                            {result.nickname}
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              color: STAGE.stone,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {result.answered ? result.answerDisplay : "No answer"}
                          </div>
                        </div>
                        {result.streak >= 2 ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 13,
                              fontWeight: 800,
                              color: STAGE.ochre,
                            }}
                          >
                            <Flame size={14} /> {result.streak}
                          </span>
                        ) : null}
                        {result.isCorrect ? (
                          <span
                            style={{
                              fontWeight: 900,
                              fontSize: 16,
                              color: STAGE.sage,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            +{result.pointsAwarded}
                          </span>
                        ) : (
                          <X size={18} color={STAGE.terracotta} />
                        )}
                      </div>
                    ))}
                {(isTeams
                  ? (view.reveal?.teamResults ?? []).length === 0
                  : (view.reveal?.playerResults ?? []).length === 0) ? (
                  <div style={{ fontSize: 14, color: STAGE.stone }}>
                    {isTeams ? "No squads this round." : "No players this round."}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Leaderboard */}
      {view.phase === "leaderboard" ? (
        <div
          className="trivia-fade-up"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Trophy size={40} color={STAGE.ochre} />
            <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: "clamp(32px, 4vw, 58px)" }}>
              {isTeams ? "Team Standings" : "Leaderboard"}
            </h2>
            <span style={{ marginLeft: "auto", fontSize: "clamp(14px, 1.6vw, 20px)", color: STAGE.stone }}>
              <span style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word", display: "inline-block" }}>{leaderboard?.subtitle ?? "Live standings"}</span>
            </span>
          </div>
          <div style={{ display: "grid", gap: 12 }}>
            {(leaderboard?.entries ?? []).map((entry, index) => (
              <div
                key={entry.id}
                className="trivia-slide-in"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  padding: "clamp(12px, 1.4vw, 20px) clamp(16px, 2vw, 28px)",
                  borderRadius: 22,
                  background:
                    entry.rank === 1 && entry.score > 0
                      ? "rgba(231,180,78,0.14)"
                      : STAGE.card,
                  border: `1px solid ${entry.rank === 1 && entry.score > 0 ? "rgba(231,180,78,0.5)" : STAGE.border}`,
                  animationDelay: `${index * 60}ms`,
                }}
              >
                <span
                  style={{
                    width: 56,
                    fontFamily: FONT_DISPLAY,
                    fontSize: "clamp(24px, 2.8vw, 42px)",
                    fontWeight: 700,
                    color: entry.rank === 1 && entry.score > 0 ? STAGE.ochre : STAGE.stone,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {entry.rank}
                </span>
                {isTeams ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 16,
                      background: entry.teamColor ?? STAGE.terracotta,
                      color: "#FFFFFF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Users size={26} />
                  </span>
                ) : entry.avatarColor && entry.avatarIcon ? (
                  <AvatarBadge
                    colorId={entry.avatarColor}
                    iconId={entry.avatarIcon}
                    size={52}
                    ringColor={entry.rank === 1 && entry.score > 0 ? STAGE.ochre : undefined}
                  />
                ) : null}
                <span style={{ flex: 1, fontWeight: 800, fontSize: "clamp(20px, 2.4vw, 34px)" }}>
                  {entry.label}
                </span>
                {entry.streak && entry.streak >= 2 ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      color: STAGE.ochre,
                      fontWeight: 800,
                      fontSize: "clamp(14px, 1.6vw, 22px)",
                    }}
                  >
                    <Flame size={20} /> {entry.streak}
                  </span>
                ) : null}
                {entry.delta > 0 ? (
                  <span style={{ color: STAGE.sage, fontWeight: 800, fontSize: "clamp(14px, 1.6vw, 22px)" }}>
                    +{entry.delta}
                  </span>
                ) : null}
                <span
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontWeight: 700,
                    fontSize: "clamp(24px, 2.8vw, 42px)",
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 96,
                    textAlign: "right",
                  }}
                >
                  {entry.score}
                </span>
              </div>
            ))}
            {(leaderboard?.entries ?? []).length === 0 ? (
              <div style={{ fontSize: 18, color: STAGE.stone }}>No scores yet…</div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Podium */}
      {view.phase === "podium" ? (
        <div
          className="trivia-fade-up"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 22,
            justifyContent: "center",
            textAlign: "center",
          }}
        >
          <div
            className="trivia-pop"
            style={{
              width: 88,
              height: 88,
              borderRadius: "50%",
              background: STAGE.ochre,
              color: "#3A2A08",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 60px rgba(231,180,78,0.45)",
            }}
          >
            <Crown size={48} />
          </div>
          <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: "clamp(34px, 4.4vw, 64px)" }}>
            {view.podium?.summary ?? "Trivia night complete!"}
          </h2>

          {(leaderboard?.entries ?? []).length > 0 ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 16,
                width: "min(1100px, 100%)",
              }}
            >
              {(isTeams
                ? leaderboard?.entries ?? []
                : (leaderboard?.entries ?? []).slice(0, 3)
              ).map((entry, index) => {
                const isChampion = entry.rank === 1 && entry.score > 0;
                return (
                  <div
                    key={entry.id}
                    className="trivia-pop"
                    style={{
                      padding: "clamp(16px, 2vw, 28px)",
                      borderRadius: 24,
                      background: isChampion ? "rgba(231,180,78,0.16)" : STAGE.card,
                      border: `1.5px solid ${isChampion ? "rgba(231,180,78,0.55)" : STAGE.border}`,
                      display: "grid",
                      gap: 10,
                      justifyItems: "center",
                      animationDelay: `${index * 110}ms`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: FONT_DISPLAY,
                        fontSize: "clamp(28px, 3vw, 44px)",
                        fontWeight: 700,
                        color: isChampion ? STAGE.ochre : STAGE.stone,
                      }}
                    >
                      #{entry.rank}
                    </div>
                    {isTeams ? (
                      <span
                        aria-hidden="true"
                        style={{
                          width: isChampion ? 68 : 54,
                          height: isChampion ? 68 : 54,
                          borderRadius: 20,
                          background: entry.teamColor ?? STAGE.terracotta,
                          color: "#FFFFFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: isChampion ? `0 0 0 3px ${STAGE.ochre}` : undefined,
                        }}
                      >
                        <Users size={isChampion ? 32 : 26} />
                      </span>
                    ) : entry.avatarColor && entry.avatarIcon ? (
                      <AvatarBadge
                        colorId={entry.avatarColor}
                        iconId={entry.avatarIcon}
                        size={isChampion ? 68 : 54}
                        ringColor={isChampion ? STAGE.ochre : undefined}
                      />
                    ) : null}
                    <div style={{ fontWeight: 800, fontSize: "clamp(18px, 2vw, 28px)" }}>{entry.label}</div>
                    <div
                      style={{
                        fontFamily: FONT_DISPLAY,
                        fontWeight: 700,
                        fontSize: "clamp(24px, 2.6vw, 38px)",
                        color: STAGE.ochre,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {entry.score} pts
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {(view.podium?.highlights ?? []).length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 12,
              }}
            >
              {(view.podium?.highlights ?? []).map((highlight) => (
                <div
                  key={highlight.label}
                  style={{
                    padding: "12px 20px",
                    borderRadius: 18,
                    background: STAGE.card,
                    border: `1px solid ${STAGE.border}`,
                    textAlign: "left",
                  }}
                >
                  <div style={{ fontSize: 12.5, color: STAGE.stone, textTransform: "uppercase", letterSpacing: 0.8 }}>
                    {highlight.label}
                  </div>
                  <div style={{ fontSize: "clamp(15px, 1.6vw, 20px)", fontWeight: 800 }}>
                    {highlight.value}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

