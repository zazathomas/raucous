import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { ActiveTimerPublic } from "@raucous/shared";
import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Eye,
  Flame,
  Hourglass,
  ListChecks,
  Lock,
  Pause,
  Play,
  RotateCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Target,
  Trophy,
  Users,
  UsersRound,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  LASTPEEK_AIM_TIMER_ID,
  LASTPEEK_REVEAL_TIMER_ID,
  LASTPEEK_SCORING,
  WINDOW_LETTERS,
  formatWindowShort,
  isWindowOverheated,
  type LastPeekAction,
  type LastPeekAward,
  type LastPeekEscapeOutcome,
  type LastPeekPlayerPublic,
  type LastPeekShotOutcome,
  type LastPeekTeamStanding,
  type LastPeekView,
  type WindowIndex,
} from "../shared/index.js";
import { ArenaScene, playTacticalSfx, type ArenaRevealOutcome } from "./ArenaScene.js";
import {
  FONT_STACK,
  ensureLastPeekTheme,
  formatLastPeekSeconds,
} from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Timer hook (server-synced, 100ms tick)                                     */
/* -------------------------------------------------------------------------- */

export interface LastPeekTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

export function useLastPeekTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  timerId: string | null,
  fallbackDurationSec: number,
  phaseActive: boolean,
  viewPaused: boolean,
): LastPeekTimerState {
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
/* Local helpers                                                              */
/* -------------------------------------------------------------------------- */

function suggestCover(overheated: WindowIndex | null, hot: WindowIndex | null): WindowIndex {
  const order: WindowIndex[] = [1, 0, 2];
  for (const w of order) {
    if (w !== overheated && w !== hot) return w;
  }
  for (const w of order) {
    if (w !== overheated) return w;
  }
  return 0;
}

function suggestAim(rival: LastPeekPlayerPublic | null): WindowIndex {
  if (rival) {
    if (
      rival.hotWindow !== null &&
      !isWindowOverheated(rival.hotWindow, rival.overheatedWindow)
    ) {
      return rival.hotWindow;
    }
    for (const w of [0, 1, 2] as WindowIndex[]) {
      if (!isWindowOverheated(w, rival.overheatedWindow)) return w;
    }
  }
  return 0;
}

function teamColorHex(color: string): string {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) return trimmed;
  return getAvatarColor(trimmed).hex;
}

function squadDisplayNames(view: LastPeekView): string[] {
  const ordered = [...view.teamStandings].sort((a, b) => {
    const ai = TEAM_PRESETS.findIndex((preset) => preset.id === a.teamId);
    const bi = TEAM_PRESETS.findIndex((preset) => preset.id === b.teamId);
    return (ai < 0 ? TEAM_PRESETS.length : ai) - (bi < 0 ? TEAM_PRESETS.length : bi);
  });
  if (ordered.length > 0) return ordered.map((team) => team.name);
  const count = Math.max(2, Math.min(4, Math.round(view.config.teamCount ?? 2)));
  const configured = view.config.teamNames ?? [];
  return TEAM_PRESETS.slice(0, count).map((preset, index) => {
    const custom = configured[index]?.trim();
    return custom && custom.length > 0 ? custom : preset.name;
  });
}

