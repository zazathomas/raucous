import type { LeaderboardSnapshot } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Lock,
  Megaphone,
  Mic,
  Pause,
  Play,
  Shield,
  SkipForward,
  Timer,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
  NAWHO_DEFEND_TIMER_ID,
  NAWHO_VOTING_TIMER_ID,
  naWhoDefendEndedPhoneCopy,
  naWhoWinnerCalloutCopy,
} from "../shared/index.js";
import type {
  NaWhoAction,
  NaWhoDefendPublic,
  NaWhoPlayerPublic,
  NaWhoPromptPublic,
  NaWhoRevealPublic,
  NaWhoView,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  NaWhoStyles,
  SectionTitle,
  SpicePill,
  StandingsBoard,
  VoteTallyBars,
  formatSeconds,
  useGameTimer,
} from "./primitives.js";
import type { GameTimerState } from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Layout helpers                                                             */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="nawho-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        minHeight: 320,
      }}
    >
      <NaWhoStyles />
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
      className="nawho-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, ...style }}
    >
      {children}
    </div>
  );
}

function PhaseChip({ view }: { view: NaWhoView }) {
  const config: Record<
    NaWhoView["phase"],
    { label: string; bg: string; fg: string; border: string }
  > = {
    intro: {
      label: "Get ready",
      bg: PALETTE.cobaltSoft,
      fg: PALETTE.cobalt,
      border: PALETTE.cobaltBorder,
    },
    voting: {
      label: "Voting open",
      bg: PALETTE.ochreSoft,
      fg: "#8A6012",
      border: PALETTE.ochreBorder,
    },
    reveal: {
      label: "Reveal",
      bg: PALETTE.sageSoft,
      fg: PALETTE.sage,
      border: PALETTE.sageBorder,
    },
    final_podium: {
      label: "Final podium",
      bg: PALETTE.plumSoft,
      fg: PALETTE.plum,
      border: "transparent",
    },
  };
  const entry = config[view.phase];
  return (
    <span
      className="nawho-chip"
      style={{ background: entry.bg, color: entry.fg, border: `1px solid ${entry.border}` }}
    >
      {entry.label}
    </span>
  );
}

function TopBar({ view }: { view: NaWhoView }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span
        className="nawho-chip"
        style={{
          background: PALETTE.ochre,
          color: PALETTE.onOchre,
          letterSpacing: "0.08em",
        }}
      >
        <Flame size={13} strokeWidth={2.5} />
        MOST LIKELY TO…
      </span>
      <span
        className="nawho-chip nawho-tabular tabular-nums"
        style={{
          background: PALETTE.card,
          color: PALETTE.espresso,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        Round {Math.min(view.roundNumber, Math.max(view.totalRounds, 1))} of {view.totalRounds}
      </span>
      <PhaseChip view={view} />
      {view.paused ? (
        <span
          className="nawho-chip"
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
          }}
        >
          <Pause size={12} />
          Paused
        </span>
      ) : null}
      {view.packTitles.length > 0 ? (
        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            fontWeight: 700,
            color: PALETTE.muted,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            maxWidth: "100%",
          }}
        >
          {view.packTitles.join(" · ")}
        </span>
      ) : null}
    </div>
  );
}

