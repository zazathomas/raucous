import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Hand,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  VenetianMask,
  Vote,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import {
  IMPOSTER_DISCUSSION_TIMER_ID,
  IMPOSTER_VOTING_TIMER_ID,
} from "../shared/index.js";
import type { ImposterAction, ImposterView } from "../shared/index.js";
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

function ModeratorScope({ children }: { children: ReactNode }) {
  return (
    <div
      className="imposter-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <ImposterStyles />
      {children}
    </div>
  );
}

function HostSecretCard({
  view,
  open,
  onToggle,
}: {
  view: ImposterView;
  open: boolean;
  onToggle: () => void;
}) {
  const secret = view.moderatorSecret;
  if (!secret) return null;

  return (
    <div
      className="imposter-card"
      style={{
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        borderTop: `5px solid ${PALETTE.cobalt}`,
        background: PALETTE.cobaltSoft,
        border: "1px solid #BFD2EE",
      }}
    >
      <button
        type="button"
        className="imposter-btn imposter-btn-ghost"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          width: "100%",
          minHeight: 40,
          padding: "10px 12px",
          textAlign: "left",
          background: PALETTE.card,
          color: PALETTE.cobalt,
          fontSize: 13,
          boxShadow: "0 2px 0 rgba(31, 26, 23, 0.08)",
        }}
      >
        <ShieldAlert size={16} />
        <span style={{ flex: 1, fontWeight: 800 }}>
          {open ? "Hide Host Secrets" : "Show Host Secrets (Word & Imposters)"}
        </span>
        {open ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>

      {open ? (
        <div
          className="imposter-slide-up"
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <CategoryChip label={secret.category} />
            <DifficultyPill difficulty={secret.difficulty} />
            <span
              className="imposter-chip"
              style={{
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                border: "1px solid #DFC2D3",
              }}
            >
              <Users size={12} /> {secret.imposters.length}{" "}
              {secret.imposters.length === 1 ? "imposter" : "imposters"}
            </span>
          </div>

          <div
            style={{
              background: PALETTE.card,
              border: `1px dashed ${PALETTE.cobalt}`,
              borderRadius: 16,
              padding: "12px 14px",
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Secret Word
            </div>
            <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.1, marginTop: 2 }}>
              {secret.word}
            </div>
            {secret.hint ? (
              <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted, marginTop: 4 }}>
                Clue: {secret.hint}
              </div>
            ) : null}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {secret.imposters.map((imposter) => (
              <span
                key={imposter.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "5px 12px 5px 6px",
                  borderRadius: 999,
                  background: PALETTE.plumSoft,
                  border: `1.5px solid ${PALETTE.plum}`,
                  fontSize: 13,
                  fontWeight: 800,
                  color: PALETTE.plum,
                }}
              >
                <AvatarBadge
                  color={imposter.avatarColor}
                  icon={imposter.avatarIcon}
                  size={26}
                  ringColor={PALETTE.plum}
                />
                {imposter.nickname}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
          Host secrets are hidden from view — tap above only when you need a discreet peek.
        </div>
      )}
    </div>
  );
}