function squadMatchupSummary(names: readonly string[]): string {
  if (names.length === 0) return "Squad Battle";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} vs ${names[1]}`;
  return `${names.length} Squads · ${names.join(" · ")}`;
}

function windowLetter(idx: WindowIndex): string {
  return WINDOW_LETTERS[idx] ?? "C";
}

/* -------------------------------------------------------------------------- */
/* Small shared primitives                                                    */
/* -------------------------------------------------------------------------- */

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

function PeekHistoryStrip({
  peeks,
  size = "md",
}: {
  peeks: readonly WindowIndex[];
  size?: "sm" | "md";
}) {
  const recent = peeks.slice(-3);
  const padded: Array<WindowIndex | null> = [
    ...Array.from({ length: Math.max(0, 3 - recent.length) }, () => null),
    ...recent,
  ];
  const letterSize: CSSProperties =
    size === "sm" ? { minWidth: 16, height: 16, fontSize: 9 } : {};
  return (
    <span
      className="lp-peeks"
      aria-label={
        recent.length > 0
          ? `Recent peeks: ${recent.map((w) => windowLetter(w)).join(", ")}`
          : "No peeks yet"
      }
    >
      {padded.map((w, index) => (
        <span key={index} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
          {index > 0 ? <span className="lp-peek-arrow">·</span> : null}
          <span
            className={`lp-peek-dot${
              w === null
                ? " lp-peek-dot--empty"
                : index === padded.length - 1
                  ? " lp-peek-dot--latest"
                  : ""
            }`}
            style={letterSize}
          >
            {w === null ? "–" : windowLetter(w)}
          </span>
        </span>
      ))}
    </span>
  );
}

function ConfirmActionButton({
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

  const clearTimer = () => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  useEffect(() => {
    clearTimer();
    setArmed(false);
    return clearTimer;
  }, [resetKey]);

  useEffect(() => {
    if (disabled && armed) {
      clearTimer();
      setArmed(false);
    }
  }, [disabled, armed]);

  const handleClick = () => {
    if (disabled) return;
    if (armed) {
      clearTimer();
      setArmed(false);
      onConfirm();
      return;
    }
    setArmed(true);
    clearTimer();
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
        minHeight: 44,
        fontSize: 12.5,
        padding: "8px 10px",
        border: `1.5px solid ${armed ? "var(--lp-terracotta-border, #F0BFB1)" : "var(--lp-border-strong)"}`,
        background: armed ? "var(--g-terracotta, #E05A3A)" : "var(--lp-card)",
        color: armed ? "#FFFFFF" : "var(--lp-ink)",
        boxShadow: disabled ? "none" : "0 3px 0 rgba(31, 26, 23, 0.12)",
        ...style,
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </button>
  );
}

function SectionHeading({
  icon,
  title,
  hint,
  tone = "var(--lp-accent-strong)",
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 9, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          background: "var(--lp-accent-soft)",
          color: tone,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="lp-title lp-wrap">{title}</div>
        {hint ? (
          <div
            className="lp-wrap"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "var(--lp-muted)",
              lineHeight: 1.35,
              marginTop: 2,
            }}
          >
            {hint}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Top HUD                                                                    */
/* -------------------------------------------------------------------------- */

function TopHud({
  view,
  timer,
  myPlayer,
  onOpenLeaderboard,
}: {
  view: LastPeekView;
  timer: LastPeekTimerState;
  myPlayer: LastPeekPlayerPublic | null;
  onOpenLeaderboard?: () => void;
}) {
  const showTimer =
    view.phase === "aiming" || (view.phase === "reveal" && view.config.autoAdvance);
  const urgent =
    timer.active &&
    !timer.paused &&
    (timer.remainingMs <= 3000 ||
      (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));

  const exchangeLabel =
    view.phase === "briefing"
      ? "Briefing"
      : view.phase === "podium"
        ? "Final Podium"
        : `Exchange ${view.exchangeNumber}/${view.totalExchanges}`;

  return (
    <header className="lp-spread" style={{ flexWrap: "wrap", gap: 6, rowGap: 7 }}>
      <div className="lp-row-wrap" style={{ gap: 6 }}>
        <span className="lp-chip lp-chip--accent lp-tabular">
          <Crosshair size={13} /> {exchangeLabel}
        </span>
        <span className="lp-chip lp-chip--neutral lp-wrap">
          {view.mode === "teams" ? (
            <UsersRound size={12} />
          ) : view.formatLabel === "1v1 Duel" ? (
            <Swords size={12} />
          ) : (
            <Target size={12} />
          )}{" "}
          {view.formatLabel}
        </span>
        {view.paused ? (
          <span className="lp-chip lp-chip--gold">
            <Pause size={12} /> Paused
          </span>
        ) : null}
      </div>

      <div className="lp-row-wrap" style={{ gap: 6 }}>
        {showTimer ? (
          <span
            role="timer"
            aria-label={`${Math.max(0, Math.ceil(timer.remainingMs / 1000))} seconds remaining`}
            className={`lp-timer-pill${
              timer.paused
                ? " lp-timer-pill--paused"
                : urgent
                  ? " lp-timer-pill--urgent"
                  : ""
            }`}
          >
            <Clock size={13} /> {formatLastPeekSeconds(timer.remainingMs)}
          </span>
        ) : null}
        {myPlayer ? (
          <>
            <span className="lp-chip lp-chip--score lp-tabular">
              <Star size={12} color="var(--lp-gold-text)" /> {myPlayer.score} pts
            </span>
            {myPlayer.hitStreak > 0 ? (
              <span
                className="lp-chip lp-chip--danger lp-tabular"
                title={`Hit streak ${myPlayer.hitStreak}`}
              >
                <Flame size={12} /> {myPlayer.hitStreak}
              </span>
            ) : null}
          </>
        ) : null}
        {onOpenLeaderboard ? (
          <button
            type="button"
            className="lp-icon-btn"
            onClick={onOpenLeaderboard}
            aria-label="Open leaderboard"
            title="Leaderboard"
          >
            <Trophy size={16} />
          </button>
        ) : null}
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Team cards                                                                 */
/* -------------------------------------------------------------------------- */

function TeamStandingsCards({
  teams,
  players,
  myId,
  showDeltas,
  scoreDeltas,
}: {
  teams: readonly LastPeekTeamStanding[];
  players: readonly LastPeekPlayerPublic[];
  myId: string | null;
  showDeltas?: boolean;
  scoreDeltas?: Record<string, number>;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const ordered = [...teams].sort((a, b) => a.rank - b.rank || b.score - a.score);
  return (
    <div className="lp-team-cards">
      {ordered.map((team) => {
        const hex = teamColorHex(team.color);
        const delta = scoreDeltas?.[team.teamId] ?? 0;
        return (
          <div key={team.teamId} className="lp-team-card" style={{ borderTopColor: hex }}>
            <div className="lp-spread" style={{ gap: 6 }}>
              <span
                className="lp-ellipsis"
                title={team.name}
                style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 800 }}
              >
                {team.name}
              </span>
              <span className="lp-row" style={{ gap: 4, flexShrink: 0 }}>
                {showDeltas && delta > 0 ? (
                  <span className="lp-chip lp-chip--jade lp-tabular" style={{ padding: "2px 7px", fontSize: 10.5 }}>
                    +{delta}
                  </span>
                ) : null}
                <span className="lp-team-card__score">{team.score}</span>
              </span>
            </div>
            <div className="lp-row-wrap" style={{ gap: 5, minWidth: 0 }}>
              {team.memberIds.length === 0 ? (
                <span style={{ fontSize: 11.5, color: "var(--lp-muted)" }}>No players yet</span>
              ) : (
                team.memberIds.map((id) => {
                  const member = byId.get(id);
                  if (!member) return null;
                  const swatch = getAvatarColor(member.avatarColor);
                  return (
                    <span
                      key={id}
                      className={`lp-chip ${id === myId ? "lp-chip--accent" : "lp-chip--neutral"}`}
                      style={{
                        padding: "2px 8px 2px 4px",
                        fontSize: 11,
                        borderColor: id === myId ? swatch.hex : undefined,
                        maxWidth: "100%",
                      }}
                    >
                      <AvatarBadge
                        color={member.avatarColor}
                        icon={member.avatarIcon}
                        size={18}
                      />
                      <span className="lp-ellipsis" title={member.nickname}>
                        {member.nickname}
                      </span>
                      <span className="lp-tabular" style={{ opacity: 0.78, flexShrink: 0 }}>
                        {member.score}
                      </span>
                    </span>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Briefing phase                                                             */
/* -------------------------------------------------------------------------- */

function CheatRow({
  tone,
  icon,
  title,
  text,
}: {
  tone: "ember" | "gold" | "jade";
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="lp-cheat-row">
      <span className={`lp-cheat-icon lp-cheat-icon--${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="lp-wrap" style={{ fontSize: 13, fontWeight: 800, color: "var(--lp-ink)" }}>
          {title}
        </div>
        <div
          className="lp-wrap"
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--lp-muted)",
            lineHeight: 1.4,
            marginTop: 1,
          }}
        >
          {text}
        </div>
      </div>
    </div>
  );
}

