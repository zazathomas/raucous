import type { ParticipantPublic } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Crown,
  Gavel,
  Lock,
  Megaphone,
  Mic,
  Pause,
  Play,
  Scale,
  ShieldAlert,
  SkipForward,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type {
  DebateAction,
  DebateRoomSplit,
  DebateVerdictPublic,
  DebateView,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  DebateStyles,
  DifficultyPill,
  StanceBadge,
  StandingsBoard,
  useGameTimer,
} from "./primitives.js";
import { PALETTE, UNANIMOUS_INK } from "./theme.js";

function ModeratorScope({ children }: { children: ReactNode }) {
  return (
    <div
      className="debate-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <DebateStyles />
      {children}
    </div>
  );
}

function SplitBar({ split }: { split: DebateRoomSplit }) {
  const total = split.total;
  const agreeWidth = total > 0 ? (split.agreeCount / total) * 100 : 50;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 800,
          color: PALETTE.muted,
        }}
      >
        <span style={{ color: PALETTE.sage }}>
          <ThumbsUp size={12} style={{ verticalAlign: "-2px" }} /> {split.agreeCount} Agree
        </span>
        <span>{total > 0 ? `${split.agreePercent}% agreed` : "No sides"}</span>
        <span style={{ color: PALETTE.terracotta }}>
          {split.disagreeCount} Disagree{" "}
          <ThumbsDown size={12} style={{ verticalAlign: "-2px" }} />
        </span>
      </div>
      <div
        style={{
          height: 10,
          borderRadius: 999,
          overflow: "hidden",
          background: PALETTE.cardAlt,
          border: `1px solid ${PALETTE.border}`,
          display: "flex",
        }}
      >
        {total > 0 ? (
          <>
            <div style={{ width: `${agreeWidth}%`, background: PALETTE.sage, height: "100%" }} />
            <div
              style={{ width: `${100 - agreeWidth}%`, background: PALETTE.terracotta, height: "100%" }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function ModeratorResultRow({ result }: { result: DebateVerdictPublic }) {
  const stanceColor = result.stance === "agree" ? PALETTE.sage : PALETTE.terracotta;
  const partialVote = result.totalVotes < result.eligibleVoterCount;
  return (
    <div
      style={{
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        borderLeft: `5px solid ${stanceColor}`,
        borderRadius: 14,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <AvatarBadge color={result.avatarColor} icon={result.avatarIcon} size={32} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 900 }}>{result.label}</div>
          <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {result.kind === "team" ? `${result.speakerNickname} · ` : ""}
            {partialVote
              ? `${result.totalVotes} of ${result.eligibleVoterCount} voted · ${result.validCount} Valid · ${result.invalidCount} Not Buying It`
              : `${result.validPercent}% valid · ${result.validCount} valid / ${result.invalidCount} not buying`}
          </div>
        </div>
        <StanceBadge stance={result.stance} />
        <span className="debate-tabular" style={{ fontSize: 17, fontWeight: 900 }}>
          +{result.pointsAwarded}
        </span>
      </div>
      {result.voters.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {result.voters.map((voter) => (
            <span
              key={voter.voterId}
              className="debate-chip"
              style={{
                background: voter.vote === "valid" ? PALETTE.sageSoft : PALETTE.terracottaSoft,
                color: voter.vote === "valid" ? PALETTE.sage : PALETTE.rust,
                border: `1px solid ${
                  voter.vote === "valid" ? PALETTE.sageBorder : PALETTE.terracottaBorder
                }`,
                fontSize: 10,
                padding: "2px 8px",
              }}
            >
              {voter.voterNickname} {voter.vote === "valid" ? <Check size={11} /> : <X size={11} />}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function ModeratorView({
  view,
  participants,
  timers,
  leaderboard,
  dispatch: rawDispatch,
  serverNow,
}: GameViewProps<DebateView, DebateAction>) {
  void participants;
  const phaseKey = `${view.phase}:${view.roundNumber}:${view.currentSpeakerIndex}`;
  const lastPhaseKeyRef = useRef(phaseKey);
  const phaseEnteredAtRef = useRef(0);
  const pendingAdvanceRef = useRef<string | null>(null);
  const advanceUnlockRef = useRef<number | null>(null);
  if (lastPhaseKeyRef.current !== phaseKey) {
    lastPhaseKeyRef.current = phaseKey;
    phaseEnteredAtRef.current = Date.now();
    pendingAdvanceRef.current = null;
    if (advanceUnlockRef.current !== null) {
      window.clearTimeout(advanceUnlockRef.current);
      advanceUnlockRef.current = null;
    }
  }
  useEffect(() => {
    return () => {
      if (advanceUnlockRef.current !== null) window.clearTimeout(advanceUnlockRef.current);
    };
  }, []);
  const dispatch = (action: DebateAction) => {
    if (action.type === "gm_next" || action.type === "finish_speaking") {
      if (Date.now() - phaseEnteredAtRef.current < 350) return;
      if (pendingAdvanceRef.current === phaseKey) return;
      pendingAdvanceRef.current = phaseKey;
      if (advanceUnlockRef.current !== null) window.clearTimeout(advanceUnlockRef.current);
      advanceUnlockRef.current = window.setTimeout(() => {
        pendingAdvanceRef.current = null;
        advanceUnlockRef.current = null;
      }, 1200);
    }
    rawDispatch(action);
  };
  const speakingTimer = useGameTimer(
    timers,
    serverNow,
    "speaking",
    view.config.speakDurationSec,
    view.paused,
  );
  const judgingTimer = useGameTimer(
    timers,
    serverNow,
    "judging",
    view.config.judgeDurationSec,
    view.paused,
  );
  const topic = view.topic;

  const header = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: PALETTE.cobaltSoft,
        border: `1px solid ${PALETTE.cobaltBorder}`,
        borderRadius: 16,
        padding: "10px 12px",
      }}
    >
      <span
        style={{
          width: 34,
          height: 34,
          borderRadius: 12,
          background: PALETTE.cobalt,
          color: "#FFFFFF",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <ShieldAlert size={18} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: PALETTE.cobalt }}>
          Debate Host Desk
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
          {view.config.mode === "teams" ? "Teams" : "Solo"} · {view.entities.length}{" "}
          {view.entities.length === 1 ? "side" : "sides"}
        </div>
      </div>
      {view.paused ? (
        <span
          className="debate-chip"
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

  let content: ReactNode;

  if (view.phase === "stance") {
    const picks = view.moderatorStances ?? [];
    content = (
      <>
        <div
          className="debate-card"
          style={{
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            borderTop: `5px solid ${PALETTE.cobalt}`,
          }}
        >
          {topic ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "center", textAlign: "center" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
                <CategoryChip label={topic.category} />
                <DifficultyPill difficulty={topic.difficulty} />
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.12 }}>{topic.motion}</div>
              {topic.context ? (
                <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
                  {topic.context}
                </div>
              ) : null}
            </div>
          ) : null}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <span>Live stance picks (host-only preview)</span>
            <span className="debate-tabular">
              {view.lockedCount} / {view.totalEntities} locked
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 8,
            }}
          >
            {picks.map((pick) => (
              <div
                key={pick.entityId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: PALETTE.cardAlt,
                  border: `1px solid ${
                    pick.stance === "agree"
                      ? PALETTE.sageBorder
                      : pick.stance === "disagree"
                        ? PALETTE.terracottaBorder
                        : PALETTE.border
                  }`,
                  borderRadius: 14,
                  padding: "8px 10px",
                }}
              >
                {pick.teamColor ? (
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 8,
                      background: pick.teamColor,
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <AvatarBadge color={pick.avatarColor} icon={pick.avatarIcon} size={26} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {pick.label}
                  </div>
                  {pick.stance ? (
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: pick.stance === "agree" ? PALETTE.sage : PALETTE.rust,
                      }}
                    >
                      {pick.stance === "agree" ? "AGREE" : "DISAGREE"}
                    </div>
                  ) : (
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: PALETTE.muted,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 3,
                      }}
                    >
                      <Lock size={10} /> Waiting
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="debate-btn debate-btn-ghost"
                  title="Flip to Devil's Advocate"
                  aria-label={`Flip ${pick.label} to Devil's Advocate`}
                  onClick={() => dispatch({ type: "gm_flip_stance", targetId: pick.entityId })}
                  style={{
                    padding: "5px 7px",
                    minWidth: 40,
                    minHeight: 40,
                    borderRadius: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ArrowLeftRight size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 10 }}>
          <button
            type="button"
            className="debate-btn debate-btn-ghost"
            onClick={() => dispatch({ type: "gm_skip_topic" })}
            style={{
              minHeight: 58,
              fontSize: 15,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <SkipForward size={16} /> Skip Topic
          </button>
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              minHeight: 58,
              fontSize: 16,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Mic size={17} /> Start Speeches
          </button>
        </div>
      </>
    );
  } else if (view.phase === "speaking") {
    const speaker = view.currentSpeaker;
    const timed = view.config.speakDurationSec > 0;
    const stanceColor = speaker?.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage;
    content = (
      <>
        <div
          className="debate-card"
          style={{
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            borderTop: `5px solid ${stanceColor}`,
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
              className="debate-chip"
              style={{
                background: PALETTE.cobaltSoft,
                color: PALETTE.cobalt,
                border: `1px solid ${PALETTE.cobaltBorder}`,
              }}
            >
              <Megaphone size={12} /> ON THE MIC
            </span>
            {speaker ? <StanceBadge stance={speaker.stance} /> : null}
          </div>

          {speaker ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <AvatarBadge
                color={speaker.avatarColor}
                icon={speaker.avatarIcon}
                size={48}
                ringColor={stanceColor}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 19, fontWeight: 900 }}>{speaker.label}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                  {speaker.kind === "team"
                    ? `${speaker.speakerNickname} on the mic`
                    : "Solo debater"}
                </div>
              </div>
              <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
                #{Math.max(0, view.currentSpeakerIndex) + 1} / {view.speakerQueue.length}
              </span>
            </div>
          ) : null}

          {topic ? (
            <div
              style={{
                fontSize: 15,
                fontWeight: 800,
                lineHeight: 1.2,
                textAlign: "center",
                background: PALETTE.cardAlt,
                border: `1px dashed ${PALETTE.borderStrong}`,
                borderRadius: 14,
                padding: "8px 10px",
              }}
            >
              {topic.motion}
            </div>
          ) : null}

          {timed ? (
            <CountdownDisplay
              remainingMs={speakingTimer.remainingMs}
              totalMs={speakingTimer.totalMs}
              paused={speakingTimer.paused}
              size={34}
              accent={stanceColor}
            />
          ) : (
            <div
              style={{
                textAlign: "center",
                fontSize: 13,
                fontWeight: 700,
                color: PALETTE.muted,
                background: PALETTE.cardAlt,
                borderRadius: 12,
                padding: "8px 10px",
              }}
            >
              Untimed speech — advance when the debater wraps up.
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {(() => {
              // Only offer sides that have not already spoken and been judged
              // this round (R5-19, mirrors PlayerView's GmDrawer).
              const spokenIds = new Set<string>([
                ...view.roundResults.map((result) => result.entityId),
                ...view.speakerQueue
                  .filter((entry) => entry.status === "judged")
                  .map((entry) => entry.entityId),
              ]);
              const available = view.entities.filter(
                (entity) => !spokenIds.has(entity.entityId),
              );
              if (available.length === 0) {
                return (
                  <span style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                    Every side has already spoken this round.
                  </span>
                );
              }
              return available.map((entity) => (
                <button
                  key={entity.entityId}
                  type="button"
                  className="debate-btn debate-btn-ghost"
                  onClick={() => dispatch({ type: "gm_flip_stance", targetId: entity.entityId })}
                  style={{
                    padding: "6px 10px",
                    fontSize: 11,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <ArrowLeftRight size={12} /> Flip {entity.label}
                </button>
              ));
            })()}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {timed ? (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => dispatch({ type: "gm_pause_toggle" })}
              style={{ minHeight: 52, fontSize: 14 }}
            >
              {view.paused ? <Play size={15} /> : <Pause size={15} />}{" "}
              {view.paused ? "Resume Timer" : "Pause Timer"}
            </button>
          ) : (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_topic" })}
              style={{ minHeight: 52, fontSize: 14 }}
            >
              <SkipForward size={15} /> Skip Topic
            </button>
          )}
          {timed ? (
            <button
              type="button"
              className="debate-btn debate-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_topic" })}
              style={{ minHeight: 52, fontSize: 14 }}
            >
              <SkipForward size={15} /> Skip Topic
            </button>
          ) : null}
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              minHeight: 52,
              fontSize: 15,
              gridColumn: timed ? "1 / -1" : "auto",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Gavel size={16} /> Open Validity Vote
          </button>
        </div>
      </>
    );
  } else if (view.phase === "judging") {
    const speaker = view.currentSpeaker;
    const tally = view.moderatorTally;
    const stanceColor = speaker?.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage;
    content = (
      <>
        <div
          className="debate-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            borderTop: `5px solid ${stanceColor}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span
              className="debate-chip"
              style={{
                background: PALETTE.cobaltSoft,
                color: PALETTE.cobalt,
                border: `1px solid ${PALETTE.cobaltBorder}`,
              }}
            >
              <Gavel size={12} /> VALID OR NOT BUYING IT? — LIVE TALLY
            </span>
            <span className="debate-tabular" style={{ fontSize: 13, fontWeight: 900 }}>
              {Math.max(0, Math.ceil(judgingTimer.remainingMs / 1000))}s
            </span>
          </div>

          {speaker ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <AvatarBadge
                color={speaker.avatarColor}
                icon={speaker.avatarIcon}
                size={44}
                ringColor={stanceColor}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 900 }}>{speaker.label}</div>
                <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                  {speaker.kind === "team"
                    ? `${speaker.speakerNickname} · ${speaker.label}`
                    : "On the mic"}
                </div>
              </div>
              <StanceBadge stance={speaker.stance} />
            </div>
          ) : null}

          {topic ? (
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                textAlign: "center",
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 12,
                padding: "8px 10px",
              }}
            >
              {topic.motion}
            </div>
          ) : null}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 12,
                fontWeight: 800,
                color: PALETTE.muted,
              }}
            >
              <span>Votes in</span>
              <span className="debate-tabular">
                {view.votedCount} / {view.eligibleVoterCount}
              </span>
            </div>
            <div
              style={{
                height: 9,
                borderRadius: 999,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${
                    view.eligibleVoterCount > 0
                      ? Math.min(100, (view.votedCount / view.eligibleVoterCount) * 100)
                      : 0
                  }%`,
                  height: "100%",
                  background: PALETTE.cobalt,
                }}
              />
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 10,
            }}
          >
            <div
              style={{
                background: PALETTE.sageSoft,
                border: `1px solid ${PALETTE.sageBorder}`,
                borderRadius: 14,
                padding: "12px 14px",
                textAlign: "center",
              }}
            >
              <div
                className="debate-tabular"
                style={{ fontSize: 30, fontWeight: 900, color: PALETTE.sage, lineHeight: 1 }}
              >
                {tally?.validCount ?? 0}
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: PALETTE.sage, marginTop: 4 }}>
                <ThumbsUp size={12} style={{ verticalAlign: "-2px" }} /> VALID
              </div>
            </div>
            <div
              style={{
                background: PALETTE.terracottaSoft,
                border: `1px solid ${PALETTE.terracottaBorder}`,
                borderRadius: 14,
                padding: "12px 14px",
                textAlign: "center",
              }}
            >
              <div
                className="debate-tabular"
                style={{ fontSize: 30, fontWeight: 900, color: PALETTE.rust, lineHeight: 1 }}
              >
                {tally?.invalidCount ?? 0}
              </div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: PALETTE.rust,
                  marginTop: 4,
                }}
              >
                <ThumbsDown size={12} style={{ verticalAlign: "-2px" }} /> NOT BUYING IT
              </div>
            </div>
          </div>

          {tally && tally.votes.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {tally.votes.map((vote) => (
                <span
                  key={vote.voterId}
                  className="debate-chip"
                  style={{
                    background: vote.vote === "valid" ? PALETTE.sageSoft : PALETTE.terracottaSoft,
                    color: vote.vote === "valid" ? PALETTE.sage : PALETTE.rust,
                    border: `1px solid ${
                      vote.vote === "valid" ? PALETTE.sageBorder : PALETTE.terracottaBorder
                    }`,
                    fontSize: 11,
                  }}
                >
                  {vote.vote === "valid" ? <Check size={12} /> : <X size={12} />}
                  {vote.voterNickname}
                  {vote.teamName ? ` (${vote.teamName})` : ""}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, textAlign: "center" }}>
              No votes cast yet — players are deciding.
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button
            type="button"
            className="debate-btn debate-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{ minHeight: 54, fontSize: 14 }}
          >
            {view.paused ? <Play size={15} /> : <Pause size={15} />}{" "}
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </button>
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{ minHeight: 54, fontSize: 15 }}
          >
            Reveal Verdict
          </button>
        </div>
      </>
    );
  } else if (view.phase === "verdict") {
    const verdict = view.verdict;
    if (!verdict) {
      content = (
        <div
          className="debate-card"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ textAlign: "center", color: PALETTE.muted, fontWeight: 600 }}>
            Tallying the room…
          </div>
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "14px 16px",
              fontSize: 16,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {view.hasNextSpeaker ? "Next Speaker" : "Round Recap"} <ChevronRight size={18} />
          </button>
        </div>
      );
    } else {
      const noVotes = verdict.totalVotes < 1;
      const partialVote =
        verdict.totalVotes < verdict.eligibleVoterCount || noVotes;
      const unanimousDrop = !noVotes && !partialVote && verdict.unanimous && verdict.passed;
      const stampColor = noVotes
        ? PALETTE.muted
        : unanimousDrop
          ? UNANIMOUS_INK
          : verdict.passed
            ? PALETTE.sage
            : PALETTE.rust;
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
      const hasMore = view.hasNextSpeaker;
      content = (
        <div
          className="debate-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            borderTop: `5px solid ${stampColor}`,
          }}
        >
          <div
            style={{
              alignSelf: "center",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 16px",
              borderRadius: 16,
              border: `3px solid ${stampColor}`,
              color: stampColor,
              fontSize: 19,
              fontWeight: 900,
            }}
          >
            <StampIcon size={22} /> {stampLabel}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AvatarBadge color={verdict.avatarColor} icon={verdict.avatarIcon} size={40} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 900 }}>{verdict.label}</div>
              <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                {verdict.kind === "team" ? `${verdict.speakerNickname} · ` : ""}
                {partialVote ? (
                  `${verdict.totalVotes} of ${verdict.eligibleVoterCount} voted · ${verdict.validCount} Valid · ${verdict.invalidCount} Not Buying It`
                ) : (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      flexWrap: "wrap",
                    }}
                  >
                    {`${verdict.validPercent}% valid ·`}
                    <Check size={13} aria-hidden="true" />
                    {verdict.validCount}
                    <span aria-hidden="true">/</span>
                    <X size={13} aria-hidden="true" />
                    {verdict.invalidCount}
                  </span>
                )}{" "}
                · <strong>+{verdict.pointsAwarded} pts</strong>
              </div>
            </div>
            <StanceBadge stance={verdict.stance} />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {verdict.voters.map((voter) => (
              <span
                key={voter.voterId}
                className="debate-chip"
                style={{
                  background: voter.vote === "valid" ? PALETTE.sageSoft : PALETTE.terracottaSoft,
                  color: voter.vote === "valid" ? PALETTE.sage : PALETTE.rust,
                  border: `1px solid ${
                    voter.vote === "valid" ? PALETTE.sageBorder : PALETTE.terracottaBorder
                  }`,
                  padding: "4px 10px 4px 5px",
                  gap: 6,
                }}
              >
                <AvatarBadge color={voter.avatarColor} icon={voter.avatarIcon} size={22} />
                <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.ink }}>
                  {voter.voterNickname}
                </span>
                {voter.vote === "valid" ? <Check size={12} /> : <X size={12} />}
              </span>
            ))}
          </div>

          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "14px 16px",
              fontSize: 16,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {hasMore ? "Next Speaker" : "Round Recap"} <ChevronRight size={18} />
          </button>
        </div>
      );
    }
  } else if (view.phase === "round_summary") {
    const isFinal = view.roundNumber >= view.totalRounds;
    content = (
      <div
        className="debate-card"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Scale size={19} color={PALETTE.cobalt} />
          <div style={{ fontSize: 18, fontWeight: 900 }}>
            Round {view.roundNumber} Debate Recap
          </div>
        </div>

        {view.roomSplit ? <SplitBar split={view.roomSplit} /> : null}

        {view.roundMvp ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: PALETTE.ochreSoft,
              border: `1px solid ${PALETTE.ochreBorder}`,
              borderRadius: 14,
              padding: "10px 12px",
            }}
          >
            <Crown size={22} color={PALETTE.ochre} />
            <div style={{ flex: 1 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "#8A6012",
                }}
              >
                Round MVP
              </div>
              <div style={{ fontSize: 15, fontWeight: 900 }}>
                {view.roundMvp.label}
                {view.roundMvp.label !== view.roundMvp.speakerNickname
                  ? ` · ${view.roundMvp.speakerNickname}`
                  : ""}
              </div>
            </div>
            <span className="debate-tabular" style={{ fontSize: 19, fontWeight: 900, color: "#8A6012" }}>
              +{view.roundMvp.points}
            </span>
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {view.roundResults.map((result, index) => (
            <ModeratorResultRow key={`${result.entityId}-${index}`} result={result} />
          ))}
        </div>

        <StandingsBoard leaderboard={leaderboard} />

        <button
          type="button"
          className="debate-btn debate-btn-primary"
          onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
          style={{
            width: "100%",
            padding: "14px 16px",
            fontSize: 16,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {isFinal ? "See Final Podium" : "Next Round"}
          <ChevronRight size={18} />
        </button>
      </div>
    );
  } else {
    content = (
      <div
        className="debate-card"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Trophy size={20} color={PALETTE.ochre} />
          <div style={{ fontSize: 18, fontWeight: 900 }}>
            {view.podium?.winnerLabel ?? "Final Podium"}
          </div>
        </div>
        {view.podium?.summary ? (
          <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            {view.podium.summary}
          </div>
        ) : null}
        {view.roomSplit ? <SplitBar split={view.roomSplit} /> : null}
        {view.podium?.highlights && view.podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
              gap: 8,
            }}
          >
            {view.podium.highlights.map((highlight) => (
              <div
                key={highlight.label}
                style={{
                  background: PALETTE.cardAlt,
                  border: `1px solid ${PALETTE.border}`,
                  borderRadius: 14,
                  padding: "10px 12px",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    color: PALETTE.muted,
                  }}
                >
                  {highlight.label}
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>
                  {highlight.value}
                </div>
              </div>
            ))}
          </div>
        ) : null}
        <StandingsBoard leaderboard={leaderboard} />
      </div>
    );
  }

  return (
    <ModeratorScope>
      {header}
      {content}
    </ModeratorScope>
  );
}
