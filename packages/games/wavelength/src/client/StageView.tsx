import { getAvatarColor } from "@raucous/shared";
import type { GameStageProps } from "@raucous/game-sdk";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Gauge,
  Lock,
  Megaphone,
  Radio,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import type { ReactNode } from "react";

import type {
  WavelengthRoundResult,
  WavelengthTier,
  WavelengthView,
} from "../shared/index.js";
import { wavelengthSideLabel } from "../shared/index.js";
import { DialSvg } from "./DialSvg.js";
import type { DialSvgPin } from "./DialSvg.js";
import {
  AvatarBadge,
  CountdownPill,
  StandingsBoard,
  TIER_META,
  WavelengthStyles,
  useWavelengthTimer,
} from "./primitives.js";
import { FONT_DISPLAY, PALETTE } from "./theme.js";

function phaseDuration(view: WavelengthView): number {
  if (view.phase === "clue") return view.config.clueTimeSec;
  if (view.phase === "guess") return view.config.guessTimeSec;
  if (view.phase === "bet") return view.config.betTimeSec;
  return 0;
}

function StageShell({ view, children }: { view: WavelengthView; children: ReactNode }) {
  const spectrum = view.spectrum ?? view.roundResult?.spectrum ?? null;
  const packLabel = spectrum?.category
    ? `${spectrum.category}${
        view.packTitles.length > 1 ? ` · +${view.packTitles.length - 1} packs` : ""
      }`
    : view.packTitles.length > 1
      ? `${view.packTitles[0]} · +${view.packTitles.length - 1} packs`
      : (view.packTitles[0] ?? null);
  return (
    <div
      className="wl-scope wl-felt"
      style={{
        height: "100%",
        maxHeight: "100%",
        minHeight: 0,
        width: "100%",
        padding: "clamp(6px, 0.9vw, 12px) clamp(14px, 2vw, 26px)",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(5px, 0.8vw, 10px)",
      }}
    >
      <WavelengthStyles />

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
            className="wl-chip"
            style={{
              background: "rgba(224, 90, 71, 0.24)",
              color: "#FFC4B3",
              border: "1px solid rgba(224, 90, 71, 0.5)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 17px)",
              padding: "6px 16px",
            }}
          >
            <Gauge size={16} /> ON THE DIAL
          </span>
          <span
            className="wl-tabular"
            style={{
              color: PALETTE.feltMuted,
              fontWeight: 700,
              fontSize: "clamp(12px, 1.3vw, 20px)",
            }}
          >
            Round {view.roundNumber} of {view.totalRounds}
            {view.mode === "teams" && view.activeTeamName
              ? ` · ${view.activeTeamName}`
              : ""}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {packLabel ? (
            <span
              className="wl-chip"
              style={{
                background: "rgba(255,255,255,0.07)",
                color: PALETTE.feltMuted,
                border: `1px solid ${PALETTE.feltBorder}`,
                fontSize: "clamp(13px, 1.1vw, 16px)",
                padding: "5px 12px",
                maxWidth: 520,
                overflow: "hidden",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  display: "block",
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {packLabel}
              </span>
            </span>
          ) : null}
          <span
            className="wl-chip"
            style={{
              background: "rgba(255,255,255,0.07)",
              color: PALETTE.feltText,
              border: `1px solid ${PALETTE.feltBorder}`,
              fontSize: "clamp(13px, 1.1vw, 16px)",
              padding: "5px 12px",
            }}
          >
            {view.config.mode === "teams" ? "TEAM SHOWDOWN" : "SOLO PSYCHICS"}
          </span>
        </div>
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "clamp(8px, 1vw, 14px)",
          minHeight: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function StageTeamStrip({ view }: { view: WavelengthView }) {
  if (view.teams.length === 0) return null;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${Math.min(view.teams.length, 4)}, minmax(0, 1fr))`,
        gap: "clamp(6px, 1vw, 14px)",
      }}
    >
      {view.teams.map((team) => {
        const active = team.id === view.activeTeamId;
        return (
          <div
            key={team.id}
            className="wl-felt-card"
            style={{
              padding: "clamp(6px, 0.8vw, 10px) clamp(8px, 1vw, 12px)",
              borderTop: `5px solid ${team.hex}`,
              outline: active ? `2px solid ${team.hex}` : undefined,
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              gap: 8,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: "clamp(12px, 1vw, 15px)",
                fontWeight: 800,
                color: active ? PALETTE.feltText : PALETTE.feltMuted,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {team.name}
              {active ? " · ON DIAL" : ""}
            </span>
            <span
              className="wl-tabular"
              style={{
                fontSize: "clamp(16px, 2vw, 26px)",
                fontWeight: 900,
                color: PALETTE.feltText,
                lineHeight: 1,
                whiteSpace: "nowrap",
              }}
            >
              {team.score}
              {team.lastRoundDelta !== 0 ? (
                <span
                  style={{
                    fontSize: "clamp(12px, 1vw, 14px)",
                    fontWeight: 800,
                    marginLeft: 6,
                    color: team.lastRoundDelta > 0 ? "#8FE0C0" : "#FFAD95",
                  }}
                >
                  {team.lastRoundDelta > 0 ? `+${team.lastRoundDelta}` : team.lastRoundDelta}
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function StageMarquee({ clue }: { clue: string | null }) {
  if (!clue) return null;
  return (
    <div
      className="wl-pop"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "clamp(8px, 1.2vw, 14px)",
        background: "rgba(217, 155, 38, 0.16)",
        border: "1.5px solid rgba(231, 180, 78, 0.5)",
        borderRadius: "clamp(16px, 2vw, 24px)",
        padding: "clamp(8px, 1vw, 14px) clamp(14px, 1.8vw, 24px)",
        textAlign: "center",
      }}
    >
      <Megaphone size={26} color="#F4D696" style={{ flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: "clamp(13px, 1.05vw, 15px)",
            fontWeight: 900,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: PALETTE.feltMuted,
          }}
        >
          Psychic&apos;s Clue
        </div>
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(24px, 3.6vw, 52px)",
            fontWeight: 900,
            lineHeight: 1.05,
            color: "#F4D696",
            wordBreak: "break-word",
          }}
        >
          “{clue}”
        </div>
      </div>
    </div>
  );
}

function StageLockRoster({ view }: { view: WavelengthView }) {
  if (view.guessers.length === 0) return null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "clamp(8px, 1.2vw, 16px)",
        flexWrap: "wrap",
      }}
    >
      {view.guessers.map((g) => (
        <div
          key={g.participantId}
          className="wl-chip"
          style={{
            background: g.locked ? "rgba(45, 122, 94, 0.3)" : "rgba(255,255,255,0.07)",
            color: g.locked ? "#9BE8CB" : PALETTE.feltMuted,
            border: `1px solid ${g.locked ? "rgba(87, 174, 142, 0.55)" : PALETTE.feltBorder}`,
            fontSize: "clamp(14px, 1.25vw, 19px)",
            padding: "5px 13px 5px 6px",
            gap: 7,
          }}
        >
          <AvatarBadge color={g.avatarColor} icon={g.avatarIcon} size={24} />
          {g.nickname}
          {g.locked ? <CheckCircle2 size={15} /> : <Clock size={15} />}
        </div>
      ))}
    </div>
  );
}

function pinsFromResult(result: WavelengthRoundResult | null): DialSvgPin[] {
  if (!result) return [];
  return result.guesses.map((g) => ({
    id: g.participantId,
    position: g.position,
    color: getAvatarColor(g.avatarColor).hex,
    label: g.nickname,
  }));
}

const STAGE_TIER_TEXT: Record<WavelengthTier, { fg: string; glow: string }> = {
  bullseye: { fg: "#FF8E78", glow: "rgba(255, 122, 99, 0.65)" },
  close: { fg: "#F4D696", glow: "rgba(231, 180, 78, 0.55)" },
  near: { fg: "#9BE8CB", glow: "rgba(87, 174, 142, 0.5)" },
  miss: { fg: PALETTE.feltMuted, glow: "rgba(255,255,255,0.15)" },
};

export function StageView({
  view,
  timers,
  leaderboard,
  serverNow,
}: GameStageProps<WavelengthView>) {
  const phaseActive =
    view.phase === "clue" || view.phase === "guess" || view.phase === "bet";
  const timer = useWavelengthTimer(timers, serverNow, phaseDuration(view), phaseActive);
  const spectrum = view.spectrum;
  const result = view.roundResult;
  const revealSpectrum = result?.spectrum ?? spectrum;
  const isTeamShared = view.mode === "teams" && !view.fallbackGuess;
  const accent = view.activeTeamColor ?? PALETTE.stageAccent;

  let body: ReactNode;

  if (view.phase === "clue") {
    body = (
      <>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "clamp(6px, 0.9vw, 10px)",
          }}
        >
          <span
            className="wl-chip"
            style={{
              background: "rgba(217, 155, 38, 0.2)",
              color: "#F4D696",
              border: "1px solid rgba(217, 155, 38, 0.45)",
              letterSpacing: "0.16em",
              fontSize: "clamp(11px, 1.1vw, 16px)",
              padding: "5px 14px",
            }}
          >
            <Eye size={16} /> PSYCHIC AT WORK
          </span>
          <div
            style={{
              fontSize: "clamp(26px, 3.6vw, 50px)",
              fontWeight: 900,
              lineHeight: 1.05,
              color: PALETTE.feltText,
              display: "flex",
              alignItems: "center",
              gap: "clamp(8px, 1.1vw, 14px)",
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            {view.activePsychic ? (
              <AvatarBadge
                color={view.activePsychic.avatarColor}
                icon={view.activePsychic.avatarIcon}
                size={54}
                ringColor={accent}
              />
            ) : null}
            {view.activePsychic ? `${view.activePsychic.nickname}` : "Waiting for Psychic"}
            <span
              style={{
                fontSize: "0.5em",
                fontWeight: 700,
                color: PALETTE.feltMuted,
              }}
            >
              is tuning the dial…
            </span>
          </div>
          <div style={{ width: "min(450px, 76vw)" }}>
            <DialSvg
              position={null}
              dark
              leftLabel={spectrum?.leftLabel ?? "Left"}
              rightLabel={spectrum?.rightLabel ?? "Right"}
              category={spectrum?.category}
              accentColor={PALETTE.stageAccent}
              labelScale={1.25}
              ariaLabel="Spectrum dial waiting for a clue"
            />
          </div>
          <div
            style={{
              color: PALETTE.feltMuted,
              fontSize: "clamp(13px, 1.25vw, 19px)",
              fontWeight: 700,
            }}
          >
            Secret target hidden. One clue is coming…
          </div>
        </div>
        <div style={{ width: "min(520px, 78vw)", margin: "0 auto" }}>
          <CountdownPill
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            dark
            label="Clue timer"
            size={34}
            accent={PALETTE.stageOchre}
          />
        </div>
        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "guess") {
    const sharedPos = isTeamShared ? (view.teamGuessPosition ?? 50) : null;
    body = (
      <>
        <StageMarquee clue={view.clue} />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto",
            alignItems: "center",
            gap: "clamp(12px, 1.8vw, 28px)",
          }}
        >
          <div style={{ width: "100%", maxWidth: 520, margin: "0 auto" }}>
            {revealSpectrum ? (
              <DialSvg
                position={sharedPos}
                dark
                leftLabel={revealSpectrum.leftLabel}
                rightLabel={revealSpectrum.rightLabel}
                category={revealSpectrum.category}
                accentColor={accent}
                labelScale={1.3}
                ariaLabel="Dial during guessing"
              />
            ) : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 200 }}>
            <CountdownPill
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              dark
              label="Guess timer"
              size={38}
              accent={PALETTE.stageSage}
            />
            <div
              className="wl-felt-card wl-tabular"
              style={{
                padding: "clamp(12px, 1.5vw, 20px)",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  fontSize: "clamp(13px, 1.05vw, 15px)",
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: PALETTE.feltMuted,
                }}
              >
                Needles Locked
              </div>
              <div
                style={{
                  fontSize: "clamp(28px, 4vw, 56px)",
                  fontWeight: 900,
                  lineHeight: 1,
                  color: PALETTE.feltText,
                }}
              >
                {view.guessesLockedCount}
                <span style={{ color: PALETTE.feltMuted, fontSize: "0.55em" }}>
                  /{view.guessersTotal}
                </span>
              </div>
            </div>
            {view.mode === "teams" ? (
              <div
                className="wl-chip"
                style={{
                  alignSelf: "center",
                  background: "rgba(255,255,255,0.07)",
                  color: PALETTE.feltMuted,
                  border: `1px solid ${PALETTE.feltBorder}`,
                  fontSize: "clamp(11px, 1.2vw, 17px)",
                }}
              >
                <Target size={15} />
                {isTeamShared
                  ? `${view.activeTeamName ?? "Team"} is sliding the squad needle`
                  : `${view.activeTeamName ?? "Team"} needs the room to guess`}
              </div>
            ) : null}
          </div>
        </div>
        <StageLockRoster view={view} />
        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "bet") {
    const needle = view.teamGuessPosition ?? 50;
    body = (
      <>
        <StageMarquee clue={view.clue} />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(240px, 0.8fr)",
            alignItems: "center",
            gap: "clamp(12px, 1.8vw, 28px)",
          }}
        >
          <div style={{ width: "100%", maxWidth: 520, margin: "0 auto" }}>
            {revealSpectrum ? (
              <DialSvg
                position={needle}
                dark
                leftLabel={revealSpectrum.leftLabel}
                rightLabel={revealSpectrum.rightLabel}
                category={revealSpectrum.category}
                accentColor={accent}
                labelScale={1.3}
                ariaLabel="Locked team needle"
              />
            ) : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <CountdownPill
              remainingMs={timer.remainingMs}
              totalMs={timer.totalMs}
              dark
              label="Bet timer"
              size={38}
              accent={PALETTE.stageCobalt}
            />
            <div
              className="wl-felt-card"
              style={{
                padding: "clamp(14px, 1.8vw, 24px)",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: "clamp(11px, 1.2vw, 17px)",
                  fontWeight: 800,
                  letterSpacing: "0.14em",
                  color: PALETTE.feltMuted,
                  textTransform: "uppercase",
                }}
              >
                Steal Bet
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 12,
                  fontSize: "clamp(24px, 3.4vw, 44px)",
                  fontWeight: 900,
                  color: PALETTE.feltText,
                }}
              >
                <ArrowLeft size={34} color={PALETTE.stageCobalt} />
                LEFT
                <span style={{ color: PALETTE.feltMuted, fontSize: "0.6em" }}>or</span>
                RIGHT
                <ArrowRight size={34} color={PALETTE.stageCobalt} />
              </div>
              <div
                className="wl-tabular"
                style={{
                  fontSize: "clamp(12px, 1.3vw, 18px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                }}
              >
                Locked at {Math.round(needle)} — where is the hidden target?
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, justifyContent: "center" }}>
              {view.opposingBetStatus.map((team) => (
                <span
                  key={team.teamId}
                  className="wl-chip"
                  style={{
                    background: team.hasBet
                      ? "rgba(123, 159, 224, 0.22)"
                      : "rgba(255,255,255,0.06)",
                    color: team.hasBet ? "#BFD4FF" : PALETTE.feltMuted,
                    border: `1px solid ${
                      team.hasBet ? "rgba(123, 159, 224, 0.5)" : PALETTE.feltBorder
                    }`,
                    fontSize: "clamp(11px, 1.2vw, 17px)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: "50%",
                      background: team.teamColor,
                    }}
                  />
                  {team.teamName} {team.hasBet ? "bet placed" : "thinking…"}
                </span>
              ))}
            </div>
          </div>
        </div>
        <StageTeamStrip view={view} />
      </>
    );
  } else if (view.phase === "reveal") {
    const target = result?.targetPos ?? view.targetPos;
    const tier = result?.tier ?? "miss";
    const tierText = STAGE_TIER_TEXT[tier];
    const pins = !isTeamShared ? pinsFromResult(result) : [];
    body = (
      <>
        {view.clue ? <StageMarquee clue={view.clue} /> : null}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.35fr) minmax(240px, 0.65fr)",
            alignItems: "center",
            gap: "clamp(12px, 1.8vw, 28px)",
          }}
        >
          <div style={{ width: "100%", maxWidth: 500, margin: "0 auto" }}>
            {revealSpectrum ? (
              <DialSvg
                position={isTeamShared ? (result?.teamGuessPosition ?? null) : null}
                pins={pins}
                targetPos={target}
                showTarget
                reveal
                revealKey={`stage-${view.roundNumber}-${target ?? "x"}`}
                dark
                leftLabel={revealSpectrum.leftLabel}
                rightLabel={revealSpectrum.rightLabel}
                category={revealSpectrum.category}
                accentColor={result?.activeTeamColor ?? accent}
                labelScale={1.3}
                ariaLabel="Revealed dial with target and needles"
              />
            ) : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, textAlign: "center" }}>
            <div
              className="wl-stamp"
              key={`tier-${view.roundNumber}-${tier}`}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                padding: "clamp(12px, 1.5vw, 20px)",
                borderRadius: 24,
                background: "rgba(255,255,255,0.05)",
                border: `2px solid ${tierText.fg}`,
                boxShadow: `0 0 34px ${tierText.glow}`,
                overflow: "hidden",
                maxWidth: "100%",
              }}
            >
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 900,
                  letterSpacing: "0.18em",
                  color: PALETTE.feltMuted,
                }}
              >
                {result?.skipped ? "ROUND SKIPPED" : "SHUTTER OPEN"}
              </span>
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontSize: "clamp(24px, 3.1vw, 48px)",
                  fontWeight: 900,
                  lineHeight: 1.05,
                  letterSpacing: "-0.02em",
                  maxWidth: "100%",
                  color: tierText.fg,
                  textShadow: `0 0 26px ${tierText.glow}`,
                }}
              >
                {result?.skipped ? "0" : TIER_META[tier].label}
              </span>
              {!result?.skipped && tier !== "miss" ? (
                <span
                  className="wl-tabular"
                  style={{
                    fontSize: "clamp(20px, 2.8vw, 40px)",
                    fontWeight: 900,
                    color: PALETTE.feltText,
                  }}
                >
                  +{result?.guessPoints ?? TIER_META[tier].points} PTS
                </span>
              ) : null}
              {result && result.synergyPoints > 0 ? (
                <span
                  className="wl-chip"
                  style={{
                    background: "rgba(217, 155, 38, 0.22)",
                    color: "#F4D696",
                    border: "1px solid rgba(231, 180, 78, 0.45)",
                    fontSize: "clamp(13px, 1.15vw, 17px)",
                  }}
                >
                  <Sparkles size={15} /> PSYCHIC SYNERGY +{result.synergyPoints}
                </span>
              ) : null}
            </div>

            {result && result.stealResults.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                {result.stealResults.map((steal) => {
                  const good = steal.points > 0;
                  return (
                    <div
                      key={steal.teamId}
                      className="wl-chip wl-tabular wl-flash"
                      style={{
                        justifyContent: "center",
                        background: good
                          ? "rgba(123, 159, 224, 0.22)"
                          : "rgba(255,255,255,0.06)",
                        color: good ? "#BFD4FF" : PALETTE.feltMuted,
                        border: `1px solid ${
                          good ? "rgba(123, 159, 224, 0.55)" : PALETTE.feltBorder
                        }`,
                        fontSize: "clamp(13px, 1.2vw, 17px)",
                        padding: "6px 12px",
                        whiteSpace: "normal",
                      }}
                    >
                      {good
                        ? `${steal.teamName} bet ${wavelengthSideLabel(steal.side)} · STEAL +1`
                        : steal.blocked && steal.correct
                          ? `${steal.teamName} bet ${wavelengthSideLabel(steal.side)} · BLOCKED BY BULLSEYE`
                          : `${steal.teamName} bet ${wavelengthSideLabel(steal.side)} · missed`}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {result?.summary ? (
              <div
                style={{
                  fontSize: "clamp(13px, 1.4vw, 20px)",
                  fontWeight: 700,
                  color: PALETTE.feltMuted,
                  lineHeight: 1.35,
                }}
              >
                {result.summary}
              </div>
            ) : null}
          </div>
        </div>

        {result && result.guesses.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {result.guesses.map((guess) => {
              const meta = TIER_META[guess.tier];
              return (
                <span
                  key={guess.participantId}
                  className="wl-chip wl-tabular"
                  style={{
                    background: meta.darkBg,
                    color: meta.darkFg,
                    border: "1px solid rgba(255,255,255,0.12)",
                    fontSize: "clamp(12px, 1.35vw, 20px)",
                    padding: "7px 14px",
                  }}
                >
                  <AvatarBadge color={guess.avatarColor} icon={guess.avatarIcon} size={24} />
                  {guess.nickname} · {meta.label}
                  {guess.points > 0 ? ` +${guess.points}` : ""}
                </span>
              );
            })}
          </div>
        ) : null}

        <StageTeamStrip view={view} />
      </>
    );
  } else {
    const highlights = view.podium?.highlights ?? [];
    const scoreless =
      (leaderboard?.entries ?? []).length > 0 &&
      (leaderboard?.entries ?? []).every((entry) => entry.score <= 0);
    body = (
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(12px, 1.8vw, 24px)" }}>
        <div
          style={{
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Trophy size={64} color={scoreless ? PALETTE.feltMuted : PALETTE.stageOchre} />
          <span
            className="wl-chip"
            style={{
              background: scoreless
                ? "rgba(255,255,255,0.06)"
                : "rgba(217, 155, 38, 0.2)",
              color: scoreless ? PALETTE.feltMuted : "#F4D696",
              border: `1px solid ${
                scoreless ? PALETTE.feltBorder : "rgba(217, 155, 38, 0.45)"
              }`,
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

        {highlights.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(190px, 100%), 1fr))",
              gap: "clamp(10px, 1.4vw, 18px)",
            }}
          >
            {highlights.map((highlight) => (
              <div
                key={highlight.label}
                className="wl-felt-card"
                style={{ padding: "clamp(12px, 1.5vw, 22px)" }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    letterSpacing: "0.08em",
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

        <div className="wl-felt-card" style={{ padding: "clamp(16px, 2.2vw, 32px)" }}>
          <StandingsBoard leaderboard={leaderboard} dark />
        </div>
      </div>
    );
  }

  return <StageShell view={view}>{body}</StageShell>;
}
