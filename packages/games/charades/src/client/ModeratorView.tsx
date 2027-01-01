import type { ParticipantPublic } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  ChevronRight,
  Flag,
  Pause,
  Play,
  ShieldAlert,
  SkipForward,
  ThumbsUp,
  Trophy,
} from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { CharadesAction, CharadesView, TurnWordRecord } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CharadesStyles,
  DifficultyPill,
  StandingsBoard,
  formatClock,
  useTurnTimer,
} from "./primitives.js";
import { safeTeamTextColor } from "./PlayerView.js";
import { PALETTE } from "./theme.js";

function ModeratorScope({ children }: { children: ReactNode }) {
  return (
    <div
      className="charades-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <CharadesStyles />
      {children}
    </div>
  );
}

function RecapRow({
  record,
  index,
  onToggle,
}: {
  record: TurnWordRecord;
  index: number;
  onToggle: (index: number) => void;
}) {
  const guessed = record.status === "guessed";
  return (
    <button
      type="button"
      className="charades-btn"
      onClick={() => onToggle(index)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        textAlign: "left",
        padding: "10px 12px",
        background: PALETTE.cardAlt,
        border: `1.5px solid ${guessed ? "#BFE0D3" : "#F0BFB1"}`,
        color: PALETTE.espresso,
        boxShadow: "0 2px 0 rgba(31, 26, 23, 0.06)",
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
          background: guessed ? PALETTE.sageSoft : PALETTE.terracottaSoft,
          color: guessed ? PALETTE.sage : PALETTE.rust,
          flexShrink: 0,
        }}
      >
        {guessed ? <CheckCircle2 size={17} /> : <SkipForward size={17} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 800, fontSize: 15, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{record.text}</span>
        <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginTop: 2 }}>
          {record.category} · {guessed ? "Guessed" : "Skipped"}
          {record.guesserName ? ` · by ${record.guesserName}` : ""}
        </span>
      </span>
      <span style={{ fontSize: 10, fontWeight: 800, color: PALETTE.cobalt, whiteSpace: "nowrap" }}>
        FLIP
      </span>
    </button>
  );
}

