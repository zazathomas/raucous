import type { GameStageProps } from "@raucous/game-sdk";
import {
  Check,
  Clock,
  Flame,
  Lock,
  Pause,
  Shield,
  Trophy,
  Users,
  Wine,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  DOORDRINK_TURN_TIMER_ID,
  doOrDrinkShotChampionLabel,
  doOrDrinkTakeLabel,
  doOrDrinkTookLabel,
  doOrDrinkUnitLabel,
} from "../shared/index.js";
import type {
  DoOrDrinkCardPublic,
  DoOrDrinkPlayerPublic,
  DoOrDrinkView,
} from "../shared/index.js";
import {
  AvatarBadge,
  AwardCard,
  CategoryChip,
  DoOrDrinkStyles,
  ReactionStrip,
  ShotPill,
  SpicePill,
  StandingsBoard,
  TableResultList,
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
  view: DoOrDrinkView;
  children: ReactNode;
}) {
  return (
    <div
      className="doordrink-scope doordrink-felt"
      style={{
        height: "100%",
        maxHeight: "100%",
        minHeight: 0,
        overflow: "hidden",
        width: "100%",
        padding: "clamp(6px, 0.9vw, 12px) clamp(14px, 2.2vw, 32px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(4px, 0.6vw, 8px)",
      }}
    >
      <DoOrDrinkStyles />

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
            className="doordrink-chip"
            style={{
              background: "rgba(201, 59, 82, 0.42)",
              color: "#FFD3DA",
              border: "1px solid rgba(232, 100, 122, 0.65)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "6px 14px",
            }}
          >
            {view.config.nonAlcoholMode ? <Shield size={15} /> : <Wine size={15} />}
            DO OR DRINK
          </span>
          <span
            className="doordrink-tabular tabular-nums"
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 18px)",
            }}
          >
            Round {Math.min(view.roundNumber, Math.max(view.totalRounds, 1))} of {view.totalRounds}
          </span>
          {view.config.nonAlcoholMode ? (
            <span
              className="doordrink-chip"
              style={{
                background: "rgba(87, 174, 142, 0.2)",
                color: "#9BE3C6",
                border: "1px solid rgba(87, 174, 142, 0.55)",
                fontSize: "clamp(13px, 1.1vw, 16px)",
              }}
            >
              <Shield size={13} />
              ZERO-ALCOHOL
            </span>
          ) : null}
        </div>

        {view.paused ? (
          <span
            className="doordrink-chip"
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
            {view.packTitles.join(" · ") || "Do or Drink Night"}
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
  card,
  nonAlcoholMode,
  size = "hero",
  spotlightName,
}: {
  card: DoOrDrinkCardPublic;
  nonAlcoholMode: boolean;
  size?: "hero" | "large" | "compact";
  spotlightName?: string | null;
}) {
  const fontSize =
    size === "hero"
      ? "clamp(30px, min(5.4vw, 7vh), 86px)"
      : size === "large"
        ? "clamp(22px, min(4.2vw, 5.8vh), 64px)"
        : "clamp(16px, 1.8vw, 28px)";
  return (
    <div
      style={{
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap:
          size === "compact"
            ? 6
            : size === "large"
              ? "clamp(6px, 1vh, 12px)"
              : "clamp(8px, 1.4vw, 18px)",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {card.type === "solo" && spotlightName ? (
          <span
            style={{
              fontSize: "clamp(11px, 1.2vw, 17px)",
              fontWeight: 900,
              letterSpacing: "0.16em",
              color: PALETTE.stageCrimson,
              minWidth: 0,
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
              textAlign: "center",
            }}
          >
            HOT SEAT · {spotlightName.toUpperCase()}
          </span>
        ) : null}
        <CategoryChip label={card.category} dark compact={size === "compact"} />
        <SpicePill spice={card.spice} dark compact={size === "compact"} />
        <ShotPill
          shots={card.shots}
          nonAlcoholMode={nonAlcoholMode}
          dark
          compact={size === "compact"}
        />
      </div>
      <div
        className="doordrink-display"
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
        {card.prompt}
      </div>
    </div>
  );
}

function StageAvatar({
  player,
  size,
  locked = false,
}: {
  player: DoOrDrinkPlayerPublic;
  size: number;
  locked?: boolean;
}) {
  return (
    <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
      <AvatarBadge
        color={player.avatarColor}
        icon={player.avatarIcon}
        size={size}
        ringColor={locked ? PALETTE.stageSage : "rgba(247, 241, 232, 0.2)"}
      />
      {locked ? (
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
  respondedIds,
  showResponded,
  size,
}: {
  players: DoOrDrinkPlayerPublic[];
  respondedIds?: string[];
  showResponded?: boolean;
  size?: number;
}) {
  const respondedSet = new Set(respondedIds ?? []);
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
            locked={showResponded ? respondedSet.has(player.id) : false}
          />
          <span
            style={{
              fontSize: "clamp(13px, 1.05vw, 16px)",
              fontWeight: 800,
              color: PALETTE.feltText,
              maxWidth: avatarSize + 30,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {player.nickname}
          </span>
        </div>
      ))}
    </div>
  );
}

function StageClock({
  timer,
  paused,
  label,
  compact = false,
}: {
  timer: GameTimerState;
  paused: boolean;
  label: string;
  compact?: boolean;
}) {
  const urgent = !paused && timer.active && timer.remainingMs <= 10000;
  const remainingSec = Math.max(0, Math.ceil(timer.remainingMs / 1000));
  const progress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <span
        style={{
          fontSize: "clamp(11px, 1.1vw, 16px)",
          fontWeight: 800,
          letterSpacing: "0.16em",
          color: PALETTE.feltMuted,
        }}
      >
        {paused ? "TIMER PAUSED" : label}
      </span>
      <span
        className={`doordrink-tabular tabular-nums ${
          urgent && !paused ? "doordrink-clock-urgent" : ""
        }`}
        style={{
          fontSize: compact ? "clamp(40px, 5.4vw, 82px)" : "clamp(54px, 8vw, 120px)",
          fontWeight: 900,
          lineHeight: 0.95,
          letterSpacing: "-0.03em",
          textTransform: "none",
          color: paused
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
          width: compact ? "clamp(130px, 14vw, 220px)" : "clamp(160px, 20vw, 300px)",
          height: compact ? 8 : 10,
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
  );
}

/* -------------------------------------------------------------------------- */
/* Phase views                                                                */
/* -------------------------------------------------------------------------- */

function StageIntro({ view }: { view: DoOrDrinkView }) {
  const zero = view.config.nonAlcoholMode;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(12px, 1.8vw, 24px)",
      }}
    >
      {view.card ? (
        <StagePrompt
          card={view.card}
          nonAlcoholMode={view.config.nonAlcoholMode}
          size="hero"
        />
      ) : (
        <div style={{ fontSize: 32, fontWeight: 800, color: PALETTE.feltText }}>
          Shuffling the card deck…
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
        Get ready — do the dare, tell the truth, or take the{" "}
        {zero ? "pass penalty" : "shot"}!
      </div>

      <StagePlayerRoster players={view.players} size={54} />
    </div>
  );
}

function StageCardActive({
  view,
  timer,
}: {
  view: DoOrDrinkView;
  timer: GameTimerState;
}) {
  const card = view.card;
  if (!card) return null;
  const zero = view.config.nonAlcoholMode;
  const spotlight =
    view.spotlightPlayerId !== null
      ? view.players.find((player) => player.id === view.spotlightPlayerId)
      : undefined;

  if (card.type === "solo") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "clamp(3px, 0.45vh, 6px)",
        }}
      >
        {spotlight ? (
          <div
            className="doordrink-crown-drop"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: "clamp(10px, 1.4vw, 18px)",
              maxWidth: "100%",
              minWidth: 0,
            }}
          >
            <AvatarBadge
              color={spotlight.avatarColor}
              icon={spotlight.avatarIcon}
              size={68}
              ringColor={PALETTE.stageCrimson}
            />
            <div style={{ minWidth: 0, maxWidth: "100%", textAlign: "center" }}>
              <div
                style={{
                  fontSize: "clamp(11px, 1.2vw, 17px)",
                  fontWeight: 900,
                  letterSpacing: "0.18em",
                  color: PALETTE.stageCrimson,
                }}
              >
                SOLO HOT-SEAT
              </div>
              <div
                className="doordrink-display"
                style={{
                  fontSize: "clamp(28px, 3.8vw, 54px)",
                  fontWeight: 900,
                  lineHeight: 1.02,
                  color: PALETTE.feltText,
                  maxWidth: "100%",
                  minWidth: 0,
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                }}
              >
                {spotlight.nickname}
              </div>
            </div>
          </div>
        ) : null}

        <StagePrompt
          card={card}
          nonAlcoholMode={zero}
          size="large"
          spotlightName={spotlight?.nickname ?? null}
        />

        <div
          className="doordrink-felt-card"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "clamp(14px, 2.2vw, 34px)",
            padding: "clamp(10px, 1.2vw, 18px) clamp(16px, 2.6vw, 38px)",
            flexWrap: "wrap",
            justifyContent: "center",
            width: "min(1080px, 92vw)",
          }}
        >
          {view.config.turnSeconds > 0 ? (
            <StageClock timer={timer} paused={view.paused} label="SECONDS TO ANSWER" compact />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: PALETTE.feltMuted,
                fontWeight: 800,
                fontSize: "clamp(14px, 1.5vw, 22px)",
              }}
            >
              <Clock size={18} />
              Untimed spotlight
            </div>
          )}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              alignItems: "center",
              textAlign: "center",
            }}
          >
            <span
              style={{
                fontSize: "clamp(13px, 1.5vw, 22px)",
                fontWeight: 800,
                color: PALETTE.feltText,
              }}
            >
              Do the dare or {doOrDrinkTakeLabel(card.shots, zero).toLowerCase()}!
            </span>
            <span
              className="doordrink-tabular tabular-nums"
              style={{
                fontSize: "clamp(12px, 1.2vw, 18px)",
                fontWeight: 700,
                color: PALETTE.feltMuted,
              }}
            >
              {card.shots >= 2 ? "Dare pays 150 pts" : "Dare pays 100 pts"} ·{" "}
              {doOrDrinkTakeLabel(card.shots, zero)} costs 0 pts
            </span>
          </div>
        </div>

        <div style={{ width: "min(1080px, 92vw)" }}>
          <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} dark compact />
        </div>

        <StagePlayerRoster players={view.players} size={38} />
      </div>
    );
  }

  const respondedSet = new Set(view.respondedIds);
  const waiting = Math.max(0, view.eligibleResponderCount - view.respondedCount);
  const progress =
    view.eligibleResponderCount > 0
      ? view.respondedCount / view.eligibleResponderCount
      : 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(10px, 1.5vh, 18px)",
      }}
    >
      <StagePrompt card={card} nonAlcoholMode={zero} size="large" />

      <div
        className="doordrink-felt-card"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "clamp(14px, 2.2vw, 32px)",
          padding: "clamp(10px, 1.4vw, 20px) clamp(16px, 2.6vw, 40px)",
          flexWrap: "wrap",
          justifyContent: "center",
          width: "min(1120px, 92vw)",
        }}
      >
        {view.config.turnSeconds > 0 ? (
          <StageClock timer={timer} paused={view.paused} label="SECONDS TO ANSWER" />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: PALETTE.feltMuted,
              fontWeight: 800,
              fontSize: "clamp(14px, 1.5vw, 22px)",
            }}
          >
            <Clock size={18} />
            Untimed table card
          </div>
        )}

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
              className="doordrink-tabular tabular-nums"
              style={{
                fontSize: "clamp(22px, 2.8vw, 42px)",
                fontWeight: 900,
                color: PALETTE.stageSage,
              }}
            >
              {view.respondedCount}/{view.eligibleResponderCount}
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
                width: `${Math.round(progress * 100)}%`,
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
              ? "Everyone is in — revealing the table!"
              : `Waiting on ${waiting} ${waiting === 1 ? "player" : "players"} — choices stay hidden!`}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
            {view.players
              .filter((player) => player.isCompeting)
              .map((player) => {
              const responded = respondedSet.has(player.id);
              return (
                <span
                  key={player.id}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 10px 3px 4px",
                    borderRadius: 999,
                    background: responded
                      ? "rgba(87, 174, 142, 0.2)"
                      : "rgba(255,255,255,0.07)",
                    border: `1px solid ${
                      responded ? "rgba(87, 174, 142, 0.6)" : "rgba(255,255,255,0.14)"
                    }`,
                    color: responded ? PALETTE.feltText : PALETTE.feltMuted,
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
                  {responded ? (
                    <Check size={13} color={PALETTE.stageSage} strokeWidth={3} />
                  ) : null}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ width: "min(1080px, 92vw)" }}>
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} dark />
      </div>

      <div
        style={{
          fontSize: "clamp(13px, 1.5vw, 22px)",
          fontWeight: 700,
          color: PALETTE.feltMuted,
          textAlign: "center",
        }}
      >
        Answer secretly on your phone: Safe for +50 pts or{" "}
        {doOrDrinkTakeLabel(card.shots, zero).toLowerCase()}.
      </div>
    </div>
  );
}