function SpeakingOrderList({ view }: { view: ImposterView }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {view.speakerOrder.map((player, index) => {
        const isCurrent = index === view.currentSpeakerIndex;
        const isDone = index < view.currentSpeakerIndex;
        return (
          <div
            key={player.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 10px",
              borderRadius: 14,
              background: isCurrent ? PALETTE.plumSoft : PALETTE.cardAlt,
              border: `1.5px solid ${isCurrent ? PALETTE.plum : PALETTE.border}`,
            }}
          >
            <span
              className="imposter-tabular"
              style={{
                width: 22,
                fontSize: 12,
                fontWeight: 800,
                color: PALETTE.muted,
              }}
            >
              {index + 1}
            </span>
            <span style={{ display: "inline-flex", opacity: isDone ? 0.68 : 1 }}>
              <AvatarBadge
                color={player.avatarColor}
                icon={player.avatarIcon}
                size={32}
                ringColor={isCurrent ? PALETTE.plum : undefined}
              />
            </span>
            <span style={{ flex: 1, fontSize: 14, fontWeight: 800 }}>{player.nickname}</span>
            {isCurrent ? (
              <span
                className="imposter-chip"
                style={{
                  background: PALETTE.plum,
                  color: "#FFFFFF",
                  border: "none",
                  fontSize: 10,
                }}
              >
                UP NOW
              </span>
            ) : isDone ? (
              <CheckCircle2 size={16} color={PALETTE.sage} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function ModeratorView({
  view,
  timers,
  leaderboard,
  dispatch: rawDispatch,
  serverNow,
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
  const [secretsOpen, setSecretsOpen] = useState(false);

  useEffect(() => {
    setSecretsOpen(false);
  }, [view.roundNumber, view.dealVersion]);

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

  const header = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: PALETTE.cobaltSoft,
        border: "1px solid #BFD2EE",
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
          Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
          {view.totalPlayers} in play · {view.effectiveImposterCount}{" "}
          {view.effectiveImposterCount === 1 ? "imposter" : "imposters"}
        </div>
      </div>
      {view.paused ? (
        <span
          className="imposter-chip"
          style={{
            background: PALETTE.ochreSoft,
            color: "#8A6012",
            border: "1px solid #EBD39A",
          }}
        >
          <Pause size={12} /> Paused
        </span>
      ) : null}
    </div>
  );

  let content: ReactNode;

  if (view.phase === "roles") {
    content = (
      <>
        <HostSecretCard
          view={view}
          open={secretsOpen}
          onToggle={() => setSecretsOpen((v) => !v)}
        />

        <div
          className="imposter-card"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 16, fontWeight: 900 }}>Role Check</div>
            <span
              className="imposter-chip"
              style={{
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                border: "1px solid #DFC2D3",
              }}
            >
              <CheckCircle2 size={13} /> {view.readyCount} / {view.totalPlayers} ready
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {view.speakerOrder.map((player) => {
              const ready = view.readyParticipantIds.includes(player.id);
              return (
                <span
                  key={player.id}
                  className="imposter-chip"
                  style={{
                    background: ready ? PALETTE.sageSoft : PALETTE.cardAlt,
                    color: ready ? PALETTE.sage : PALETTE.muted,
                    border: `1.5px solid ${ready ? PALETTE.sage : PALETTE.border}`,
                    padding: "5px 11px 5px 6px",
                  }}
                >
                  <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={22} />
                  {player.nickname}
                  {ready ? <CheckCircle2 size={12} /> : null}
                </span>
              );
            })}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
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
              <Play size={17} /> Start Clue Circle
            </button>
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_round" })}
              style={{
                width: "100%",
                minHeight: 40,
                padding: "11px 14px",
                fontSize: 13,
                color: PALETTE.terracotta,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <SkipForward size={14} /> Re-deal Word
            </button>
          </div>
        </div>
      </>
    );
  } else if (view.phase === "clue_circle") {
    content = (
      <>
        <HostSecretCard
          view={view}
          open={secretsOpen}
          onToggle={() => setSecretsOpen((v) => !v)}
        />

        <div
          className="imposter-card"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 16, fontWeight: 900, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Hand size={17} color={PALETTE.plum} /> Clue Circle
            </div>
            {discussionTimer.active ? (
              <span style={{ width: 120 }}>
                <CountdownDisplay
                  remainingMs={discussionTimer.remainingMs}
                  totalMs={discussionTimer.totalMs}
                  paused={discussionTimer.paused}
                  size={26}
                  accent={PALETTE.plum}
                />
              </span>
            ) : (
              <span
                className="imposter-chip"
                style={{
                  background: PALETTE.cardAlt,
                  color: PALETTE.muted,
                  border: `1px solid ${PALETTE.border}`,
                }}
              >
                <Clock size={12} /> Untimed
              </span>
            )}
          </div>

          <SpeakingOrderList view={view} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button
              type="button"
              className="imposter-btn imposter-btn-sage"
              onClick={() =>
                dispatch({
                  type: "next_speaker",
                  expectedSpeakerIndex: view.currentSpeakerIndex,
                })
              }
              disabled={view.currentSpeakerIndex >= view.totalPlayers - 1}
              style={{
                minHeight: 50,
                fontSize: 14,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Hand size={15} /> Next Speaker
            </button>
            <button
              type="button"
              className="imposter-btn imposter-btn-primary"
              onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
              style={{
                minHeight: 50,
                fontSize: 14,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Vote size={15} /> Open Voting
            </button>
            {view.config.discussionDurationSec > 0 ? (
              <button
                type="button"
                className="imposter-btn imposter-btn-ghost"
                onClick={() => dispatch({ type: "gm_pause_toggle" })}
                style={{
                  minHeight: 46,
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                {view.paused ? <Play size={14} /> : <Pause size={14} />}
                {view.paused ? "Resume" : "Pause"}
              </button>
            ) : null}
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_round" })}
              style={{
                minHeight: 46,
                fontSize: 13,
                color: PALETTE.terracotta,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                gridColumn: view.config.discussionDurationSec > 0 ? undefined : "span 2",
              }}
            >
              <SkipForward size={14} /> Re-deal Word
            </button>
          </div>
        </div>
      </>
    );
  } else if (view.phase === "voting") {
    const progress = view.moderatorVoteProgress ?? [];
    content = (
      <>
        <HostSecretCard
          view={view}
          open={secretsOpen}
          onToggle={() => setSecretsOpen((v) => !v)}
        />

        <div
          className="imposter-card"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 16, fontWeight: 900, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Vote size={17} color={PALETTE.plum} /> Live Voting
            </div>
            <span
              className="imposter-chip"
              style={{
                background: PALETTE.plumSoft,
                color: PALETTE.plum,
                border: "1px solid #DFC2D3",
              }}
            >
              <Lock size={12} /> {view.votedCount} / {view.totalPlayers} voted
            </span>
          </div>

          {votingTimer.active ? (
            <div style={{ width: "100%", maxWidth: 220, margin: "0 auto" }}>
              <CountdownDisplay
                remainingMs={votingTimer.remainingMs}
                totalMs={votingTimer.totalMs}
                paused={votingTimer.paused}
                size={44}
                accent={PALETTE.plum}
              />
            </div>
          ) : null}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {progress.map((row) => (
              <div
                key={row.voterId}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 10px",
                  borderRadius: 12,
                  background: row.targetId ? PALETTE.cardAlt : PALETTE.card,
                  border: `1px dashed ${row.targetId ? PALETTE.border : PALETTE.borderStrong}`,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                <AvatarBadge
                  color={row.voterAvatarColor}
                  icon={row.voterAvatarIcon}
                  size={24}
                />
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {row.voterNickname}
                </span>
                <ArrowRight size={13} color={PALETTE.muted} />
                {row.targetId ? (
                  <>
                    <span
                      style={{
                        flex: 1,
                        color: row.targetWasImposter ? PALETTE.sage : PALETTE.espresso,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {row.targetNickname}
                    </span>
                    {row.targetWasImposter ? (
                      <CheckCircle2 size={14} color={PALETTE.sage} />
                    ) : null}
                  </>
                ) : (
                  <span style={{ flex: 1, color: PALETTE.muted, fontWeight: 600 }}>
                    Still deciding…
                  </span>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button
              type="button"
              className="imposter-btn imposter-btn-primary"
              onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
              style={{
                minHeight: 52,
                fontSize: 15,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <VenetianMask size={16} /> Reveal Votes
            </button>
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() => dispatch({ type: "gm_pause_toggle" })}
              style={{
                minHeight: 52,
                fontSize: 14,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              {view.paused ? <Play size={15} /> : <Pause size={15} />}
              {view.paused ? "Resume" : "Pause"}
            </button>
            <button
              type="button"
              className="imposter-btn imposter-btn-ghost"
              onClick={() => dispatch({ type: "gm_skip_round" })}
              style={{
                minHeight: 44,
                fontSize: 13,
                color: PALETTE.terracotta,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                gridColumn: "span 2",
              }}
            >
              <SkipForward size={14} /> Skip Round (No Points)
            </button>
          </div>
        </div>
      </>
    );
  } else if (view.phase === "reveal") {
    const reveal = view.reveal;
    const crewWon = reveal?.outcome === "crew_wins";
    content = (
      <div
        className="imposter-card"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {crewWon ? (
            <ShieldCheck size={20} color={PALETTE.sage} />
          ) : (
            <VenetianMask size={20} color={PALETTE.terracotta} />
          )}
          <div style={{ fontSize: 17, fontWeight: 900 }}>
            {crewWon ? "IMPOSTER CAUGHT!" : "IMPOSTER ESCAPED!"}
          </div>
        </div>

        {reveal ? (
          <>
            <div
              style={{
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 14,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: PALETTE.muted, textTransform: "uppercase" }}>
                Secret Word
              </div>
              <div style={{ fontSize: 24, fontWeight: 900 }}>{reveal.secretWord}</div>
              <div style={{ display: "flex", gap: 6 }}>
                <CategoryChip label={reveal.secretCategory} />
                <DifficultyPill difficulty={reveal.secretDifficulty} />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {reveal.voteTallies.map((tally) => (
                <div
                  key={tally.participantId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 10px",
                    borderRadius: 12,
                    background: tally.isAccused
                      ? PALETTE.plumSoft
                      : tally.isImposter
                        ? PALETTE.terracottaSoft
                        : PALETTE.cardAlt,
                    border: `1px solid ${tally.isAccused ? PALETTE.plum : PALETTE.border}`,
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  <AvatarBadge color={tally.avatarColor} icon={tally.avatarIcon} size={24} />
                  <span style={{ flex: 1 }}>{tally.nickname}</span>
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
                  <span className="imposter-tabular" style={{ fontWeight: 900 }}>
                    {tally.votes}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gap: 8 }}>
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
                {view.roundNumber >= view.totalRounds ? "See Final Podium" : "Next Round"}
                <ChevronRight size={18} />
              </button>
              {view.roundNumber < view.totalRounds ? (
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
          </>
        ) : null}
      </div>
    );
  } else if (view.phase === "leaderboard") {
    content = (
      <div
        className="imposter-card"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Crown size={20} color={PALETTE.ochre} />
          <div style={{ fontSize: 18, fontWeight: 900 }}>Standings</div>
        </div>
        <StandingsBoard leaderboard={leaderboard} />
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
          Next Round <ChevronRight size={18} />
        </button>
      </div>
    );
  } else {
    content = (
      <div
        className="imposter-card"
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
        {view.podium?.highlights && view.podium.highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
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
                  padding: "9px 11px",
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: PALETTE.muted }}>
                  {h.label}
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>{h.value}</div>
              </div>
            ))}
          </div>
        ) : null}
        <StandingsBoard leaderboard={leaderboard} />
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: PALETTE.muted }}>
          <Sparkles size={13} /> Game complete — result submitted.
        </div>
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