function PromptBlock({
  prompt,
  eyebrow = "MOST LIKELY TO…",
  large = true,
}: {
  prompt: NaWhoPromptPublic;
  eyebrow?: string;
  large?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: "0.14em",
            color: PALETTE.muted,
          }}
        >
          {eyebrow}
        </span>
        <CategoryChip label={prompt.category} compact />
        <SpicePill spice={prompt.spice} compact />
      </div>
      <div
        className="nawho-display"
        style={{
          fontSize: large ? 26 : 20,
          fontWeight: 800,
          lineHeight: 1.16,
          letterSpacing: "-0.01em",
          color: PALETTE.ink,
          maxWidth: "100%",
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

/* -------------------------------------------------------------------------- */
/* Intro                                                                      */
/* -------------------------------------------------------------------------- */

function IntroPhase({
  view,
  dispatch,
}: {
  view: NaWhoView;
  dispatch: (action: NaWhoAction) => void;
}) {
  return (
    <>
      <PlayerCard>
        {view.prompt ? (
          <PromptBlock prompt={view.prompt} eyebrow="FIRST PROMPT INCOMING" />
        ) : (
          <div style={{ fontWeight: 700 }}>Shuffling the prompt deck…</div>
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          <Users size={15} />
          {view.players.length} {view.players.length === 1 ? "player" : "players"} at the table
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 3 }}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="nawho-dot-pulse"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: PALETTE.ochre,
                  animationDelay: `${i * 0.16}s`,
                }}
              />
            ))}
          </span>
        </div>
      </PlayerCard>

      {view.canActAsGm ? (
        <GmControls view={view} dispatch={dispatch} />
      ) : (
        <div
          style={{
            textAlign: "center",
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
            padding: "2px 0",
          }}
        >
          Waiting for the host to open voting…
        </div>
      )}

      <div
        className="nawho-card"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}
      >
        <SectionTitle hint="Read the prompt, secretly point at one tablemate, then brace for the reveal.">
          How It Works
        </SectionTitle>
        {[
          { icon: Flame, text: "The prompt lands on every screen at the same time." },
          {
            icon: Lock,
            text: `Tap one person before ${view.config.voteSeconds}s runs out — your pick stays secret.`,
          },
          {
            icon: Crown,
            text: "Match the table's #1 pick for +100 pts (+50 if it's a landslide).",
          },
          {
            icon: Mic,
            text:
              view.config.defendSeconds > 0
                ? `The crowned player gets ${view.config.defendSeconds}s to defend themselves!`
                : "Crowned players must take the roast with no defence time.",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.text}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 9,
                fontSize: 13,
                fontWeight: 600,
                color: PALETTE.espresso,
              }}
            >
              <span
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9,
                  background: PALETTE.ochreSoft,
                  color: "#8A6012",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon size={14} strokeWidth={2.4} />
              </span>
              <span style={{ paddingTop: 3 }}>{item.text}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Voting                                                                     */
/* -------------------------------------------------------------------------- */

