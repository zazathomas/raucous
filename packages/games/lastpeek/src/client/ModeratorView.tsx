import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { ActiveTimerPublic } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Hourglass,
  ListChecks,
  Pause,
  Play,
  Radio,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Square,
  Target,
  Timer,
  Trophy,
  Users,
  UsersRound,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  LASTPEEK_AIM_TIMER_ID,
  LASTPEEK_REVEAL_TIMER_ID,
  LASTPEEK_SCORING,
  formatWindowShort,
  type LastPeekAction,
  type LastPeekPlayerPublic,
  type LastPeekTeamStanding,
  type LastPeekView,
} from "../shared/index.js";
import {
  FONT_STACK,
  ensureLastPeekTheme,
  formatLastPeekSeconds,
} from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Timer hook (server-synced, 100ms tick)                                     */
/* -------------------------------------------------------------------------- */

interface ModeratorTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

function useModeratorTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  timerId: string | null,
  fallbackDurationSec: number,
  phaseActive: boolean,
  viewPaused: boolean,
): ModeratorTimerState {
  const timer = timerId ? (timers.find((t) => t.timerId === timerId) ?? null) : null;
  const [, setTick] = useState(0);
  const syncedAtRef = useRef<number>(Date.now());
  const syncKey = `${serverNow}:${timer?.timerId ?? ""}:${timer?.startedAt ?? 0}:${
    timer?.endsAt ?? 0
  }:${timer?.remainingMs ?? 0}:${timer?.paused ?? false}:${viewPaused}`;

  useEffect(() => {
    syncedAtRef.current = Date.now();
    setTick((n) => n + 1);
  }, [syncKey]);

  const runningTimerId = timer?.timerId ?? "";
  const runningStartedAt = timer?.startedAt ?? 0;
  const runningPaused = timer?.paused ?? false;

  useEffect(() => {
    if (!runningTimerId || runningPaused || viewPaused) return undefined;
    const id = window.setInterval(() => setTick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [runningTimerId, runningStartedAt, runningPaused, viewPaused]);

  if (!phaseActive) {
    return {
      active: false,
      remainingMs: 0,
      totalMs: Math.max(0, fallbackDurationSec) * 1000,
      paused: viewPaused,
    };
  }

  if (!timer) {
    const fallbackMs = Math.max(0, fallbackDurationSec) * 1000;
    return {
      active: false,
      remainingMs: fallbackMs,
      totalMs: fallbackMs,
      paused: viewPaused,
    };
  }

  const paused = timer.paused || viewPaused;
  const elapsed = paused ? 0 : Math.max(0, Date.now() - syncedAtRef.current);
  const remainingMs = Math.max(0, timer.remainingMs - elapsed);
  return {
    active: true,
    remainingMs,
    totalMs: timer.durationMs > 0 ? timer.durationMs : fallbackDurationSec * 1000,
    paused,
  };
}

/* -------------------------------------------------------------------------- */
/* Shared little bits                                                         */
/* -------------------------------------------------------------------------- */

function teamColorHex(color: string): string {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) return trimmed;
  return getAvatarColor(trimmed).hex;
}

function AvatarBadge({
  color,
  icon,
  size = 30,
}: {
  color: string;
  icon: string;
  size?: number;
}) {
  const swatch = getAvatarColor(color);
  return (
    <span
      aria-hidden="true"
      className="lp-avatar"
      style={{ width: size, height: size, background: swatch.hex }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OperativeAvatarSvg id={icon} />
      </span>
    </span>
  );
}

function ModSection({
  icon,
  title,
  hint,
  right,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 8,
        rowGap: 6,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 9, flex: "1 1 200px", minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            background: "var(--lp-accent-soft)",
            color: "var(--lp-accent-strong)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="lp-title lp-wrap">{title}</div>
          {hint ? (
            <div
              className="lp-wrap"
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--lp-muted)",
                lineHeight: 1.3,
                marginTop: 1,
              }}
            >
              {hint}
            </div>
          ) : null}
        </div>
      </div>
      {right}
    </div>
  );
}

