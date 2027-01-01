import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Flag,
  Gavel,
  Lock,
  PenLine,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import type {
  NpatAction,
  NpatAnswerView,
  NpatPodiumView,
  NpatRoundScoreView,
  NpatView,
} from "../shared/index.js";
import { AvatarBadge, AnswerResultBadge } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

function rankBadgeStyle(rank: number, dark: boolean, hasPositiveScore: boolean): CSSProperties {
  if (rank === 1 && hasPositiveScore) {
    return {
      background: PALETTE.ochre,
      color: "var(--g-on-ochre, #ffffff)",
      border: "1px solid #B8841A",
    };
  }
  if (rank === 2) {
    return {
      background: dark ? "#3B332B" : PALETTE.cardAlt,
      color: dark ? PALETTE.feltText : PALETTE.espresso,
      border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.borderStrong}`,
    };
  }
  return {
    background: dark ? "#2C2520" : PALETTE.cream,
    color: dark ? PALETTE.feltMuted : PALETTE.muted,
    border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
  };
}

/* -------------------------------------------------------------------------- */
/* Lock-in progress tracker (never reveals answers)                           */
/* -------------------------------------------------------------------------- */

export function LockProgress({
  view,
  dark = false,
  avatarSize = 36,
  showNames = true,
}: {
  view: NpatView;
  dark?: boolean;
  avatarSize?: number;
  showNames?: boolean;
}) {
  // Sitting-out moderating GMs keep earned points on the board, but they are
  // never part of the live lock-in tracker (phones, host desk, or TV).
  const competitors = view.standings.filter((s) => s.isCompeting);
  const connected = competitors.filter((row) => row.connected);
  const lockedConnected = connected.filter((row) => row.lockedIn).length;
  const total = connected.length;
  const percent = total > 0 ? Math.min(100, Math.round((lockedConnected / total) * 100)) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            fontWeight: 800,
            color: dark ? PALETTE.feltMuted : PALETTE.muted,
          }}
        >
          <Lock size={13} /> Lock-in progress
        </span>
        <span
          className="npat-tabular"
          style={{
            fontSize: 13,
            fontWeight: 800,
            color: dark ? PALETTE.feltText : PALETTE.espresso,
          }}
        >
          {lockedConnected} / {total} locked in
        </span>
      </div>

      <div
        style={{
          height: 10,
          borderRadius: 999,
          overflow: "hidden",
          background: dark ? "rgba(255,255,255,0.1)" : PALETTE.cardAlt,
          border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        }}
      >
        <div
          className="npat-grow-bar"
          style={{
            width: `${percent}%`,
            height: "100%",
            borderRadius: 999,
            background: PALETTE.sage,
            transition: "width 0.25s ease",
          }}
        />
      </div>

      {competitors.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          {competitors.map((row) => {
            const locked = row.lockedIn;
            const submitted = row.submitted;
            const submittedColor = dark ? PALETTE.stageOchre : "#7A5300";
            const stateColor = locked
              ? PALETTE.sage
              : submitted
                ? submittedColor
                : dark
                  ? PALETTE.feltBorder
                  : PALETTE.border;
            const StateIcon = locked ? CheckCircle2 : submitted ? PenLine : Clock;
            return (
              <span
                key={row.participantId}
                className="npat-chip"
                style={{
                  gap: 7,
                  padding: "4px 9px 4px 4px",
                  background: dark ? PALETTE.feltCardAlt : PALETTE.cardAlt,
                  color: dark ? PALETTE.feltText : PALETTE.espresso,
                  border: `${locked ? 2 : 1}px solid ${stateColor}`,
                  fontSize: dark ? 12 : 11,
                  paddingBlock: 4,
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    flexShrink: 0,
                    opacity: row.connected ? 1 : 0.45,
                  }}
                >
                  <AvatarBadge
                    color={row.avatarColor}
                    icon={row.avatarIcon}
                    size={avatarSize - 10}
                    ringColor={stateColor}
                  />
                </span>
                {showNames ? <span style={{ maxWidth: 96, overflow: "hidden", textOverflow: "ellipsis" }}>{row.nickname}</span> : null}
                <StateIcon
                  size={13}
                  color={locked ? PALETTE.sage : submitted ? submittedColor : dark ? PALETTE.feltMuted : PALETTE.muted}
                />
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Round scores list                                                          */
/* -------------------------------------------------------------------------- */

export function RoundScoresList({
  rows,
  dark = false,
  compact = false,
}: {
  rows: NpatRoundScoreView[];
  dark?: boolean;
  compact?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div style={{ fontSize: 13, fontWeight: 600, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>
        No answers were scored in this round.
      </div>
    );
  }

  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 6 : 8 }}>
      {rows.map((row) => {
        const moved =
          row.previousRank !== undefined && row.previousRank !== row.rank
            ? row.previousRank - row.rank
            : 0;
        const isRoundLeader = row.rank === 1 && row.roundPoints > 0;
        return (
          <div
            key={row.participantId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: compact ? 9 : 11,
              padding: compact ? "8px 10px" : "10px 12px",
              borderRadius: 15,
              background: dark
                ? isRoundLeader
                  ? "rgba(217, 155, 38, 0.14)"
                  : PALETTE.feltCardAlt
                : isRoundLeader
                  ? PALETTE.ochreSoft
                  : PALETTE.cardAlt,
              border: `1px solid ${
                dark
                  ? isRoundLeader
                    ? "rgba(217, 155, 38, 0.4)"
                    : PALETTE.feltBorder
                  : isRoundLeader
                    ? PALETTE.ochreBorder
                    : PALETTE.border
              }`,
            }}
          >
            <span
              className="npat-tabular"
              style={{
                width: compact ? 26 : 30,
                height: compact ? 26 : 30,
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: compact ? 12 : 13,
                fontWeight: 800,
                flexShrink: 0,
                ...rankBadgeStyle(row.rank, dark, row.roundPoints > 0),
              }}
            >
              {row.rank}
            </span>

            <AvatarBadge color={row.avatarColor} icon={row.avatarIcon} size={compact ? 28 : 32} />

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontWeight: 800,
                  fontSize: compact ? 13 : 15,
                  color: textColor,
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {row.nickname}
                </span>
                {moved !== 0 ? (
                  <span
                    className="npat-chip"
                    style={{
                      padding: "1px 6px",
                      fontSize: dark ? 12 : 10,
                      background: moved > 0 ? "rgba(45, 122, 94, 0.16)" : "rgba(224, 90, 58, 0.14)",
                      color: moved > 0 ? (dark ? "#8FE0C0" : PALETTE.sage) : dark ? "#FFAD95" : PALETTE.rust,
                      border: "none",
                    }}
                  >
                    {moved > 0 ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
                    {Math.abs(moved)}
                  </span>
                ) : null}
              </div>
              {!compact ? (
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                  <span
                    className="npat-chip"
                    style={{
                      padding: "2px 7px",
                      fontSize: dark ? 12 : 10,
                      background: dark ? "rgba(45, 122, 94, 0.25)" : PALETTE.sageSoft,
                      color: dark ? "#9BE8CB" : PALETTE.sage,
                      border: `1px solid ${dark ? "rgba(87, 174, 142, 0.45)" : PALETTE.sageBorder}`,
                    }}
                  >
                    <Sparkles size={10} /> {row.uniqueCount} unique
                  </span>
                  <span
                    className="npat-chip"
                    style={{
                      padding: "2px 7px",
                      fontSize: dark ? 12 : 10,
                      background: dark ? "rgba(217, 155, 38, 0.18)" : PALETTE.ochreSoft,
                      color: dark ? PALETTE.stageOchre : "#8A6012",
                      border: `1px solid ${dark ? "rgba(217, 155, 38, 0.4)" : PALETTE.ochreBorder}`,
                    }}
                  >
                    <Users size={10} /> {row.duplicateCount} shared
                  </span>
                  {row.struckCount > 0 ? (
                    <span
                      className="npat-chip"
                      style={{
                        padding: "2px 7px",
                        fontSize: dark ? 12 : 10,
                        background: dark ? "rgba(224, 90, 58, 0.18)" : PALETTE.terracottaSoft,
                        color: dark ? "#FFAD95" : PALETTE.rust,
                        border: `1px solid ${dark ? "rgba(224, 90, 58, 0.4)" : PALETTE.terracottaBorder}`,
                      }}
                    >
                      <Ban size={10} /> {row.struckCount} capped
                    </span>
                  ) : null}
                  {row.missedCount > 0 ? (
                    <span
                      className="npat-chip"
                      style={{
                        padding: "2px 7px",
                        fontSize: dark ? 12 : 10,
                        background: dark ? "rgba(255,255,255,0.07)" : PALETTE.card,
                        color: mutedColor,
                        border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
                      }}
                    >
                      <AlertCircle size={10} /> {row.missedCount} missed
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 1 }}>
              <span
                className="npat-tabular"
                style={{
                  fontWeight: 900,
                  fontSize: compact ? 15 : 18,
                  color: textColor,
                  whiteSpace: "nowrap",
                }}
              >
                {row.roundPoints > 0 ? `+${row.roundPoints}` : "0"}
                <span style={{ fontSize: dark ? 12 : 10, fontWeight: 700, color: mutedColor, marginLeft: 3 }}>
                  this round
                </span>
              </span>
              <span
                className="npat-tabular"
                style={{ fontSize: dark ? 12 : 11, fontWeight: 700, color: mutedColor }}
              >
                total {row.totalScore} pts
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Podium summary                                                             */
/* -------------------------------------------------------------------------- */

export function PodiumSummary({
  podium,
  dark = false,
  maxEntries,
  large = false,
}: {
  podium: NpatPodiumView;
  dark?: boolean;
  maxEntries?: number;
  large?: boolean;
}) {
  const entries = maxEntries ? podium.entries.slice(0, maxEntries) : podium.entries;
  const hiddenCount = podium.entries.length - entries.length;
  const top = podium.entries[0];
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: large ? 20 : 14 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: large ? 12 : 8,
        }}
      >
        <span
          aria-hidden="true"
          className={large ? "npat-float" : undefined}
          style={{
            width: large ? 78 : 56,
            height: large ? 78 : 56,
            borderRadius: "50%",
            background: PALETTE.ochre,
            color: "var(--g-on-ochre, #ffffff)",
            border: `3px solid ${dark ? PALETTE.stageOchre : "#B8841A"}`,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: dark ? "0 14px 34px rgba(0,0,0,0.4)" : "0 5px 0 #A87518",
          }}
        >
          {large ? <Crown size={40} strokeWidth={2.2} /> : <Trophy size={28} strokeWidth={2.2} />}
        </span>
        <div
          className="npat-display"
          style={{
            fontSize: large ? "clamp(34px, 4.6vw, 72px)" : 26,
            fontWeight: 900,
            lineHeight: 1.05,
            color: textColor,
          }}
        >
          {podium.winnerLabel}
        </div>
        <div style={{ fontSize: large ? "clamp(15px, 1.4vw, 22px)" : 14, fontWeight: 600, color: mutedColor }}>
          {podium.summary}
        </div>
        {top ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {podium.highlights.map((highlight) => (
              <span
                key={highlight.label}
                className="npat-chip"
                style={{
                  background: dark ? "rgba(255,255,255,0.08)" : PALETTE.cardAlt,
                  color: dark ? PALETTE.feltText : PALETTE.espresso,
                  border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
                  padding: large ? "7px 14px" : "5px 11px",
                  fontSize: large ? "clamp(12px, 1.15vw, 16px)" : 12,
                }}
              >
                <span style={{ color: mutedColor, marginRight: 4 }}>{highlight.label}:</span>
                {highlight.value}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {entries.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {entries.map((entry) => {
            const isLeader = entry.rank === 1 && entry.score > 0;
            return (
            <div
              key={entry.participantId}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: large ? "12px 16px" : "10px 12px",
                borderRadius: 16,
                background: dark
                  ? isLeader
                    ? "rgba(217, 155, 38, 0.16)"
                    : PALETTE.feltCardAlt
                  : isLeader
                    ? PALETTE.ochreSoft
                    : PALETTE.cardAlt,
                border: `1px solid ${
                  dark
                    ? isLeader
                      ? "rgba(217, 155, 38, 0.45)"
                      : PALETTE.feltBorder
                    : isLeader
                      ? PALETTE.ochreBorder
                      : PALETTE.border
                }`,
              }}
            >
              <span
                className="npat-tabular"
                style={{
                  width: large ? 38 : 30,
                  height: large ? 38 : 30,
                  borderRadius: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: large ? 16 : 13,
                  fontWeight: 800,
                  flexShrink: 0,
                  ...rankBadgeStyle(entry.rank, dark, entry.score > 0),
                }}
              >
                {entry.rank}
              </span>
              <AvatarBadge
                color={entry.avatarColor}
                icon={entry.avatarIcon}
                size={large ? 40 : 32}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: large ? "clamp(16px, 1.5vw, 24px)" : 15,
                    color: textColor,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {entry.nickname}
                </div>
              </div>
              <span
                className="npat-tabular"
                style={{
                  fontWeight: 900,
                  fontSize: large ? "clamp(18px, 1.7vw, 28px)" : 18,
                  color: textColor,
                }}
              >
                {entry.score}
                <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor, marginLeft: 4 }}>
                  pts
                </span>
              </span>
            </div>
          );
          })}
          {hiddenCount > 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: large ? "8px 12px" : "6px 10px",
                fontSize: large ? "clamp(12px, 1.1vw, 16px)" : 12,
                fontWeight: 800,
                color: mutedColor,
              }}
            >
              and {hiddenCount} more {hiddenCount === 1 ? "player" : "players"}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Light live review board for PlayerView & ModeratorView                     */
/* -------------------------------------------------------------------------- */

function VetoVotesRow({ answer, dark = false }: { answer: NpatAnswerView; dark?: boolean }) {
  if (answer.votes.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
      {answer.votes.map((vote) => {
        const strike = vote.vote === "strike";
        return (
          <span
            key={vote.voterId}
            className="npat-chip"
            style={{
              padding: "2px 7px",
              fontSize: 10,
              background: strike
                ? dark
                  ? "rgba(224, 90, 58, 0.22)"
                  : PALETTE.terracottaSoft
                : dark
                  ? "rgba(45, 122, 94, 0.26)"
                  : PALETTE.sageSoft,
              color: strike
                ? dark
                  ? "#FFAD95"
                  : PALETTE.rust
                : dark
                  ? "#9BE8CB"
                  : PALETTE.sage,
              border: `1px solid ${
                strike
                  ? dark
                    ? "rgba(224, 90, 58, 0.45)"
                    : PALETTE.terracottaBorder
                  : dark
                    ? "rgba(87, 174, 142, 0.45)"
                    : PALETTE.sageBorder
              }`,
            }}
          >
            {strike ? <Ban size={10} /> : <Check size={10} />}
            {vote.voterNickname} {strike ? "Cap!" : "Valid"}
          </span>
        );
      })}
    </div>
  );
}

export interface ReviewBoardListProps {
  view: NpatView;
  dispatch: (action: NpatAction) => void;
  dark?: boolean;
  maxWidth?: number;
}

export function ReviewBoardList({ view, dispatch, dark = false }: ReviewBoardListProps) {
  const board = view.reviewBoard;
  if (!board) return null;

  const viewerId = view.myParticipantId;
  const canFlag = view.canFlag;
  const canToggle = view.canToggleStrike;
  const textColor = dark ? PALETTE.feltText : PALETTE.espresso;
  const mutedColor = dark ? PALETTE.feltMuted : PALETTE.muted;

  const cardBg = dark ? PALETTE.feltCard : PALETTE.card;
  const cardBorder = dark ? PALETTE.feltBorder : PALETTE.border;
  const rowBg = dark ? PALETTE.feltCardAlt : PALETTE.cardAlt;
  const rowBorder = dark ? PALETTE.feltBorder : PALETTE.border;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {board.categories.map((category) => (
        <div
          key={category.categoryId}
          className={dark ? "npat-felt-card" : "npat-card"}
          style={{
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            background: cardBg,
            borderColor: cardBorder,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span
              style={{
                fontSize: 13,
                fontWeight: 900,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: dark ? PALETTE.stageSage : PALETTE.sage,
              }}
            >
              {category.label}
            </span>
            <span style={{ fontSize: 11, fontWeight: 700, color: mutedColor }}>
              starts with {board.letter}
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {category.answers.map((answer) => {
              const isMine = viewerId !== null && answer.participantId === viewerId;
              const myVote = viewerId
                ? answer.votes.find((vote) => vote.voterId === viewerId)?.vote
                : undefined;
              const canChallengeAnswer =
                canFlag &&
                !isMine &&
                answer.startsWithLetter &&
                !answer.struck;
              const showVetoPrompt =
                canChallengeAnswer && answer.flagged && myVote === undefined;
              const showFlagButton = canChallengeAnswer && !answer.flagged;
              const showVotedChip = canChallengeAnswer && answer.flagged && myVote !== undefined;

              return (
                <div
                  key={`${category.categoryId}-${answer.participantId}`}
                  className={answer.struck ? "npat-shake" : undefined}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 7,
                    padding: "10px 11px",
                    borderRadius: 14,
                    background: rowBg,
                    border: `1px solid ${
                      answer.struck
                        ? PALETTE.terracotta
                        : isMine
                          ? PALETTE.sage
                          : rowBorder
                    }`,
                    opacity: answer.struck ? 0.92 : 1,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                    <AvatarBadge
                      color={answer.avatarColor}
                      icon={answer.avatarIcon}
                      size={30}
                      ringColor={isMine ? PALETTE.sage : undefined}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: textColor }}>
                          {answer.nickname}
                        </span>
                        {isMine ? (
                          <span
                            className="npat-chip"
                            style={{
                              padding: "1px 6px",
                              fontSize: 9,
                              background: dark ? "rgba(45, 122, 94, 0.3)" : PALETTE.sageSoft,
                              color: dark ? "#9BE8CB" : PALETTE.sage,
                              border: `1px solid ${dark ? "rgba(87, 174, 142, 0.5)" : PALETTE.sageBorder}`,
                            }}
                          >
                            You
                          </span>
                        ) : null}
                        {answer.raw.trim().length > 0 ? (
                          <span
                            style={{
                              fontSize: 16,
                              fontWeight: 900,
                              color: answer.struck ? mutedColor : textColor,
                              textDecoration: answer.struck ? "line-through" : "none",
                              wordBreak: "break-word",
                            }}
                          >
                            {answer.raw}
                          </span>
                        ) : (
                          <span style={{ fontSize: 14, fontWeight: 600, color: mutedColor, fontStyle: "italic" }}>
                            — blank —
                          </span>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                        <AnswerResultBadge answer={answer} dark={dark} compact />
                        {answer.flagged ? (
                          <span
                            className="npat-chip"
                            style={{
                              padding: "2px 7px",
                              fontSize: 10,
                              background: dark ? "rgba(224, 90, 58, 0.18)" : PALETTE.terracottaSoft,
                              color: dark ? "#FFAD95" : PALETTE.rust,
                              border: `1px solid ${dark ? "rgba(224, 90, 58, 0.4)" : PALETTE.terracottaBorder}`,
                            }}
                          >
                            <Flag size={10} />{" "}
                            {answer.flaggedByNames.length > 0
                              ? `${answer.flaggedByNames.slice(0, 2).join(" & ")} called Cap!`
                              : "Cap! called"}{" "}
                            · {answer.strikes} Cap! · {answer.keeps} Keep
                          </span>
                        ) : null}
                        {answer.gmOverride === "keep" ? (
                          <span
                            className="npat-chip"
                            style={{
                              padding: "2px 7px",
                              fontSize: 10,
                              background: dark ? "rgba(87, 174, 142, 0.24)" : PALETTE.sageSoft,
                              color: dark ? "#9BE8CB" : PALETTE.sage,
                              border: `1px solid ${dark ? "rgba(87, 174, 142, 0.5)" : PALETTE.sageBorder}`,
                            }}
                          >
                            <Gavel size={10} /> GM kept
                          </span>
                        ) : null}
                        {answer.struck && answer.gmStruck && !answer.vetoStruck ? (
                          <span
                            className="npat-chip"
                            style={{
                              padding: "2px 7px",
                              fontSize: 10,
                              background: dark ? "rgba(255,255,255,0.08)" : PALETTE.card,
                              color: mutedColor,
                              border: `1px solid ${rowBorder}`,
                            }}
                          >
                            <Gavel size={10} /> GM call
                          </span>
                        ) : null}
                      </div>

                      <div style={{ marginTop: 6 }}>
                        <VetoVotesRow answer={answer} dark={dark} />
                      </div>
                    </div>
                  </div>

                  {/* Action row */}
                  {showFlagButton || showVetoPrompt || showVotedChip || canToggle ? (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {showFlagButton ? (
                          <button
                            type="button"
                            className="npat-btn npat-btn-ochre"
                            onClick={() =>
                              dispatch({
                                type: "flag_answer",
                                targetParticipantId: answer.participantId,
                                categoryId: category.categoryId,
                              })
                            }
                            style={{ padding: "5px 10px", fontSize: 11, minHeight: 40 }}
                          >
                            <Flag size={12} /> Challenge
                          </button>
                        ) : null}

                        {showVetoPrompt ? (
                          <>
                            <button
                              type="button"
                              className="npat-btn npat-btn-danger"
                              onClick={() =>
                                dispatch({
                                  type: "vote_veto",
                                  targetParticipantId: answer.participantId,
                                  categoryId: category.categoryId,
                                  vote: "strike",
                                })
                              }
                              style={{ padding: "5px 10px", fontSize: 11, minHeight: 40 }}
                            >
                              <ThumbsDown size={12} /> Cap!
                            </button>
                            <button
                              type="button"
                              className="npat-btn npat-btn-sage"
                              onClick={() =>
                                dispatch({
                                  type: "vote_veto",
                                  targetParticipantId: answer.participantId,
                                  categoryId: category.categoryId,
                                  vote: "keep",
                                })
                              }
                              style={{ padding: "5px 10px", fontSize: 11, minHeight: 40 }}
                            >
                              <ThumbsUp size={12} /> Valid
                            </button>
                          </>
                        ) : null}

                        {showVotedChip ? (
                          <span
                            className="npat-chip"
                            style={{
                              background:
                                myVote === "strike"
                                  ? dark
                                    ? "rgba(224, 90, 58, 0.22)"
                                    : PALETTE.terracottaSoft
                                  : dark
                                    ? "rgba(45, 122, 94, 0.26)"
                                    : PALETTE.sageSoft,
                              color:
                                myVote === "strike"
                                  ? dark
                                    ? "#FFAD95"
                                    : PALETTE.rust
                                  : dark
                                    ? "#9BE8CB"
                                    : PALETTE.sage,
                              border: `1px solid ${
                                myVote === "strike"
                                  ? dark
                                    ? "rgba(224, 90, 58, 0.45)"
                                    : PALETTE.terracottaBorder
                                  : dark
                                    ? "rgba(87, 174, 142, 0.45)"
                                    : PALETTE.sageBorder
                              }`,
                            }}
                          >
                            {myVote === "strike" ? <Ban size={11} /> : <Check size={11} />}
                            You voted {myVote === "strike" ? "Cap!" : "Valid"}
                          </span>
                        ) : null}
                      </div>

                      {canToggle && (answer.struck || answer.startsWithLetter) ? (
                        <button
                          type="button"
                          className={`npat-btn ${answer.struck ? "npat-btn-ghost" : "npat-btn-danger"}`}
                          onClick={() =>
                            dispatch({
                              type: "gm_toggle_strike",
                              targetParticipantId: answer.participantId,
                              categoryId: category.categoryId,
                            })
                          }
                          style={{ padding: "5px 10px", fontSize: 11, minHeight: 40 }}
                        >
                          {answer.struck ? <RotateCcw size={12} /> : <Gavel size={12} />}
                          {answer.struck ? "Restore" : "GM Strike"}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Host controls bar (used in PlayerView & ModeratorView)                     */
/* -------------------------------------------------------------------------- */

const NEXT_LABEL: Record<string, string> = {
  intro: "Start Game",
  letter_spin: "Start Writing",
  writing: "Open Review",
  review: "Lock & Score",
  round_scores: "Next Round",
};

export function GmControls({
  view,
  dispatch,
  dark = false,
  hideAdvance = false,
  hideTimerControls = false,
}: {
  view: NpatView;
  dispatch: (action: NpatAction) => void;
  dark?: boolean;
  /** Suppress the primary advance CTA when the phase already renders one inline. */
  hideAdvance?: boolean;
  /** Suppress Pause/Resume when the phase already renders them inline. */
  hideTimerControls?: boolean;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);

  // Any phase change cancels a pending "tap again to end" confirmation.
  useEffect(() => {
    setConfirmEnd(false);
  }, [view.phase, view.roundNumber]);

  // Auto-disarm the end-game confirmation after 4 seconds.
  useEffect(() => {
    if (!confirmEnd) return undefined;
    const handle = window.setTimeout(() => setConfirmEnd(false), 4000);
    return () => window.clearTimeout(handle);
  }, [confirmEnd]);

  if (!view.canActAsGm) return null;
  const nextLabel =
    view.phase === "round_scores" && view.roundNumber >= view.totalRounds
      ? "See Final Podium"
      : (NEXT_LABEL[view.phase] ?? "Next");
  const showAdvance = view.canAdvancePhase && !hideAdvance;
  const showPause = view.canPauseTimer && !hideTimerControls;
  const showResume = view.canResumeTimer && !hideTimerControls;
  if (!showPause && !showResume && !showAdvance && !view.canEndGame) {
    return null;
  }

  return (
    <div
      className={dark ? "npat-felt-card" : "npat-card"}
      style={{
        padding: "10px 12px",
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
        background: dark ? PALETTE.feltCard : PALETTE.cardAlt,
        borderColor: dark ? PALETTE.feltBorder : PALETTE.border,
      }}
    >
      <span
        className="npat-chip"
        style={{
          background: dark ? "rgba(45, 122, 94, 0.32)" : PALETTE.sageSoft,
          color: dark ? "#9BE8CB" : PALETTE.sage,
          border: `1px solid ${dark ? "rgba(87, 174, 142, 0.5)" : PALETTE.sageBorder}`,
          fontSize: 11,
        }}
      >
        <ShieldAlert size={12} />
        {view.isModerating ? "Host controls" : "GM controls"}
      </span>

      {showPause ? (
        <button
          type="button"
          className={`npat-btn ${dark ? "npat-btn-dark" : "npat-btn-ghost"}`}
          onClick={() => dispatch({ type: "pause_timer" })}
          style={{ padding: "6px 12px", fontSize: 12, minHeight: 40 }}
        >
          <Clock size={12} /> Pause clock
        </button>
      ) : null}
      {showResume ? (
        <button
          type="button"
          className="npat-btn npat-btn-ochre"
          onClick={() => dispatch({ type: "resume_timer" })}
          style={{ padding: "6px 12px", fontSize: 12, minHeight: 40 }}
        >
          <Clock size={12} /> Resume clock
        </button>
      ) : null}

      {showAdvance ? (
        <button
          type="button"
          className="npat-btn npat-btn-primary"
          onClick={() => dispatch({ type: "advance_phase", expectedPhase: view.phase })}
          style={{ padding: "6px 14px", fontSize: 12, minHeight: 40 }}
        >
          <Check size={12} /> {nextLabel}
        </button>
      ) : null}

      {view.canEndGame ? (
        <button
          type="button"
          className="npat-btn npat-btn-danger"
          onClick={() => {
            if (!confirmEnd) {
              setConfirmEnd(true);
              return;
            }
            setConfirmEnd(false);
            dispatch({ type: "end_game" });
          }}
          aria-label={confirmEnd ? "Tap again to end the game" : "End game"}
          style={{
            padding: "6px 12px",
            fontSize: 12,
            minHeight: 40,
            marginLeft: "auto",
            outline: confirmEnd ? `2px solid ${PALETTE.terracotta}` : undefined,
            outlineOffset: confirmEnd ? 2 : undefined,
          }}
        >
          <X size={12} /> {confirmEnd ? "Tap again to end" : "End game"}
        </button>
      ) : null}

      {!showPause && !showResume && !showAdvance && !view.canEndGame ? (
        <span style={{ fontSize: 11, fontWeight: 600, color: dark ? PALETTE.feltMuted : PALETTE.muted }}>
          No host actions available right now.
        </span>
      ) : null}
    </div>
  );
}