function PlayerPickCard({
  player,
  view,
  selfId,
  dispatch,
}: {
  player: NaWhoPlayerPublic;
  view: NaWhoView;
  selfId: string | null;
  dispatch: (action: NaWhoAction) => void;
}) {
  const isViewer = selfId !== null && selfId === player.id;
  const isMyPick = view.myVoteTargetId === player.id;
  const hasVoted = view.votedIds.includes(player.id);
  const selfBlocked = isViewer && !view.config.allowSelfVote;
  const canPick = view.canVote && !selfBlocked && player.isCompeting;

  return (
    <button
      type="button"
      className="nawho-btn"
      onClick={() => dispatch({ type: "cast_vote", targetId: player.id })}
      disabled={!canPick}
      aria-pressed={isMyPick}
      style={{
        position: "relative",
        textAlign: "left",
        padding: "12px 10px 10px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 7,
        background: isMyPick
          ? PALETTE.ochreSoft
          : isViewer
            ? PALETTE.cobaltSoft
            : PALETTE.card,
        color: PALETTE.espresso,
        border: `${isMyPick ? 2 : 1.5}px solid ${
          isMyPick ? PALETTE.ochre : isViewer ? PALETTE.cobaltBorder : PALETTE.border
        }`,
        boxShadow: isMyPick
          ? "0 4px 0 rgba(215, 154, 25, 0.42)"
          : "0 3px 0 rgba(30, 24, 20, 0.08)",
        minHeight: 150,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 7,
          right: 7,
          display: "inline-flex",
          alignItems: "center",
          gap: 3,
          padding: "2px 6px",
          borderRadius: 999,
          fontSize: 10,
          fontWeight: 800,
          background: isMyPick
            ? PALETTE.ochre
            : hasVoted
              ? PALETTE.sageSoft
              : "transparent",
          color: isMyPick ? PALETTE.onOchre : hasVoted ? PALETTE.sage : PALETTE.muted,
          border: isMyPick
            ? "none"
            : hasVoted
              ? `1px solid ${PALETTE.sageBorder}`
              : "none",
        }}
      >
        {isMyPick ? (
          <>
            <Check size={11} strokeWidth={3} />
            PICK
          </>
        ) : hasVoted ? (
          <>
            <CheckCircle2 size={11} strokeWidth={2.5} />
            VOTED
          </>
        ) : null}
      </span>

      <span style={{ display: "inline-flex", opacity: player.connected ? 1 : 0.55 }}>
        <AvatarBadge
          color={player.avatarColor}
          icon={player.avatarIcon}
          size={50}
          ringColor={isMyPick ? PALETTE.ochre : undefined}
        />
      </span>

      <div
        style={{
          fontSize: 14,
          fontWeight: 800,
          maxWidth: "100%",
          whiteSpace: "normal",
          overflowWrap: "anywhere",
          textAlign: "center",
          lineHeight: 1.18,
        }}
      >
        {player.nickname}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          flexWrap: "wrap",
          justifyContent: "center",
          fontSize: 10,
          fontWeight: 800,
          color: PALETTE.muted,
          minHeight: 16,
        }}
      >
        {isViewer ? (
          <span
            className="nawho-chip"
            style={{
              background: PALETTE.cobalt,
              color: "#FFFFFF",
              padding: "1px 6px",
              fontSize: 9,
            }}
          >
            YOU
          </span>
        ) : null}
        {player.isGm ? (
          <span
            className="nawho-chip"
            style={{
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              padding: "1px 6px",
              fontSize: 9,
            }}
          >
            <Shield size={9} />
            GM
          </span>
        ) : null}
        {!player.connected ? (
          <span style={{ color: PALETTE.rust }}>Offline</span>
        ) : selfBlocked ? (
          <span style={{ color: PALETTE.muted }}>No self-votes</span>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 11,
          fontWeight: 800,
          color: PALETTE.muted,
        }}
      >
        <span className="nawho-tabular tabular-nums">{player.score} pts</span>
        {player.timesCrowned > 0 ? (
          <span
            className="nawho-tabular tabular-nums"
            style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "#8A6012" }}
          >
            <Crown size={11} strokeWidth={2.6} />
            {player.timesCrowned}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function VotingPhase({
  view,
  selfId,
  timer,
  dispatch,
}: {
  view: NaWhoView;
  selfId: string | null;
  timer: GameTimerState;
  dispatch: (action: NaWhoAction) => void;
}) {
  const progress =
    view.eligibleVoterCount > 0 ? view.votedCount / view.eligibleVoterCount : 0;
  const waitingOn = Math.max(0, view.eligibleVoterCount - view.votedCount);

  return (
    <>
      <PlayerCard>
        {view.prompt ? <PromptBlock prompt={view.prompt} /> : null}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            paddingTop: 4,
            borderTop: `1px solid ${PALETTE.border}`,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
              {view.paused ? "TIMER PAUSED" : "TIME LEFT TO POINT"}
            </div>
            <div
              className="nawho-tabular tabular-nums"
              style={{
                fontSize: 34,
                fontWeight: 900,
                lineHeight: 1.05,
                color: view.paused
                  ? PALETTE.muted
                  : timer.remainingMs <= 10000
                    ? PALETTE.terracotta
                    : PALETTE.espresso,
              }}
            >
              {formatSeconds(timer.remainingMs)}s
            </div>
          </div>
          <div style={{ flex: 1.3, display: "flex", flexDirection: "column", gap: 6 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                color: PALETTE.espresso,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Lock size={13} color={PALETTE.sage} />
                Locked in
              </span>
              <span className="nawho-tabular tabular-nums">
                {view.votedCount}/{view.eligibleVoterCount}
              </span>
            </div>
            <div
              style={{
                width: "100%",
                height: 10,
                borderRadius: 999,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.round(progress * 100)}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: PALETTE.sage,
                  transition: "width 0.25s ease",
                }}
              />
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
              {waitingOn === 0
                ? "Everyone is in — revealing…"
                : `Waiting on ${waitingOn} ${waitingOn === 1 ? "player" : "players"} · picks stay secret`}
            </div>
          </div>
        </div>
      </PlayerCard>

      <GmControls view={view} dispatch={dispatch} />

      {!view.isCompeting ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.cobaltSoft,
            border: `1px solid ${PALETTE.cobaltBorder}`,
            borderRadius: 14,
            padding: "9px 11px",
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.cobalt,
          }}
        >
          <Users size={15} />
          You&apos;re spectating this round — watch the table point fingers.
        </div>
      ) : view.hasVoted ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.sageSoft,
            border: `1px solid ${PALETTE.sageBorder}`,
            borderRadius: 14,
            padding: "9px 11px",
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.sage,
          }}
        >
          <CheckCircle2 size={15} />
          Pick locked in! Tap another face if you change your mind — nobody can see it.
        </div>
      ) : view.isCompeting ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.ochreSoft,
            border: `1px solid ${PALETTE.ochreBorder}`,
            borderRadius: 14,
            padding: "9px 11px",
            fontSize: 12,
            fontWeight: 700,
            color: "#8A6012",
          }}
        >
          <Megaphone size={15} />
          Point at one person below. Your answer stays secret until the reveal.
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))",
          gap: 10,
        }}
      >
        {view.players
          .filter((player) => player.isCompeting)
          .map((player) => (
            <PlayerPickCard
              key={player.id}
              player={player}
              view={view}
              selfId={selfId}
              dispatch={dispatch}
            />
          ))}
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal                                                                     */
/* -------------------------------------------------------------------------- */

