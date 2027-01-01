import type { LeaderboardSnapshot } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  GlassWater,
  Lock,
  Megaphone,
  Shield,
  Trophy,
  Users,
  Wine,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import {
  DOORDRINK_SOLO_DARE_POINTS,
  DOORDRINK_SOLO_MULTI_SHOT_POINTS,
  DOORDRINK_TABLE_SAFE_POINTS,
  DOORDRINK_TURN_TIMER_ID,
  doOrDrinkPodiumSelfLabel,
  doOrDrinkShotChampionLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTookLabel,
  doOrDrinkUnitLabel,
} from "../shared/index.js";
import type {
  DoOrDrinkAction,
  DoOrDrinkCardPublic,
  DoOrDrinkPlayerPublic,
  DoOrDrinkRoundResultPublic,
  DoOrDrinkTableChoice,
  DoOrDrinkView,
} from "../shared/index.js";
import {
  AvatarBadge,
  AwardCard,
  CardBlock,
  DoOrDrinkStyles,
  GmControls,
  ReactionButtons,
  ReactionStrip,
  SectionTitle,
  ShareHighlightPills,
  StandingsBoard,
  TableResultList,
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
      className="doordrink-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 8,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minHeight: 320,
      }}
    >
      <DoOrDrinkStyles />
      {children}
    </div>
  );
}

function PlayerCard({
  children,
  style,
  className,
}: {
  children: ReactNode;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div
      className={`doordrink-card ${className ?? ""}`}
      style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6, ...style }}
    >
      {children}
    </div>
  );
}

