import type { ParticipantPublic } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  Binoculars,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Hand,
  Lightbulb,
  Lock,
  Megaphone,
  Pause,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Timer,
  Trophy,
  Users,
  VenetianMask,
  Vote,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import {
  IMPOSTER_DISCUSSION_TIMER_ID,
  IMPOSTER_VOTING_TIMER_ID,
} from "../shared/index.js";
import type {
  ImposterAction,
  ImposterActorPublic,
  ImposterReveal,
  ImposterView,
  ImposterVoterBreakdown,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  DifficultyPill,
  ImposterStyles,
  StandingsBoard,
  useGameTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local pieces                                                               */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="imposter-scope"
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
      <ImposterStyles />
      {children}
    </div>
  );
}

function PlayerCard({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="imposter-card"
      style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

function TopProgress({ view }: { view: ImposterView }) {
  const phaseLabel: Record<ImposterView["phase"], string> = {
    roles: "Secret Roles",
    clue_circle: "Clue Circle",
    voting: "Voting",
    reveal: "Unmasking",
    leaderboard: "Standings",
    podium: "Final Podium",
  };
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
        <Users size={14} />
        Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
        {phaseLabel[view.phase]}
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "50%" }}>
        {view.packTitles.join(" · ") || "Imposter"}
      </span>
    </div>
  );
}

function PausedBanner() {
  return (
    <div
      className="imposter-chip"
      style={{
        alignSelf: "center",
        background: PALETTE.ochreSoft,
        color: "#8A6012",
        border: "1px solid #EBD39A",
        padding: "7px 14px",
        fontSize: 13,
      }}
    >
      <Pause size={13} /> Paused by GM — hold your bluff!
    </div>
  );
}

