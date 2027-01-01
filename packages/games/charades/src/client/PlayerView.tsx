import { getAvatarColor } from "@raucous/shared";
import type { ParticipantPublic } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  Flag,
  Flame,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  SkipForward,
  Sparkles,
  ThumbsUp,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type { CharadesAction, CharadesView, TurnWordRecord } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CharadesStyles,
  DifficultyPill,
  StandingsBoard,
  formatClock,
  useTurnTimer,
  useWakeLock,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local pieces                                                               */
/* -------------------------------------------------------------------------- */

const TEAM_TEXT_COLOR_BY_ID: Record<string, string> = {
  "ochre-lions": "#7A5300",
  "terracotta-foxes": PALETTE.rust,
  "sage-owls": "#1F5E48",
  "cobalt-ravens": "#244B8A",
};

const TEAM_TEXT_COLOR_BY_HEX: Record<string, string> = {
  "#D99B26": "#7A5300",
  "#E05A3A": PALETTE.rust,
  "#2D7A5E": "#1F5E48",
  "#2F5DA8": "#244B8A",
};

/**
 * Team presets are picked for saturated badge fills, so their raw hexes fall
 * below 4.5:1 when used as text on light cards/tints. Darken them for text
 * use in both Clubhouse and Riso themes.
 */
export function safeTeamTextColor(
  teamId?: string | null,
  hex?: string | null,
): string {
  if (teamId && TEAM_TEXT_COLOR_BY_ID[teamId]) {
    return TEAM_TEXT_COLOR_BY_ID[teamId] as string;
  }
  if (hex) {
    const mapped = TEAM_TEXT_COLOR_BY_HEX[hex.toUpperCase()];
    if (mapped) return mapped;
    return hex;
  }
  return PALETTE.espresso;
}

function CountdownDisplay({
  remainingMs,
  totalMs,
  paused,
  size = 64,
  dark = false,
}: {
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  size?: number;
  dark?: boolean;
}) {
  const urgent = !paused && remainingMs <= 10000;
  const color = paused
    ? dark
      ? PALETTE.feltMuted
      : PALETTE.muted
    : urgent
      ? PALETTE.terracotta
      : dark
        ? PALETTE.feltText
        : PALETTE.espresso;
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: "100%" }}>
      <div
        className={`charades-tabular ${urgent ? "charades-clock-urgent" : ""}`}
        style={{
          fontSize: size,
          fontWeight: 900,
          lineHeight: 1,
          letterSpacing: "-0.02em",
          color,
        }}
      >
        {formatClock(remainingMs)}
      </div>
      <div
        style={{
          width: "100%",
          height: 9,
          borderRadius: 999,
          background: dark ? "rgba(255,255,255,0.12)" : PALETTE.cardAlt,
          overflow: "hidden",
          border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: "100%",
            borderRadius: 999,
            background: urgent ? PALETTE.terracotta : dark ? PALETTE.ochre : PALETTE.sage,
            transition: "width 0.12s linear",
          }}
        />
      </div>
    </div>
  );
}

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="charades-scope"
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
      <CharadesStyles />
      {children}
    </div>
  );
}

function TopProgress({ view }: { view: CharadesView }) {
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
        Turn {view.turnNumber} of {Math.max(view.totalTurns, view.turnNumber)}
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "50%" }}>
        {view.packTitles.join(" · ") || "Charades"}
      </span>
    </div>
  );
}

