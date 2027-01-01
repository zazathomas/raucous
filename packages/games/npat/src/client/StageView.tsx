import type { GameStageProps } from "@raucous/game-sdk";
import {
  Ban,
  Clock,
  Crown,
  Flag,
  ListChecks,
  Pause,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

import type { NpatAnswerView, NpatView } from "../shared/index.js";
import { LockProgress, PodiumSummary, RoundScoresList } from "./board.js";
import {
  AnswerResultBadge,
  AvatarBadge,
  CountdownDisplay,
  LetterBadge,
  NpatStyles,
  StandingsBoard,
  formatClock,
  useGameTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stage shell                                                                */
/* -------------------------------------------------------------------------- */

function StageShell({
  view,
  children,
}: {
  view: NpatView;
  children: ReactNode;
}) {
  return (
    <div
      className="npat-scope npat-felt"
      style={{
        height: "calc(100dvh - 68px)",
        minHeight: 0,
        width: "100%",
        padding: "clamp(12px, 1.8vw, 24px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.4vw, 18px)",
        overflow: "hidden",
      }}
    >
      <NpatStyles />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span
            className="npat-chip"
            style={{
              background: "rgba(45, 122, 94, 0.42)",
              color: "#BFEBD9",
              border: "1px solid rgba(87, 174, 142, 0.65)",
              letterSpacing: "0.14em",
              fontSize: "clamp(11px, 1.05vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <ListChecks size={15} /> NAME · PLACE · ANIMAL · THING
          </span>
          {view.phase !== "intro" && view.phase !== "final_podium" ? (
            <span
              style={{
                color: PALETTE.feltMuted,
                fontWeight: 700,
                fontSize: "clamp(12px, 1.25vw, 18px)",
              }}
            >
              Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)}
            </span>
          ) : null}
        </div>

        {view.paused ? (
          <span
            className="npat-chip"
            style={{
              background: "rgba(217, 155, 38, 0.22)",
              color: PALETTE.stageOchre,
              border: "1px solid rgba(217, 155, 38, 0.45)",
              fontSize: "clamp(11px, 1.05vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Pause size={14} /> PAUSED
          </span>
        ) : (
          <span
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.25vw, 18px)",
              minWidth: 0,
              maxWidth: "45vw",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {view.packTitle}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "clamp(8px, 1.4vw, 18px)",
          minHeight: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Intro                                                                      */
/* -------------------------------------------------------------------------- */

function StageIntro({ view }: { view: NpatView }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: "clamp(12px, 2vw, 24px)",
      }}
    >
      {view.packCategory.trim().length > 0 &&
      view.packCategory.trim().toLowerCase() !== "classic" ? (
        <span
          className="npat-chip"
          style={{
            background: "rgba(217, 155, 38, 0.2)",
            color: PALETTE.stageOchre,
            border: "1px solid rgba(217, 155, 38, 0.45)",
            fontSize: "clamp(12px, 1.2vw, 18px)",
            padding: "7px 16px",
            letterSpacing: "0.12em",
          }}
        >
          <Sparkles size={15} /> {view.packCategory.trim().toUpperCase()}
        </span>
      ) : null}

      <div
        className="npat-display"
        style={{
          fontSize: "clamp(38px, 6.4vw, 104px)",
          fontWeight: 900,
          lineHeight: 1.02,
          letterSpacing: "-0.02em",
          color: PALETTE.feltText,
          maxWidth: "min(1200px, 94vw)",
        }}
      >
        Name · Place · Animal · Thing
      </div>

      <div
        style={{
          fontSize: "clamp(15px, 1.5vw, 24px)",
          fontWeight: 600,
          color: PALETTE.feltMuted,
          maxWidth: "min(820px, 88vw)",
        }}
      >
        Beat the clock on every letter — 10 points for a unique gem, 5 for a shared answer, and
        Cap! on the nonsense.
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(clamp(150px, 16vw, 230px), 1fr))",
          gap: "clamp(8px, 1.2vw, 16px)",
          width: "min(1100px, 92vw)",
        }}
      >
        {view.categories.map((category, index) => (
          <div
            key={category.id}
            className="npat-felt-card"
            style={{
              padding: "clamp(12px, 1.4vw, 20px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span
              className="npat-tabular"
              style={{
                width: 34,
                height: 34,
                borderRadius: 12,
                background: PALETTE.sageBtn,
                color: PALETTE.sageBtnText,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: 15,
              }}
            >
              {index + 1}
            </span>
            <span
              style={{
                fontSize: "clamp(13px, 1.25vw, 20px)",
                fontWeight: 800,
                color: PALETTE.feltText,
              }}
            >
              {category.label}
            </span>
          </div>
        ))}
      </div>

      <span
        className="npat-chip"
        style={{
          background: "rgba(45, 122, 94, 0.3)",
          color: "#BFEBD9",
          border: "1px solid rgba(87, 174, 142, 0.5)",
          fontSize: "clamp(12px, 1.2vw, 18px)",
          padding: "8px 16px",
        }}
      >
        <Clock size={15} /> Waiting for the host to spin the first letter…
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Letter spin                                                                */
/* -------------------------------------------------------------------------- */

function StageLetterSpin({
  view,
  remainingMs,
}: {
  view: NpatView;
  remainingMs: number;
}) {
  const letter = (view.roundLetter ?? "A").toUpperCase();
  // Syne (Riso display face) is much wider than the Clubhouse display font, so
  // wide glyphs get a smaller size to stay fully inside the rounded tile.
  const isWideLetter = letter === "W" || letter === "M";
  return (
    <div
      className="npat-felt-card"
      style={{
        padding: "clamp(20px, 3vw, 46px)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: "clamp(10px, 1.6vw, 22px)",
        maxWidth: "min(980px, 94vw)",
        margin: "0 auto",
        width: "100%",
      }}
    >
      <span
        className="npat-chip"
        style={{
          background: "rgba(217, 155, 38, 0.2)",
          color: PALETTE.stageOchre,
          border: "1px solid rgba(217, 155, 38, 0.45)",
          fontSize: "clamp(12px, 1.25vw, 19px)",
          padding: "7px 16px",
          letterSpacing: "0.12em",
        }}
      >
        <Sparkles size={15} /> ROUND {view.roundNumber} · LETTER SPIN
      </span>

      <div
        aria-label={`Round letter ${letter}`}
        className="npat-spin-letter npat-display"
        style={{
          width: "clamp(150px, 21vw, 300px)",
          height: "clamp(150px, 21vw, 300px)",
          borderRadius: "clamp(34px, 4.6vw, 72px)",
          background: PALETTE.sageBtn,
          color: PALETTE.sageBtnText,
          border: `4px solid ${PALETTE.stageSage}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          fontSize: isWideLetter
            ? "clamp(68px, 8.5vw, 124px)"
            : "clamp(92px, 12vw, 174px)",
          fontWeight: 900,
          lineHeight: 1,
          boxShadow: "0 28px 70px rgba(0, 0, 0, 0.48)",
        }}
      >
        {letter}
      </div>

      <div
        style={{
          fontSize: "clamp(17px, 1.9vw, 32px)",
          fontWeight: 800,
          color: PALETTE.feltText,
        }}
      >
        Every answer must start with{" "}
        <span style={{ color: PALETTE.stageOchre }}>{letter}</span>
      </div>

      <div
        className="npat-tabular"
        style={{
          fontSize: "clamp(30px, 4vw, 64px)",
          fontWeight: 900,
          color: PALETTE.stageOchre,
          lineHeight: 1,
        }}
      >
        {formatClock(remainingMs)}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {view.categories.map((category) => (
          <span
            key={category.id}
            className="npat-chip"
            style={{
              background: "rgba(255,255,255,0.08)",
              color: PALETTE.feltText,
              border: `1px solid ${PALETTE.feltBorder}`,
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 12px",
            }}
          >
            {category.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Writing stage (never shows answers)                                        */
/* -------------------------------------------------------------------------- */

function StageWriting({
  view,
  remainingMs,
  totalMs,
  paused,
}: {
  view: NpatView;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}) {
  const letter = (view.roundLetter ?? "A").toUpperCase();
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(260px, 340px)",
        gap: "clamp(14px, 2vw, 28px)",
        alignItems: "center",
        width: "100%",
      }}
    >
      <div
        className="npat-felt-card"
        style={{
          padding: "clamp(18px, 2.4vw, 34px)",
          display: "flex",
          flexDirection: "column",
          gap: "clamp(12px, 1.7vw, 24px)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "clamp(12px, 1.6vw, 24px)" }}>
          <LetterBadge letter={letter} size={112} dark />
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span
              style={{
                fontSize: "clamp(12px, 1.25vw, 19px)",
                fontWeight: 800,
                letterSpacing: "0.12em",
                color: PALETTE.feltMuted,
                textTransform: "uppercase",
              }}
            >
              Round {view.roundNumber} · Writing Race
            </span>
            <span
              className="npat-display"
              style={{
                fontSize: "clamp(24px, 3vw, 52px)",
                fontWeight: 900,
                color: PALETTE.feltText,
                lineHeight: 1.05,
              }}
            >
              Fill every column with {letter}
            </span>
            <span
              style={{
                fontSize: "clamp(13px, 1.25vw, 20px)",
                fontWeight: 600,
                color: PALETTE.feltMuted,
              }}
            >
              {view.categories.length} columns · {view.connectedCompetitorCount} players racing
            </span>
          </div>
        </div>

        <LockProgress view={view} dark avatarSize={44} />

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {view.categories.map((category) => (
            <span
              key={category.id}
              className="npat-chip"
              style={{
                background: "rgba(255,255,255,0.08)",
                color: PALETTE.feltText,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(11px, 1.1vw, 16px)",
                padding: "6px 12px",
              }}
            >
              {category.label}
            </span>
          ))}
        </div>
      </div>

      <div
        className="npat-felt-card"
        style={{
          padding: "clamp(16px, 2vw, 28px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
        }}
      >
        <span
          style={{
            fontSize: "clamp(11px, 1.1vw, 16px)",
            fontWeight: 800,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: PALETTE.feltMuted,
          }}
        >
          <Clock size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Time remaining
        </span>
        <CountdownDisplay
          remainingMs={remainingMs}
          totalMs={totalMs}
          paused={paused}
          size={72}
          dark
          accent={PALETTE.stageOchre}
        />
        <span
          style={{
            fontSize: "clamp(11px, 1.05vw, 15px)",
            fontWeight: 600,
            color: PALETTE.feltMuted,
            textAlign: "center",
          }}
        >
          Drafts stay private until review opens
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Review stage — side-by-side answer board                                   */
/* -------------------------------------------------------------------------- */

function StageAnswerRow({ answer }: { answer: NpatAnswerView }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 4,
        padding: "7px 9px",
        borderRadius: 12,
        background: answer.struck
          ? "rgba(224, 90, 58, 0.15)"
          : PALETTE.feltCardAlt,
        border: `1px solid ${answer.struck ? "rgba(224, 90, 58, 0.55)" : PALETTE.feltBorder}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <AvatarBadge color={answer.avatarColor} icon={answer.avatarIcon} size={24} />
        <span
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: PALETTE.feltMuted,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            maxWidth: 120,
          }}
        >
          {answer.nickname}
        </span>
        <AnswerResultBadge answer={answer} dark compact />
      </div>
      <div
        style={{
          fontSize: "clamp(13px, 1.15vw, 18px)",
          fontWeight: 900,
          color: answer.struck ? PALETTE.feltMuted : PALETTE.feltText,
          textDecoration: answer.struck ? "line-through" : "none",
          wordBreak: "break-word",
          lineHeight: 1.25,
        }}
      >
        {answer.hasAnswer ? answer.raw : "—"}
      </div>
      {answer.flagged ? (
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <span
            className="npat-chip"
            style={{
              padding: "1px 8px",
              fontSize: 12,
              background: "rgba(224, 90, 58, 0.24)",
              color: "#FFAD95",
              border: "1px solid rgba(224, 90, 58, 0.5)",
            }}
          >
            <Flag size={10} /> Cap! {answer.strikes} · Keep {answer.keeps}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function StageReview({
  view,
  remainingMs,
  totalMs,
  paused,
}: {
  view: NpatView;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}) {
  const board = view.reviewBoard;
  if (!board) return null;
  const letter = board.letter.toUpperCase();
  const boardAnswers = board.categories.flatMap((category) => category.answers);
  const uniqueCount = boardAnswers.filter((answer) => answer.unique).length;
  const sharedCount = boardAnswers.filter(
    (answer) => answer.startsWithLetter && !answer.struck && !answer.unique,
  ).length;
  const cappedCount = boardAnswers.filter((answer) => answer.struck).length;
  const columnCount = board.categories.length;
  const gridColumns =
    columnCount <= 3
      ? `repeat(${Math.max(1, columnCount)}, minmax(0, 1fr))`
      : columnCount === 4
        ? "repeat(2, minmax(0, 1fr))"
        : "repeat(3, minmax(0, 1fr))";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "clamp(10px, 1.4vw, 18px)", minHeight: 0, flex: 1 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LetterBadge letter={letter} size={54} dark />
          <div>
            <div
              style={{
                fontSize: "clamp(11px, 1.05vw, 16px)",
                fontWeight: 800,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: PALETTE.feltMuted,
              }}
            >
              Round {view.roundNumber} · Cap! Review
            </div>
            <div
              className="npat-display"
              style={{
                fontSize: "clamp(20px, 2.2vw, 36px)",
                fontWeight: 900,
                color: PALETTE.feltText,
                lineHeight: 1.05,
              }}
            >
              Answers starting with {letter} — {uniqueCount} unique · {sharedCount} shared ·{" "}
              {cappedCount} capped
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <span
              className="npat-chip"
              style={{
                background: "rgba(45, 122, 94, 0.3)",
                color: "#9BE8CB",
                border: "1px solid rgba(87, 174, 142, 0.5)",
                fontSize: "clamp(10px, 1vw, 15px)",
                padding: "5px 11px",
              }}
            >
              <Sparkles size={12} /> Unique 10
            </span>
            <span
              className="npat-chip"
              style={{
                background: "rgba(217, 155, 38, 0.2)",
                color: PALETTE.stageOchre,
                border: "1px solid rgba(217, 155, 38, 0.45)",
                fontSize: "clamp(10px, 1vw, 15px)",
                padding: "5px 11px",
              }}
            >
              <Users size={12} /> Shared 5
            </span>
            {view.config.allowGroupVeto ? (
              <span
                className="npat-chip"
                style={{
                  background: "rgba(224, 90, 58, 0.2)",
                  color: "#FFAD95",
                  border: "1px solid rgba(224, 90, 58, 0.45)",
                  fontSize: "clamp(10px, 1vw, 15px)",
                  padding: "5px 11px",
                }}
              >
                <Ban size={12} /> {view.vetoCases.length} Cap!{" "}
                {view.vetoCases.length === 1 ? "flag" : "flags"}
              </span>
            ) : null}
          </div>
          <div
            className="npat-tabular"
            style={{
              fontSize: "clamp(26px, 3vw, 52px)",
              fontWeight: 900,
              color: paused ? PALETTE.feltMuted : PALETTE.stageTerracotta,
              lineHeight: 1,
              minWidth: 96,
              textAlign: "right",
            }}
          >
            {formatClock(remainingMs)}
          </div>
        </div>
      </div>

      <div
        style={{
          height: 8,
          borderRadius: 999,
          background: "rgba(255,255,255,0.1)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) * 100 : 0}%`,
            height: "100%",
            background: PALETTE.stageTerracotta,
            transition: "width 0.12s linear",
          }}
        />
      </div>

      <div
        className="npat-scroll"
        style={{
          display: "grid",
          gridTemplateColumns: gridColumns,
          gap: "clamp(8px, 1.1vw, 14px)",
          overflowY: "auto",
          paddingRight: 4,
          flex: 1,
          minHeight: 0,
          alignContent: "start",
        }}
      >
        {board.categories.map((category) => (
          <div
            key={category.categoryId}
            className="npat-felt-card"
            style={{
              padding: "clamp(9px, 1.1vw, 14px)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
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
                  fontSize: "clamp(11px, 1.05vw, 15px)",
                  fontWeight: 900,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: PALETTE.stageSage,
                }}
              >
                {category.label}
              </span>
              <span style={{ fontSize: "clamp(10px, 0.95vw, 13px)", fontWeight: 700, color: PALETTE.feltMuted }}>
                {letter}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {category.answers.map((answer) => (
                <StageAnswerRow key={`${category.categoryId}-${answer.participantId}`} answer={answer} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Round scores & final podium                                                */
/* -------------------------------------------------------------------------- */

function StageRoundScores({
  view,
  leaderboard,
}: {
  view: NpatView;
  leaderboard: GameStageProps<NpatView>["leaderboard"];
}) {
  const topRound = view.roundScores.reduce((best, row) => Math.max(best, row.roundPoints), 0);
  const winners = view.roundScores.filter((row) => row.roundPoints === topRound && topRound > 0);
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1.5fr) minmax(260px, 1fr)",
        gap: "clamp(12px, 1.6vw, 24px)",
        minHeight: 0,
        flex: 1,
      }}
    >
      <div
        className="npat-felt-card"
        style={{
          padding: "clamp(14px, 1.6vw, 24px)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          minHeight: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <LetterBadge letter={view.roundLetter ?? "A"} size={52} dark />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: "clamp(11px, 1.05vw, 16px)",
                fontWeight: 800,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: PALETTE.feltMuted,
              }}
            >
              Round {view.roundNumber} of {view.totalRounds} · Scores
            </div>
            <div
              className="npat-display"
              style={{
                fontSize: "clamp(22px, 2.4vw, 40px)",
                fontWeight: 900,
                color: PALETTE.feltText,
                lineHeight: 1.05,
              }}
            >
              Letter {view.roundLetter ?? "?"} Results
            </div>
          </div>
          {winners.length > 0 ? (
            <span
              className="npat-chip"
              style={{
                background: "rgba(217, 155, 38, 0.22)",
                color: PALETTE.stageOchre,
                border: "1px solid rgba(217, 155, 38, 0.45)",
                fontSize: "clamp(11px, 1.05vw, 16px)",
                padding: "6px 12px",
              }}
            >
              <Crown size={14} /> {winners.map((row) => row.nickname).join(" & ")} +{topRound}
            </span>
          ) : null}
        </div>
        <div className="npat-scroll" style={{ overflowY: "auto", minHeight: 0, paddingRight: 4 }}>
          <RoundScoresList rows={view.roundScores} dark />
        </div>
      </div>

      <div
        className="npat-felt-card"
        style={{
          padding: "clamp(14px, 1.6vw, 24px)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          minHeight: 0,
        }}
      >
        <span
          style={{
            fontSize: "clamp(11px, 1.05vw, 16px)",
            fontWeight: 800,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: PALETTE.feltMuted,
          }}
        >
          <Trophy size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Overall Standings
        </span>
        <div className="npat-scroll" style={{ overflowY: "auto", minHeight: 0, paddingRight: 4 }}>
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    </div>
  );
}

function StagePodium({ view }: { view: NpatView }) {
  if (!view.podium) return null;
  return (
    <div
      className="npat-felt-card"
      style={{
        padding: "clamp(20px, 2.8vw, 44px)",
        maxWidth: "min(1140px, 94vw)",
        width: "100%",
        margin: "0 auto",
        maxHeight: "100%",
        overflowY: "auto",
      }}
    >
      <PodiumSummary podium={view.podium} dark large maxEntries={12} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main StageView                                                             */
/* -------------------------------------------------------------------------- */

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
  participants,
}: GameStageProps<NpatView>) {
  void participants;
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

  let content: ReactNode = null;
  switch (view.phase) {
    case "intro":
      content = <StageIntro view={view} />;
      break;
    case "letter_spin":
      content = <StageLetterSpin view={view} remainingMs={letterSpinTimer.remainingMs} />;
      break;
    case "writing":
      content = (
        <StageWriting
          view={view}
          remainingMs={writingTimer.remainingMs}
          totalMs={writingTimer.totalMs}
          paused={view.paused}
        />
      );
      break;
    case "review":
      content = (
        <StageReview
          view={view}
          remainingMs={reviewTimer.remainingMs}
          totalMs={reviewTimer.totalMs}
          paused={view.paused}
        />
      );
      break;
    case "round_scores":
      content = <StageRoundScores view={view} leaderboard={leaderboard} />;
      break;
    case "final_podium":
      content = <StagePodium view={view} />;
      break;
    default:
      content = null;
  }

  return (
    <StageShell view={view}>
      {content}
    </StageShell>
  );
}
