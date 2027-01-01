import type { GameStageProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  Flame,
  Pause,
  SkipForward,
  Sparkles,
  Theater,
  ThumbsUp,
  Trophy,
} from "lucide-react";
import type { ReactNode } from "react";

import type { CharadesView } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CharadesStyles,
  DifficultyPill,
  StandingsBoard,
  formatClock,
  useTurnTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

function deckLabel(packTitles: readonly string[]): string {
  const first = packTitles[0];
  if (!first) return "Party Mode";
  if (packTitles.length === 1) return first;
  return `${first} +${packTitles.length - 1} more`;
}

function StageShell({
  view,
  children,
}: {
  view: CharadesView;
  children: ReactNode;
}) {
  return (
    <div
      className="charades-scope charades-felt"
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
      <CharadesStyles />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            className="charades-chip"
            style={{
              background: "rgba(217, 155, 38, 0.18)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.35)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Theater size={15} /> CHARADES
          </span>
          <span
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Turn {view.turnNumber} of {Math.max(view.totalTurns, view.turnNumber)}
          </span>
        </div>

        {view.paused ? (
          <span
            className="charades-chip"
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
            {deckLabel(view.packTitles)}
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

function StageTeamStrip({ view }: { view: CharadesView }) {
  if (view.teams.length === 0) return null;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${view.teams.length}, minmax(0, 1fr))`,
        gap: "clamp(10px, 1.4vw, 20px)",
      }}
    >
      {view.teams.map((team) => (
        <div
          key={team.id}
          className="charades-felt-card"
          style={{
            padding: "clamp(8px, 1vw, 14px) clamp(10px, 1.3vw, 18px)",
            borderTop: `5px solid ${team.hex}`,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <span
            style={{
              fontSize: "clamp(12px, 1.3vw, 18px)",
              fontWeight: 800,
              color: PALETTE.feltMuted,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            {team.name}
          </span>
          <span
            className="charades-tabular"
            style={{
              fontSize: "clamp(24px, 3.2vw, 44px)",
              fontWeight: 900,
              lineHeight: 1,
              color: PALETTE.feltText,
              display: "flex",
              alignItems: "baseline",
              gap: 8,
            }}
          >
            {team.score}
            <span style={{ fontSize: "0.35em", fontWeight: 700, color: PALETTE.feltMuted }}>
              {team.score === 1 ? "word" : "words"}
            </span>
            {team.lastTurnDelta !== 0 ? (
              <span
                style={{
                  fontSize: "0.4em",
                  fontWeight: 800,
                  color: team.lastTurnDelta > 0 ? "#8FE0C0" : "#FFAD95",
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

/**
 * Bright stage-safe team ink for dark felt (>= 6:1 on both Clubhouse and Riso
 * felt surfaces), keyed by team preset id and preset hex (mirrors Taboo).
 */
const STAGE_TEAM_TEXT_HEX: Record<string, string> = {
  "terracotta-foxes": "#F59B82",
  "sage-owls": "#7AD4B4",
  "cobalt-ravens": "#7B9FE0",
  "ochre-lions": "#F3C45B",
};
const STAGE_TEAM_TEXT_BY_HEX: Record<string, string> = {
  "#e05a3a": "#F59B82",
  "#2d7a5e": "#7AD4B4",
  "#2f5da8": "#7B9FE0",
  "#d99b26": "#F3C45B",
};

function stageTeamTextColor(
  teamId: string | null | undefined,
  teamHex: string | null | undefined,
): string {
  if (teamId && teamId in STAGE_TEAM_TEXT_HEX) {
    return STAGE_TEAM_TEXT_HEX[teamId] ?? "#F3C45B";
  }
  const byHex = teamHex ? STAGE_TEAM_TEXT_BY_HEX[teamHex.toLowerCase()] : undefined;
  return byHex ?? "#F3C45B";
}

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<CharadesView>) {
  const timer = useTurnTimer(timers, serverNow, view.config.turnDurationSec, view.paused);
  const actor = view.currentActor;
  const teamColor = actor?.teamColor ?? PALETTE.ochre;

  let body: ReactNode;

  if (view.phase === "ready") {
    body = (
      <>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "clamp(10px, 1.6vw, 20px)" }}>
          <span
            className="charades-chip"
            style={{
              background: "rgba(224, 90, 58, 0.2)",
              color: "#FFB199",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Sparkles size={16} /> UP NEXT
          </span>

          {actor ? (
            <>
              <AvatarBadge
                color={actor.avatarColor}
                icon={actor.avatarIcon}
                size={132}
                ringColor={teamColor}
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
                {actor.nickname}
              </div>
              {actor.teamName ? (
                <span
                  className="charades-chip"
                  style={{
                    background: teamColor,
                    color: actor.teamId === "ochre-lions" ? PALETTE.espresso : "#FFFFFF",
                    fontSize: "clamp(14px, 1.7vw, 24px)",
                    padding: "8px 20px",
                    letterSpacing: "0.04em",
                  }}
                >
                  {actor.teamName}
                </span>
              ) : (
                <span
                  style={{
                    color: PALETTE.feltMuted,
                    fontSize: "clamp(15px, 1.8vw, 24px)",
                    fontWeight: 700,
                  }}
                >
                  Free-for-All · Get ready to shout!
                </span>
              )}
            </>
          ) : (
            <div style={{ color: PALETTE.feltMuted, fontSize: 28, fontWeight: 700 }}>
              Waiting for the next actor…
            </div>
          )}
        </div>

        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "acting") {
    // NOTE: StageView deliberately NEVER reads view.activePrompt.
    const meta = view.activePromptMeta;
    const urgent = !timer.paused && timer.remainingMs <= 10000;
    const progress =
      timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;

    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(10px, 1.6vw, 22px)",
          }}
        >
          <span
            className="charades-chip"
            style={{
              background: "rgba(224, 90, 58, 0.22)",
              color: "#FFB199",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Flame size={16} /> NOW ACTING
          </span>

          {actor ? (
            <div style={{ display: "flex", alignItems: "center", gap: "clamp(12px, 1.8vw, 26px)", flexWrap: "wrap", justifyContent: "center" }}>
              <AvatarBadge
                color={actor.avatarColor}
                icon={actor.avatarIcon}
                size={72}
                ringColor={teamColor}
              />
              <div style={{ textAlign: "left" }}>
                <div
                  style={{
                    fontSize: "clamp(32px, 4.6vw, 68px)",
                    fontWeight: 900,
                    lineHeight: 1.04,
                    color: PALETTE.feltText,
                  }}
                >
                  {actor.nickname}
                </div>
                {actor.teamName ? (
                  <div
                    style={{
                      fontSize: "clamp(14px, 1.6vw, 24px)",
                      fontWeight: 800,
                      color: stageTeamTextColor(actor.teamId, actor.teamColor),
                    }}
                  >
                    {actor.teamName}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {meta ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <CategoryChip label={meta.category} dark />
              <DifficultyPill difficulty={meta.difficulty} dark />
            </div>
          ) : null}

          <div
            className={`charades-tabular ${urgent ? "charades-clock-urgent" : ""}`}
            style={{
              fontSize: "clamp(64px, 10vw, 136px)",
              fontWeight: 900,
              lineHeight: 0.95,
              letterSpacing: "-0.04em",
              color: urgent ? PALETTE.terracotta : PALETTE.feltText,
            }}
          >
            {formatClock(timer.remainingMs)}
          </div>

          <div
            style={{
              width: "min(860px, 84vw)",
              height: 14,
              borderRadius: 999,
              background: "rgba(255,255,255,0.1)",
              border: `1px solid ${PALETTE.feltBorder}`,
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

          <div style={{ display: "flex", gap: "clamp(10px, 1.6vw, 22px)", flexWrap: "wrap", justifyContent: "center" }}>
            <span
              className="charades-chip charades-pop"
              key={view.turnGuessedCount}
              style={{
                background: "rgba(45, 122, 94, 0.28)",
                color: "#9BE8CB",
                border: "1px solid rgba(45, 122, 94, 0.55)",
                fontSize: "clamp(15px, 2vw, 30px)",
                padding: "10px 22px",
              }}
            >
              <ThumbsUp size={20} /> {view.turnGuessedCount} Got It!
            </span>
            <span
              className="charades-chip"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(13px, 1.5vw, 22px)",
                padding: "10px 20px",
              }}
            >
              <SkipForward size={18} /> {view.skipsRemaining} skips left
            </span>
          </div>
        </div>

        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "turn_summary") {
    const guessed = view.turnHistory.filter((r) => r.status === "guessed").length;
    const skipped = view.turnHistory.filter((r) => r.status === "skipped").length;

    body = (
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(12px, 2vw, 24px)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div
              style={{
                fontSize: "clamp(12px, 1.3vw, 18px)",
                fontWeight: 800,
                letterSpacing: "0.16em",
                color: "#F4D696",
              }}
            >
              TURN RECAP
            </div>
            <div
              style={{
                fontSize: "clamp(30px, 4vw, 58px)",
                fontWeight: 900,
                color: PALETTE.feltText,
                lineHeight: 1.05,
              }}
            >
              {actor ? `${actor.nickname}'s Turn` : "Turn Recap"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <span
              className="charades-chip"
              style={{
                background: "rgba(45, 122, 94, 0.28)",
                color: "#9BE8CB",
                border: "1px solid rgba(45, 122, 94, 0.55)",
                fontSize: "clamp(14px, 1.6vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <CheckCircle2 size={18} /> +{guessed} guessed
            </span>
            <span
              className="charades-chip"
              style={{
                background: "rgba(224, 90, 58, 0.22)",
                color: "#FFB199",
                border: "1px solid rgba(224, 90, 58, 0.45)",
                fontSize: "clamp(14px, 1.6vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <SkipForward size={18} /> {skipped} skipped
            </span>
          </div>
        </div>

        {view.turnHistory.length === 0 ? (
          <div
            className="charades-felt-card"
            style={{ padding: 32, textAlign: "center", color: PALETTE.feltMuted, fontSize: 24, fontWeight: 700 }}
          >
            No words guessed this turn — next actor, step up!
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
              gap: "clamp(10px, 1.4vw, 18px)",
            }}
          >
            {view.turnHistory.map((record, index) => {
              const wasGuessed = record.status === "guessed";
              return (
                <div
                  key={`${record.promptId}-${index}`}
                  className="charades-felt-card"
                  style={{
                    padding: "clamp(12px, 1.5vw, 20px)",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    borderLeft: `6px solid ${wasGuessed ? "#2D7A5E" : PALETTE.terracotta}`,
                  }}
                >
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: wasGuessed ? "rgba(45, 122, 94, 0.3)" : "rgba(224, 90, 58, 0.25)",
                      color: wasGuessed ? "#9BE8CB" : "#FFB199",
                      flexShrink: 0,
                    }}
                  >
                    {wasGuessed ? <CheckCircle2 size={24} /> : <SkipForward size={24} />}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "clamp(18px, 2.2vw, 32px)",
                        fontWeight: 900,
                        color: PALETTE.feltText,
                        lineHeight: 1.15,
                      }}
                    >
                      {record.text}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(11px, 1.1vw, 16px)",
                        fontWeight: 700,
                        color: PALETTE.feltMuted,
                        marginTop: 3,
                      }}
                    >
                      {record.category}
                      {record.guesserName ? ` · guessed by ${record.guesserName}` : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <StageTeamStrip view={view} />
      </div>
    );
  } else if (view.phase === "leaderboard") {
    body = (
      <div
        className="charades-felt-card"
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
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <Trophy size={64} color={PALETTE.ochre} />
          <span
            className="charades-chip"
            style={{
              background: "rgba(217, 155, 38, 0.2)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.2em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            FINAL PODIUM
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
                className="charades-felt-card"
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
          className="charades-felt-card"
          style={{ padding: "clamp(16px, 2.2vw, 32px)" }}
        >
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  }

  return <StageShell view={view}>{body}</StageShell>;
}