function TeamStrip({ view }: { view: CharadesView }) {
  if (view.teams.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
      {view.teams.map((team) => (
        <div
          key={team.id}
          style={{
            flex: "1 1 0",
            minWidth: 108,
            background: PALETTE.card,
            border: `1px solid ${PALETTE.border}`,
            borderTop: `3px solid ${team.hex}`,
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
            {team.name}
          </span>
          <span
            className="charades-tabular"
            style={{ fontSize: 20, fontWeight: 900, display: "flex", alignItems: "baseline", gap: 5 }}
          >
            {team.score}
            <span style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>
              {team.score === 1 ? "word" : "words"}
            </span>
            {team.lastTurnDelta !== 0 ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: team.lastTurnDelta > 0 ? PALETTE.sage : PALETTE.terracotta,
                }}
              >
                ({team.lastTurnDelta > 0 ? `+${team.lastTurnDelta}` : team.lastTurnDelta})
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function PausedBanner() {
  return (
    <div
      className="charades-chip"
      style={{
        alignSelf: "center",
        background: PALETTE.ochreSoft,
        color: "#8A6012",
        border: "1px solid #EBD39A",
        padding: "7px 14px",
        fontSize: 13,
      }}
    >
      <Pause size={13} /> Paused by GM — hold that pose!
    </div>
  );
}

function PlayerCard({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="charades-card"
      style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Ready phase                                                                */
/* -------------------------------------------------------------------------- */

function ReadyPhase({
  view,
  participants,
  dispatch,
}: {
  view: CharadesView;
  participants: ParticipantPublic[];
  dispatch: (action: CharadesAction) => void;
}) {
  const actor = view.currentActor;
  const competing = participants.filter(
    (p) =>
      !(p.isGm && p.gmMode === "moderating") &&
      view.swapCandidateIds.includes(p.id),
  );
  const teamColor = actor?.teamColor ?? PALETTE.sage;
  // Playing GMs must confirm before starting a turn, since the prompt will
  // appear on the actor's phone (which may be sitting face-up on the table).
  const [confirmStart, setConfirmStart] = useState(false);

  useEffect(() => {
    setConfirmStart(false);
  }, [view.turnNumber, actor?.id]);

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ borderTop: `5px solid ${teamColor}`, alignItems: "center", textAlign: "center", gap: 12 }}>
        <span
          className="charades-chip"
          style={{
            background: actor?.teamColor ? `${actor.teamColor}1F` : PALETTE.sageSoft,
            color: safeTeamTextColor(actor?.teamId, actor?.teamColor ?? PALETTE.sage),
            border: `1px solid ${actor?.teamColor ?? PALETTE.sage}`,
          }}
        >
          <Sparkles size={13} /> Up Next
        </span>

        {actor ? (
          <>
            <AvatarBadge color={actor.avatarColor} icon={actor.avatarIcon} size={84} ringColor={teamColor} />
            <div style={{ minWidth: 0, maxWidth: "100%" }}>
              <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>{actor.nickname}</div>
              {actor.teamName ? (
                <div style={{ fontSize: 14, fontWeight: 700, color: safeTeamTextColor(actor.teamId, actor.teamColor), marginTop: 4, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                  {actor.teamName}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 16, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for the next actor…
          </div>
        )}

        {actor && view.isCurrentActor ? (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 14,
                padding: "10px 12px",
                fontSize: 12,
                fontWeight: 600,
                color: PALETTE.muted,
                textAlign: "left",
              }}
            >
              <Lock size={15} color={PALETTE.sage} />
              <span>
                Your prompt stays private to this phone. Keep the screen to yourself once you tap
                ready.
              </span>
            </div>
            <button
              type="button"
              className="charades-btn charades-btn-primary"
              onClick={() => dispatch({ type: "actor_ready" })}
              style={{
                width: "100%",
                padding: "20px 18px",
                fontSize: 21,
                borderRadius: 22,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
              }}
            >
              <Eye size={22} /> I&apos;m Ready — Show Prompt
            </button>
          </>
        ) : actor ? (
          <div
            style={{
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 16,
              padding: "14px 16px",
              fontSize: 15,
              fontWeight: 700,
            }}
          >
            Get ready to guess! Watch {actor.nickname} act it out — no words allowed.
          </div>
        ) : null}

        {view.canActAsGm && !view.isCurrentActor && actor ? (
          confirmStart ? (
            <div
              style={{
                width: "100%",
                display: "grid",
                gap: 8,
                padding: "12px",
                borderRadius: 16,
                background: PALETTE.ochreSoft,
                border: "1.5px solid #EBD39A",
                textAlign: "left",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: "#8A6012",
                  lineHeight: 1.4,
                }}
              >
                <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Start for {actor.nickname}? Their phone will show the secret prompt.
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  className="charades-btn charades-btn-ghost"
                  onClick={() => setConfirmStart(false)}
                  style={{ minHeight: 44, fontSize: 14 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="charades-btn charades-btn-ochre"
                  onClick={() => dispatch({ type: "actor_ready" })}
                  style={{ minHeight: 44, fontSize: 14 }}
                >
                  <Play size={16} /> Start Turn
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="charades-btn charades-btn-ochre"
              onClick={() => {
                if (view.isModerating) {
                  dispatch({ type: "actor_ready" });
                } else {
                  setConfirmStart(true);
                }
              }}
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
              <Play size={18} /> Start Turn for {actor.nickname}
            </button>
          )
        ) : null}
      </PlayerCard>

      {view.canActAsGm && competing.length > 1 ? (
        <PlayerCard style={{ gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
            GM: Swap Actor
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {competing.map((p) => {
              const isSelected = p.id === view.currentActor?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="charades-btn"
                  onClick={() => dispatch({ type: "gm_swap_actor", participantId: p.id })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    minHeight: 40,
                    padding: "6px 12px 6px 6px",
                    borderRadius: 999,
                    fontSize: 12,
                    background: isSelected ? PALETTE.sageSoft : PALETTE.card,
                    border: `1.5px solid ${isSelected ? PALETTE.sage : PALETTE.borderStrong}`,
                    color: PALETTE.espresso,
                  }}
                >
                  <AvatarBadge color={p.avatarColor} icon={p.avatarIcon} size={22} />
                  {p.nickname}
                </button>
              );
            })}
          </div>
        </PlayerCard>
      ) : null}

      <TeamStrip view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Acting phase                                                               */
/* -------------------------------------------------------------------------- */

function ActorActingView({
  view,
  timer,
  onGotIt,
  onSkip,
  dispatch,
}: {
  view: CharadesView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  onGotIt: () => void;
  onSkip: () => void;
  dispatch: (action: CharadesAction) => void;
}) {
  const prompt = view.activePrompt;
  const noSkipsLeft = view.skipsRemaining <= 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />

      {view.paused ? <PausedBanner /> : null}

      <div
        className="charades-card charades-pop"
        style={{
          padding: "22px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
          alignItems: "center",
          textAlign: "center",
          borderTop: `6px solid ${view.currentActor?.teamColor ?? PALETTE.sage}`,
          flex: 1,
          minHeight: 236,
          justifyContent: "center",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
          {prompt ? <CategoryChip label={prompt.category} /> : null}
          {prompt ? <DifficultyPill difficulty={prompt.difficulty} /> : null}
        </div>

        <div
          className="charades-pop"
          style={{
            fontSize: "clamp(32px, 8vw, 58px)",
            fontWeight: 900,
            lineHeight: 1.06,
            letterSpacing: "-0.02em",
            color: PALETTE.espresso,
            minWidth: 0,
            maxWidth: "100%",
            boxSizing: "border-box",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {prompt ? prompt.text : "Loading prompt…"}
        </div>

        {prompt?.hint ? (
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px dashed ${PALETTE.borderStrong}`,
              borderRadius: 12,
              padding: "6px 12px",
            }}
          >
            Hint: {prompt.hint}
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          background: PALETTE.card,
          border: `1px solid ${PALETTE.border}`,
          borderRadius: 18,
          padding: "12px 16px",
        }}
      >
        <div style={{ flex: 1 }}>
          <CountdownDisplay
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            paused={timer.paused}
            size={64}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <span
            className="charades-chip"
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: "1px solid #BFE0D3",
            }}
          >
            <ThumbsUp size={13} /> {view.turnGuessedCount} got it
          </span>
          <span
            className="charades-chip"
            style={{
              background: noSkipsLeft ? PALETTE.cardAlt : PALETTE.ochreSoft,
              color: noSkipsLeft ? PALETTE.muted : "#8A6012",
              border: `1px solid ${noSkipsLeft ? PALETTE.border : "#EBD39A"}`,
            }}
          >
            <SkipForward size={13} /> {view.skipsRemaining} skips left
          </span>
        </div>
      </div>

      {view.canActAsGm ? (
        <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
          <button
            type="button"
            className="charades-btn charades-btn-ghost"
            onClick={() => dispatch({ type: "gm_pause_toggle" })}
            style={{
              minHeight: 40,
              padding: "8px 14px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {view.paused ? <Play size={13} /> : <Pause size={13} />}
            {view.paused ? "Resume Timer" : "Pause Timer"}
          </button>
          <button
            type="button"
            className="charades-btn charades-btn-ghost"
            onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
            style={{
              minHeight: 40,
              padding: "8px 14px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Flag size={13} /> End Turn
          </button>
        </div>
      ) : null}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1.25fr",
          gap: 10,
          position: "sticky",
          bottom: 8,
        }}
      >
        <button
          type="button"
          className="charades-btn charades-btn-ghost"
          onClick={onSkip}
          disabled={noSkipsLeft || view.paused}
          style={{
            minHeight: 82,
            fontSize: 18,
            borderRadius: 22,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            color: PALETTE.terracotta,
            borderColor: "#F0BFB1",
          }}
        >
          <SkipForward size={24} />
          Skip
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {noSkipsLeft ? "No skips left" : `${view.skipsRemaining} left`}
          </span>
        </button>
        <button
          type="button"
          className="charades-btn charades-btn-primary"
          onClick={onGotIt}
          disabled={view.paused}
          style={{
            minHeight: 82,
            fontSize: 22,
            borderRadius: 22,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={26} /> Got It!
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>+1 point</span>
        </button>
      </div>
    </div>
  );
}

function GuesserActingView({
  view,
  timer,
}: {
  view: CharadesView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
}) {
  const actor = view.currentActor;
  const meta = view.activePromptMeta;
  const teamColor = actor?.teamColor ?? PALETTE.sage;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />

      {view.paused ? <PausedBanner /> : null}

      <div
        className="charades-card"
        style={{
          padding: "20px 16px",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          borderTop: `6px solid ${teamColor}`,
          flex: 1,
        }}
      >
        <span
          className="charades-chip"
          style={{
            background: actor?.teamColor ? `${actor.teamColor}1F` : PALETTE.sageSoft,
            color: safeTeamTextColor(actor?.teamId, actor?.teamColor),
            border: `1px solid ${teamColor}`,
            fontSize: 11,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
          }}
        >
          <Flame size={13} /> Now Acting
        </span>

        {actor ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <AvatarBadge color={actor.avatarColor} icon={actor.avatarIcon} size={68} ringColor={teamColor} />
            <div style={{ fontSize: 22, fontWeight: 900 }}>{actor.nickname}</div>
            {actor.teamName ? (
              <div style={{ fontSize: 13, fontWeight: 700, color: safeTeamTextColor(actor.teamId, actor.teamColor) }}>{actor.teamName}</div>
            ) : null}
          </div>
        ) : null}

        {meta ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            <CategoryChip label={meta.category} />
            <DifficultyPill difficulty={meta.difficulty} />
          </div>
        ) : null}

        <div style={{ width: "100%", maxWidth: 320 }}>
          <CountdownDisplay
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            paused={timer.paused}
            size={78}
          />
        </div>

        <div
          className="charades-pop"
          key={view.turnGuessedCount}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: "1px solid #BFE0D3",
            borderRadius: 999,
            padding: "8px 16px",
            fontSize: 15,
            fontWeight: 800,
          }}
        >
          <ThumbsUp size={16} />
          {view.turnGuessedCount === 0
            ? "No words guessed yet — shout it out!"
            : `${view.turnGuessedCount} Got It this turn!`}
        </div>

        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          Watch {actor?.nickname ?? "the actor"} and guess out loud. No words allowed!
        </div>
      </div>

      <TeamStrip view={view} />
    </div>
  );
}

function ModeratorActingCard({
  view,
  timer,
  dispatch,
}: {
  view: CharadesView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  dispatch: (action: CharadesAction) => void;
}) {
  const prompt = view.activePrompt;
  const noSkipsLeft = view.skipsRemaining <= 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <PlayerCard style={{ borderTop: `5px solid ${PALETTE.cobalt}`, gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: PALETTE.cobalt }}>
          <ShieldAlert size={14} /> REFEREE VIEW — SECRET PROMPT
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {prompt ? <CategoryChip label={prompt.category} /> : null}
          {prompt ? <DifficultyPill difficulty={prompt.difficulty} /> : null}
        </div>
        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.1 }}>
          {prompt ? prompt.text : "No active prompt"}
        </div>
        {prompt?.hint ? (
          <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Hint: {prompt.hint}
          </div>
        ) : null}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>
            Actor: {view.currentActor?.nickname ?? "—"}
          </span>
          <span className="charades-tabular" style={{ fontSize: 20, fontWeight: 900 }}>
            {formatClock(timer.remainingMs)}
          </span>
        </div>
      </PlayerCard>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <button
          type="button"
          className="charades-btn charades-btn-ghost"
          onClick={() => dispatch({ type: "mark_skip" })}
          disabled={noSkipsLeft || view.paused}
          style={{ minHeight: 64, fontSize: 16, color: PALETTE.terracotta }}
        >
          Skip ({view.skipsRemaining})
        </button>
        <button
          type="button"
          className="charades-btn charades-btn-primary"
          onClick={() => dispatch({ type: "mark_got_it" })}
          disabled={view.paused}
          style={{ minHeight: 64, fontSize: 16 }}
        >
          Got It (+1)
        </button>
        <button
          type="button"
          className="charades-btn charades-btn-ghost"
          onClick={() => dispatch({ type: "gm_pause_toggle" })}
          style={{ minHeight: 48, fontSize: 13 }}
        >
          {view.paused ? "Resume Timer" : "Pause Timer"}
        </button>
        <button
          type="button"
          className="charades-btn charades-btn-ghost"
          onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
          style={{ minHeight: 48, fontSize: 13 }}
        >
          End Turn
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Turn summary                                                               */
/* -------------------------------------------------------------------------- */

function SummaryRow({
  record,
  index,
  canToggle,
  onToggle,
}: {
  record: TurnWordRecord;
  index: number;
  canToggle: boolean;
  onToggle: (index: number) => void;
}) {
  const guessed = record.status === "guessed";
  const content = (
    <>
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
        <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: PALETTE.muted, marginTop: 2, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
          {record.category} · {guessed ? "Guessed" : "Skipped"}
          {record.guesserName ? ` · by ${record.guesserName}` : ""}
        </span>
      </span>
      {canToggle ? (
        <span style={{ fontSize: 10, fontWeight: 800, color: PALETTE.cobalt, whiteSpace: "nowrap" }}>
          TAP TO FLIP
        </span>
      ) : null}
    </>
  );

  if (canToggle) {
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
        {content}
      </button>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
        borderRadius: 14,
      }}
    >
      {content}
    </div>
  );
}

function TurnSummaryPhase({
  view,
  dispatch,
}: {
  view: CharadesView;
  dispatch: (action: CharadesAction) => void;
}) {
  const actor = view.currentActor;
  const team = actor?.teamId
    ? view.teams.find((t) => t.id === actor.teamId)
    : undefined;
  const guessed = view.turnHistory.filter((r) => r.status === "guessed").length;
  const skipped = view.turnHistory.filter((r) => r.status === "skipped").length;

  const isLastTurn = view.turnNumber >= view.totalTurns;
  const hasMore = !isLastTurn;
  const nextLabel = isLastTurn ? "See Final Podium" : "Next Turn";

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          {actor ? (
            <AvatarBadge
              color={actor.avatarColor}
              icon={actor.avatarIcon}
              size={48}
              ringColor={actor.teamColor}
            />
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 900, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {actor ? `${actor.nickname}'s Turn` : "Turn Recap"}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted, minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {actor?.teamName ? `${actor.teamName} · ` : ""}Turn recap
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            <span
              className="charades-chip"
              style={{ background: PALETTE.sageSoft, color: PALETTE.sage, border: "1px solid #BFE0D3" }}
            >
              +{guessed}
            </span>
            <span
              className="charades-chip"
              style={{
                background: PALETTE.terracottaSoft,
                color: PALETTE.rust,
                border: "1px solid #F0BFB1",
              }}
            >
              {skipped} skipped
            </span>
          </div>
        </div>

        {team ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "10px 12px",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{team.name} total</span>
            <span className="charades-tabular" style={{ fontSize: 18, flexShrink: 0 }}>
              {team.score} {team.score === 1 ? "word" : "words"}
              {team.lastTurnDelta !== 0 ? (
                <span
                  style={{
                    marginLeft: 8,
                    fontSize: 12,
                    color: team.lastTurnDelta > 0 ? PALETTE.sage : PALETTE.rust,
                  }}
                >
                  ({team.lastTurnDelta > 0 ? `+${team.lastTurnDelta}` : team.lastTurnDelta})
                </span>
              ) : null}
            </span>
          </div>
        ) : null}

        {view.canActAsGm ? (
          <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.cobalt }}>
            GM: tap any word below to flip guessed / skipped if there was a dispute.
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {view.turnHistory.length === 0 ? (
            <div
              style={{
                padding: 18,
                textAlign: "center",
                fontSize: 14,
                fontWeight: 600,
                color: PALETTE.muted,
                background: PALETTE.cardAlt,
                borderRadius: 14,
                border: `1px dashed ${PALETTE.borderStrong}`,
              }}
            >
              No words were guessed this turn — shake it off!
            </div>
          ) : (
            view.turnHistory.map((record, index) => (
              <SummaryRow
                key={`${record.promptId}-${index}`}
                record={record}
                index={index}
                canToggle={view.canActAsGm}
                onToggle={(wordIndex) => dispatch({ type: "gm_toggle_word_result", wordIndex })}
              />
            ))
          )}
        </div>

        {view.canActAsGm ? (
          <div style={{ display: "grid", gap: 8 }}>
            <button
              type="button"
              className="charades-btn charades-btn-primary"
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
              {nextLabel} <ChevronRight size={20} />
            </button>
            {hasMore ? (
              <button
                type="button"
                className="charades-btn charades-btn-ghost"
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
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to continue…
          </div>
        )}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Leaderboard & podium                                                       */
/* -------------------------------------------------------------------------- */

function LeaderboardPhase({
  view,
  leaderboard,
  dispatch,
}: {
  view: CharadesView;
  leaderboard: GameViewProps<CharadesView, CharadesAction>["leaderboard"];
  dispatch: (action: CharadesAction) => void;
}) {
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Crown size={20} color={PALETTE.ochre} />
          <div style={{ fontSize: 19, fontWeight: 900 }}>Standings</div>
        </div>
        <StandingsBoard leaderboard={leaderboard} />
        {view.canActAsGm ? (
          <button
            type="button"
            className="charades-btn charades-btn-primary"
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
            Next Turn <ChevronRight size={20} />
          </button>
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to start the next round…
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
  view: CharadesView;
  leaderboard: GameViewProps<CharadesView, CharadesAction>["leaderboard"];
}) {
  const podium = view.podium;
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ textAlign: "center", gap: 12, borderTop: `6px solid ${PALETTE.ochre}` }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <Trophy size={40} color={PALETTE.ochre} />
          <span
            className="charades-chip"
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
            <div style={{ fontSize: 15, fontWeight: 600, color: PALETTE.muted }}>{podium.summary}</div>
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
                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: PALETTE.muted }}>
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
/* GM drawer                                                                  */
/* -------------------------------------------------------------------------- */

function GmDrawer({
  view,
  dispatch,
}: {
  view: CharadesView;
  dispatch: (action: CharadesAction) => void;
}) {
  // Inline primary CTAs already handle advancing on turn_summary and leaderboard.
  if (!view.canActAsGm || view.phase !== "acting") {
    return null;
  }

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
      <button
        type="button"
        className="charades-btn charades-btn-ghost"
        onClick={() => dispatch({ type: "gm_pause_toggle" })}
        style={{ minHeight: 40, padding: "8px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        {view.paused ? <Play size={13} /> : <Pause size={13} />}
        {view.paused ? "Resume" : "Pause"}
      </button>
      <button
        type="button"
        className="charades-btn charades-btn-ghost"
        onClick={() => dispatch({ type: "gm_next", expectedPhase: view.phase })}
        style={{ minHeight: 40, padding: "8px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <ChevronRight size={14} /> End Turn
      </button>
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
  dispatch,
  serverNow,
  participants,
}: GameViewProps<CharadesView, CharadesAction>) {
  const wakeLockActive = view.phase === "acting" && view.isCurrentActor;
  useWakeLock(wakeLockActive);
  const timer = useTurnTimer(timers, serverNow, view.config.turnDurationSec, view.paused);
  const [guesserOpen, setGuesserOpen] = useState(false);

  // Double-tap guard: block scoring/pause clicks for 350ms after entering
  // acting or after a previous score tap, lock each prompt's score action
  // until the prompt/count changes, and lock actor_ready per turn.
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

  useEffect(() => {
    if (view.phase !== "acting" || !view.isCurrentActor) {
      setGuesserOpen(false);
    }
  }, [view.phase, view.isCurrentActor, view.activePrompt?.id]);

  useEffect(() => {
    if (!guesserOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGuesserOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [guesserOpen]);

  const handleGotIt = () => {
    if (isActingFresh()) return;
    if (view.config.mode === "solo" && view.soloGuesserOptions.length > 0) {
      if (lastPromptActionKeyRef.current === promptActionKey) return;
      setGuesserOpen(true);
      return;
    }
    guardedDispatch({ type: "mark_got_it" });
  };

  const handleSkip = () => {
    guardedDispatch({ type: "mark_skip" });
  };

  let body: ReactNode;
  switch (view.phase) {
    case "ready":
      body = <ReadyPhase view={view} participants={participants} dispatch={guardedDispatch} />;
      break;
    case "acting":
      if (view.isCurrentActor) {
        body = (
          <ActorActingView
            view={view}
            timer={timer}
            onGotIt={handleGotIt}
            onSkip={handleSkip}
            dispatch={guardedDispatch}
          />
        );
      } else if (view.isModerating) {
        body = <ModeratorActingCard view={view} timer={timer} dispatch={guardedDispatch} />;
      } else {
        body = <GuesserActingView view={view} timer={timer} />;
      }
      break;
    case "turn_summary":
      body = <TurnSummaryPhase view={view} dispatch={guardedDispatch} />;
      break;
    case "leaderboard":
      body = <LeaderboardPhase view={view} leaderboard={leaderboard} dispatch={guardedDispatch} />;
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
      {!(view.phase === "acting" && view.isCurrentActor) ? (
        <GmDrawer view={view} dispatch={guardedDispatch} />
      ) : null}

      {guesserOpen && view.phase === "acting" && view.isCurrentActor ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Who guessed it?"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(31, 26, 23, 0.55)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            zIndex: 60,
            padding: 12,
          }}
          onClick={() => setGuesserOpen(false)}
        >
          <div
            className="charades-card charades-slide-up charades-scope"
            style={{
              width: "100%",
              maxWidth: 440,
              padding: 18,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              background: PALETTE.card,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div style={{ fontSize: 18, fontWeight: 900 }}>Who guessed it?</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
                Tap the guesser so they get +1 too. You always get +1 as the actor.
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: "48vh", overflowY: "auto" }}>
              {view.soloGuesserOptions.map((option) => {
                const swatch = getAvatarColor(option.avatarColor);
                return (
                  <button
                    key={option.id}
                    type="button"
                    className="charades-btn charades-btn-ghost"
                    onClick={() => {
                      guardedDispatch({ type: "mark_got_it", guesserId: option.id });
                      setGuesserOpen(false);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      fontSize: 15,
                      borderColor: swatch.hex,
                    }}
                  >
                    <AvatarBadge
                      color={option.avatarColor}
                      icon={option.avatarIcon}
                      size={34}
                    />
                    <span style={{ flex: 1, textAlign: "left" }}>{option.nickname}</span>
                    <span style={{ fontSize: 12, fontWeight: 800, color: PALETTE.sage }}>+1 guesser</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="charades-btn charades-btn-primary"
              onClick={() => {
                guardedDispatch({ type: "mark_got_it" });
                setGuesserOpen(false);
              }}
              style={{ padding: "13px 14px", fontSize: 15 }}
            >
              Skip guesser / +1 Actor only
            </button>
            <button
              type="button"
              className="charades-btn charades-btn-ghost"
              onClick={() => setGuesserOpen(false)}
              style={{ padding: "10px 14px", fontSize: 13 }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </Scope>
  );
}

