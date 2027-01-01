import type { GameViewProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  Clock,
  Flame,
  GlassWater,
  Lock,
  Shield,
  Trophy,
  Users,
  Wine,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
  DOORDRINK_SOLO_DARE_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_POINTS,
  DOORDRINK_TURN_TIMER_ID,
  doOrDrinkShotChampionLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTookLabel,
  doOrDrinkUnitLabel,
} from "../shared/index.js";
import type { DoOrDrinkAction, DoOrDrinkView } from "../shared/index.js";
import {
  AvatarBadge,
  AwardCard,
  CardBlock,
  CountdownDisplay,
  DoOrDrinkStyles,
  GmControls,
  ReactionStrip,
  SectionTitle,
  ShareHighlightPills,
  StandingsBoard,
  TableResultList,
  useGameTimer,
} from "./primitives.js";
import { PlayerView } from "./PlayerView.js";
import { PALETTE } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Small pieces                                                               */
/* -------------------------------------------------------------------------- */

function ModCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className="doordrink-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, ...style }}
    >
      {children}
    </div>
  );
}

function ModeratorHeader({ view }: { view: DoOrDrinkView }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span
        className="doordrink-chip"
        style={{ background: PALETTE.crimson, color: "#FFFFFF", letterSpacing: "0.08em" }}
      >
        {view.config.nonAlcoholMode ? (
          <Shield size={13} strokeWidth={2.5} />
        ) : (
          <GlassWater size={13} strokeWidth={2.5} />
        )}
        DO OR DRINK
      </span>
      <span
        className="doordrink-chip"
        style={{
          background: PALETTE.cobalt,
          color: "#FFFFFF",
        }}
      >
        <Shield size={13} />
        MODERATING GM
      </span>
      <span
        className="doordrink-chip doordrink-tabular tabular-nums"
        style={{
          background: PALETTE.card,
          color: PALETTE.espresso,
          border: `1px solid ${PALETTE.border}`,
        }}
      >
        Round {Math.min(view.roundNumber, Math.max(view.totalRounds, 1))} of {view.totalRounds}
      </span>
      {view.config.nonAlcoholMode ? (
        <span
          className="doordrink-chip"
          style={{
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: `1px solid ${PALETTE.sageBorder}`,
          }}
        >
          <Shield size={12} />
          Zero-Alcohol
        </span>
      ) : null}
      {view.paused ? (
        <span
          className="doordrink-chip"
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
          }}
        >
          <Clock size={12} />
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

/* -------------------------------------------------------------------------- */
/* Panels                                                                     */
/* -------------------------------------------------------------------------- */

function CardPanel({ view }: { view: DoOrDrinkView }) {
  if (!view.card) return null;
  const spotlight =
    view.spotlightPlayerId !== null
      ? view.players.find((player) => player.id === view.spotlightPlayerId)
      : undefined;
  return (
    <ModCard>
      <CardBlock
        card={view.card}
        nonAlcoholMode={view.config.nonAlcoholMode}
        spotlightName={spotlight?.nickname ?? null}
      />
    </ModCard>
  );
}

function SoloControlPanel({
  view,
  dispatch,
}: {
  view: DoOrDrinkView;
  dispatch: (action: DoOrDrinkAction) => void;
}) {
  if (!view.card || view.card.type !== "solo" || view.phase !== "card_active") return null;
  const zero = view.config.nonAlcoholMode;
  const spotlight =
    view.spotlightPlayerId !== null
      ? view.players.find((player) => player.id === view.spotlightPlayerId)
      : undefined;
  const darePoints =
    view.card.shots >= 2 ? DOORDRINK_SOLO_MULTI_SHOT_POINTS : DOORDRINK_SOLO_DARE_POINTS;

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {spotlight ? (
          <AvatarBadge
            color={spotlight.avatarColor}
            icon={spotlight.avatarIcon}
            size={40}
            ringColor={PALETTE.crimson}
          />
        ) : null}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: "0.1em",
              color: PALETTE.muted,
            }}
          >
            HOT SEAT
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
            {spotlight
              ? spotlight.nickname
              : "No competing player available — skip or wait for a join"}
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button
          type="button"
          className="doordrink-btn doordrink-btn-sage"
          disabled={view.paused}
          onClick={() => dispatch({ type: "resolve_solo", choice: "did_it" })}
          style={{ padding: "10px 10px", fontSize: 13 }}
        >
          <CheckCircle2 size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
          Mark Did It (+{darePoints})
        </button>
        <button
          type="button"
          className="doordrink-btn doordrink-btn-danger"
          disabled={view.paused}
          onClick={() => dispatch({ type: "resolve_solo", choice: "shot" })}
          style={{ padding: "10px 10px", fontSize: 13 }}
        >
          {zero ? <Shield size={14} /> : <GlassWater size={14} />}
          <span style={{ marginLeft: 4 }}>{doOrDrinkTakeLabel(view.card.shots, zero)}</span>
        </button>
      </div>
      <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.4 }}>
        The spotlight player answers on their phone. Use an override only if they stall or ask the
        host to decide.
      </div>
    </ModCard>
  );
}

