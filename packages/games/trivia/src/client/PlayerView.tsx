import type { GameViewProps } from "@raucous/game-sdk";
import {
  Brain,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Lock,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Timer,
  Trophy,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type {
  TriviaAction,
  TriviaMySubmissionView,
  TriviaPlayerResult,
  TriviaProjectedQuestion,
  TriviaTeamResult,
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

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function submissionDisplay(
  question: TriviaProjectedQuestion,
  submission: TriviaMySubmissionView,
): string {
  if (question.type === "multiple_choice") {
    const option = submission.optionIndex !== undefined ? question.options?.[submission.optionIndex] : undefined;
    return option ?? "—";
  }
  if (question.type === "true_false") {
    if (typeof submission.boolValue !== "boolean") return "—";
    return submission.boolValue ? "True" : "False";
  }
  return submission.textAnswer?.trim() || "—";
}

function correctAnswerLabel(question: TriviaProjectedQuestion): string {
  if (question.type === "multiple_choice") {
    const option =
      question.correctIndex !== undefined ? question.options?.[question.correctIndex] : undefined;
    return option ?? "—";
  }
  if (question.type === "true_false") {
    return question.correctBool ? "True" : "False";
  }
  const accepted = question.acceptedAnswers ?? [];
  if (accepted.length === 0) return "—";
  return accepted.slice(0, 3).join(" / ");
}

function difficultyTone(difficulty: TriviaProjectedQuestion["difficulty"]) {
  if (difficulty === "easy") return "sage" as const;
  if (difficulty === "hard") return "plum" as const;
  return "ochre" as const;
}

/* -------------------------------------------------------------------------- */
/* Answer widgets                                                             */
/* -------------------------------------------------------------------------- */

function ChoicesInput({
  question,
  disabled,
  onSubmit,
}: {
  question: TriviaProjectedQuestion;
  disabled: boolean;
  onSubmit: (action: TriviaAction) => void;
}) {
  if (question.type === "multiple_choice") {
    return (
      <div style={{ display: "grid", gap: 10 }}>
        {(question.options ?? []).map((option, index) => {
          const palette = answerPalette(index);
          return (
            <button
              key={`${question.id}-${index}`}
              type="button"
              className="trivia-touch-btn trivia-fade-up"
              disabled={disabled}
              onClick={() => onSubmit({ type: "submit_answer", optionIndex: index })}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                width: "100%",
                maxWidth: "100%",
                minWidth: 0,
                boxSizing: "border-box",
                minHeight: 60,
                padding: "12px 14px",
                borderRadius: 16,
                border: `1.5px solid ${WARM.border}`,
                background: WARM.card,
                boxShadow: "0 3px 0 rgba(31,26,23,0.08)",
                textAlign: "left",
                fontFamily: FONT_BODY,
                animationDelay: `${index * 35}ms`,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 36,
                  height: 36,
                  minWidth: 36,
                  borderRadius: 12,
                  background: palette.bg,
                  color: palette.fg,
                  fontWeight: 900,
                  fontSize: 16,
                }}
              >
                {palette.key}
              </span>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 16.5,
                  fontWeight: 700,
                  color: WARM.espresso,
                  lineHeight: 1.25,
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                {option}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (question.type === "true_false") {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <button
          type="button"
          className="trivia-touch-btn"
          disabled={disabled}
          onClick={() => onSubmit({ type: "submit_answer", boolValue: true })}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            minHeight: 88,
            borderRadius: 18,
            border: "1px solid transparent",
            background: WARM.sage,
            color: "#FFFFFF",
            fontFamily: FONT_BODY,
            fontWeight: 900,
            fontSize: 20,
            boxShadow: "0 5px 0 rgba(20, 74, 54, 0.55)",
          }}
        >
          <Check size={26} strokeWidth={3} />
          True
        </button>
        <button
          type="button"
          className="trivia-touch-btn"
          disabled={disabled}
          onClick={() => onSubmit({ type: "submit_answer", boolValue: false })}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            minHeight: 88,
            borderRadius: 18,
            border: "1px solid transparent",
            background: WARM.terracotta,
            color: "#FFFFFF",
            fontFamily: FONT_BODY,
            fontWeight: 900,
            fontSize: 20,
            boxShadow: "0 5px 0 rgba(181, 68, 42, 0.55)",
          }}
        >
          <X size={26} strokeWidth={3} />
          False
        </button>
      </div>
    );
  }

  return <OpenTextInput questionId={question.id} disabled={disabled} onSubmit={onSubmit} />;
}

function OpenTextInput({
  questionId,
  disabled,
  onSubmit,
}: {
  questionId: string;
  disabled: boolean;
  onSubmit: (action: TriviaAction) => void;
}) {
  const [value, setValue] = useState("");

  useEffect(() => {
    setValue("");
  }, [questionId]);

  const trimmed = value.trim();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed || disabled) return;
        onSubmit({ type: "submit_answer", textAnswer: trimmed });
      }}
      style={{ display: "grid", gap: 10 }}
    >
      <input
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Type your answer…"
        maxLength={200}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={disabled}
        aria-label="Your answer"
        style={{
          width: "100%",
          boxSizing: "border-box",
          minHeight: 54,
          padding: "12px 16px",
          borderRadius: 16,
          border: `1.5px solid ${WARM.borderStrong}`,
          background: WARM.card,
          color: WARM.espresso,
          fontFamily: FONT_BODY,
          fontSize: 17,
          fontWeight: 700,
          outline: "none",
        }}
      />
      <ThumbButton
        type="submit"
        variant="primary"
        fullWidth
        disabled={disabled || trimmed.length === 0}
        style={{ minHeight: 54, fontSize: 16 }}
      >
        <Lock size={17} /> Lock In Answer
      </ThumbButton>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal widgets                                                             */