export function ModeratorView({
  view,
  participants,
  timers,
  leaderboard,
  dispatch,
  serverNow,
}: GameViewProps<CharadesView, CharadesAction>) {
  const timer = useTurnTimer(timers, serverNow, view.config.turnDurationSec, view.paused);

  // Double-tap guard: mirror PlayerView — block scoring/pause clicks for 350ms
  // after entering acting or after a previous score tap, lock each prompt's
  // score action until the prompt or counts change, and lock actor_ready per turn.
  const promptActionKey = `${view.turnNumber}:${view.activePrompt?.id ?? ""}:${view.turnGuessedCount}:${view.turnSkippedCount}`;
  const phaseTurnKey = `${view.phase}:${view.turnNumber}`;
  const lastPhaseTurnKeyRef = useRef(phaseTurnKey);
  const phaseEnteredAtRef = useRef(0);
  const lastPromptActionKeyRef = useRef<string | null>(null);
  const lastScoringAtRef = useRef(0);
  const actorReadyLockTurnRef = useRef<number | null>(null);
  const actorReadyUnlockTimerRef = useRef<number | null>(null);
  const promptActionUnlockTimerRef = useRef<number | null>(null);
  const lastGmNextPhaseRef = useRef<string | null>(null);
  const gmNextUnlockTimerRef = useRef<number | null>(null);
  const lastPointerDownRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastGmNextPointRef = useRef<{ x: number; y: number; t: number } | null>(null);

  if (lastPhaseTurnKeyRef.current !== phaseTurnKey) {
    lastPhaseTurnKeyRef.current = phaseTurnKey;
    phaseEnteredAtRef.current = Date.now();
    lastPromptActionKeyRef.current = null;
    lastScoringAtRef.current = 0;
    lastGmNextPhaseRef.current = null;
    if (promptActionUnlockTimerRef.current !== null) {
      window.clearTimeout(promptActionUnlockTimerRef.current);
      promptActionUnlockTimerRef.current = null;
    }
    if (actorReadyUnlockTimerRef.current !== null) {
      window.clearTimeout(actorReadyUnlockTimerRef.current);
      actorReadyUnlockTimerRef.current = null;
    }
    if (gmNextUnlockTimerRef.current !== null) {
      window.clearTimeout(gmNextUnlockTimerRef.current);
      gmNextUnlockTimerRef.current = null;
    }
  }

  useEffect(() => {
    if (view.phase !== "ready") actorReadyLockTurnRef.current = null;
  }, [view.phase]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      lastPointerDownRef.current = { x: event.clientX, y: event.clientY, t: Date.now() };
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      if (actorReadyUnlockTimerRef.current !== null) {
        window.clearTimeout(actorReadyUnlockTimerRef.current);
      }
      if (promptActionUnlockTimerRef.current !== null) {
        window.clearTimeout(promptActionUnlockTimerRef.current);
      }
      if (gmNextUnlockTimerRef.current !== null) {
        window.clearTimeout(gmNextUnlockTimerRef.current);
      }
    };
  }, []);

  const isActingFresh = () => Date.now() - phaseEnteredAtRef.current < 350;

  const guardedDispatch = (action: CharadesAction) => {
    if (action.type === "actor_ready") {
      // Guard against a double-tap on "Next Turn" landing on the freshly rendered Ready button
      // at the same screen point without blocking a separate deliberate tap on the new CTA.
      const gmPoint = lastGmNextPointRef.current;
      const pointer = lastPointerDownRef.current;
      if (
        gmPoint &&
        pointer &&
        Date.now() - gmPoint.t < 400 &&
        Math.hypot(pointer.x - gmPoint.x, pointer.y - gmPoint.y) <= 20
      ) {
        return;
      }
      if (actorReadyLockTurnRef.current === view.turnNumber) return;
      actorReadyLockTurnRef.current = view.turnNumber;
      if (actorReadyUnlockTimerRef.current !== null) {
        window.clearTimeout(actorReadyUnlockTimerRef.current);
      }
      // Release the optimistic lock if the tap never reached the server (e.g. socket blip).
      actorReadyUnlockTimerRef.current = window.setTimeout(() => {
        actorReadyLockTurnRef.current = null;
        actorReadyUnlockTimerRef.current = null;
      }, 1200);
      dispatch(action);
      return;
    }
    if (action.type === "mark_got_it" || action.type === "mark_skip") {
      const nowMs = Date.now();
      if (isActingFresh()) return;
      if (nowMs - lastScoringAtRef.current < 350) return;
      if (lastPromptActionKeyRef.current === promptActionKey) return;
      lastPromptActionKeyRef.current = promptActionKey;
      lastScoringAtRef.current = nowMs;
      if (promptActionUnlockTimerRef.current !== null) {
        window.clearTimeout(promptActionUnlockTimerRef.current);
      }
      promptActionUnlockTimerRef.current = window.setTimeout(() => {
        lastPromptActionKeyRef.current = null;
        promptActionUnlockTimerRef.current = null;
      }, 1200);
      dispatch({
        ...action,
        expectedCardSequence: view.cardSequence,
        ...(view.activePrompt?.id ? { expectedPromptId: view.activePrompt.id } : {}),
      } as CharadesAction);
      return;
    }
    if (action.type === "gm_next" || action.type === "gm_show_leaderboard") {
      if (Date.now() - phaseEnteredAtRef.current < 350) return;
      if (lastGmNextPhaseRef.current === phaseTurnKey) return;
      const pointer = lastPointerDownRef.current;
      lastGmNextPointRef.current = pointer
        ? { x: pointer.x, y: pointer.y, t: Date.now() }
        : null;
      lastGmNextPhaseRef.current = phaseTurnKey;
      if (gmNextUnlockTimerRef.current !== null) {
        window.clearTimeout(gmNextUnlockTimerRef.current);
      }
      gmNextUnlockTimerRef.current = window.setTimeout(() => {
        lastGmNextPhaseRef.current = null;
        gmNextUnlockTimerRef.current = null;
      }, 1200);
      dispatch(action);
      return;
    }
    if (action.type === "gm_swap_actor") {
      // Guard against a double-tap on Next Turn landing on a freshly rendered Swap Actor chip.
      const gmPoint = lastGmNextPointRef.current;
      const pointer = lastPointerDownRef.current;
      if (
        gmPoint &&
        pointer &&
        Date.now() - gmPoint.t < 400 &&
        Math.hypot(pointer.x - gmPoint.x, pointer.y - gmPoint.y) <= 24
      ) {
        return;
      }
      dispatch(action);
      return;
    }
    if (action.type === "gm_toggle_word_result") {
      // Guard against a double-tap on End Turn landing on the freshly rendered Dispute Desk row.
      const gmPoint = lastGmNextPointRef.current;
      const pointer = lastPointerDownRef.current;
      if (
        gmPoint &&
        pointer &&
        Date.now() - gmPoint.t < 400 &&
        Math.hypot(pointer.x - gmPoint.x, pointer.y - gmPoint.y) <= 16
      ) {
        return;
      }
      dispatch(action);
      return;
    }
    if (action.type === "gm_pause_toggle" && view.phase === "acting") {
      if (isActingFresh()) return;
      dispatch(action);
      return;
    }
    dispatch(action);
  };

  const competing: ParticipantPublic[] = participants.filter(
    (p) =>
      !(p.isGm && p.gmMode === "moderating") &&
      view.swapCandidateIds.includes(p.id),
  );
  const actor = view.currentActor;
  const noSkipsLeft = view.skipsRemaining <= 0;

  const header = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: PALETTE.cobaltSoft,
        border: `1px solid #BFD2EE`,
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
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: PALETTE.cobalt }}>
          Referee Dashboard
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Turn {view.turnNumber} of {Math.max(view.totalTurns, view.turnNumber)} ·{" "}
          {view.config.mode === "teams" ? "Teams" : "Free-for-All"}
        </div>
      </div>
      {view.paused ? (
        <span
          className="charades-chip"
          style={{ background: PALETTE.ochreSoft, color: "#8A6012", border: "1px solid #EBD39A" }}
        >
          <Pause size={12} /> Paused
        </span>
      ) : null}
    </div>
  );

  let content: ReactNode;

  if (view.phase === "acting") {
    const prompt = view.activePrompt;
    content = (
      <>
        <div
          className="charades-card"
          style={{
            padding: 16,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            borderTop: `5px solid ${PALETTE.cobalt}`,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {prompt ? <CategoryChip label={prompt.category} /> : null}
            {prompt ? <DifficultyPill difficulty={prompt.difficulty} /> : null}
            <span
              className="charades-chip"
              style={{ background: PALETTE.sageSoft, color: PALETTE.sage, border: "1px solid #BFE0D3" }}
            >
              <ThumbsUp size={12} /> {view.turnGuessedCount} guessed
            </span>
            <span
              className="charades-chip"
              style={{
                background: PALETTE.terracottaSoft,
                color: PALETTE.rust,
                border: "1px solid #F0BFB1",
              }}
            >
              {view.turnSkippedCount} skipped
            </span>
          </div>

          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              lineHeight: 1.1,
              color: PALETTE.espresso,
              background: PALETTE.cardAlt,
              border: `1px dashed ${PALETTE.borderStrong}`,
              borderRadius: 16,
              padding: "14px 14px",
              textAlign: "center",
              minWidth: 0,
              maxWidth: "100%",
              boxSizing: "border-box",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {prompt ? prompt.text : "No active prompt"}
          </div>

          {prompt?.hint ? (
            <div style={{ fontSize: 13, fontWeight: 700, color: PALETTE.muted, textAlign: "center" }}>
              Hint: {prompt.hint}
            </div>
          ) : null}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>
              Actor: {actor?.nickname ?? "—"}
              {actor?.teamName ? ` · ${actor.teamName}` : ""}
            </span>
            <span className="charades-tabular" style={{ fontSize: 22, fontWeight: 900 }}>
              {formatClock(timer.remainingMs)}
            </span>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button
            type="button"
            className="charades-btn charades-btn-primary"
            onClick={() => guardedDispatch({ type: "mark_got_it" })}
            disabled={view.paused}
            style={{ minHeight: 66, fontSize: 17 }}
          >
            Got It (+1)
          </button>
          <button
            type="button"
            className="charades-btn charades-btn-ghost"
            onClick={() => guardedDispatch({ type: "mark_skip" })}
            disabled={noSkipsLeft || view.paused}
            style={{ minHeight: 66, fontSize: 17, color: PALETTE.terracotta }}
          >
            Skip ({view.skipsRemaining})
          </button>
          <button
            type="button"
            className="charades-btn charades-btn-ghost"
            onClick={() => guardedDispatch({ type: "gm_pause_toggle" })}
            style={{
              minHeight: 50,
              fontSize: 14,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            {view.paused ? <Play size={15} /> : <Pause size={15} />}
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </button>
          <button
            type="button"
            className="charades-btn charades-btn-ghost"
            onClick={() => guardedDispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              minHeight: 50,
              fontSize: 14,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Flag size={15} /> End Turn
          </button>
        </div>
      </>
    );
  } else if (view.phase === "ready") {
    content = (
      <>
        <div
          className="charades-card"
          style={{
            padding: 18,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            textAlign: "center",
            borderTop: `5px solid ${actor?.teamColor ?? PALETTE.sage}`,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: PALETTE.muted }}>
            Up Next
          </span>
          {actor ? (
            <>
              <AvatarBadge
                color={actor.avatarColor}
                icon={actor.avatarIcon}
                size={68}
                ringColor={actor.teamColor}
              />
              <div style={{ fontSize: 24, fontWeight: 900 }}>{actor.nickname}</div>
              {actor.teamName ? (
                <div style={{ fontSize: 13, fontWeight: 700, color: safeTeamTextColor(actor.teamId, actor.teamColor) }}>
                  {actor.teamName}
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ fontSize: 14, fontWeight: 600, color: PALETTE.muted }}>
              No actor scheduled.
            </div>
          )}
          <button
            type="button"
            className="charades-btn charades-btn-primary"
            disabled={!actor}
            onClick={() => guardedDispatch({ type: "actor_ready" })}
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
            <Play size={18} /> Start Turn
          </button>
        </div>

        {competing.length > 1 ? (
          <div className="charades-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
              Swap Actor
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {competing.map((p) => {
                const selected = p.id === actor?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="charades-btn"
                    onClick={() => guardedDispatch({ type: "gm_swap_actor", participantId: p.id })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      minHeight: 40,
                      padding: "5px 12px 5px 6px",
                      borderRadius: 999,
                      fontSize: 12,
                      background: selected ? PALETTE.sageSoft : PALETTE.card,
                      border: `1.5px solid ${selected ? PALETTE.sage : PALETTE.borderStrong}`,
                      color: PALETTE.espresso,
                    }}
                  >
                    <AvatarBadge color={p.avatarColor} icon={p.avatarIcon} size={22} />
                    {p.nickname}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </>
    );
  } else if (view.phase === "turn_summary") {
    const isLastTurn = view.turnNumber >= view.totalTurns;
    content = (
      <div className="charades-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {actor ? (
            <AvatarBadge color={actor.avatarColor} icon={actor.avatarIcon} size={42} ringColor={actor.teamColor} />
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 900, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>Turn Recap — Dispute Desk</div>
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              Tap any word to flip guessed / skipped and adjust scores.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {view.turnHistory.length === 0 ? (
            <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted, textAlign: "center", padding: 12 }}>
              No words recorded this turn.
            </div>
          ) : (
            view.turnHistory.map((record, index) => (
              <RecapRow
                key={`${record.promptId}-${index}`}
                record={record}
                index={index}
                onToggle={(wordIndex) =>
                  guardedDispatch({ type: "gm_toggle_word_result", wordIndex })
                }
              />
            ))
          )}
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <button
            type="button"
            className="charades-btn charades-btn-primary"
            onClick={() => guardedDispatch({ type: "gm_next", expectedPhase: view.phase })}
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
            {isLastTurn ? "See Final Podium" : "Next Turn"} <ChevronRight size={18} />
          </button>
          {!isLastTurn ? (
            <button
              type="button"
              className="charades-btn charades-btn-ghost"
              onClick={() => guardedDispatch({ type: "gm_show_leaderboard", expectedPhase: view.phase })}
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
      </div>
    );
  } else if (view.phase === "leaderboard") {
    content = (
      <div className="charades-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <StandingsBoard leaderboard={leaderboard} />
        <button
          type="button"
          className="charades-btn charades-btn-primary"
          onClick={() => guardedDispatch({ type: "gm_next", expectedPhase: view.phase })}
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
          Next Turn <ChevronRight size={18} />
        </button>
      </div>
    );
  } else {
    content = (
      <div className="charades-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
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