function LockInStatusPanel({ view }: { view: DoOrDrinkView }) {
  const respondedSet = new Set(view.respondedIds);
  const waitingOn = Math.max(0, view.eligibleResponderCount - view.respondedCount);
  const progress =
    view.eligibleResponderCount > 0
      ? view.respondedCount / view.eligibleResponderCount
      : 0;

  return (
    <ModCard>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <SectionTitle hint="Only the count is shown while the card is live — nobody's choice leaks early.">
          Table Lock-In
        </SectionTitle>
        <span
          className="doordrink-chip doordrink-tabular tabular-nums"
          style={{
            background: PALETTE.sageSoft,
            color: PALETTE.sage,
            border: `1px solid ${PALETTE.sageBorder}`,
          }}
        >
          <Lock size={13} />
          {view.respondedCount}/{view.eligibleResponderCount} locked in
        </span>
      </div>
      <div
        style={{
          width: "100%",
          height: 12,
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
      <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
        {waitingOn === 0
          ? "Everyone connected has answered — revealing…"
          : `Waiting on ${waitingOn} ${waitingOn === 1 ? "player" : "players"}.`}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {view.players
          .filter((player) => player.isCompeting)
          .map((player) => {
          const responded = respondedSet.has(player.id);
          return (
            <span
              key={player.id}
              className="doordrink-chip"
              style={{
                background: responded ? PALETTE.sageSoft : PALETTE.cardAlt,
                color: responded ? PALETTE.sage : PALETTE.muted,
                border: `1px solid ${responded ? PALETTE.sageBorder : PALETTE.border}`,
                padding: "2px 8px 2px 3px",
                fontSize: 11,
              }}
            >
              <AvatarBadge
                color={player.avatarColor}
                icon={player.avatarIcon}
                size={18}
                ringColor="transparent"
              />
              {player.nickname}
              {responded ? <CheckCircle2 size={12} strokeWidth={2.5} /> : null}
            </span>
          );
        })}
      </div>
    </ModCard>
  );
}

function OutcomePanel({ view }: { view: DoOrDrinkView }) {
  const result = view.result;
  if (!result) return null;
  const zero = view.config.nonAlcoholMode;

  if (result.type === "solo") {
    const didIt = result.soloChoice === "did_it";
    const spotlight =
      result.spotlightPlayerId !== null
        ? view.players.find((player) => player.id === result.spotlightPlayerId)
        : undefined;
    return (
      <ModCard
        style={{
          background: didIt ? PALETTE.sageSoft : PALETTE.terracottaSoft,
          border: `1.5px solid ${didIt ? PALETTE.sageBorder : PALETTE.terracottaBorder}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {spotlight ? (
            <AvatarBadge
              color={spotlight.avatarColor}
              icon={spotlight.avatarIcon}
              size={42}
              ringColor={didIt ? PALETTE.sage : PALETTE.terracotta}
            />
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.1em", color: PALETTE.muted, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
              {result.spotlightNickname ?? "Hot Seat"}
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.05 }}>
              {didIt ? "DID IT!" : doOrDrinkTookLabel(zero)}
            </div>
          </div>
          <span
            className="doordrink-chip doordrink-tabular tabular-nums"
            style={{
              background: didIt ? PALETTE.sage : PALETTE.terracotta,
              color: "#FFFFFF",
              fontWeight: 900,
            }}
          >
            {didIt
              ? `+${result.pointsAwarded} pts`
              : `${result.shotsTaken} ${doOrDrinkUnitLabel(result.shotsTaken, zero)} · 0 pts`}
          </span>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {result.soloByGmOverride ? (
            <span
              className="doordrink-chip"
              style={{
                background: PALETTE.cobaltSoft,
                color: PALETTE.cobalt,
                border: `1px solid ${PALETTE.cobaltBorder}`,
              }}
            >
              GM Override
            </span>
          ) : null}
          {result.timedOut ? (
            <span
              className="doordrink-chip"
              style={{
                background: PALETTE.ochreSoft,
                color: "#8A6012",
                border: `1px solid ${PALETTE.ochreBorder}`,
              }}
            >
              <Clock size={12} />
              Time ran out — automatic penalty
            </span>
          ) : null}
        </div>
      </ModCard>
    );
  }

  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <SectionTitle hint="Every table answer is public now.">Table Outcome</SectionTitle>
        {result.timedOut ? (
          <span
            className="doordrink-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: "#8A6012",
              border: `1px solid ${PALETTE.ochreBorder}`,
              marginLeft: "auto",
            }}
          >
            <Clock size={12} />
            Clock ran out
          </span>
        ) : null}
      </div>
      <ShareHighlightPills
        safeCount={result.safeCount}
        shotCount={result.shotCount}
        missedCount={result.missedCount}
        nonAlcoholMode={zero}
      />
      <TableResultList result={result} nonAlcoholMode={zero} />
    </ModCard>
  );
}

function RosterPanel({ view }: { view: DoOrDrinkView }) {
  const respondedSet = new Set(view.respondedIds);
  return (
    <ModCard>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Users size={16} color={PALETTE.crimson} />
        <SectionTitle
          hint={
            view.config.nonAlcoholMode
              ? "Scores, dares, passes and connection status at a glance."
              : "Scores, dares, shots and connection status at a glance."
          }
        >
          Table Roster
        </SectionTitle>
      </div>
      {view.players.length === 0 ? (
        <div style={{ fontSize: 12, color: PALETTE.muted }}>
          No competing players at the table right now.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
            gap: 8,
          }}
        >
          {view.players.map((player) => (
            <div
              key={player.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 13,
                padding: "7px 9px",
              }}
            >
              <AvatarBadge color={player.avatarColor} icon={player.avatarIcon} size={30} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 800,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {player.nickname}
                  {!player.connected ? (
                    <span style={{ fontSize: 10, color: PALETTE.rust }}>offline</span>
                  ) : null}
                </div>
                <div
                  className="doordrink-tabular tabular-nums"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 10,
                    fontWeight: 700,
                    color: PALETTE.muted,
                    flexWrap: "wrap",
                  }}
                >
                  <span>{player.score} pts</span>
                  {player.daresCompleted > 0 ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                      <Flame size={10} />
                      {player.daresCompleted}
                    </span>
                  ) : null}
                  {player.shotsTaken > 0 ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                      {view.config.nonAlcoholMode ? <Shield size={10} /> : <Wine size={10} />}
                      {player.shotsTaken}
                    </span>
                  ) : null}
                  {view.phase === "card_active" &&
                  view.card?.type === "table" &&
                  respondedSet.has(player.id) ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 2, color: PALETTE.sage }}>
                      <Lock size={10} />
                      locked
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </ModCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Main ModeratorView                                                         */
/* -------------------------------------------------------------------------- */

export function ModeratorView(props: GameViewProps<DoOrDrinkView, DoOrDrinkAction>) {
  const { view, timers, leaderboard, dispatch, serverNow } = props;

  if (!view.isModerating) {
    return <PlayerView {...props} />;
  }

  const turnTimer = useGameTimer(
    timers,
    serverNow,
    DOORDRINK_TURN_TIMER_ID,
    view.config.turnSeconds,
    view.paused,
  );
  const zero = view.config.nonAlcoholMode;

  return (
    <div
      className="doordrink-scope"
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
      <DoOrDrinkStyles />
      <ModeratorHeader view={view} />

      {view.phase === "intro" ? (
        <>
          <CardPanel view={view} />
          <GmControls view={view} dispatch={dispatch} />
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              background: PALETTE.cobaltSoft,
              border: `1px solid ${PALETTE.cobaltBorder}`,
              borderRadius: 14,
              padding: "9px 11px",
              fontSize: 12,
              fontWeight: 600,
              color: PALETTE.cobalt,
              lineHeight: 1.4,
            }}
          >
            <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Start when the table is ready. Solo Hot-Seat rotates evenly across every competing
              player; Table-Wide cards are answered secretly on every phone and auto-reveal when
              all connected players respond.
            </span>
          </div>
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "card_active" ? (
        <>
          <CardPanel view={view} />
          {view.config.turnSeconds > 0 ? (
            <ModCard>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <SectionTitle hint="Pause any time if the room needs a breather.">
                  Card Clock
                </SectionTitle>
                <span
                  className="doordrink-chip doordrink-tabular tabular-nums"
                  style={{
                    background: PALETTE.crimsonSoft,
                    color: PALETTE.crimsonDark,
                    border: `1px solid ${PALETTE.crimsonBorder}`,
                  }}
                >
                  <Clock size={13} />
                  {Math.ceil(turnTimer.remainingMs / 1000)}s left
                </span>
              </div>
              <CountdownDisplay
                remainingMs={turnTimer.remainingMs}
                totalMs={turnTimer.totalMs}
                paused={view.paused}
                size={52}
                accent={PALETTE.crimson}
              />
            </ModCard>
          ) : (
            <ModCard>
              <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.muted }}>
                <Clock size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                Untimed card — advance manually when the table finishes.
              </div>
            </ModCard>
          )}
          {view.card?.type === "solo" ? (
            <SoloControlPanel view={view} dispatch={dispatch} />
          ) : null}
          <GmControls view={view} dispatch={dispatch} />
          {view.card?.type !== "solo" ? <LockInStatusPanel view={view} /> : null}
          {view.reactions.length > 0 ? (
            <ModCard>
              <SectionTitle hint="Live crowd reactions from the table.">Crowd Reactions</SectionTitle>
              <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
            </ModCard>
          ) : null}
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "card_result" ? (
        <>
          <CardPanel view={view} />
          <GmControls view={view} dispatch={dispatch} />
          <OutcomePanel view={view} />
          {view.reactions.length > 0 ? (
            <ModCard>
              <SectionTitle>Crowd Reactions</SectionTitle>
              <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
            </ModCard>
          ) : null}
          <RosterPanel view={view} />
        </>
      ) : null}

      {view.phase === "final_podium" ? (
        <>
          <ModCard>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  background: PALETTE.crimson,
                  color: "#FFFFFF",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Trophy size={17} />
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
                  FINAL PODIUM
                </div>
                <div className="doordrink-display" style={{ fontSize: 24, fontWeight: 900 }}>
                  {view.podium?.winnerLabel ?? "Party Legend"}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: PALETTE.crimsonDark }}>
              {view.podium?.summary ?? "The table has spoken!"}
            </div>
            {view.podium && view.podium.highlights.length > 0 ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: 8,
                }}
              >
                {view.podium.highlights.map((highlight) => (
                  <div
                    key={highlight.label}
                    style={{
                      background: PALETTE.cardAlt,
                      border: `1px solid ${PALETTE.border}`,
                      borderRadius: 12,
                      padding: "8px 10px",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 900,
                        color: PALETTE.muted,
                        textTransform: "uppercase",
                        letterSpacing: "0.07em",
                      }}
                    >
                      {highlight.label}
                    </div>
                    <div className="doordrink-tabular tabular-nums" style={{ fontSize: 13, fontWeight: 800 }}>
                      {highlight.value}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </ModCard>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: 10,
            }}
          >
            <AwardCard
              title="Bravest at the Table"
              subtitle="Most dares completed."
              names={view.podium?.bravest?.names ?? []}
              countText={
                view.podium?.bravest
                  ? `${view.podium.bravest.count} ${
                      view.podium.bravest.count === 1 ? "dare" : "dares"
                    }`
                  : ""
              }
              icon={Flame}
              accent="crimson"
            />
            <AwardCard
              title={doOrDrinkShotChampionLabel(zero)}
              subtitle={zero ? "Most passes taken at the table." : "Most Shots Taken"}
              names={view.podium?.shotChampion?.names ?? []}
              countText={
                view.podium?.shotChampion
                  ? `${view.podium.shotChampion.count} ${doOrDrinkUnitLabel(
                      view.podium.shotChampion.count,
                      zero,
                    )}`
                  : ""
              }
              icon={zero ? Shield : Wine}
              accent="ochre"
            />
          </div>

          <StandingsBoard
            leaderboard={leaderboard}
            nonAlcoholMode={zero}
            emptyMessage="No scores recorded."
          />
        </>
      ) : null}
    </div>
  );
}
