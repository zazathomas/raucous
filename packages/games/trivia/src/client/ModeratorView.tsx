import type { GameViewProps } from "@raucous/game-sdk";
import { isCompetingParticipant } from "@raucous/game-sdk";
import {
  Check,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Flame,
  Lock,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";

import { useEffect, useRef } from "react";

import type {
  TriviaAction,
  TriviaProjectedQuestion,
  TriviaView,
} from "../shared";
import {
  AvatarBadge,
  FONT_BODY,
  FONT_DISPLAY,
  Keyframes,
  Pill,
  SectionCard,
  ThumbButton,
  TimerBar,
  WARM,
  answerPalette,
  findQuestionTimer,
  formatSeconds,
  remainingMsFor,
  useServerNow,
} from "./ui";

function answerKeyLabel(question: TriviaProjectedQuestion): string | null {
  if (question.type === "multiple_choice") {
    if (question.correctIndex === undefined) return null;
    const palette = answerPalette(question.correctIndex);
    const option = question.options?.[question.correctIndex] ?? "—";
    return `${palette.key}. ${option}`;
  }
  if (question.type === "true_false") {
    if (typeof question.correctBool !== "boolean") return null;
    return question.correctBool ? "True" : "False";
  }
  if (question.acceptedAnswers && question.acceptedAnswers.length > 0) {
    return question.acceptedAnswers.slice(0, 4).join(" / ");
  }
  return null;
}

function distributionRows(view: TriviaView): Array<{ label: string; count: number; correct: boolean; color: string }> {
  const question = view.currentQuestion;
  const reveal = view.reveal;
  if (!question || !reveal) return [];

  if (question.type === "multiple_choice" && reveal.optionCounts) {
    return (question.options ?? []).map((option, index) => {
      const palette = answerPalette(index);
      return {
        label: `${palette.key}. ${option}`,
        count: reveal.optionCounts?.[index] ?? 0,
        correct: index === question.correctIndex,
        color: palette.bg,
      };
    });
  }
  if (question.type === "true_false") {
    return [
      { label: "True", count: reveal.trueCount ?? 0, correct: question.correctBool === true, color: WARM.sage },
      { label: "False", count: reveal.falseCount ?? 0, correct: question.correctBool === false, color: WARM.terracotta },
    ];
  }
  return [];
}

export function ModeratorView({
  view,
  participants,
  timers,
  leaderboard,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<TriviaView, TriviaAction>) {
  const timer = findQuestionTimer(timers);
  const live = view.phase === "question" && !view.paused;
  const now = useServerNow(serverNow, live);
  const remainingMs = remainingMsFor(timer, now);
  const durationMs = timer?.durationMs ?? view.config.timePerQuestionSec * 1000;

  // Double-tap guard: ignore newly mounted phase-transition CTAs for 350ms
  // after an actual phase/question transition (never on initial mount), and
  // block a second gm_next for the same phase key until state advances.
  const phaseKey = `${view.phase}:${view.questionIndex}`;
  const lastPhaseKeyRef = useRef(phaseKey);
  const phaseEnteredAtRef = useRef(0);
  const pendingAdvanceKeyRef = useRef<string | null>(null);
  const pendingAdvanceTimeoutRef = useRef<number | null>(null);

  if (lastPhaseKeyRef.current !== phaseKey) {
    lastPhaseKeyRef.current = phaseKey;
    phaseEnteredAtRef.current = Date.now();
    pendingAdvanceKeyRef.current = null;
    if (pendingAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(pendingAdvanceTimeoutRef.current);
      pendingAdvanceTimeoutRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      if (pendingAdvanceTimeoutRef.current !== null) {
        window.clearTimeout(pendingAdvanceTimeoutRef.current);
      }
    };
  }, []);

  const isPhaseTransitionFresh = () => Date.now() - phaseEnteredAtRef.current < 350;

  const guardedGmAdvance = (action: TriviaAction) => {
    if (isPhaseTransitionFresh()) return;
    if (pendingAdvanceKeyRef.current === phaseKey) return;
    pendingAdvanceKeyRef.current = phaseKey;
    if (pendingAdvanceTimeoutRef.current !== null) {
      window.clearTimeout(pendingAdvanceTimeoutRef.current);
    }
    // Release the optimistic lock if the tap never reached the server (e.g. socket blip).
    pendingAdvanceTimeoutRef.current = window.setTimeout(() => {
      pendingAdvanceKeyRef.current = null;
      pendingAdvanceTimeoutRef.current = null;
    }, 1200);
    dispatch(action);
  };

  const competing = participants.filter((participant) =>
    isCompetingParticipant({ isGm: participant.isGm, gmMode: participant.gmMode }),
  );
  const isTeams = view.config.mode === "teams";
  const question = view.currentQuestion;
  const answerKey = question ? answerKeyLabel(question) : null;
  const moderatorSubmissionById = new Map(
    (view.moderatorSubmissions ?? []).map((submission) => [submission.participantId, submission]),
  );
  const answeredSet = new Set(view.answeredParticipantIds);
  const hasMore = view.questionIndex + 1 < view.totalQuestions;

  const phaseLabel =
    view.phase === "intro"
      ? "Ready to start"
      : view.phase === "question"
        ? view.paused
          ? "Paused"
          : "Question live"
        : view.phase === "reveal"
          ? "Answer reveal"
          : view.phase === "leaderboard"
            ? "Leaderboard"
            : "Podium";

  const controls = (
    <SectionCard style={{ padding: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: view.phase === "question" ? 10 : 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Pill tone={view.paused ? "ochre" : "accent"}>
            {view.paused ? <Pause size={12} /> : <Zap size={12} />} {phaseLabel}
          </Pill>
          <Pill tone="neutral">
            {view.phase === "intro"
              ? `${view.totalQuestions} questions`
              : `Q ${Math.min(view.questionIndex + 1, view.totalQuestions)} / ${view.totalQuestions}`}
          </Pill>
          {view.paused && view.phase === "question" ? (
            <span style={{ fontSize: 13, color: WARM.stone, fontWeight: 700 }}>Clock paused</span>
          ) : null}
        </div>
        {view.phase === "question" ? (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
              textTransform: "none",
              fontSize: 18,
              color: remainingMs <= 5000 && !view.paused ? WARM.terracotta : WARM.espresso,
            }}
          >
            <Clock size={17} /> {view.paused ? formatSeconds(durationMs) : formatSeconds(remainingMs)}s
          </span>
        ) : null}
      </div>

      {view.phase === "question" ? (
        <div style={{ marginBottom: 12 }}>
          <TimerBar remainingMs={view.paused ? durationMs : remainingMs} durationMs={durationMs} />
        </div>
      ) : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
        {view.phase === "intro" ? (
          <ThumbButton
            variant="primary"
            onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
            style={{ minHeight: 46 }}
          >
            <Play size={16} /> Start Game
          </ThumbButton>
        ) : null}

        <ThumbButton
          variant="secondary"
          disabled={view.phase !== "question"}
          onClick={() => dispatch({ type: "gm_pause_toggle" })}
          style={{ minHeight: 46 }}
        >
          {view.paused ? <Play size={16} /> : <Pause size={16} />}
          {view.paused ? "Resume" : "Pause"}
        </ThumbButton>

        <ThumbButton
          variant="primary"
          disabled={view.phase !== "question"}
          onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
          style={{ minHeight: 46 }}
        >
          <Zap size={16} /> Reveal Answer
        </ThumbButton>

        <ThumbButton
          variant="secondary"
          disabled={view.phase !== "question" && view.phase !== "reveal"}
          onClick={() =>
            guardedGmAdvance({
              type: "gm_skip_question",
              expectedQuestionIndex: view.questionIndex,
            })
          }
          style={{ minHeight: 46 }}
        >
          <SkipForward size={16} /> Skip
        </ThumbButton>

        {view.phase === "reveal" && hasMore ? (
          <ThumbButton
            variant="secondary"
            onClick={() =>
              guardedGmAdvance({ type: "gm_show_leaderboard", expectedPhase: view.phase })
            }
            style={{ minHeight: 46 }}
          >
            <Trophy size={16} /> Show Leaderboard
          </ThumbButton>
        ) : null}

        <ThumbButton
          variant={view.phase === "reveal" || view.phase === "leaderboard" ? "primary" : "secondary"}
          disabled={view.phase !== "reveal" && view.phase !== "leaderboard"}
          onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
          style={{ minHeight: 46 }}
        >
          <ChevronRight size={16} />
          {view.phase === "reveal" && !hasMore ? "See Final Podium" : "Next Question"}
        </ThumbButton>
      </div>
    </SectionCard>
  );

  return (
    <div
      className="trivia-scope"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
    >
      <Keyframes />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700 }}>
              Host Dashboard
            </span>
            <Pill tone={view.isModerating ? "plum" : "neutral"}>
              {view.isModerating ? "Moderating GM" : "Playing GM"}
            </Pill>
          </div>
          <div style={{ fontSize: 12.5, color: WARM.stone, marginTop: 2, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {view.packTitles.length > 0 ? view.packTitles.join(" · ") : "Clubhouse Classics"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Pill tone="sage">
            <Users size={12} />{" "}
            {isTeams
              ? `${view.answeredCount}/${view.totalCompeting} squads locked in`
              : `${view.answeredCount}/${view.totalCompeting} answered`}
          </Pill>
          <Pill tone="neutral">
            <Clock size={12} /> {view.config.timePerQuestionSec}s
          </Pill>
        </div>
      </div>

      {controls}

      {/* Intro */}
      {view.phase === "intro" ? (
        <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700 }}>
            Everyone looking at the screen?
          </div>
          <div style={{ fontSize: 13.5, color: WARM.stone, lineHeight: 1.5 }}>
            {view.totalQuestions} questions · {view.config.timePerQuestionSec}s each ·{" "}
            {view.config.scoringMode === "speed" ? "Speed scoring" : "Flat scoring"}
            {view.config.streakBonus ? " · Streak bonuses on" : ""}
            {view.config.autoAdvanceOnAllAnswered ? " · Auto-advance on" : ""}
            {isTeams ? " · Squads share one lock-in per question" : ""}.
          </div>
          {isTeams && view.teams.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {view.teams.map((team) => (
                <span
                  key={team.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 10px",
                    borderRadius: 999,
                    background: WARM.cream,
                    border: `1.5px solid ${team.colorHex}`,
                    fontSize: 12.5,
                    fontWeight: 800,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      background: team.colorHex,
                      display: "inline-block",
                    }}
                  />
                  {team.name} · {team.memberCount}
                </span>
              ))}
            </div>
          ) : null}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(view.selectedSubcategories.length > 0
              ? view.selectedSubcategories
              : view.packTitles
            ).map((label, index) => (
              <Pill key={`${label}-${index}`} tone="accent">
                {label}
              </Pill>
            ))}
          </div>
          <div style={{ fontSize: 13, color: WARM.stone }}>
            The first question stays hidden until you hit Start Game.
          </div>
        </SectionCard>
      ) : null}

      {/* Question */}
      {view.phase === "question" && question ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))", gap: 12, minWidth: 0 }}>
          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, alignContent: "start", minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {question.subcategory ? <Pill tone="accent">{question.subcategory}</Pill> : null}
              {question.category &&
              question.category.trim().toLowerCase() !==
                (question.subcategory ?? "").trim().toLowerCase() ? (
                <Pill tone="neutral">{question.category}</Pill>
              ) : null}
              <Pill tone="ochre">{question.difficulty}</Pill>
              {question.pointsMultiplier > 1 ? (
                <Pill tone="plum">
                  <Zap size={11} /> {question.pointsMultiplier}× points
                </Pill>
              ) : null}
            </div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, lineHeight: 1.3, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {question.prompt}
            </div>

            {question.type === "multiple_choice" ? (
              <div style={{ display: "grid", gap: 7 }}>
                {(question.options ?? []).map((option, index) => {
                  const isCorrect = view.isModerating && index === question.correctIndex;
                  const palette = answerPalette(index);
                  return (
                    <div
                      key={`host-opt-${index}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 14,
                        minWidth: 0,
                        maxWidth: "100%",
                        boxSizing: "border-box",
                        border: `1.5px solid ${isCorrect ? WARM.sage : WARM.border}`,
                        background: isCorrect ? WARM.sageSoft : WARM.cream,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          background: palette.bg,
                          color: palette.fg,
                          fontWeight: 900,
                          fontSize: 13,
                        }}
                      >
                        {palette.key}
                      </span>
                      <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word", fontWeight: 700, fontSize: 14.5 }}>{option}</span>
                      {isCorrect ? <Check size={17} color={WARM.sage} strokeWidth={3} style={{ flexShrink: 0 }} /> : null}
                    </div>
                  );
                })}
              </div>
            ) : question.type === "true_false" ? (
              <div style={{ display: "flex", gap: 8 }}>
                {(
                  [
                    { label: "True", value: true, color: WARM.sage, textColor: WARM.sage, soft: WARM.sageSoft },
                    { label: "False", value: false, color: WARM.terracotta, textColor: WARM.rust, soft: WARM.terracottaSoft },
                  ]
                ).map((option) => {
                  const isCorrect = view.isModerating && question.correctBool === option.value;
                  return (
                    <div
                      key={option.label}
                      style={{
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        padding: "12px 8px",
                        borderRadius: 14,
                        border: `1.5px solid ${isCorrect ? option.color : WARM.border}`,
                        background: isCorrect ? option.soft : WARM.cream,
                        fontWeight: 800,
                        color: isCorrect ? option.textColor : WARM.stone,
                      }}
                    >
                      <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{option.label}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: WARM.stone, fontWeight: 600 }}>
                {isTeams
                  ? "Open-text question — teammates huddle and type one shared answer for their squad."
                  : "Open-text question — players type their answer on their phones."}
              </div>
            )}

            <div
              style={{
                padding: "12px 14px",
                borderRadius: 16,
                border: `1px solid ${view.isModerating && answerKey ? "#BFE1D5" : WARM.border}`,
                background: view.isModerating && answerKey ? WARM.sageSoft : WARM.cream,
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr)",
                minWidth: 0,
                overflow: "hidden",
                boxSizing: "border-box",
                gap: 5,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: 0.4,
                  textTransform: "uppercase",
                  color: view.isModerating && answerKey ? WARM.sage : WARM.stone,
                }}
              >
                {view.isModerating && answerKey ? <Lock size={13} /> : <Eye size={13} />}
                Live answer key
              </div>
              {view.isModerating && answerKey ? (
                <>
                  <div style={{ fontWeight: 900, fontSize: 16, color: WARM.sage, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{answerKey}</div>
                  {question.explanation ? (
                    <div style={{ fontSize: 13, color: WARM.espresso, lineHeight: 1.45, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                      {question.explanation}
                    </div>
                  ) : null}
                </>
              ) : (
                <div style={{ fontSize: 13, color: WARM.stone, fontWeight: 600 }}>
                  Hidden while playing — switch to a moderating GM to preview answers.
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, alignContent: "start", minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 800, fontSize: 14.5 }}>
                {isTeams
                  ? `Teams locked in: ${view.answeredCount} / ${view.totalCompeting}`
                  : "Live submissions"}
              </span>
              {!isTeams ? (
                <span style={{ fontSize: 12.5, color: WARM.stone, fontVariantNumeric: "tabular-nums" }}>
                  {view.answeredCount} / {view.totalCompeting}
                </span>
              ) : null}
            </div>
            <div style={{ height: 8, borderRadius: 999, background: WARM.border, overflow: "hidden" }}>
              <div
                style={{
                  width: `${view.totalCompeting > 0 ? Math.min(100, (view.answeredCount / view.totalCompeting) * 100) : 0}%`,
                  height: "100%",
                  background: WARM.sage,
                  transition: "width 260ms ease",
                }}
              />
            </div>
            {isTeams ? (
              <div style={{ display: "grid", gap: 7 }}>
                {view.teams.length === 0 ? (
                  <div style={{ fontSize: 13, color: WARM.stone }}>No squads yet.</div>
                ) : null}
                {view.teams.map((team) => {
                  const submission = (view.moderatorSubmissions ?? []).find(
                    (entry) => entry.teamId === team.id,
                  );
                  const locked = view.answeredTeamIds.includes(team.id) || team.lockedIn;
                  const memberNames = team.memberIds
                    .map((id) => participants.find((p) => p.id === id)?.nickname)
                    .filter((name): name is string => Boolean(name));
                  return (
                    <div
                      key={team.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        padding: "8px 10px",
                        borderRadius: 14,
                        minWidth: 0,
                        maxWidth: "100%",
                        overflow: "hidden",
                        boxSizing: "border-box",
                        background: locked ? WARM.sageSoft : WARM.cream,
                        border: `1px solid ${locked ? "#BFE1D5" : WARM.border}`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: team.colorHex,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                          {team.name}
                          <span style={{ color: WARM.stone, fontWeight: 600, fontSize: 12 }}>
                            {" "}
                            ·{" "}
                            {memberNames.length > 0
                              ? memberNames.join(", ")
                              : `${team.memberCount} players`}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: WARM.stone,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {submission
                            ? `${submission.answerDisplay} · locked by ${submission.nickname}`
                            : locked
                              ? "Locked in"
                              : "Thinking…"}
                        </div>
                      </div>
                      {submission ? (
                        submission.isCorrect ? (
                          <Pill tone="sage" style={{ padding: "2px 7px", fontSize: 10.5 }}>
                            <Check size={11} /> Correct
                          </Pill>
                        ) : (
                          <Pill tone="danger" style={{ padding: "2px 7px", fontSize: 10.5 }}>
                            <X size={11} /> Wrong
                          </Pill>
                        )
                      ) : locked ? (
                        <Check size={17} color={WARM.sage} />
                      ) : (
                        <span
                          className="trivia-pulse"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            background: WARM.ochre,
                            display: "inline-block",
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ display: "grid", gap: 7 }}>
                {competing.length === 0 ? (
                  <div style={{ fontSize: 13, color: WARM.stone }}>No competing players yet.</div>
                ) : null}
                {competing.map((participant) => {
                  const submission = moderatorSubmissionById.get(participant.id);
                  const answered = answeredSet.has(participant.id);
                  return (
                    <div
                      key={participant.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        padding: "8px 10px",
                        borderRadius: 14,
                        minWidth: 0,
                        maxWidth: "100%",
                        overflow: "hidden",
                        boxSizing: "border-box",
                        background: answered ? WARM.sageSoft : WARM.cream,
                        border: `1px solid ${answered ? "#BFE1D5" : WARM.border}`,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          flexShrink: 0,
                          opacity: participant.connected ? 1 : 0.55,
                        }}
                      >
                        <AvatarBadge
                          colorId={participant.avatarColor}
                          iconId={participant.avatarIcon}
                          size={30}
                        />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                          {participant.nickname}
                          {!participant.connected ? (
                            <span style={{ color: WARM.rust, fontWeight: 700 }}> · away</span>
                          ) : null}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: WARM.stone,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {submission
                            ? submission.answerDisplay
                            : answered
                              ? "Locked in"
                              : "Thinking…"}
                        </div>
                      </div>
                      {submission ? (
                        submission.isCorrect ? (
                          <Pill tone="sage" style={{ padding: "2px 7px", fontSize: 10.5 }}>
                            <Check size={11} /> Correct
                          </Pill>
                        ) : (
                          <Pill tone="danger" style={{ padding: "2px 7px", fontSize: 10.5 }}>
                            <X size={11} /> Wrong
                          </Pill>
                        )
                      ) : answered ? (
                        <Check size={17} color={WARM.sage} />
                      ) : (
                        <span
                          className="trivia-pulse"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            background: WARM.ochre,
                            display: "inline-block",
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {view.paused ? (
              <div style={{ fontSize: 12.5, color: "#8A6213", fontWeight: 700 }}>
                Paused — players cannot lock in until you resume.
              </div>
            ) : null}
          </SectionCard>
        </div>
      ) : null}

      {/* Reveal */}
      {view.phase === "reveal" && question ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 12, minWidth: 0 }}>
          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, alignContent: "start", minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Pill tone="sage">
                <Sparkles size={12} /> Reveal
              </Pill>
              {question.subcategory ? <Pill tone="accent">{question.subcategory}</Pill> : null}
              {question.category &&
              question.category.trim().toLowerCase() !==
                (question.subcategory ?? "").trim().toLowerCase() ? (
                <Pill tone="neutral">{question.category}</Pill>
              ) : null}
            </div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700, lineHeight: 1.3, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {question.prompt}
            </div>
            {answerKey ? (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  background: WARM.sageSoft,
                  border: "1.5px solid #BFE1D5",
                  color: WARM.sage,
                  fontWeight: 900,
                  fontSize: 15.5,
                  minWidth: 0,
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                Correct: {answerKey}
              </div>
            ) : null}
            {question.explanation ? (
              <div style={{ fontSize: 13.5, color: WARM.stone, lineHeight: 1.5, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {question.explanation}
              </div>
            ) : null}
            {distributionRows(view).length > 0 ? (
              <div style={{ display: "grid", gap: 8 }}>
                {(() => {
                  const rows = distributionRows(view);
                  const maxCount = Math.max(1, ...rows.map((row) => row.count));
                  return rows.map((row) => (
                    <div key={row.label} style={{ display: "grid", gap: 4 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: row.correct ? WARM.sage : WARM.stone,
                        }}
                      >
                        <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{row.label}</span>
                        <span style={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{row.count}</span>
                      </div>
                      <div style={{ height: 9, borderRadius: 999, background: WARM.border, overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${(row.count / maxCount) * 100}%`,
                            height: "100%",
                            background: row.color,
                            opacity: row.correct ? 1 : 0.6,
                            transition: "width 420ms ease",
                          }}
                        />
                      </div>
                    </div>
                  ));
                })()}
              </div>
            ) : null}
          </SectionCard>

          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 9, alignContent: "start", minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 800, fontSize: 14.5 }}>
                {isTeams ? "Team results" : "Round results"}
              </span>
              <span style={{ fontSize: 12, color: WARM.stone, minWidth: 0, overflowWrap: "anywhere" }}>
                Tap Mark correct / Mark wrong to override
              </span>
            </div>
            {isTeams
              ? (view.reveal?.teamResults ?? []).map((teamResult) => (
                  <div
                    key={teamResult.teamId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      padding: "9px 10px",
                      borderRadius: 14,
                      minWidth: 0,
                      maxWidth: "100%",
                      overflow: "hidden",
                      boxSizing: "border-box",
                      background: teamResult.isCorrect ? WARM.sageSoft : WARM.cream,
                      border: `2px solid ${
                        teamResult.isCorrect ? "#BFE1D5" : WARM.border
                      }`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 10,
                        background: teamResult.colorHex,
                        color: "#FFFFFF",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Users size={16} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontWeight: 800, fontSize: 13.5 }}>
                          {teamResult.teamName}
                        </span>
                        {teamResult.streak >= 2 ? (
                          <Pill tone="ochre" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                            <Flame size={10} /> {teamResult.streak}
                          </Pill>
                        ) : null}
                        {teamResult.overridden ? (
                          <Pill tone="cobalt" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                            Adjusted
                          </Pill>
                        ) : null}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: WARM.stone,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {teamResult.answered ? teamResult.answerDisplay : "No answer"}
                        {teamResult.submitterNickname
                          ? ` · locked by ${teamResult.submitterNickname}`
                          : ""}
                      </div>
                    </div>
                    {teamResult.isCorrect ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-end",
                          flexShrink: 0,
                          lineHeight: 1.1,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 900,
                            fontSize: 13.5,
                            color: WARM.sage,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          +{teamResult.pointsAwarded}
                        </span>
                        {teamResult.streakBonus > 0 ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 2,
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: "#8A6213",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            <Flame size={11} aria-hidden="true" />+{teamResult.streakBonus}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="trivia-touch-btn"
                      aria-label={`Mark ${teamResult.teamName} ${
                        teamResult.isCorrect ? "wrong" : "correct"
                      }`}
                      onClick={() =>
                        dispatch({
                          type: "gm_override_answer",
                          teamId: teamResult.teamId,
                          ...(teamResult.submitterParticipantId
                            ? { participantId: teamResult.submitterParticipantId }
                            : {}),
                          isCorrect: !teamResult.isCorrect,
                          expectedQuestionIndex: view.questionIndex,
                        })
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        minHeight: 40,
                        padding: "6px 10px",
                        borderRadius: 12,
                        border: `1.5px solid ${
                          teamResult.isCorrect ? WARM.borderStrong : "#BFE1D5"
                        }`,
                        background: WARM.card,
                        color: teamResult.isCorrect ? WARM.rust : WARM.sage,
                        fontWeight: 800,
                        fontSize: 12,
                        fontFamily: FONT_BODY,
                        flexShrink: 0,
                      }}
                    >
                      {teamResult.isCorrect ? <X size={14} /> : <Check size={14} />}
                      {teamResult.isCorrect ? "Mark wrong" : "Mark correct"}
                    </button>
                  </div>
                ))
              : (view.reveal?.playerResults ?? []).map((playerResult) => (
                  <div
                    key={playerResult.participantId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 9,
                      padding: "9px 10px",
                      borderRadius: 14,
                      minWidth: 0,
                      maxWidth: "100%",
                      overflow: "hidden",
                      boxSizing: "border-box",
                      background: playerResult.isCorrect ? WARM.sageSoft : WARM.cream,
                      border: `1px solid ${playerResult.isCorrect ? "#BFE1D5" : WARM.border}`,
                    }}
                  >
                    <AvatarBadge
                      colorId={playerResult.avatarColor}
                      iconId={playerResult.avatarIcon}
                      size={32}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <span style={{ fontWeight: 800, fontSize: 13.5 }}>
                          {playerResult.nickname}
                        </span>
                        {playerResult.streak >= 2 ? (
                          <Pill tone="ochre" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                            <Flame size={10} /> {playerResult.streak}
                          </Pill>
                        ) : null}
                        {playerResult.overridden ? (
                          <Pill tone="cobalt" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                            Adjusted
                          </Pill>
                        ) : null}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: WARM.stone,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {playerResult.answered ? playerResult.answerDisplay : "No answer"}
                      </div>
                    </div>
                    {playerResult.isCorrect ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-end",
                          flexShrink: 0,
                          lineHeight: 1.1,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 900,
                            fontSize: 13.5,
                            color: WARM.sage,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          +{playerResult.pointsAwarded}
                        </span>
                        {playerResult.streakBonus > 0 ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 2,
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: "#8A6213",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            <Flame size={11} aria-hidden="true" />+{playerResult.streakBonus}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      className="trivia-touch-btn"
                      aria-label={`Mark ${playerResult.nickname} ${
                        playerResult.isCorrect ? "wrong" : "correct"
                      }`}
                      onClick={() =>
                        dispatch({
                          type: "gm_override_answer",
                          participantId: playerResult.participantId,
                          isCorrect: !playerResult.isCorrect,
                          expectedQuestionIndex: view.questionIndex,
                        })
                      }
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        minHeight: 40,
                        padding: "6px 10px",
                        borderRadius: 12,
                        border: `1.5px solid ${
                          playerResult.isCorrect ? WARM.borderStrong : "#BFE1D5"
                        }`,
                        background: WARM.card,
                        color: playerResult.isCorrect ? WARM.rust : WARM.sage,
                        fontWeight: 800,
                        fontSize: 12,
                        fontFamily: FONT_BODY,
                        flexShrink: 0,
                      }}
                    >
                      {playerResult.isCorrect ? <X size={14} /> : <Check size={14} />}
                      {playerResult.isCorrect ? "Mark wrong" : "Mark correct"}
                    </button>
                  </div>
                ))}
            {(isTeams
              ? (view.reveal?.teamResults ?? []).length === 0
              : !view.reveal || view.reveal.playerResults.length === 0) ? (
              <div style={{ fontSize: 13, color: WARM.stone }}>
                {isTeams ? "No squads in this round." : "No competing players in this round."}
              </div>
            ) : null}
          </SectionCard>
        </div>
      ) : null}

      {/* Leaderboard */}
      {view.phase === "leaderboard" ? (
        <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Trophy size={20} color={WARM.ochre} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700 }}>
                {isTeams ? "Team Standings" : "Leaderboard"}
              </div>
              <div style={{ fontSize: 12.5, color: WARM.stone, overflowWrap: "anywhere" }}>
                <span style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word", display: "inline-block" }}>{leaderboard?.subtitle ?? "Live standings"}</span>
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 7, minWidth: 0 }}>
            {(leaderboard?.entries ?? []).map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 12px",
                  borderRadius: 14,
                  minWidth: 0,
                  maxWidth: "100%",
                  overflow: "hidden",
                  boxSizing: "border-box",
                  background: entry.rank === 1 && entry.score > 0 ? WARM.ochreSoft : WARM.cream,
                  border: `1px solid ${entry.rank === 1 && entry.score > 0 ? "#EFDCAE" : WARM.border}`,
                }}
              >
                <span style={{ width: 24, flexShrink: 0, fontWeight: 900, color: WARM.stone }}>{entry.rank}</span>
                {isTeams ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      background: entry.teamColor ?? WARM.terracotta,
                      color: "#FFFFFF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Users size={16} />
                  </span>
                ) : entry.avatarColor && entry.avatarIcon ? (
                  <AvatarBadge colorId={entry.avatarColor} iconId={entry.avatarIcon} size={32} />
                ) : null}
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", fontWeight: 800, fontSize: 14 }}>
                  {entry.label}
                  {isTeams && entry.memberIds ? (
                    <span style={{ color: WARM.stone, fontWeight: 600, fontSize: 12 }}>
                      {" "}· {entry.memberIds.length}{" "}
                      {entry.memberIds.length === 1 ? "player" : "players"}
                    </span>
                  ) : null}
                </span>
                {entry.streak && entry.streak >= 2 ? (
                  <Pill tone="ochre" style={{ padding: "2px 7px", fontSize: 11, flexShrink: 0 }}>
                    <Flame size={11} /> {entry.streak}
                  </Pill>
                ) : null}
                {entry.delta > 0 ? (
                  <span style={{ fontSize: 12, fontWeight: 800, color: WARM.sage, flexShrink: 0 }}>
                    +{entry.delta}
                  </span>
                ) : null}
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: 16,
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 56,
                    flexShrink: 0,
                    textAlign: "right",
                  }}
                >
                  {entry.score}
                </span>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}

      {/* Podium */}
      {view.phase === "podium" ? (
        <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 42,
                height: 42,
                borderRadius: "50%",
                background: WARM.ochre,
                color: "var(--g-on-ochre, #ffffff)",
              }}
            >
              <Crown size={22} />
            </span>
            <div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 700 }}>
                Final Results
              </div>
              <div style={{ fontSize: 13, color: WARM.stone }}>
                {view.podium?.summary ?? "Game complete."}
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 7, minWidth: 0 }}>
            {(leaderboard?.entries ?? []).map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 14,
                  minWidth: 0,
                  maxWidth: "100%",
                  overflow: "hidden",
                  boxSizing: "border-box",
                  background: entry.rank === 1 && entry.score > 0 ? WARM.ochreSoft : WARM.cream,
                  border: `1px solid ${entry.rank === 1 && entry.score > 0 ? "#EFDCAE" : WARM.border}`,
                }}
              >
                <span style={{ width: 24, flexShrink: 0, fontWeight: 900, color: WARM.stone }}>{entry.rank}</span>
                {isTeams ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      background: entry.teamColor ?? WARM.terracotta,
                      color: "#FFFFFF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Users size={16} />
                  </span>
                ) : entry.avatarColor && entry.avatarIcon ? (
                  <AvatarBadge colorId={entry.avatarColor} iconId={entry.avatarIcon} size={32} />
                ) : null}
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", fontWeight: 800, fontSize: 14 }}>{entry.label}</span>
                <span style={{ fontWeight: 900, fontSize: 16, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                  {entry.score} pts
                </span>
              </div>
            ))}
          </div>

          {(view.podium?.highlights ?? []).length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 8, minWidth: 0 }}>
              {(view.podium?.highlights ?? []).map((highlight) => (
                <div
                  key={highlight.label}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 14,
                    minWidth: 0,
                    overflow: "hidden",
                    boxSizing: "border-box",
                    background: WARM.cream,
                    border: `1px solid ${WARM.border}`,
                  }}
                >
                  <div style={{ fontSize: 11.5, color: WARM.stone, fontWeight: 700, overflowWrap: "anywhere" }}>
                    {highlight.label}
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, overflowWrap: "anywhere" }}>{highlight.value}</div>
                </div>
              ))}
            </div>
          ) : null}

          {onOpenLeaderboard ? (
            <ThumbButton variant="secondary" onClick={onOpenLeaderboard}>
              <Trophy size={16} /> Session Standings
            </ThumbButton>
          ) : null}
        </SectionCard>
      ) : null}
    </div>
  );
}
