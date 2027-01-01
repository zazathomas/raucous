import type { ViewerSelf } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Flag,
  Flame,
  Lock,
  Megaphone,
  Pause,
  Play,
  ShieldAlert,
  Shuffle,
  Siren,
  SkipForward,
  Sparkles,
  Timer,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type {
  TabooAction,
  TabooCardView,
  TabooTurnCardRecordPublic,
  TabooView,
  TabooViewerRole,
} from "../shared/index.js";
import {
  AvatarBadge,
  CategoryChip,
  CountdownDisplay,
  DifficultyPill,
  StandingsBoard,
  TabooStyles,
  formatClock,
  useTurnTimer,
  useWakeLock,
} from "./primitives.js";
import { FONT_DISPLAY, PALETTE, teamTextColor } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local pieces                                                               */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="taboo-scope"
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
      <TabooStyles />
      {children}
    </div>
  );
}

function PlayerCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className="taboo-card"
      style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, ...style }}
    >
      {children}
    </div>
  );
}

const ROLE_META: Record<
  TabooViewerRole,
  { label: string; icon: typeof Eye; bg: string; fg: string; border: string }
> = {
  clue_giver: {
    label: "Clue-Giver",
    icon: Megaphone,
    bg: PALETTE.ochreSoft,
    fg: PALETTE.muted,
    border: PALETTE.ochreBorder,
  },
  buzzer_police: {
    label: "Buzzer Police",
    icon: Siren,
    bg: PALETTE.terracottaSoft,
    fg: PALETTE.rust,
    border: PALETTE.terracottaBorder,
  },
  guesser: {
    label: "Guesser",
    icon: Flame,
    bg: PALETTE.sageSoft,
    fg: PALETTE.sage,
    border: PALETTE.sageBorder,
  },
  moderator: {
    label: "Referee",
    icon: ShieldAlert,
    bg: PALETTE.cobaltSoft,
    fg: PALETTE.cobalt,
    border: PALETTE.cobaltBorder,
  },
  stage: {
    label: "Stage",
    icon: Sparkles,
    bg: PALETTE.cardAlt,
    fg: PALETTE.muted,
    border: PALETTE.borderStrong,
  },
};

function RoleChip({ role }: { role: TabooViewerRole }) {
  const meta = ROLE_META[role];
  const IconComp = meta.icon;
  return (
    <span
      className="taboo-chip"
      style={{
        background: meta.bg,
        color: meta.fg,
        border: `1px solid ${meta.border}`,
        fontSize: 11,
        padding: "4px 10px",
      }}
    >
      <IconComp size={13} /> {meta.label}
    </span>
  );
}

function TopProgress({ view }: { view: TabooView }) {
  // The role chip is only meaningful while a team is actively handing off or
  // playing. It is noise during the intro and the final podium.
  const showRoleChip = view.phase === "handoff" || view.phase === "turn";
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
        Round {view.roundNumber}/{view.totalRounds} · Turn {view.turnNumber}/
        {view.totalTurns}
      </span>
      {showRoleChip ? <RoleChip role={view.viewerRole} /> : null}
    </div>
  );
}

