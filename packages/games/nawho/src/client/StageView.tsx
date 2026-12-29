import type { GameStageProps } from "@raucous/game-sdk";
import {
  Check,
  Clock,
  Crown,
  Flame,
  Lock,
  Mic,
  Pause,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  NAWHO_DEFEND_TIMER_ID,
  NAWHO_VOTING_TIMER_ID,
} from "../shared/index.js";
import type { NaWhoPlayerPublic, NaWhoPromptPublic, NaWhoView } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  NaWhoStyles,
  SpicePill,
  StandingsBoard,
  VoteTallyBars,
  formatSeconds,
  useGameTimer,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Stage shell                                                                */
/* -------------------------------------------------------------------------- */

function StageShell({
  view,
  children,
}: {
  view: NaWhoView;
  children: ReactNode;
}) {
  return (
    <div
      className="nawho-scope nawho-felt"
      style={{
        minHeight: "calc(100dvh - 68px)",
        width: "100%",
        padding: "clamp(10px, 1.4vw, 22px) clamp(14px, 2.2vw, 32px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.1vw, 14px)",
      }}
    >
      <NaWhoStyles />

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
            className="nawho-chip"
            style={{
              background: "rgba(217, 155, 38, 0.3)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.65)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Flame size={15} />
            MOST LIKELY TO…
          </span>
          <span
            className="nawho-tabular tabular-nums"
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Round {Math.min(view.roundNumber, Math.max(view.totalRounds, 1))} of{" "}
            {view.totalRounds}
          </span>
        </div>

        {view.paused ? (
          <span
            className="nawho-chip"
            style={{
              background: "rgba(223, 84, 53, 0.26)",
              color: "#FFB199",
              border: "1px solid rgba(223, 84, 53, 0.55)",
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
              fontSize: "clamp(12px, 1.3vw, 18px)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: "50vw",
            }}
          >
            {view.packTitles.join(" · ") || "Most Likely To… Night"}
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

/* -------------------------------------------------------------------------- */
/* Shared stage pieces                                                        */
/* -------------------------------------------------------------------------- */

function StagePrompt({
  prompt,
  size = "hero",
}: {
  prompt: NaWhoPromptPublic;
  size?: "hero" | "large" | "compact";
}) {
  const fontSize =
    size === "hero"
      ? "clamp(34px, 5.4vw, 86px)"
      : size === "large"
        ? "clamp(26px, 4.2vw, 64px)"
        : "clamp(16px, 1.8vw, 28px)";
  return (
    <div
      style={{
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: size === "compact" ? 6 : "clamp(8px, 1.4vw, 18px)",
      }}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", alignItems: "center" }}>
        {size !== "compact" ? (
          <span
            style={{
              fontSize: "clamp(11px, 1.2vw, 17px)",
              fontWeight: 900,
              letterSpacing: "0.2em",
              color: PALETTE.stageOchre,
            }}
          >
            MOST LIKELY TO…
          </span>
        ) : null}
        <CategoryChip label={prompt.category} dark compact={size === "compact"} />
        <SpicePill spice={prompt.spice} dark compact={size === "compact"} />
      </div>
      <div
        className="nawho-display"
        style={{
          fontSize,
          fontWeight: 900,
          lineHeight: 1.06,
          letterSpacing: "-0.02em",
          color: PALETTE.feltText,
          maxWidth: size === "compact" ? "min(1080px, 90vw)" : "min(1220px, 94vw)",
          minWidth: 0,
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {prompt.prompt}
      </div>
    </div>
  );
}

function StageAvatar({
  player,
  size,
  voted = false,
}: {
  player: NaWhoPlayerPublic;
  size: number;
  voted?: boolean;
}) {
  return (
    <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
      <AvatarBadge
        color={player.avatarColor}
        icon={player.avatarIcon}
        size={size}
        ringColor={voted ? PALETTE.stageSage : "rgba(247, 241, 232, 0.2)"}
      />
      {voted ? (
        <span
          style={{
            position: "absolute",
            right: -3,
            bottom: -3,
            width: Math.max(16, Math.round(size * 0.36)),
            height: Math.max(16, Math.round(size * 0.36)),
            borderRadius: "50%",
            background: PALETTE.stageSage,
            color: PALETTE.felt,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            border: `2px solid ${PALETTE.felt}`,
          }}
        >
          <Check size={Math.max(10, Math.round(size * 0.22))} strokeWidth={3} />
        </span>
      ) : null}
    </span>
  );
}

function StagePlayerRoster({
  players,
  votedIds,
  showVoted,
  size,
}: {
  players: NaWhoPlayerPublic[];
  votedIds?: string[];
  showVoted?: boolean;
  size?: number;
}) {
  const votedSet = new Set(votedIds ?? []);
  const avatarSize = size ?? 48;
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "clamp(8px, 1.2vw, 16px)",
      }}
    >
      {players.map((player) => (
        <div
          key={player.id}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 5,
            opacity: !player.connected ? 0.55 : 1,
          }}
        >
          <StageAvatar
            player={player}
            size={avatarSize}
            voted={showVoted ? votedSet.has(player.id) : false}
          />
          <span
            style={{
              fontSize: "clamp(13px, 1.05vw, 16px)",
              fontWeight: 800,
              color: PALETTE.feltText,
              maxWidth: avatarSize + 34,
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              textAlign: "center",
              lineHeight: 1.15,
            }}
          >
            {player.nickname}
          </span>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Phase views                                                                */
/* -------------------------------------------------------------------------- */

function StageIntro({ view }: { view: NaWhoView }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(12px, 1.8vw, 24px)",
      }}
    >
      {view.prompt ? (
        <StagePrompt prompt={view.prompt} size="hero" />
      ) : (
        <div style={{ fontSize: 32, fontWeight: 800, color: PALETTE.feltText }}>
          Shuffling the prompt deck…
        </div>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          color: PALETTE.feltMuted,
          fontWeight: 700,
          fontSize: "clamp(14px, 1.6vw, 24px)",
        }}
      >
        <Lock size={18} color={PALETTE.stageOchre} />
        Get ready to point fingers… voting opens in a moment
      </div>

      <StagePlayerRoster players={view.players} size={54} />
    </div>
  );
}

function StageVoting({
  view,
  timer,
}: {
  view: NaWhoView;
  timer: GameTimerState;
}) {
  const urgent = !view.paused && timer.remainingMs <= 10000;
  const remainingSec = Math.max(0, Math.ceil(timer.remainingMs / 1000));
  const progress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;
  const lockProgress =
    view.eligibleVoterCount > 0 ? view.votedCount / view.eligibleVoterCount : 0;
  const waiting = Math.max(0, view.eligibleVoterCount - view.votedCount);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(8px, 1.4vw, 18px)",
      }}
    >
      {view.prompt ? <StagePrompt prompt={view.prompt} size="large" /> : null}

      <div
        className="nawho-felt-card"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(14px, 2.2vw, 34px)",
          padding: "clamp(10px, 1.4vw, 20px) clamp(16px, 2.8vw, 40px)",
          flexWrap: "wrap",
          justifyContent: "center",
          width: "min(1120px, 92vw)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          <span
            style={{
              fontSize: "clamp(11px, 1.1vw, 16px)",
              fontWeight: 800,
              letterSpacing: "0.16em",
              color: PALETTE.feltMuted,
            }}
          >
            {view.paused ? "TIMER PAUSED" : "SECONDS TO POINT"}
          </span>
          <span
            className={`nawho-tabular tabular-nums ${urgent && !view.paused ? "nawho-clock-urgent" : ""}`}
            style={{
              fontSize: "clamp(48px, 7.2vw, 108px)",
              fontWeight: 900,
              lineHeight: 0.95,
              letterSpacing: "-0.03em",
              color: view.paused
                ? PALETTE.feltMuted
                : urgent
                  ? PALETTE.stageTerracotta
                  : PALETTE.stageOchre,
            }}
          >
            {remainingSec}
            <span style={{ fontSize: "0.35em", marginLeft: 4 }}>s</span>
          </span>
          <div
            style={{
              width: "clamp(180px, 24vw, 360px)",
              height: 10,
              borderRadius: 999,
              background: "rgba(255,255,255,0.12)",
              overflow: "hidden",
              marginTop: 4,
            }}
          >
            <div
              style={{
                width: `${progress * 100}%`,
                height: "100%",
                borderRadius: 999,
                background: urgent ? PALETTE.stageTerracotta : PALETTE.stageOchre,
                transition: "width 0.12s linear",
              }}
            />
          </div>
        </div>

        <div
          style={{
            width: 1,
            alignSelf: "stretch",
            background: PALETTE.feltBorder,
            display: "none",
          }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            minWidth: "min(340px, 80vw)",
            flex: "1 1 320px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: "clamp(14px, 1.6vw, 24px)",
                fontWeight: 800,
                color: PALETTE.feltText,
              }}
            >
              <Lock size={18} color={PALETTE.stageSage} />
              Locked in
            </span>
            <span
              className="nawho-tabular tabular-nums"
              style={{
                fontSize: "clamp(22px, 2.8vw, 42px)",
                fontWeight: 900,
                color: PALETTE.stageSage,
              }}
            >
              {view.votedCount}/{view.eligibleVoterCount}
            </span>
          </div>

          <div
            style={{
              width: "100%",
              height: 12,
              borderRadius: 999,
              background: "rgba(255,255,255,0.12)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.round(lockProgress * 100)}%`,
                height: "100%",
                borderRadius: 999,
                background: PALETTE.stageSage,
                transition: "width 0.3s ease",
              }}
            />
          </div>

          <div
            style={{
              fontSize: "clamp(12px, 1.3vw, 18px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
            }}
          >
            {waiting === 0
              ? "Everyone is in — revealing the room!"
              : `Waiting on ${waiting} ${waiting === 1 ? "player" : "players"} — picks stay secret!`}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              marginTop: 2,
            }}
          >
            {view.players.map((player) => {
              const voted = view.votedIds.includes(player.id);
              return (
                <span
                  key={player.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 10px 3px 4px",
                    borderRadius: 999,
                    background: voted ? "rgba(87, 174, 142, 0.2)" : "rgba(255,255,255,0.07)",
                    border: `1px solid ${
                      voted ? "rgba(87, 174, 142, 0.6)" : "rgba(255,255,255,0.14)"
                    }`,
                    color: voted ? PALETTE.feltText : PALETTE.feltMuted,
                    fontSize: "clamp(13px, 1.2vw, 17px)",
                    fontWeight: 800,
                  }}
                >
                  <AvatarBadge
                    color={player.avatarColor}
                    icon={player.avatarIcon}
                    size={22}
                    ringColor="transparent"
                  />
                  {player.nickname}
                  {voted ? <Check size={13} color={PALETTE.stageSage} strokeWidth={3} /> : null}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div
        style={{
          fontSize: "clamp(13px, 1.5vw, 22px)",
          fontWeight: 700,
          color: PALETTE.feltMuted,
          textAlign: "center",
        }}
      >
        Read the prompt, then secretly point at one person on your phone.
      </div>
    </div>
  );
}

function StageReveal({
  view,
  defendTimer,
}: {
  view: NaWhoView;
  defendTimer: GameTimerState;
}) {
  const reveal = view.reveal;
  if (!reveal) return null;
  const defend = view.defend;
  const winnersConnected = defend
    ? view.players.some((player) => player.connected && defend.winnerIds.includes(player.id))
    : false;

  const urgentDefend = defend?.active && !view.paused && defendTimer.remainingMs <= 5000;
  const defendSec = Math.max(0, Math.ceil(defendTimer.remainingMs / 1000));
  const defendProgress =
    defendTimer.totalMs > 0
      ? Math.max(0, Math.min(1, defendTimer.remainingMs / defendTimer.totalMs))
      : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(8px, 1.2vw, 16px)",
      }}
    >
      <StagePrompt prompt={reveal.prompt} size="compact" />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 92vw), 1fr))",
          gap: "clamp(12px, 1.8vw, 24px)",
          width: "min(1340px, 96vw)",
          alignItems: "stretch",
        }}
      >
        {/* Winner crown + defend spotlight */}
        <div
          className="nawho-felt-card"
          style={{
            padding: "clamp(10px, 1.4vw, 20px)",
            display: "flex",
            flexDirection: "column",
            gap: "clamp(8px, 1.1vw, 14px)",
            background: defend?.active
              ? `linear-gradient(160deg, rgba(231, 180, 78, 0.22), ${PALETTE.feltCard} 65%)`
              : PALETTE.feltCard,
            borderColor: reveal.landslide ? PALETTE.stageOchre : PALETTE.feltBorder,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="nawho-chip"
              style={{
                background: PALETTE.stageOchre,
                color: PALETTE.felt,
                letterSpacing: "0.12em",
                fontSize: "clamp(13px, 1.1vw, 16px)",
                padding: "6px 13px",
              }}
            >
              <Crown size={14} strokeWidth={2.6} />
              {reveal.landslide ? "LANDSLIDE CROWN" : "CROWNED"}
            </span>
            <span
              className="nawho-tabular tabular-nums"
              style={{
                fontSize: "clamp(11px, 1.1vw, 16px)",
                fontWeight: 700,
                color: PALETTE.feltMuted,
              }}
            >
              {reveal.totalVotes} {reveal.totalVotes === 1 ? "vote" : "votes"} cast
            </span>
            {reveal.landslide ? (
              <span
                className="nawho-chip nawho-stamp"
                style={{
                  marginLeft: "auto",
                  background: "rgba(223, 84, 53, 0.28)",
                  color: "#FFC5B4",
                  border: "1px solid rgba(223, 84, 53, 0.55)",
                  fontSize: "clamp(13px, 1.1vw, 16px)",
                }}
              >
                <Zap size={13} />
                +{reveal.pointsPerMatchingVoter} PTS
              </span>
            ) : (
              <span
                className="nawho-chip"
                style={{
                  marginLeft: "auto",
                  background: "rgba(255,255,255,0.08)",
                  color: PALETTE.feltText,
                  border: `1px solid ${PALETTE.feltBorder}`,
                  fontSize: "clamp(13px, 1.1vw, 16px)",
                }}
              >
                +{reveal.pointsPerMatchingVoter} PTS
              </span>
            )}
          </div>

          {reveal.winners.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {reveal.winners.map((winner) => (
                <div
                  key={winner.id}
                  className="nawho-crown-drop"
                  style={{ display: "flex", alignItems: "center", gap: "clamp(10px, 1.4vw, 18px)" }}
                >
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    <AvatarBadge
                      color={winner.avatarColor}
                      icon={winner.avatarIcon}
                      size={62}
                      ringColor={PALETTE.stageOchre}
                    />
                    <span
                      style={{
                        position: "absolute",
                        right: -6,
                        bottom: -6,
                        width: 32,
                        height: 32,
                        borderRadius: "50%",
                        background: PALETTE.stageOchre,
                        color: PALETTE.felt,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        border: `2px solid ${PALETTE.feltCard}`,
                      }}
                    >
                      <Crown size={17} strokeWidth={2.6} />
                    </span>
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      className="nawho-display"
                      style={{
                        fontSize:
                          winner.nickname.length > 12
                            ? "clamp(20px, 2.4vw, 34px)"
                            : "clamp(28px, 3.6vw, 52px)",
                        fontWeight: 900,
                        lineHeight: 1.2,
                        color: PALETTE.feltText,
                        whiteSpace: "normal",
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {winner.nickname}
                    </div>
                    <div
                      className="nawho-tabular tabular-nums"
                      style={{
                        fontSize: "clamp(13px, 1.5vw, 22px)",
                        fontWeight: 800,
                        color: PALETTE.stageOchre,
                      }}
                    >
                      {winner.voteCount} {winner.voteCount === 1 ? "vote" : "votes"} ·{" "}
                      {winner.percent}% of the table
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="nawho-display"
              style={{
                fontSize: "clamp(24px, 3vw, 44px)",
                fontWeight: 900,
                color: PALETTE.feltText,
              }}
            >
              Nobody voted!
            </div>
          )}

          {defend ? (
            <div
              style={{
                background: defend.active
                  ? "rgba(18, 15, 13, 0.55)"
                  : "rgba(255,255,255,0.05)",
                border: `1.5px solid ${
                  defend.active ? PALETTE.stageOchre : PALETTE.feltBorder
                }`,
                borderRadius: 18,
                padding: "clamp(10px, 1.4vw, 18px)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Mic
                  size={20}
                  color={defend.active ? PALETTE.stageOchre : PALETTE.feltMuted}
                />
                <span
                  style={{
                    fontSize: "clamp(13px, 1.5vw, 22px)",
                    fontWeight: 900,
                    letterSpacing: "0.1em",
                    color: defend.active ? PALETTE.stageOchre : PALETTE.feltMuted,
                  }}
                >
                  {defend.active
                    ? "DEFEND YOURSELF!"
                    : winnersConnected
                      ? "TIME'S UP!"
                      : "SPOTLIGHT ENDED"}
                </span>
                {defend.active ? (
                  <span
                    className="nawho-tabular tabular-nums"
                    style={{
                      marginLeft: "auto",
                      fontSize: "clamp(34px, 5vw, 76px)",
                      fontWeight: 900,
                      lineHeight: 0.9,
                      color: urgentDefend ? PALETTE.stageTerracotta : PALETTE.feltText,
                    }}
                  >
                    {defendSec}
                    <span style={{ fontSize: "0.4em", marginLeft: 3 }}>s</span>
                  </span>
                ) : (
                  <span
                    style={{
                      marginLeft: "auto",
                      fontSize: "clamp(12px, 1.2vw, 18px)",
                      fontWeight: 700,
                      color: PALETTE.feltMuted,
                    }}
                  >
                    {winnersConnected
                      ? `${defend.winnerNames.join(" & ")} survived the roast`
                      : "The crowned player left the table"}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: "clamp(13px, 1.5vw, 22px)",
                  fontWeight: 800,
                  color: PALETTE.feltText,
                }}
              >
                {defend.active
                  ? `${defend.winnerNames.join(" & ")} — plead your case out loud!`
                  : "Let the laughter settle, then move on."}
              </div>
              {defend.active ? (
                <div
                  style={{
                    width: "100%",
                    height: 12,
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.12)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${defendProgress * 100}%`,
                      height: "100%",
                      borderRadius: 999,
                      background: urgentDefend ? PALETTE.stageTerracotta : PALETTE.stageOchre,
                      transition: "width 0.12s linear",
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: PALETTE.feltMuted,
                fontSize: "clamp(12px, 1.3vw, 18px)",
                fontWeight: 700,
              }}
            >
              <Clock size={16} />
              No defence time — the crowned player takes the roast!
            </div>
          )}
        </div>

        {/* Animated vote bars */}
        <div
          className="nawho-felt-card"
          style={{
            padding: "clamp(10px, 1.4vw, 20px)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            minHeight: 0,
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
              style={{
                fontSize: "clamp(12px, 1.3vw, 18px)",
                fontWeight: 900,
                letterSpacing: "0.12em",
                color: PALETTE.feltMuted,
              }}
            >
              THE ROOM SPEAKS
            </span>
            <span
              className="nawho-chip nawho-tabular tabular-nums"
              style={{
                background: "rgba(255,255,255,0.08)",
                color: PALETTE.feltText,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(13px, 1.1vw, 16px)",
              }}
            >
              <Users size={13} />
              {reveal.totalVotes} {reveal.totalVotes === 1 ? "vote" : "votes"}
            </span>
          </div>
          <div className="nawho-scroll" style={{ overflowY: "auto", maxHeight: "52vh" }}>
            <VoteTallyBars
              reveal={reveal}
              dark
              compact
              showVoters
              maxRows={5}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function StagePodium({
  view,
  leaderboard,
}: {
  view: NaWhoView;
  leaderboard: GameStageProps<NaWhoView>["leaderboard"];
}) {
  const podium = view.podium;
  const mainCharacter = podium?.mainCharacter ?? null;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(12px, 2vw, 28px)",
        width: "min(1300px, 96vw)",
        margin: "0 auto",
      }}
    >
      <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <span
          className="nawho-chip"
          style={{
            background: PALETTE.stageOchre,
            color: PALETTE.felt,
            letterSpacing: "0.16em",
            fontSize: "clamp(11px, 1.1vw, 16px)",
            padding: "6px 16px",
          }}
        >
          <Trophy size={15} strokeWidth={2.5} />
          FINAL PODIUM
        </span>
        <div
          className="nawho-display nawho-crown-drop"
          style={{
            fontSize: "clamp(42px, 7vw, 110px)",
            fontWeight: 900,
            lineHeight: 0.98,
            letterSpacing: "-0.02em",
            color: PALETTE.feltText,
            maxWidth: "100%",
            minWidth: 0,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {podium?.winnerLabel ?? "Table Shaker"}
        </div>
        <div
          style={{
            fontSize: "clamp(15px, 1.8vw, 28px)",
            fontWeight: 700,
            color: PALETTE.stageOchre,
            maxWidth: "min(900px, 86vw)",
          }}
        >
          {podium?.summary ?? "The table has spoken!"}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 92vw), 1fr))",
          gap: "clamp(12px, 1.8vw, 24px)",
          width: "100%",
          alignItems: "start",
        }}
      >
        <div
          className="nawho-felt-card"
          style={{
            padding: "clamp(14px, 2vw, 24px)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            borderColor: mainCharacter ? PALETTE.stageOchre : PALETTE.feltBorder,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: mainCharacter ? PALETTE.stageOchre : "rgba(255,255,255,0.08)",
                color: mainCharacter ? PALETTE.felt : PALETTE.feltMuted,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Crown size={22} strokeWidth={2.5} />
            </span>
            <div>
              <div
                style={{
                  fontSize: "clamp(11px, 1vw, 15px)",
                  fontWeight: 900,
                  letterSpacing: "0.14em",
                  color: PALETTE.feltMuted,
                }}
              >
                MAIN CHARACTER OF THE NIGHT
              </div>
              <div
                style={{
                  fontSize: "clamp(12px, 1.1vw, 16px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                }}
              >
                Voted #1 more than anyone else
              </div>
            </div>
          </div>

          {mainCharacter ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", maxWidth: "100%", minWidth: 0 }}>
              <span
                className="nawho-display"
                style={{
                  fontSize: "clamp(28px, 3.6vw, 54px)",
                  fontWeight: 900,
                  lineHeight: 1.02,
                  color: PALETTE.feltText,
                  maxWidth: "100%",
                  minWidth: 0,
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                {mainCharacter.names.join(" & ")}
              </span>
              <span
                className="nawho-chip nawho-tabular tabular-nums nawho-stamp"
                style={{
                  background: PALETTE.stageOchre,
                  color: PALETTE.felt,
                  fontSize: "clamp(12px, 1.3vw, 18px)",
                  fontWeight: 900,
                }}
              >
                <Crown size={15} strokeWidth={2.6} />
                {mainCharacter.timesCrowned}x crowned
              </span>
            </div>
          ) : (
            <div style={{ fontSize: "clamp(14px, 1.6vw, 22px)", fontWeight: 700, color: PALETTE.feltMuted }}>
              Nobody got crowned — suspiciously well-behaved table.
            </div>
          )}

          {podium && podium.highlights.length > 0 ? (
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
                    background: "rgba(255,255,255,0.06)",
                    border: `1px solid ${PALETTE.feltBorder}`,
                    borderRadius: 12,
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 900,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: PALETTE.feltMuted,
                    }}
                  >
                    {highlight.label}
                  </div>
                  <div
                    className="nawho-tabular tabular-nums"
                    style={{
                      fontSize: "clamp(12px, 1.2vw, 17px)",
                      fontWeight: 800,
                      color: PALETTE.feltText,
                    }}
                  >
                    {highlight.value}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div
          className="nawho-felt-card"
          style={{
            padding: "clamp(14px, 2vw, 24px)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <StandingsBoard
            leaderboard={leaderboard}
            dark
            maxEntries={5}
            emptyMessage="No scores were recorded this game."
          />
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main StageView                                                             */
/* -------------------------------------------------------------------------- */

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<NaWhoView>) {
  const votingTimer = useGameTimer(
    timers,
    serverNow,
    NAWHO_VOTING_TIMER_ID,
    view.config.voteSeconds,
    view.paused,
  );
  const defendTimer = useGameTimer(
    timers,
    serverNow,
    NAWHO_DEFEND_TIMER_ID,
    view.config.defendSeconds,
    view.paused,
  );

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <StageIntro view={view} />;
      break;
    case "voting":
      body = <StageVoting view={view} timer={votingTimer} />;
      break;
    case "reveal":
      body = <StageReveal view={view} defendTimer={defendTimer} />;
      break;
    case "final_podium":
      body = <StagePodium view={view} leaderboard={leaderboard} />;
      break;
    default:
      body = null;
  }

  return <StageShell view={view}>{body}</StageShell>;
}
