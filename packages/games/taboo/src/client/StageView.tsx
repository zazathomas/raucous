import type { GameStageProps } from "@raucous/game-sdk";
import {
  Ban,
  CheckCircle2,
  Flame,
  Pause,
  Siren,
  SkipForward,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import type { ReactNode } from "react";

import type { TabooView } from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  DifficultyPill,
  StandingsBoard,
  TabooStyles,
  formatClock,
  useTurnTimer,
} from "./primitives.js";
import { PALETTE } from "./theme.js";

function StageShell({
  view,
  children,
}: {
  view: TabooView;
  children: ReactNode;
}) {
  return (
    <div
      className="taboo-scope taboo-felt"
      style={{
        minHeight: "calc(100dvh - 68px)",
        width: "100%",
        padding: "clamp(12px, 2vw, 28px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(8px, 1.4vw, 18px)",
      }}
    >
      <TabooStyles />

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
            className="taboo-chip"
            style={{
              background: "rgba(224, 90, 58, 0.22)",
              color: "#FFC4B3",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            <Ban size={15} /> TABOO
          </span>
          <span
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Round {view.roundNumber} of {view.totalRounds} · Turn {view.turnNumber} of{" "}
            {view.totalTurns}
          </span>
        </div>

        {view.paused ? (
          <span
            className="taboo-chip"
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
              fontSize: "clamp(12px, 1.3vw, 18px)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0,
              maxWidth: "45vw",
            }}
          >
            {view.packTitles[0] ?? "Taboo"}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "clamp(8px, 1.4vw, 18px)",
          minHeight: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function StageTeamStrip({ view }: { view: TabooView }) {
  if (view.teams.length === 0) return null;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${view.teams.length}, minmax(0, 1fr))`,
        gap: "clamp(10px, 1.4vw, 20px)",
      }}
    >
      {view.teams.map((team) => {
        const active = team.id === view.currentTeamId;
        return (
          <div
            key={team.id}
            className="taboo-felt-card"
            style={{
              padding: "clamp(8px, 1vw, 14px)",
              borderTop: `4px solid ${team.hex}`,
              outline: active ? `2px solid ${team.hex}` : undefined,
              display: "flex",
              flexDirection: "column",
              gap: 4,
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
              {active ? " · ON THE HOT SEAT" : ""}
            </span>
            <span
              className="taboo-tabular"
              style={{
                fontSize: "clamp(22px, min(3.4vw, 5.4vh), 44px)",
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
                pts
              </span>
              {team.lastTurnDelta !== 0 ? (
                <span
                  style={{
                    fontSize: "0.4em",
                    fontWeight: 800,
                    color: team.lastTurnDelta > 0 ? "#8FE0C0" : "#FFAD95",
                  }}
                >
                  {team.lastTurnDelta > 0 ? `+${team.lastTurnDelta}` : team.lastTurnDelta}
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Bright stage-safe team ink for dark felt (>= 6:1 on both Clubhouse and Riso
 * felt surfaces), keyed by team preset id.
 */
const STAGE_TEAM_TEXT_HEX: Record<string, string> = {
  "terracotta-foxes": "#F59B82",
  "sage-owls": "#7AD4B4",
  "cobalt-ravens": "#7B9FE0",
  "ochre-lions": "#F3C45B",
};

function stageTeamTextColor(teamId: string | null | undefined): string {
  if (teamId && teamId in STAGE_TEAM_TEXT_HEX) {
    return STAGE_TEAM_TEXT_HEX[teamId] ?? "#F59B82";
  }
  return "#F59B82";
}

const MAX_STAGE_RECAP_CARDS = 9;

const STAGE_OUTCOME_STYLE: Record<
  "got_it" | "taboo" | "passed",
  { bg: string; fg: string; border: string }
> = {
  got_it: {
    bg: "rgba(45, 122, 94, 0.28)",
    fg: "#9BE8CB",
    border: "rgba(45, 122, 94, 0.55)",
  },
  taboo: {
    bg: "rgba(224, 90, 58, 0.24)",
    fg: "#FFB199",
    border: "rgba(224, 90, 58, 0.5)",
  },
  passed: {
    bg: "rgba(255, 255, 255, 0.07)",
    fg: PALETTE.feltMuted,
    border: PALETTE.feltBorder,
  },
};

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<TabooView>) {
  const timer = useTurnTimer(timers, serverNow, view.config.turnSeconds, view.paused);
  const clueGiver = view.activeClueGiver;
  const teamColor = view.currentTeamColor ?? clueGiver?.teamColor ?? PALETTE.stageTerracotta;
  const teamTextColor = stageTeamTextColor(view.currentTeamId ?? clueGiver?.teamId);
  const recapCards = view.turnHistory.slice(0, MAX_STAGE_RECAP_CARDS);
  const hiddenRecapCount = Math.max(0, view.turnHistory.length - recapCards.length);

  let body: ReactNode;

  if (view.phase === "intro") {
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
            className="taboo-chip"
            style={{
              background: "rgba(224, 90, 58, 0.22)",
              color: "#FFC4B3",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Sparkles size={16} /> GET READY
          </span>
          <div
            style={{
              fontSize: "clamp(44px, 7vw, 104px)",
              fontWeight: 900,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: PALETTE.feltText,
            }}
          >
            Taboo
          </div>
          <div
            style={{
              fontSize: "clamp(16px, 2vw, 30px)",
              fontWeight: 700,
              color: PALETTE.feltMuted,
              maxWidth: "min(900px, 86vw)",
            }}
          >
            Describe the word — don&apos;t slip on the forbidden list!
          </div>
          {view.packTitles.length > 0 ? (
            <span
              className="taboo-chip"
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                letterSpacing: "0.08em",
                fontSize: "clamp(11px, 1.2vw, 17px)",
                padding: "6px 16px",
              }}
            >
              {view.packTitles.join(" · ")}
            </span>
          ) : null}
        </div>
        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "handoff") {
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
            className="taboo-chip"
            style={{
              background: "rgba(217, 155, 38, 0.22)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(12px, 1.4vw, 20px)",
              padding: "8px 18px",
            }}
          >
            <Sparkles size={16} /> UP NEXT
          </span>

          {clueGiver ? (
            <>
              <AvatarBadge
                color={clueGiver.avatarColor}
                icon={clueGiver.avatarIcon}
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
                {clueGiver.nickname}
              </div>
              {clueGiver.teamName ? (
                <span
                  className="taboo-chip"
                  style={{
                    background: teamColor,
                    color: clueGiver.teamId === "ochre-lions" ? PALETTE.espresso : "#FFFFFF",
                    fontSize: "clamp(14px, 1.7vw, 24px)",
                    padding: "8px 20px",
                    letterSpacing: "0.04em",
                  }}
                >
                  {clueGiver.teamName}
                </span>
              ) : null}
              <div
                style={{
                  color: PALETTE.feltMuted,
                  fontSize: "clamp(14px, 1.7vw, 24px)",
                  fontWeight: 700,
                }}
              >
                Grab your phone — opposing teams, get ready to buzz!
              </div>
            </>
          ) : (
            <div style={{ color: PALETTE.feltMuted, fontSize: 28, fontWeight: 700 }}>
              Waiting for the next clue-giver…
            </div>
          )}
        </div>
        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "turn") {
    // NOTE: StageView deliberately NEVER reads view.currentCard.
    const urgent = !timer.paused && timer.remainingMs <= 10000;
    const progress =
      timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;
    const lastBuzz = view.lastBuzz;

    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(6px, 1vw, 12px)",
          }}
        >
          <span
            className="taboo-chip"
            style={{
              background: "rgba(224, 90, 58, 0.22)",
              color: "#FFC4B3",
              border: "1px solid rgba(224, 90, 58, 0.45)",
              letterSpacing: "0.18em",
              fontSize: "clamp(11px, 1.2vw, 17px)",
              padding: "5px 14px",
            }}
          >
            <Flame size={16} /> NOW DESCRIBING
          </span>

          {clueGiver ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(12px, 1.8vw, 26px)",
                flexWrap: "wrap",
                justifyContent: "center",
              }}
            >
              <AvatarBadge
                color={clueGiver.avatarColor}
                icon={clueGiver.avatarIcon}
                size={64}
                ringColor={teamColor}
              />
              <div style={{ textAlign: "left" }}>
                <div
                  style={{
                    fontSize: "clamp(26px, min(3.4vw, 5.6vh), 50px)",
                    fontWeight: 900,
                    lineHeight: 1.04,
                    color: PALETTE.feltText,
                  }}
                >
                  {clueGiver.nickname}
                </div>
                {clueGiver.teamName ? (
                  <div
                    style={{
                      fontSize: "clamp(14px, 1.6vw, 24px)",
                      fontWeight: 800,
                      color: teamTextColor,
                    }}
                  >
                    {clueGiver.teamName}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div
            className={`taboo-tabular ${urgent ? "taboo-clock-urgent" : ""}`}
            style={{
              fontSize: "clamp(60px, min(13vw, 20vh), 160px)",
              fontWeight: 900,
              lineHeight: 0.95,
              letterSpacing: "-0.04em",
              color: urgent ? PALETTE.stageTerracotta : PALETTE.feltText,
            }}
          >
            {formatClock(timer.remainingMs)}
          </div>

          <div
            style={{
              width: "min(860px, 84vw)",
              height: 12,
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
                background: urgent ? PALETTE.stageTerracotta : PALETTE.stageOchre,
                transition: "width 0.12s linear",
              }}
            />
          </div>

          <div
            style={{
              display: "flex",
              gap: "clamp(10px, 1.6vw, 22px)",
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            <span
              className="taboo-chip taboo-pop"
              key={`got-${view.turnGotItCount}`}
              style={{
                background: "rgba(45, 122, 94, 0.28)",
                color: "#9BE8CB",
                border: "1px solid rgba(45, 122, 94, 0.55)",
                fontSize: "clamp(13px, min(1.6vw, 2.6vh), 24px)",
                padding: "7px 18px",
              }}
            >
              <CheckCircle2 size={18} /> {view.turnGotItCount} Got It
            </span>
            <span
              className="taboo-chip taboo-pop"
              key={`taboo-${view.turnTabooCount}`}
              style={{
                background: "rgba(224, 90, 58, 0.24)",
                color: "#FFB199",
                border: "1px solid rgba(224, 90, 58, 0.5)",
                fontSize: "clamp(13px, min(1.6vw, 2.6vh), 24px)",
                padding: "7px 18px",
              }}
            >
              <Siren size={18} /> {view.turnTabooCount} Taboo
            </span>
          </div>

          {lastBuzz ? (
            <div
              key={`${lastBuzz.at}-${lastBuzz.buzzerId}`}
              className="taboo-chip taboo-flash taboo-shake"
              style={{
                background: PALETTE.stageTerracotta,
                color: "#FFFFFF",
                border: "2px solid #FFD4C7",
                fontSize: "clamp(16px, 2.1vw, 32px)",
                padding: "10px 24px",
                fontWeight: 900,
                letterSpacing: "0.04em",
              }}
            >
              <Siren size={24} /> TABOO! {lastBuzz.buzzerName} slammed the buzzer
            </div>
          ) : null}
        </div>

        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "turn_summary") {
    body = (
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(12px, 2vw, 24px)" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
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
              {clueGiver ? `${clueGiver.nickname}'s Turn` : "Turn Recap"}
              {view.currentTeamName ? (
                <span style={{ color: teamTextColor, fontWeight: 800 }}>
                  {` · ${view.currentTeamName}`}
                </span>
              ) : null}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: "rgba(45, 122, 94, 0.28)",
                color: "#9BE8CB",
                border: "1px solid rgba(45, 122, 94, 0.55)",
                fontSize: "clamp(14px, 1.6vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <CheckCircle2 size={18} /> +{view.turnGotItCount} got it
            </span>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: "rgba(224, 90, 58, 0.22)",
                color: "#FFB199",
                border: "1px solid rgba(224, 90, 58, 0.45)",
                fontSize: "clamp(14px, 1.6vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <Siren size={18} /> {view.turnTabooCount} taboo
            </span>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(14px, 1.6vw, 24px)",
                padding: "8px 18px",
              }}
            >
              <SkipForward size={18} /> {view.turnPassedCount} passed
            </span>
          </div>
        </div>

        {view.turnHistory.length === 0 ? (
          <div
            className="taboo-felt-card"
            style={{
              padding: 32,
              textAlign: "center",
              color: PALETTE.feltMuted,
              fontSize: 24,
              fontWeight: 700,
            }}
          >
            No cards resolved this turn — next squad, step up!
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(300px, 100%), 1fr))",
              gap: "clamp(10px, 1.4vw, 18px)",
            }}
          >
            {recapCards.map((record, index) => {
              const style = STAGE_OUTCOME_STYLE[record.outcome];
              const IconComp =
                record.outcome === "got_it"
                  ? CheckCircle2
                  : record.outcome === "taboo"
                    ? XCircle
                    : SkipForward;
              return (
                <div
                  key={`${record.cardId}-${index}`}
                  className="taboo-felt-card"
                  style={{
                    padding: "clamp(12px, 1.5vw, 20px)",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    borderLeft: `6px solid ${style.fg}`,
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
                      background: style.bg,
                      color: style.fg,
                      flexShrink: 0,
                    }}
                  >
                    <IconComp size={24} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "clamp(18px, 2.2vw, 32px)",
                        fontWeight: 900,
                        color: PALETTE.feltText,
                        lineHeight: 1.15,
                        minWidth: 0,
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {record.word}
                    </div>
                    <div
                      style={{
                        fontSize: "clamp(11px, 1.1vw, 16px)",
                        fontWeight: 700,
                        color: PALETTE.feltMuted,
                        marginTop: 3,
                        minWidth: 0,
                        overflowWrap: "anywhere",
                        wordBreak: "break-word",
                      }}
                    >
                      {record.category} ·{" "}
                      {record.outcome === "got_it"
                        ? `Got It (+${record.pointsDelta})`
                        : record.outcome === "taboo"
                          ? `Taboo Buzzed by ${record.buzzedByName ?? "Buzzer Police"}${
                              record.pointsDelta < 0 ? ` (${record.pointsDelta})` : ""
                            }`
                          : "Passed"}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {hiddenRecapCount > 0 ? (
          <div style={{ display: "flex", justifyContent: "center" }}>
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: "rgba(255,255,255,0.08)",
                color: PALETTE.feltText,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(13px, 1.4vw, 20px)",
                padding: "6px 16px",
              }}
            >
              +{hiddenRecapCount} more {hiddenRecapCount === 1 ? "card" : "cards"}
            </span>
          </div>
        ) : null}

        <StageTeamStrip view={view} />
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
          <Trophy size={64} color={PALETTE.stageOchre} />
          <span
            className="taboo-chip"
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
                className="taboo-felt-card"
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

        <div className="taboo-felt-card" style={{ padding: "clamp(16px, 2.2vw, 32px)" }}>
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  }

  return (
    <StageShell view={view}>
      {body}
    </StageShell>
  );
}
