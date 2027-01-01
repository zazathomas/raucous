import { getAvatarColor } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  CheckCircle2,
  Clock,
  Eye,
  FastForward,
  Lock,
  Megaphone,
  Radio,
  ShieldAlert,
  SkipForward,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

import type {
  WavelengthAction,
  WavelengthRoundResult,
  WavelengthView,
} from "../shared/index.js";
import { wavelengthActionLatchKey, wavelengthSideLabel } from "../shared/index.js";
import { DialSvg } from "./DialSvg.js";
import type { DialSvgPin } from "./DialSvg.js";
import {
  AvatarBadge,
  CategoryChip,
  ConfirmButton,
  CountdownPill,
  SectionTitle,
  StandingsBoard,
  TIER_META,
  TierBadge,
  WavelengthStyles,
  useWavelengthTimer,
} from "./primitives.js";
import { FONT_DISPLAY, PALETTE } from "./theme.js";

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="wl-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <WavelengthStyles />
      {children}
    </div>
  );
}

function Card({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      className="wl-card"
      style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, ...style }}
    >
      {children}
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

function phaseDuration(view: WavelengthView): number {
  if (view.phase === "clue") return view.config.clueTimeSec;
  if (view.phase === "guess") return view.config.guessTimeSec;
  if (view.phase === "bet") return view.config.betTimeSec;
  return 0;
}

