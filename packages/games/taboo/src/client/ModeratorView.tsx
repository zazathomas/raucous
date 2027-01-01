import type { GameViewProps } from "@raucous/game-sdk";
import {
  Ban,
  CheckCircle2,
  ChevronRight,
  Flag,
  Pause,
  Play,
  ShieldAlert,
  Shuffle,
  Siren,
  SkipForward,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type {
  TabooAction,
  TabooCardView,
  TabooTurnCardRecordPublic,
  TabooView,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  DifficultyPill,
  StandingsBoard,
  TabooStyles,
  formatClock,
  useTurnTimer,
} from "./primitives.js";
import { FONT_DISPLAY, PALETTE, teamTextColor } from "./theme.js";

function ModeratorScope({ children }: { children: ReactNode }) {
  return (
    <div
      className="taboo-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <TabooStyles />
      {children}
    </div>
  );
}

function RefereeSecretCard({ card, teamColor }: { card: TabooCardView; teamColor: string }) {
  return (
    <div
      className="taboo-card"
      style={{
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        borderTop: `5px solid ${teamColor}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          fontWeight: 900,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: PALETTE.cobalt,
        }}
      >
        <ShieldAlert size={14} /> Referee View — Secret Card
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <CategoryChip label={card.category} />
        <DifficultyPill difficulty={card.difficulty} />
      </div>
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize: 34,
          fontWeight: 900,
          lineHeight: 1.08,
          textAlign: "center",
          color: PALETTE.espresso,
          background: PALETTE.cardAlt,
          border: `1px dashed ${PALETTE.borderStrong}`,
          borderRadius: 16,
          padding: "12px 12px",
          maxWidth: "100%",
          minWidth: 0,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {card.word}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 6,
          justifyContent: "center",
        }}
      >
        {card.forbidden.map((word) => (
          <span
            key={word}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              borderRadius: 999,
              padding: "4px 10px",
              fontSize: 13,
              fontWeight: 800,
              maxWidth: "100%",
              minWidth: 0,
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            <Ban size={12} style={{ flexShrink: 0 }} />
            <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{word}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function RecapRow({ record }: { record: TabooTurnCardRecordPublic }) {
  const isGotIt = record.outcome === "got_it";
  const isTaboo = record.outcome === "taboo";
  const bg = isGotIt ? PALETTE.sageSoft : isTaboo ? PALETTE.terracottaSoft : PALETTE.cardAlt;
  const fg = isGotIt ? PALETTE.sage : isTaboo ? PALETTE.rust : PALETTE.muted;
  const border = isGotIt
    ? PALETTE.sageBorder
    : isTaboo
      ? PALETTE.terracottaBorder
      : PALETTE.border;
  const IconComp = isGotIt ? CheckCircle2 : isTaboo ? XCircle : SkipForward;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        background: PALETTE.cardAlt,
        border: `1px solid ${border}`,
        borderRadius: 14,
      }}
    >
      <span
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: bg,
          color: fg,
          flexShrink: 0,
        }}
      >
        <IconComp size={17} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: 15, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{record.word}</span>
        <span
          style={{
            display: "block",
            fontSize: 11,
            fontWeight: 700,
            color: PALETTE.muted,
            marginTop: 2,
          }}
        >
          {record.category} ·{" "}
          {isGotIt ? "Got It" : isTaboo ? `Taboo by ${record.buzzedByName ?? "Buzzer Police"}` : "Passed"}
        </span>
      </span>
      <span
        className="taboo-chip taboo-tabular"
        style={{
          background: bg,
          color: fg,
          border: `1px solid ${border}`,
          padding: "3px 8px",
          fontSize: 11,
        }}
      >
        {record.pointsDelta > 0 ? `+${record.pointsDelta}` : record.pointsDelta}
      </span>
    </div>
  );
}

export function ModeratorView({
  view,
  timers,
  leaderboard,
  dispatch,
  serverNow,
}: GameViewProps<TabooView, TabooAction>) {
  const timer = useTurnTimer(timers, serverNow, view.config.turnSeconds, view.paused);
  const clueGiver = view.activeClueGiver;
  const clueGiverConnected =
    clueGiver !== null &&
    view.players.find((player) => player.id === clueGiver.id)?.connected === true;
  const teamColor = view.currentTeamColor ?? clueGiver?.teamColor ?? PALETTE.cobalt;
  const isLastTurn = !view.hasNextPlayableTurn;

  const [confirmEnd, setConfirmEnd] = useState(false);

  // Guard card-resolving buttons against accidental rapid double-taps so one
  // gesture never resolves two consecutive cards (mirrors PlayerView).
  const cardActionLockRef = useRef(false);
  const [cardActionLocked, setCardActionLocked] = useState(false);
  const cardLockTimerRef = useRef<number | null>(null);
  const nextTurnLockRef = useRef(false);
  const nextTurnLockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (cardLockTimerRef.current !== null) {
        window.clearTimeout(cardLockTimerRef.current);
      }
      if (nextTurnLockTimerRef.current !== null) {
        window.clearTimeout(nextTurnLockTimerRef.current);
      }
    };
  }, []);

  // A phase/turn change confirms the advance landed — release any ref lock.
  useEffect(() => {
    nextTurnLockRef.current = false;
    if (nextTurnLockTimerRef.current !== null) {
      window.clearTimeout(nextTurnLockTimerRef.current);
      nextTurnLockTimerRef.current = null;
    }
  }, [view.phase, view.turnIndex]);

  const guardedDispatch = (action: TabooAction) => {
    if (action.type === "got_it" || action.type === "buzz_taboo" || action.type === "pass") {
      if (cardActionLockRef.current) return;
      cardActionLockRef.current = true;
      setCardActionLocked(true);
      if (cardLockTimerRef.current !== null) {
        window.clearTimeout(cardLockTimerRef.current);
      }
      cardLockTimerRef.current = window.setTimeout(() => {
        cardActionLockRef.current = false;
        setCardActionLocked(false);
        cardLockTimerRef.current = null;
      }, 450);
    }
    if (action.type === "next_turn") {
      if (nextTurnLockRef.current) return;
      nextTurnLockRef.current = true;
      if (nextTurnLockTimerRef.current !== null) {
        window.clearTimeout(nextTurnLockTimerRef.current);
      }
      nextTurnLockTimerRef.current = window.setTimeout(() => {
        nextTurnLockRef.current = false;
        nextTurnLockTimerRef.current = null;
      }, 500);
    }
    dispatch(action);
  };

  // Any phase or turn change cancels a pending "tap again to end" confirmation.
  useEffect(() => {
    setConfirmEnd(false);
  }, [view.phase, view.turnNumber]);

  // Auto-disarm the end-game confirmation after 4 seconds.
  useEffect(() => {
    if (!confirmEnd) return undefined;
    const handle = window.setTimeout(() => setConfirmEnd(false), 4000);
    return () => window.clearTimeout(handle);
  }, [confirmEnd]);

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
          Taboo · Referee Dashboard
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Round {view.roundNumber} of {view.totalRounds} · Turn {view.turnNumber} of{" "}
          {view.totalTurns}
        </div>
        {view.packTitles.length > 0 ? (
          <div
            style={{
              maxWidth: "100%",
              minWidth: 0,
              fontSize: 11,
              fontWeight: 700,
              color: PALETTE.muted,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {view.packTitles.join(" · ")}
          </div>
        ) : null}
      </div>
      {view.paused ? (
        <span
          className="taboo-chip"
          style={{
            background: PALETTE.ochreSoft,
            color: PALETTE.muted,
            border: `1px solid ${PALETTE.ochreBorder}`,
          }}
        >
          <Pause size={12} /> Paused
        </span>
      ) : null}
    </div>
  );

  let content: ReactNode;

  if (view.phase === "intro") {
    const competing = view.players.filter((p) => p.isCompeting);
    content = (
      <>
        <div
          className="taboo-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            borderTop: `5px solid ${PALETTE.cobalt}`,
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
            <div style={{ fontSize: 13, fontWeight: 800, color: PALETTE.cobalt }}>
              {competing.length} competing {competing.length === 1 ? "player" : "players"}
            </div>
            <button
              type="button"
              className="taboo-btn taboo-btn-ghost"
              onClick={() => dispatch({ type: "gm_shuffle_teams" })}
              style={{
                padding: "7px 11px",
                fontSize: 12,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Shuffle size={13} /> Shuffle Teams
            </button>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: 8,
            }}
          >
            {view.teams.map((team) => {
              const members = view.players.filter((p) => p.teamId === team.id);
              return (
                <div
                  key={team.id}
                  style={{
                    background: PALETTE.cardAlt,
                    border: `1px solid ${PALETTE.border}`,
                    borderTop: `4px solid ${team.hex}`,
                    borderRadius: 14,
                    padding: 10,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{team.name}</div>
                  {members.length === 0 ? (
                    <span style={{ fontSize: 11, color: PALETTE.muted }}>No players</span>
                  ) : (
                    members.map((member) => (
                      <div
                        key={member.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          background: PALETTE.card,
                          border: `1px solid ${PALETTE.border}`,
                          borderRadius: 10,
                          padding: "3px 5px",
                        }}
                      >
                        <AvatarBadge
                          color={member.avatarColor}
                          icon={member.avatarIcon}
                          size={22}
                        />
                        <span style={{ flex: 1, fontSize: 12, fontWeight: 700 }}>
                          {member.nickname}
                        </span>
                        {view.teams.length > 1 ? (
                          <select
                            aria-label={`Move ${member.nickname} to team`}
                            className="taboo-input taboo-team-select"
                            value={team.id}
                            onChange={(e) =>
                              dispatch({
                                type: "gm_assign_team",
                                participantId: member.id,
                                teamId: e.target.value,
                              })
                            }
                            style={{ width: 88, minHeight: 40, padding: "2px 4px" }}
                          >
                            {view.teams.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.name}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>

          {competing.length > 0 ? (
            <button
              type="button"
              className="taboo-btn taboo-btn-primary"
              onClick={() => dispatch({ type: "start_game", expectedPhase: view.phase })}
              style={{
                width: "100%",
                padding: "15px 16px",
                fontSize: 17,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Sparkles size={18} /> Start Game
            </button>
          ) : (
            <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
              Waiting for competing players to join the room…
            </div>
          )}
        </div>
      </>
    );
  } else if (view.phase === "handoff") {
    content = (
      <>
        <div
          className="taboo-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            alignItems: "center",
            textAlign: "center",
            borderTop: `5px solid ${teamColor}`,
          }}
        >
          <span
            className="taboo-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.ochreBorder}`,
            }}
          >
            <Sparkles size={13} /> Up Next
          </span>
          {clueGiver ? (
            <>
              <AvatarBadge
                color={clueGiver.avatarColor}
                icon={clueGiver.avatarIcon}
                size={64}
                ringColor={teamColor}
              />
              <div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>{clueGiver.nickname}</div>
                {clueGiver.teamName ? (
                  <div
                    style={{ fontSize: 13, fontWeight: 700, color: teamTextColor(teamColor) }}
                  >
                    {clueGiver.teamName}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
              No clue-giver assigned yet.
            </div>
          )}
          {clueGiver && clueGiverConnected ? (
            <button
              type="button"
              className="taboo-btn taboo-btn-primary"
              onClick={() => dispatch({ type: "start_turn", expectedPhase: view.phase })}
              style={{
                width: "100%",
                padding: "15px 16px",
                fontSize: 17,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Play size={19} />{" "}
              {view.isCurrentClueGiver
                ? "Start My Turn"
                : `Start Turn for ${clueGiver.nickname}`}
            </button>
          ) : clueGiver ? (
            <button
              type="button"
              className="taboo-btn taboo-btn-ghost"
              onClick={() =>
                guardedDispatch({
                  type: "next_turn",
                  expectedPhase: view.phase,
                  expectedTurnIndex: view.turnIndex,
                })
              }
              style={{
                width: "100%",
                padding: "13px 16px",
                fontSize: 15,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              Skip Offline Team <ChevronRight size={18} />
            </button>
          ) : null}
        </div>
      </>
    );
  } else if (view.phase === "turn") {
    const card = view.currentCard;
    content = (
      <>
        {card ? (
          <RefereeSecretCard card={card} teamColor={teamColor} />
        ) : (
          <div className="taboo-card" style={{ padding: 16, textAlign: "center", fontWeight: 700 }}>
            No active card.
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <span
            className="taboo-chip taboo-tabular"
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <CheckCircle2 size={12} /> {view.turnGotItCount} got it
          </span>
          <span
            className="taboo-chip taboo-tabular"
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
            }}
          >
            <Siren size={12} /> {view.turnTabooCount} taboo
          </span>
          <span
            className="taboo-chip taboo-tabular"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            <SkipForward size={12} /> {view.turnPassedCount} passed
          </span>
          <span
            className="taboo-chip taboo-tabular"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            Passes:{" "}
            {view.passesRemaining === null
              ? "Unlimited"
              : view.passesRemaining}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: PALETTE.card,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 16,
            padding: "10px 14px",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700 }}>
            {clueGiver?.nickname ?? "Clue-Giver"}
            {view.currentTeamName ? ` · ${view.currentTeamName}` : ""}
          </div>
          <div className="taboo-tabular" style={{ fontSize: 26, fontWeight: 900 }}>
            {formatClock(timer.remainingMs)}
          </div>
        </div>

        {view.lastBuzz ? (
          <div
            className="taboo-chip taboo-flash"
            style={{
              alignSelf: "center",
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              fontWeight: 800,
            }}
          >
            <Siren size={13} /> TABOO! {view.lastBuzz.buzzerName}
          </div>
        ) : null}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <button
            type="button"
            className="taboo-btn taboo-btn-sage"
            onClick={() => guardedDispatch({ type: "got_it", expectedCardSequence: view.cardSequence })}
            disabled={!view.canAwardGotIt || view.paused || cardActionLocked}
            style={{ minHeight: 60, fontSize: 15 }}
          >
            Got It (+1)
          </button>
          <button
            type="button"
            className="taboo-btn taboo-btn-danger"
            onClick={() => guardedDispatch({ type: "buzz_taboo", expectedCardSequence: view.cardSequence })}
            disabled={!view.canBuzzTaboo || view.paused || cardActionLocked}
            style={{ minHeight: 60, fontSize: 15 }}
          >
            TABOO!
          </button>
          <button
            type="button"
            className="taboo-btn taboo-btn-ochre"
            onClick={() => guardedDispatch({ type: "pass", expectedCardSequence: view.cardSequence })}
            disabled={!view.canPass || view.paused || cardActionLocked}
            style={{ minHeight: 60, fontSize: 15 }}
          >
            Pass
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={() => dispatch({ type: view.paused ? "resume_timer" : "pause_timer" })}
            style={{ minHeight: 46, fontSize: 13 }}
          >
            {view.paused ? <Play size={14} /> : <Pause size={14} />}{" "}
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </button>
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={() => dispatch({ type: "end_turn", expectedPhase: view.phase })}
            style={{ minHeight: 46, fontSize: 13 }}
          >
            <Flag size={14} /> End Turn
          </button>
        </div>
      </>
    );
  } else if (view.phase === "turn_summary") {
    const team = view.currentTeamId
      ? view.teams.find((t) => t.id === view.currentTeamId)
      : undefined;
    content = (
      <>
        <div
          className="taboo-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            borderTop: `5px solid ${PALETTE.cobalt}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {clueGiver ? (
              <AvatarBadge
                color={clueGiver.avatarColor}
                icon={clueGiver.avatarIcon}
                size={42}
                ringColor={teamColor}
              />
            ) : null}
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 17, fontWeight: 900 }}>
                {clueGiver ? `${clueGiver.nickname}'s Turn` : "Turn Recap"}
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                {team?.name ?? view.currentTeamName ?? "Turn recap"}
                {team ? ` · ${team.score} pts` : ""}
              </div>
            </div>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: PALETTE.sageSoft,
                color: PALETTE.sage,
                border: `1px solid ${PALETTE.sageBorder}`,
              }}
            >
              +{view.turnGotItCount}
            </span>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: PALETTE.terracottaSoft,
                color: PALETTE.rust,
                border: `1px solid ${PALETTE.terracottaBorder}`,
              }}
            >
              {view.turnTabooCount} taboo
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {view.turnHistory.length === 0 ? (
              <div
                style={{
                  padding: 16,
                  textAlign: "center",
                  fontSize: 13,
                  fontWeight: 600,
                  color: PALETTE.muted,
                  background: PALETTE.cardAlt,
                  borderRadius: 14,
                  border: `1px dashed ${PALETTE.borderStrong}`,
                }}
              >
                No cards were resolved this turn.
              </div>
            ) : (
              view.turnHistory.map((record, index) => (
                <RecapRow key={`${record.cardId}-${index}`} record={record} />
              ))
            )}
          </div>

          <button
            type="button"
            className="taboo-btn taboo-btn-primary"
            onClick={() =>
              guardedDispatch({
                type: "next_turn",
                expectedPhase: view.phase,
                expectedTurnIndex: view.turnIndex,
              })
            }
            style={{
              width: "100%",
              padding: "15px 16px",
              fontSize: 17,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {isLastTurn ? "See Final Podium" : "Next Team's Turn"} <ChevronRight size={19} />
          </button>
        </div>
      </>
    );
  } else {
    content = (
      <>
        <div
          className="taboo-card"
          style={{
            padding: 18,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            textAlign: "center",
            borderTop: `5px solid ${PALETTE.ochre}`,
          }}
        >
          <Trophy size={40} color={PALETTE.ochre} />
          <span
            className="taboo-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.ochreBorder}`,
              letterSpacing: "0.12em",
            }}
          >
            FINAL PODIUM
          </span>
          <div
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: 26,
              fontWeight: 900,
              lineHeight: 1.1,
            }}
          >
            {view.podium?.winnerLabel ?? "Game Over"}
          </div>
          {view.podium?.summary ? (
            <div style={{ fontSize: 14, fontWeight: 600, color: PALETTE.muted }}>
              {view.podium.summary}
            </div>
          ) : null}
        </div>

        {view.podium?.highlights && view.podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
              gap: 8,
            }}
          >
            {view.podium.highlights.map((h) => (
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
                <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>{h.value}</div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="taboo-card" style={{ padding: 14 }}>
          <StandingsBoard leaderboard={leaderboard} />
        </div>
      </>
    );
  }

  return (
    <ModeratorScope>
      {header}
      {content}
      {view.phase !== "final_podium" && view.phase !== "intro" ? (
        <button
          type="button"
          className="taboo-btn taboo-btn-ghost"
          aria-label={confirmEnd ? "Tap again to end the game" : "End Game Early"}
          onClick={() => {
            if (!confirmEnd) {
              setConfirmEnd(true);
              return;
            }
            setConfirmEnd(false);
            dispatch({ type: "end_game" });
          }}
          style={{
            alignSelf: "center",
            padding: "8px 14px",
            fontSize: 12,
            minHeight: 40,
            color: PALETTE.rust,
            outline: confirmEnd ? `2px solid ${PALETTE.rust}` : undefined,
            outlineOffset: confirmEnd ? 2 : undefined,
          }}
        >
          {confirmEnd ? "Confirm End?" : "End Game Early"}
        </button>
      ) : null}
    </ModeratorScope>
  );
}
