import type { GameStageProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  Clock,
  Lock,
  Megaphone,
  Pause,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  VenetianMask,
  Vote,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  IMPOSTER_DISCUSSION_TIMER_ID,
  IMPOSTER_VOTING_TIMER_ID,
} from "../shared/index.js";
import type { ImposterView } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  DifficultyPill,
  ImposterStyles,
  StandingsBoard,
  formatClock,
  useGameTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

function StageShell({
  view,
  children,
}: {
  view: ImposterView;
  children: ReactNode;
}) {
  const phaseLabel: Record<ImposterView["phase"], string> = {
    roles: "SECRET ROLES",
    clue_circle: "CLUE CIRCLE",
    voting: "VOTING",
    reveal: "UNMASKING",
    leaderboard: "STANDINGS",
    podium: "PODIUM",
  };

  return (
    <div
      className="imposter-scope imposter-felt"
      style={{
        minHeight: "calc(100dvh - 68px)",
        boxSizing: "border-box",
        width: "100%",
        padding: "clamp(10px, 1.4vw, 20px) clamp(14px, 2vw, 28px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.2vw, 16px)",
      }}
    >
      <ImposterStyles />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span
            className="imposter-chip"
            style={{
              background: "rgba(138, 59, 107, 0.35)",
              color: "#F2C7E0",
              border: "1px solid rgba(138, 59, 107, 0.65)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <VenetianMask size={15} /> IMPOSTER
          </span>
          <span
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Round {view.roundNumber} of {Math.max(view.totalRounds, view.roundNumber)} ·{" "}
            {phaseLabel[view.phase]}
          </span>
        </div>

        {view.paused ? (
          <span
            className="imposter-chip"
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
            {view.packTitles[0] ?? "Club Edition"}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "clamp(8px, 1.2vw, 16px)",
          minHeight: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function StageAvatarGrid({
  view,
  mode,
}: {
  view: ImposterView;
  mode: "ready" | "voted";
}) {
  const marked = new Set(
    mode === "ready" ? view.readyParticipantIds : view.votedParticipantIds,
  );
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(140px, 30vw), 1fr))",
        gap: "clamp(10px, 1.4vw, 18px)",
      }}
    >
      {view.speakerOrder.map((player) => {
        const active = marked.has(player.id);
        return (
          <div
            key={player.id}
            className={`imposter-felt-card ${active ? "imposter-pop" : ""}`}
            style={{
              padding: "clamp(10px, 1.4vw, 18px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              border: `2px solid ${
                active
                  ? mode === "ready"
                    ? "rgba(45, 122, 94, 0.75)"
                    : "rgba(138, 59, 107, 0.85)"
                  : "rgba(255,255,255,0.06)"
              }`,
              background: active
                ? mode === "ready"
                  ? "rgba(45, 122, 94, 0.22)"
                  : "rgba(138, 59, 107, 0.24)"
                : PALETTE.feltCardAlt,
              opacity: active ? 1 : 0.72,
            }}
          >
            <div style={{ position: "relative" }}>
              <AvatarBadge
                color={player.avatarColor}
                icon={player.avatarIcon}
                size={64}
                ringColor={
                  active
                    ? mode === "ready"
                      ? "#8FE0C0"
                      : "#F2C7E0"
                    : PALETTE.feltBorder
                }
              />
              {active ? (
                <span
                  style={{
                    position: "absolute",
                    right: -4,
                    bottom: -4,
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: mode === "ready" ? PALETTE.sage : PALETTE.plum,
                    color: "#FFFFFF",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `2px solid ${PALETTE.feltCard}`,
                  }}
                >
                  {mode === "ready" ? <CheckCircle2 size={15} /> : <Lock size={14} />}
                </span>
              ) : null}
            </div>
            <span
              style={{
                fontSize: "clamp(14px, 1.6vw, 24px)",
                fontWeight: 800,
                color: active ? PALETTE.feltText : PALETTE.feltMuted,
                maxWidth: "100%",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {player.nickname}
            </span>
            <span
              className="imposter-chip"
              style={{
                background: active
                  ? mode === "ready"
                    ? "rgba(45, 122, 94, 0.4)"
                    : "rgba(138, 59, 107, 0.45)"
                  : "rgba(255,255,255,0.05)",
                color: active ? PALETTE.feltText : PALETTE.feltMuted,
                border: "1px solid rgba(255,255,255,0.08)",
                fontSize: "clamp(10px, 1vw, 14px)",
              }}
            >
              {active
                ? mode === "ready"
                  ? "READY"
                  : "VOTE LOCKED"
                : mode === "ready"
                  ? "CHECKING…"
                  : "VOTING…"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<ImposterView>) {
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

  // NOTE: StageView deliberately NEVER reads mySecretWord, imposterHint,
  // fellowImposters or moderatorSecret. It only ever shows public/reveal data.
  let body: ReactNode;

  if (view.phase === "roles") {
    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(10px, 1.6vw, 20px)",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: "rgba(138, 59, 107, 0.35)",
              color: "#F2C7E0",
              border: "1px solid rgba(138, 59, 107, 0.6)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <VenetianMask size={16} /> SECRET ROLES
          </span>

          <div
            style={{
              fontSize: "clamp(40px, 6.4vw, 92px)",
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: PALETTE.feltText,
            }}
          >
            Check Your Phones!
          </div>

          <div
            style={{
              fontSize: "clamp(16px, 1.9vw, 28px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
            }}
          >
            Everyone peek privately at their secret card — shield your screen!
          </div>

          <div style={{ display: "flex", gap: "clamp(8px, 1.2vw, 16px)", flexWrap: "wrap", justifyContent: "center" }}>
            <span
              className="imposter-chip"
              style={{
                background: "rgba(45, 122, 94, 0.28)",
                color: "#9BE8CB",
                border: "1px solid rgba(45, 122, 94, 0.55)",
                fontSize: "clamp(14px, 1.7vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <CheckCircle2 size={18} /> {view.readyCount} / {view.totalPlayers} ready
            </span>
            <span
              className="imposter-chip"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(14px, 1.7vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <Users size={18} /> {view.effectiveImposterCount}{" "}
              {view.effectiveImposterCount === 1 ? "imposter" : "imposters"} among{" "}
              {view.totalPlayers}
            </span>
          </div>
        </div>

        <StageAvatarGrid view={view} mode="ready" />
      </>
    );
  } else if (view.phase === "clue_circle") {
    const current = view.speakerOrder[view.currentSpeakerIndex] ?? null;
    const urgent = !discussionTimer.paused && discussionTimer.active && discussionTimer.remainingMs <= 10000;

    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(10px, 1.5vw, 20px)",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: "rgba(138, 59, 107, 0.35)",
              color: "#F2C7E0",
              border: "1px solid rgba(138, 59, 107, 0.6)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Megaphone size={16} /> UP NOW · CLUE {view.currentSpeakerIndex + 1} OF{" "}
            {Math.max(1, view.totalPlayers)}
          </span>

          {current ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(14px, 2vw, 30px)",
                flexWrap: "wrap",
                justifyContent: "center",
              }}
            >
              <AvatarBadge
                color={current.avatarColor}
                icon={current.avatarIcon}
                size={112}
                ringColor="#F2C7E0"
              />
              <div
                style={{
                  fontSize: "clamp(44px, 7vw, 104px)",
                  fontWeight: 900,
                  lineHeight: 1.02,
                  letterSpacing: "-0.02em",
                  color: PALETTE.feltText,
                }}
              >
                {current.nickname}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: "clamp(28px, 4vw, 56px)", fontWeight: 800, color: PALETTE.feltMuted }}>
              Waiting for a speaker…
            </div>
          )}

          <div
            style={{
              fontSize: "clamp(16px, 1.9vw, 28px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
            }}
          >
            Give one clue out loud — clever, not too obvious!
          </div>

          {discussionTimer.active ? (
            <>
              <div
                className={`imposter-tabular ${urgent ? "imposter-clock-urgent" : ""}`}
                style={{
                  fontSize: "clamp(72px, 12vw, 160px)",
                  fontWeight: 900,
                  lineHeight: 0.95,
                  letterSpacing: "-0.04em",
                  color: urgent ? PALETTE.terracotta : PALETTE.feltText,
                }}
              >
                {formatClock(discussionTimer.remainingMs)}
              </div>
              <div
                style={{
                  width: "min(760px, 80vw)",
                  height: 12,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.1)",
                  border: `1px solid ${PALETTE.feltBorder}`,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${
                      discussionTimer.totalMs > 0
                        ? Math.max(
                            0,
                            Math.min(1, discussionTimer.remainingMs / discussionTimer.totalMs),
                          ) * 100
                        : 0
                    }%`,
                    height: "100%",
                    borderRadius: 999,
                    background: urgent ? PALETTE.terracotta : PALETTE.ochre,
                    transition: "width 0.12s linear",
                  }}
                />
              </div>
            </>
          ) : (
            <span
              className="imposter-chip"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(14px, 1.7vw, 24px)",
                padding: "10px 20px",
              }}
            >
              <Clock size={18} /> Untimed clue circle
            </span>
          )}
        </div>

        <div
          className="imposter-felt-card"
          style={{
            padding: "clamp(12px, 1.6vw, 22px)",
            display: "flex",
            gap: "clamp(8px, 1.4vw, 20px)",
            flexWrap: "wrap",
            justifyContent: "center",
          }}
        >
          {view.speakerOrder.map((player, index) => {
            const isCurrent = index === view.currentSpeakerIndex;
            const isDone = index < view.currentSpeakerIndex;
            return (
              <div
                key={player.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 5,
                  opacity: isDone ? 0.5 : 1,
                }}
              >
                <div style={{ position: "relative" }}>
                  <AvatarBadge
                    color={player.avatarColor}
                    icon={player.avatarIcon}
                    size={isCurrent ? 58 : 46}
                    ringColor={
                      isCurrent ? "#F2C7E0" : isDone ? PALETTE.sage : PALETTE.feltBorder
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
                        border: `2px solid ${PALETTE.feltCard}`,
                      }}
                    >
                      <CheckCircle2 size={12} />
                    </span>
                  ) : null}
                </div>
                <span
                  style={{
                    fontSize: "clamp(11px, 1.1vw, 16px)",
                    fontWeight: 800,
                    color: isCurrent ? "#F2C7E0" : PALETTE.feltMuted,
                  }}
                >
                  {player.nickname}
                </span>
              </div>
            );
          })}
        </div>
      </>
    );
  } else if (view.phase === "voting") {
    const urgentVote = !votingTimer.paused && votingTimer.active && votingTimer.remainingMs <= 10000;

    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(8px, 1.2vw, 16px)",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: "rgba(224, 90, 58, 0.22)",
              color: "#FFB199",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Vote size={16} /> VOTE ON YOUR PHONES
          </span>

          <div
            style={{
              fontSize: "clamp(32px, 4.8vw, 70px)",
              fontWeight: 900,
              lineHeight: 1.04,
              color: PALETTE.feltText,
            }}
          >
            Who Is the Imposter?
          </div>

          <div style={{ display: "flex", gap: "clamp(10px, 1.4vw, 18px)", flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
            {votingTimer.active ? (
              <span
                className={`imposter-tabular ${urgentVote ? "imposter-clock-urgent" : ""}`}
                style={{
                  fontSize: "clamp(34px, 4.6vw, 68px)",
                  fontWeight: 900,
                  lineHeight: 1,
                  color: urgentVote ? PALETTE.terracotta : PALETTE.feltText,
                }}
              >
                {formatClock(votingTimer.remainingMs)}
              </span>
            ) : null}
            <span
              className="imposter-chip"
              style={{
                background: "rgba(138, 59, 107, 0.32)",
                color: "#F2C7E0",
                border: "1px solid rgba(138, 59, 107, 0.65)",
                fontSize: "clamp(14px, 1.7vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <Lock size={18} /> {view.votedCount} / {view.totalPlayers} voted
            </span>
          </div>
        </div>

        <StageAvatarGrid view={view} mode="voted" />
      </>
    );
  } else if (view.phase === "reveal") {
    const reveal = view.reveal;
    const crewWon = reveal?.outcome === "crew_wins";
    const maxVotes = Math.max(1, ...(reveal?.voteTallies.map((t) => t.votes) ?? [1]));

    body = reveal ? (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.05fr) minmax(0, 0.95fr)",
          gap: "clamp(10px, 1.2vw, 16px)",
          alignItems: "start",
        }}
      >
        <div
          className="imposter-felt-card imposter-pop"
          style={{
            padding: "clamp(12px, 1.4vw, 20px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(6px, 0.8vw, 10px)",
            textAlign: "center",
            border: `3px solid ${crewWon ? "rgba(45,122,94,0.85)" : "rgba(224,90,58,0.85)"}`,
            background: crewWon ? "rgba(45, 122, 94, 0.16)" : "rgba(138, 59, 107, 0.22)",
          }}
        >
          <span
            className="imposter-chip"
            style={{
              background: crewWon ? PALETTE.sage : PALETTE.terracotta,
              color: "#FFFFFF",
              letterSpacing: "0.18em",
              fontSize: "clamp(11px, 1.2vw, 16px)",
              padding: "6px 14px",
            }}
          >
            {crewWon ? <ShieldCheck size={16} /> : <VenetianMask size={16} />}
            {crewWon ? "IMPOSTER CAUGHT!" : "IMPOSTER ESCAPED!"}
          </span>

          <div
            style={{
              fontSize: "clamp(16px, 1.8vw, 24px)",
              fontWeight: 900,
              color: PALETTE.feltText,
              lineHeight: 1.15,
            }}
          >
            {crewWon
              ? `${reveal.accusedNickname ?? "The Imposter"} was voted out!`
              : reveal.isTie
                ? reveal.accusedParticipantId === null &&
                  reveal.voteTallies.every((t) => t.votes === 0)
                  ? "Nobody voted — the Imposter slipped away!"
                  : "The room split — the Imposter slipped away!"
                : `${reveal.accusedNickname ?? "An innocent"} was innocent!`}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <CategoryChip label={reveal.secretCategory} dark />
            <DifficultyPill difficulty={reveal.secretDifficulty} dark />
          </div>

          <div
            style={{
              fontSize: "clamp(32px, 3.8vw, 56px)",
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            {reveal.secretWord}
          </div>
          <div
            style={{
              fontSize: "clamp(10px, 1vw, 14px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
            }}
          >
            was the secret word
          </div>

          <div
            style={{
              display: "flex",
              gap: "clamp(8px, 1vw, 14px)",
              flexWrap: "wrap",
              justifyContent: "center",
              marginTop: 2,
            }}
          >
            {reveal.imposters.map((imposter) => (
              <div
                key={imposter.id}
                className="imposter-pop"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                  padding: "clamp(6px, 0.8vw, 10px) clamp(10px, 1.2vw, 16px)",
                  borderRadius: 18,
                  background: "rgba(224, 90, 58, 0.2)",
                  border: "2px solid rgba(224, 90, 58, 0.6)",
                }}
              >
                <AvatarBadge
                  color={imposter.avatarColor}
                  icon={imposter.avatarIcon}
                  size={48}
                  ringColor={PALETTE.terracotta}
                />
                <span
                  style={{
                    fontSize: "clamp(14px, 1.5vw, 22px)",
                    fontWeight: 900,
                    color: PALETTE.feltText,
                  }}
                >
                  {imposter.nickname}
                </span>
                <span
                  className="imposter-chip"
                  style={{
                    background: PALETTE.terracotta,
                    color: "#FFFFFF",
                    border: "none",
                    fontSize: "clamp(12px, 1vw, 13px)",
                    letterSpacing: "0.1em",
                  }}
                >
                  <VenetianMask size={12} /> THE IMPOSTER
                </span>
              </div>
            ))}
          </div>
        </div>

        <div
          className="imposter-felt-card"
          style={{
            padding: "clamp(10px, 1.2vw, 18px)",
            display: "flex",
            flexDirection: "column",
            gap: "clamp(4px, 0.6vw, 8px)",
          }}
        >
          <div
            style={{
              fontSize: "clamp(11px, 1.1vw, 15px)",
              fontWeight: 800,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: PALETTE.feltMuted,
            }}
          >
            Vote Tally
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "clamp(4px, 0.5vw, 7px)" }}>
            {reveal.voteTallies.map((tally) => {
              const pct = Math.round((tally.votes / maxVotes) * 100);
              return (
                <div
                  key={tally.participantId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      width: "clamp(100px, 11vw, 150px)",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      flexShrink: 0,
                    }}
                  >
                    <AvatarBadge
                      color={tally.avatarColor}
                      icon={tally.avatarIcon}
                      size={26}
                    />
                    <span
                      style={{
                        fontSize: "clamp(12px, 1.3vw, 18px)",
                        fontWeight: 800,
                        color: PALETTE.feltText,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tally.nickname}
                    </span>
                  </div>
                  <div
                    style={{
                      flex: 1,
                      height: "clamp(12px, 1.3vw, 18px)",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.08)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: tally.isImposter
                          ? PALETTE.terracotta
                          : tally.isAccused
                            ? PALETTE.ochre
                            : PALETTE.plum,
                        transition: "width 0.3s ease",
                      }}
                    />
                  </div>
                  <span
                    className="imposter-tabular"
                    style={{
                      width: 44,
                      textAlign: "right",
                      fontSize: "clamp(14px, 1.5vw, 22px)",
                      fontWeight: 900,
                      color: tally.isImposter ? "#FFB199" : PALETTE.feltText,
                    }}
                  >
                    {tally.votes}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    ) : null;
  } else if (view.phase === "leaderboard") {
    body = (
      <div
        className="imposter-felt-card"
        style={{
          padding: "clamp(18px, 2.6vw, 40px)",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <div
          style={{
            fontSize: "clamp(28px, 4vw, 56px)",
            fontWeight: 900,
            color: PALETTE.feltText,
            lineHeight: 1.05,
          }}
        >
          Standings
        </div>
        <StandingsBoard leaderboard={leaderboard} dark />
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
            className="imposter-chip"
            style={{
              background: "rgba(217, 155, 38, 0.2)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.2em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Sparkles size={16} /> FINAL PODIUM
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
                className="imposter-felt-card"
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
          className="imposter-felt-card"
          style={{ padding: "clamp(16px, 2.2vw, 32px)" }}
        >
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  }

  return <StageShell view={view}>{body}</StageShell>;
}