function DefendSpotlight({
  defend,
  timer,
  paused,
}: {
  defend: NaWhoDefendPublic;
  timer: GameTimerState;
  paused: boolean;
}) {
  const isDefending = defend.iAmDefending;
  const names = defend.winnerNames.join(" & ") || "The crowned player";

  if (!defend.active) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 9,
          background: PALETTE.cardAlt,
          border: `1px solid ${PALETTE.border}`,
          borderRadius: 16,
          padding: "10px 12px",
          fontSize: 12,
          fontWeight: 800,
          color: PALETTE.muted,
        }}
      >
        <Clock size={16} />
        {naWhoDefendEndedPhoneCopy(defend)}
      </div>
    );
  }

  const urgent = !paused && timer.remainingMs <= 5000;
  const remainingSec = Math.max(0, Math.ceil(timer.remainingMs / 1000));
  const progress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;

  return (
    <div
      className="nawho-pop"
      style={{
        background: isDefending
          ? `linear-gradient(135deg, ${PALETTE.ochreSoft}, ${PALETTE.card})`
          : PALETTE.card,
        border: `2px solid ${PALETTE.ochre}`,
        borderRadius: 18,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        boxShadow: "0 4px 0 rgba(215, 154, 25, 0.3)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            background: PALETTE.ochre,
            color: PALETTE.onOchre,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Mic size={16} strokeWidth={2.4} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: "0.12em",
              color: "#8A6012",
            }}
          >
            {isDefending ? "DEFEND YOURSELF!" : "ON THE SPOT"}
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: PALETTE.ink }}>
            {isDefending
              ? "The table crowned YOU. Plead your case out loud!"
              : `${names} ${defend.winnerNames.length === 1 ? "is" : "are"} defending themselves!`}
          </div>
        </div>
        <span
          className="nawho-tabular tabular-nums"
          style={{
            fontSize: 34,
            fontWeight: 900,
            lineHeight: 1,
            color: urgent ? PALETTE.terracotta : "#8A6012",
            minWidth: 58,
            textAlign: "right",
          }}
        >
          {remainingSec}s
        </span>
      </div>
      <div
        style={{
          width: "100%",
          height: 10,
          borderRadius: 999,
          background: "rgba(30, 24, 20, 0.09)",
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
      <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
        {paused
          ? "Countdown paused by the host."
          : isDefending
            ? "Blame the group chat. Blame the vibe. Just make it convincing."
            : "Listen closely — this defence will be legendary."}
      </div>
    </div>
  );
}