export function ModeratorView({
  view,
  leaderboard,
  timers,
  serverNow,
  dispatch,
}: GameViewProps<WavelengthView, WavelengthAction>) {
  const phaseActive =
    view.phase === "clue" || view.phase === "guess" || view.phase === "bet";
  const timer = useWavelengthTimer(timers, serverNow, phaseDuration(view), phaseActive);
  const spectrum = view.spectrum;
  const result = view.roundResult;
  const revealSpectrum = result?.spectrum ?? spectrum;
  const revealTarget = result?.targetPos ?? view.targetPos;
  const isTeamShared = view.mode === "teams" && !view.fallbackGuess;
  const nextLabel =
    view.roundNumber >= view.totalRounds ? "See Final Podium" : "Next Round";

  const hostPins: DialSvgPin[] =
    view.phase === "reveal" || view.phase === "podium"
      ? isTeamShared
        ? []
        : pinsFromResult(result)
      : isTeamShared && view.teamGuessPosition !== null
        ? [
            {
              id: "team-needle",
              position: view.teamGuessPosition,
              color: view.activeTeamColor ?? PALETTE.cobalt,
              label: "TEAM",
              strong: true,
            },
          ]
        : [];

  const hostPos =
    view.phase === "reveal" || view.phase === "podium"
      ? isTeamShared
        ? (result?.teamGuessPosition ?? view.teamGuessPosition)
        : null
      : null;

  return (
    <Scope>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "0 2px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: 11,
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ShieldAlert size={18} />
          </span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Host Panel</div>
            <div className="wl-tabular" style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
              Round {view.roundNumber}/{view.totalRounds}
              {view.mode === "teams" && view.activeTeamName
                ? ` · ${view.activeTeamName}`
                : ""}
            </div>
          </div>
        </div>
        <span
          className="wl-chip"
          style={{
            background: PALETTE.cobaltSoft,
            color: PALETTE.cobalt,
            border: `1px solid ${PALETTE.cobaltBorder}`,
          }}
        >
          <Eye size={13} /> Moderator
        </span>
      </div>

      {/* Secret target preview */}
      <Card style={{ borderTop: `6px solid ${PALETTE.accent}`, gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span
            className="wl-chip"
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              letterSpacing: "0.06em",
            }}
          >
            <Target size={13} /> SECRET TARGET (HOST ONLY)
          </span>
          {revealSpectrum ? <CategoryChip label={revealSpectrum.category} /> : null}
        </div>

        {phaseActive ? (
          <CountdownPill
            remainingMs={timer.remainingMs}
            totalMs={timer.totalMs}
            label={
              view.phase === "clue"
                ? "Clue timer"
                : view.phase === "guess"
                  ? "Guess timer"
                  : "Bet timer"
            }
          />
        ) : null}

        {revealSpectrum ? (
          <DialSvg
            position={hostPos}
            pins={hostPins}
            targetPos={revealTarget}
            showTarget={revealTarget !== null}
            reveal={view.phase === "reveal" || view.phase === "podium"}
            revealKey={`mod-${view.roundNumber}-${revealTarget ?? "x"}`}
            leftLabel={revealSpectrum.leftLabel}
            rightLabel={revealSpectrum.rightLabel}
            category={revealSpectrum.category}
            accentColor={PALETTE.accent}
            ariaLabel="Host target dial preview"
          />
        ) : null}

        {view.targetPos !== null && phaseActive ? (
          <div
            className="wl-tabular"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              fontSize: 14,
              fontWeight: 800,
              color: PALETTE.rust,
              background: PALETTE.terracottaSoft,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              borderRadius: 14,
              padding: "9px 12px",
            }}
          >
            <Target size={15} /> Target sits at{" "}
            <strong style={{ fontSize: 18 }}>{Math.round(view.targetPos)}</strong> / 100
          </div>
        ) : null}
      </Card>

      {/* Clue status */}
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Megaphone size={18} color={PALETTE.accent} />
          <SectionTitle
            hint={
              view.activePsychic
                ? `Psychic: ${view.activePsychic.nickname}${
                    view.activePsychic.teamName ? ` · ${view.activePsychic.teamName}` : ""
                  }`
                : "Waiting for a Psychic"
            }
          >
            Clue Status
          </SectionTitle>
        </div>

        {view.activePsychic ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AvatarBadge
              color={view.activePsychic.avatarColor}
              icon={view.activePsychic.avatarIcon}
              size={40}
              ringColor={view.activePsychic.teamColor}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800 }}>
                {view.activePsychic.nickname}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
                {view.phase === "clue"
                  ? "Crafting one clue…"
                  : view.clue
                    ? "Clue broadcast!"
                    : "Waiting…"}
              </div>
            </div>
          </div>
        ) : null}

        <div
          style={{
            background: view.clue ? PALETTE.ochreSoft : PALETTE.cardAlt,
            border: `1px solid ${view.clue ? PALETTE.ochreBorder : PALETTE.border}`,
            borderRadius: 14,
            padding: "10px 12px",
            fontFamily: view.clue ? FONT_DISPLAY : undefined,
            fontSize: view.clue ? 20 : 13,
            fontWeight: 800,
            color: view.clue ? PALETTE.espresso : PALETTE.muted,
            lineHeight: 1.2,
          }}
        >
          {view.clue ? `“${view.clue}”` : "No clue yet — the Psychic is still thinking."}
        </div>
      </Card>

      {/* Lock-in tracker */}
      {view.phase === "guess" || view.phase === "bet" || view.phase === "clue" ? (
        <Card>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Lock size={18} color={PALETTE.sage} />
              <SectionTitle hint="Who has locked in their needle?">
                {view.phase === "bet" ? "Steal Bets" : "Lock-in Tracker"}
              </SectionTitle>
            </div>
            <span
              className="wl-chip wl-tabular"
              style={{
                background: PALETTE.sageSoft,
                color: PALETTE.sage,
                border: `1px solid ${PALETTE.sageBorder}`,
              }}
            >
              {view.guessesLockedCount}/{view.guessersTotal} locked
            </span>
          </div>

          {view.phase === "bet" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div
                className="wl-tabular"
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: PALETTE.muted,
                }}
              >
                Locked needle: {Math.round(view.teamGuessPosition ?? 50)} / 100
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {view.opposingBetStatus.length === 0 ? (
                  <span style={{ fontSize: 12, color: PALETTE.muted }}>
                    No rival squads connected.
                  </span>
                ) : (
                  view.opposingBetStatus.map((team) => (
                    <span
                      key={team.teamId}
                      className="wl-chip"
                      style={{
                        background: team.hasBet ? PALETTE.cobaltSoft : PALETTE.cardAlt,
                        color: team.hasBet ? PALETTE.cobalt : PALETTE.muted,
                        border: `1px solid ${team.hasBet ? PALETTE.cobaltBorder : PALETTE.border}`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: team.teamColor,
                        }}
                      />
                      {team.teamName} {team.hasBet ? "bet placed" : "thinking…"}
                    </span>
                  ))
                )}
              </div>
              <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted }}>
                Bet sides stay hidden until the shutter opens.
              </div>
            </div>
          ) : view.guessers.length === 0 ? (
            <div style={{ fontSize: 12, fontWeight: 600, color: PALETTE.muted }}>
              {view.phase === "clue"
                ? "Guessers will appear once the clue is broadcast."
                : "No eligible guessers connected right now."}
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {view.guessers.map((g) => (
                <span
                  key={g.participantId}
                  className="wl-chip"
                  style={{
                    background: g.locked ? PALETTE.sageSoft : PALETTE.cardAlt,
                    color: g.locked ? PALETTE.sage : PALETTE.muted,
                    border: `1px solid ${g.locked ? PALETTE.sageBorder : PALETTE.border}`,
                    padding: "4px 10px 4px 5px",
                    gap: 6,
                  }}
                >
                  <AvatarBadge color={g.avatarColor} icon={g.avatarIcon} size={22} />
                  {g.nickname}
                  {g.locked ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                </span>
              ))}
            </div>
          )}

          {view.phase === "guess" && isTeamShared && view.teamGuessPosition !== null ? (
            <div className="wl-tabular" style={{ fontSize: 12, fontWeight: 800, color: PALETTE.muted }}>
              Team needle: {Math.round(view.teamGuessPosition)} / 100
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* Reveal results */}
      {view.phase === "reveal" && result ? (
        <Card style={{ borderTop: `4px solid ${result.activeTeamColor ?? PALETTE.accent}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <TierBadge tier={result.tier} points={result.guessPoints} />
            {result.synergyPoints > 0 ? (
              <span
                className="wl-chip wl-tabular"
                style={{
                  background: PALETTE.ochreSoft,
                  color: PALETTE.rust,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                }}
              >
                Synergy +{result.synergyPoints}
              </span>
            ) : null}
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.espresso, lineHeight: 1.35 }}>
            {result.summary}
          </div>
          {result.stealResults.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {result.stealResults.map((steal) => {
                const meta = TIER_META[steal.points > 0 ? "close" : "miss"];
                return (
                  <div
                    key={steal.teamId}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      background: meta.lightBg,
                      border: `1px solid ${meta.lightBorder}`,
                      borderRadius: 12,
                      padding: "7px 10px",
                      fontSize: 12,
                      fontWeight: 800,
                      color: meta.lightFg,
                    }}
                  >
                    <span>
                      {steal.teamName} bet {wavelengthSideLabel(steal.side)}
                      {steal.blocked && steal.correct
                        ? " · blocked by Bullseye"
                        : steal.correct
                          ? " · correct"
                          : " · wrong side"}
                    </span>
                    <span className="wl-tabular">
                      {steal.points > 0 ? `+${steal.points} steal` : "0"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
          {result.guesses.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {result.guesses.map((guess) => (
                <div
                  key={guess.participantId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    color: PALETTE.espresso,
                  }}
                >
                  <AvatarBadge color={guess.avatarColor} icon={guess.avatarIcon} size={22} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {guess.nickname} · {Math.round(guess.position)} ({Math.round(guess.distance)} off)
                  </span>
                  <TierBadge tier={guess.tier} points={guess.points} size="sm" />
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* GM Controls */}
      {view.phase !== "podium" ? (
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Radio size={18} color={PALETTE.accent} />
            <SectionTitle hint="Two taps confirm Force Reveal and Skip Psychic.">
              Host Controls
            </SectionTitle>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <ConfirmButton
              label="Force Reveal"
              confirmLabel="Tap again to reveal"
              icon={<FastForward size={15} />}
              disabled={!view.canForceReveal}
              resetKey={wavelengthActionLatchKey(
                view.phase,
                view.roundNumber,
                view.activePsychic?.id ?? null,
              )}
              onConfirm={() =>
                dispatch({ type: "force_reveal", expectedPhase: view.phase })
              }
              variant="ghost"
            />
            <ConfirmButton
              label="Skip Psychic"
              confirmLabel="Tap again to swap"
              icon={<SkipForward size={15} />}
              disabled={!view.canSkipPsychic}
              resetKey={wavelengthActionLatchKey(
                view.phase,
                view.roundNumber,
                view.activePsychic?.id ?? null,
              )}
              onConfirm={() =>
                dispatch({ type: "skip_psychic", expectedPhase: view.phase })
              }
              variant="ghost"
            />
            <button
              type="button"
              className="wl-btn wl-btn-primary"
              disabled={!view.canNextRound}
              onClick={() => dispatch({ type: "next_round", expectedPhase: view.phase })}
              style={{ flex: "1 1 140px", padding: "11px 12px", fontSize: 13, minHeight: 44 }}
            >
              <Trophy size={15} /> {nextLabel}
            </button>
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: PALETTE.muted, lineHeight: 1.4 }}>
            Force Reveal opens the shutter early (drafts count at their current spots). Skip Psychic
            swaps in a teammate with a fresh target, or skips the round if nobody is available.
          </div>
        </Card>
      ) : null}

      {/* Podium / standings */}
      {view.phase === "podium" ? (
        <Card style={{ borderTop: `4px solid ${PALETTE.ochre}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Users size={18} color={PALETTE.ochre} />
            <SectionTitle hint={view.podium?.summary}>Final Podium</SectionTitle>
          </div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 900 }}>
            {view.podium?.winnerLabel ?? "Game Over"}
          </div>
          <StandingsBoard leaderboard={leaderboard} />
        </Card>
      ) : (
        <Card>
          <SectionTitle hint="Live scores update every reveal.">Standings</SectionTitle>
          <StandingsBoard leaderboard={leaderboard} />
        </Card>
      )}
    </Scope>
  );
}