/* -------------------------------------------------------------------------- */

function DistributionBars({ view }: { view: TriviaView }) {
  const question = view.currentQuestion;
  const reveal = view.reveal;
  if (!question || !reveal) return null;

  const countUnit = (count: number) =>
    view.config.mode === "teams"
      ? count === 1
        ? "squad"
        : "squads"
      : count === 1
        ? "pick"
        : "picks";

  if (question.type === "multiple_choice" && reveal.optionCounts) {
    const options = question.options ?? [];
    const counts = reveal.optionCounts;
    const maxCount = Math.max(1, ...counts);
    return (
      <div style={{ display: "grid", gap: 8 }}>
        {options.map((option, index) => {
          const count = counts[index] ?? 0;
          const isCorrect = index === question.correctIndex;
          const palette = answerPalette(index);
          return (
            <div key={`dist-${index}`} style={{ display: "grid", gap: 4 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  color: isCorrect ? WARM.sage : WARM.stone,
                }}
              >
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  {palette.key}. {option}
                </span>
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {count} {countUnit(count)}
                </span>
              </div>
              <div
                style={{
                  height: 10,
                  borderRadius: 999,
                  background: WARM.border,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${(count / maxCount) * 100}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: isCorrect ? WARM.sage : palette.bg,
                    opacity: isCorrect ? 1 : 0.65,
                    transition: "width 500ms cubic-bezier(.2,.8,.2,1)",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (question.type === "true_false") {
    const trueCount = reveal.trueCount ?? 0;
    const falseCount = reveal.falseCount ?? 0;
    const maxCount = Math.max(1, trueCount, falseCount);
    return (
      <div style={{ display: "grid", gap: 8 }}>
        {(
          [
            { label: "True", count: trueCount, correct: question.correctBool === true, color: WARM.sage },
            { label: "False", count: falseCount, correct: question.correctBool === false, color: WARM.terracotta },
          ]
        ).map((row) => (
          <div key={row.label} style={{ display: "grid", gap: 4 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 13,
                fontWeight: 700,
                color: row.correct ? WARM.sage : WARM.stone,
              }}
            >
              <span>{row.label}</span>
              <span style={{ fontVariantNumeric: "tabular-nums" }}>
                {row.count} {countUnit(row.count)}
              </span>
            </div>
            <div style={{ height: 10, borderRadius: 999, background: WARM.border, overflow: "hidden" }}>
              <div
                style={{
                  width: `${(row.count / maxCount) * 100}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: row.correct ? WARM.sage : WARM.terracotta,
                  opacity: row.correct ? 1 : 0.6,
                  transition: "width 500ms cubic-bezier(.2,.8,.2,1)",
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return null;
}

function RevealAnswerCard({ question }: { question: TriviaProjectedQuestion }) {
  const showCategoryTag =
    question.category !== undefined &&
    question.category.trim().toLowerCase() !== (question.subcategory ?? "").trim().toLowerCase();
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 10 }}>
      {question.subcategory || showCategoryTag ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {question.subcategory ? <Pill tone="accent">{question.subcategory}</Pill> : null}
          {showCategoryTag && question.category ? (
            <Pill tone="neutral">{question.category}</Pill>
          ) : null}
        </div>
      ) : null}
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 19, fontWeight: 700, lineHeight: 1.3, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
        {question.prompt}
      </div>

      {question.type === "multiple_choice" ? (
        <div style={{ display: "grid", gap: 7 }}>
          {(question.options ?? []).map((option, index) => {
            const isCorrect = index === question.correctIndex;
            const palette = answerPalette(index);
            return (
              <div
                key={`reveal-${index}`}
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
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    fontWeight: 700,
                    fontSize: 15,
                    color: isCorrect ? WARM.espresso : WARM.stone,
                  }}
                >
                  {option}
                </span>
                {isCorrect ? <Check size={18} color={WARM.sage} strokeWidth={3} style={{ flexShrink: 0 }} /> : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {question.type === "true_false" ? (
        <div style={{ display: "flex", gap: 10 }}>
          {(
            [
              { label: "True", active: question.correctBool === true, color: WARM.sage, textColor: WARM.sage, soft: WARM.sageSoft },
              { label: "False", active: question.correctBool === false, color: WARM.terracotta, textColor: WARM.rust, soft: WARM.terracottaSoft },
            ]
          ).map((option) => (
            <div
              key={option.label}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "12px 10px",
                borderRadius: 14,
                border: `1.5px solid ${option.active ? option.color : WARM.border}`,
                background: option.active ? option.soft : WARM.cream,
                color: option.active ? option.textColor : WARM.stone,
                fontWeight: 900,
                fontSize: 16,
              }}
            >
              {option.active ? <Check size={18} strokeWidth={3} /> : null}
              <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{option.label}</span>
            </div>
          ))}
        </div>
      ) : null}

      {question.type === "open_text" ? (
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 14,
            background: WARM.sageSoft,
            border: "1px solid #BFE1D5",
            color: WARM.sage,
            fontWeight: 800,
            fontSize: 15,
            minWidth: 0,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          Accepted: {correctAnswerLabel(question)}
        </div>
      ) : null}

      {question.explanation ? (
        <div
          style={{
            display: "flex",
            gap: 8,
            padding: "11px 13px",
            borderRadius: 14,
            background: WARM.ochreSoft,
            border: "1px solid #EFDCAE",
            color: "#7A5710",
            fontSize: 13.5,
            lineHeight: 1.45,
            fontWeight: 600,
          }}
        >
          <Sparkles size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{question.explanation}</span>
        </div>
      ) : null}
    </div>
  );
}

function PlayerResultRow({
  result,
  canOverride,
  onOverride,
  index,
}: {
  result: TriviaPlayerResult;
  canOverride: boolean;
  onOverride: (participantId: string, isCorrect: boolean) => void;
  index: number;
}) {
  return (
    <div
      className="trivia-fade-up"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "9px 10px",
        borderRadius: 14,
        minWidth: 0,
        maxWidth: "100%",
        overflow: "hidden",
        boxSizing: "border-box",
        background: result.isCorrect ? WARM.sageSoft : WARM.cream,
        border: `1px solid ${result.isCorrect ? "#BFE1D5" : WARM.border}`,
        animationDelay: `${index * 40}ms`,
      }}
    >
      <AvatarBadge colorId={result.avatarColor} iconId={result.avatarIcon} size={32} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 800, fontSize: 14 }}>{result.nickname}</span>
          {result.streak >= 2 ? (
            <Pill tone="ochre" style={{ padding: "2px 7px", fontSize: 11 }}>
              <Flame size={11} /> {result.streak}
            </Pill>
          ) : null}
          {result.overridden ? (
            <Pill tone="cobalt" style={{ padding: "2px 7px", fontSize: 11 }}>
              GM adjusted
            </Pill>
          ) : null}
        </div>
        <div
          style={{
            fontSize: 12.5,
            color: WARM.stone,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {result.answered ? result.answerDisplay : "No answer"}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {result.isCorrect ? (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontWeight: 800,
              fontSize: 13.5,
              color: WARM.sage,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            +{result.pointsAwarded}
            {result.streakBonus > 0 ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  fontSize: 11,
                  color: "#8A6213",
                }}
              >
                <Flame size={13} aria-hidden="true" />
                {result.streakBonus}
              </span>
            ) : null}
          </span>
        ) : (
          <XCircle size={18} color={WARM.terracotta} />
        )}
        {canOverride ? (
          <button
            type="button"
            className="trivia-touch-btn"
            aria-label={`Mark ${result.nickname} ${result.isCorrect ? "wrong" : "correct"}`}
            onClick={() => onOverride(result.participantId, !result.isCorrect)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              border: `1.5px solid ${result.isCorrect ? WARM.borderStrong : "#BFE1D5"}`,
              background: WARM.card,
              color: result.isCorrect ? WARM.rust : WARM.sage,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {result.isCorrect ? <X size={17} /> : <Check size={17} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function TeamResultRow({
  result,
  isMyTeam,
  canOverride,
  onOverride,
  index,
}: {
  result: TriviaTeamResult;
  isMyTeam: boolean;
  canOverride: boolean;
  onOverride: (teamId: string, isCorrect: boolean) => void;
  index: number;
}) {
  return (
    <div
      className="trivia-fade-up"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 11px",
        borderRadius: 14,
        minWidth: 0,
        maxWidth: "100%",
        overflow: "hidden",
        boxSizing: "border-box",
        background: result.isCorrect ? WARM.sageSoft : WARM.cream,
        border: `${isMyTeam ? 2 : 1}px solid ${
          isMyTeam ? result.colorHex : result.isCorrect ? "#BFE1D5" : WARM.border
        }`,
        animationDelay: `${index * 40}ms`,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          background: result.colorHex,
          color: "#FFFFFF",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Users size={17} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 800, fontSize: 14 }}>{result.teamName}</span>
          {isMyTeam ? (
            <Pill tone="accent" style={{ padding: "2px 7px", fontSize: 10.5 }}>
              Your squad
            </Pill>
          ) : null}
          {result.streak >= 2 ? (
            <Pill tone="ochre" style={{ padding: "2px 7px", fontSize: 11 }}>
              <Flame size={11} /> {result.streak}
            </Pill>
          ) : null}
          {result.overridden ? (
            <Pill tone="cobalt" style={{ padding: "2px 7px", fontSize: 11 }}>
              GM adjusted
            </Pill>
          ) : null}
        </div>
        <div
          style={{
            fontSize: 12.5,
            color: WARM.stone,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {result.answered
            ? `${result.answerDisplay}${
                result.submitterNickname ? ` · via ${result.submitterNickname}` : ""
              }`
            : "No answer"}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        {result.isCorrect ? (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontWeight: 800,
              fontSize: 13.5,
              color: WARM.sage,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            +{result.pointsAwarded}
            {result.streakBonus > 0 ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 2,
                  fontSize: 11,
                  color: "#8A6213",
                }}
              >
                <Flame size={13} aria-hidden="true" />
                {result.streakBonus}
              </span>
            ) : null}
          </span>
        ) : (
          <XCircle size={18} color={WARM.terracotta} />
        )}
        {canOverride ? (
          <button
            type="button"
            className="trivia-touch-btn"
            aria-label={`Mark ${result.teamName} ${result.isCorrect ? "wrong" : "correct"}`}
            onClick={() => onOverride(result.teamId, !result.isCorrect)}
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              border: `1.5px solid ${result.isCorrect ? WARM.borderStrong : "#BFE1D5"}`,
              background: WARM.card,
              color: result.isCorrect ? WARM.rust : WARM.sage,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {result.isCorrect ? <X size={17} /> : <Check size={17} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PlayerView                                                                 */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  self,
  timers,
  leaderboard,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<TriviaView, TriviaAction>) {
  const timer = findQuestionTimer(timers);
  const isQuestionLive = view.phase === "question" && !view.paused;
  const now = useServerNow(serverNow, isQuestionLive);
  const remainingMs = remainingMsFor(timer, now);
  const durationMs = timer?.durationMs ?? view.config.timePerQuestionSec * 1000;

  // Double-tap guard: block CTA/answer clicks for 350ms after the phase or
  // question transitions (never on initial mount), and prevent a second
  // gm_next for the same phase key.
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

  const selfParticipantId = self.kind === "participant" ? self.participantId : null;
  const isTeams = view.config.mode === "teams";
  const myTeam = isTeams
    ? view.teams.find((team) => team.id === view.myTeamId) ??
      view.teams.find((team) => selfParticipantId !== null && team.memberIds.includes(selfParticipantId))
    : undefined;
  const myTeamId = view.myTeamId ?? myTeam?.id ?? null;
  const myEntry = leaderboard?.entries.find((entry) =>
    isTeams
      ? myTeamId
        ? entry.id === myTeamId
        : Boolean(selfParticipantId && entry.memberIds?.includes(selfParticipantId))
      : entry.id === selfParticipantId,
  );

  const question = view.currentQuestion;
  const urgent = view.phase === "question" && !view.paused && remainingMs <= 5000;

  const teamStrip = isTeams ? (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        borderRadius: 16,
        background: WARM.card,
        border: `1.5px solid ${myTeam ? myTeam.colorHex : WARM.border}`,
        borderLeft: `6px solid ${myTeam ? myTeam.colorHex : WARM.borderStrong}`,
        boxShadow: "0 6px 18px rgba(31,26,23,0.05)",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: myTeam ? myTeam.colorHex : WARM.stone,
          color: "#FFFFFF",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Users size={17} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: 0.5,
            color: WARM.stone,
          }}
        >
          Your Squad
        </div>
        <div
          style={{
            fontSize: 14.5,
            fontWeight: 800,
            color: WARM.espresso,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {myTeam ? myTeam.name : "Awaiting squad assignment"}
        </div>
      </div>
      {myTeam ? (
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 900,
              fontVariantNumeric: "tabular-nums",
              color: WARM.espresso,
            }}
          >
            {myTeam.score} pts
          </div>
          <div
            style={{
              display: "flex",
              gap: 6,
              justifyContent: "flex-end",
              alignItems: "center",
            }}
          >
            {myTeam.streak >= 2 ? (
              <Pill tone="ochre" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                <Flame size={10} /> {myTeam.streak}
              </Pill>
            ) : null}
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: WARM.stone,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              #{myTeam.rank}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  const header = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <Pill tone="accent">
          <Sparkles size={12} />
          {view.phase === "intro"
            ? "Get ready"
            : `Q ${Math.min(view.questionIndex + 1, view.totalQuestions)}/${view.totalQuestions}`}
        </Pill>
        {view.paused ? (
          <Pill tone="ochre">
            <Pause size={12} /> Paused
          </Pill>
        ) : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {myEntry && (myEntry.streak ?? 0) >= 2 ? (
          <Pill tone="ochre">
            <Flame size={12} /> {myEntry.streak} streak
          </Pill>
        ) : null}
        {myEntry ? (
          <Pill tone="neutral">
            <Trophy size={12} />
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{myEntry.score} pts</span>
          </Pill>
        ) : null}
      </div>
    </div>
  );

  /* ------------------------------- Intro -------------------------------- */
  if (view.phase === "intro") {
    return (
      <div
        className="trivia-scope"
        style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
      >
        <Keyframes />
        {header}
        {teamStrip}
        <SectionCard style={{ textAlign: "center", padding: "26px 18px" }}>
          <div
            className="trivia-pop"
            style={{
              width: 68,
              height: 68,
              margin: "0 auto 12px",
              borderRadius: 22,
              background: WARM.terracotta,
              color: "#FFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 6px 0 rgba(181,68,42,0.5)",
            }}
          >
            <Brain size={34} />
          </div>
          <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 25 }}>Trivia Night</h2>
          <p style={{ margin: "6px 0 0", color: WARM.stone, fontSize: 13.5, lineHeight: 1.45, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {view.selectedSubcategories.length > 0
              ? `${view.totalQuestions} questions across ${view.selectedSubcategories.length} ${view.selectedSubcategories.length === 1 ? "category" : "categories"}`
              : view.packTitles.length > 0
                ? view.packTitles.join(" · ")
                : "Mixed Trivia"}
          </p>
          {isTeams && view.teams.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 6,
                marginTop: 10,
              }}
            >
              {view.teams.map((team) => (
                <span
                  key={team.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 10px",
                    borderRadius: 999,
                    background: WARM.cream,
                    border: `1.5px solid ${
                      team.id === myTeamId ? team.colorHex : WARM.border
                    }`,
                    fontSize: 12.5,
                    fontWeight: 700,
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
                  {team.name}
                </span>
              ))}
            </div>
          ) : null}
          {view.selectedSubcategories.length > 0 ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 6,
                marginTop: 10,
              }}
            >
              {view.selectedSubcategories.map((subcategory) => (
                <Pill key={subcategory} tone="accent">
                  {subcategory}
                </Pill>
              ))}
            </div>
          ) : null}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 8,
              marginTop: 16,
              textAlign: "left",
            }}
          >
            {[
              { label: "Questions", value: `${view.totalQuestions}` },
              { label: "Timer", value: `${view.config.timePerQuestionSec}s each` },
              { label: "Scoring", value: view.config.scoringMode === "speed" ? "Speed bonus" : "Flat 1000" },
              { label: "Streaks", value: view.config.streakBonus ? "Bonus on" : "Off" },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  padding: "10px 12px",
                  borderRadius: 14,
                  background: WARM.cream,
                  border: `1px solid ${WARM.border}`,
                }}
              >
                <div style={{ fontSize: 11.5, color: WARM.stone, fontWeight: 700 }}>
                  {item.label}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 800 }}>{item.value}</div>
              </div>
            ))}
          </div>
          <p style={{ margin: "14px 0 0", fontSize: 13, color: WARM.stone, lineHeight: 1.45 }}>
            {isTeams
              ? "Huddle with your squad — one teammate locks in the shared answer before the clock runs out. Faster lock-ins and hot streaks earn bonus points!"
              : "Lock in your answer before the clock runs out. Faster answers and hot streaks earn bonus points!"}
          </p>
          {view.canActAsGm ? (
            <div style={{ marginTop: 16 }}>
              <ThumbButton
                variant="primary"
                fullWidth
                style={{ minHeight: 54, fontSize: 16 }}
                onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
              >
                <Play size={18} /> Start Game
              </ThumbButton>
            </div>
          ) : (
            <div
              className="trivia-pulse"
              style={{
                marginTop: 16,
                padding: "12px 14px",
                borderRadius: 14,
                background: WARM.cream,
                border: `1px solid ${WARM.border}`,
                fontSize: 13,
                fontWeight: 700,
                color: WARM.stone,
              }}
            >
              Waiting for the host to start…
            </div>
          )}
        </SectionCard>
      </div>
    );
  }

  /* ------------------------------ Question ------------------------------ */
  if (view.phase === "question") {
    const mySubmission = view.mySubmission;
    return (
      <div
        className="trivia-scope"
        style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
      >
        <Keyframes />
        {header}
        {teamStrip}

        <SectionCard style={{ padding: "12px 14px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800 }}>
              <Clock size={16} color={urgent ? WARM.terracotta : WARM.stone} />
              <span
                style={{
                  fontVariantNumeric: "tabular-nums",
                  textTransform: "none",
                  fontSize: 19,
                  color: urgent ? WARM.terracotta : WARM.espresso,
                }}
              >
                {view.paused ? "Paused" : `${formatSeconds(remainingMs)}s`}
              </span>
            </span>
            <span style={{ fontSize: 12.5, color: WARM.stone, fontWeight: 700 }}>
              {isTeams
                ? `${view.answeredCount} / ${view.totalCompeting} squads locked in`
                : `${view.answeredCount} / ${view.totalCompeting} locked in`}
            </span>
          </div>
          <TimerBar remainingMs={view.paused ? durationMs : remainingMs} durationMs={durationMs} />
        </SectionCard>

        {question ? (
          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, minWidth: 0, overflow: "hidden" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {question.subcategory ? <Pill tone="accent">{question.subcategory}</Pill> : null}
              {question.category &&
              question.category.trim().toLowerCase() !==
                (question.subcategory ?? "").trim().toLowerCase() ? (
                <Pill tone="neutral">{question.category}</Pill>
              ) : null}
              <Pill tone={difficultyTone(question.difficulty)}>{question.difficulty}</Pill>
              {question.pointsMultiplier > 1 ? (
                <Pill tone="plum">
                  <Zap size={11} /> {question.pointsMultiplier}× points
                </Pill>
              ) : null}
            </div>

            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: "clamp(20px, 5.4vw, 26px)",
                fontWeight: 700,
                lineHeight: 1.25,
                letterSpacing: -0.2,
                minWidth: 0,
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {question.prompt}
            </div>

            {view.paused ? (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: WARM.ochreSoft,
                  border: "1px solid #EFDCAE",
                  color: "#8A6213",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                The host paused the clock — answers will unlock when play resumes.
              </div>
            ) : null}

            {isTeams && !mySubmission && !view.paused ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 11px",
                  borderRadius: 12,
                  background: WARM.cobaltSoft,
                  border: "1px solid #C4D5EF",
                  color: WARM.cobalt,
                  fontSize: 12.5,
                  fontWeight: 700,
                }}
              >
                <Users size={15} style={{ flexShrink: 0 }} />
                One teammate locks in for the whole squad.
              </div>
            ) : null}

            {mySubmission ? (
              <div
                className="trivia-pop"
                style={{
                  display: "grid",
                  gap: 8,
                  padding: "16px",
                  borderRadius: 16,
                  background: WARM.sageSoft,
                  border: "1.5px solid #BFE1D5",
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                    color: WARM.sage,
                    fontWeight: 900,
                    fontSize: 17,
                  }}
                >
                  <CheckCircle2 size={20} /> {isTeams ? "Squad locked in!" : "Locked in!"}
                </div>
                {isTeams && mySubmission.submittedByNickname ? (
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: WARM.sage }}>
                    Locked in by {mySubmission.submittedByNickname}!
                  </div>
                ) : null}
                <div style={{ fontSize: 14.5, fontWeight: 700, color: WARM.espresso, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {submissionDisplay(question, mySubmission)}
                </div>
                <div style={{ fontSize: 12.5, color: WARM.stone }}>
                  {isTeams
                    ? "Waiting for the other squads…"
                    : "Waiting for the rest of the table…"}
                </div>
              </div>
            ) : view.isCompeting && !view.canAnswer && !view.paused ? (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 14,
                  background: WARM.cobaltSoft,
                  border: "1px solid #C4D5EF",
                  color: WARM.cobalt,
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                You moderated this question — you&apos;ll rejoin on the next question.
              </div>
            ) : (
              <ChoicesInput
                question={question}
                disabled={view.paused}
                onSubmit={(action) => {
                  if (isPhaseTransitionFresh()) return;
                  dispatch(
                    action.type === "submit_answer"
                      ? { ...action, expectedQuestionIndex: view.questionIndex }
                      : action,
                  );
                }}
              />
            )}
          </SectionCard>
        ) : null}

        {view.canActAsGm ? (
          <SectionCard style={{ padding: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <ThumbButton
                variant="secondary"
                onClick={() => dispatch({ type: "gm_pause_toggle" })}
                style={{ padding: "8px 6px", fontSize: 12.5, minHeight: 46 }}
              >
                {view.paused ? <Play size={15} /> : <Pause size={15} />}
                {view.paused ? "Resume" : "Pause"}
              </ThumbButton>
              <ThumbButton
                variant="primary"
                onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
                style={{ padding: "8px 6px", fontSize: 12.5, minHeight: 46 }}
              >
                <Zap size={15} /> Reveal Answer
              </ThumbButton>
              <ThumbButton
                variant="secondary"
                onClick={() =>
                  guardedGmAdvance({
                    type: "gm_skip_question",
                    expectedQuestionIndex: view.questionIndex,
                  })
                }
                style={{ padding: "8px 6px", fontSize: 12.5, minHeight: 46 }}
              >
                <SkipForward size={15} /> Skip
              </ThumbButton>
            </div>
            <div style={{ marginTop: 8, fontSize: 11.5, color: WARM.stone, textAlign: "center" }}>
              Playing GM controls — answers stay hidden on your phone.
            </div>
          </SectionCard>
        ) : null}
      </div>
    );
  }

  /* ------------------------------- Reveal ------------------------------- */
  if (view.phase === "reveal") {
    const result = view.myRoundResult;
    const reveal = view.reveal;
    const questionForReveal = view.currentQuestion;
    const hasMore = view.questionIndex + 1 < view.totalQuestions;
    return (
      <div
        className="trivia-scope"
        style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
      >
        <Keyframes />
        {header}
        {teamStrip}

        {result ? (
          <div
            className="trivia-pop"
            style={{
              padding: "16px",
              borderRadius: 20,
              border: `1.5px solid ${result.isCorrect ? "#BFE1D5" : "#EDC4BB"}`,
              background: result.isCorrect ? WARM.sageSoft : WARM.dangerSoft,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 6,
              minWidth: 0,
              maxWidth: "100%",
              boxSizing: "border-box",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: result.isCorrect ? WARM.sage : WARM.rust,
                fontWeight: 900,
                fontSize: 20,
                fontFamily: FONT_DISPLAY,
                minWidth: 0,
                flexWrap: "wrap",
              }}
            >
              {result.isCorrect ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
              {result.isCorrect
                ? "Correct!"
                : result.answered
                  ? "Not quite"
                  : reveal?.endedByTimeout
                    ? "Time's up!"
                    : "No answer locked"}
            </div>
            {result.isCorrect ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: 18,
                    color: WARM.sage,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  +{result.pointsAwarded} pts
                </span>
                {result.streak >= 2 ? (
                  <Pill tone="ochre">
                    <Flame size={12} /> {result.streak} in a row
                  </Pill>
                ) : null}
              </div>
            ) : (
              <div style={{ fontSize: 13.5, color: WARM.stone, fontWeight: 600, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {questionForReveal
                  ? `Correct answer: ${correctAnswerLabel(questionForReveal)}`
                  : "The answer is in!"}
              </div>
            )}
            <div style={{ fontSize: 12.5, color: WARM.stone, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              Total: {result.totalScore} pts · Rank #{result.rank}
            </div>
          </div>
        ) : null}

        {questionForReveal ? (
          <SectionCard>
            <RevealAnswerCard question={questionForReveal} />
          </SectionCard>
        ) : null}

        {view.canActAsGm ? (
          <div style={{ display: "grid", gap: 8 }}>
            <ThumbButton
              variant="primary"
              fullWidth
              style={{ minHeight: 52, fontSize: 15.5 }}
              onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
            >
              {hasMore ? "Next Question" : "See Final Podium"} <ChevronRight size={18} />
            </ThumbButton>
            {hasMore ? (
              <ThumbButton
                variant="secondary"
                fullWidth
                style={{ minHeight: 46, fontSize: 14 }}
                onClick={() =>
                  guardedGmAdvance({ type: "gm_show_leaderboard", expectedPhase: view.phase })
                }
              >
                <Trophy size={16} /> Show Leaderboard
              </ThumbButton>
            ) : null}
          </div>
        ) : (
          <div
            className="trivia-pulse"
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: WARM.card,
              border: `1px solid ${WARM.border}`,
              fontSize: 13,
              fontWeight: 700,
              color: WARM.stone,
              textAlign: "center",
            }}
          >
            Waiting for the host to continue…
          </div>
        )}

        {reveal ? (
          <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0, overflow: "hidden" }}>
            <div style={{ fontWeight: 800, fontSize: 14, color: WARM.espresso }}>
              {isTeams ? "How the squads answered" : "How the table answered"}
            </div>
            <DistributionBars view={view} />
            <div style={{ display: "grid", gap: 7 }}>
              {isTeams
                ? (reveal.teamResults ?? []).map((teamResult, index) => (
                    <TeamResultRow
                      key={teamResult.teamId}
                      result={teamResult}
                      isMyTeam={teamResult.teamId === myTeamId}
                      canOverride={view.canActAsGm}
                      onOverride={(teamId, isCorrect) =>
                        dispatch({
                          type: "gm_override_answer",
                          teamId,
                          isCorrect,
                          expectedQuestionIndex: view.questionIndex,
                        })
                      }
                      index={index}
                    />
                  ))
                : reveal.playerResults.map((playerResult, index) => (
                    <PlayerResultRow
                      key={playerResult.participantId}
                      result={playerResult}
                      canOverride={view.canActAsGm}
                      onOverride={(participantId, isCorrect) =>
                        dispatch({
                          type: "gm_override_answer",
                          participantId,
                          isCorrect,
                          expectedQuestionIndex: view.questionIndex,
                        })
                      }
                      index={index}
                    />
                  ))}
            </div>
          </SectionCard>
        ) : null}
      </div>
    );
  }

  /* ---------------------------- Leaderboard ----------------------------- */
  if (view.phase === "leaderboard") {
    const entries = leaderboard?.entries ?? [];
    return (
      <div
        className="trivia-scope"
        style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
      >
        <Keyframes />
        {header}
        {teamStrip}
        <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Trophy size={20} color={WARM.ochre} />
            <div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700 }}>
                {isTeams ? "Team Standings" : "Leaderboard"}
              </div>
              <div style={{ fontSize: 12.5, color: WARM.stone }}>
                <span style={{ minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word", display: "inline-block" }}>{leaderboard?.subtitle ?? "Live standings"}</span>
              </div>
            </div>
          </div>
          {entries.length === 0 ? (
            <div style={{ fontSize: 13.5, color: WARM.stone }}>Scores are warming up…</div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {entries.map((entry, index) => {
                const isSelf = isTeams
                  ? entry.id === myTeamId ||
                    Boolean(selfParticipantId && entry.memberIds?.includes(selfParticipantId))
                  : entry.id === selfParticipantId;
                const isGold = entry.rank === 1 && entry.score > 0;
                const rankColor =
                  isGold ? WARM.ochre : entry.rank === 2 ? WARM.stone : entry.rank === 3 ? WARM.rust : WARM.cardAlt;
                const rankTextColor = isGold
                  ? "var(--g-on-ochre, #ffffff)"
                  : entry.rank === 2 || entry.rank === 3
                    ? "#FFFFFF"
                    : WARM.espresso;
                return (
                  <div
                    key={entry.id}
                    className="trivia-slide-in"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 16,
                      minWidth: 0,
                      maxWidth: "100%",
                      boxSizing: "border-box",
                      border: `1.5px solid ${isSelf ? WARM.terracotta : WARM.border}`,
                      background: isSelf ? WARM.terracottaSoft : WARM.cream,
                      animationDelay: `${index * 50}ms`,
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 10,
                        background: rankColor,
                        color: rankTextColor,
                        ...(rankColor === WARM.cardAlt ? { border: `1px solid ${WARM.borderStrong}` } : {}),
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 900,
                        fontSize: 13,
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {entry.rank}
                    </span>
                    {isTeams ? (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 11,
                          background: entry.teamColor ?? WARM.terracotta,
                          color: "#FFFFFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Users size={17} />
                      </span>
                    ) : entry.avatarColor && entry.avatarIcon ? (
                      <AvatarBadge colorId={entry.avatarColor} iconId={entry.avatarIcon} size={34} />
                    ) : null}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 14.5, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                        {entry.label}
                        {isSelf ? (
                          <span style={{ color: WARM.rust, fontSize: 12 }}>
                            {" "}· {isTeams ? "your squad" : "you"}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        {entry.streak && entry.streak >= 2 ? (
                          <Pill tone="ochre" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                            <Flame size={10} /> {entry.streak}
                          </Pill>
                        ) : null}
                        {entry.delta > 0 ? (
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 800,
                              color: WARM.sage,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            +{entry.delta} this round
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span
                      style={{
                        fontWeight: 900,
                        fontSize: 17,
                        fontVariantNumeric: "tabular-nums",
                        color: WARM.espresso,
                      }}
                    >
                      {entry.score}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {view.canActAsGm ? (
          <ThumbButton
            variant="primary"
            fullWidth
            style={{ minHeight: 52, fontSize: 15.5 }}
            onClick={() => guardedGmAdvance({ type: "gm_next", expectedPhase: view.phase })}
          >
            Next Question <ChevronRight size={18} />
          </ThumbButton>
        ) : (
          <div
            className="trivia-pulse"
            style={{
              padding: "12px 14px",
              borderRadius: 14,
              background: WARM.card,
              border: `1px solid ${WARM.border}`,
              fontSize: 13,
              fontWeight: 700,
              color: WARM.stone,
              textAlign: "center",
            }}
          >
            Next question coming up…
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------- Podium ------------------------------- */
  const entries = leaderboard?.entries ?? [];
  const topThree = isTeams ? entries : entries.slice(0, 3);
  return (
    <div
      className="trivia-scope"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", minWidth: 0, gap: 12, fontFamily: FONT_BODY, color: WARM.espresso }}
    >
      <Keyframes />
      {header}
      {teamStrip}
      <SectionCard style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, textAlign: "center", minWidth: 0, overflow: "hidden" }}>
        <div
          className="trivia-pop"
          style={{
            width: 66,
            height: 66,
            margin: "0 auto",
            borderRadius: "50%",
            background: WARM.ochre,
            color: "var(--g-on-ochre, #ffffff)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 6px 0 rgba(160, 112, 20, 0.5)",
          }}
        >
          <Crown size={34} />
        </div>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 24, overflowWrap: "anywhere", wordBreak: "break-word" }}>That's a wrap!</h2>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: WARM.stone, lineHeight: 1.45, overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {view.podium?.summary ?? "Trivia night complete."}
          </p>
        </div>

        {topThree.length > 0 ? (
          <div style={{ display: "grid", gap: 8, textAlign: "left" }}>
            {topThree.map((entry, index) => {
              const isMySquad =
                isTeams &&
                (entry.id === myTeamId ||
                  Boolean(selfParticipantId && entry.memberIds?.includes(selfParticipantId)));
              const isChampion = entry.rank === 1 && entry.score > 0;
              return (
                <div
                  key={entry.id}
                  className="trivia-pop"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 14px",
                    borderRadius: 16,
                    minWidth: 0,
                    maxWidth: "100%",
                    boxSizing: "border-box",
                    border: `${isMySquad ? 2 : 1.5}px solid ${
                      isMySquad
                        ? entry.teamColor ?? WARM.terracotta
                        : isChampion
                          ? WARM.ochre
                          : WARM.border
                    }`,
                    background: isChampion ? WARM.ochreSoft : WARM.cream,
                    animationDelay: `${index * 90}ms`,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 900,
                      fontSize: 17,
                      width: 26,
                      color: isChampion ? "#8A6213" : WARM.stone,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {entry.rank}
                  </span>
                  {isTeams ? (
                    <span
                      aria-hidden="true"
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: entry.teamColor ?? WARM.terracotta,
                        color: "#FFFFFF",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Users size={19} />
                    </span>
                  ) : entry.avatarColor && entry.avatarIcon ? (
                    <AvatarBadge colorId={entry.avatarColor} iconId={entry.avatarIcon} size={38} />
                  ) : null}
                  <span style={{ flex: 1, minWidth: 0, fontWeight: 800, fontSize: 15.5, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                    {entry.label}
                    {isMySquad ? (
                      <span style={{ color: WARM.rust, fontSize: 12 }}> · your squad</span>
                    ) : null}
                  </span>
                  <span
                    style={{
                      fontWeight: 900,
                      fontSize: 17,
                      fontVariantNumeric: "tabular-nums",
                      flexShrink: 0,
                    }}
                  >
                    {entry.score} pts
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}

        {(view.podium?.highlights ?? []).length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
              gap: 8,
              textAlign: "left",
              minWidth: 0,
            }}
          >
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
                <div style={{ fontSize: 11.5, color: WARM.stone, fontWeight: 700, overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {highlight.label}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 800, overflowWrap: "anywhere", wordBreak: "break-word" }}>{highlight.value}</div>
              </div>
            ))}
          </div>
        ) : null}

        {onOpenLeaderboard ? (
          <ThumbButton variant="secondary" fullWidth onClick={onOpenLeaderboard}>
            <Trophy size={16} /> Session Standings
          </ThumbButton>
        ) : null}
      </SectionCard>
    </div>
  );
}
