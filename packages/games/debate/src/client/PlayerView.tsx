import type {
  ActiveTimerPublic,
  LeaderboardSnapshot,
  ParticipantPublic,
} from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  Gavel,
  Lock,
  Megaphone,
  Mic,
  Pause,
  Play,
  Scale,
  SkipForward,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

import type {
  DebateAction,
  DebateRoomSplit,
  DebateStance,
  DebateTopicPublic,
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
  useWakeLock,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE, UNANIMOUS_INK } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Shared local pieces                                                        */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="debate-scope"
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
      <DebateStyles />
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
      className="debate-card"
      style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, ...style }}
    >
      {children}
    </div>
  );
}

function TopProgress({ view }: { view: DebateView }) {
  const modeLabel = view.config.mode === "teams" ? "Teams" : "Solo";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        fontSize: 12,
        fontWeight: 700,
        color: PALETTE.muted,
        padding: "0 2px",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Scale size={14} color={PALETTE.cobalt} />
        Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} · {modeLabel}
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "50%" }}>
        {view.packTitles[0] ?? "Debate Night"}
      </span>
    </div>
  );
}

function PausedBanner() {
  return (
    <div
      className="debate-chip"
      style={{
        alignSelf: "center",
        background: PALETTE.ochreSoft,
        color: "#8A6012",
        border: `1px solid ${PALETTE.ochreBorder}`,
        padding: "7px 14px",
        fontSize: 13,
      }}
    >
      <Pause size={13} /> Paused by GM — hold the floor!
    </div>
  );
}