function ModConfirmButton({
  label,
  confirmLabel,
  icon,
  disabled = false,
  onConfirm,
  resetKey,
  style,
}: {
  label: string;
  confirmLabel: string;
  icon: ReactNode;
  disabled?: boolean;
  onConfirm: () => void;
  resetKey: string;
  style?: CSSProperties;
}) {
  const [armed, setArmed] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  const clear = () => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  useEffect(() => {
    clear();
    setArmed(false);
    return clear;
  }, [resetKey]);

  useEffect(() => {
    if (disabled && armed) {
      clear();
      setArmed(false);
    }
  }, [disabled, armed]);

  const handleClick = () => {
    if (disabled) return;
    if (armed) {
      clear();
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    clear();
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      setArmed(false);
    }, 3200);
  };

  return (
    <button
      type="button"
      className={`lp-btn ${armed ? "lp-btn-danger" : "lp-btn-ghost"}`}
      onClick={handleClick}
      disabled={disabled}
      aria-live="polite"
      style={{
        minHeight: 46,
        fontSize: 13,
        borderRadius: 14,
        ...style,
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </button>
  );
}

function TeamTotals({
  teams,
  players,
  myId,
  scoreDeltas,
}: {
  teams: readonly LastPeekTeamStanding[];
  players: readonly LastPeekPlayerPublic[];
  myId: string | null;
  scoreDeltas?: Record<string, number>;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const ordered = [...teams].sort((a, b) => a.rank - b.rank || b.score - a.score);
  return (
    <div className="lp-team-cards">
      {ordered.map((team) => {
        const delta = scoreDeltas?.[team.teamId] ?? 0;
        return (
          <div
            key={team.teamId}
            className="lp-team-card"
            style={{ borderTopColor: teamColorHex(team.color) }}
          >
            <div className="lp-spread" style={{ gap: 6 }}>
              <span
                className="lp-ellipsis"
                title={team.name}
                style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 800 }}
              >
                {team.name}
              </span>
              <span className="lp-row" style={{ gap: 4, flexShrink: 0 }}>
                {delta > 0 ? (
                  <span
                    className="lp-chip lp-chip--jade lp-tabular"
                    style={{ padding: "2px 7px", fontSize: 10.5 }}
                  >
                    +{delta}
                  </span>
                ) : null}
                <span className="lp-team-card__score">{team.score}</span>
              </span>
            </div>
            <div className="lp-row-wrap" style={{ gap: 5, minWidth: 0 }}>
              {team.memberIds.map((id) => {
                const member = byId.get(id);
                if (!member) return null;
                return (
                  <span
                    key={id}
                    className={`lp-chip ${id === myId ? "lp-chip--accent" : "lp-chip--neutral"}`}
                    style={{ padding: "2px 8px 2px 4px", fontSize: 11, maxWidth: "100%" }}
                  >
                    <AvatarBadge
                      color={member.avatarColor}
                      icon={member.avatarIcon}
                      size={18}
                    />
                    <span className="lp-ellipsis" title={member.nickname}>
                      {member.nickname}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Moderator View                                                             */
/* -------------------------------------------------------------------------- */

export function LastPeekModeratorView({
  view,
  timers,
  serverNow,
  dispatch,
}: GameViewProps<LastPeekView, LastPeekAction>) {
  useEffect(() => {
    ensureLastPeekTheme();
  }, []);

  const timerId =
    view.phase === "aiming"
      ? LASTPEEK_AIM_TIMER_ID
      : view.phase === "reveal"
        ? LASTPEEK_REVEAL_TIMER_ID
        : null;
  const fallbackSeconds =
    view.phase === "aiming"
      ? view.config.aimSeconds
      : view.phase === "reveal"
        ? view.config.revealSeconds
        : view.config.aimSeconds;
  const phaseLive = view.phase === "aiming" || view.phase === "reveal";
  const timer = useModeratorTimer(
    timers,
    serverNow,
    timerId,
    fallbackSeconds,
    phaseLive,
    view.paused,
  );

  const sortedPlayers = useMemo(
    () => [...view.players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname)),
    [view.players],
  );

  const urgent =
    timer.active &&
    !timer.paused &&
    (timer.remainingMs <= 3000 ||
      (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));
  const progress =
    timer.totalMs > 0 ? Math.max(0, Math.min(1, timer.remainingMs / timer.totalMs)) : 0;
  const resetKey = `${view.phase}:${view.exchangeNumber}`;

  const intel = view.moderatorIntel;
  // Only count active shooters so disconnected/departed players never trap the readiness bar.
  const activeCount = view.activeCount > 0 ? Math.max(1, view.activeCount) : 0;
  const lockProgress =
    activeCount > 0 ? Math.min(1, Math.max(0, view.lockedCount / activeCount)) : 0;

  const resolution = view.lastResolution;

  const phaseLabel =
    view.phase === "briefing"
      ? "Briefing"
      : view.phase === "podium"
        ? "Final Podium"
        : `Exchange ${view.exchangeNumber}/${view.totalExchanges}`;

  /* -------------------------------- Render -------------------------------- */

  return (
    <div className="lp-scope lp-mod-root" style={{ fontFamily: FONT_STACK }}>
      {/* Header */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          padding: "0 2px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9, flex: "1 1 180px", minWidth: 0 }}>
          <span
            aria-hidden="true"
            style={{
              width: 34,
              height: 34,
              borderRadius: 11,
              background: "var(--lp-accent-soft)",
              color: "var(--lp-accent-strong)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Radio size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "var(--lp-ink)", lineHeight: 1.2 }}>
              Host Control Deck
            </div>
            <div className="lp-kicker lp-tabular" style={{ marginTop: 1 }}>
              {phaseLabel} · {view.formatLabel}
            </div>
          </div>
        </div>
        <div className="lp-row-wrap" style={{ gap: 6 }}>
          {view.paused && phaseLive ? (
            <span className="lp-chip lp-chip--gold">
              <Pause size={12} /> Paused
            </span>
          ) : null}
          <span className="lp-chip lp-chip--accent">
            <Eye size={13} /> Moderator
          </span>
        </div>
      </header>

      {/* ------------------------------ BRIEFING ------------------------------ */}
      {view.phase === "briefing" ? (
        <>
          <section className="lp-card lp-card--arena">
            <div className="lp-row-wrap" style={{ gap: 6, paddingTop: 3 }}>
              <span className="lp-chip lp-chip--accent">
                <Radio size={12} /> Arena
              </span>
              <span className="lp-chip lp-chip--neutral lp-wrap">
                <Eye size={12} /> {view.arena.location}
              </span>
            </div>
            <h2
              className="lp-display lp-wrap"
              style={{ margin: 0, fontSize: 22, fontWeight: 900, lineHeight: 1.12 }}
            >
              {view.arena.name}
            </h2>
            <p
              className="lp-wrap"
              style={{
                margin: 0,
                fontSize: 12.5,
                fontWeight: 600,
                color: "var(--lp-muted)",
                lineHeight: 1.45,
              }}
            >
              {view.arena.flavor}
            </p>
            <div className="lp-row-wrap" style={{ gap: 6 }}>
              <span className="lp-chip lp-chip--neutral lp-tabular">
                <Timer size={12} /> {Math.round(view.config.exchangeCount)} exchanges
              </span>
              <span className="lp-chip lp-chip--neutral lp-tabular">
                <Clock size={12} /> Aim {Math.round(view.config.aimSeconds)}s · Reveal{" "}
                {Math.round(view.config.revealSeconds)}s
              </span>
              <span
                className={`lp-chip ${view.config.hotWindowEnabled ? "lp-chip--gold" : "lp-chip--neutral"}`}
              >
                <Flame size={12} /> Hot {view.config.hotWindowEnabled ? "on" : "off"}
              </span>
              <span
                className={`lp-chip ${view.config.overchargeEnabled ? "lp-chip--danger" : "lp-chip--neutral"}`}
              >
                <Zap size={12} /> Overcharge {view.config.overchargeEnabled ? "on" : "off"}
              </span>
              <span
                className={`lp-chip ${view.config.autoAdvance ? "lp-chip--jade" : "lp-chip--neutral"}`}
              >
                <Sparkles size={12} /> {view.config.autoAdvance ? "Auto-advance" : "Host-paced"}
              </span>
              <span className="lp-chip lp-chip--neutral">
                {view.mode === "teams" ? <UsersRound size={12} /> : <Target size={12} />}{" "}
                {view.formatLabel}
              </span>
            </div>
          </section>

          <section className="lp-card">
            <ModSection
              icon={<Users size={17} />}
              title="Operatives In The Room"
              hint={`${view.players.length} competing ${view.players.length === 1 ? "player" : "players"} ready for the shootout.`}
            />
            <div className="lp-row-wrap" style={{ gap: 6 }}>
              {view.players.length === 0 ? (
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--lp-muted)" }}>
                  No competing players joined yet.
                </span>
              ) : (
                view.players.map((player) => (
                  <span
                    key={player.id}
                    className={`lp-chip ${player.connected ? "lp-chip--neutral" : "lp-chip--danger"}`}
                    style={{ padding: "3px 9px 3px 4px", fontSize: 12 }}
                  >
                    <AvatarBadge
                      color={player.avatarColor}
                      icon={player.avatarIcon}
                      size={20}
                    />
                    <span className="lp-wrap">{player.nickname}</span>
                    {!player.connected ? <span style={{ opacity: 0.7 }}>· offline</span> : null}
                  </span>
                ))
              )}
            </div>
          </section>

          <button
            type="button"
            className="lp-btn lp-btn-primary"
            onClick={() => dispatch({ type: "gm_start" })}
            style={{
              width: "100%",
              minHeight: 58,
              padding: "15px 18px",
              borderRadius: 18,
              fontSize: 17,
              fontWeight: 900,
            }}
          >
            <Target size={21} /> Start Shootout
          </button>

          <ModConfirmButton
            label="End Match"
            confirmLabel="Tap again to end match"
            icon={<Square size={14} />}
            resetKey={resetKey}
            onConfirm={() => dispatch({ type: "gm_end_match" })}
            style={{ width: "100%" }}
          />
        </>
      ) : null}

      {/* ------------------------------- AIMING ------------------------------- */}
      {view.phase === "aiming" ? (
        <>
          <section className="lp-card lp-card--tight">
            <ModSection
              icon={<Timer size={17} />}
              title="Aim Clock"
              hint={
                view.paused
                  ? "Paused — every phone is frozen."
                  : "Everyone picks cover, aims down sights and locks before 0s."
              }
              right={
                <span
                  className={`lp-chip ${
                    view.paused
                      ? "lp-chip--gold"
                      : urgent
                        ? "lp-chip--danger"
                        : "lp-chip--jade"
                  }`}
                >
                  {view.paused ? "PAUSED" : urgent ? "HURRY" : "LIVE"}
                </span>
              }
            />
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
              <div
                className={`lp-clock-big${
                  view.paused ? " lp-clock-big--paused" : urgent ? " lp-clock-big--urgent" : ""
                }`}
                role="timer"
                aria-label={`${Math.max(0, Math.ceil(timer.remainingMs / 1000))} seconds remaining`}
              >
                {formatLastPeekSeconds(timer.remainingMs)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="lp-progress-track">
                  <div
                    className={`lp-progress-fill${
                      view.paused
                        ? " lp-progress-fill--paused"
                        : urgent
                          ? " lp-progress-fill--urgent"
                          : ""
                    }`}
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
                <div
                  className="lp-wrap"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "var(--lp-muted)",
                    marginTop: 5,
                  }}
                >
                  Exchange <span className="lp-tabular">{view.exchangeNumber}</span> of{" "}
                  <span className="lp-tabular">{view.totalExchanges}</span> · arena:{" "}
                  {view.arena.name}
                </div>
              </div>
            </div>
          </section>

          {/* Host controls */}
          <section className="lp-card lp-card--tight">
            <ModSection
              icon={<Zap size={17} />}
              title="Host Controls"
              hint="Lock readiness is public — nobody's cover or aim is revealed until the reveal."
            />
            <div className="lp-row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className={`lp-btn ${view.paused ? "lp-btn-jade" : "lp-btn-ghost"}`}
                onClick={() => dispatch({ type: "gm_pause_toggle" })}
                aria-label={view.paused ? "Resume shootout" : "Pause shootout"}
                style={{ flex: "1 1 120px", minHeight: 48 }}
              >
                {view.paused ? <Play size={16} /> : <Pause size={16} />}
                {view.paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                className="lp-btn lp-btn-gold"
                disabled={view.paused}
                onClick={() =>
                  dispatch({ type: "gm_force_fire", expectedExchange: view.exchangeNumber })
                }
                style={{ flex: "1 1 120px", minHeight: 48 }}
              >
                <Zap size={16} /> Fire Now
              </button>
              <ModConfirmButton
                label="End Match"
                confirmLabel="Tap again to end"
                icon={<Square size={14} />}
                resetKey={resetKey}
                onConfirm={() => dispatch({ type: "gm_end_match" })}
                style={{ flex: "1 1 120px" }}
              />
            </div>
          </section>

          {/* Lock readiness + names (never windows) */}
          <section className="lp-card lp-card--tight">
            <div className="lp-spread" style={{ gap: 8 }}>
              <span className="lp-kicker" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <ListChecks size={12} /> Lock Readiness
              </span>
              <span className="lp-chip lp-chip--jade lp-tabular">
                {view.lockedCount}/{view.activeCount} locked
              </span>
            </div>
            <div className="lp-progress-track">
              <div
                className="lp-progress-fill"
                style={{
                  width: `${lockProgress * 100}%`,
                  background:
                    lockProgress >= 1
                      ? "var(--lp-jade)"
                      : "var(--lp-accent)",
                }}
              />
            </div>
            {intel ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <div className="lp-kicker" style={{ marginBottom: 5 }}>
                    Locked &amp; loaded
                  </div>
                  <div className="lp-row-wrap" style={{ gap: 6 }}>
                    {intel.lockedNames.length === 0 ? (
                      <span style={{ fontSize: 12, color: "var(--lp-muted)" }}>
                        Nobody locked yet.
                      </span>
                    ) : (
                      intel.lockedNames.map((name, idx) => (
                        <span key={`${idx}-${name}`} className="lp-chip lp-chip--jade">
                          <CheckCircle2 size={12} /> <span className="lp-wrap">{name}</span>
                        </span>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <div className="lp-kicker" style={{ marginBottom: 5 }}>
                    Still aiming
                  </div>
                  <div className="lp-row-wrap" style={{ gap: 6 }}>
                    {intel.waitingNames.length === 0 ? (
                      <span style={{ fontSize: 12, color: "var(--lp-muted)" }}>
                        Everyone has locked a shot.
                      </span>
                    ) : (
                      intel.waitingNames.map((name, idx) => (
                        <span key={`${idx}-${name}`} className="lp-chip lp-chip--neutral">
                          <Hourglass size={12} /> <span className="lp-wrap">{name}</span>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--lp-muted)" }}>
                Waiting for the room to sync locked shots.
              </div>
            )}
          </section>

          {/* Exchange sightlines (names only — provided by moderatorIntel) */}
          <section className="lp-card lp-card--tight">
            <ModSection
              icon={<Target size={17} />}
              title="Exchange Sightlines"
              hint="Who is hunting whom this exchange. Cover windows and aim choices stay secret until reveal."
            />
            {intel && intel.exchangeSightlines.length > 0 ? (
              <div className="lp-stack" style={{ gap: 7 }}>
                {intel.exchangeSightlines.map((line, index) => (
                  <div key={`${line.shooterName}:${index}`} className="lp-sightline-item">
                    <span className="lp-wrap" style={{ fontWeight: 800 }}>
                      {line.shooterName}
                    </span>
                    <span className="lp-row-wrap" style={{ gap: 5, justifyContent: "flex-end" }}>
                      {line.targetNames.length === 0 ? (
                        <span style={{ color: "var(--lp-muted)", fontWeight: 600 }}>
                          No target
                        </span>
                      ) : (
                        line.targetNames.map((targetName, idx) => (
                          <span
                            key={`${idx}-${targetName}`}
                            className="lp-chip lp-chip--accent"
                            style={{ padding: "2px 8px", fontSize: 11 }}
                          >
                            <Target size={11} /> <span className="lp-wrap">{targetName}</span>
                          </span>
                        ))
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="lp-empty">
                Sightlines appear once players start picking rivals for this exchange.
              </div>
            )}
          </section>

          {/* Live scores */}
          <section className="lp-card lp-card--tight">
            <ModSection
              icon={<Trophy size={17} />}
              title="Live Scoreboard"
              hint="Scores stay visible to the host while shots are pending."
            />
            <div className="lp-standings-list">
              {sortedPlayers.map((player, index) => (
                <div key={player.id} className="lp-standing-row">
                  <span className="lp-standing-rank">{index + 1}</span>
                  <AvatarBadge
                    color={player.avatarColor}
                    icon={player.avatarIcon}
                    size={28}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="lp-spread" style={{ gap: 6 }}>
                      <span className="lp-wrap" style={{ fontSize: 13, fontWeight: 800 }}>
                        {player.nickname}
                      </span>
                      <span className="lp-tabular" style={{ fontSize: 13.5, fontWeight: 900 }}>
                        {player.score} pts
                      </span>
                    </div>
                    <div
                      className="lp-tabular"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "var(--lp-muted)",
                        marginTop: 1,
                      }}
                    >
                      {player.hasLocked ? "Locked" : "Aiming"} · {player.hits} hits ·{" "}
                      {player.dodges} dodges
                      {player.hitStreak > 0 ? ` · ${player.hitStreak} streak` : ""}
                    </div>
                  </div>
                </div>
              ))}
              {sortedPlayers.length === 0 ? (
                <div className="lp-empty">No competing players.</div>
              ) : null}
            </div>
            {view.mode === "teams" && view.teamStandings.length > 0 ? (
              <TeamTotals
                teams={view.teamStandings}
                players={view.players}
                myId={view.myId}
              />
            ) : null}
          </section>
        </>
      ) : null}

      {/* ------------------------------- REVEAL ------------------------------- */}
      {view.phase === "reveal" ? (
        <>
          {resolution ? (
            <>
              <section className="lp-highlight-banner" aria-label="Arena highlight">
                <span
                  aria-hidden="true"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 11,
                    background: "rgba(255,255,255,0.16)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Sparkles size={18} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="lp-kicker" style={{ color: "rgba(255,248,241,0.8)" }}>
                    Arena Highlight · Exchange {resolution.exchangeNumber}
                  </div>
                  <h3 className="lp-highlight-headline lp-wrap">
                    {resolution.highlight.headline}
                  </h3>
                  <p className="lp-highlight-subline lp-wrap">
                    {resolution.highlight.subline}
                  </p>
                </div>
              </section>

              <section className="lp-card lp-card--tight">
                <ModSection
                  icon={<Target size={17} />}
                  title="Shots & Resolutions"
                  hint="Revealed outcomes across the whole room."
                />
                <div className="lp-stack" style={{ gap: 7 }}>
                  {resolution.shots.length === 0 ? (
                    <div className="lp-empty">No shots were fired this exchange.</div>
                  ) : (
                    resolution.shots.map((shot, index) => (
                      <div
                        key={`${shot.attackerId}:${index}`}
                        className="lp-sightline-item"
                        style={{
                          borderColor: shot.hit
                            ? "var(--lp-jade-border)"
                            : "var(--lp-border)",
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="lp-wrap" style={{ fontWeight: 800, fontSize: 12.5 }}>
                            {shot.attackerName} → {shot.targetName}
                            {shot.mutualCrossfire ? " · crossfire" : ""}
                          </div>
                          <div
                            className="lp-wrap"
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: "var(--lp-muted)",
                              marginTop: 1,
                            }}
                          >
                            Aimed {formatWindowShort(shot.aimWindow, view.arena)} · peeked{" "}
                            {formatWindowShort(shot.targetActualWindow, view.arena)}
                          </div>
                        </div>
                        <span
                          className={`lp-chip lp-tabular ${
                            shot.hit ? "lp-chip--jade" : "lp-chip--neutral"
                          }`}
                        >
                          {shot.overcharged ? <Zap size={11} /> : null}
                          {shot.hit
                            ? `HIT +${shot.pointsAwarded}`
                            : "MISSED"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {resolution.escapes.some(
                (escape) => escape.cleanEscape || escape.bonusPoints > 0,
              ) ? (
                <section className="lp-card lp-card--tight">
                  <ModSection
                    icon={<ShieldCheck size={17} />}
                    title="Escapes & Survival Bonuses"
                    hint="Clean Escapes, Hot Window survivals and dodges."
                  />
                  <div className="lp-row-wrap" style={{ gap: 6 }}>
                    {resolution.escapes.map((escape) => {
                      if (!escape.cleanEscape && escape.bonusPoints <= 0) return null;
                      return (
                        <span
                          key={escape.participantId}
                          className={`lp-chip lp-wrap ${
                            escape.cleanEscape ? "lp-chip--jade" : "lp-chip--gold"
                          }`}
                        >
                          {escape.hotWindow ? <Flame size={12} /> : <ShieldCheck size={12} />}
                          <span style={{ fontWeight: 800 }}>{escape.nickname}</span>
                          {escape.cleanEscape
                            ? ` Clean Escape +${escape.bonusPoints > 0 ? escape.bonusPoints : LASTPEEK_SCORING.CLEAN_ESCAPE}`
                            : ` Hot Survival +${escape.bonusPoints > 0 ? escape.bonusPoints : LASTPEEK_SCORING.HOT_SURVIVE}`}
                        </span>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              <section className="lp-card lp-card--tight">
                <div className="lp-spread">
                  <span className="lp-kicker">Score Deltas</span>
                  <span className="lp-kicker lp-tabular">
                    Exchange {resolution.exchangeNumber}
                  </span>
                </div>
                <div className="lp-delta-strip">
                  {view.players.map((player) => {
                    const delta = resolution.scoreDeltas[player.id] ?? 0;
                    return (
                      <span
                        key={player.id}
                        className={`lp-delta-pill${
                          delta > 0 ? " lp-delta-pill--positive" : ""
                        }`}
                      >
                        <AvatarBadge
                          color={player.avatarColor}
                          icon={player.avatarIcon}
                          size={20}
                        />
                        <span className="lp-wrap">{player.nickname}</span>
                        <span className="lp-delta-pill__num">
                          {delta > 0 ? `+${delta}` : "0"}
                        </span>
                        <span className="lp-tabular" style={{ opacity: 0.72, fontSize: 10.5 }}>
                          {player.score}
                        </span>
                      </span>
                    );
                  })}
                </div>
                {view.mode === "teams" && view.teamStandings.length > 0 ? (
                  <TeamTotals
                    teams={view.teamStandings}
                    players={view.players}
                    myId={view.myId}
                    scoreDeltas={resolution.teamScoreDeltas}
                  />
                ) : null}
              </section>

              {view.config.autoAdvance && timer.active ? (
                <div>
                  <div className="lp-spread" style={{ marginBottom: 4 }}>
                    <span className="lp-kicker">Auto-advancing next exchange</span>
                    <span className="lp-kicker lp-tabular">
                      {formatLastPeekSeconds(timer.remainingMs)}
                    </span>
                  </div>
                  <div className="lp-progress-track">
                    <div
                      className={`lp-progress-fill${
                        timer.remainingMs <= 2000 ? " lp-progress-fill--urgent" : ""
                      }`}
                      style={{ width: `${progress * 100}%` }}
                    />
                  </div>
                </div>
              ) : null}

              <button
                type="button"
                className="lp-btn lp-btn-primary"
                disabled={view.paused}
                onClick={() =>
                  dispatch({
                    type: "gm_next_exchange",
                    expectedExchange: resolution.exchangeNumber,
                  })
                }
                style={{
                  width: "100%",
                  minHeight: 56,
                  borderRadius: 16,
                  fontSize: 16,
                  fontWeight: 900,
                }}
              >
                <ArrowRight size={19} /> Next Exchange
              </button>

              <ModConfirmButton
                label="End Match"
                confirmLabel="Tap again to end match"
                icon={<Square size={14} />}
                resetKey={resetKey}
                onConfirm={() => dispatch({ type: "gm_end_match" })}
                style={{ width: "100%" }}
              />
            </>
          ) : (
            <div className="lp-empty">Resolving exchange…</div>
          )}
        </>
      ) : null}

      {/* ------------------------------- PODIUM ------------------------------- */}
      {view.phase === "podium" ? (
        <>
          {(() => {
            const topScore = Math.max(
              0,
              ...view.standings.map((entry) => entry.score),
              ...view.teamStandings.map((team) => team.score),
            );
            const noPointsScored = topScore <= 0;
            const championTeams =
              !noPointsScored && view.mode === "teams" && view.teamStandings.length > 0
                ? [...view.teamStandings]
                    .filter((team) => team.rank === 1)
                    .sort((a, b) => a.rank - b.rank || b.score - a.score)
                : [];
            const leaders = noPointsScored
              ? []
              : view.standings.filter((s) => s.rank === 1);
            const soloLeader = leaders.length === 1 ? (leaders[0] ?? null) : null;
            const standingRows = noPointsScored
              ? view.standings.map((player, idx) => ({ ...player, rank: idx + 1 }))
              : view.standings;
            return (
              <section
                className="lp-podium-winner"
                aria-label={noPointsScored ? "Match summary" : "Match winner"}
                style={
                  noPointsScored
                    ? {
                        background: "var(--lp-card)",
                        borderColor: "var(--lp-border-strong)",
                      }
                    : undefined
                }
              >
                {noPointsScored ? null : (
                  <span className="lp-podium-trophy" aria-hidden="true">
                    <Trophy size={26} />
                  </span>
                )}
                <span
                  className="lp-kicker"
                  style={{
                    color: noPointsScored ? "var(--lp-muted)" : "var(--lp-gold-text)",
                  }}
                >
                  {noPointsScored
                    ? "No Points Scored"
                    : championTeams.length > 1
                      ? "Tied Champions"
                      : championTeams.length === 1
                        ? "Winning Squad"
                        : leaders.length > 1
                          ? "Tied Champions"
                          : "Match Champion"}
                </span>
                {noPointsScored ? (
                  <div
                    className="lp-wrap"
                    style={{ fontSize: 13, fontWeight: 700, color: "var(--lp-muted)" }}
                  >
                    Nobody found the mark this match. Rematch to run it back.
                  </div>
                ) : championTeams.length > 0 ? (
                  <>
                    <div
                      className="lp-display lp-wrap"
                      style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.08 }}
                    >
                      {championTeams.map((team) => team.name).join(" & ")}
                    </div>
                    {championTeams.map((team) => (
                      <div
                        key={team.teamId}
                        className="lp-tabular"
                        style={{ fontSize: 14, fontWeight: 800 }}
                      >
                        {championTeams.length > 1 ? `${team.name} · ` : ""}
                        {team.score} pts · {team.hits} hits · {team.dodges} dodges
                      </div>
                    ))}
                  </>
                ) : soloLeader ? (
                  <>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 10,
                        minWidth: 0,
                      }}
                    >
                      <AvatarBadge
                        color={soloLeader.avatarColor}
                        icon={soloLeader.avatarIcon}
                        size={48}
                      />
                      <div
                        className="lp-display lp-wrap"
                        style={{
                          fontSize: 26,
                          fontWeight: 900,
                          lineHeight: 1.08,
                          textAlign: "left",
                        }}
                      >
                        {soloLeader.nickname}
                      </div>
                    </div>
                    <div className="lp-tabular" style={{ fontSize: 14, fontWeight: 800 }}>
                      {soloLeader.score} pts · {soloLeader.hits} hits · {soloLeader.dodges}{" "}
                      dodges
                    </div>
                  </>
                ) : leaders.length > 1 ? (
                  <div className="lp-row-wrap" style={{ gap: 6, justifyContent: "center" }}>
                    {leaders.map((leader) => (
                      <span
                        key={leader.id}
                        className="lp-chip lp-chip--gold"
                        style={{ padding: "3px 10px 3px 4px", fontSize: 12.5 }}
                      >
                        <AvatarBadge
                          color={leader.avatarColor}
                          icon={leader.avatarIcon}
                          size={24}
                        />
                        <span className="lp-wrap">{leader.nickname}</span>
                        <span className="lp-tabular">{leader.score}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="lp-display" style={{ fontSize: 22, fontWeight: 900 }}>
                    Match Complete
                  </div>
                )}
              </section>
            );
          })()}

          {view.mode === "teams" && view.teamStandings.length > 0 ? (
            <section className="lp-stack" style={{ gap: 8 }}>
              <div className="lp-row" style={{ gap: 7 }}>
                <Trophy size={16} color="var(--lp-gold-text)" />
                <span className="lp-kicker">Team Totals</span>
              </div>
              <TeamTotals
                teams={view.teamStandings}
                players={view.players}
                myId={view.myId}
              />
            </section>
          ) : null}

          {view.awards.length > 0 ? (
            <section className="lp-stack" style={{ gap: 8 }}>
              <div className="lp-row" style={{ gap: 7 }}>
                <Award size={16} color="var(--lp-gold-text)" />
                <span className="lp-title">Match Awards</span>
              </div>
              <div className="lp-award-grid">
                {view.awards.map((award) => (
                  <div key={award.id} className="lp-award-card">
                    <span className="lp-award-title lp-wrap">{award.title}</span>
                    <span className="lp-award-name lp-wrap">{award.nickname}</span>
                    <span className="lp-award-stat lp-wrap">
                      <span className="lp-tabular">{award.stat}</span> · {award.subtitle}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="lp-card lp-card--tight">
            <div className="lp-spread">
              <span className="lp-kicker">Final Standings</span>
              <span className="lp-kicker lp-tabular">
                {view.players.length}{" "}
                {view.players.length === 1 ? "operative" : "operatives"}
              </span>
            </div>
            <div className="lp-standings-list">
              {(() => {
                const topScore = Math.max(
                  0,
                  ...view.standings.map((entry) => entry.score),
                  ...view.teamStandings.map((team) => team.score),
                );
                const noPointsScored = topScore <= 0;
                const standingRows = noPointsScored
                  ? view.standings.map((player, idx) => ({ ...player, rank: idx + 1 }))
                  : view.standings;
                return standingRows.map((player) => (
                  <div
                    key={player.id}
                    className={`lp-standing-row${player.id === view.myId ? " lp-standing-row--me" : ""}`}
                  >
                    <span
                      className={`lp-standing-rank${!noPointsScored && player.rank === 1 ? " lp-standing-rank--1" : ""}`}
                    >
                      {player.rank}
                    </span>
                  <AvatarBadge
                    color={player.avatarColor}
                    icon={player.avatarIcon}
                    size={30}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="lp-spread" style={{ gap: 6 }}>
                      <span className="lp-wrap" style={{ fontSize: 13.5, fontWeight: 800 }}>
                        {player.nickname}
                      </span>
                      <span className="lp-tabular" style={{ fontSize: 14, fontWeight: 900 }}>
                        {player.score} pts
                      </span>
                    </div>
                    <div
                      className="lp-tabular"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "var(--lp-muted)",
                        marginTop: 2,
                      }}
                    >
                      {player.hits} hits · {player.dodges} dodges · {player.hotSurvivals} hot
                      {player.bestStreak >= LASTPEEK_SCORING.STREAK_THRESHOLD
                        ? ` · ${player.bestStreak} streak`
                        : ""}
                    </div>
                  </div>
                </div>
                ));
              })()}
            </div>
          </section>

          <button
            type="button"
            className="lp-btn lp-btn-primary"
            onClick={() => dispatch({ type: "gm_rematch" })}
            style={{
              width: "100%",
              minHeight: 56,
              borderRadius: 16,
              fontSize: 16,
              fontWeight: 900,
            }}
          >
            <RotateCw size={18} /> Rematch
          </button>
        </>
      ) : null}
    </div>
  );
}

export const ModeratorView = LastPeekModeratorView;
export default LastPeekModeratorView;