function BriefingPanel({
  view,
  dispatch,
}: {
  view: LastPeekView;
  dispatch: (action: LastPeekAction) => void;
}) {
  const arena = view.arena;
  const myId = view.myId;
  const labels = arena.windowLabels;
  const squadSummary = squadMatchupSummary(squadDisplayNames(view));

  return (
    <div className="lp-stack">
      <section className="lp-card lp-card--arena" style={{ gap: 8, padding: "12px 13px" }}>
        <div className="lp-row-wrap" style={{ gap: 6, paddingTop: 2 }}>
          <span className="lp-chip lp-chip--accent">
            <Crosshair size={12} /> Arena
          </span>
          <span className="lp-chip lp-chip--neutral lp-wrap">
            <Eye size={12} /> {arena.location}
          </span>
        </div>
        <h2
          className="lp-display lp-wrap"
          style={{ margin: 0, fontSize: 22, fontWeight: 900, lineHeight: 1.1 }}
        >
          {arena.name}
        </h2>
        <p
          className="lp-wrap"
          style={{
            margin: 0,
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--lp-muted)",
            lineHeight: 1.4,
          }}
        >
          {arena.flavor}
        </p>
        <div>
          <div className="lp-kicker" style={{ marginBottom: 4 }}>
            Cover Wall Windows
          </div>
          <div className="lp-row-wrap" style={{ gap: 6 }}>
            {[0, 1, 2].map((raw) => {
              const idx = raw as WindowIndex;
              return (
                <span
                  key={idx}
                  className="lp-chip lp-chip--neutral lp-wrap"
                  style={{ padding: "2px 8px 2px 4px", fontSize: 11.5 }}
                >
                  <span className="lp-peek-dot lp-peek-dot--latest">
                    {windowLetter(idx)}
                  </span>
                  {labels[idx]}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {view.isModerating ? (
        <div className="lp-banner" role="status">
          <Eye size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span className="lp-wrap">
            Moderating host — manage the shootout from the Host Control Deck.
          </span>
        </div>
      ) : view.canActAsGm ? (
        <button
          type="button"
          className="lp-btn lp-btn-primary"
          onClick={() => {
            playTacticalSfx("lock");
            dispatch({ type: "gm_start" });
          }}
          style={{ width: "100%", minHeight: 58, fontSize: 17, borderRadius: 16 }}
        >
          <Crosshair size={20} /> Start Shootout
        </button>
      ) : (
        <div className="lp-banner lp-banner--gold" role="status">
          <Hourglass size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800 }}>Waiting for the host to start the shootout…</div>
            <div style={{ fontWeight: 600, fontSize: 11.5, marginTop: 2 }}>
              Check the windows and plan your first cover.
            </div>
          </div>
        </div>
      )}

      <section className="lp-card">
        <SectionHeading
          icon={<Users size={16} />}
          title={view.mode === "teams" ? "Squad Battle Matchup" : `${view.formatLabel} Breakdown`}
          hint={
            view.mode === "teams"
              ? `${squadSummary} — player scores roll up into the squad total.`
              : `${view.players.length} ${view.players.length === 1 ? "operative" : "operatives"} · ${view.formatLabel}. Everyone peeks and fires on their own phone.`
          }
        />
        {view.mode === "teams" ? (
          view.teamStandings.length > 0 ? (
            <TeamStandingsCards teams={view.teamStandings} players={view.players} myId={myId} />
          ) : (
            <div className="lp-banner">
              <UsersRound size={15} style={{ flexShrink: 0 }} />
              <span className="lp-wrap">
                Squad Battle · {squadSummary}
              </span>
            </div>
          )
        ) : (
          <div className="lp-row-wrap" style={{ gap: 6 }}>
            {view.players.map((p) => (
              <span
                key={p.id}
                className={`lp-chip ${p.id === myId ? "lp-chip--accent" : "lp-chip--neutral"}`}
                style={{ padding: "3px 9px 3px 4px", fontSize: 12 }}
              >
                <AvatarBadge color={p.avatarColor} icon={p.avatarIcon} size={20} />
                <span className="lp-wrap">{p.nickname}</span>
                {p.id === myId ? <span style={{ opacity: 0.75 }}>you</span> : null}
              </span>
            ))}
            {view.players.length === 0 ? (
              <span style={{ fontSize: 12, color: "var(--lp-muted)" }}>
                Waiting for operatives to join…
              </span>
            ) : null}
          </div>
        )}
        {myId ? (
          <div className="lp-banner">
            {view.isCompeting ? (
              <>
                <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="lp-wrap">
                  You're in this shootout. Read rival peeks, pick your cover, aim down sights, and
                  lock your shot before the clock runs out.
                </span>
              </>
            ) : (
              <>
                <Eye size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span className="lp-wrap">
                  You're spectating this match. You'll see every reveal live, but you won't submit
                  shots.
                </span>
              </>
            )}
          </div>
        ) : null}
      </section>

      <section className="lp-card">
        <SectionHeading
          icon={<ListChecks size={16} />}
          title="Tactical Cheat Sheet"
          hint="Three quick rules — every exchange resolves simultaneously."
        />
        <div className="lp-cheat-list">
          <CheatRow
            tone="ember"
            icon={<Crosshair size={16} />}
            title={`Direct Hit +${LASTPEEK_SCORING.HIT}`}
            text="Aim at the window you think a rival will peek. Hit the exact window for +2 points."
          />
          <CheatRow
            tone="gold"
            icon={<Flame size={16} />}
            title={`Hot Window +${LASTPEEK_SCORING.HOT_SURVIVE} · Overheated = Blocked`}
            text="Surviving a peek from your golden Hot Window pays +1. Peek the same window twice and it overheats — blocked for an exchange."
          />
          <CheatRow
            tone="jade"
            icon={<ShieldCheck size={16} />}
            title={`Clean Escape +${LASTPEEK_SCORING.CLEAN_ESCAPE} · Overcharge +${LASTPEEK_SCORING.OVERCHARGE_HIT}`}
            text="Survive with nobody tagging you for a Clean Escape +2. Arm Overcharge once per match for a blazing +4 on a direct hit."
          />
        </div>
        <div className="lp-row-wrap" style={{ gap: 6 }}>
          {view.config.hotWindowEnabled ? (
            <span className="lp-chip lp-chip--gold">
              <Flame size={12} /> Hot Window on
            </span>
          ) : (
            <span className="lp-chip lp-chip--neutral">
              <Flame size={12} /> Hot Window off
            </span>
          )}
          {view.config.overchargeEnabled ? (
            <span className="lp-chip lp-chip--danger">
              <Zap size={12} /> 1× Overcharge +4
            </span>
          ) : (
            <span className="lp-chip lp-chip--neutral">
              <Zap size={12} /> Overcharge off
            </span>
          )}
          <span className="lp-chip lp-chip--neutral">
            <Flame size={12} /> {LASTPEEK_SCORING.STREAK_THRESHOLD}-hit streak +
            {LASTPEEK_SCORING.STREAK_BONUS}
          </span>
          <span className="lp-chip lp-chip--neutral lp-tabular">
            <Clock size={12} /> {Math.round(view.config.aimSeconds)}s aim ·{" "}
            {Math.round(view.config.revealSeconds)}s reveal
          </span>
        </div>
      </section>

    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Rival selector                                                             */
/* -------------------------------------------------------------------------- */

function RivalSelector({
  rivals,
  selectedTarget,
  onSelect,
  arena,
}: {
  rivals: readonly LastPeekPlayerPublic[];
  selectedTarget: LastPeekPlayerPublic | null;
  onSelect: (targetId: string) => void;
  arena: LastPeekView["arena"];
}) {
  if (rivals.length === 0) {
    return (
      <div className="lp-empty">
        No sightline targets available this exchange. Sit tight while the host resolves the room.
      </div>
    );
  }

  if (rivals.length === 1 && selectedTarget) {
    const rival = selectedTarget;
    return (
      <section className="lp-card lp-card--tight">
        <span className="lp-kicker">Rival Dossier</span>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
            flexWrap: "wrap",
          }}
        >
          <AvatarBadge color={rival.avatarColor} icon={rival.avatarIcon} size={44} />
          <div style={{ flex: "1 1 150px", minWidth: 0 }}>
            <div className="lp-spread" style={{ gap: 6 }}>
              <span className="lp-wrap" style={{ fontSize: 15.5, fontWeight: 800 }}>
                {rival.nickname}
              </span>
              <span className="lp-chip lp-chip--score lp-tabular">
                <Star size={11} /> {rival.score} pts
              </span>
            </div>
            <div className="lp-row-wrap" style={{ gap: 6, marginTop: 5 }}>
              <span className="lp-kicker">Recent peeks</span>
              <PeekHistoryStrip peeks={rival.recentPeeks} />
              {rival.overheatedWindow !== null ? (
                <span className="lp-chip lp-chip--danger">
                  <Ban size={11} /> {formatWindowShort(rival.overheatedWindow, arena)} blocked
                </span>
              ) : null}
              {rival.hotWindow !== null ? (
                <span className="lp-chip lp-chip--gold">
                  <Flame size={11} /> {formatWindowShort(rival.hotWindow, arena)} +1/+2
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="lp-card lp-card--tight">
      <div className="lp-spread" style={{ gap: 6 }}>
        <span className="lp-kicker">Sightline Targets</span>
        <span className="lp-kicker" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Eye size={11} /> Read their peeks
        </span>
      </div>
      <div
        className={`lp-rival-grid${rivals.length >= 3 ? " lp-rival-grid--many" : ""}`}
        role="group"
        aria-label="Choose a rival to aim at"
      >
        {rivals.map((rival) => {
          const selected = rival.id === selectedTarget?.id;
          return (
            <button
              key={rival.id}
              type="button"
              className="lp-rival-btn"
              aria-pressed={selected}
              aria-label={`${rival.nickname}, ${rival.score} points${
                rival.overheatedWindow !== null
                  ? `, ${windowLetter(rival.overheatedWindow)} blocked`
                  : ""
              }${
                rival.recentPeeks.length > 0
                  ? `, recent peeks ${rival.recentPeeks.slice(-3).map((w) => windowLetter(w)).join(", ")}`
                  : ""
              }`}
              onClick={() => onSelect(rival.id)}
            >
              <span className="lp-rival-head">
                <AvatarBadge color={rival.avatarColor} icon={rival.avatarIcon} size={26} />
                <span
                  className="lp-ellipsis"
                  title={rival.nickname}
                  style={{ flex: 1, fontSize: 12.5, fontWeight: 800, lineHeight: 1.15 }}
                >
                  {rival.nickname}
                </span>
                <span
                  className="lp-tabular"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 900,
                    color: "var(--lp-accent-strong)",
                    flexShrink: 0,
                  }}
                >
                  {rival.score}
                </span>
              </span>
              <span className="lp-rival-meta">
                <span className="lp-rival-chip">
                  <span className="lp-rival-chip__key">Last:</span>
                  <PeekHistoryStrip peeks={rival.recentPeeks} size="sm" />
                </span>
                {rival.overheatedWindow !== null ? (
                  <span className="lp-cover-badge lp-cover-badge--overheated">
                    <Ban size={9} /> Blocked {windowLetter(rival.overheatedWindow)}
                  </span>
                ) : null}
                {rival.hotWindow !== null ? (
                  <span className="lp-cover-badge lp-cover-badge--hot">
                    <Flame size={9} /> Hot {windowLetter(rival.hotWindow)}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Cover selector                                                             */
/* -------------------------------------------------------------------------- */

function CoverSelector({
  arena,
  overheated,
  hot,
  selected,
  disabled,
  onSelect,
}: {
  arena: LastPeekView["arena"];
  overheated: WindowIndex | null;
  hot: WindowIndex | null;
  selected: WindowIndex | null;
  disabled: boolean;
  onSelect: (windowIdx: WindowIndex) => void;
}) {
  return (
    <section className="lp-card lp-card--tight">
      <div className="lp-spread" style={{ gap: 6 }}>
        <span className="lp-kicker" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Shield size={12} /> Your Cover Window
        </span>
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--lp-muted)" }}>
          {overheated !== null
            ? `${formatWindowShort(overheated, arena)} is overheated`
            : "Pick where you peek from"}
        </span>
      </div>
      <div className="lp-cover-grid" role="group" aria-label="Choose your cover window">
        {[0, 1, 2].map((raw) => {
          const idx = raw as WindowIndex;
          const isOverheated = overheated === idx;
          const isHot = hot === idx;
          const isSelected = selected === idx;
          const label = formatWindowShort(idx, arena);
          const blocked = disabled || isOverheated;
          return (
            <button
              key={idx}
              type="button"
              className={`lp-cover-btn${isHot ? " lp-cover-btn--hot" : ""}${
                isOverheated ? " lp-cover-btn--overheated" : ""
              }`}
              disabled={blocked}
              aria-pressed={isSelected}
              aria-label={`${windowLetter(idx)} — ${label}${
                isOverheated
                  ? " (overheated, unavailable)"
                  : isHot
                    ? " (hot bonus window, +1 to +2)"
                    : ""
              }`}
              onClick={() => {
                if (blocked) return;
                onSelect(idx);
                playTacticalSfx("snap");
              }}
            >
              <span className="lp-cover-letter">{windowLetter(idx)}</span>
              <span className="lp-cover-label">{label}</span>
              {isOverheated ? (
                <span className="lp-cover-badge lp-cover-badge--overheated">
                  <Lock size={9} /> Overheated
                </span>
              ) : isSelected ? (
                <span className="lp-cover-badge lp-cover-badge--selected">
                  <Check size={9} /> Cover
                </span>
              ) : isHot ? (
                <span className="lp-cover-badge lp-cover-badge--hot">
                  <Flame size={9} /> +1 / +2 Hot
                </span>
              ) : (
                <span className="lp-cover-badge">Pick</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal escape strip                                                        */
/* -------------------------------------------------------------------------- */

function resolveEscapeStatus(
  escape: LastPeekEscapeOutcome | null,
  incoming: readonly LastPeekShotOutcome[],
  gotHit: boolean,
  arena: LastPeekView["arena"],
): {
  tone: "jade" | "gold" | "ember" | "neutral";
  title: string;
  detail: string;
  icon: ReactNode;
} {
  if (gotHit) {
    const hits = incoming.filter((s) => s.hit);
    const names = hits.map((s) => s.attackerName).join(", ");
    return {
      tone: "ember",
      title: hits.length > 1 ? `TAGGED ×${hits.length}` : "TAGGED",
      detail: names
        ? `${names} read your ${formatWindowShort(escape?.peekWindow ?? hits[0]?.targetActualWindow ?? 0, arena)} cover.`
        : "A rival nailed your cover window.",
      icon: <XCircle size={18} />,
    };
  }
  if (escape?.cleanEscape) {
    return {
      tone: "jade",
      title: `CLEAN ESCAPE +${escape.bonusPoints > 0 ? escape.bonusPoints : LASTPEEK_SCORING.CLEAN_ESCAPE}`,
      detail: `You peeked ${formatWindowShort(escape.peekWindow, arena)} and nobody tagged you.`,
      icon: <ShieldCheck size={18} />,
    };
  }
  if (escape?.hotWindow && escape.bonusPoints > 0) {
    return {
      tone: "gold",
      title: `HOT SURVIVAL +${escape.bonusPoints}`,
      detail: `You held the golden ${formatWindowShort(escape.peekWindow, arena)} window and survived.`,
      icon: <Flame size={18} />,
    };
  }
  if (incoming.length > 0) {
    const names = incoming.map((s) => s.attackerName).join(", ");
    return {
      tone: "jade",
      title: "DODGED!",
      detail: `${names} fired at you and missed your ${formatWindowShort(escape?.peekWindow ?? 0, arena)} cover.`,
      icon: <ShieldCheck size={18} />,
    };
  }
  if (escape?.hotWindow) {
    return {
      tone: "gold",
      title: "HOT WINDOW HELD",
      detail: `No one fired at your golden ${formatWindowShort(escape.peekWindow, arena)} window.`,
      icon: <Flame size={18} />,
    };
  }
  if (escape) {
    return {
      tone: "neutral",
      title: "IN COVER",
      detail: `You peeked ${formatWindowShort(escape.peekWindow, arena)}. No incoming fire this exchange.`,
      icon: <Eye size={18} />,
    };
  }
  return {
    tone: "neutral",
    title: "NO INCOMING FIRE",
    detail: "Nobody aimed at you this exchange.",
    icon: <Eye size={18} />,
  };
}

/* -------------------------------------------------------------------------- */
/* Podium                                                                     */
/* -------------------------------------------------------------------------- */

function PodiumPanel({
  view,
  dispatch,
  myId,
}: {
  view: LastPeekView;
  dispatch: (action: LastPeekAction) => void;
  myId: string | null;
}) {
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
    <div className="lp-stack">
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
          style={{ color: noPointsScored ? "var(--lp-muted)" : "var(--lp-gold-text)" }}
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
              style={{ fontSize: 27, fontWeight: 900, lineHeight: 1.08 }}
            >
              {championTeams.map((team) => team.name).join(" & ")}
            </div>
            {championTeams.map((team) => {
              const members = team.memberIds
                .map((id) => view.players.find((player) => player.id === id))
                .filter((player): player is LastPeekPlayerPublic => Boolean(player));
              return (
                <div
                  key={team.teamId}
                  className="lp-stack"
                  style={{ gap: 6, alignItems: "center" }}
                >
                  <div className="lp-tabular" style={{ fontSize: 14, fontWeight: 800 }}>
                    {team.score} pts · {team.hits} hits · {team.dodges} dodges
                  </div>
                  {members.length > 0 ? (
                    <div className="lp-row-wrap" style={{ gap: 6, justifyContent: "center" }}>
                      {members.map((member) => (
                        <span
                          key={`${team.teamId}-${member.id}`}
                          className="lp-chip lp-chip--gold"
                          style={{ padding: "2px 9px 2px 4px", fontSize: 11.5 }}
                        >
                          <AvatarBadge
                            color={member.avatarColor}
                            icon={member.avatarIcon}
                            size={20}
                          />
                          <span className="lp-wrap">{member.nickname}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </>
        ) : soloLeader ? (
          <>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <AvatarBadge
                color={soloLeader.avatarColor}
                icon={soloLeader.avatarIcon}
                size={48}
              />
              <div
                className="lp-display lp-wrap"
                style={{ fontSize: 27, fontWeight: 900, lineHeight: 1.08, textAlign: "left" }}
              >
                {soloLeader.nickname}
              </div>
            </div>
            <div className="lp-tabular" style={{ fontSize: 14, fontWeight: 800 }}>
              {soloLeader.score} pts · {soloLeader.hits} hits · {soloLeader.dodges} dodges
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

      {view.teamStandings.length > 0 ? (
        <section className="lp-stack" style={{ gap: 8 }}>
          <div className="lp-row" style={{ gap: 7 }}>
            <Trophy size={16} color="var(--lp-gold-text)" />
            <span className="lp-kicker">Team Totals</span>
          </div>
          <TeamStandingsCards teams={view.teamStandings} players={view.players} myId={myId} />
        </section>
      ) : null}

      {view.awards.length > 0 ? (
        <section className="lp-stack" style={{ gap: 8 }}>
          <div className="lp-row" style={{ gap: 7 }}>
            <Award size={16} color="var(--lp-gold-text)" />
            <span className="lp-title">Match Awards</span>
          </div>
          <div className="lp-award-grid">
            {view.awards.map((award: LastPeekAward) => (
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
            {view.players.length} {view.players.length === 1 ? "operative" : "operatives"}
          </span>
        </div>
        <div className="lp-standings-list">
          {standingRows.map((player) => (
            <div
              key={player.id}
              className={`lp-standing-row${player.id === myId ? " lp-standing-row--me" : ""}`}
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
                    {player.id === myId ? " (You)" : ""}
                  </span>
                  <span className="lp-tabular" style={{ fontSize: 14, fontWeight: 900 }}>
                    {player.score} pts
                  </span>
                </div>
                <div className="lp-row-wrap" style={{ gap: 5, marginTop: 3 }}>
                  <span
                    className="lp-tabular"
                    style={{ fontSize: 11, fontWeight: 700, color: "var(--lp-muted)" }}
                  >
                    {player.hits} hits · {player.dodges} dodges · {player.hotSurvivals} hot
                  </span>
                  {player.teamName ? (
                    <span
                      className="lp-chip lp-chip--neutral"
                      style={{ padding: "1px 7px", fontSize: 10 }}
                    >
                      {player.teamName}
                    </span>
                  ) : null}
                  {player.overchargeHits > 0 ? (
                    <span
                      className="lp-chip lp-chip--gold"
                      style={{ padding: "1px 7px", fontSize: 10 }}
                    >
                      <Zap size={10} /> {player.overchargeHits} OC
                    </span>
                  ) : null}
                  {player.bestStreak >= LASTPEEK_SCORING.STREAK_THRESHOLD ? (
                    <span
                      className="lp-chip lp-chip--danger"
                      style={{ padding: "1px 7px", fontSize: 10 }}
                    >
                      <Flame size={10} /> {player.bestStreak} streak
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {view.canActAsGm && !view.isModerating ? (
        <button
          type="button"
          className="lp-btn lp-btn-primary"
          onClick={() => {
            playTacticalSfx("lock");
            dispatch({ type: "gm_rematch" });
          }}
          style={{ width: "100%", minHeight: 54, fontSize: 16, borderRadius: 16 }}
        >
          <RotateCw size={18} /> Rematch
        </button>
      ) : (
        <div className="lp-banner" role="status">
          <Hourglass size={15} style={{ flexShrink: 0 }} />
          <span className="lp-wrap">Waiting for the host to call a rematch or return to the lobby.</span>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Player view                                                                */
/* -------------------------------------------------------------------------- */

export function LastPeekPlayerView({
  view,
  timers,
  dispatch,
  serverNow,
  onOpenLeaderboard,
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
  const timer = useLastPeekTimer(
    timers,
    serverNow,
    timerId,
    fallbackSeconds,
    phaseLive,
    view.paused,
  );

  const playerById = useMemo(
    () => new Map(view.players.map((player) => [player.id, player])),
    [view.players],
  );
  const myPlayer = view.myId ? (playerById.get(view.myId) ?? null) : null;
  const rivals = useMemo(() => {
    const list: LastPeekPlayerPublic[] = [];
    for (const id of view.sightlineTargetIds) {
      const player = playerById.get(id);
      if (player) list.push(player);
    }
    return list;
  }, [playerById, view.sightlineTargetIds]);

  /* --------------------------- Aiming selections -------------------------- */

  const initialTargetId =
    view.myChoice?.targetId && view.sightlineTargetIds.includes(view.myChoice.targetId)
      ? view.myChoice.targetId
      : (view.sightlineTargetIds[0] ?? null);
  const initialTarget = initialTargetId ? (playerById.get(initialTargetId) ?? null) : null;

  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(initialTargetId);
  const [peekWindow, setPeekWindow] = useState<WindowIndex | null>(
    () => view.myChoice?.peekWindow ?? suggestCover(view.myOverheatedWindow, view.myHotWindow),
  );
  const [aimWindow, setAimWindow] = useState<WindowIndex | null>(
    () => view.myChoice?.aimWindow ?? suggestAim(initialTarget),
  );
  const [overchargeArmed, setOverchargeArmed] = useState<boolean>(
    () => view.myChoice?.overcharge ?? false,
  );
  const [aimWarning, setAimWarning] = useState<string | null>(null);
  const aimWarningTimerRef = useRef<number | null>(null);
  const lastTargetIdRef = useRef<string | null>(initialTargetId);
  const skipTargetSyncRef = useRef(false);

  const showAimWarning = (message: string) => {
    setAimWarning(message);
    if (aimWarningTimerRef.current !== null) {
      window.clearTimeout(aimWarningTimerRef.current);
    }
    aimWarningTimerRef.current = window.setTimeout(() => {
      aimWarningTimerRef.current = null;
      setAimWarning(null);
    }, 2200);
  };

  useEffect(
    () => () => {
      if (aimWarningTimerRef.current !== null) {
        window.clearTimeout(aimWarningTimerRef.current);
      }
    },
    [],
  );

  const selectedTarget =
    rivals.find((rival) => rival.id === selectedTargetId) ?? rivals[0] ?? null;

  const exchangeResetKey = `${view.phase}:${view.exchangeNumber}`;
  const lastResetRef = useRef(exchangeResetKey);
  useEffect(() => {
    if (lastResetRef.current === exchangeResetKey) return;
    lastResetRef.current = exchangeResetKey;
    const choice = view.myChoice;
    const nextTargetId =
      choice?.targetId && view.sightlineTargetIds.includes(choice.targetId)
        ? choice.targetId
        : (view.sightlineTargetIds[0] ?? null);
    const nextTarget = nextTargetId ? (playerById.get(nextTargetId) ?? null) : null;
    lastTargetIdRef.current = nextTargetId;
    skipTargetSyncRef.current = true;
    setSelectedTargetId(nextTargetId);
    setPeekWindow(
      choice?.peekWindow ?? suggestCover(view.myOverheatedWindow, view.myHotWindow),
    );
    setAimWindow(choice?.aimWindow ?? suggestAim(nextTarget));
    setOverchargeArmed(choice?.overcharge ?? false);
    setAimWarning(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeResetKey]);

  useEffect(() => {
    if (skipTargetSyncRef.current) {
      skipTargetSyncRef.current = false;
      return;
    }
    if (!selectedTarget) return;
    const targetId = selectedTarget.id;
    const changed = lastTargetIdRef.current !== targetId;
    lastTargetIdRef.current = targetId;
    setAimWindow((prev) => {
      if (changed) return suggestAim(selectedTarget);
      if (prev === null || isWindowOverheated(prev, selectedTarget.overheatedWindow)) {
        return suggestAim(selectedTarget);
      }
      return prev;
    });
    if (changed) setAimWarning(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedTarget?.id,
    selectedTarget?.overheatedWindow,
    selectedTarget?.hotWindow,
    exchangeResetKey,
  ]);

  const sightlineKey = view.sightlineTargetIds.join(",");
  useEffect(() => {
    setSelectedTargetId((prev) => {
      if (prev && view.sightlineTargetIds.includes(prev)) return prev;
      if (view.myChoice && view.sightlineTargetIds.includes(view.myChoice.targetId)) {
        return view.myChoice.targetId;
      }
      return view.sightlineTargetIds[0] ?? null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sightlineKey]);

  /* ------------------------------ Reveal SFX ------------------------------ */

  const revealSoundKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (view.phase !== "reveal" || !view.lastResolution) return;
    const resolution = view.lastResolution;
    const key = `${view.exchangeNumber}:${resolution.exchangeNumber}`;
    if (revealSoundKeyRef.current === key) return;
    revealSoundKeyRef.current = key;
    if (!view.myId) return;
    const myShot = resolution.shots.find((shot) => shot.attackerId === view.myId);
    if (!myShot) return;
    playTacticalSfx("fire");
    const revealToneTimer = window.setTimeout(() => {
      playTacticalSfx(myShot.hit ? "hit" : "dodge");
    }, 230);
    return () => window.clearTimeout(revealToneTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.phase, view.exchangeNumber, view.lastResolution, view.myId]);

  /* ------------------------------- Actions -------------------------------- */

  const canInteractAim = view.canSubmit && view.isCompeting && !view.peekBlocked;
  const lockedChoice = view.myChoice;
  const validChoice =
    peekWindow !== null &&
    !isWindowOverheated(peekWindow, view.myOverheatedWindow) &&
    aimWindow !== null &&
    selectedTarget !== null &&
    !isWindowOverheated(aimWindow, selectedTarget.overheatedWindow);
  const hasPendingChanges =
    !lockedChoice ||
    lockedChoice.peekWindow !== peekWindow ||
    lockedChoice.aimWindow !== aimWindow ||
    lockedChoice.targetId !== selectedTarget?.id ||
    lockedChoice.overcharge !== overchargeArmed;
  const canSubmitNow = canInteractAim && validChoice && selectedTarget !== null;
  const lockedLoaded = Boolean(lockedChoice) && !hasPendingChanges;
  const isSittingOut =
    view.isCompeting &&
    view.sightlineTargetIds.length === 0 &&
    !view.peekBlocked &&
    !view.paused;

  const handleLockShot = () => {
    if (!canSubmitNow || !validChoice || peekWindow === null || aimWindow === null) return;
    if (!selectedTarget) return;
    dispatch({
      type: "submit_shot",
      peekWindow,
      targetId: selectedTarget.id,
      aimWindow,
      overcharge: overchargeArmed,
    });
    playTacticalSfx("lock");
  };

  const lockLabel = (() => {
    if (lockedLoaded) return "LOCKED & LOADED";
    if (lockedChoice && canSubmitNow) return "LOCKED — UPDATE SHOT";
    if (view.peekBlocked) return "PEEK BLOCKED";
    if (view.paused) return "PAUSED";
    if (!view.isCompeting) return "SPECTATING";
    if (lockedChoice) return "LOCKED";
    if (peekWindow === null) return "PICK COVER";
    if (
      aimWindow === null ||
      (selectedTarget !== null &&
        isWindowOverheated(aimWindow, selectedTarget.overheatedWindow))
    ) {
      return "AIM AT A WINDOW";
    }
    return "LOCK SHOT";
  })();

  const lockSub = (() => {
    if (lockedLoaded) {
      return `${view.lockedCount}/${Math.max(view.activeCount, view.lockedCount || 1)} ready`;
    }
    if (lockedChoice && canSubmitNow) return "Tap to send your changes";
    if (view.peekBlocked) return "Host peek protection this exchange";
    if (view.paused) return "Clock is paused";
    if (!view.isCompeting) return "Watching this shootout";
    if (lockedChoice) {
      return `${view.lockedCount}/${Math.max(view.activeCount, view.lockedCount || 1)} ready · locked in`;
    }
    if (peekWindow !== null && aimWindow !== null && selectedTarget) {
      return `${overchargeArmed ? "OVERCHARGE +4 · " : ""}Peek ${windowLetter(peekWindow)} → Aim ${windowLetter(aimWindow)} at ${selectedTarget.nickname}`;
    }
    if (peekWindow !== null) return "Tap a rival window to aim";
    return "Pick a cover window first";
  })();

  const reveal = view.lastResolution;
  const myShot =
    reveal && view.myId
      ? (reveal.shots.find((shot) => shot.attackerId === view.myId) ?? null)
      : null;
  const revealTargetPlayer = myShot ? (playerById.get(myShot.targetId) ?? null) : null;
  const revealOutcome: ArenaRevealOutcome | null = myShot
    ? {
        aimWindow: myShot.aimWindow,
        targetWindow: myShot.targetActualWindow,
        hit: myShot.hit,
        overcharged: myShot.overcharged,
        pointsAwarded: myShot.pointsAwarded,
        targetName: myShot.targetName,
        targetAvatarColor: revealTargetPlayer?.avatarColor ?? "terracotta",
        targetAvatarIcon: revealTargetPlayer?.avatarIcon ?? "op_shade",
      }
    : null;
  const satOutExchange =
    myShot === null &&
    reveal !== null &&
    view.myId !== null &&
    (reveal.scoreDeltas[view.myId] === undefined ||
      view.sightlineTargetIds.length === 0);

  /* -------------------------------- Render -------------------------------- */

  return (
    <div className="lp-scope lp-view-root" style={{ fontFamily: FONT_STACK }}>
      <TopHud
        view={view}
        timer={timer}
        myPlayer={myPlayer}
        onOpenLeaderboard={onOpenLeaderboard}
      />

      {view.phase === "briefing" ? <BriefingPanel view={view} dispatch={dispatch} /> : null}

      {view.phase === "aiming" ? (
        <div className="lp-stack">
          {view.paused ? (
            <div className="lp-banner lp-banner--gold" role="status">
              <Pause size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800 }}>Exchange paused</div>
                <div style={{ fontWeight: 600, fontSize: 11.5, marginTop: 2 }}>
                  The host froze the clock. Sit tight — controls unlock the moment play resumes.
                </div>
              </div>
            </div>
          ) : null}

          {view.peekBlocked ? (
            <div className="lp-banner lp-banner--ember" role="alert">
              <Eye size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800 }}>Host peek protection active</div>
                <div style={{ fontWeight: 600, fontSize: 11.5, marginTop: 2 }}>
                  You viewed the moderator's intel this exchange, so you sit this shot out.
                </div>
              </div>
            </div>
          ) : null}

          {!view.isCompeting ? (
            <div className="lp-banner" role="status">
              <Eye size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span className="lp-wrap">
                You're spectating this match — no shot to submit this exchange.
              </span>
            </div>
          ) : null}

          {isSittingOut ? (
            <div className="lp-banner lp-banner--gold" role="status">
              <Hourglass size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800 }}>
                  Joining on Exchange {view.exchangeNumber + 1} — watch this exchange play out!
                </div>
                <div style={{ fontWeight: 600, fontSize: 11.5, marginTop: 2 }}>
                  You'll get your sightline and cover window on the next exchange.
                </div>
              </div>
            </div>
          ) : (
            <>
              <RivalSelector
                rivals={rivals}
                selectedTarget={selectedTarget}
                onSelect={(targetId) => {
                  if (targetId === selectedTarget?.id) return;
                  const rival = playerById.get(targetId) ?? null;
                  lastTargetIdRef.current = targetId;
                  setSelectedTargetId(targetId);
                  setAimWindow(suggestAim(rival));
                  setAimWarning(null);
                  playTacticalSfx("snap");
                }}
                arena={view.arena}
              />

          <ArenaScene
            arena={view.arena}
            mode="aim"
            target={selectedTarget}
            aimedWindow={aimWindow}
            peekWindow={peekWindow}
            overchargeArmed={overchargeArmed}
            interactive={canInteractAim}
            blockedWindow={selectedTarget?.overheatedWindow ?? null}
            onBlockedAim={() => showAimWarning("Overheated — rival can't peek here")}
            onAimWindowChange={(idx) => {
              if (!canInteractAim) return;
              if (selectedTarget && isWindowOverheated(idx, selectedTarget.overheatedWindow)) {
                showAimWarning("Overheated — rival can't peek here");
                return;
              }
              setAimWarning(null);
              setAimWindow(idx);
            }}
          />

          {aimWarning ? (
            <div
              className="lp-banner lp-banner--ember"
              role="status"
              aria-live="polite"
              style={{
                padding: "7px 10px",
                alignItems: "center",
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              <Ban size={14} style={{ flexShrink: 0 }} />
              <span className="lp-wrap" style={{ minWidth: 0 }}>
                {aimWarning}
              </span>
            </div>
          ) : null}

          <CoverSelector
            arena={view.arena}
            overheated={view.myOverheatedWindow}
            hot={view.myHotWindow}
            selected={peekWindow}
            disabled={!canInteractAim}
            onSelect={(idx) => setPeekWindow(idx)}
          />

          {lockedChoice ? (
            <div className="lp-banner lp-banner--jade" role="status" style={{ padding: "8px 10px" }}>
              <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="lp-wrap" style={{ minWidth: 0, fontSize: 12 }}>
                <span style={{ fontWeight: 800 }}>Shot locked:</span> Peek{" "}
                {formatWindowShort(lockedChoice.peekWindow, view.arena)} · Aim{" "}
                {formatWindowShort(lockedChoice.aimWindow, view.arena)} at{" "}
                {playerById.get(lockedChoice.targetId)?.nickname ?? "rival"}
                {lockedChoice.overcharge ? " · Overcharge +4" : ""} ·{" "}
                <span className="lp-tabular">
                  {view.lockedCount}/{view.activeCount || view.players.length} ready
                </span>
              </div>
            </div>
          ) : null}

          <div className="lp-tactical-bar">
            {view.config.overchargeEnabled && view.isCompeting ? (
              view.myOverchargeAvailable || (view.myChoice?.overcharge ?? false) ? (
                <button
                  type="button"
                  className={`lp-overcharge-btn${overchargeArmed ? " lp-overcharge-btn--armed" : ""}`}
                  aria-pressed={overchargeArmed}
                  aria-label="Toggle Overcharge for a plus four hit"
                  disabled={!canInteractAim || !view.myOverchargeAvailable}
                  onClick={() => {
                    if (!canInteractAim || !view.myOverchargeAvailable) return;
                    const next = !overchargeArmed;
                    setOverchargeArmed(next);
                    if (next) playTacticalSfx("overcharge");
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Zap size={15} /> {overchargeArmed ? "ARMED" : "OVERCHARGE"}
                  </span>
                  <span className="lp-overcharge-sub">+4 HIT</span>
                </button>
              ) : (
                <div className="lp-overcharge-btn lp-overcharge-btn--used" aria-label="Overcharge used">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Zap size={15} /> OVERCHARGE
                  </span>
                  <span className="lp-overcharge-sub">USED</span>
                </div>
              )
            ) : null}

            <button
              type="button"
              className={`lp-btn lp-lock-btn ${
                lockedLoaded
                  ? "lp-btn-jade lp-lock-btn--locked"
                  : lockedChoice && canSubmitNow
                    ? "lp-btn-gold lp-lock-btn--update"
                    : "lp-btn-primary"
              }`}
              disabled={!canSubmitNow || lockedLoaded}
              aria-live="polite"
              onClick={handleLockShot}
            >
              <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  {lockedLoaded ? (
                    <Lock size={17} />
                  ) : lockedChoice && canSubmitNow ? (
                    <RotateCw size={16} />
                  ) : overchargeArmed ? (
                    <Zap size={18} />
                  ) : (
                    <Crosshair size={18} />
                  )}
                  {lockLabel}
                </span>
                <span className="lp-lock-btn__sub">{lockSub}</span>
              </span>
            </button>
          </div>
            </>
          )}

          {view.canActAsGm && !view.isModerating ? (
            <section className="lp-gm-bar" aria-label="Host controls">
              <span className="lp-kicker" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Sparkles size={11} /> Host Controls
              </span>
              <div className="lp-row-wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="lp-btn lp-btn-ghost"
                  onClick={() => dispatch({ type: "gm_pause_toggle" })}
                  style={{ flex: "1 1 88px", fontSize: 12.5 }}
                >
                  {view.paused ? <Play size={14} /> : <Pause size={14} />}
                  {view.paused ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  className="lp-btn lp-btn-gold"
                  disabled={view.paused}
                  onClick={() => {
                    playTacticalSfx("lock");
                    dispatch({ type: "gm_force_fire", expectedExchange: view.exchangeNumber });
                  }}
                  style={{ flex: "1 1 96px", fontSize: 12.5 }}
                >
                  <Zap size={14} /> Fire Now
                </button>
                <ConfirmActionButton
                  label="End Match"
                  confirmLabel="Tap again to end"
                  icon={<X size={14} />}
                  resetKey={exchangeResetKey}
                  onConfirm={() => dispatch({ type: "gm_end_match" })}
                  style={{ flex: "1 1 96px" }}
                />
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {view.phase === "reveal" ? (
        <div className="lp-stack">
          <ArenaScene
            arena={view.arena}
            mode="reveal"
            target={revealTargetPlayer}
            aimedWindow={myShot?.aimWindow ?? null}
            peekWindow={myEscapePeek(reveal, view.myId) ?? null}
            reveal={revealOutcome}
          />

          {reveal ? (
            <>
              {myShot ? (
                <div
                  className={`lp-banner ${
                    myShot.hit ? "lp-banner--jade" : "lp-banner--dark"
                  }`}
                >
                  {myShot.hit ? (
                    <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <XCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  )}
                  <div className="lp-wrap" style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800 }}>
                      {myShot.hit
                        ? `${myShot.overcharged ? "Overcharge hit" : "Direct hit"} on ${myShot.targetName} +${myShot.pointsAwarded}`
                        : `Missed ${myShot.targetName}`}
                      {myShot.mutualCrossfire ? " · Mutual crossfire!" : ""}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 11.5, marginTop: 2 }}>
                      You aimed {formatWindowShort(myShot.aimWindow, view.arena)} ·{" "}
                      {myShot.targetName} peeked{" "}
                      {formatWindowShort(myShot.targetActualWindow, view.arena)}
                      {myShot.streakBonus > 0 ? ` · +${myShot.streakBonus} streak bonus` : ""}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="lp-banner">
                  <Eye size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span className="lp-wrap">
                    {satOutExchange
                      ? "You sat this exchange out — you're locked in for the next one!"
                      : "You didn't submit a shot this exchange."}
                  </span>
                </div>
              )}

              <ArenaHighlightBanner
                headline={reveal.highlight.headline}
                subline={reveal.highlight.subline}
              />

              {view.canActAsGm && !view.isModerating ? (
                <section className="lp-reveal-action-bar" aria-label="Host reveal controls">
                  <button
                    type="button"
                    className="lp-btn lp-btn-primary"
                    disabled={view.paused}
                    onClick={() =>
                      dispatch({
                        type: "gm_next_exchange",
                        expectedExchange: reveal.exchangeNumber,
                      })
                    }
                    style={{ flex: "1 1 170px", minHeight: 52, fontSize: 15.5 }}
                  >
                    <ArrowRight size={18} /> Next Exchange
                  </button>
                  <ConfirmActionButton
                    label="End Match"
                    confirmLabel="Tap again to end match"
                    icon={<X size={14} />}
                    resetKey={exchangeResetKey}
                    onConfirm={() => dispatch({ type: "gm_end_match" })}
                    style={{ flex: "0 1 120px", minHeight: 52 }}
                  />
                </section>
              ) : (
                <div className="lp-banner" role="status">
                  <Hourglass size={15} style={{ flexShrink: 0 }} />
                  <span className="lp-wrap">
                    Next exchange loads when the host advances
                    {view.config.autoAdvance
                      ? " — or automatically when the reveal clock hits 0s."
                      : "."}
                  </span>
                </div>
              )}

              <IncomingFireStrip
                view={view}
                reveal={reveal}
              />

              <section className="lp-card lp-card--tight">
                <div className="lp-spread">
                  <span className="lp-kicker">Scoreboard Deltas</span>
                  <span className="lp-kicker lp-tabular">
                    Exchange {reveal.exchangeNumber}
                  </span>
                </div>
                <div className="lp-delta-strip">
                  {view.players.map((player) => {
                    const delta = reveal.scoreDeltas[player.id] ?? 0;
                    return (
                      <span
                        key={player.id}
                        className={`lp-delta-pill${
                          delta > 0 ? " lp-delta-pill--positive" : ""
                        }${player.id === view.myId ? " lp-delta-pill--me" : ""}`}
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
                        <span
                          className="lp-tabular"
                          style={{ opacity: 0.72, fontSize: 10.5 }}
                        >
                          {player.score}
                        </span>
                      </span>
                    );
                  })}
                </div>
                {view.mode === "teams" && view.teamStandings.length > 0 ? (
                  <>
                    <div className="lp-kicker" style={{ marginTop: 4 }}>
                      Squad Totals
                    </div>
                    <TeamStandingsCards
                      teams={view.teamStandings}
                      players={view.players}
                      myId={view.myId}
                      showDeltas
                      scoreDeltas={reveal.teamScoreDeltas}
                    />
                  </>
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
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            (timer.remainingMs / Math.max(1, timer.totalMs)) * 100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ) : null}

            </>
          ) : (
            <div className="lp-empty">Resolving exchange…</div>
          )}
        </div>
      ) : null}

      {view.phase === "podium" ? (
        <PodiumPanel view={view} dispatch={dispatch} myId={view.myId} />
      ) : null}
    </div>
  );
}

function myEscapePeek(
  reveal: LastPeekView["lastResolution"],
  myId: string | null,
): WindowIndex | null {
  if (!reveal || !myId) return null;
  const escape = reveal.escapes.find((entry) => entry.participantId === myId);
  return escape?.peekWindow ?? null;
}

function ArenaHighlightBanner({
  headline,
  subline,
}: {
  headline: string;
  subline: string;
}) {
  return (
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
          Arena Highlight
        </div>
        <h3 className="lp-highlight-headline lp-wrap">{headline}</h3>
        <p className="lp-highlight-subline lp-wrap">{subline}</p>
      </div>
    </section>
  );
}

function IncomingFireStrip({
  view,
  reveal,
}: {
  view: LastPeekView;
  reveal: NonNullable<LastPeekView["lastResolution"]>;
}) {
  const myId = view.myId;
  const myEscape = myId
    ? (reveal.escapes.find((entry) => entry.participantId === myId) ?? null)
    : null;
  const incoming = myId
    ? reveal.shots.filter((shot) => shot.targetId === myId)
    : [];
  const gotHit = incoming.some((shot) => shot.hit);
  const status = resolveEscapeStatus(myEscape, incoming, gotHit, view.arena);
  const toneClass =
    status.tone === "jade"
      ? " lp-escape-card--jade"
      : status.tone === "gold"
        ? " lp-escape-card--gold"
        : status.tone === "ember"
          ? " lp-escape-card--ember"
          : "";

  if (!myId) {
    return (
      <div className="lp-banner">
        <Eye size={15} style={{ flexShrink: 0, marginTop: 1 }} />
        <span className="lp-wrap">Spectating — incoming fire is tracked for competing players.</span>
      </div>
    );
  }

  return (
    <div className="lp-stack" style={{ gap: 8 }}>
      <section className={`lp-escape-card${toneClass}`} aria-label="Incoming fire result">
        <span
          aria-hidden="true"
          style={{
            width: 36,
            height: 36,
            borderRadius: 11,
            background: "rgba(255,255,255,0.45)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "inherit",
          }}
        >
          {status.icon}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="lp-kicker" style={{ color: "inherit", opacity: 0.78 }}>
            Incoming Fire
          </div>
          <div
            className="lp-display lp-wrap"
            style={{ fontSize: 19, fontWeight: 900, lineHeight: 1.15 }}
          >
            {status.title}
          </div>
          <div
            className="lp-wrap"
            style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.4, marginTop: 2 }}
          >
            {status.detail}
          </div>
        </div>
      </section>

      {incoming.length > 0 ? (
        <div className="lp-incoming-list">
          {incoming.map((shot, index) => (
            <span
              key={`${shot.attackerId}:${index}`}
              className={`lp-chip lp-chip--wrap lp-incoming-shot ${
                shot.hit ? "lp-chip--danger" : "lp-chip--jade"
              }`}
            >
              <Crosshair size={12} aria-hidden="true" />
              <span className="lp-incoming-shot__body">
                <span className="lp-ellipsis lp-incoming-shot__name">
                  {shot.attackerName}
                </span>
                <span className="lp-incoming-shot__detail">
                  aimed {formatWindowShort(shot.aimWindow, view.arena)}
                  {shot.hit
                    ? " → HIT"
                    : ` → missed (you: ${formatWindowShort(shot.targetActualWindow, view.arena)})`}
                  {shot.overcharged ? " · OC" : ""}
                </span>
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const PlayerView = LastPeekPlayerView;
export default LastPeekPlayerView;