function WinnerSpotlight({
  reveal,
  selfIsCompeting,
  selfId,
  defendActive,
}: {
  reveal: NaWhoRevealPublic;
  selfIsCompeting: boolean;
  selfId: string | null;
  defendActive: boolean;
}) {
  const myPickTally = selfId
    ? reveal.tallies.find((tally) => tally.voterIds.includes(selfId))
    : undefined;

  return (
    <PlayerCard
      style={{
        border: `1.5px solid ${reveal.winners.length > 0 ? PALETTE.ochre : PALETTE.border}`,
        background: reveal.winners.length > 0 ? PALETTE.ochreSoft : PALETTE.card,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: "0.14em",
            color: "#8A6012",
          }}
        >
          THE TABLE SAYS
        </span>
        {reveal.landslide ? (
          <span
            className="nawho-chip nawho-stamp"
            style={{
              background: PALETTE.ochre,
              color: PALETTE.onOchre,
              fontSize: 10,
              padding: "3px 8px",
              letterSpacing: "0.06em",
            }}
          >
            <Zap size={12} strokeWidth={2.6} />
            LANDSLIDE +{reveal.pointsPerMatchingVoter - 100}
          </span>
        ) : null}
        <span
          className="nawho-chip nawho-tabular tabular-nums"
          style={{
            marginLeft: "auto",
            background: PALETTE.card,
            color: PALETTE.muted,
            border: `1px solid ${PALETTE.border}`,
            fontSize: 11,
          }}
        >
          {reveal.totalVotes} {reveal.totalVotes === 1 ? "vote" : "votes"} ·{" "}
          {reveal.pointsPerMatchingVoter} pts per match
        </span>
      </div>

      {reveal.winners.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {reveal.winners.map((winner) => (
            <div
              key={winner.id}
              className="nawho-crown-drop"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                background: PALETTE.card,
                border: `1.5px solid ${PALETTE.ochreBorder}`,
                borderRadius: 16,
                padding: "8px 12px 8px 8px",
                flex: "1 1 180px",
                minWidth: 160,
              }}
            >
              <div style={{ position: "relative", flexShrink: 0 }}>
                <AvatarBadge
                  color={winner.avatarColor}
                  icon={winner.avatarIcon}
                  size={48}
                  ringColor={PALETTE.ochre}
                />
                <span
                  style={{
                    position: "absolute",
                    right: -3,
                    bottom: -3,
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: PALETTE.ochre,
                    color: PALETTE.onOchre,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `2px solid ${PALETTE.card}`,
                  }}
                >
                  <Crown size={12} strokeWidth={2.6} />
                </span>
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: winner.nickname.length > 12 ? 15 : 18,
                    fontWeight: 900,
                    lineHeight: 1.15,
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                  }}
                >
                  {winner.nickname}
                </div>
                <div className="nawho-tabular tabular-nums" style={{ fontSize: 12, fontWeight: 800, color: "#8A6012" }}>
                  {winner.voteCount} {winner.voteCount === 1 ? "vote" : "votes"} · {winner.percent}%
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 18, fontWeight: 800, color: PALETTE.espresso }}>
          Nobody voted before the clock ran out!
        </div>
      )}

      {reveal.iAmWinner ? (
        <div
          className="nawho-pop"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.ochre,
            color: PALETTE.onOchre,
            borderRadius: 14,
            padding: "9px 12px",
            fontSize: 13,
            fontWeight: 800,
          }}
        >
          <Crown size={16} strokeWidth={2.6} />
          {naWhoWinnerCalloutCopy(defendActive)}
        </div>
      ) : null}

      {selfIsCompeting ? (
        reveal.iMatchedWinner ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: PALETTE.sageSoft,
              border: `1px solid ${PALETTE.sageBorder}`,
              borderRadius: 14,
              padding: "9px 12px",
              fontSize: 13,
              fontWeight: 800,
              color: PALETTE.sage,
            }}
          >
            <CheckCircle2 size={16} />
            <span className="nawho-tabular tabular-nums">+{reveal.myPointsAwarded} pts</span>
            <span style={{ fontWeight: 700 }}>— you read the whole table!</span>
          </div>
        ) : myPickTally ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: PALETTE.terracottaSoft,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              borderRadius: 14,
              padding: "9px 12px",
              fontSize: 12,
              fontWeight: 700,
              color: "#A63A1F",
            }}
          >
            <AlertTriangle size={15} />
            You pointed at {myPickTally.nickname}. The table had other plans — no points this
            round.
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "9px 12px",
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <Clock size={15} />
            You sat this vote out — no points, pure observer energy.
          </div>
        )
      ) : null}
    </PlayerCard>
  );
}