function TeamStrip({ view }: { view: TabooView }) {
  if (view.teams.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
      {view.teams.map((team) => {
        const active = team.id === view.currentTeamId;
        const mine = team.id === view.myTeamId;
        return (
          <div
            key={team.id}
            style={{
              flex: "1 1 0",
              minWidth: 104,
              background: PALETTE.card,
              border: `1px solid ${active ? team.hex : PALETTE.border}`,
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
              {mine ? " · YOU" : ""}
            </span>
            <span
              className="taboo-tabular"
              style={{
                fontSize: 20,
                fontWeight: 900,
                display: "flex",
                alignItems: "baseline",
                gap: 5,
              }}
            >
              {team.score}
              <span style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>pts</span>
              {team.lastTurnDelta !== 0 ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    color: team.lastTurnDelta > 0 ? PALETTE.sage : PALETTE.terracotta,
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

function PausedBanner() {
  return (
    <div
      className="taboo-chip"
      style={{
        alignSelf: "center",
        background: PALETTE.ochreSoft,
        color: PALETTE.muted,
        border: `1px solid ${PALETTE.ochreBorder}`,
        padding: "7px 14px",
        fontSize: 13,
      }}
    >
      <Pause size={13} /> Paused by GM — hold that thought!
    </div>
  );
}

function LastBuzzFlash({ view }: { view: TabooView }) {
  const lastBuzz = view.lastBuzz;
  if (!lastBuzz) return null;
  return (
    <div
      key={`${lastBuzz.at}-${lastBuzz.buzzerId}`}
      className="taboo-chip taboo-flash taboo-shake"
      style={{
        alignSelf: "center",
        background: PALETTE.terracotta,
        color: "#FFFFFF",
        border: "1px solid #FFD4C7",
        padding: "8px 16px",
        fontSize: 14,
        fontWeight: 900,
        letterSpacing: "0.02em",
      }}
    >
      <Siren size={16} /> TABOO! {lastBuzz.buzzerName} slammed the buzzer
    </div>
  );
}

function PassesChip({ view }: { view: TabooView }) {
  const unlimited = view.passesRemaining === null;
  const none = !unlimited && (view.passesRemaining ?? 0) <= 0;
  return (
    <span
      className="taboo-chip"
      style={{
        background: none ? PALETTE.cardAlt : PALETTE.ochreSoft,
        color: none ? PALETTE.muted : PALETTE.ink,
        border: `1px solid ${none ? PALETTE.border : PALETTE.ochreBorder}`,
      }}
    >
      <SkipForward size={13} />
      {unlimited
        ? "Unlimited passes"
        : none
          ? "No passes left"
          : `${view.passesRemaining} ${view.passesRemaining === 1 ? "pass" : "passes"} left`}
    </span>
  );
}

function SecretCard({
  card,
  teamColor,
  variant,
}: {
  card: TabooCardView;
  teamColor: string;
  variant: "clue_giver" | "buzzer_police" | "moderator";
}) {
  const headline =
    variant === "buzzer_police"
      ? "POLICE THIS CARD"
      : variant === "moderator"
        ? "REFEREE VIEW — SECRET CARD"
        : "DESCRIBE THIS WORD";
  return (
    <div
      className="taboo-card taboo-pop"
      key={card.id}
      style={{
        padding: "18px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        alignItems: "center",
        textAlign: "center",
        borderTop: `6px solid ${teamColor}`,
        flex: 1,
        minHeight: 230,
        justifyContent: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          fontWeight: 900,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color:
            variant === "buzzer_police"
              ? PALETTE.terracotta
              : variant === "moderator"
                ? PALETTE.cobalt
                : PALETTE.muted,
        }}
      >
        {variant === "buzzer_police" ? (
          <Siren size={14} />
        ) : variant === "moderator" ? (
          <ShieldAlert size={14} />
        ) : (
          <Eye size={14} />
        )}
        {headline}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
        <CategoryChip label={card.category} />
        <DifficultyPill difficulty={card.difficulty} />
      </div>

      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontSize: "clamp(32px, 8.5vw, 58px)",
          fontWeight: 900,
          lineHeight: 1.05,
          letterSpacing: "-0.02em",
          color: PALETTE.espresso,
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
          width: "100%",
          background: PALETTE.terracottaSoft,
          border: `1.5px dashed ${PALETTE.terracottaBorder}`,
          borderRadius: 16,
          padding: "10px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: PALETTE.rust,
          }}
        >
          <Ban size={13} /> Don&apos;t say these words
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
                gap: 5,
                background: PALETTE.card,
                color: PALETTE.rust,
                border: `1px solid ${PALETTE.terracottaBorder}`,
                borderRadius: 999,
                padding: "5px 11px",
                fontSize: "clamp(13px, 3.6vw, 17px)",
                fontWeight: 800,
                maxWidth: "100%",
                minWidth: 0,
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              <Ban size={13} style={{ flexShrink: 0 }} />
              <span style={{ minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word" }}>{word}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function TurnStatusPanel({
  view,
  timer,
  accent,
  dark = false,
}: {
  view: TabooView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  accent?: string;
  dark?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        background: dark ? PALETTE.feltCard : PALETTE.card,
        border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
        borderRadius: 18,
        padding: "12px 16px",
      }}
    >
      <div style={{ flex: 1 }}>
        <CountdownDisplay
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          paused={timer.paused}
          size={62}
          accent={accent}
        />
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
        <span
          className="taboo-chip taboo-tabular"
          key={`got-${view.turnGotItCount}`}
          style={{
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: `1px solid ${PALETTE.sageBorder}`,
          }}
        >
          <CheckCircle2 size={13} /> {view.turnGotItCount} got it
        </span>
        <span
          className="taboo-chip taboo-tabular"
          key={`taboo-${view.turnTabooCount}`}
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
          }}
        >
          <Siren size={13} /> {view.turnTabooCount} taboo
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Intro phase                                                                */
/* -------------------------------------------------------------------------- */

function resolveFirstClueGiverId(view: TabooView): string | null {
  const firstTeam = view.teams[0];
  if (!firstTeam) return null;
  const members = firstTeam.memberIds
    .map((id) => view.players.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined && p.isCompeting);
  if (members.length === 0) return null;
  const first = members[0];
  if (first && !first.connected) {
    return (members.find((m) => m.connected) ?? first).id;
  }
  return first?.id ?? null;
}

function IntroPhase({
  view,
  self,
  dispatch,
}: {
  view: TabooView;
  self: ViewerSelf;
  dispatch: (action: TabooAction) => void;
}) {
  const selfId = self.kind === "participant" ? self.participantId : null;
  const firstClueGiverId = resolveFirstClueGiverId(view);
  const canStart =
    view.canActAsGm || (selfId !== null && selfId === firstClueGiverId);
  const competingPlayers = view.players.filter((p) => p.isCompeting);

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard
        style={{
          borderTop: `6px solid ${PALETTE.terracotta}`,
          textAlign: "center",
          alignItems: "center",
          gap: 12,
        }}
      >
        <span
          className="taboo-chip"
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
            letterSpacing: "0.12em",
          }}
        >
          <Ban size={13} /> TABOO
        </span>
        {view.packTitles.length > 0 ? (
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.06em",
              color: PALETTE.muted,
              textAlign: "center",
              minWidth: 0,
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {view.packTitles.join(" · ")}
          </span>
        ) : null}
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: 30,
            fontWeight: 900,
            lineHeight: 1.08,
          }}
        >
          Describe the word
        </div>
        <div style={{ fontSize: 15, fontWeight: 600, color: PALETTE.muted }}>
          Don&apos;t slip on the forbidden list!
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            width: "100%",
            textAlign: "left",
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 16,
            padding: "12px 14px",
            fontSize: 13,
            fontWeight: 600,
            color: PALETTE.espresso,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Megaphone size={16} color={PALETTE.terracotta} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Clue-Giver</strong> describes the word on their phone without saying any word
              on the forbidden list.
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Flame size={16} color={PALETTE.sage} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Own team</strong> guesses out loud. Tap <strong>Got It</strong> for +1 point.
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Siren size={16} color={PALETTE.terracotta} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>Opposing teams</strong> are Buzzer Police — their phones show the card too,
              and first <strong>TABOO!</strong> buzz is{" "}
              {view.config.tabooPenalty > 0 ? "-1 point" : "a free strike"}.
            </span>
          </div>
        </div>

        {competingPlayers.length === 0 ? (
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for competing players to join the room…
          </div>
        ) : null}

        {canStart && competingPlayers.length > 0 ? (
          <button
            type="button"
            className="taboo-btn taboo-btn-primary"
            onClick={() => dispatch({ type: "start_game", expectedPhase: view.phase })}
            style={{
              width: "100%",
              padding: "18px 18px",
              fontSize: 19,
              borderRadius: 22,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
            }}
          >
            <Sparkles size={21} /> Start Game
          </button>
        ) : competingPlayers.length > 0 ? (
          <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to start the game…
          </div>
        ) : null}
      </PlayerCard>

      {view.teams.length > 0 ? (
        <PlayerCard style={{ gap: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: PALETTE.muted }}>
              Teams
            </div>
            {view.canActAsGm ? (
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
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: 10,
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
                    borderRadius: 16,
                    padding: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{team.name}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {members.length === 0 ? (
                      <span style={{ fontSize: 12, color: PALETTE.muted }}>No players yet</span>
                    ) : (
                      members.map((member) => {
                        const swatch = getAvatarColor(member.avatarColor);
                        return (
                          <div
                            key={member.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              background: PALETTE.card,
                              border: `1px solid ${swatch.hex}`,
                              borderRadius: 12,
                              padding: "4px 6px",
                            }}
                          >
                            <AvatarBadge
                              color={member.avatarColor}
                              icon={member.avatarIcon}
                              size={24}
                            />
                            <span
                              style={{
                                flex: 1,
                                fontSize: 12,
                                fontWeight: 700,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {member.nickname}
                            </span>
                            {view.canActAsGm && view.teams.length > 1 ? (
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
                                style={{
                                  width: 88,
                                  minHeight: 40,
                                  padding: "3px 5px",
                                  fontWeight: 700,
                                }}
                              >
                                {view.teams.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {option.name}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {view.canActAsGm && view.teams.length > 1 ? (
            <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.cobalt }}>
              GM: use the dropdown beside any player to swap teams, or shuffle the whole room.
            </div>
          ) : null}
        </PlayerCard>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Handoff phase                                                              */
/* -------------------------------------------------------------------------- */

function HandoffPhase({
  view,
  dispatch,
}: {
  view: TabooView;
  dispatch: (action: TabooAction) => void;
}) {
  const clueGiver = view.activeClueGiver;
  const clueGiverConnected =
    clueGiver !== null &&
    view.players.find((player) => player.id === clueGiver.id)?.connected === true;
  const teamColor = view.currentTeamColor ?? clueGiver?.teamColor ?? PALETTE.terracotta;

  let instruction: string;
  switch (view.viewerRole) {
    case "clue_giver":
      instruction =
        "Your turn to give clues. Keep this phone to yourself — tap Start Turn to reveal your first card.";
      break;
    case "buzzer_police":
      instruction =
        "You're Buzzer Police this turn! Once the turn starts, your phone shows the card — slam TABOO! the moment a forbidden word slips.";
      break;
    case "moderator":
      instruction =
        "Hand the device to the clue-giver, or start the turn remotely when the room is ready.";
      break;
    default:
      instruction = "Get ready to shout your guesses — no peeking at the clue-giver's phone!";
      break;
  }

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard
        style={{
          borderTop: `5px solid ${teamColor}`,
          alignItems: "center",
          textAlign: "center",
          gap: 12,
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
              size={84}
              ringColor={teamColor}
            />
            <div>
              <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1 }}>
                {clueGiver.nickname}
              </div>
              {clueGiver.teamName ? (
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: teamTextColor(teamColor),
                    marginTop: 4,
                  }}
                >
                  {clueGiver.teamName}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 16, fontWeight: 700, color: PALETTE.muted }}>
            Waiting for the next clue-giver…
          </div>
        )}

        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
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
          {view.viewerRole === "clue_giver" ? (
            <Lock size={15} color={PALETTE.terracotta} style={{ flexShrink: 0, marginTop: 1 }} />
          ) : view.viewerRole === "buzzer_police" ? (
            <Siren size={15} color={PALETTE.terracotta} style={{ flexShrink: 0, marginTop: 1 }} />
          ) : (
            <EyeOff size={15} color={PALETTE.sage} style={{ flexShrink: 0, marginTop: 1 }} />
          )}
          <span>{instruction}</span>
        </div>

        {view.canStartTurn && clueGiver ? (
          <button
            type="button"
            className="taboo-btn taboo-btn-primary"
            onClick={() => dispatch({ type: "start_turn", expectedPhase: view.phase })}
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
            <Play size={22} />{" "}
            {view.isCurrentClueGiver
              ? "Start My Turn"
              : `Start Turn for ${clueGiver.nickname}`}
          </button>
        ) : clueGiver ? (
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
            {clueGiverConnected
              ? `Waiting for ${clueGiver.nickname} to start the turn…`
              : `${clueGiver.nickname} is offline — wait for a reconnect or skip to the next team.`}
          </div>
        ) : null}

        {view.canActAsGm && clueGiver && !clueGiverConnected ? (
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={() =>
              dispatch({
                type: "next_turn",
                expectedPhase: view.phase,
                expectedTurnIndex: view.turnIndex,
              })
            }
            style={{
              width: "100%",
              padding: "14px 16px",
              fontSize: 15,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            Skip to Next Team <ChevronRight size={18} />
          </button>
        ) : null}
      </PlayerCard>

      <TeamStrip view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Turn phase                                                                 */
/* -------------------------------------------------------------------------- */

function ClueGiverTurn({
  view,
  timer,
  dispatch,
  cardActionLocked,
}: {
  view: TabooView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  dispatch: (action: TabooAction) => void;
  cardActionLocked: boolean;
}) {
  const card = view.currentCard;
  const teamColor = view.currentTeamColor ?? PALETTE.terracotta;
  const noPasses = view.passesRemaining !== null && view.passesRemaining <= 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}
      <LastBuzzFlash view={view} />

      {card ? (
        <SecretCard card={card} teamColor={teamColor} variant="clue_giver" />
      ) : (
        <PlayerCard style={{ textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: PALETTE.muted }}>
            Loading your card…
          </div>
        </PlayerCard>
      )}

      <TurnStatusPanel view={view} timer={timer} accent={PALETTE.terracotta} />

      <div style={{ display: "flex", justifyContent: "center" }}>
        <PassesChip view={view} />
      </div>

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
          className="taboo-btn taboo-btn-ghost"
          onClick={() => dispatch({ type: "pass", expectedCardSequence: view.cardSequence })}
          disabled={!view.canPass || view.paused || cardActionLocked}
          style={{
            minHeight: 82,
            fontSize: 18,
            borderRadius: 22,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            color: PALETTE.rust,
            borderColor: PALETTE.terracottaBorder,
          }}
        >
          <SkipForward size={24} />
          Pass
          <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
            {view.passesRemaining === null
              ? "Unlimited"
              : noPasses
                ? "No passes left"
                : `${view.passesRemaining} left`}
          </span>
        </button>
        <button
          type="button"
          className="taboo-btn taboo-btn-sage"
          onClick={() => dispatch({ type: "got_it", expectedCardSequence: view.cardSequence })}
          disabled={!view.canAwardGotIt || view.paused || cardActionLocked}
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

function BuzzerPoliceTurn({
  view,
  timer,
  dispatch,
  cardActionLocked,
}: {
  view: TabooView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  dispatch: (action: TabooAction) => void;
  cardActionLocked: boolean;
}) {
  const card = view.currentCard;
  const teamColor = view.currentTeamColor ?? PALETTE.terracotta;
  const penalty = view.config.tabooPenalty;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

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
          color: PALETTE.rust,
        }}
      >
        <Siren size={16} />
        Buzzer Police: catch any forbidden slip from {view.currentTeamName ?? "the active team"}!
      </div>

      {card ? (
        <SecretCard card={card} teamColor={teamColor} variant="buzzer_police" />
      ) : (
        <PlayerCard style={{ textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: PALETTE.muted }}>
            Loading the card to police…
          </div>
        </PlayerCard>
      )}

      <LastBuzzFlash view={view} />
      <TurnStatusPanel view={view} timer={timer} accent={PALETTE.terracotta} />

      <button
        type="button"
        className="taboo-btn taboo-btn-danger"
        onClick={() => dispatch({ type: "buzz_taboo", expectedCardSequence: view.cardSequence })}
        disabled={!view.canBuzzTaboo || view.paused || cardActionLocked}
        style={{
          width: "100%",
          minHeight: 124,
          borderRadius: 24,
          fontSize: "clamp(24px, 7.5vw, 34px)",
          letterSpacing: "0.02em",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          position: "sticky",
          bottom: 8,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
          <Siren size={38} /> TABOO! BUZZ
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.9 }}>
          {penalty > 0 ? `-${penalty} point for ${view.currentTeamName ?? "them"}` : "Free strike"}
        </span>
      </button>
    </div>
  );
}

function GuesserTurn({
  view,
  timer,
}: {
  view: TabooView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
}) {
  const clueGiver = view.activeClueGiver;
  const teamColor = view.currentTeamColor ?? PALETTE.sage;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      <div
        className="taboo-card"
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
          className="taboo-chip"
          style={{
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: `1px solid ${PALETTE.sageBorder}`,
            fontSize: 11,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
          }}
        >
          <Flame size={13} /> Your Team Is Guessing
        </span>

        {clueGiver ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <AvatarBadge
              color={clueGiver.avatarColor}
              icon={clueGiver.avatarIcon}
              size={68}
              ringColor={teamColor}
            />
            <div style={{ fontSize: 22, fontWeight: 900 }}>{clueGiver.nickname}</div>
            {clueGiver.teamName ? (
              <div style={{ fontSize: 13, fontWeight: 700, color: teamTextColor(teamColor) }}>
                {clueGiver.teamName}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
            background: PALETTE.cardAlt,
            border: `1px dashed ${PALETTE.borderStrong}`,
            borderRadius: 16,
            padding: "12px 16px",
            maxWidth: 300,
          }}
        >
          <EyeOff size={24} color={PALETTE.muted} />
          <div style={{ fontSize: 14, fontWeight: 800 }}>Eyes off the clue-giver&apos;s phone!</div>
          <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
            The secret card stays hidden on your screen. Shout your guesses out loud.
          </div>
        </div>

        <div style={{ width: "100%", maxWidth: 320 }}>
          <CountdownDisplay
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            paused={timer.paused}
            size={78}
            accent={PALETTE.sage}
          />
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <span
            className="taboo-chip taboo-tabular"
            key={`got-${view.turnGotItCount}`}
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: `1px solid ${PALETTE.sageBorder}`,
              padding: "8px 14px",
              fontSize: 14,
            }}
          >
            <CheckCircle2 size={15} /> {view.turnGotItCount} Got It
          </span>
          <span
            className="taboo-chip taboo-tabular"
            key={`taboo-${view.turnTabooCount}`}
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              padding: "8px 14px",
              fontSize: 14,
            }}
          >
            <Siren size={15} /> {view.turnTabooCount} Taboo
          </span>
        </div>

        <LastBuzzFlash view={view} />
      </div>

      <TeamStrip view={view} />
    </div>
  );
}

function ModeratorTurnCard({
  view,
  timer,
  dispatch,
  cardActionLocked,
}: {
  view: TabooView;
  timer: { remainingMs: number; totalMs: number; paused: boolean };
  dispatch: (action: TabooAction) => void;
  cardActionLocked: boolean;
}) {
  const card = view.currentCard;
  const teamColor = view.currentTeamColor ?? PALETTE.cobalt;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
      <TopProgress view={view} />
      {view.paused ? <PausedBanner /> : null}

      {card ? (
        <SecretCard card={card} teamColor={teamColor} variant="moderator" />
      ) : (
        <PlayerCard style={{ textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: PALETTE.muted }}>
            No active card
          </div>
        </PlayerCard>
      )}

      <LastBuzzFlash view={view} />
      <TurnStatusPanel view={view} timer={timer} accent={PALETTE.cobalt} />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <button
          type="button"
          className="taboo-btn taboo-btn-sage"
          onClick={() => dispatch({ type: "got_it", expectedCardSequence: view.cardSequence })}
          disabled={!view.canAwardGotIt || view.paused || cardActionLocked}
          style={{ minHeight: 62, fontSize: 15 }}
        >
          Got It (+1)
        </button>
        <button
          type="button"
          className="taboo-btn taboo-btn-danger"
          onClick={() => dispatch({ type: "buzz_taboo", expectedCardSequence: view.cardSequence })}
          disabled={!view.canBuzzTaboo || view.paused || cardActionLocked}
          style={{ minHeight: 62, fontSize: 15 }}
        >
          TABOO!
        </button>
        <button
          type="button"
          className="taboo-btn taboo-btn-ochre"
          onClick={() => dispatch({ type: "pass", expectedCardSequence: view.cardSequence })}
          disabled={!view.canPass || view.paused || cardActionLocked}
          style={{ minHeight: 62, fontSize: 15 }}
        >
          Pass
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button
          type="button"
          className="taboo-btn taboo-btn-ghost"
          onClick={() => dispatch({ type: view.paused ? "resume_timer" : "pause_timer" })}
          style={{ minHeight: 48, fontSize: 13 }}
        >
          {view.paused ? <Play size={14} /> : <Pause size={14} />}{" "}
          {view.paused ? "Resume Timer" : "Pause Timer"}
        </button>
        <button
          type="button"
          className="taboo-btn taboo-btn-ghost"
          onClick={() => dispatch({ type: "end_turn", expectedPhase: view.phase })}
          style={{ minHeight: 48, fontSize: 13 }}
        >
          <Flag size={14} /> End Turn
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Turn summary                                                               */
/* -------------------------------------------------------------------------- */

const OUTCOME_STYLES: Record<
  "got_it" | "taboo" | "passed",
  { bg: string; fg: string; border: string; label: string }
> = {
  got_it: {
    bg: PALETTE.sageSoft,
    fg: PALETTE.sage,
    border: PALETTE.sageBorder,
    label: "Got It",
  },
  taboo: {
    bg: PALETTE.terracottaSoft,
    fg: PALETTE.rust,
    border: PALETTE.terracottaBorder,
    label: "Taboo Buzzed",
  },
  passed: {
    bg: PALETTE.cardAlt,
    fg: PALETTE.muted,
    border: PALETTE.border,
    label: "Passed",
  },
};

function SummaryRow({ record }: { record: TabooTurnCardRecordPublic }) {
  const style = OUTCOME_STYLES[record.outcome];
  const IconComp =
    record.outcome === "got_it" ? CheckCircle2 : record.outcome === "taboo" ? XCircle : SkipForward;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 12px",
        background: PALETTE.cardAlt,
        border: `1px solid ${style.border}`,
        borderRadius: 14,
      }}
    >
      <span
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: style.bg,
          color: style.fg,
          flexShrink: 0,
        }}
      >
        <IconComp size={18} />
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
          {record.category} · {style.label}
          {record.outcome === "taboo" && record.buzzedByName
            ? ` · buzzed by ${record.buzzedByName}`
            : ""}
        </span>
      </span>
      <span
        className="taboo-chip taboo-tabular"
        style={{
          background: style.bg,
          color: style.fg,
          border: `1px solid ${style.border}`,
          padding: "3px 8px",
          fontSize: 11,
        }}
      >
        {record.pointsDelta > 0 ? `+${record.pointsDelta}` : record.pointsDelta}
      </span>
    </div>
  );
}

function TurnSummaryPhase({
  view,
  dispatch,
}: {
  view: TabooView;
  dispatch: (action: TabooAction) => void;
}) {
  const clueGiver = view.activeClueGiver;
  const team = view.currentTeamId
    ? view.teams.find((t) => t.id === view.currentTeamId)
    : undefined;
  const isLastTurn = !view.hasNextPlayableTurn;
  const nextLabel = isLastTurn ? "See Final Podium" : "Next Team's Turn";

  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          {clueGiver ? (
            <AvatarBadge
              color={clueGiver.avatarColor}
              icon={clueGiver.avatarIcon}
              size={48}
              ringColor={clueGiver.teamColor}
            />
          ) : null}
          <div style={{ flex: "1 1 180px", minWidth: 160 }}>
            <div style={{ fontSize: 18, fontWeight: 900, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {clueGiver ? `${clueGiver.nickname}'s Turn` : "Turn Recap"}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted, overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {clueGiver?.teamName ?? view.currentTeamName ?? "Turn recap"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", flexShrink: 0 }}>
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
            <span
              className="taboo-chip taboo-tabular"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              {view.turnPassedCount} passed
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
            <span>{team.name} total</span>
            <span className="taboo-tabular" style={{ fontSize: 18 }}>
              {team.score} pts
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
              No cards were resolved this turn — shake it off!
            </div>
          ) : (
            view.turnHistory.map((record, index) => (
              <SummaryRow key={`${record.cardId}-${index}`} record={record} />
            ))
          )}
        </div>

        {view.canActAsGm ? (
          <button
            type="button"
            className="taboo-btn taboo-btn-primary"
            onClick={() =>
              dispatch({
                type: "next_turn",
                expectedPhase: view.phase,
                expectedTurnIndex: view.turnIndex,
              })
            }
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
        ) : (
          <div style={{ textAlign: "center", fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
            Waiting for the GM to continue…
          </div>
        )}
      </PlayerCard>

      <TeamStrip view={view} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Final podium                                                               */
/* -------------------------------------------------------------------------- */

function FinalPodiumPhase({
  view,
  leaderboard,
}: {
  view: TabooView;
  leaderboard: GameViewProps<TabooView, TabooAction>["leaderboard"];
}) {
  const podium = view.podium;
  return (
    <>
      <TopProgress view={view} />
      <PlayerCard style={{ textAlign: "center", gap: 12, borderTop: `6px solid ${PALETTE.ochre}` }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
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
              fontSize: 28,
              fontWeight: 900,
              lineHeight: 1.1,
            }}
          >
            {podium?.winnerLabel ?? "Game Over"}
          </div>
          {podium?.summary ? (
            <div style={{ fontSize: 15, fontWeight: 600, color: PALETTE.muted }}>
              {podium.summary}
            </div>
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
  view: TabooView;
  dispatch: (action: TabooAction) => void;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);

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

  if (
    !view.canActAsGm ||
    view.phase === "intro" ||
    view.phase === "final_podium" ||
    (view.phase === "turn" && view.isModerating)
  ) {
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

      {view.phase === "turn" ? (
        <>
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={() => dispatch({ type: view.paused ? "resume_timer" : "pause_timer" })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {view.paused ? <Play size={13} /> : <Pause size={13} />}
            {view.paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            className="taboo-btn taboo-btn-ghost"
            onClick={() => dispatch({ type: "end_turn", expectedPhase: view.phase })}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Flag size={13} /> End Turn
          </button>
        </>
      ) : null}

      <button
        type="button"
        className="taboo-btn taboo-btn-ghost"
        onClick={() => {
          if (!confirmEnd) {
            setConfirmEnd(true);
            return;
          }
          setConfirmEnd(false);
          dispatch({ type: "end_game" });
        }}
        aria-label={confirmEnd ? "Tap again to end the game" : "End Game"}
        style={{
          padding: "7px 12px",
          fontSize: 12,
          minHeight: 40,
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          color: PALETTE.rust,
          outline: confirmEnd ? `2px solid ${PALETTE.rust}` : undefined,
          outlineOffset: confirmEnd ? 2 : undefined,
        }}
      >
        <ArrowRight size={13} /> {confirmEnd ? "Confirm End?" : "End Game"}
      </button>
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
}: GameViewProps<TabooView, TabooAction>) {
  const timer = useTurnTimer(timers, serverNow, view.config.turnSeconds, view.paused);
  const clueGiverActive = view.phase === "turn" && view.viewerRole === "clue_giver";
  useWakeLock(clueGiverActive);

  // Guard card-resolving buttons against accidental rapid double-taps so one
  // gesture never resolves two consecutive cards.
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

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} self={self} dispatch={dispatch} />;
      break;
    case "handoff":
      body = <HandoffPhase view={view} dispatch={guardedDispatch} />;
      break;
    case "turn":
      if (view.viewerRole === "clue_giver") {
        body = (
          <ClueGiverTurn
            view={view}
            timer={timer}
            dispatch={guardedDispatch}
            cardActionLocked={cardActionLocked}
          />
        );
      } else if (view.viewerRole === "buzzer_police") {
        body = (
          <BuzzerPoliceTurn
            view={view}
            timer={timer}
            dispatch={guardedDispatch}
            cardActionLocked={cardActionLocked}
          />
        );
      } else if (view.viewerRole === "moderator") {
        body = (
          <ModeratorTurnCard
            view={view}
            timer={timer}
            dispatch={guardedDispatch}
            cardActionLocked={cardActionLocked}
          />
        );
      } else {
        body = <GuesserTurn view={view} timer={timer} />;
      }
      break;
    case "turn_summary":
      body = <TurnSummaryPhase view={view} dispatch={guardedDispatch} />;
      break;
    case "final_podium":
      body = <FinalPodiumPhase view={view} leaderboard={leaderboard} />;
      break;
    default:
      body = null;
  }

  return (
    <Scope>
      {body}
      <GmDrawer view={view} dispatch={dispatch} />
      <div
        style={{
          textAlign: "center",
          fontSize: 11,
          fontWeight: 700,
          color: PALETTE.muted,
          paddingBottom: 2,
          minWidth: 0,
          maxWidth: "100%",
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        <Crown size={11} style={{ display: "inline", verticalAlign: "-1px" }} />{" "}
        {view.packTitles.join(" · ") || "Taboo"}
        {timer.active ? ` · ${formatClock(timer.remainingMs)} on the clock` : null}
      </div>
    </Scope>
  );
}