function ProgressPill({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label: string;
}) {
  return (
    <span
      className="imposter-chip"
      style={{
        background: PALETTE.plumSoft,
        color: PALETTE.plum,
        border: "1px solid #DFC2D3",
      }}
    >
      <CheckCircle2 size={13} /> {current} / {total} {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Privacy Shield Card                                                        */
/* -------------------------------------------------------------------------- */

function RoleShieldCard({
  view,
  revealed,
  onReveal,
  onHide,
  compact = false,
}: {
  view: ImposterView;
  revealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  compact?: boolean;
}) {
  if (view.myRole === null) {
    const message = view.isCompeting
      ? view.moderatedThisRound
        ? "You moderated this round — you'll play from the next round."
        : "You joined mid-round — sit tight, you'll be dealt into the next round!"
      : "No role for this round.";
    return (
      <div
        className="imposter-card"
        style={{
          padding: 16,
          textAlign: "center",
          fontSize: 14,
          fontWeight: 700,
          color: PALETTE.muted,
          background: PALETTE.cardAlt,
        }}
      >
        {message}
      </div>
    );
  }

  if (view.myRole === "moderator") {
    return (
      <div
        className="imposter-card"
        style={{
          padding: 16,
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: PALETTE.cobaltSoft,
          border: "1px solid #BFD2EE",
        }}
      >
        <ShieldAlert size={18} color={PALETTE.cobalt} />
        <span style={{ fontSize: 13, fontWeight: 700, color: PALETTE.cobalt }}>
          You are moderating this game — open the Referee Dashboard for the secret word and
          imposters.
        </span>
      </div>
    );
  }

  if (!revealed) {
    if (compact) {
      return (
        <button
          type="button"
          className="imposter-btn imposter-btn-ghost"
          onClick={onReveal}
          style={{
            width: "100%",
            padding: "12px 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            textAlign: "left",
            background: PALETTE.card,
          }}
        >
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 12,
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <EyeOff size={17} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14, fontWeight: 800 }}>
              Peek My Secret Card
            </span>
            <span style={{ display: "block", fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
              Shielded — tap only when nobody is glancing over.
            </span>
          </span>
          <Eye size={17} color={PALETTE.plum} />
        </button>
      );
    }

    return (
      <button
        type="button"
        className="imposter-btn"
        onClick={onReveal}
        style={{
          width: "100%",
          padding: "22px 18px",
          borderRadius: 22,
          background: `linear-gradient(150deg, ${PALETTE.plum} 0%, ${PALETTE.plumDeep} 100%)`,
          color: "#FFFFFF",
          border: "1px solid rgba(255,255,255,0.18)",
          boxShadow: "0 6px 0 #4C1D3A",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          textAlign: "center",
        }}
      >
        <span
          style={{
            width: 64,
            height: 64,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.14)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <VenetianMask size={32} />
        </span>
        <span style={{ fontSize: 20, fontWeight: 900 }}>Tap to Reveal Your Secret Role</span>
        <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>
          Shield your screen — nobody across the couch should see this card!
        </span>
        <span
          className="imposter-chip"
          style={{
            background: "rgba(255,255,255,0.16)",
            color: "#FFFFFF",
            border: "1px solid rgba(255,255,255,0.24)",
            marginTop: 2,
            fontSize: 13,
            padding: "7px 14px",
          }}
        >
          <Eye size={15} /> Reveal My Card
        </span>
      </button>
    );
  }

  if (view.myRole === "imposter") {
    return (
      <div
        className="imposter-card imposter-flip-in"
        style={{
          padding: compact ? 16 : 20,
          borderTop: `6px solid ${PALETTE.plum}`,
          border: `1.5px solid ${PALETTE.plum}`,
          background: PALETTE.plumSoft,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <span
          className="imposter-chip"
          style={{
            background: PALETTE.terracotta,
            color: "#FFFFFF",
            border: "1px solid #B5442A",
            letterSpacing: "0.12em",
            fontSize: 12,
            padding: "7px 14px",
          }}
        >
          <VenetianMask size={15} /> YOU ARE THE IMPOSTER
        </span>

        {view.imposterHint ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: PALETTE.card,
              border: `1.5px dashed ${PALETTE.plum}`,
              borderRadius: 14,
              padding: "10px 14px",
              fontSize: 14,
              fontWeight: 800,
              color: PALETTE.plum,
            }}
          >
            <Lightbulb size={16} />
            Category hint: {view.imposterHint}
          </div>
        ) : (
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.card,
              border: `1px dashed ${PALETTE.borderStrong}`,
              borderRadius: 14,
              padding: "8px 12px",
            }}
          >
            No hint this round — rely on your ears and bluff smoothly.
          </div>
        )}

        <div style={{ fontSize: 22, fontWeight: 900, color: PALETTE.espresso, lineHeight: 1.15 }}>
          Blend in. Listen close. Survive the vote.
        </div>

        {view.fellowImposters && view.fellowImposters.length > 0 ? (
          <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.plum,
              }}
            >
              Fellow Imposter{view.fellowImposters.length === 1 ? "" : "s"}
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              {view.fellowImposters.map((fellow) => (
                <span
                  key={fellow.id}
                  className="imposter-chip"
                  style={{
                    background: PALETTE.card,
                    color: PALETTE.espresso,
                    border: `1.5px solid ${PALETTE.plum}`,
                    padding: "5px 11px 5px 6px",
                  }}
                >
                  <AvatarBadge
                    color={fellow.avatarColor}
                    icon={fellow.avatarIcon}
                    size={22}
                  />
                  {fellow.nickname}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Give vague clues that could fit the category — and steer suspicion away from yourself!
        </div>

        <button
          type="button"
          className="imposter-btn imposter-btn-ghost"
          onClick={onHide}
          style={{
            minHeight: 40,
            padding: compact ? "8px 14px" : "10px 16px",
            fontSize: 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <EyeOff size={14} /> Hide Card
        </button>
      </div>
    );
  }

  // Crewmate card
  return (
    <div
      className="imposter-card imposter-flip-in"
      style={{
        padding: compact ? 16 : 20,
        border: `1.5px solid ${PALETTE.sage}`,
        borderTop: `6px solid ${PALETTE.sage}`,
        background: PALETTE.sageSoft,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        alignItems: "center",
        textAlign: "center",
      }}
    >
      <span
        className="imposter-chip"
        style={{
          background: PALETTE.sage,
          color: "#FFFFFF",
          border: "1px solid #1F5B45",
          letterSpacing: "0.12em",
          fontSize: 12,
          padding: "7px 14px",
        }}
      >
        <ShieldCheck size={15} /> CREWMATE
      </span>

      <span
        style={{
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: PALETTE.sage,
        }}
      >
        The secret word is
      </span>

      <div
        className="imposter-pop"
        style={{
          fontSize: compact ? "clamp(30px, 8vw, 46px)" : "clamp(36px, 10vw, 58px)",
          fontWeight: 900,
          lineHeight: 1.05,
          letterSpacing: "-0.02em",
          color: PALETTE.espresso,
        }}
      >
        {view.mySecretWord}
      </div>

      {view.secretCategory ? <CategoryChip label={view.secretCategory} /> : null}

      <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
        Give subtle clues — don't make it too easy for the Imposter!
      </div>

      <button
        type="button"
        className="imposter-btn imposter-btn-ghost"
        onClick={onHide}
        style={{
          minHeight: 40,
          padding: "10px 16px",
          fontSize: 12,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <EyeOff size={14} /> Hide Card
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Avatar strips                                                              */
/* -------------------------------------------------------------------------- */

function ReadyRoster({
  view,
  selfId,
}: {
  view: ImposterView;
  selfId: string | null;
}) {
  const ready = new Set(view.readyParticipantIds);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
      {view.speakerOrder.map((player) => {
        const isReady = ready.has(player.id);
        return (
          <div
            key={player.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px 4px 5px",
              borderRadius: 999,
              background: isReady ? PALETTE.sageSoft : PALETTE.cardAlt,
              border: `1.5px solid ${isReady ? PALETTE.sage : PALETTE.border}`,
              fontSize: 12,
              fontWeight: 700,
              color: isReady ? PALETTE.sage : PALETTE.muted,
            }}
          >
            <AvatarBadge
              color={player.avatarColor}
              icon={player.avatarIcon}
              size={22}
              ringColor={isReady ? PALETTE.sage : undefined}
            />
            <span>
              {player.nickname}
              {player.id === selfId ? " (You)" : ""}
            </span>
            {isReady ? <CheckCircle2 size={13} /> : null}
          </div>
        );
      })}
    </div>
  );
}

function SpeakingOrderStrip({
  view,
  selfId,
}: {
  view: ImposterView;
  selfId: string | null;
}) {
  return (
    <div
      className="imposter-scroll"
      style={{
        display: "flex",
        gap: 10,
        overflowX: "auto",
        padding: "2px 2px 6px",
      }}
    >
      {view.speakerOrder.map((player, index) => {
        const isCurrent = index === view.currentSpeakerIndex;
        const isDone = index < view.currentSpeakerIndex;
        return (
          <div
            key={player.id}
            style={{
              flex: "0 0 auto",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              width: 88,
            }}
          >
            <div style={{ position: "relative", opacity: isDone ? 0.62 : 1 }}>
              <AvatarBadge
                color={player.avatarColor}
                icon={player.avatarIcon}
                size={isCurrent ? 54 : 44}
                ringColor={
                  isCurrent ? PALETTE.plum : isDone ? PALETTE.sage : PALETTE.border
                }
              />
              {isDone ? (
                <span
                  style={{
                    position: "absolute",
                    right: -3,
                    bottom: -3,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: PALETTE.sage,
                    color: "#FFFFFF",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `2px solid ${PALETTE.card}`,
                  }}
                >
                  <CheckCircle2 size={12} />
                </span>
              ) : null}
              {isCurrent ? (
                <span
                  className="imposter-chip"
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: -10,
                    transform: "translateX(-50%)",
                    background: PALETTE.plum,
                    color: "#FFFFFF",
                    padding: "1px 7px",
                    fontSize: 9,
                    letterSpacing: "0.08em",
                    whiteSpace: "nowrap",
                    width: "max-content",
                    maxWidth: "none",
                  }}
                >
                  UP NOW
                </span>
              ) : null}
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: isCurrent ? PALETTE.plum : PALETTE.muted,
                marginTop: isCurrent ? 8 : 0,
                maxWidth: 84,
                whiteSpace: "normal",
                wordBreak: "break-word",
                lineHeight: 1.2,
                textAlign: "center",
              }}
            >
              {index + 1}. {player.nickname}
              {player.id === selfId ? " (You)" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function VoteLockTracker({
  view,
  selfId,
}: {
  view: ImposterView;
  selfId: string | null;
}) {
  const voted = new Set(view.votedParticipantIds);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
      {view.speakerOrder.map((player) => {
        const hasVoted = voted.has(player.id);
        return (
          <div
            key={player.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px 4px 5px",
              borderRadius: 999,
              background: hasVoted ? PALETTE.plumSoft : PALETTE.cardAlt,
              border: `1.5px solid ${hasVoted ? PALETTE.plum : PALETTE.border}`,
              fontSize: 12,
              fontWeight: 700,
              color: hasVoted ? PALETTE.plum : PALETTE.muted,
            }}
          >
            <AvatarBadge
              color={player.avatarColor}
              icon={player.avatarIcon}
              size={22}
              ringColor={hasVoted ? PALETTE.plum : undefined}
            />
            <span>
              {player.nickname}
              {player.id === selfId ? " (You)" : ""}
            </span>
            {hasVoted ? <Lock size={12} /> : null}
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phases                                                                     */
/* -------------------------------------------------------------------------- */

function RolesPhase({
  view,
  selfId,
  cardRevealed,
  hasPeeked,
  onRevealCard,
  onHideCard,
  dispatch,
}: {
  view: ImposterView;
  selfId: string | null;
  cardRevealed: boolean;
  hasPeeked: boolean;
  onRevealCard: () => void;
  onHideCard: () => void;
  dispatch: (action: ImposterAction) => void;
}) {
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 12, alignItems: "center", textAlign: "center" }}>
        <span
          className="imposter-chip"
          style={{
            background: PALETTE.plumSoft,
            color: PALETTE.plum,
            border: "1px solid #DFC2D3",
          }}
        >
          <VenetianMask size={13} /> Secret Role Check
        </span>
        <div style={{ fontSize: 15, fontWeight: 700, color: PALETTE.muted }}>
          {view.isCompeting && view.isInRound
            ? "Peek privately at your card, then tap Ready so the clue circle can begin."
            : view.isCompeting
              ? view.moderatedThisRound
                ? "You moderated this round — you'll play from the next round."
                : "You joined mid-round — you'll be dealt into the next round."
              : "Watch the big screen while everyone checks their cards."}
        </div>
      </PlayerCard>

      {view.isCompeting && view.isInRound ? (
        <RoleShieldCard
          view={view}
          revealed={cardRevealed}
          onReveal={onRevealCard}
          onHide={onHideCard}
        />
      ) : null}

      {view.isCompeting && view.isInRound ? (
        view.hasAckedRole ? (
          <div
            className="imposter-card"
            style={{
              padding: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: PALETTE.sageSoft,
              border: "1px solid #BFE0D3",
              color: PALETTE.sage,
              fontSize: 15,
              fontWeight: 800,
            }}
          >
            <CheckCircle2 size={18} /> You&apos;re ready! Waiting for the rest of the room…
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            <button
              type="button"
              className="imposter-btn imposter-btn-primary"
              onClick={() => dispatch({ type: "ack_role" })}
              disabled={!hasPeeked}
              aria-describedby={!hasPeeked ? "imposter-peek-first-hint" : undefined}
              style={{
                width: "100%",
                padding: "19px 18px",
                fontSize: 20,
                borderRadius: 22,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 9,
              }}
            >
              <CheckCircle2 size={22} /> I&apos;ve Seen My Role — Ready
            </button>
            {!hasPeeked ? (
              <div
                id="imposter-peek-first-hint"
                style={{
                  textAlign: "center",
                  fontSize: 13,
                  fontWeight: 700,
                  color: PALETTE.muted,
                }}
              >
                Reveal your card first to mark ready
              </div>
            ) : null}
          </div>
        )
      ) : null}

      {view.canActAsGm ? (
        <PlayerCard style={{ gap: 8, padding: 14 }}>
          <button
            type="button"
            className="imposter-btn imposter-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              minHeight: 48,
              padding: "14px 16px",
              fontSize: 16,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Play size={17} /> Start Clue Circle
          </button>
        </PlayerCard>
      ) : null}

      <PlayerCard style={{ gap: 10 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Ready Check
          </div>
          <ProgressPill current={view.readyCount} total={view.totalPlayers} label="ready" />
        </div>
        <ReadyRoster view={view} selfId={selfId} />
      </PlayerCard>
    </>
  );
}

function ClueCirclePhase({
  view,
  selfId,
  cardRevealed,
  onRevealCard,
  onHideCard,
  dispatch,
  timer,
}: {
  view: ImposterView;
  selfId: string | null;
  cardRevealed: boolean;
  onRevealCard: () => void;
  onHideCard: () => void;
  dispatch: (action: ImposterAction) => void;
  timer: { active: boolean; remainingMs: number; totalMs: number; paused: boolean };
}) {
  const current = view.speakerOrder[view.currentSpeakerIndex] ?? null;
  const isLastSpeaker = view.currentSpeakerIndex >= view.totalPlayers - 1;
  const canAdvanceSpeaker = view.isCurrentSpeaker || view.canActAsGm;

  return (
    <>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <PlayerCard style={{ gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              border: "1px solid #DFC2D3",
            }}
          >
            <Megaphone size={13} /> Speaking Order
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
            {view.effectiveImposterCount}{" "}
            {view.effectiveImposterCount === 1 ? "imposter" : "imposters"} among{" "}
            {view.totalPlayers}
          </span>
        </div>

        <SpeakingOrderStrip view={view} selfId={selfId} />

        {current ? (
          <div
            className="imposter-card"
            style={{
              padding: 16,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              textAlign: "center",
              background: view.isCurrentSpeaker ? PALETTE.plumSoft : PALETTE.cardAlt,
              border: `1.5px solid ${view.isCurrentSpeaker ? PALETTE.plum : PALETTE.border}`,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: PALETTE.plum,
              }}
            >
              Up Now
            </span>
            <AvatarBadge
              color={current.avatarColor}
              icon={current.avatarIcon}
              size={62}
              ringColor={PALETTE.plum}
            />
            <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.1 }}>
              {current.nickname}
              {current.id === selfId ? " (You)" : ""}
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
              {view.isCurrentSpeaker
                ? "Give one short clue out loud — clever enough to prove you know it, vague enough to hide it!"
                : `Listen for ${current.nickname}'s clue, then pass the spotlight.`}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted, textAlign: "center" }}>
            No competing players are in the circle this round.
          </div>
        )}

        {timer.active ? (
          <div style={{ width: "100%", maxWidth: 300, margin: "0 auto" }}>
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={timer.paused}
              size={58}
              accent={PALETTE.plum}
            />
          </div>
        ) : (
          <div
            className="imposter-chip"
            style={{
              alignSelf: "center",
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <Clock size={13} /> Untimed discussion — GM advances when ready
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {canAdvanceSpeaker ? (
            isLastSpeaker && !view.canActAsGm ? (
              <div
                className="imposter-chip"
                style={{
                  alignSelf: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  background: PALETTE.plumSoft,
                  color: PALETTE.plum,
                  border: "1px solid #DFC2D3",
                  padding: "10px 14px",
                  fontSize: 13,
                  lineHeight: 1.4,
                  whiteSpace: "normal",
                }}
              >
                <Vote size={14} /> All clues given — waiting for host to open voting…
              </div>
            ) : (
              <button
                type="button"
                className="imposter-btn imposter-btn-sage"
                onClick={() =>
                  dispatch({
                    type: "next_speaker",
                    expectedSpeakerIndex: view.currentSpeakerIndex,
                  })
                }
                disabled={isLastSpeaker}
                style={{
                  width: "100%",
                  minHeight: 48,
                  padding: "14px 16px",
                  fontSize: 16,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Hand size={18} />
                {isLastSpeaker ? "All Clues Given" : "Next Speaker"}
                {!isLastSpeaker ? <ChevronRight size={18} /> : null}
              </button>
            )
          ) : null}

          {view.canActAsGm ? (
            <button
              type="button"
              className="imposter-btn imposter-btn-primary"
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
              <Vote size={18} /> Open Voting
            </button>
          ) : null}
        </div>
      </PlayerCard>

      {view.isCompeting && view.isInRound ? (
        <RoleShieldCard
          view={view}
          revealed={cardRevealed}
          onReveal={onRevealCard}
          onHide={onHideCard}
          compact
        />
      ) : null}
    </>
  );
}

function VotingPhase({
  view,
  selfId,
  cardRevealed,
  onRevealCard,
  onHideCard,
  dispatch,
  timer,
  selectedTargetId,
  onSelectTarget,
}: {
  view: ImposterView;
  selfId: string | null;
  cardRevealed: boolean;
  onRevealCard: () => void;
  onHideCard: () => void;
  dispatch: (action: ImposterAction) => void;
  timer: { active: boolean; remainingMs: number; totalMs: number; paused: boolean };
  selectedTargetId: string | null;
  onSelectTarget: (id: string) => void;
}) {
  const suspects = view.speakerOrder.filter((p) => p.id !== selfId);
  const lockedTargetId = view.myVoteTargetId;
  const lockedTarget = lockedTargetId
    ? view.speakerOrder.find((p) => p.id === lockedTargetId)
    : undefined;
  const selectedTarget = selectedTargetId
    ? view.speakerOrder.find((p) => p.id === selectedTargetId)
    : undefined;
  const canVote =
    view.isCompeting && view.isInRound && lockedTargetId === null && !view.paused;

  return (
    <>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <PlayerCard style={{ gap: 12 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: PALETTE.plumSoft,
              color: PALETTE.plum,
              border: "1px solid #DFC2D3",
            }}
          >
            <Vote size={13} /> Cast Your Accusation
          </span>
          <ProgressPill current={view.votedCount} total={view.totalPlayers} label="voted" />
        </div>

        {timer.active ? (
          <div style={{ width: "100%", maxWidth: 280, margin: "0 auto" }}>
            <CountdownDisplay
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              paused={timer.paused}
              size={54}
              accent={PALETTE.plum}
            />
          </div>
        ) : null}

        {view.isCompeting && view.isInRound ? (
          lockedTargetId !== null ? (
            <div
              className="imposter-pop"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                background: PALETTE.plumSoft,
                border: `1.5px solid ${PALETTE.plum}`,
                borderRadius: 16,
                padding: "12px 14px",
              }}
            >
              <Lock size={18} color={PALETTE.plum} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: PALETTE.plum }}>
                  Vote locked in!
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
                  You accused {lockedTarget?.nickname ?? "another player"}. Wait for the reveal.
                </div>
              </div>
              {lockedTarget ? (
                <AvatarBadge
                  color={lockedTarget.avatarColor}
                  icon={lockedTarget.avatarIcon}
                  size={34}
                  ringColor={PALETTE.plum}
                />
              ) : null}
            </div>
          ) : (
            <>
              <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
                Who is bluffing? Tap a suspect, then lock it in — you can&apos;t vote for yourself.
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {suspects.map((suspect) => {
                  const selected = selectedTargetId === suspect.id;
                  return (
                    <button
                      key={suspect.id}
                      type="button"
                      className="imposter-btn"
                      onClick={() => onSelectTarget(suspect.id)}
                      disabled={!canVote}
                      aria-pressed={selected}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        width: "100%",
                        textAlign: "left",
                        padding: "10px 12px",
                        background: selected ? PALETTE.terracottaSoft : PALETTE.card,
                        border: `1.5px solid ${selected ? PALETTE.terracotta : PALETTE.border}`,
                        color: PALETTE.espresso,
                        boxShadow: selected
                          ? "0 3px 0 rgba(224, 90, 58, 0.32)"
                          : "0 2px 0 rgba(31, 26, 23, 0.06)",
                      }}
                    >
                      <AvatarBadge
                        color={suspect.avatarColor}
                        icon={suspect.avatarIcon}
                        size={40}
                        ringColor={selected ? PALETTE.terracotta : undefined}
                      />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 15, fontWeight: 800 }}>
                          {suspect.nickname}
                        </span>
                        <span
                          style={{
                            display: "block",
                            fontSize: 11,
                            fontWeight: 600,
                            color: PALETTE.muted,
                          }}
                        >
                          {selected ? "Selected — confirm below" : "Tap to accuse"}
                        </span>
                      </span>
                      {selected ? (
                        <span
                          className="imposter-chip"
                          style={{
                            background: PALETTE.terracotta,
                            color: "#FFFFFF",
                            border: "none",
                          }}
                        >
                          <Search size={12} /> Suspect
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="imposter-btn imposter-btn-danger"
                onClick={() => {
                  if (selectedTarget) {
                    dispatch({ type: "submit_vote", targetParticipantId: selectedTarget.id });
                  }
                }}
                disabled={!selectedTarget || !canVote}
                style={{
                  width: "100%",
                  padding: "15px 16px",
                  fontSize: 16,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Lock size={18} />
                {selectedTarget
                  ? `Lock In Vote for ${selectedTarget.nickname}`
                  : "Select a Suspect"}
              </button>
            </>
          )
        ) : (
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.muted,
              textAlign: "center",
              background: PALETTE.cardAlt,
              borderRadius: 14,
              padding: "12px 14px",
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            You&apos;re spectating this round — watch the votes roll in on the big screen!
          </div>
        )}
      </PlayerCard>

      {view.canActAsGm ? (
        <button
          type="button"
          className="imposter-btn imposter-btn-primary"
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
          <VenetianMask size={18} /> Reveal Votes
        </button>
      ) : null}

      <PlayerCard style={{ gap: 10 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Live Lock-In Tracker
        </div>
        <VoteLockTracker view={view} selfId={selfId} />
      </PlayerCard>

      {view.isCompeting && view.isInRound ? (
        <RoleShieldCard
          view={view}
          revealed={cardRevealed}
          onReveal={onRevealCard}
          onHide={onHideCard}
          compact
        />
      ) : null}
    </>
  );
}

function VoterBreakdownRow({
  row,
  rosterById,
}: {
  row: ImposterVoterBreakdown;
  rosterById: Map<string, ImposterActorPublic>;
}) {
  const voter = rosterById.get(row.voterId);
  const hasTarget = row.targetId !== null;
  // A target who departed mid-round is no longer in speakerOrder, so the roster
  // lookup misses — still show their recorded nickname instead of "Didn't vote" (R5-18).
  const target = row.targetId !== null ? rosterById.get(row.targetId) : undefined;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 10px",
        borderRadius: 14,
        background: row.targetWasImposter ? PALETTE.sageSoft : PALETTE.cardAlt,
        border: `1px solid ${
          row.targetWasImposter ? "#BFE0D3" : PALETTE.border
        }`,
        fontSize: 12,
        fontWeight: 700,
      }}
    >
      {voter ? (
        <AvatarBadge color={voter.avatarColor} icon={voter.avatarIcon} size={26} />
      ) : null}
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {row.voterNickname}
      </span>
      <ArrowRight size={14} color={PALETTE.muted} style={{ flexShrink: 0 }} />
      {hasTarget ? (
        <>
          {target ? (
            <AvatarBadge color={target.avatarColor} icon={target.avatarIcon} size={26} />
          ) : null}
          <span
            style={{
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              color: row.targetWasImposter ? PALETTE.sage : PALETTE.espresso,
            }}
          >
            {row.targetNickname}
          </span>
        </>
      ) : (
        <span style={{ color: PALETTE.muted, fontWeight: 600 }}>Didn&apos;t vote</span>
      )}
      {row.targetWasImposter ? (
        <CheckCircle2 size={14} color={PALETTE.sage} style={{ marginLeft: "auto", flexShrink: 0 }} />
      ) : null}
    </div>
  );
}

function RevealPhase({
  view,
  selfId,
  dispatch,
}: {
  view: ImposterView;
  selfId: string | null;
  dispatch: (action: ImposterAction) => void;
}) {
  const reveal: ImposterReveal | null = view.reveal;
  if (!reveal) {
    return (
      <>
        <TopProgress view={view} />
        <PlayerCard>
          <div style={{ textAlign: "center", fontSize: 14, color: PALETTE.muted }}>
            Tallying the votes…
          </div>
        </PlayerCard>
      </>
    );
  }

  const crewWon = reveal.outcome === "crew_wins";
  const rosterById = new Map(view.speakerOrder.map((p) => [p.id, p] as const));
  const myPoints = selfId ? (reveal.roundPoints[selfId] ?? null) : null;
  const isLastRound = view.roundNumber >= view.totalRounds;
  const maxVotes = Math.max(1, ...reveal.voteTallies.map((t) => t.votes));

  return (
    <>
      <TopProgress view={view} />

      <div
        className="imposter-card imposter-pop"
        style={{
          padding: 18,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          textAlign: "center",
          border: `2px solid ${crewWon ? PALETTE.sage : PALETTE.plum}`,
          background: crewWon ? PALETTE.sageSoft : PALETTE.plumSoft,
        }}
      >
        <span
          className="imposter-chip"
          style={{
            background: crewWon ? PALETTE.sage : PALETTE.terracotta,
            color: "#FFFFFF",
            letterSpacing: "0.14em",
            fontSize: 12,
            padding: "7px 14px",
          }}
        >
          {crewWon ? <ShieldCheck size={15} /> : <VenetianMask size={15} />}
          {crewWon ? "IMPOSTER CAUGHT!" : "IMPOSTER ESCAPED!"}
        </span>

        <div style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.15 }}>
          {crewWon
            ? `${reveal.accusedNickname ?? "The Imposter"} was voted out!`
            : reveal.isTie
              ? reveal.accusedParticipantId === null && reveal.voteTallies.every((t) => t.votes === 0)
                ? "Nobody voted — the Imposter slipped away!"
                : "The room split — the Imposter slipped away!"
              : `${reveal.accusedNickname ?? "An innocent"} took the fall — the Imposter escaped!`}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
          <CategoryChip label={reveal.secretCategory} />
          <DifficultyPill difficulty={reveal.secretDifficulty} />
        </div>
        <div
          style={{
            fontSize: "clamp(30px, 9vw, 48px)",
            fontWeight: 900,
            lineHeight: 1.05,
            letterSpacing: "-0.02em",
          }}
        >
          {reveal.secretWord}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
          was the secret word
        </div>

        <div
          style={{
            width: "100%",
            background: PALETTE.card,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 16,
            padding: "12px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: PALETTE.terracotta,
            }}
          >
            The Imposter{reveal.imposters.length === 1 ? "" : "s"}
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            {reveal.imposters.map((imposter) => (
              <div
                key={imposter.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "5px 12px 5px 6px",
                  borderRadius: 999,
                  background: PALETTE.plumSoft,
                  border: `1.5px solid ${PALETTE.plum}`,
                  fontSize: 14,
                  fontWeight: 800,
                  color: PALETTE.plum,
                }}
              >
                <AvatarBadge
                  color={imposter.avatarColor}
                  icon={imposter.avatarIcon}
                  size={28}
                  ringColor={PALETTE.plum}
                />
                {imposter.nickname}
                {imposter.id === selfId ? " (You)" : ""}
              </div>
            ))}
          </div>
        </div>

        {myPoints !== null ? (
          <span
            className="imposter-chip"
            style={{
              background: myPoints > 0 ? PALETTE.ochreSoft : PALETTE.card,
              color: myPoints > 0 ? "#8A6012" : PALETTE.muted,
              border: `1px solid ${myPoints > 0 ? "#EBD39A" : PALETTE.border}`,
              fontSize: 14,
              padding: "8px 16px",
            }}
          >
            <Sparkles size={15} /> You earned{" "}
            <strong className="imposter-tabular">+{myPoints} pts</strong> this round
          </span>
        ) : null}
      </div>

      {view.canActAsGm ? (
        <div style={{ display: "grid", gap: 8 }}>
          <button
            type="button"
            className="imposter-btn imposter-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              minHeight: 50,
              padding: "15px 16px",
              fontSize: 17,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {isLastRound ? "See Final Podium" : "Next Round"} <ChevronRight size={19} />
          </button>
          {!isLastRound ? (
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() =>
                dispatch({ type: "gm_show_leaderboard", expectedPhase: view.phase })
              }
              style={{
                width: "100%",
                minHeight: 44,
                padding: "10px 16px",
                fontSize: 14,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Trophy size={16} /> Show Standings
            </button>
          ) : null}
        </div>
      ) : null}

      <PlayerCard style={{ gap: 10 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Vote Tally
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {reveal.voteTallies.map((tally) => {
            const pct = Math.round((tally.votes / maxVotes) * 100);
            return (
              <div
                key={tally.participantId}
                style={{
                  background: tally.isAccused
                    ? PALETTE.plumSoft
                    : tally.isImposter
                      ? PALETTE.terracottaSoft
                      : PALETTE.cardAlt,
                  border: `1px solid ${
                    tally.isAccused
                      ? PALETTE.plum
                      : tally.isImposter
                        ? "#F0BFB1"
                        : PALETTE.border
                  }`,
                  borderRadius: 14,
                  padding: "9px 11px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <AvatarBadge
                    color={tally.avatarColor}
                    icon={tally.avatarIcon}
                    size={28}
                  />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 800 }}>
                    {tally.nickname}
                    {tally.participantId === selfId ? " (You)" : ""}
                  </span>
                  {tally.isImposter ? (
                    <span
                      className="imposter-chip"
                      style={{
                        background: PALETTE.terracotta,
                        color: "#FFFFFF",
                        border: "none",
                        fontSize: 10,
                      }}
                    >
                      Imposter
                    </span>
                  ) : null}
                  <span className="imposter-tabular" style={{ fontSize: 15, fontWeight: 900 }}>
                    {tally.votes} {tally.votes === 1 ? "vote" : "votes"}
                  </span>
                </div>
                <div
                  style={{
                    height: 8,
                    borderRadius: 999,
                    background: "rgba(31,26,23,0.08)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: tally.isImposter ? PALETTE.terracotta : PALETTE.plum,
                    }}
                  />
                </div>
                {tally.voters.length > 0 ? (
                  <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                    Voted by: {tally.voters.map((v) => v.nickname).join(", ")}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </PlayerCard>

      <PlayerCard style={{ gap: 8 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Who Voted for Whom
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {reveal.voterBreakdown.map((row) => (
            <VoterBreakdownRow key={row.voterId} row={row} rosterById={rosterById} />
          ))}
        </div>
        {!view.canActAsGm ? (
          <div style={{ textAlign: "center", fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to continue…
          </div>
        ) : null}
      </PlayerCard>
    </>
  );
}

function LeaderboardPhase({
  view,
  leaderboard,
  dispatch,
}: {
  view: ImposterView;
  leaderboard: GameViewProps<ImposterView, ImposterAction>["leaderboard"];
  dispatch: (action: ImposterAction) => void;
}) {
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Crown size={20} color={PALETTE.ochre} />
          <div style={{ fontSize: 19, fontWeight: 900 }}>Club Standings</div>
        </div>
        <StandingsBoard leaderboard={leaderboard} />
        {view.canActAsGm ? (
          <button
            type="button"
            className="imposter-btn imposter-btn-primary"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "15px 18px",
              fontSize: 17,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            Next Round <ChevronRight size={20} />
          </button>
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to deal the next secret word…
          </div>
        )}
      </PlayerCard>
    </>
  );
}

function PodiumPhase({
  view,
  leaderboard,
}: {
  view: ImposterView;
  leaderboard: GameViewProps<ImposterView, ImposterAction>["leaderboard"];
}) {
  const podium = view.podium;
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ textAlign: "center", gap: 12, borderTop: `6px solid ${PALETTE.ochre}` }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <Trophy size={40} color={PALETTE.ochre} />
          <span
            className="imposter-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: "1px solid #EBD39A",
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

        {podium?.highlights && podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
              gap: 8,
            }}
          >
            {podium.highlights.map((h) => (
              <div
                key={h.label}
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
                  {h.label}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{h.value}</div>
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
/* Compact GM controls bar (never leaks secrets)                              */
/* -------------------------------------------------------------------------- */

function GmControlsBar({
  view,
  dispatch,
}: {
  view: ImposterView;
  dispatch: (action: ImposterAction) => void;
}) {
  if (!view.canActAsGm || view.phase === "podium") {
    return null;
  }

  const canPause =
    (view.phase === "clue_circle" && view.config.discussionDurationSec > 0) ||
    view.phase === "voting";
  const canSkip =
    view.phase === "roles" || view.phase === "clue_circle" || view.phase === "voting";

  // Inline primary CTAs already handle advancing during roles, clue_circle,
  // voting, reveal and leaderboard, so only show the bar when utility actions remain.
  if (!canPause && !canSkip) {
    return null;
  }

  const skipLabel = view.phase === "voting" ? "Skip Round (No Points)" : "Re-deal Word";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        background: PALETTE.card,
        border: `1px dashed ${PALETTE.borderStrong}`,
        borderRadius: 16,
        padding: "8px 10px",
        flexWrap: "wrap",
      }}
    >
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
        <Timer size={13} /> GM Controls
      </span>
      {canPause ? (
        <button
          type="button"
          className="imposter-btn imposter-btn-ghost"
          onClick={() => dispatch({ type: "gm_pause_toggle" })}
          style={{
            minHeight: 40,
            padding: "8px 12px",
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
          className="imposter-btn imposter-btn-ghost"
          onClick={() => dispatch({ type: "gm_skip_round" })}
          style={{
            minHeight: 40,
            padding: "8px 12px",
            fontSize: 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            color: PALETTE.terracotta,
          }}
        >
          <SkipForward size={13} /> {skipLabel}
        </button>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  self,
  timers,
  leaderboard,
  dispatch: rawDispatch,
  serverNow,
  participants,
}: GameViewProps<ImposterView, ImposterAction>) {
  const phaseKey = `${view.phase}:${view.roundNumber}:${view.dealVersion}`;
  const lastPhaseKeyRef = useRef(phaseKey);
  const phaseEnteredAtRef = useRef(0);
  const pendingAdvanceRef = useRef<string | null>(null);
  const advanceUnlockRef = useRef<number | null>(null);
  const speakerAdvanceAtRef = useRef(0);
  if (lastPhaseKeyRef.current !== phaseKey) {
    lastPhaseKeyRef.current = phaseKey;
    phaseEnteredAtRef.current = Date.now();
    pendingAdvanceRef.current = null;
    speakerAdvanceAtRef.current = 0;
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
  const dispatch = (action: ImposterAction) => {
    if (action.type === "next_speaker") {
      // Drop rapid duplicate Next Speaker taps; the server also ignores stale
      // expectedSpeakerIndex frames (R2-04).
      if (Date.now() - speakerAdvanceAtRef.current < 350) return;
      speakerAdvanceAtRef.current = Date.now();
    }
    if (
      action.type === "gm_next" ||
      action.type === "gm_skip_round" ||
      action.type === "gm_show_leaderboard"
    ) {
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
  const selfId = self.kind === "participant" ? self.participantId : null;
  const selfParticipant: ParticipantPublic | undefined = selfId
    ? participants.find((p) => p.id === selfId)
    : undefined;
  void selfParticipant;

  const discussionTimer = useGameTimer(
    timers,
    serverNow,
    IMPOSTER_DISCUSSION_TIMER_ID,
    view.config.discussionDurationSec,
    view.paused,
  );
  const votingTimer = useGameTimer(
    timers,
    serverNow,
    IMPOSTER_VOTING_TIMER_ID,
    view.config.voteDurationSec,
    view.paused,
  );

  const [cardRevealed, setCardRevealed] = useState(false);
  // Guard: the player must peek at their secret card before they can mark ready.
  const [hasPeeked, setHasPeeked] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  useEffect(() => {
    setCardRevealed(false);
    setHasPeeked(false);
    setSelectedTargetId(null);
  }, [view.dealVersion, view.roundNumber]);

  useEffect(() => {
    setCardRevealed(false);
    if (view.phase !== "voting") {
      setSelectedTargetId(null);
    }
  }, [view.phase]);

  // Drop a stale vote selection if the chosen suspect leaves or is removed.
  useEffect(() => {
    setSelectedTargetId((current) => {
      if (current === null) return null;
      return view.speakerOrder.some((p) => p.id === current) ? current : null;
    });
  }, [view.speakerOrder, view.phase]);

  const activeTimer = view.phase === "voting" ? votingTimer : discussionTimer;

  let body: ReactNode;
  switch (view.phase) {
    case "roles":
      body = (
        <RolesPhase
          view={view}
          selfId={selfId}
          cardRevealed={cardRevealed}
          hasPeeked={hasPeeked}
          onRevealCard={() => {
            setCardRevealed(true);
            setHasPeeked(true);
          }}
          onHideCard={() => setCardRevealed(false)}
          dispatch={dispatch}
        />
      );
      break;
    case "clue_circle":
      body = (
        <ClueCirclePhase
          view={view}
          selfId={selfId}
          cardRevealed={cardRevealed}
          onRevealCard={() => {
            setCardRevealed(true);
            setHasPeeked(true);
          }}
          onHideCard={() => setCardRevealed(false)}
          dispatch={dispatch}
          timer={activeTimer}
        />
      );
      break;
    case "voting":
      body = (
        <VotingPhase
          view={view}
          selfId={selfId}
          cardRevealed={cardRevealed}
          onRevealCard={() => {
            setCardRevealed(true);
            setHasPeeked(true);
          }}
          onHideCard={() => setCardRevealed(false)}
          dispatch={dispatch}
          timer={activeTimer}
          selectedTargetId={selectedTargetId}
          onSelectTarget={(id) => setSelectedTargetId(id)}
        />
      );
      break;
    case "reveal":
      body = <RevealPhase view={view} selfId={selfId} dispatch={dispatch} />;
      break;
    case "leaderboard":
      body = <LeaderboardPhase view={view} leaderboard={leaderboard} dispatch={dispatch} />;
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
      <GmControlsBar view={view} dispatch={dispatch} />
    </Scope>
  );
}