function PhaseChip({ view }: { view: DoOrDrinkView }) {
  const config: Record<
    DoOrDrinkView["phase"],
    { label: string; bg: string; fg: string; border: string }
  > = {
    intro: {
      label: "Get ready",
      bg: PALETTE.cobaltSoft,
      fg: PALETTE.cobalt,
      border: PALETTE.cobaltBorder,
    },
    card_active: {
      label: "Card live",
      bg: PALETTE.crimsonSoft,
      fg: PALETTE.crimsonDark,
      border: PALETTE.crimsonBorder,
    },
    card_result: {
      label: "Result",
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
      className="doordrink-chip"
      style={{ background: entry.bg, color: entry.fg, border: `1px solid ${entry.border}` }}
    >
      {entry.label}
    </span>
  );
}

function TopBar({ view }: { view: DoOrDrinkView }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span
        className="doordrink-chip"
        style={{
          background: PALETTE.crimson,
          color: "#FFFFFF",
          letterSpacing: "0.08em",
        }}
      >
        {view.config.nonAlcoholMode ? (
          <Shield size={13} strokeWidth={2.5} />
        ) : (
          <GlassWater size={13} strokeWidth={2.5} />
        )}
        DO OR DRINK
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
      <PhaseChip view={view} />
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

function TurnClock({
  timer,
  paused,
  label,
}: {
  timer: GameTimerState;
  paused: boolean;
  label: string;
}) {
  const urgent = !paused && timer.active && timer.remainingMs <= 10000;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "7px 10px",
        borderRadius: 14,
        background: PALETTE.cardAlt,
        border: `1px solid ${PALETTE.border}`,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", color: PALETTE.muted }}>
          {paused ? "TIMER PAUSED" : label}
        </div>
        <div
          className="doordrink-tabular tabular-nums"
          style={{
            fontSize: 26,
            fontWeight: 900,
            lineHeight: 1.05,
            color: paused
              ? PALETTE.muted
              : urgent
                ? PALETTE.terracotta
                : PALETTE.espresso,
          }}
        >
          {formatSeconds(timer.remainingMs)}s
        </div>
      </div>
      <div
        style={{
          flex: 1.4,
          height: 10,
          borderRadius: 999,
          background: "rgba(30, 24, 20, 0.09)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${
              timer.totalMs > 0
                ? Math.round(Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) * 100)
                : 0
            }%`,
            height: "100%",
            borderRadius: 999,
            background: urgent ? PALETTE.terracotta : PALETTE.crimson,
            transition: "width 0.12s linear",
          }}
        />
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
  view: DoOrDrinkView;
  dispatch: (action: DoOrDrinkAction) => void;
}) {
  const zero = view.config.nonAlcoholMode;
  return (
    <>
      <PlayerCard>
        {view.card ? (
          <CardBlock
            card={view.card}
            nonAlcoholMode={zero}
            eyebrow="FIRST CARD INCOMING"
          />
        ) : (
          <div style={{ fontWeight: 700 }}>Shuffling the card deck…</div>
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
                className="doordrink-dot-pulse"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: PALETTE.crimson,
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
          Waiting for the host to start the game…
        </div>
      )}

      <PlayerCard>
        <SectionTitle
          hint={
            zero
              ? "One deck, two card styles, zero mercy. All penalties are counted in pass penalties — zero alcohol."
              : "One deck, two card styles, zero mercy. All penalties are counted in shots."
          }
        >
          How It Works
        </SectionTitle>
        {[
          {
            icon: Megaphone,
            text: "Solo Hot-Seat puts one player on the spot to do the dare or take the penalty.",
          },
          {
            icon: CheckCircle2,
            text: `Do the dare for +${DOORDRINK_SOLO_DARE_POINTS} pts (+${DOORDRINK_SOLO_MULTI_SHOT_POINTS} on ${zero ? "2+ penalty cards" : "2+ shot cards"}).`,
          },
          {
            icon: Users,
            text: `Table-Wide: everyone answers secretly — Safe is +${DOORDRINK_TABLE_SAFE_POINTS} pts, or ${doOrDrinkTakeLabel(1, zero).toLowerCase()}.`,
          },
          {
            icon: Flame,
            text: "React live during the card and vote for the Bravest at the Table at the podium.",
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
                  background: PALETTE.crimsonSoft,
                  color: PALETTE.crimsonDark,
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
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Card active                                                                */
/* -------------------------------------------------------------------------- */

function SoloActivePhase({
  view,
  card,
  dispatch,
  timer,
}: {
  view: DoOrDrinkView;
  card: DoOrDrinkCardPublic;
  dispatch: (action: DoOrDrinkAction) => void;
  timer: GameTimerState;
}) {
  const zero = view.config.nonAlcoholMode;
  const spotlight: DoOrDrinkPlayerPublic | undefined = view.spotlightPlayerId
    ? view.players.find((player) => player.id === view.spotlightPlayerId)
    : undefined;
  const darePoints =
    card.shots >= 2 ? DOORDRINK_SOLO_MULTI_SHOT_POINTS : DOORDRINK_SOLO_DARE_POINTS;

  return (
    <>
      <PlayerCard>
        <CardBlock
          card={card}
          nonAlcoholMode={zero}
          spotlightName={spotlight?.nickname ?? null}
        />
        {view.config.turnSeconds > 0 ? (
          <TurnClock timer={timer} paused={view.paused} label="TIME TO ANSWER" />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <Clock size={15} />
            Untimed card — resolve whenever the table is ready.
          </div>
        )}
      </PlayerCard>

      {view.isSpotlight ? (
        <PlayerCard
          style={{
            background: `linear-gradient(135deg, ${PALETTE.crimsonSoft}, ${PALETTE.card})`,
            border: `2px solid ${PALETTE.crimson}`,
            boxShadow: "0 4px 0 rgba(201, 59, 82, 0.28)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {spotlight ? (
              <AvatarBadge
                color={spotlight.avatarColor}
                icon={spotlight.avatarIcon}
                size={46}
                ringColor={PALETTE.crimson}
              />
            ) : null}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 900,
                  letterSpacing: "0.12em",
                  color: PALETTE.crimsonDark,
                }}
              >
                YOU&apos;RE IN THE HOT SEAT
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.ink }}>
                Do the dare — or {doOrDrinkTakeLabel(card.shots, zero).toLowerCase()}!
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button
              type="button"
              className="doordrink-btn doordrink-btn-sage doordrink-pop"
              onClick={() => dispatch({ type: "resolve_solo", choice: "did_it" })}
              disabled={view.paused}
              style={{
                padding: "11px 10px",
                fontSize: 14,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 3,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={17} />
                I Did It!
              </span>
              <span className="doordrink-tabular tabular-nums" style={{ fontSize: 11, opacity: 0.9 }}>
                +{darePoints} pts
              </span>
            </button>
            <button
              type="button"
              className="doordrink-btn doordrink-btn-danger doordrink-pop"
              onClick={() => dispatch({ type: "resolve_solo", choice: "shot" })}
              disabled={view.paused}
              style={{
                padding: "11px 10px",
                fontSize: 14,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 3,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                {zero ? <Shield size={17} /> : <GlassWater size={17} />}
                {doOrDrinkTakeLabel(card.shots, zero)}
              </span>
              <span className="doordrink-tabular tabular-nums" style={{ fontSize: 11, opacity: 0.9 }}>
                0 pts
              </span>
            </button>
          </div>
        </PlayerCard>
      ) : (
        <PlayerCard>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {spotlight ? (
              <AvatarBadge
                color={spotlight.avatarColor}
                icon={spotlight.avatarIcon}
                size={44}
                ringColor={PALETTE.crimson}
              />
            ) : null}
            <div style={{ flex: 1, minWidth: 0, maxWidth: "100%" }}>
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
              <div style={{ fontSize: 15, fontWeight: 800, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {spotlight
                  ? `Waiting on ${spotlight.nickname} to do the dare or take ${view.config.nonAlcoholMode ? "the penalty" : "the shot"}…`
                  : "Waiting for a player to take the hot seat…"}
              </div>
            </div>
          </div>
          {view.canActAsGm ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 900,
                  letterSpacing: "0.08em",
                  color: PALETTE.muted,
                }}
              >
                GM OVERRIDE
              </span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  className="doordrink-btn doordrink-btn-sage"
                  onClick={() => dispatch({ type: "resolve_solo", choice: "did_it" })}
                  disabled={view.paused}
                  style={{ padding: "10px 10px", fontSize: 13 }}
                >
                  Mark Did It (+{darePoints})
                </button>
                <button
                  type="button"
                  className="doordrink-btn doordrink-btn-danger"
                  onClick={() => dispatch({ type: "resolve_solo", choice: "shot" })}
                  disabled={view.paused}
                  style={{ padding: "10px 10px", fontSize: 13 }}
                >
                  {doOrDrinkTakeLabel(card.shots, zero)}
                </button>
              </div>
            </div>
          ) : null}
        </PlayerCard>
      )}

      <GmControls view={view} dispatch={dispatch} />

      <PlayerCard>
        <ReactionButtons view={view} dispatch={dispatch} />
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
      </PlayerCard>
    </>
  );
}

function TableActivePhase({
  view,
  card,
  dispatch,
  timer,
}: {
  view: DoOrDrinkView;
  card: DoOrDrinkCardPublic;
  dispatch: (action: DoOrDrinkAction) => void;
  timer: GameTimerState;
}) {
  const zero = view.config.nonAlcoholMode;
  const myChoice = view.myTableChoice;
  const waitingOn = Math.max(0, view.eligibleResponderCount - view.respondedCount);
  const progress =
    view.eligibleResponderCount > 0
      ? view.respondedCount / view.eligibleResponderCount
      : 0;
  const respondedSet = new Set(view.respondedIds);

  const choose = (choice: DoOrDrinkTableChoice) => {
    dispatch({ type: "respond_table", choice });
  };

  return (
    <>
      <PlayerCard>
        <CardBlock card={card} nonAlcoholMode={zero} />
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
          <Lock size={15} />
          Everyone answers at once. Your pick stays hidden until the reveal — no copying!
        </div>
        {view.config.turnSeconds > 0 ? (
          <TurnClock timer={timer} paused={view.paused} label="TIME TO ANSWER" />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <Clock size={15} />
            Untimed card — the host reveals once everyone has answered.
          </div>
        )}
      </PlayerCard>

      {view.isCompeting ? (
        <PlayerCard>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <button
              type="button"
              className={`doordrink-btn ${
                myChoice === "safe" ? "doordrink-btn-sage" : "doordrink-btn-ghost"
              }`}
              onClick={() => choose("safe")}
              disabled={view.paused}
              aria-pressed={myChoice === "safe"}
              style={{
                padding: "14px 12px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14 }}>
                <CheckCircle2 size={17} />
                Safe
              </span>
              <span className="doordrink-tabular tabular-nums" style={{ fontSize: 11, opacity: 0.9 }}>
                +{DOORDRINK_TABLE_SAFE_POINTS} pts
              </span>
            </button>
            <button
              type="button"
              className={`doordrink-btn ${
                myChoice === "shot" ? "doordrink-btn-danger" : "doordrink-btn-ghost"
              }`}
              onClick={() => choose("shot")}
              disabled={view.paused}
              aria-pressed={myChoice === "shot"}
              style={{
                padding: "14px 12px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14 }}>
                {zero ? <Shield size={17} /> : <GlassWater size={17} />}
                {doOrDrinkTakeLabel(card.shots, zero)}
              </span>
              <span className="doordrink-tabular tabular-nums" style={{ fontSize: 11, opacity: 0.9 }}>
                0 pts
              </span>
            </button>
          </div>
          {myChoice ? (
            <div
              className="doordrink-pop"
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
              <Lock size={15} />
              Locked in:{" "}
              {myChoice === "safe"
                ? `Safe (+${DOORDRINK_TABLE_SAFE_POINTS} pts)`
                : doOrDrinkTakeLabel(card.shots, zero)}
              . Still secret — tap the other option to switch.
            </div>
          ) : (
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
              Pick one below — nobody sees your answer until the result.
            </div>
          )}
        </PlayerCard>
      ) : (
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
          You&apos;re spectating this card — watch the table lock in.
        </div>
      )}

      <GmControls view={view} dispatch={dispatch} />

      <PlayerCard>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 12,
            fontWeight: 800,
            color: PALETTE.espresso,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Lock size={13} color={PALETTE.sage} />
            Answers locked in
          </span>
          <span className="doordrink-tabular tabular-nums">
            {view.respondedCount}/{view.eligibleResponderCount}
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
            : `Waiting on ${waitingOn} ${waitingOn === 1 ? "player" : "players"} · choices stay secret`}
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
      </PlayerCard>

      <PlayerCard>
        <ReactionButtons view={view} dispatch={dispatch} />
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Card result                                                                */
/* -------------------------------------------------------------------------- */

function SoloResultPhase({
  view,
  result,
  dispatch,
}: {
  view: DoOrDrinkView;
  result: DoOrDrinkRoundResultPublic;
  dispatch: (action: DoOrDrinkAction) => void;
}) {
  const zero = view.config.nonAlcoholMode;
  const spotlight: DoOrDrinkPlayerPublic | undefined = result.spotlightPlayerId
    ? view.players.find((player) => player.id === result.spotlightPlayerId)
    : undefined;
  const didIt = result.soloChoice === "did_it";

  return (
    <>
      <PlayerCard>
        <CardBlock card={result.card} nonAlcoholMode={zero} eyebrow="ROUND RESULT" large={false} />
      </PlayerCard>

      <PlayerCard
        className="doordrink-pop"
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
              size={50}
              ringColor={didIt ? PALETTE.sage : PALETTE.terracotta}
            />
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 900,
                letterSpacing: "0.12em",
                color: didIt ? PALETTE.sage : "#A63A1F",
                minWidth: 0,
                maxWidth: "100%",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {result.spotlightNickname ?? "Hot Seat"}
            </div>
            <div
              className="doordrink-display doordrink-stamp"
              style={{
                fontSize: 28,
                fontWeight: 900,
                lineHeight: 1.05,
                color: PALETTE.ink,
              }}
            >
              {didIt ? "DID IT!" : doOrDrinkTookLabel(zero)}
            </div>
          </div>
          <span
            className="doordrink-chip doordrink-tabular tabular-nums"
            style={{
              background: didIt ? PALETTE.sage : PALETTE.terracotta,
              color: "#FFFFFF",
              fontWeight: 900,
              fontSize: 13,
            }}
          >
            {didIt ? `+${result.pointsAwarded} pts` : "0 pts"}
          </span>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {didIt ? (
            <span
              className="doordrink-chip doordrink-tabular tabular-nums"
              style={{
                background: PALETTE.card,
                color: PALETTE.sage,
                border: `1px solid ${PALETTE.sageBorder}`,
              }}
            >
              <Flame size={12} />
              Dare completed
            </span>
          ) : (
            <span
              className="doordrink-chip doordrink-tabular tabular-nums"
              style={{
                background: PALETTE.card,
                color: "#A63A1F",
                border: `1px solid ${PALETTE.terracottaBorder}`,
              }}
            >
              {zero ? <Shield size={12} /> : <GlassWater size={12} />}
              {result.shotsTaken} {doOrDrinkUnitLabel(result.shotsTaken, zero)} ·{" "}
              {doOrDrinkTakeLabel(result.card.shots, zero)}
            </span>
          )}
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
              Time ran out
            </span>
          ) : null}
        </div>

        {result.iAmSpotlight ? (
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: didIt ? PALETTE.sage : "#A63A1F",
            }}
          >
            {didIt
              ? `You banked +${result.pointsAwarded} pts for the dare!`
              : `You took ${result.shotsTaken} ${
                  zero ? (result.shotsTaken === 1 ? "pass" : "passes") : result.shotsTaken === 1 ? "shot" : "shots"
                }.`}
          </div>
        ) : null}
      </PlayerCard>

      <GmControls view={view} dispatch={dispatch} />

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
            ? "Waiting for the host to serve the next card…"
            : "Waiting for the host to crown the final podium…"}
        </div>
      ) : null}

      <PlayerCard>
        <ReactionButtons view={view} dispatch={dispatch} />
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
      </PlayerCard>
    </>
  );
}

function TableResultPhase({
  view,
  result,
  dispatch,
}: {
  view: DoOrDrinkView;
  result: DoOrDrinkRoundResultPublic;
  dispatch: (action: DoOrDrinkAction) => void;
}) {
  const zero = view.config.nonAlcoholMode;
  return (
    <>
      <PlayerCard>
        <CardBlock card={result.card} nonAlcoholMode={zero} eyebrow="ROUND RESULT" large={false} />
      </PlayerCard>

      <PlayerCard
        className="doordrink-pop"
        style={{
          border: `1.5px solid ${
            result.safeCount > 0 ? PALETTE.sageBorder : PALETTE.terracottaBorder
          }`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: "0.14em",
              color: PALETTE.crimsonDark,
            }}
          >
            THE TABLE HAS SPOKEN
          </span>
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
        {view.isCompeting && result.myChoice !== null ? (
          <div
            className="doordrink-tabular tabular-nums"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              background:
                result.myPointsAwarded > 0 ? PALETTE.sageSoft : PALETTE.cardAlt,
              border: `1px solid ${
                result.myPointsAwarded > 0 ? PALETTE.sageBorder : PALETTE.border
              }`,
              borderRadius: 14,
              padding: "9px 11px",
              fontSize: 12,
              fontWeight: 800,
              color: result.myPointsAwarded > 0 ? PALETTE.sage : PALETTE.espresso,
            }}
          >
            {result.myPointsAwarded > 0 ? (
              <>
                <CheckCircle2 size={15} />
                You played it safe: +{result.myPointsAwarded} pts!
              </>
            ) : (
              <>
                {zero ? <Shield size={15} /> : <Wine size={15} />}
                You {zero ? "took a pass" : "took the shot"} — 0 pts this card.
              </>
            )}
          </div>
        ) : null}
      </PlayerCard>

      <GmControls view={view} dispatch={dispatch} />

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
            ? "Waiting for the host to serve the next card…"
            : "Waiting for the host to crown the final podium…"}
        </div>
      ) : null}

      <PlayerCard>
        <ReactionButtons view={view} dispatch={dispatch} />
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} />
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Final podium                                                               */
/* -------------------------------------------------------------------------- */

function buildFallbackLeaderboard(view: DoOrDrinkView): LeaderboardSnapshot {
  const sorted = [...view.players].sort((a, b) => b.score - a.score);
  let lastScore: number | undefined;
  let lastRank = 0;
  return {
    title: "Do or Drink Standings",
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
        meta: {
          daresCompleted: player.daresCompleted,
          shotsTaken: player.shotsTaken,
        },
      };
    }),
  };
}

function PodiumPhase({
  view,
  selfId,
  leaderboard,
}: {
  view: DoOrDrinkView;
  selfId: string | null;
  leaderboard: LeaderboardSnapshot | null;
}) {
  const podium = view.podium;
  const zero = view.config.nonAlcoholMode;
  const board = leaderboard ?? buildFallbackLeaderboard(view);
  const myEntry = selfId ? board.entries.find((entry) => entry.id === selfId) : undefined;
  const bravest = podium?.bravest ?? null;
  const shotChampion = podium?.shotChampion ?? null;
  const allZero =
    view.players.length > 0 && view.players.every((player) => player.score <= 0);

  return (
    <>
      <PlayerCard
        style={{
          background: PALETTE.crimsonSoft,
          border: `1.5px solid ${PALETTE.crimsonBorder}`,
          textAlign: "center",
          alignItems: "center",
        }}
      >
        <span
          className="doordrink-chip"
          style={{
            background: PALETTE.crimson,
            color: "#FFFFFF",
            letterSpacing: "0.12em",
          }}
        >
          <Trophy size={14} strokeWidth={2.5} />
          FINAL PODIUM
        </span>
        <div
          className="doordrink-display doordrink-crown-drop"
          style={{
            fontSize: 34,
            fontWeight: 900,
            lineHeight: 1.05,
            color: PALETTE.ink,
          }}
        >
          {podium?.winnerLabel ?? "Party Legend"}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.crimsonDark, maxWidth: 420 }}>
          {podium?.summary ?? "The table has spoken!"}
        </div>
        {myEntry ? (
          <span
            className="doordrink-chip doordrink-tabular tabular-nums"
            style={{
              background: PALETTE.card,
              color: PALETTE.espresso,
              border: `1px solid ${PALETTE.crimsonBorder}`,
            }}
          >
            {doOrDrinkPodiumSelfLabel(myEntry, allZero)}
          </span>
        ) : null}
      </PlayerCard>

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
          names={bravest?.names ?? []}
          countText={
            bravest
              ? `${bravest.count} ${bravest.count === 1 ? "dare" : "dares"}`
              : ""
          }
          icon={Flame}
          accent="crimson"
        />
        <AwardCard
          title={doOrDrinkShotChampionLabel(zero)}
          subtitle={zero ? "Most passes taken at the table." : "Most Shots Taken"}
          names={shotChampion?.names ?? []}
          countText={
            shotChampion
              ? `${shotChampion.count} ${doOrDrinkUnitLabel(shotChampion.count, zero)}`
              : ""
          }
          icon={zero ? Shield : Wine}
          accent="ochre"
        />
      </div>

      {podium && podium.highlights.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 8,
          }}
        >
          {podium.highlights.map((highlight) => (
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
                className="doordrink-tabular tabular-nums"
                style={{ fontSize: 15, fontWeight: 800, color: PALETTE.espresso }}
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
          nonAlcoholMode={zero}
          emptyMessage="No scores were recorded this game."
        />
      </div>
    </>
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
}: GameViewProps<DoOrDrinkView, DoOrDrinkAction>) {
  const turnTimer = useGameTimer(
    timers,
    serverNow,
    DOORDRINK_TURN_TIMER_ID,
    view.config.turnSeconds,
    view.paused,
  );
  const selfId = self.kind === "participant" ? self.participantId : null;

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <IntroPhase view={view} dispatch={dispatch} />;
      break;
    case "card_active":
      if (view.card?.type === "solo") {
        body = (
          <SoloActivePhase
            view={view}
            card={view.card}
            dispatch={dispatch}
            timer={turnTimer}
          />
        );
      } else if (view.card) {
        body = (
          <TableActivePhase
            view={view}
            card={view.card}
            dispatch={dispatch}
            timer={turnTimer}
          />
        );
      } else {
        body = null;
      }
      break;
    case "card_result":
      if (view.result?.type === "solo") {
        body = <SoloResultPhase view={view} result={view.result} dispatch={dispatch} />;
      } else if (view.result) {
        body = <TableResultPhase view={view} result={view.result} dispatch={dispatch} />;
      } else {
        body = null;
      }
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