function MotionCard({
  topic,
  compact = false,
}: {
  topic: DebateTopicPublic;
  compact?: boolean;
}) {
  return (
    <div
      className="debate-pop"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        alignItems: "center",
        textAlign: "center",
        background: compact ? PALETTE.cardAlt : "transparent",
        border: compact ? `1px solid ${PALETTE.border}` : "none",
        borderRadius: compact ? 16 : 0,
        padding: compact ? "12px 14px" : 0,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
        <CategoryChip label={topic.category} />
        <DifficultyPill difficulty={topic.difficulty} />
      </div>
      <div
        style={{
          fontSize: compact ? 18 : "clamp(24px, 6vw, 40px)",
          fontWeight: 900,
          lineHeight: compact ? 1.2 : 1.08,
          letterSpacing: "-0.015em",
          color: PALETTE.espresso,
          maxWidth: "100%",
          minWidth: 0,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {topic.motion}
      </div>
      {topic.context ? (
        <div
          style={{
            fontSize: compact ? 12 : 13,
            fontWeight: 600,
            color: PALETTE.muted,
            background: PALETTE.cardAlt,
            border: `1px dashed ${PALETTE.borderStrong}`,
            borderRadius: 12,
            padding: "6px 12px",
            maxWidth: "100%",
            minWidth: 0,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {topic.context}
        </div>
      ) : null}
    </div>
  );
}

function RoomSplitBar({ split, dark = false }: { split: DebateRoomSplit; dark?: boolean }) {
  const total = split.total;
  const agreeWidth = total > 0 ? (split.agreeCount / total) * 100 : 50;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 12,
          fontWeight: 800,
          color: dark ? PALETTE.feltMuted : PALETTE.muted,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: dark ? "#9BE8CB" : PALETTE.sage }}>
          <ThumbsUp size={13} /> {split.agreeCount} Agree
        </span>
        <span>{total > 0 ? `${split.agreePercent}% agreed` : "No sides yet"}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: dark ? "#FFAD95" : PALETTE.terracotta }}>
          {split.disagreeCount} Disagree <ThumbsDown size={13} />
        </span>
      </div>
      <div
        style={{
          height: 12,
          borderRadius: 999,
          overflow: "hidden",
          background: dark ? "rgba(255,255,255,0.1)" : PALETTE.cardAlt,
          border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
          display: "flex",
        }}
      >
        {total > 0 ? (
          <>
            <div
              className="debate-grow-bar"
              style={{ width: `${agreeWidth}%`, background: PALETTE.sage, height: "100%" }}
            />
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

function EntityScoreStrip({ view }: { view: DebateView }) {
  if (view.entities.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
      {view.entities.map((entity) => (
        <div
          key={entity.entityId}
          style={{
            flex: "1 1 0",
            minWidth: 110,
            background: PALETTE.card,
            border: `1px solid ${PALETTE.border}`,
            borderTop: `3px solid ${
              entity.teamColor ??
              (entity.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage)
            }`,
            borderRadius: 14,
            padding: "8px 10px",
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: PALETTE.muted,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {entity.label}
          </span>
          <span
            className="debate-tabular"
            style={{ fontSize: 20, fontWeight: 900, display: "flex", alignItems: "baseline", gap: 5 }}
          >
            {entity.score}
            <span style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>pts</span>
            {entity.lastDelta !== 0 ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: entity.lastDelta > 0 ? PALETTE.sage : PALETTE.terracotta,
                }}
              >
                +{entity.lastDelta}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function SpeakerQueueBar({ view }: { view: DebateView }) {
  if (view.speakerQueue.length === 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: PALETTE.muted,
        }}
      >
        <span>
          Argument {Math.max(0, view.currentSpeakerIndex) + 1} of {view.speakerQueue.length}
        </span>
        <span>Back-and-forth order</span>
      </div>
      <div style={{ display: "flex", gap: 5 }}>
        {view.speakerQueue.map((entry, index) => {
          const color =
            entry.stance === "agree" ? PALETTE.sage : PALETTE.terracotta;
          const isCurrent = index === view.currentSpeakerIndex;
          const done = entry.status === "judged";
          return (
            <div
              key={`${entry.entityId}-${index}`}
              title={`${entry.label} · ${entry.stance === "agree" ? "Agree" : "Disagree"} · ${entry.status}`}
              style={{
                flex: 1,
                height: isCurrent ? 12 : 8,
                borderRadius: 999,
                background: done ? PALETTE.borderStrong : color,
                opacity: done ? 0.7 : isCurrent ? 1 : 0.45,
                border: isCurrent ? `2px solid ${PALETTE.espresso}` : "none",
                transition: "height 0.15s ease",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function EntityLockGrid({
  view,
  participants,
}: {
  view: DebateView;
  participants: ParticipantPublic[];
}) {
  const byId = new Map(participants.map((p) => [p.id, p] as const));
  void byId;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
        gap: 8,
      }}
    >
      {view.entities.map((entity) => {
        const locked = view.lockedEntityIds.includes(entity.entityId);
        const isMine = entity.entityId === view.myEntityId;
        return (
          <div
            key={entity.entityId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 10px",
              borderRadius: 14,
              background: isMine ? PALETTE.cobaltSoft : PALETTE.cardAlt,
              border: `1.5px solid ${
                entity.stance === "agree"
                  ? PALETTE.sageBorder
                  : entity.stance === "disagree"
                    ? PALETTE.terracottaBorder
                    : isMine
                      ? PALETTE.cobalt
                      : PALETTE.border
              }`,
              minWidth: 0,
            }}
          >
            {entity.kind === "team" ? (
              <span
                aria-hidden="true"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  background: entity.teamColor ?? PALETTE.cobalt,
                  flexShrink: 0,
                }}
              />
            ) : (
              <AvatarBadge color={entity.avatarColor} icon={entity.avatarIcon} size={28} />
            )}
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {entity.label}
                {isMine ? " (you)" : ""}
              </span>
              {entity.stance ? (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color:
                      entity.stance === "agree" ? PALETTE.sage : PALETTE.rust,
                  }}
                >
                  {entity.stance === "agree" ? "AGREE" : "DISAGREE"}
                  {entity.kind === "team" && entity.stanceLockedByName
                    ? ` · Locked by ${entity.stanceLockedByName}`
                    : ""}
                </span>
              ) : locked ? (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: PALETTE.muted,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <Lock size={10} /> Locked
                </span>
              ) : (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: PALETTE.muted,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <Clock size={10} /> Thinking…
                </span>
              )}
            </span>
            {entity.stance ? (
              entity.stance === "agree" ? (
                <ThumbsUp size={16} color={PALETTE.sage} />
              ) : (
                <ThumbsDown size={16} color={PALETTE.terracotta} />
              )
            ) : locked ? (
              <Lock size={14} color={PALETTE.muted} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function VoterLockGrid({
  view,
  participants,
}: {
  view: DebateView;
  participants: ParticipantPublic[];
}) {
  const byId = new Map(participants.map((p) => [p.id, p] as const));
  const voters = view.eligibleVoterIds
    .map((id) => byId.get(id))
    .filter((p): p is ParticipantPublic => p !== undefined);

  if (voters.length === 0) {
    return (
      <div
        style={{
          padding: 14,
          textAlign: "center",
          fontSize: 13,
          fontWeight: 600,
          color: PALETTE.muted,
          background: PALETTE.cardAlt,
          borderRadius: 14,
          border: `1px dashed ${PALETTE.borderStrong}`,
        }}
      >
        No eligible voters are connected right now — waiting for the timer or GM.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {voters.map((voter) => {
        const voted = view.votedParticipantIds.includes(voter.id);
        return (
          <span
            key={voter.id}
            className="debate-chip"
            style={{
              background: voted ? PALETTE.sageSoft : PALETTE.cardAlt,
              border: `1.5px solid ${voted ? PALETTE.sageBorder : PALETTE.border}`,
              padding: "4px 10px 4px 5px",
              gap: 6,
            }}
          >
            <AvatarBadge color={voter.avatarColor} icon={voter.avatarIcon} size={24} />
            <span style={{ fontSize: 12, fontWeight: 700 }}>{voter.nickname}</span>
            {voted ? (
              <Check size={13} color={PALETTE.sage} strokeWidth={3} />
            ) : (
              <Clock size={12} color={PALETTE.muted} />
            )}
          </span>
        );
      })}
    </div>
  );
}

function GmFlipRow({
  view,
  dispatch,
}: {
  view: DebateView;
  dispatch: (action: DebateAction) => void;
}) {
  if (view.entities.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: PALETTE.cobalt,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        <ArrowLeftRight size={12} /> Devil&apos;s Advocate:
      </span>
      {view.entities.map((entity) => (
        <button
          key={entity.entityId}
          type="button"
          className="debate-btn"
          onClick={() => dispatch({ type: "gm_flip_stance", targetId: entity.entityId })}
          style={{
            padding: "5px 10px",
            fontSize: 11,
            background: PALETTE.card,
            border: `1px solid ${PALETTE.borderStrong}`,
            color: PALETTE.espresso,
          }}
        >
          Flip {entity.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Stance phase                                                               */
/* -------------------------------------------------------------------------- */

function StanceButton({
  stance,
  active,
  onClick,
}: {
  stance: DebateStance;
  active: boolean;
  onClick: () => void;
}) {
  const agree = stance === "agree";
  const color = agree ? PALETTE.sage : PALETTE.terracotta;
  const textColor = agree ? PALETTE.sage : PALETTE.rust;
  const deep = agree ? "#1F5B45" : "#B5442A";
  const Icon = agree ? ThumbsUp : ThumbsDown;
  return (
    <button
      type="button"
      className="debate-btn"
      aria-pressed={active}
      onClick={onClick}
      style={{
        minHeight: 96,
        padding: "12px 10px",
        borderRadius: 20,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        background: active ? color : agree ? PALETTE.sageSoft : PALETTE.terracottaSoft,
        color: active ? "#FFFFFF" : textColor,
        border: `2.5px solid ${color}`,
        boxShadow: active ? `0 5px 0 ${deep}` : "0 3px 0 rgba(31, 26, 23, 0.1)",
      }}
    >
      <Icon size={34} strokeWidth={2.5} />
      <span style={{ fontSize: 20, fontWeight: 900, letterSpacing: "0.04em" }}>
        {agree ? "AGREE" : "DISAGREE"}
      </span>
      <span style={{ fontSize: 11, fontWeight: 700 }}>
        {agree ? "Defend the motion" : "Tear it down"}
      </span>
    </button>
  );
}

function StancePhase({
  view,
  participants,
  dispatch,
}: {
  view: DebateView;
  participants: ParticipantPublic[];
  dispatch: (action: DebateAction) => void;
}) {
  const topic = view.topic;
  const myEntity =
    view.myEntityId !== null
      ? view.entities.find((entity) => entity.entityId === view.myEntityId)
      : undefined;
  const myStanceLockedByName =
    myEntity?.kind === "team" ? myEntity.stanceLockedByName : null;
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ borderTop: `5px solid ${PALETTE.cobalt}`, gap: 10 }}>
        {topic ? (
          <MotionCard topic={topic} />
        ) : (
          <div style={{ textAlign: "center", color: PALETTE.muted, fontWeight: 600 }}>
            Shuffling a motion…
          </div>
        )}

        {view.myEntityId ? (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 12,
                fontWeight: 700,
                color: PALETTE.muted,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Gavel size={14} color={PALETTE.cobalt} /> Pick your side
              </span>
              <span className="debate-tabular">
                {view.lockedCount} / {view.totalEntities} locked in
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <StanceButton
                stance="agree"
                active={view.myStance === "agree"}
                onClick={() => dispatch({ type: "pick_stance", stance: "agree" })}
              />
              <StanceButton
                stance="disagree"
                active={view.myStance === "disagree"}
                onClick={() => dispatch({ type: "pick_stance", stance: "disagree" })}
              />
            </div>

            {myStanceLockedByName && view.myStance !== null ? (
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: PALETTE.muted,
                  textAlign: "center",
                }}
              >
                Locked by {myStanceLockedByName}
              </div>
            ) : null}

            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: PALETTE.muted,
                textAlign: "center",
              }}
            >
              {view.myStance === null
                ? "No fence-sitting — lock in your side before speeches begin."
                : view.allStancesLocked
                  ? "Everyone is locked in — hold tight, the debate is about to kick off!"
                  : "Tap the other side to switch your pick until speeches begin."}
            </div>
          </>
        ) : view.isCompeting ? (
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.cobalt,
              background: PALETTE.cobaltSoft,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              borderRadius: 14,
              padding: "10px 12px",
              textAlign: "center",
            }}
          >
            You&apos;re still getting sorted into a side — sit tight!
          </div>
        ) : (
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "10px 12px",
              textAlign: "center",
            }}
          >
            Only competing debaters pick a side — watch the lock-ins roll in!
          </div>
        )}

        {view.canActAsGm ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              background: PALETTE.cobaltSoft,
              border: `1px dashed ${PALETTE.cobaltBorder}`,
              borderRadius: 14,
              padding: "8px 10px",
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="debate-btn debate-btn-ghost"
                onClick={() => dispatch({ type: "gm_skip_topic" })}
                style={{
                  padding: "7px 11px",
                  fontSize: 12,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <SkipForward size={13} /> Skip Topic
              </button>
              <button
                type="button"
                className="debate-btn debate-btn-primary"
                onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
                style={{
                  padding: "7px 12px",
                  fontSize: 12,
                  marginLeft: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Mic size={13} /> Start Speeches
              </button>
            </div>
            <GmFlipRow view={view} dispatch={dispatch} />
          </div>
        ) : view.allStancesLocked ? (
          <div style={{ textAlign: "center", fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
            All sides locked — waiting for the GM to start speeches…
          </div>
        ) : null}

        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
              marginBottom: 8,
            }}
          >
            Sides Locking In
          </div>
          <EntityLockGrid view={view} participants={participants} />
        </div>
      </PlayerCard>
      <EntityScoreStrip view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Speaking phase                                                             */
/* -------------------------------------------------------------------------- */

function SpeakingPhase({
  view,
  timer,
  dispatch,
}: {
  view: DebateView;
  timer: GameTimerState;
  dispatch: (action: DebateAction) => void;
}) {
  const speaker = view.currentSpeaker;
  const stanceColor = speaker?.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage;
  const timed = view.config.speakDurationSec > 0;
  const topic = view.topic;

  return (
    <>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <PlayerCard style={{ borderTop: `6px solid ${stanceColor}`, gap: 14 }}>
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
            className="debate-chip"
            style={{
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              letterSpacing: "0.08em",
            }}
          >
            <Megaphone size={13} /> ON THE MIC
          </span>
          {speaker ? <StanceBadge stance={speaker.stance} size="md" /> : null}
        </div>

        {speaker ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <AvatarBadge
              color={speaker.avatarColor}
              icon={speaker.avatarIcon}
              size={58}
              ringColor={stanceColor}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  lineHeight: 1.1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {speaker.label}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted, marginTop: 2 }}>
                {speaker.kind === "team"
                  ? `${speaker.speakerNickname} on the mic · ${speaker.label}`
                  : "Solo debater"}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 15, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for the next speaker…
          </div>
        )}

        {topic ? (
          <div
            style={{
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 16,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              alignItems: "center",
              textAlign: "center",
            }}
          >
            <CategoryChip label={topic.category} />
            <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.25 }}>{topic.motion}</div>
          </div>
        ) : null}

        <SpeakerQueueBar view={view} />

        {timed ? (
          <div
            style={{
              background: PALETTE.card,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 18,
              padding: "12px 16px",
            }}
          >
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={timer.paused}
              size={56}
              accent={stanceColor}
            />
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 16,
              padding: "12px 14px",
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <Clock size={16} color={PALETTE.cobalt} /> Untimed speech — make your point, then tap
            Done.
          </div>
        )}

        {view.canFinishSpeaking ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button
              type="button"
              className="debate-btn debate-btn-primary"
              onClick={() => dispatch({ type: "finish_speaking" })}
              style={{
                width: "100%",
                padding: "18px 18px",
                fontSize: 19,
                borderRadius: 22,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
              }}
            >
              <CheckCircle2 size={22} />{" "}
              {view.isCurrentSpeaker || view.isOnActiveSide
                ? "Done — Open Validity Vote"
                : "Open Validity Vote"}
            </button>
            <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, textAlign: "center" }}>
              {view.isCurrentSpeaker
                ? "You're on the mic — tap when you've landed your point."
                : view.isOnActiveSide
                  ? "Teammate is on the mic — close it when they're done."
                  : "GM override: send this argument straight to the room's vote."}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: PALETTE.cobaltSoft,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              borderRadius: 16,
              padding: "12px 14px",
            }}
          >
            <Eye size={18} color={PALETTE.cobalt} />
            <span style={{ fontSize: 13, fontWeight: 700, color: PALETTE.ink }}>
              Listen up — get ready to judge! Is this Valid or Not Buying It?
            </span>
          </div>
        )}
      </PlayerCard>

      <EntityScoreStrip view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Judging phase                                                              */
/* -------------------------------------------------------------------------- */

function JudgingPhase({
  view,
  timer,
  participants,
  dispatch,
}: {
  view: DebateView;
  timer: GameTimerState;
  participants: ParticipantPublic[];
  dispatch: (action: DebateAction) => void;
}) {
  const speaker = view.currentSpeaker;
  const topic = view.topic;
  const stanceColor = speaker?.stance === "disagree" ? PALETTE.terracotta : PALETTE.sage;
  const progress =
    view.eligibleVoterCount > 0
      ? Math.max(0, Math.min(1, view.votedCount / view.eligibleVoterCount))
      : 0;

  return (
    <>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <PlayerCard style={{ borderTop: `5px solid ${stanceColor}`, gap: 12 }}>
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
            className="debate-chip"
            style={{
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              letterSpacing: "0.08em",
            }}
          >
            <Gavel size={13} /> VALID OR NOT BUYING IT?
          </span>
          {speaker ? <StanceBadge stance={speaker.stance} /> : null}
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
                  ? `${speaker.speakerNickname} just argued for ${speaker.label}`
                  : "Just made their case"}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div
                className={`debate-tabular ${timer.paused ? "" : ""}`}
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: timer.remainingMs <= 10000 && !timer.paused ? PALETTE.terracotta : PALETTE.ink,
                }}
              >
                {Math.max(0, Math.ceil(timer.remainingMs / 1000))}s
              </div>
              <div style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>to judge</div>
            </div>
          </div>
        ) : null}

        {topic ? (
          <div
            style={{
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "10px 12px",
              fontSize: 14,
              fontWeight: 700,
              lineHeight: 1.3,
              textAlign: "center",
            }}
          >
            {topic.motion}
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12,
              fontWeight: 800,
              color: PALETTE.muted,
            }}
          >
            <span>
              {view.isOnActiveSide ? "Room verdict" : "Votes locked in"}
            </span>
            <span className="debate-tabular">
              {view.votedCount} / {view.eligibleVoterCount} voted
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
                width: `${progress * 100}%`,
                height: "100%",
                background: PALETTE.cobalt,
                transition: "width 0.2s ease",
              }}
            />
          </div>
          <VoterLockGrid view={view} participants={participants} />
        </div>

        {view.canVote ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <button
              type="button"
              className="debate-btn"
              onClick={() => dispatch({ type: "submit_verdict", vote: "valid" })}
              style={{
                minHeight: 112,
                padding: "14px 8px",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                background: PALETTE.sage,
                color: "#FFFFFF",
                boxShadow: "0 5px 0 #1F5B45",
              }}
            >
              <ThumbsUp size={32} strokeWidth={2.5} />
              <span style={{ fontSize: 18, fontWeight: 900 }}>Valid</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>
                Fair point, I buy it!
              </span>
            </button>
            <button
              type="button"
              className="debate-btn"
              onClick={() => dispatch({ type: "submit_verdict", vote: "invalid" })}
              style={{
                minHeight: 112,
                padding: "14px 8px",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                background: PALETTE.terracotta,
                color: "#FFFFFF",
                boxShadow: "0 5px 0 #B5442A",
              }}
            >
              <ThumbsDown size={32} strokeWidth={2.5} />
              <span style={{ fontSize: 17, fontWeight: 900 }}>Not Buying It</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>
                Cap! Not convinced!
              </span>
            </button>
          </div>
        ) : view.myVote ? (
          <div
            className="debate-pop"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
              background: view.myVote === "valid" ? PALETTE.sageSoft : PALETTE.terracottaSoft,
              border: `1.5px solid ${
                view.myVote === "valid" ? PALETTE.sageBorder : PALETTE.terracottaBorder
              }`,
              borderRadius: 18,
              padding: "14px 14px",
              textAlign: "center",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: 16,
                fontWeight: 900,
                color: view.myVote === "valid" ? PALETTE.sage : PALETTE.rust,
              }}
            >
              {view.myVote === "valid" ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
              {view.myVote === "valid" ? "You voted Valid" : "You voted Not Buying It"}
            </span>
            <span style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
              Vote locked in — waiting for the rest of the room ({view.votedCount} /{" "}
              {view.eligibleVoterCount}).
            </span>
          </div>
        ) : view.isOnActiveSide ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
              background: PALETTE.ochreSoft,
              border: `1px solid ${PALETTE.ochreBorder}`,
              borderRadius: 18,
              padding: "16px 14px",
              textAlign: "center",
            }}
          >
            <span
              style={{
                fontSize: 15,
                fontWeight: 900,
                color: "#8A6012",
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
              }}
            >
              <Sparkles size={18} /> The room is judging your argument…
            </span>
            <span className="debate-tabular" style={{ fontSize: 26, fontWeight: 900 }}>
              {view.votedCount} / {view.eligibleVoterCount} voted
            </span>
            <span style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
              Hold that poker face — the verdict drops any second.
            </span>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 16,
              padding: "12px 14px",
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <Eye size={16} color={PALETTE.cobalt} /> Judging in progress — {view.votedCount} /{" "}
            {view.eligibleVoterCount} votes in.
          </div>
        )}

        {view.isModerating && view.moderatorTally ? (          <div
            style={{
              background: PALETTE.cobaltSoft,
              border: `1px dashed ${PALETTE.cobaltBorder}`,
              borderRadius: 14,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.cobalt,
              }}
            >
              Host Live Tally — hidden from players &amp; stage
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <span
                className="debate-chip"
                style={{
                  background: PALETTE.sageSoft,
                  color: PALETTE.sage,
                  border: `1px solid ${PALETTE.sageBorder}`,
                }}
              >
                <ThumbsUp size={12} /> {view.moderatorTally.validCount} Valid
              </span>
              <span
                className="debate-chip"
                style={{
                  background: PALETTE.terracottaSoft,
                  color: PALETTE.rust,
                  border: `1px solid ${PALETTE.terracottaBorder}`,
                }}
              >
                <ThumbsDown size={12} /> {view.moderatorTally.invalidCount} Not Buying It
              </span>
            </div>
            {view.moderatorTally.votes.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {view.moderatorTally.votes.map((vote) => (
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
                    {vote.voterNickname}: {vote.vote === "valid" ? "Valid" : "Not Buying It"}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {view.canActAsGm ? (
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "16px 18px",
              fontSize: 18,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Gavel size={19} /> Reveal Verdict
          </button>
        ) : null}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Verdict phase                                                              */
/* -------------------------------------------------------------------------- */

function VerdictPhase({
  view,
  dispatch,
}: {
  view: DebateView;
  dispatch: (action: DebateAction) => void;
}) {
  const verdict = view.verdict;
  if (!verdict) {
    return (
      <>
        <TopProgress view={view} />
        <PlayerCard style={{ gap: 12 }}>
          <div style={{ textAlign: "center", color: PALETTE.muted, fontWeight: 600 }}>
            Tallying the room…
          </div>
          {view.canActAsGm ? (
            <button
              type="button"
              className="debate-btn debate-btn-primary"
              onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
              style={{
                width: "100%",
                padding: "16px 18px",
                fontSize: 18,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              {view.hasNextSpeaker ? "Next Speaker" : "Round Recap"} <ChevronRight size={20} />
            </button>
          ) : null}
        </PlayerCard>
      </>
    );
  }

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
  const stampBg = noVotes
    ? PALETTE.cardAlt
    : unanimousDrop
      ? PALETTE.ochreSoft
      : verdict.passed
        ? PALETTE.sageSoft
        : PALETTE.terracottaSoft;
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
  const topic = view.topic;
  const hasMoreSpeakers = view.hasNextSpeaker;
  const validWidth = verdict.totalVotes > 0 ? verdict.validPercent : 0;

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ borderTop: `6px solid ${stampColor}`, gap: 14, overflow: "hidden" }}>
        <div className="debate-stamp-frame">
          <div
            className="debate-stamp"
            style={{
              alignSelf: "center",
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "12px 20px",
              borderRadius: 18,
              border: `4px solid ${stampColor}`,
              background: stampBg,
              color: stampColor,
              fontSize: 24,
              fontWeight: 900,
              letterSpacing: "0.03em",
              textAlign: "center",
              justifyContent: "center",
              flexWrap: "wrap",
              maxWidth: "100%",
              boxSizing: "border-box",
              overflowWrap: "anywhere",
              boxShadow: "0 4px 0 rgba(31,26,23,0.08)",
            }}
          >
            <StampIcon size={28} strokeWidth={2.5} />
            {stampLabel}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <AvatarBadge
            color={verdict.avatarColor}
            icon={verdict.avatarIcon}
            size={46}
            ringColor={stampColor}
          />
          <div style={{ flex: "1 1 200px", minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 900, lineHeight: 1.15, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {verdict.label}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {verdict.kind === "team"
                ? `${verdict.speakerNickname} · ${verdict.teamName ?? verdict.label}`
                : "Solo debater"}
            </div>
          </div>
          <StanceBadge stance={verdict.stance} />
        </div>

        {topic ? (
          <div
            style={{
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "10px 12px",
              fontSize: 13,
              fontWeight: 700,
              lineHeight: 1.3,
              textAlign: "center",
              maxWidth: "100%",
              minWidth: 0,
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {topic.motion}
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 18,
            padding: "14px 16px",
          }}
        >
          <div style={{ textAlign: "center", minWidth: 92 }}>
            <div
              className="debate-tabular"
              style={{ fontSize: 40, fontWeight: 900, lineHeight: 1, color: stampColor }}
            >
              {partialVote
                ? `${verdict.totalVotes}/${verdict.eligibleVoterCount}`
                : `${verdict.validPercent}%`}
            </div>
            <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: PALETTE.muted }}>
              {partialVote ? "Voted" : "Valid"}
            </div>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
            <div
              style={{
                height: 16,
                borderRadius: 999,
                overflow: "hidden",
                background: PALETTE.card,
                border: `1px solid ${PALETTE.border}`,
                display: "flex",
              }}
            >
              {verdict.totalVotes > 0 ? (
                <>
                  <div
                    className="debate-grow-bar"
                    style={{
                      width: `${validWidth}%`,
                      background: PALETTE.sage,
                      height: "100%",
                    }}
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
                gap: 8,
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <span
                style={{ color: PALETTE.sage, display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <Check size={14} strokeWidth={3} /> {verdict.validCount} Valid
              </span>
              <span
                style={{
                  color: PALETTE.rust,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <X size={14} strokeWidth={3} /> {verdict.invalidCount} Not Buying It
              </span>
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
              {partialVote
                ? `${verdict.totalVotes} of ${verdict.eligibleVoterCount} voted · ${verdict.validCount} Valid · ${verdict.invalidCount} Not Buying It`
                : `${verdict.totalVotes} ${verdict.totalVotes === 1 ? "vote" : "votes"} cast${
                    unanimousDrop
                      ? " · clean sweep!"
                      : verdict.passed
                        ? " · majority validated"
                        : ""
                  }`}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            className="debate-chip debate-pop"
            style={{
              background: verdict.pointsAwarded > 0 ? PALETTE.ochreSoft : PALETTE.cardAlt,
              color: verdict.pointsAwarded > 0 ? "#8A6012" : PALETTE.muted,
              border: `1.5px solid ${verdict.pointsAwarded > 0 ? PALETTE.ochreBorder : PALETTE.border}`,
              fontSize: 20,
              fontWeight: 900,
              padding: "8px 16px",
            }}
          >
            <Trophy size={18} /> +{verdict.pointsAwarded} pts
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {verdict.totalVotes === 0
              ? "No votes cast — no points awarded."
              : unanimousDrop
                ? "Includes +200 unanimous bonus"
                : verdict.passed
                  ? "Includes +100 majority bonus"
                  : "No bonus this time"}
          </span>
        </div>

        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
              marginBottom: 8,
            }}
          >
            Voter Breakdown
          </div>
          {verdict.voters.length === 0 ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, textAlign: "center", padding: 8 }}>
              Nobody voted on this one.
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {verdict.voters.map((voter) => {
                const valid = voter.vote === "valid";
                return (
                  <span
                    key={voter.voterId}
                    className="debate-chip"
                    style={{
                      background: valid ? PALETTE.sageSoft : PALETTE.terracottaSoft,
                      border: `1.5px solid ${valid ? PALETTE.sageBorder : PALETTE.terracottaBorder}`,
                      color: valid ? PALETTE.sage : PALETTE.rust,
                      padding: "4px 10px 4px 5px",
                      gap: 6,
                    }}
                  >
                    <AvatarBadge
                      color={voter.avatarColor}
                      icon={voter.avatarIcon}
                      size={24}
                    />
                    <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.ink }}>
                      {voter.voterNickname}
                    </span>
                    {valid ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {view.canActAsGm ? (
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "16px 18px",
              fontSize: 18,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {hasMoreSpeakers ? "Next Speaker" : "Round Recap"} <ChevronRight size={20} />
          </button>
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            {hasMoreSpeakers
              ? "Waiting for the GM to call the next speaker…"
              : "Waiting for the round recap…"}
          </div>
        )}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Round summary & podium                                                     */
/* -------------------------------------------------------------------------- */

function RoundSummaryPhase({
  view,
  leaderboard,
  dispatch,
}: {
  view: DebateView;
  leaderboard: LeaderboardSnapshot | null;
  dispatch: (action: DebateAction) => void;
}) {
  const results = view.roundResults;
  const isFinalRound = view.roundNumber >= view.totalRounds;

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 14, borderTop: `5px solid ${PALETTE.cobalt}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Scale size={20} color={PALETTE.cobalt} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 19, fontWeight: 900 }}>
              Round {view.roundNumber} Recap
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
              {results.length} {results.length === 1 ? "argument" : "arguments"} judged
            </div>
          </div>
        </div>

        {view.roomSplit ? <RoomSplitBar split={view.roomSplit} /> : null}

        {view.roundMvp ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: PALETTE.ochreSoft,
              border: `1.5px solid ${PALETTE.ochreBorder}`,
              borderRadius: 16,
              padding: "10px 14px",
            }}
          >
            <Crown size={24} color={PALETTE.ochre} />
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
              <div style={{ fontSize: 16, fontWeight: 900 }}>
                {view.roundMvp.label}
                {view.roundMvp.label !== view.roundMvp.speakerNickname
                  ? ` · ${view.roundMvp.speakerNickname}`
                  : ""}
              </div>
            </div>
            <span className="debate-tabular" style={{ fontSize: 20, fontWeight: 900, color: "#8A6012" }}>
              +{view.roundMvp.points}
            </span>
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {results.length === 0 ? (
            <div
              style={{
                padding: 18,
                textAlign: "center",
                fontSize: 13,
                fontWeight: 600,
                color: PALETTE.muted,
                background: PALETTE.cardAlt,
                borderRadius: 14,
                border: `1px dashed ${PALETTE.borderStrong}`,
              }}
            >
              No arguments were judged this round.
            </div>
          ) : (
            results.map((result, index) => (
              <RoundResultRow key={`${result.entityId}-${index}`} result={result} />
            ))
          )}
        </div>

        <div style={{ textAlign: "left" }}>
          <StandingsBoard leaderboard={leaderboard} />
        </div>

        {view.canActAsGm ? (
          <button
            type="button"
            className="debate-btn debate-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "16px 18px",
              fontSize: 18,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {isFinalRound ? "See Final Podium" : "Next Round"}
            <ChevronRight size={20} />
          </button>
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            {isFinalRound
              ? "Waiting for the GM to reveal the final podium…"
              : "Waiting for the GM to deal the next motion…"}
          </div>
        )}
      </PlayerCard>
    </>
  );
}

function RoundResultRow({ result }: { result: DebateVerdictPublic }) {
  const stanceColor = result.stance === "agree" ? PALETTE.sage : PALETTE.terracotta;
  const partialVote = result.totalVotes < result.eligibleVoterCount;
  const unanimousDrop = !partialVote && result.unanimous && result.passed;
  const stampColor = unanimousDrop
    ? UNANIMOUS_INK
    : result.passed
      ? PALETTE.sage
      : PALETTE.rust;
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
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <AvatarBadge color={result.avatarColor} icon={result.avatarIcon} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 14,
              fontWeight: 900,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {result.label}
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {result.kind === "team" ? `${result.speakerNickname} · ` : ""}
            {partialVote
              ? `${result.totalVotes} of ${result.eligibleVoterCount} voted · ${result.validCount} Valid · ${result.invalidCount} Not Buying It`
              : `${result.validPercent}% valid · ${result.validCount} valid / ${result.invalidCount} not buying`}
          </div>
        </div>
        <StanceBadge stance={result.stance} />
        <span
          className="debate-tabular"
          style={{
            fontSize: 18,
            fontWeight: 900,
            color: result.pointsAwarded > 0 ? "#8A6012" : PALETTE.muted,
            minWidth: 56,
            textAlign: "right",
          }}
        >
          +{result.pointsAwarded}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span
          className="debate-chip"
          style={{
            background: result.passed
              ? unanimousDrop
                ? PALETTE.ochreSoft
                : PALETTE.sageSoft
              : PALETTE.terracottaSoft,
            color: stampColor,
            border: `1px solid ${stampColor}`,
            fontSize: 10,
            padding: "3px 8px",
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
              padding: "2px 7px",
            }}
          >
            {voter.voterNickname} {voter.vote === "valid" ? <Check size={11} /> : <X size={11} />}
          </span>
        ))}
      </div>
    </div>
  );
}

function PodiumPhase({
  view,
  leaderboard,
}: {
  view: DebateView;
  leaderboard: LeaderboardSnapshot | null;
}) {
  const podium = view.podium;
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard
        style={{ textAlign: "center", gap: 12, borderTop: `6px solid ${PALETTE.ochre}` }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <Trophy size={40} color={PALETTE.ochre} />
          <span
            className="debate-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
              letterSpacing: "0.12em",
            }}
          >
            FINAL PODIUM
          </span>
          <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1 }}>
            {podium?.winnerLabel ?? "Game Over"}
          </div>
          {podium?.summary ? (
            <div style={{ fontSize: 15, fontWeight: 600, color: PALETTE.muted }}>
              {podium.summary}
            </div>
          ) : null}
        </div>

        {view.roomSplit ? <RoomSplitBar split={view.roomSplit} /> : null}

        {podium?.highlights && podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
              gap: 8,
            }}
          >
            {podium.highlights.map((highlight) => (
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

        <div style={{ textAlign: "left" }}>
          <StandingsBoard leaderboard={leaderboard} />
        </div>
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Playing GM controls drawer                                                 */
/* -------------------------------------------------------------------------- */

function GmDrawer({
  view,
  dispatch,
}: {
  view: DebateView;
  dispatch: (action: DebateAction) => void;
}) {
  const [flipOpen, setFlipOpen] = useState(false);
  if (!view.canActAsGm || view.phase === "podium") {
    return null;
  }

  // Phases that already render their primary advance / skip / flip inline keep
  // the drawer focused on timer controls instead of duplicating buttons.
  const canPause =
    (view.phase === "speaking" && view.config.speakDurationSec > 0) ||
    view.phase === "judging";
  const canSkip = view.phase === "speaking";
  const canFlip = view.phase === "speaking";

  if (!canPause && !canSkip && !canFlip) {
    return null;
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        background: PALETTE.card,
        border: `1px dashed ${PALETTE.borderStrong}`,
        borderRadius: 16,
        padding: "8px 10px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: PALETTE.muted,
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            marginRight: "auto",
          }}
        >
          <Timer size={13} /> GM Timer
        </span>
        {canPause ? (
          <button
            type="button"
            className="debate-btn debate-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {view.paused ? <Play size={13} /> : <Pause size={13} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
        ) : null}
        {canSkip ? (
          <button
            type="button"
            className="debate-btn debate-btn-ghost"
            onClick={() => dispatch({ type: "gm_skip_topic" })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <SkipForward size={13} /> Skip Topic
          </button>
        ) : null}
        {canFlip ? (
          <button
            type="button"
            className="debate-btn debate-btn-ghost"
            onClick={() => setFlipOpen((open) => !open)}
            aria-expanded={flipOpen}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              borderColor: flipOpen ? PALETTE.cobalt : PALETTE.borderStrong,
            }}
          >
            <ArrowLeftRight size={13} /> Flip Stance
          </button>
        ) : null}
      </div>

      {flipOpen && canFlip ? (
        <div
          className="debate-slide-up"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            paddingTop: 4,
            borderTop: `1px solid ${PALETTE.border}`,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted, width: "100%" }}>
            Flip a side to Devil&apos; Advocate:
          </span>
          {(() => {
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
                onClick={() => {
                  dispatch({ type: "gm_flip_stance", targetId: entity.entityId });
                  setFlipOpen(false);
                }}
                style={{ padding: "6px 10px", fontSize: 11 }}
              >
                <ArrowLeftRight size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                {entity.label}
              </button>
            ));
          })()}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  timers,
  leaderboard,
  dispatch: rawDispatch,
  serverNow,
  participants,
}: GameViewProps<DebateView, DebateAction>) {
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
  useWakeLock(view.phase === "speaking" && view.isCurrentSpeaker);
  const speakingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    "speaking",
    view.config.speakDurationSec,
    view.paused,
  );
  const judgingTimer = useGameTimer(
    timers as ActiveTimerPublic[],
    serverNow,
    "judging",
    view.config.judgeDurationSec,
    view.paused,
  );

  let body: ReactNode;
  switch (view.phase) {
    case "stance":
      body = <StancePhase view={view} participants={participants} dispatch={dispatch} />;
      break;
    case "speaking":
      body = <SpeakingPhase view={view} timer={speakingTimer} dispatch={dispatch} />;
      break;
    case "judging":
      body = (
        <JudgingPhase
          view={view}
          timer={judgingTimer}
          participants={participants}
          dispatch={dispatch}
        />
      );
      break;
    case "verdict":
      body = <VerdictPhase view={view} dispatch={dispatch} />;
      break;
    case "round_summary":
      body = (
        <RoundSummaryPhase view={view} leaderboard={leaderboard} dispatch={dispatch} />
      );
      break;
    case "podium":
      body = <PodiumPhase view={view} leaderboard={leaderboard} />;
      break;
    default:
      body = null;
  }

  return (
    <Scope>
      {body}
      <GmDrawer view={view} dispatch={dispatch} />
    </Scope>
  );
}