function StageCardResult({ view }: { view: DoOrDrinkView }) {
  const result = view.result;
  if (!result) return null;
  const zero = view.config.nonAlcoholMode;
  const spotlight =
    result.spotlightPlayerId !== null
      ? view.players.find((player) => player.id === result.spotlightPlayerId)
      : undefined;

  if (result.type === "solo") {
    const didIt = result.soloChoice === "did_it";
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "clamp(12px, 1.8vw, 24px)",
        }}
      >
        <StagePrompt card={result.card} nonAlcoholMode={zero} size="compact" />
        <div
          className="doordrink-felt-card doordrink-pop"
          style={{
            padding: "clamp(16px, 2.4vw, 34px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(8px, 1.4vw, 16px)",
            width: "min(1000px, 92vw)",
            borderColor: didIt ? PALETTE.stageSage : PALETTE.stageTerracotta,
            background: didIt
              ? `linear-gradient(160deg, rgba(87, 174, 142, 0.18), ${PALETTE.feltCard} 65%)`
              : `linear-gradient(160deg, rgba(223, 84, 53, 0.2), ${PALETTE.feltCard} 65%)`,
          }}
        >
          {spotlight ? (
            <AvatarBadge
              color={spotlight.avatarColor}
              icon={spotlight.avatarIcon}
              size={86}
              ringColor={didIt ? PALETTE.stageSage : PALETTE.stageTerracotta}
            />
          ) : null}
          <div
            style={{
              fontSize: "clamp(12px, 1.3vw, 18px)",
              fontWeight: 900,
              letterSpacing: "0.16em",
              color: PALETTE.feltMuted,
              maxWidth: "100%",
              minWidth: 0,
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {result.spotlightNickname ?? "HOT SEAT"}
          </div>
          <div
            className="doordrink-display doordrink-stamp"
            style={{
              fontSize: "clamp(40px, 6.4vw, 96px)",
              fontWeight: 900,
              lineHeight: 0.98,
              color: didIt ? PALETTE.stageSage : "#FFB29E",
              textAlign: "center",
            }}
          >
            {didIt ? "DID IT!" : doOrDrinkTookLabel(zero)}
          </div>
          <div
            className="doordrink-chip doordrink-tabular tabular-nums"
            style={{
              background: didIt ? PALETTE.stageSage : PALETTE.stageTerracotta,
              color: PALETTE.felt,
              fontWeight: 900,
              fontSize: "clamp(14px, 1.6vw, 24px)",
              padding: "8px 18px",
            }}
          >
            {didIt
              ? `+${result.pointsAwarded} PTS`
              : `${result.shotsTaken} ${doOrDrinkUnitLabel(result.shotsTaken, zero).toUpperCase()} · 0 PTS`}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {result.soloByGmOverride ? (
              <span
                className="doordrink-chip"
                style={{
                  background: "rgba(123, 159, 224, 0.2)",
                  color: "#C7DCFF",
                  border: "1px solid rgba(123, 159, 224, 0.55)",
                }}
              >
                GM Override
              </span>
            ) : null}
            {result.timedOut ? (
              <span
                className="doordrink-chip"
                style={{
                  background: "rgba(231, 180, 78, 0.2)",
                  color: "#F4D696",
                  border: "1px solid rgba(231, 180, 78, 0.55)",
                }}
              >
                <Clock size={12} />
                Time ran out
              </span>
            ) : null}
          </div>
        </div>
        <div style={{ width: "min(1080px, 92vw)" }}>
          <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} dark />
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "clamp(12px, 1.8vw, 22px)",
      }}
    >
      <StagePrompt card={result.card} nonAlcoholMode={zero} size="compact" />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 92vw), 1fr))",
          gap: "clamp(12px, 1.8vw, 24px)",
          width: "min(1340px, 96vw)",
          alignItems: "stretch",
        }}
      >
        <div
          className="doordrink-felt-card"
          style={{
            padding: "clamp(14px, 2vw, 26px)",
            display: "flex",
            flexDirection: "column",
            gap: "clamp(10px, 1.4vw, 18px)",
            borderColor:
              result.safeCount > 0 ? PALETTE.stageSage : PALETTE.stageTerracotta,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              className="doordrink-chip"
              style={{
                background: PALETTE.stageOchre,
                color: PALETTE.felt,
                letterSpacing: "0.12em",
                fontSize: "clamp(13px, 1.1vw, 16px)",
                padding: "6px 13px",
              }}
            >
              <Users size={14} strokeWidth={2.6} />
              THE TABLE HAS SPOKEN
            </span>
            {result.timedOut ? (
              <span
                className="doordrink-chip"
                style={{
                  background: "rgba(231, 180, 78, 0.2)",
                  color: "#F4D696",
                  border: "1px solid rgba(231, 180, 78, 0.55)",
                  fontSize: "clamp(13px, 1.1vw, 16px)",
                }}
              >
                <Clock size={13} />
                Clock ran out
              </span>
            ) : null}
          </div>

          <div
            className="doordrink-display"
            style={{
              fontSize: "clamp(26px, 3.4vw, 48px)",
              fontWeight: 900,
              lineHeight: 1.04,
              color: PALETTE.feltText,
            }}
          >
            {result.shotCount === 0 && result.safeCount > 0
              ? "Clean table — everybody played it safe!"
              : result.safeCount === 0 && result.shotCount > 0
                ? zero
                  ? "Everybody took a pass penalty!"
                  : "Everybody took the shot!"
                : `${result.safeCount} safe · ${result.shotCount} took the ${
                    zero ? "pass" : "shot"
                  }`}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span
              className="doordrink-chip doordrink-tabular tabular-nums"
              style={{
                background: "rgba(87, 174, 142, 0.2)",
                color: "#9BE3C6",
                border: "1px solid rgba(87, 174, 142, 0.55)",
                fontSize: "clamp(13px, 1.2vw, 17px)",
              }}
            >
              <Check size={13} strokeWidth={3} />
              Safe · {result.safeCount}
            </span>
            <span
              className="doordrink-chip doordrink-tabular tabular-nums"
              style={{
                background: "rgba(223, 84, 53, 0.22)",
                color: "#FFB8A6",
                border: "1px solid rgba(223, 84, 53, 0.55)",
                fontSize: "clamp(13px, 1.2vw, 17px)",
              }}
            >
              {zero ? <Shield size={13} /> : <Wine size={13} />}
              {zero ? "Passes" : "Shots"} · {result.shotCount}
            </span>
          </div>

          <div style={{ fontSize: "clamp(12px, 1.3vw, 18px)", fontWeight: 700, color: PALETTE.feltMuted }}>
            {result.pointsAwarded} pts handed out · {result.shotsTaken}{" "}
            {doOrDrinkUnitLabel(result.shotsTaken, zero)} counted
          </div>
        </div>

        <div
          className="doordrink-felt-card"
          style={{
            padding: "clamp(14px, 2vw, 24px)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            minHeight: 0,
          }}
        >
          <div style={{ fontSize: "clamp(12px, 1.3vw, 18px)", fontWeight: 900, letterSpacing: "0.12em", color: PALETTE.feltMuted }}>
            ANSWER BREAKDOWN
          </div>
          <div className="doordrink-scroll" style={{ overflowY: "auto", maxHeight: "52vh" }}>
            <TableResultList result={result} nonAlcoholMode={zero} dark compact />
          </div>
        </div>
      </div>

      <div style={{ width: "min(1080px, 92vw)" }}>
        <ReactionStrip reactions={view.reactions} nonAlcoholMode={zero} dark />
      </div>
    </div>
  );
}

