import type { ParticipantPublic } from "@raucous/shared";
import type { GameStageProps } from "@raucous/game-sdk";
import {
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Gavel,
  Lock,
  Megaphone,
  Mic,
  Pause,
  Scale,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import type { ReactNode } from "react";

import type {
  DebateQueueEntry,
  DebateRoomSplit,
  DebateTopicPublic,
  DebateVerdictPublic,
  DebateView,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  DebateStyles,
  DifficultyPill,
  StanceBadge,
  StandingsBoard,
  formatClock,
  useGameTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

/**
 * Stage-safe bright inks for dark felt surfaces: all clear >= 7:1 against both
 * the clubhouse (#1C1815 / #26201C) and Riso (#121212 / #1B1B1B) felt.
 */
const STAGE_VALID_INK = "#9BE8CB";
const STAGE_INVALID_INK = "#FFAD95";
const STAGE_UNANIMOUS_INK = "var(--g-stage-ochre, #F3C45B)";

function StageShell({
  view,
  children,
}: {
  view: DebateView;
  children: ReactNode;
}) {
  return (
    <div
      className="debate-scope debate-felt"
      style={{
        minHeight: "calc(100dvh - 68px)",
        width: "100%",
        padding: "clamp(12px, 2vw, 28px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.4vw, 18px)",
      }}
    >
      <DebateStyles />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            className="debate-chip"
            style={{
              background: "rgba(47, 93, 168, 0.38)",
              color: "#CBDDF7",
              border: "1px solid rgba(47, 93, 168, 0.65)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Scale size={15} /> DEBATE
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
        </div>

        {view.paused ? (
          <span
            className="debate-chip"
            style={{
              background: "rgba(217, 155, 38, 0.22)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              fontSize: "clamp(11px, 1.1vw, 16px)",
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
              fontSize: "clamp(12px, 1.3vw, 18px)", minWidth: 0, maxWidth: "45vw", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}
          >
            {view.packTitles[0] ?? "Debate Night"}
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

function StageTopic({ topic }: { topic: DebateTopicPublic }) {
  return (
    <div
      style={{
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(6px, 1vw, 12px)",
      }}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <CategoryChip label={topic.category} dark />
        <DifficultyPill difficulty={topic.difficulty} dark />
      </div>
      <div
        style={{
          fontSize: "clamp(26px, min(4.2vw, 7vh), 64px)",
          fontWeight: 900,
          lineHeight: 1.06,
          letterSpacing: "-0.02em",
          color: PALETTE.feltText,
          maxWidth: "min(1180px, 94vw)",
        }}
      >
        {topic.motion}
      </div>
      {topic.context ? (
        <div
          style={{
            fontSize: "clamp(14px, 1.5vw, 24px)",
            fontWeight: 600,
            color: PALETTE.feltMuted,
            maxWidth: "min(900px, 86vw)",
          }}
        >
          {topic.context}
        </div>
      ) : null}
    </div>
  );
}

function StageQueueBar({ queue, currentIndex }: { queue: DebateQueueEntry[]; currentIndex: number }) {
  if (queue.length === 0) return null;
  return (
    <div
      style={{
        display: "flex",
        gap: "clamp(4px, 0.7vw, 10px)",
        width: "min(1000px, 88vw)",
        margin: "0 auto",
      }}
    >
      {queue.map((entry, index) => {
        const color = entry.stance === "agree" ? PALETTE.sage : PALETTE.terracotta;
        const isCurrent = index === currentIndex;
        const done = entry.status === "judged";
        return (
          <div
            key={`${entry.entityId}-${index}`}
            style={{
              flex: 1,
              height: isCurrent ? "clamp(12px, 1.4vw, 22px)" : "clamp(8px, 0.9vw, 14px)",
              borderRadius: 999,
              background: done ? PALETTE.feltBorder : color,
              opacity: done ? 0.8 : isCurrent ? 1 : 0.4,
              border: isCurrent ? `2px solid ${PALETTE.feltText}` : "none",
            }}
          />
        );
      })}
    </div>
  );
}

function StageRoomSplit({
  split,
  fluid = false,
}: {
  split: DebateRoomSplit;
  fluid?: boolean;
}) {
  const total = split.total;
  const agreeWidth = total > 0 ? (split.agreeCount / total) * 100 : 50;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        width: fluid ? "100%" : "min(860px, 86vw)",
        margin: fluid ? 0 : "0 auto",
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "clamp(12px, 1.3vw, 20px)",
          fontWeight: 800,
        }}
      >
        <span style={{ color: "#9BE8CB", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <ThumbsUp size={16} /> {split.agreeCount} Agree
        </span>
        <span style={{ color: PALETTE.feltMuted }}>
          {total > 0 ? `${split.agreePercent}% agreed` : "No sides yet"}
        </span>
        <span
          style={{ color: "#FFAD95", display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          {split.disagreeCount} Disagree <ThumbsDown size={16} />
        </span>
      </div>
      <div
        style={{
          height: "clamp(12px, 1.5vw, 22px)",
          borderRadius: 999,
          overflow: "hidden",
          background: "rgba(255,255,255,0.08)",
          border: `1px solid ${PALETTE.feltBorder}`,
          display: "flex",
        }}
      >
        {total > 0 ? (
          <>
            <div style={{ width: `${agreeWidth}%`, background: PALETTE.sage, height: "100%" }} />
            <div
              style={{
                width: `${100 - agreeWidth}%`,
                background: PALETTE.terracotta,
                height: "100%",
              }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function StageResultCard({ result }: { result: DebateVerdictPublic }) {
  const stanceColor = result.stance === "agree" ? PALETTE.sage : PALETTE.terracotta;
  const partialVote = result.totalVotes < result.eligibleVoterCount;
  const unanimousDrop = !partialVote && result.unanimous && result.passed;
  const stampColor = unanimousDrop
    ? STAGE_UNANIMOUS_INK
    : result.passed
      ? STAGE_VALID_INK
      : STAGE_INVALID_INK;
  return (
    <div
      className="debate-felt-card"
      style={{
        padding: "clamp(12px, 1.5vw, 20px)",
        borderLeft: `6px solid ${stanceColor}`,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <AvatarBadge color={result.avatarColor} icon={result.avatarIcon} size={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: "clamp(16px, 1.9vw, 26px)",
              fontWeight: 900,
              color: PALETTE.feltText,
              lineHeight: 1.12,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {result.label}
          </div>
          <div
            style={{
              fontSize: "clamp(11px, 1.1vw, 16px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
            }}
          >
            {result.kind === "team" ? `${result.speakerNickname} · ` : ""}
            {partialVote
              ? `${result.totalVotes} of ${result.eligibleVoterCount} voted`
              : `${result.validPercent}% valid`}
          </div>
        </div>
        <StanceBadge stance={result.stance} dark />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          className="debate-chip"
          style={{
            background: "rgba(18, 16, 14, 0.78)",
            border: `1px solid ${stampColor}`,
            color: stampColor,
            fontSize: "clamp(10px, 1vw, 14px)",
          }}
        >
          {result.totalVotes === 0
            ? "NO VOTES CAST"
            : partialVote
              ? result.passed
                ? "PARTIAL VOTE · VALID"
                : "PARTIAL VOTE · NOT BUYING IT"
              : unanimousDrop
                ? "UNANIMOUS MIC-DROP"
                : result.passed
                  ? "VALID"
                  : "NOT BUYING IT"}
        </span>
        <span
          style={{
            fontSize: "clamp(11px, 1.1vw, 16px)",
            fontWeight: 800,
            color: PALETTE.feltMuted,
          }}
        >
          {partialVote
            ? `${result.totalVotes} of ${result.eligibleVoterCount} voted · ${result.validCount} Valid · ${result.invalidCount} Not Buying It`
            : `${result.validCount} Valid · ${result.invalidCount} Not Buying It`}
        </span>
        <span
          className="debate-tabular"
          style={{
            marginLeft: "auto",
            fontSize: "clamp(18px, 2.2vw, 30px)",
            fontWeight: 900,
            color: PALETTE.gold,
          }}
        >
          +{result.pointsAwarded}
        </span>
      </div>
    </div>
  );
}

export function StageView({
  view,
  participants,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<DebateView>) {
  const speakingTimer = useGameTimer(
    timers,
    serverNow,
    "speaking",
    view.config.speakDurationSec,
    view.paused,
  );
  const topic = view.topic;
  const speaker = view.currentSpeaker;
  const stanceColor = speaker?.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage;

  let body: ReactNode;

  if (view.phase === "stance") {
    body = (
      <>
        {topic ? <StageTopic topic={topic} /> : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 46%), 1fr))",
            gap: "clamp(10px, 1.4vw, 20px)",
            width: "min(1120px, 94vw)",
            margin: "0 auto",
          }}
        >
          {view.entities.map((entity) => {
            const locked = view.lockedEntityIds.includes(entity.entityId);
            return (
              <div
                key={entity.entityId}
                className="debate-felt-card"
                style={{
                  padding: "clamp(10px, 1.2vw, 16px)",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  borderColor: locked
                    ? "rgba(217, 155, 38, 0.45)"
                    : PALETTE.feltBorder,
                  background: locked ? "rgba(217, 155, 38, 0.1)" : PALETTE.feltCard,
                }}
              >
                {entity.kind === "team" ? (
                  <span
                    style={{
                      width: "clamp(44px, 5vw, 72px)",
                      height: "clamp(44px, 5vw, 72px)",
                      borderRadius: 18,
                      background: entity.teamColor ?? PALETTE.cobalt,
                      flexShrink: 0,
                      boxShadow: "0 6px 18px rgba(0,0,0,0.35)",
                    }}
                  />
                ) : (
                  <AvatarBadge
                    color={entity.avatarColor}
                    icon={entity.avatarIcon}
                    size={48}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: "clamp(18px, 2.2vw, 34px)",
                      fontWeight: 900,
                      color: PALETTE.feltText,
                      lineHeight: 1.1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {entity.label}
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(11px, 1.1vw, 16px)",
                      fontWeight: 800,
                      marginTop: 4,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      color: locked ? PALETTE.gold : PALETTE.feltMuted,
                    }}
                  >
                    {locked ? (
                      <>
                        <Lock size={14} /> LOCKED IN
                      </>
                    ) : (
                      <>
                        <Clock size={14} /> PICKING A SIDE…
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            textAlign: "center",
            fontSize: "clamp(14px, 1.6vw, 24px)",
            fontWeight: 800,
            color: view.allStancesLocked ? "#9BE8CB" : PALETTE.feltMuted,
          }}
        >
          {view.lockedCount} of {view.totalEntities} sides locked in
          {view.allStancesLocked ? " — let the debate begin!" : ""}
        </div>
      </>
    );
  } else if (view.phase === "speaking") {
    const timed = view.config.speakDurationSec > 0;
    const urgent = !speakingTimer.paused && speakingTimer.remainingMs <= 10000;
    const progress =
      speakingTimer.totalMs > 0
        ? Math.max(0, Math.min(1, speakingTimer.remainingMs / speakingTimer.totalMs))
        : 0;

    body = (
      <>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "clamp(6px, 1vw, 12px)" }}>
          <span
            className="debate-chip"
            style={{
              background: "rgba(47, 93, 168, 0.35)",
              color: "#CBDDF7",
              border: "1px solid rgba(47, 93, 168, 0.65)",
              letterSpacing: "0.18em",
              fontSize: "clamp(11px, 1.2vw, 17px)",
              padding: "5px 14px",
            }}
          >
            <Megaphone size={16} /> ON THE MIC
          </span>

          {speaker ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(12px, 1.8vw, 26px)",
                flexWrap: "wrap",
                justifyContent: "center",
              }}
            >
              <AvatarBadge
                color={speaker.avatarColor}
                icon={speaker.avatarIcon}
                size={68}
                ringColor={stanceColor}
              />
              <div style={{ textAlign: "left" }}>
                <div
                  style={{
                    fontSize: "clamp(26px, min(3.6vw, 6vh), 52px)",
                    fontWeight: 900,
                    lineHeight: 1.04,
                    color: PALETTE.feltText,
                  }}
                >
                  {speaker.label}
                </div>
                <div
                  style={{
                    fontSize: "clamp(14px, 1.6vw, 24px)",
                    fontWeight: 800,
                    color: PALETTE.feltMuted,
                  }}
                >
                  {speaker.kind === "team"
                    ? `${speaker.speakerNickname} speaking for ${speaker.label}`
                    : "Solo debater"}
                </div>
              </div>
              <StanceBadge stance={speaker.stance} dark size="lg" />
            </div>
          ) : null}

          <StageQueueBar queue={view.speakerQueue} currentIndex={view.currentSpeakerIndex} />

          {timed ? (
            <>
              <div
                className={`debate-tabular ${urgent ? "debate-clock-urgent" : ""}`}
                style={{
                  fontSize: "clamp(56px, min(12vw, 19vh), 160px)",
                  fontWeight: 900,
                  lineHeight: 0.95,
                  letterSpacing: "-0.04em",
                  color: urgent ? PALETTE.terracotta : PALETTE.feltText,
                }}
              >
                {formatClock(speakingTimer.remainingMs)}
              </div>
              <div
                style={{
                  width: "min(860px, 84vw)",
                  height: 12,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.1)",
                  border: `1px solid ${PALETTE.feltBorder}`,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${progress * 100}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: urgent ? PALETTE.terracotta : PALETTE.ochre,
                    transition: "width 0.12s linear",
                  }}
                />
              </div>
            </>
          ) : (
            <div
              className="debate-chip"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(16px, 2vw, 30px)",
                padding: "12px 24px",
              }}
            >
              <Clock size={20} /> UNTIMED SPEECH — GM CALLS TIME
            </div>
          )}

          {topic ? (
            <div
              style={{
                maxWidth: "min(1050px, 92vw)",
                fontSize: "clamp(16px, min(2vw, 3.4vh), 30px)",
                fontWeight: 800,
                lineHeight: 1.2,
                color: PALETTE.feltText,
                background: PALETTE.feltCard,
                border: `1px solid ${PALETTE.feltBorder}`,
                borderRadius: 18,
                padding: "clamp(10px, 1.4vw, 20px) clamp(14px, 2vw, 30px)",
              }}
            >
              {topic.motion}
            </div>
          ) : null}
        </div>
      </>
    );
  } else if (view.phase === "judging") {
    const byId = new Map(participants.map((p) => [p.id, p] as const));
    const voters = view.eligibleVoterIds
      .map((id) => byId.get(id))
      .filter((p): p is ParticipantPublic => p !== undefined);
    const progress =
      view.eligibleVoterCount > 0
        ? Math.max(0, Math.min(1, view.votedCount / view.eligibleVoterCount))
        : 0;

    body = (
      <>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "clamp(6px, 1vw, 12px)" }}>
          <span
            className="debate-chip"
            style={{
              background: "rgba(217, 155, 38, 0.2)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(11px, 1.2vw, 17px)",
              padding: "5px 14px",
            }}
          >
            <Gavel size={16} /> VALID OR NOT BUYING IT?
          </span>

          {speaker ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                flexWrap: "wrap",
                justifyContent: "center",
              }}
            >
              <AvatarBadge
                color={speaker.avatarColor}
                icon={speaker.avatarIcon}
                size={56}
                ringColor={stanceColor}
              />
              <div style={{ textAlign: "left" }}>
                <div
                  style={{
                    fontSize: "clamp(22px, min(2.8vw, 4.6vh), 40px)",
                    fontWeight: 900,
                    color: PALETTE.feltText,
                    lineHeight: 1.05,
                  }}
                >
                  {speaker.label}
                </div>
                <div
                  style={{
                    fontSize: "clamp(13px, 1.4vw, 22px)",
                    fontWeight: 700,
                    color: PALETTE.feltMuted,
                  }}
                >
                  {speaker.kind === "team"
                    ? `${speaker.speakerNickname} · ${speaker.label}`
                    : "Solo debater"}
                </div>
              </div>
              <StanceBadge stance={speaker.stance} dark size="lg" />
            </div>
          ) : null}

          {topic ? (
            <div
              style={{
                maxWidth: "min(950px, 90vw)",
                fontSize: "clamp(15px, min(1.7vw, 3vh), 26px)",
                fontWeight: 800,
                color: PALETTE.feltText,
                background: PALETTE.feltCard,
                border: `1px solid ${PALETTE.feltBorder}`,
                borderRadius: 16,
                padding: "10px 20px",
              }}
            >
              {topic.motion}
            </div>
          ) : null}

          <div
            className="debate-tabular"
            style={{
              fontSize: "clamp(48px, min(9vw, 15vh), 112px)",
              fontWeight: 900,
              lineHeight: 0.95,
              color: PALETTE.feltText,
            }}
          >
            {view.votedCount}
            <span style={{ fontSize: "0.4em", color: PALETTE.feltMuted }}>
              {" "}
              / {view.eligibleVoterCount}
            </span>
          </div>
          <div
            style={{
              fontSize: "clamp(13px, 1.5vw, 22px)",
              fontWeight: 800,
              color: PALETTE.feltMuted,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            Verdicts Locked In
          </div>
          <div
            style={{
              width: "min(860px, 84vw)",
              height: 12,
              borderRadius: 999,
              background: "rgba(255,255,255,0.1)",
              border: `1px solid ${PALETTE.feltBorder}`,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${progress * 100}%`,
                height: "100%",
                borderRadius: 999,
                background: PALETTE.cobalt,
                transition: "width 0.2s ease",
              }}
            />
          </div>
        </div>

        {voters.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 30%), 1fr))",
              gap: "clamp(8px, 1.2vw, 16px)",
              width: "min(1080px, 94vw)",
              margin: "0 auto",
            }}
          >
            {voters.map((voter) => {
              const voted = view.votedParticipantIds.includes(voter.id);
              return (
                <div
                  key={voter.id}
                  className="debate-felt-card"
                  style={{
                    padding: "clamp(8px, 1vw, 12px)",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    background: voted ? "rgba(45, 122, 94, 0.16)" : PALETTE.feltCard,
                    borderColor: voted ? "rgba(45, 122, 94, 0.5)" : PALETTE.feltBorder,
                  }}
                >
                  <AvatarBadge color={voter.avatarColor} icon={voter.avatarIcon} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "clamp(13px, 1.5vw, 22px)",
                        fontWeight: 900,
                        color: PALETTE.feltText,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {voter.nickname}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(10px, 1vw, 15px)",
                        fontWeight: 800,
                        color: voted ? "#9BE8CB" : PALETTE.feltMuted,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      {voted ? (
                        <>
                          <Check size={13} /> LOCKED IN
                        </>
                      ) : (
                        <>
                          <Clock size={12} /> JUDGING…
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </>
    );
  } else if (view.phase === "verdict") {
    const verdict = view.verdict;
    if (!verdict) {
      body = null;
    } else {
      const noVotes = verdict.totalVotes < 1;
      const partialVote =
        verdict.totalVotes < verdict.eligibleVoterCount || noVotes;
      const unanimousDrop = !noVotes && !partialVote && verdict.unanimous && verdict.passed;
      const stampColor = noVotes
        ? PALETTE.feltMuted
        : unanimousDrop
          ? STAGE_UNANIMOUS_INK
          : verdict.passed
            ? STAGE_VALID_INK
            : STAGE_INVALID_INK;
      const stampLabel = noVotes
        ? "NO VOTES CAST"
        : partialVote
          ? verdict.passed
            ? "PARTIAL VOTE · VALID"
            : "PARTIAL VOTE · NOT BUYING IT"
          : unanimousDrop
            ? "UNANIMOUS MIC-DROP!"
            : verdict.passed
              ? "VALID ARGUMENT"
              : "NOT BUYING IT";
      const StampIcon = noVotes ? Gavel : unanimousDrop ? Sparkles : verdict.passed ? CheckCircle2 : XCircle;
      const validWidth = verdict.totalVotes > 0 ? verdict.validPercent : 0;

      body = (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(8px, 1.2vw, 16px)",
            textAlign: "center",
            maxWidth: "100%",
            overflow: "hidden",
          }}
        >
          <div className="debate-stamp-frame">
            <div
              className="debate-stamp"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
                padding: "clamp(8px, 1vw, 14px) clamp(18px, 2.2vw, 34px)",
                borderRadius: 20,
                border: `4px solid ${stampColor}`,
                background: "rgba(28, 24, 21, 0.72)",
                color: stampColor,
                fontSize: "clamp(22px, min(3.4vw, 5.4vh), 48px)",
                fontWeight: 900,
                letterSpacing: "0.02em",
                boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
              }}
            >
              <StampIcon size={54} strokeWidth={2.5} />
              {stampLabel}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            <AvatarBadge
              color={verdict.avatarColor}
              icon={verdict.avatarIcon}
              size={52}
              ringColor={stampColor}
            />
            <div style={{ textAlign: "left" }}>
              <div
                style={{
                  fontSize: "clamp(20px, min(2.6vw, 4.4vh), 36px)",
                  fontWeight: 900,
                  color: PALETTE.feltText,
                  lineHeight: 1.05,
                }}
              >
                {verdict.label}
              </div>
              <div
                style={{
                  fontSize: "clamp(13px, 1.4vw, 22px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                }}
              >
                {verdict.kind === "team"
                  ? `${verdict.speakerNickname} · ${verdict.teamName ?? verdict.label}`
                  : "Solo debater"}
              </div>
            </div>
            <StanceBadge stance={verdict.stance} dark size="lg" />
          </div>

          {topic ? (
            <div
              style={{
                maxWidth: "min(960px, 90vw)",
                fontSize: "clamp(13px, min(1.5vw, 2.6vh), 22px)",
                fontWeight: 700,
                color: PALETTE.feltMuted,
              }}
            >
              {topic.motion}
            </div>
          ) : null}

          <div
            className="debate-felt-card"
            style={{
              padding: "clamp(12px, 1.5vw, 20px)",
              width: "min(980px, 92vw)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              className="debate-tabular"
              style={{
                fontSize: "clamp(40px, min(7vw, 12vh), 88px)",
                fontWeight: 900,
                lineHeight: 0.95,
                color: stampColor,
              }}
            >
              {partialVote
                ? `${verdict.totalVotes} of ${verdict.eligibleVoterCount} voted`
                : `${verdict.validPercent}%`}
            </div>
            <div
              style={{
                height: "clamp(12px, 1.4vw, 20px)",
                borderRadius: 999,
                overflow: "hidden",
                background: "rgba(255,255,255,0.08)",
                border: `1px solid ${PALETTE.feltBorder}`,
                display: "flex",
              }}
            >
              {verdict.totalVotes > 0 ? (
                <>
                  <div
                    className="debate-grow-bar"
                    style={{ width: `${validWidth}%`, background: PALETTE.sage, height: "100%" }}
                  />
                  <div
                    style={{
                      width: `${100 - validWidth}%`,
                      background: PALETTE.terracotta,
                      height: "100%",
                    }}
                  />
                </>
              ) : null}
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                fontSize: "clamp(14px, 1.6vw, 24px)",
                fontWeight: 800,
              }}
            >
              <span style={{ color: "#9BE8CB", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={20} /> {verdict.validCount} Valid
              </span>
              <span
                style={{
                  color: PALETTE.gold,
                  fontSize: "clamp(18px, 2.4vw, 36px)",
                  fontWeight: 900,
                }}
              >
                +{verdict.pointsAwarded} pts
              </span>
              <span style={{ color: "#FFAD95", display: "inline-flex", alignItems: "center", gap: 6 }}>
                <XCircle size={20} /> {verdict.invalidCount} Not Buying It
              </span>
            </div>
            {verdict.totalVotes < verdict.eligibleVoterCount ? (
              <div
                style={{
                  fontSize: "clamp(12px, 1.3vw, 18px)",
                  fontWeight: 800,
                  color: PALETTE.feltMuted,
                }}
              >
                {verdict.totalVotes} of {verdict.eligibleVoterCount} voted · {verdict.validCount}{" "}
                Valid · {verdict.invalidCount} Not Buying It
              </div>
            ) : null}
            {verdict.voters.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                  justifyContent: "center",
                }}
              >
                {verdict.voters.map((voter) => {
                  const valid = voter.vote === "valid";
                  return (
                    <span
                      key={voter.voterId}
                      className="debate-chip"
                      style={{
                        background: valid
                          ? "rgba(45, 122, 94, 0.28)"
                          : "rgba(224, 90, 58, 0.24)",
                        color: valid ? "#9BE8CB" : "#FFAD95",
                        border: `1px solid ${
                          valid ? "rgba(45, 122, 94, 0.55)" : "rgba(224, 90, 58, 0.45)"
                        }`,
                        padding: "5px 12px 5px 6px",
                        fontSize: "clamp(12px, 1.3vw, 18px)",
                      }}
                    >
                      <AvatarBadge
                        color={voter.avatarColor}
                        icon={voter.avatarIcon}
                        size={26}
                      />
                      <span style={{ color: PALETTE.feltText }}>{voter.voterNickname}</span>
                      {valid ? <Check size={15} /> : <X size={15} />}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      );
    }
  } else if (view.phase === "round_summary") {
    // Two-column recap bounded to a single 1280x800 Big Screen viewport:
    // top bar (68px) + shell padding/header chrome (~118px) is subtracted so
    // the TV page never scrolls vertically.
    body = (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.08fr) minmax(0, 0.92fr)",
          gridTemplateRows: "minmax(0, 1fr)",
          gap: "clamp(10px, 1.5vw, 22px)",
          alignItems: "stretch",
          width: "100%",
          minHeight: 0,
          maxHeight: "calc(100dvh - 190px)",
          padding: "0 6px 6px 0",
          overflow: "hidden",
        }}
      >
        {/* Left column: recap chip, room split, MVP and matchup results */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "clamp(8px, 1.1vw, 14px)",
            minHeight: 0,
            minWidth: 0,
            overflowY: "auto",
            paddingRight: 4,
          }}
        >
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <span
              className="debate-chip"
              style={{
                background: "rgba(47, 93, 168, 0.35)",
                color: "#CBDDF7",
                border: "1px solid rgba(47, 93, 168, 0.65)",
                letterSpacing: "0.16em",
                fontSize: "clamp(12px, 1.3vw, 18px)",
                padding: "7px 16px",
              }}
            >
              <Scale size={15} /> ROUND {view.roundNumber} RECAP
            </span>
          </div>

          {view.roomSplit ? <StageRoomSplit split={view.roomSplit} fluid /> : null}

          {view.roundMvp ? (
            <div
              className="debate-felt-card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "clamp(10px, 1.3vw, 18px)",
                width: "100%",
                background: "rgba(217, 155, 38, 0.16)",
                borderColor: "rgba(217, 155, 38, 0.5)",
              }}
            >
              <Crown size={32} color={PALETTE.ochre} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: "clamp(11px, 1.1vw, 16px)",
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: PALETTE.gold,
                  }}
                >
                  Round MVP
                </div>
                <div
                  style={{
                    fontSize: "clamp(18px, 2.2vw, 32px)",
                    fontWeight: 900,
                    color: PALETTE.feltText,
                    lineHeight: 1.12,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {view.roundMvp.label}
                  {view.roundMvp.label !== view.roundMvp.speakerNickname
                    ? ` · ${view.roundMvp.speakerNickname}`
                    : ""}
                </div>
              </div>
              <span
                className="debate-tabular"
                style={{
                  fontSize: "clamp(22px, 2.6vw, 40px)",
                  fontWeight: 900,
                  color: PALETTE.gold,
                  flexShrink: 0,
                }}
              >
                +{view.roundMvp.points}
              </span>
            </div>
          ) : null}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))",
              gap: "clamp(8px, 1vw, 14px)",
            }}
          >
            {view.roundResults.map((result, index) => (
              <StageResultCard key={`${result.entityId}-${index}`} result={result} />
            ))}
          </div>
        </div>

        {/* Right column: standings, scrolling inside its own bounded card */}
        <div
          className="debate-felt-card"
          style={{
            padding: "clamp(12px, 1.4vw, 20px)",
            minHeight: 0,
            minWidth: 0,
            maxHeight: "100%",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  } else {
    body = (
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(14px, 2vw, 26px)" }}>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Trophy size={64} color={PALETTE.ochre} />
          <span
            className="debate-chip"
            style={{
              background: "rgba(217, 155, 38, 0.2)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.2em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            FINAL PODIUM
          </span>
          <div
            style={{
              fontSize: "clamp(42px, 6.4vw, 96px)",
              fontWeight: 900,
              lineHeight: 1.02,
              color: PALETTE.feltText,
            }}
          >
            {view.podium?.winnerLabel ?? "Game Over"}
          </div>
          {view.podium?.summary ? (
            <div
              style={{
                fontSize: "clamp(16px, 1.9vw, 28px)",
                fontWeight: 700,
                color: PALETTE.feltMuted,
              }}
            >
              {view.podium.summary}
            </div>
          ) : null}
        </div>

        {view.roomSplit ? <StageRoomSplit split={view.roomSplit} /> : null}

        {view.podium?.highlights && view.podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(190px, 100%), 1fr))",
              gap: "clamp(10px, 1.4vw, 18px)",
            }}
          >
            {view.podium.highlights.map((highlight) => (
              <div
                key={highlight.label}
                className="debate-felt-card"
                style={{ padding: "clamp(12px, 1.5vw, 22px)" }}
              >
                <div
                  style={{
                    fontSize: "clamp(10px, 1.1vw, 14px)",
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: PALETTE.feltMuted,
                  }}
                >
                  {highlight.label}
                </div>
                <div
                  style={{
                    fontSize: "clamp(18px, 2.2vw, 30px)",
                    fontWeight: 900,
                    color: PALETTE.feltText,
                    marginTop: 4,
                  }}
                >
                  {highlight.value}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div
          className="debate-felt-card"
          style={{ padding: "clamp(16px, 2.2vw, 32px)" }}
        >
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  }

  return (
    <StageShell view={view}>
      {body}
    </StageShell>
  );
}
