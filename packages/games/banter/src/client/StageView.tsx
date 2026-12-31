import type { ActiveTimerPublic, ParticipantPublic } from "@raucous/shared";
import type { GameStageProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  Crown,
  Eye,
  Flame,
  Lock,
  PenLine,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Users,
  Vote,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import type { BanterView } from "../shared/index.js";
import {
  BANTER_VOTING_TIMER_ID,
  BANTER_WRITING_TIMER_ID,
  banterMatchupKindLabel,
} from "../shared/index.js";
import {
  AvatarBadge,
  BanterStyles,
  CountdownDisplay,
  PausedBanner,
  PhaseTag,
  PodiumBoard,
  ProgressMeter,
  PromptBanner,
  RevealBoard,
  RoundRecapList,
  RoundTypeChip,
  ScoreTable,
  SectionTitle,
  useGameTimer,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Shell                                                                      */
/* -------------------------------------------------------------------------- */

function StageShell({
  view,
  children,
}: {
  view: BanterView;
  children: ReactNode;
}) {
  return (
    <div
      className="banter-scope banter-felt"
      style={{
        height: "100%",
        maxHeight: "100%",
        minHeight: 0,
        width: "100%",
        boxSizing: "border-box",
        padding: "clamp(6px, 0.65vw, 9px) clamp(14px, 2.2vw, 32px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(4px, 0.55vw, 7px)",
        overflow: "hidden",
      }}
    >
      <BanterStyles />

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
            className="banter-chip"
            style={{
              background: "rgba(194, 123, 164, 0.32)",
              color: "#F3CDE3",
              border: "1px solid rgba(194, 123, 164, 0.6)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Zap size={15} /> BANTER BATTLE
          </span>
          <span
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)}
          </span>
          <RoundTypeChip roundType={view.roundType} dark />
          <PhaseTag phase={view.phase} dark />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {view.paused ? <PausedBanner dark /> : null}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          gap: "clamp(10px, 1.4vw, 18px)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function StageCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className="banter-felt-card"
      style={{
        padding: "clamp(12px, 1.8vw, 26px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(10px, 1.4vw, 18px)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function competingParticipants(participants: ParticipantPublic[]): ParticipantPublic[] {
  return participants.filter((p) => !(p.isGm && p.gmMode === "moderating"));
}

/* -------------------------------------------------------------------------- */
/* Intro                                                                      */
/* -------------------------------------------------------------------------- */

function StageIntro({
  view,
  participants,
}: {
  view: BanterView;
  participants: ParticipantPublic[];
}) {
  const isFinal = view.roundType === "final";
  const competing = competingParticipants(participants);

  return (
    <StageCard
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        gap: "clamp(14px, 2.2vw, 28px)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
        <span
          className="banter-chip"
          style={{
            background: isFinal ? "rgba(231, 180, 78, 0.24)" : "rgba(194, 123, 164, 0.28)",
            color: isFinal ? "#F4D696" : "#F3CDE3",
            border: `1px solid ${isFinal ? "rgba(231, 180, 78, 0.55)" : "rgba(194, 123, 164, 0.6)"}`,
            fontSize: "clamp(12px, 1.3vw, 18px)",
            padding: "7px 16px",
            letterSpacing: "0.08em",
          }}
        >
          {view.matchupMode === "all_in" ? <Users size={15} /> : <Swords size={15} />}
          {banterMatchupKindLabel(view.matchupMode)}
        </span>
        {isFinal ? (
          <span
            className="banter-chip"
            style={{
              background: PALETTE.stageOchre,
              color: "#1C1714",
              border: "none",
              fontSize: "clamp(12px, 1.3vw, 18px)",
              padding: "7px 16px",
              fontWeight: 800,
            }}
          >
            <Flame size={15} /> 2× POINTS
          </span>
        ) : null}
      </div>

      <div
        className="banter-display"
        style={{
          fontSize: "clamp(36px, 6vw, 82px)",
          fontWeight: 900,
          lineHeight: 1.02,
          color: PALETTE.feltText,
        }}
      >
        {isFinal ? "GRAND FINALE" : `ROUND ${view.roundNumber}`}
      </div>

      <div
        style={{
          fontSize: "clamp(15px, 1.9vw, 27px)",
          fontWeight: 600,
          color: PALETTE.feltMuted,
          maxWidth: 1000,
          lineHeight: 1.42,
        }}
      >
        {isFinal
          ? "Double points. All-In chaos. Every vote is worth 200 points, and a Clean Sweep (all votes cast on one punchline, 2+ votes) pays +250."
          : view.matchupMode === "all_in"
            ? "One prompt for the whole table — everyone writes one punchline, then the room votes for the funniest caption (never their own)."
            : "1v1 duels — pair off, write your sharpest punchline, then the room votes on each clash one by one."}
      </div>

      {competing.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
          {competing.map((player) => (
            <span
              key={player.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 9,
                padding: "6px 14px 6px 7px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.06)",
                border: `1px solid ${PALETTE.feltBorder}`,
              }}
            >
              <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={32} />
              <span
                style={{
                  fontSize: "clamp(12px, 1.3vw, 18px)",
                  fontWeight: 700,
                  color: PALETTE.feltText,
                }}
              >
                {player.nickname}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      <span
        className="banter-chip"
        style={{
          background: "rgba(255,255,255,0.06)",
          color: PALETTE.feltMuted,
          border: `1px solid ${PALETTE.feltBorder}`,
          fontSize: "clamp(12px, 1.3vw, 18px)",
          padding: "9px 18px",
        }}
      >
        <Timer size={15} /> Waiting for the host to start writing…
      </span>
    </StageCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Writing (progress count only — no prompts, no captions)                    */
/* -------------------------------------------------------------------------- */

function StageWriting({ view, timer }: { view: BanterView; timer: GameTimerState }) {
  const progress = view.writingProgress;
  const submitted = progress?.submittedCount ?? 0;
  const assigned = progress?.assignedCount ?? 0;

  return (
    <>
      <StageCard
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          alignItems: "center",
          gap: "clamp(18px, 3vw, 48px)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "clamp(10px, 1.6vw, 20px)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
            <span
              className="banter-chip"
              style={{
                background: "rgba(194, 123, 164, 0.28)",
                color: "#F3CDE3",
                border: "1px solid rgba(194, 123, 164, 0.6)",
                fontSize: "clamp(11px, 1.2vw, 17px)",
                padding: "6px 14px",
              }}
            >
              <PenLine size={15} /> WRITING PHASE
            </span>
          </div>
          <div
            className="banter-display"
            style={{
              fontSize: "clamp(30px, 4.4vw, 62px)",
              fontWeight: 900,
              lineHeight: 1.04,
              color: PALETTE.feltText,
            }}
          >
            THE TABLE IS WRITING
          </div>
          <div
            style={{
              fontSize: "clamp(14px, 1.6vw, 23px)",
              fontWeight: 600,
              color: PALETTE.feltMuted,
              lineHeight: 1.42,
            }}
          >
            Everybody is cooking up a punchline. Prompts and captions stay secret until the
            reveal!
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <CountdownDisplay
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            paused={timer.paused || view.paused}
            dark
            accent={PALETTE.stagePlum}
            size={88}
          />
        </div>
      </StageCard>

      <StageCard style={{ gap: "clamp(12px, 1.6vw, 22px)" }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              fontSize: "clamp(13px, 1.5vw, 21px)",
              fontWeight: 800,
              letterSpacing: "0.06em",
              color: PALETTE.feltMuted,
              textTransform: "uppercase",
            }}
          >
            Punchlines locked in
          </span>
          <span
            className="banter-tabular"
            style={{
              fontSize: "clamp(28px, 4vw, 56px)",
              fontWeight: 900,
              color: PALETTE.feltText,
              lineHeight: 1,
            }}
          >
            {submitted}
            <span style={{ color: PALETTE.feltMuted, fontSize: "0.6em", fontWeight: 800 }}>
              {" "}
              / {assigned}
            </span>
          </span>
        </div>
        <ProgressMeter
          value={submitted}
          total={Math.max(1, assigned)}
          dark
          accent={PALETTE.stagePlum}
          height={18}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: "clamp(12px, 1.3vw, 18px)",
            fontWeight: 600,
            color: PALETTE.feltMuted,
          }}
        >
          <Lock size={15} /> Writing progress only — captions unlock when voting begins.
        </div>
      </StageCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Voting (anonymous captions)                                                */
/* -------------------------------------------------------------------------- */

function StageVoting({ view, timer }: { view: BanterView; timer: GameTimerState }) {
  const voting = view.voting;

  if (!voting) {
    return (
      <StageCard>
        <div
          style={{
            textAlign: "center",
            fontSize: "clamp(16px, 2vw, 26px)",
            fontWeight: 700,
            color: PALETTE.feltMuted,
          }}
        >
          Loading the next clash…
        </div>
      </StageCard>
    );
  }

  const maxCaptionLen = Math.max(0, ...voting.captions.map((c) => c.text.length));
  const denseCaptions = voting.captions.length >= 5 || maxCaptionLen > 80;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(6px, 0.75vw, 10px)",
        maxHeight: "100%",
        overflow: "hidden",
        minHeight: 0,
        width: "100%",
      }}
    >
      <StageCard
        style={{
          gap: "clamp(4px, 0.6vw, 8px)",
          padding: "clamp(6px, 0.8vw, 10px) clamp(10px, 1.2vw, 16px)",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="banter-chip"
              style={{
                background: "rgba(87, 174, 142, 0.22)",
                color: "#A8E7CD",
                border: "1px solid rgba(87, 174, 142, 0.55)",
                fontSize: "clamp(11px, 1.05vw, 15px)",
                padding: "4px 10px",
              }}
            >
              <Swords size={15} /> CLASH {voting.matchupIndex + 1} OF {voting.matchupCount}
            </span>
            <span
              className="banter-chip"
              style={{
                background: "rgba(255,255,255,0.06)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(11px, 1.05vw, 15px)",
                padding: "4px 10px",
              }}
            >
              {banterMatchupKindLabel(voting.kind, voting.captions.length)}
            </span>
            {voting.multiplier > 1 ? (
              <span
                className="banter-chip"
                style={{
                  background: PALETTE.stageOchre,
                  color: "#1C1714",
                  border: "none",
                  fontSize: "clamp(11px, 1.05vw, 15px)",
                  padding: "4px 10px",
                  fontWeight: 800,
                }}
              >
                <Flame size={14} /> 2× · {voting.perVotePoints} PTS/VOTE
              </span>
            ) : null}
          </div>

          <div style={{ width: "clamp(180px, 20vw, 260px)" }}>
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={timer.paused || view.paused}
              dark
              accent={PALETTE.stageOchre}
              size={34}
            />
          </div>
        </div>

        <PromptBanner prompt={voting.prompt} dark big label="VOTE FOR THE FUNNIEST" />

        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              fontSize: "clamp(12px, 1.3vw, 18px)",
              fontWeight: 800,
              color: PALETTE.feltMuted,
            }}
          >
            <span>Votes locked in</span>
            <span className="banter-tabular" style={{ color: PALETTE.feltText }}>
              {voting.votedCount} / {voting.eligibleVoterCount}
            </span>
          </div>
          <ProgressMeter
            value={voting.votedCount}
            total={Math.max(1, voting.eligibleVoterCount)}
            dark
            accent={PALETTE.stageSage}
            height={12}
          />
        </div>
      </StageCard>

      <div
        style={{
          display: "grid",
          flex: 1,
          minHeight: 0,
          gridTemplateColumns: `repeat(${Math.min(Math.max(1, voting.captions.length), 5)}, minmax(0, 1fr))`,
          gap: "clamp(10px, 1.4vw, 18px)",
          overflowY: voting.captions.length > 5 ? "auto" : "hidden",
          alignContent: "start",
        }}
      >
        {voting.captions.map((caption, index) => {
          const letter = String.fromCharCode(65 + index);
          return (
            <div
              key={caption.captionId}
              className="banter-felt-card banter-pop"
              style={{
                padding: denseCaptions ? "clamp(7px, 0.8vw, 11px)" : "clamp(12px, 1.4vw, 20px)",
                display: "flex",
                flexDirection: "column",
                gap: denseCaptions ? "clamp(4px, 0.5vw, 7px)" : "clamp(6px, 0.9vw, 12px)",
                opacity: caption.isBlank ? 0.72 : 1,
                minWidth: 0,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <span
                  className="banter-display"
                  style={{
                    width: denseCaptions ? "clamp(28px, 2.6vw, 40px)" : "clamp(36px, 3.4vw, 54px)",
                    height: denseCaptions ? "clamp(28px, 2.6vw, 40px)" : "clamp(36px, 3.4vw, 54px)",
                    borderRadius: denseCaptions ? 10 : 14,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "clamp(17px, 1.8vw, 28px)",
                    fontWeight: 900,
                    background: "rgba(194, 123, 164, 0.28)",
                    color: "#F3CDE3",
                    border: "1px solid rgba(194, 123, 164, 0.6)",
                  }}
                >
                  {letter}
                </span>
                <span
                  className="banter-chip"
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    color: PALETTE.feltMuted,
                    border: `1px solid ${PALETTE.feltBorder}`,
                    fontSize: "clamp(13px, 1.1vw, 16px)",
                  }}
                >
                  <Eye size={13} /> Anonymous
                </span>
              </div>
              <div
                className={caption.isBlank ? undefined : "banter-display"}
                style={{
                  fontSize: caption.isBlank
                    ? "clamp(13px, min(1.3vw, 1.9vh), 18px)"
                    : denseCaptions
                      ? "clamp(13px, min(1.45vw, 2.05vh), 20px)"
                      : voting.captions.length > 2
                        ? "clamp(17px, 1.8vw, 28px)"
                        : "clamp(22px, 2.6vw, 42px)",
                  fontWeight: caption.isBlank ? 600 : 700,
                  fontStyle: caption.isBlank ? "italic" : "normal",
                  lineHeight: denseCaptions ? 1.16 : 1.24,
                  color: caption.isBlank ? PALETTE.feltMuted : PALETTE.feltText,
                  wordBreak: "break-word",
                  overflowWrap: "anywhere",
                }}
              >
                {caption.text}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          fontSize: "clamp(12px, 1.3vw, 18px)",
          fontWeight: 700,
          color: PALETTE.feltMuted,
          textAlign: "center",
        }}
      >
        <Vote size={16} />
        {voting.kind === "all_in"
          ? "Grab your phones and vote — you can't vote for your own punchline. Authors stay anonymous until the reveal!"
          : "Authors of this clash are watching live — everybody else, grab your phones and vote! Authors stay anonymous until the reveal."}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Matchup reveal                                                             */
/* -------------------------------------------------------------------------- */

function StageReveal({ view }: { view: BanterView }) {
  const reveal = view.matchupReveal;
  if (!reveal) {
    return (
      <StageCard>
        <div
          style={{
            textAlign: "center",
            fontSize: "clamp(16px, 2vw, 26px)",
            fontWeight: 700,
            color: PALETTE.feltMuted,
          }}
        >
          Tallying the votes…
        </div>
      </StageCard>
    );
  }

  const sweep = reveal.entries.find((entry) => entry.isCleanSweep) ?? null;
  const hasNextClash = view.currentMatchupIndex + 1 < view.matchupCount;
  const scrollableBoard = reveal.entries.length >= 5;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 0.9vw, 12px)",
        maxHeight: "100%",
        overflow: "hidden",
        minHeight: 0,
        width: "100%",
      }}
    >
      <StageCard
        style={{
          gap: "clamp(6px, 0.8vw, 10px)",
          padding: "clamp(8px, 1vw, 14px) clamp(12px, 1.4vw, 20px)",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="banter-chip"
              style={{
                background: "rgba(194, 123, 164, 0.28)",
                color: "#F3CDE3",
                border: "1px solid rgba(194, 123, 164, 0.6)",
                fontSize: "clamp(12px, 1.05vw, 15px)",
                padding: "4px 12px",
              }}
            >
              <Sparkles size={15} /> REVEAL · CLASH {reveal.matchupIndex + 1} OF{" "}
              {Math.max(view.matchupCount, reveal.matchupIndex + 1)}
            </span>
            {reveal.multiplier > 1 ? (
              <span
                className="banter-chip"
                style={{
                  background: PALETTE.stageOchre,
                  color: "#1C1714",
                  border: "none",
                  fontSize: "clamp(12px, 1.05vw, 15px)",
                  padding: "4px 12px",
                  fontWeight: 800,
                }}
              >
                <Flame size={15} /> 2× FINALE
              </span>
            ) : null}
          </div>
          <span
            className="banter-chip banter-tabular"
            style={{
              background: "rgba(255,255,255,0.06)",
              color: PALETTE.feltMuted,
              border: `1px solid ${PALETTE.feltBorder}`,
              fontSize: "clamp(12px, 1.05vw, 15px)",
              padding: "4px 12px",
            }}
          >
            <Vote size={15} /> {reveal.totalVotes} {reveal.totalVotes === 1 ? "VOTE" : "VOTES"}
          </span>
        </div>

        <PromptBanner prompt={reveal.prompt} dark compact label="THE PROMPT" />

        {reveal.cleanSweep && sweep ? (
          <div
            className="banter-stamp"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "clamp(8px, 1vw, 14px) clamp(12px, 1.4vw, 18px)",
              borderRadius: 16,
              background: "rgba(231, 180, 78, 0.16)",
              border: `2px solid ${PALETTE.stageOchre}`,
            }}
          >
            <span
              style={{
                width: "clamp(36px, 3vw, 48px)",
                height: "clamp(36px, 3vw, 48px)",
                borderRadius: 13,
                background: PALETTE.stageOchre,
                color: "#1C1714",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Zap size={24} strokeWidth={2.6} />
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span
                className="banter-display"
                style={{
                  fontSize: "clamp(17px, 2vw, 30px)",
                  fontWeight: 900,
                  color: "#F4D696",
                  lineHeight: 1.05,
                }}
              >
                BANTER KNOCKOUT! {sweep.authorName} swept it.
              </span>
              <span
                style={{
                  fontSize: "clamp(11px, 1.1vw, 15px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                }}
              >
                100% of the votes cast ({reveal.totalVotes}) — clean sweep bonus +{sweep.knockoutBonus} pts!
              </span>
            </div>
          </div>
        ) : null}
      </StageCard>

      <StageCard
        style={{
          padding: "clamp(8px, 0.9vw, 12px) clamp(10px, 1.1vw, 14px)",
          gap: "clamp(6px, 0.8vw, 10px)",
          flex: scrollableBoard ? 1 : undefined,
          flexShrink: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <RevealBoard reveal={reveal} dark big />
      </StageCard>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          fontSize: "clamp(12px, 1.2vw, 16px)",
          fontWeight: 700,
          color: PALETTE.feltMuted,
          flexShrink: 0,
        }}
      >
        <ArrowRight size={16} />
        {hasNextClash ? "Next clash coming up…" : "Round scores coming up…"}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Round scores                                                               */
/* -------------------------------------------------------------------------- */

function StageRoundScores({ view }: { view: BanterView }) {
  const summary = view.roundSummary;
  if (!summary) {
    return (
      <StageCard>
        <div
          style={{
            textAlign: "center",
            fontSize: "clamp(16px, 2vw, 26px)",
            fontWeight: 700,
            color: PALETTE.feltMuted,
          }}
        >
          Adding up the punchlines…
        </div>
      </StageCard>
    );
  }

  const topRows = summary.standings.filter((row) => summary.roundTopIds.includes(row.participantId));
  const isFinalRound = summary.roundType === "final";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "clamp(4px, 0.5vw, 6px)",
        maxHeight: "100%",
        overflow: "hidden",
        minHeight: 0,
        width: "100%",
      }}
    >
      <StageCard
        style={{
          gap: "clamp(4px, 0.55vw, 7px)",
          padding: "clamp(5px, 0.7vw, 8px) clamp(10px, 1.2vw, 16px)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
          <span
            className="banter-chip"
            style={{
              background: isFinalRound ? "rgba(231, 180, 78, 0.24)" : "rgba(194, 123, 164, 0.28)",
              color: isFinalRound ? "#F4D696" : "#F3CDE3",
              border: `1px solid ${isFinalRound ? "rgba(231, 180, 78, 0.55)" : "rgba(194, 123, 164, 0.6)"}`,
              fontSize: "clamp(12px, 1.1vw, 16px)",
              padding: "5px 12px",
              letterSpacing: "0.08em",
            }}
          >
            <Trophy size={15} /> ROUND {summary.roundNumber} SCORES
          </span>
          {isFinalRound ? (
            <span
              className="banter-chip"
              style={{
                background: PALETTE.stageOchre,
                color: "#1C1714",
                border: "none",
                fontSize: "clamp(11px, 1.2vw, 17px)",
                padding: "6px 14px",
                fontWeight: 800,
              }}
            >
              <Flame size={15} /> 2× FINALE
            </span>
          ) : null}
        </div>

        {topRows.length > 0 ? (
          <div
            className="banter-pop"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "clamp(5px, 0.7vw, 9px) clamp(10px, 1.2vw, 15px)",
              borderRadius: 18,
              background: "rgba(231, 180, 78, 0.14)",
              border: "1.5px solid rgba(231, 180, 78, 0.5)",
            }}
          >
            <span
              style={{
                width: "clamp(36px, 3vw, 48px)",
                height: "clamp(36px, 3vw, 48px)",
                borderRadius: 14,
                background: PALETTE.stageOchre,
                color: "#1C1714",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Crown size={24} />
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "#F4D696",
                }}
              >
                {topRows.length > 1 ? "Round co-MVPs" : "Round MVP"}
              </span>
              <span
                className="banter-display"
                style={{
                  fontSize: "clamp(19px, min(2.3vw, 3.6vh), 34px)",
                  fontWeight: 900,
                  color: PALETTE.feltText,
                  lineHeight: 1.05,
                }}
              >
                {topRows.map((row) => row.nickname).join(" & ")}
              </span>
              <span
                style={{
                  fontSize: "clamp(12px, 1.3vw, 18px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                }}
              >
                +{summary.roundTopPoints} {summary.roundTopPoints === 1 ? "point" : "points"} this round
              </span>
            </div>
          </div>
        ) : (
          <div
            style={{
              padding: "clamp(5px, 0.7vw, 9px) clamp(10px, 1.2vw, 15px)",
              borderRadius: 18,
              background: "rgba(255,255,255,0.06)",
              border: `1.5px solid ${PALETTE.feltBorder}`,
              fontSize: "clamp(12px, 1.3vw, 18px)",
              fontWeight: 800,
              color: PALETTE.feltMuted,
            }}
          >
            No points scored this round
          </div>
        )}
      </StageCard>

      <div
        style={{
          display: "grid",
          flex: 1,
          minHeight: 0,
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "clamp(10px, 1.4vw, 18px)",
          alignItems: "stretch",
        }}
      >
        <StageCard
          style={{
            padding: "clamp(8px, 0.9vw, 12px)",
            overflowY: "auto",
            minHeight: 0,
          }}
        >
          <SectionTitle dark hint="Running totals after this round.">
            Banter Standings
          </SectionTitle>
          <ScoreTable rows={summary.standings} roundTopPoints={summary.roundTopPoints} dark big />
        </StageCard>

        {summary.matchups.length > 0 ? (
          <StageCard
            style={{
              padding: "clamp(8px, 0.9vw, 12px)",
              overflowY: "auto",
              minHeight: 0,
            }}
          >
            <SectionTitle dark hint="Every clash from this round.">
              Clash Recap
            </SectionTitle>
            <RoundRecapList summary={summary} dark />
          </StageCard>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          fontSize: "clamp(11px, 1.05vw, 14px)",
          fontWeight: 700,
          lineHeight: 1.1,
          color: PALETTE.feltMuted,
          flexShrink: 0,
        }}
      >
        <ArrowRight size={14} />
        {view.roundNumber < view.totalRounds
          ? "Next round coming up…"
          : "Final results coming up…"}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Final podium                                                               */
/* -------------------------------------------------------------------------- */

function StagePodium({ view }: { view: BanterView }) {
  const podium = view.podium;
  if (!podium) {
    return (
      <StageCard>
        <div
          style={{
            textAlign: "center",
            fontSize: "clamp(16px, 2vw, 26px)",
            fontWeight: 700,
            color: PALETTE.feltMuted,
          }}
        >
          Crowning the champion…
        </div>
      </StageCard>
    );
  }

  return (
    <>
      <StageCard style={{ gap: "clamp(14px, 2vw, 26px)" }}>
        <PodiumBoard podium={podium} dark big />
      </StageCard>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          fontSize: "clamp(12px, 1.3vw, 18px)",
          fontWeight: 700,
          color: PALETTE.feltMuted,
        }}
      >
        <Sparkles size={16} />
        That's a wrap on Banter Battle! Session points have been banked.
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Root component                                                             */
/* -------------------------------------------------------------------------- */

export function StageView({
  view,
  participants,
  timers,
  serverNow,
}: GameStageProps<BanterView>) {
  const writingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    BANTER_WRITING_TIMER_ID,
    view.config.writeSeconds,
    view.paused,
  );
  const votingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    BANTER_VOTING_TIMER_ID,
    view.config.voteSeconds,
    view.paused,
  );

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <StageIntro view={view} participants={participants} />;
      break;
    case "writing":
      body = <StageWriting view={view} timer={writingTimer} />;
      break;
    case "voting":
      body = <StageVoting view={view} timer={votingTimer} />;
      break;
    case "matchup_reveal":
      body = <StageReveal view={view} />;
      break;
    case "round_scores":
      body = <StageRoundScores view={view} />;
      break;
    case "final_podium":
      body = <StagePodium view={view} />;
      break;
    default:
      body = null;
  }

  return <StageShell view={view}>{body}</StageShell>;
}