function StagePodium({
  view,
  leaderboard,
}: {
  view: DoOrDrinkView;
  leaderboard: GameStageProps<DoOrDrinkView>["leaderboard"];
}) {
  const podium = view.podium;
  const zero = view.config.nonAlcoholMode;
  const bravest = podium?.bravest ?? null;
  const shotChampion = podium?.shotChampion ?? null;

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
      <div
        style={{
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
        }}
      >
        <span
          className="doordrink-chip"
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
          className="doordrink-display doordrink-crown-drop"
          style={{
            fontSize: "clamp(42px, 7vw, 110px)",
            fontWeight: 900,
            lineHeight: 0.98,
            letterSpacing: "-0.02em",
            color: PALETTE.feltText,
          }}
        >
          {podium?.winnerLabel ?? "Party Legend"}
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
          gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 92vw), 1fr))",
          gap: "clamp(12px, 1.8vw, 24px)",
          width: "100%",
          alignItems: "start",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "clamp(10px, 1.4vw, 16px)",
          }}
        >
          <AwardCard
            title="Bravest at the Table"
            subtitle="Most dares completed."
            names={bravest?.names ?? []}
            countText={
              bravest ? `${bravest.count} ${bravest.count === 1 ? "dare" : "dares"}` : ""
            }
            icon={Flame}
            dark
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
            dark
            accent="ochre"
          />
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
                    className="doordrink-tabular tabular-nums"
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
          className="doordrink-felt-card"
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
            nonAlcoholMode={zero}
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
}: GameStageProps<DoOrDrinkView>) {
  const turnTimer = useGameTimer(
    timers,
    serverNow,
    DOORDRINK_TURN_TIMER_ID,
    view.config.turnSeconds,
    view.paused,
  );

  let body: ReactNode;
  switch (view.phase) {
    case "intro":
      body = <StageIntro view={view} />;
      break;
    case "card_active":
      body = <StageCardActive view={view} timer={turnTimer} />;
      break;
    case "card_result":
      body = <StageCardResult view={view} />;
      break;
    case "final_podium":
      body = <StagePodium view={view} leaderboard={leaderboard} />;
      break;
    default:
      body = null;
  }

  return <StageShell view={view}>{body}</StageShell>;
}