function RevealPhase({
  view,
  selfId,
  defendTimer,
  dispatch,
}: {
  view: NaWhoView;
  selfId: string | null;
  defendTimer: GameTimerState;
  dispatch: (action: NaWhoAction) => void;
}) {
  const reveal = view.reveal;
  if (!reveal) return null;

  return (
    <>
      <PlayerCard style={{ gap: 10 }}>
        <PromptBlock prompt={reveal.prompt} eyebrow="ROUND PROMPT" large={false} />
      </PlayerCard>

      {view.canActAsGm ? <GmControls view={view} dispatch={dispatch} /> : null}

      <WinnerSpotlight
        reveal={reveal}
        selfIsCompeting={view.isCompeting}
        selfId={selfId}
        defendActive={view.defend?.active === true}
      />

      {view.defend ? (
        <DefendSpotlight
          defend={view.defend}
          timer={defendTimer}
          paused={view.paused}
        />
      ) : null}

      <PlayerCard>
        <SectionTitle
          hint={`${reveal.totalVotes} ${
            reveal.totalVotes === 1 ? "vote" : "votes"
          } cast · sorted by the damage done`}
        >
          Vote Breakdown
        </SectionTitle>
        <VoteTallyBars reveal={reveal} />
      </PlayerCard>

      {!view.canActAsGm ? (
        <div
          style={{
            textAlign: "center",
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          {view.roundNumber < view.totalRounds
            ? "Waiting for the host to serve the next prompt…"
            : "Waiting for the host to crown the final podium…"}
        </div>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Final podium                                                               */
/* -------------------------------------------------------------------------- */

function buildFallbackLeaderboard(view: NaWhoView): LeaderboardSnapshot {
  const sorted = [...view.players].sort((a, b) => b.score - a.score);
  let lastScore: number | undefined;
  let lastRank = 0;
  return {
    title: "Na Who? Standings",
    ...(view.packTitles.length > 0 ? { subtitle: view.packTitles.join(" · ") } : {}),
    unit: "pts",
    mode: "individual",
    entries: sorted.map((player, index) => {
      const rank = lastScore !== undefined && player.score === lastScore ? lastRank : index + 1;
      lastScore = player.score;
      lastRank = rank;
      return {
        id: player.id,
        label: player.nickname,
        avatarColor: player.avatarColor,
        avatarIcon: player.avatarIcon,
        score: player.score,
        delta: player.lastDelta,
        rank,
        ...(rank === 1 && player.score > 0 ? { badge: "Leading" } : {}),
        meta: { timesCrowned: player.timesCrowned },
      };
    }),
  };
}

function PodiumPhase({
  view,
  selfId,
  leaderboard,
}: {
  view: NaWhoView;
  selfId: string | null;
  leaderboard: LeaderboardSnapshot | null;
}) {
  const podium = view.podium;
  const board = leaderboard ?? buildFallbackLeaderboard(view);
  const myEntry = selfId ? board.entries.find((entry) => entry.id === selfId) : undefined;
  const mainCharacter = podium?.mainCharacter ?? null;

  const fallbackHighlights: Array<{ label: string; value: string }> = [];
  if (!podium) fallbackHighlights.push({ label: "Rounds Played", value: String(view.roundNumber) });

  const highlights = podium?.highlights ?? fallbackHighlights;

  return (
    <>
      <PlayerCard
        style={{
          background: PALETTE.ochreSoft,
          border: `1.5px solid ${PALETTE.ochreBorder}`,
          textAlign: "center",
          alignItems: "center",
        }}
      >
        <span
          className="nawho-chip"
          style={{
            background: PALETTE.ochre,
            color: PALETTE.onOchre,
            letterSpacing: "0.12em",
          }}
        >
          <Trophy size={14} strokeWidth={2.5} />
          FINAL PODIUM
        </span>
        <div
          className="nawho-display nawho-crown-drop"
          style={{
            fontSize: 34,
            fontWeight: 900,
            lineHeight: 1.05,
            color: PALETTE.ink,
            maxWidth: "100%",
            minWidth: 0,
            textAlign: "center",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {podium?.winnerLabel ?? "Table Shaker"}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: "#8A6012", maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
          {podium?.summary ?? "The table has spoken!"}
        </div>
        {myEntry ? (
          <span
            className="nawho-chip nawho-tabular tabular-nums"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.ochreBorder}`,
            }}
          >
            You finished #{myEntry.rank} with {myEntry.score} pts
          </span>
        ) : null}
      </PlayerCard>

      <PlayerCard
        style={{
          background: PALETTE.card,
          border: `1.5px solid ${mainCharacter ? PALETTE.ochre : PALETTE.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: mainCharacter ? PALETTE.ochre : PALETTE.cardAlt,
              color: mainCharacter ? PALETTE.onOchre : PALETTE.muted,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Crown size={17} strokeWidth={2.5} />
          </span>
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: "0.12em",
                color: PALETTE.muted,
              }}
            >
              MAIN CHARACTER OF THE NIGHT
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
              Voted #1 more times than anyone else.
            </div>
          </div>
        </div>
        {mainCharacter ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", maxWidth: "100%", minWidth: 0 }}>
            <span
              className="nawho-display"
              style={{ fontSize: 24, fontWeight: 900, color: PALETTE.ink, maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}
            >
              {mainCharacter.names.join(" & ")}
            </span>
            <span
              className="nawho-chip nawho-tabular tabular-nums nawho-stamp"
              style={{
                background: PALETTE.ochre,
                color: PALETTE.onOchre,
                fontWeight: 800,
              }}
            >
              <Crown size={13} strokeWidth={2.6} />
              {mainCharacter.timesCrowned}x crowned
            </span>
          </div>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Nobody got crowned tonight — suspiciously well-behaved table.
          </div>
        )}
      </PlayerCard>

      {highlights.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
            gap: 8,
          }}
        >
          {highlights.map((highlight) => (
            <div
              key={highlight.label}
              style={{
                background: PALETTE.card,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 14,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 900,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: PALETTE.muted,
                }}
              >
                {highlight.label}
              </span>
              <span
                className="nawho-tabular tabular-nums"
                style={{ fontSize: 15, fontWeight: 800, color: PALETTE.espresso, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}
              >
                {highlight.value}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <SectionTitle>Points Leaderboard</SectionTitle>
        <StandingsBoard
          leaderboard={board}
          emptyMessage="No scores were recorded this game."
        />
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* GM controls (shown inline for playing GMs)                                 */
/* -------------------------------------------------------------------------- */

function GmControls({
  view,
  dispatch,
}: {
  view: NaWhoView;
  dispatch: (action: NaWhoAction) => void;
}) {
  if (!view.canActAsGm || view.phase === "final_podium") return null;

  const canPause =
    view.phase === "voting" ||
    (view.phase === "reveal" && view.defend !== null && view.defend.active);
  const canSkip = view.phase === "intro" || view.phase === "voting";
  const isLastRound = view.roundNumber >= view.totalRounds;
  const defending = view.phase === "reveal" && view.defend?.active === true;
  const advanceLabel =
    view.phase === "intro"
      ? "Start Voting"
      : view.phase === "voting"
        ? "Reveal Votes"
        : isLastRound
          ? "See Final Podium"
          : "Next Prompt";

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
          <Timer size={13} /> GM Controls
        </span>

        {canPause ? (
          <button
            type="button"
            className="nawho-btn nawho-btn-ghost"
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
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </button>
        ) : null}

        {canSkip ? (
          <button
            type="button"
            className="nawho-btn nawho-btn-ghost"
            onClick={() =>
              dispatch({
                type: "gm_skip_prompt",
                expectedPhase: view.phase,
                expectedPromptId: view.prompt?.id,
              })
            }
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <SkipForward size={13} />
            Skip Prompt
          </button>
        ) : null}

        {defending ? (
          <button
            type="button"
            className="nawho-btn nawho-btn-ochre"
            onClick={() => dispatch({ type: "gm_end_defend" })}
            style={{
              padding: "8px 14px",
              fontSize: 13,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Mic size={14} />
            End Defence
          </button>
        ) : (
          <button
            type="button"
            className="nawho-btn nawho-btn-ochre"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              padding: "8px 14px",
              fontSize: 13,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {advanceLabel}
            {view.phase === "intro" ? <Play size={14} /> : <ArrowRight size={14} />}
          </button>
        )}
      </div>

      {defending ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            paddingTop: 8,
            borderTop: `1px dashed ${PALETTE.border}`,
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            Or move on without waiting:
          </span>
          <button
            type="button"
            className="nawho-btn nawho-btn-ghost"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <SkipForward size={13} />
            {advanceLabel === "Next Prompt" ? "Skip to Next Prompt" : advanceLabel}
          </button>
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
  self,
  timers,
  leaderboard,
  dispatch,
  serverNow,
}: GameViewProps<NaWhoView, NaWhoAction>) {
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

  const selfId = self.kind === "participant" ? self.participantId : null;

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} dispatch={dispatch} />;
      break;
    case "voting":
      body = (
        <VotingPhase
          view={view}
          selfId={selfId}
          timer={votingTimer}
          dispatch={dispatch}
        />
      );
      break;
    case "reveal":
      body = (
        <RevealPhase
          view={view}
          selfId={selfId}
          defendTimer={defendTimer}
          dispatch={dispatch}
        />
      );
      break;
    case "final_podium":
      body = <PodiumPhase view={view} selfId={selfId} leaderboard={leaderboard} />;
      break;
    default:
      body = null;
  }

  return (
    <Scope>
      <TopBar view={view} />
      {body}
    </Scope>
  );
}
