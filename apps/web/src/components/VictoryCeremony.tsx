import {
  AVATAR_COLORS,
  AVATAR_COLOR_IDS,
  DEFAULT_AVATAR_COLOR_ID,
  DEFAULT_AVATAR_ICON_ID,
  TEAM_PRESETS,
} from "@raucous/shared";
import type {
  AvatarColorId,
  AvatarIconId,
  LeaderboardSnapshot,
  SessionLeaderboardEntry,
} from "@raucous/shared";
import {
  ArrowLeft,
  Crown,
  Flame,
  ListOrdered,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Trophy,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { JSX } from "react";

import { ConfettiBurst } from "./ConfettiBurst";
import { AvatarBadge } from "./ui";

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

export interface VictoryCeremonyProps {
  gameName: string;
  leaderboard: LeaderboardSnapshot | null;
  sessionLeaderboard: SessionLeaderboardEntry[];
  isGm: boolean;
  dark?: boolean;
  onRematch?: () => void;
  onSpinNext?: () => void;
  onBackToLobby?: () => void;
  onOpenScores?: () => void;
  /** Crisp explanation for why Rematch is unavailable (e.g. too few competing players). */
  rematchBlockedReason?: string | null;
  /** Moderating GM can flip to Playing and immediately rematch in one tap. */
  canSwitchToPlayingToRematch?: boolean;
  onSwitchToPlayingAndRematch?: () => void;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export function asAvatarColor(value: string | undefined): AvatarColorId {
  if (!value) return DEFAULT_AVATAR_COLOR_ID;
  const trimmed = value.trim();
  if ((AVATAR_COLOR_IDS as readonly string[]).includes(trimmed)) {
    return trimmed as AvatarColorId;
  }
  const normalized = trimmed.toLowerCase();
  for (const color of AVATAR_COLORS) {
    if (color.hex.toLowerCase() === normalized) return color.id;
  }
  for (const preset of TEAM_PRESETS) {
    if (preset.hex.toLowerCase() === normalized) return preset.colorId;
  }
  return DEFAULT_AVATAR_COLOR_ID;
}

export interface PodiumRankDisplay {
  numeral: string;
  label: string;
}

/** Derives the pedestal numeral and label from the leaderboard entry's rank. */
export function podiumRankDisplay({
  rank,
  place,
  tiedRank = false,
  coWinner = false,
  scoreless = false,
}: {
  rank: number;
  place: 1 | 2 | 3;
  tiedRank?: boolean;
  coWinner?: boolean;
  scoreless?: boolean;
}): PodiumRankDisplay {
  if (scoreless) return { numeral: "—", label: "NO SCORE" };
  const safeRank =
    Number.isFinite(rank) && rank >= 1 ? Math.floor(rank) : place;
  if (coWinner) return { numeral: "1", label: "CO-WINNER" };
  if (safeRank === 1) return { numeral: "1", label: "WINNER" };
  if (tiedRank) {
    const suffix =
      safeRank % 100 >= 11 && safeRank % 100 <= 13
        ? "TH"
        : safeRank % 10 === 1
          ? "ST"
          : safeRank % 10 === 2
            ? "ND"
            : safeRank % 10 === 3
              ? "RD"
              : "TH";
    return { numeral: String(safeRank), label: `TIED ${safeRank}${suffix}` };
  }
  if (safeRank === 2) return { numeral: "2", label: "RUNNER-UP" };
  if (safeRank === 3) return { numeral: "3", label: "THIRD" };
  return { numeral: String(safeRank), label: `#${safeRank}` };
}

function formatScore(score: number): string {
  if (!Number.isFinite(score)) return "0";
  if (Number.isInteger(score)) return score.toLocaleString("en-US");
  const rounded = Math.round(score * 10) / 10;
  return rounded.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

interface PodiumEntry {
  id: string;
  label: string;
  score: number;
  unit: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
  rank: number;
  badge?: string;
}

interface AwardCallout {
  id: string;
  kind: "leader" | "streak" | "climber";
  title: string;
  detail: string;
  icon: LucideIcon;
  /** Bright accent for the dark TV stage surface. */
  accent: string;
  /** Darkened accent that clears 4.5:1 on light (white/cream) cards. */
  accentLight: string;
}

/* -------------------------------------------------------------------------- */
/* Podium pedestal                                                            */
/* -------------------------------------------------------------------------- */

function PodiumPedestal({
  entry,
  place,
  dark,
  coWinner = false,
  tiedRank = false,
  scoreless = false,
}: {
  entry: PodiumEntry | null;
  place: 1 | 2 | 3;
  dark: boolean;
  /** True when this entry tied for rank 1 (even if displayed on a lower step). */
  coWinner?: boolean;
  /** True when another entry shares this entry's rank (rank 2+). */
  tiedRank?: boolean;
  /** True when every participant finished with 0 or fewer points. */
  scoreless?: boolean;
}): JSX.Element {
  const heightClass =
    place === 1
      ? dark
        ? "h-32 sm:h-40"
        : "h-20 sm:h-28"
      : place === 2
        ? dark
          ? "h-24 sm:h-30"
          : "h-16 sm:h-20"
        : dark
          ? "h-20 sm:h-24"
          : "h-12 sm:h-16";

  const isWinner = !scoreless && (place === 1 || coWinner);

  const pedestalTone = scoreless
    ? dark
      ? "border-[#5A4E44] bg-[#2A221D] text-[#B8AEA3]"
      : "border-line bg-card-alt text-stone"
    : isWinner
      ? dark
        ? "border-[#FAF6EF] bg-terracotta text-white"
        : "border-transparent bg-terracotta text-white"
      : place === 2
        ? dark
          ? "border-[#5A4E44] bg-[#2A221D] text-[#FAF6EF]"
          : "border-line bg-cobalt-soft text-cobalt"
        : dark
          ? "border-[#5A4E44] bg-[#2A221D] text-[#E7B44E]"
          : "border-line bg-ochre-soft text-ochre";

  if (!entry) {
    return (
      <div className="flex min-w-0 flex-1 flex-col items-center justify-end">
        <div
          className={cn(
            "w-full rounded-t-2xl border-x border-t border-dashed opacity-40",
            heightClass,
            dark ? "border-[#5A4E44]" : "border-line-strong",
          )}
        />
      </div>
    );
  }

  const rankDisplay = podiumRankDisplay({
    rank: entry.rank,
    place,
    tiedRank,
    coWinner,
    scoreless,
  });

  return (
    <div className="flex min-w-0 flex-1 flex-col items-center justify-end">
      <div className="flex max-w-full flex-col items-center gap-1 pb-1.5">
        {isWinner ? (
          <Crown
            className={cn(
              "h-7 w-7 shrink-0",
              dark ? "text-[#E7B44E]" : "text-ochre",
            )}
            strokeWidth={2.4}
            aria-hidden="true"
          />
        ) : (
          <span className="h-7" aria-hidden="true" />
        )}
        <AvatarBadge
          color={entry.avatarColor}
          icon={entry.avatarIcon}
          size={place === 1 ? (dark ? "xl" : "lg") : dark ? "lg" : "md"}
        />
        <p
          className={cn(
            "w-full truncate text-center font-bold",
            dark ? "text-base text-[#FAF6EF] sm:text-lg" : "text-sm text-ink",
          )}
        >
          {entry.label}
        </p>
        <p
          className={cn(
            "font-display w-full whitespace-nowrap text-center font-black tabular-nums leading-tight py-0.5",
            dark ? "text-3xl sm:text-4xl" : "text-2xl",
            dark ? "text-[#FAF6EF]" : "text-ink",
          )}
        >
          {formatScore(entry.score)}
          <span className="ml-1 text-xs font-bold uppercase tracking-wide opacity-70">
            {entry.unit}
          </span>
        </p>
      </div>
      <div
        className={cn(
          "flex w-full flex-col items-center justify-center gap-0.5 rounded-t-2xl border-x border-t-2",
          heightClass,
          pedestalTone,
        )}
      >
        <span className="font-display text-3xl font-black tabular-nums leading-tight sm:text-4xl">
          {rankDisplay.numeral}
        </span>
        <span className="text-xs font-extrabold uppercase tracking-[0.14em]">
          {rankDisplay.label}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* VictoryCeremony                                                            */
/* -------------------------------------------------------------------------- */

export function VictoryCeremony({
  gameName,
  leaderboard,
  sessionLeaderboard,
  isGm,
  dark = false,
  onRematch,
  onSpinNext,
  onBackToLobby,
  onOpenScores,
  rematchBlockedReason = null,
  canSwitchToPlayingToRematch = false,
  onSwitchToPlayingAndRematch,
}: VictoryCeremonyProps): JSX.Element {
  const [burstTrigger, setBurstTrigger] = useState<number | null>(null);

  useEffect(() => {
    setBurstTrigger((prev) => (prev ?? 0) + 1);
  }, [gameName]);

  const allEntries = useMemo<PodiumEntry[]>(() => {
    const unit = leaderboard?.unit ?? "pts";
    if (leaderboard && leaderboard.entries.length > 0) {
      const sorted = [...leaderboard.entries].sort(
        (a, b) => a.rank - b.rank || b.score - a.score,
      );
      return sorted.map((entry) => ({
        id: entry.id,
        label: entry.teamName ?? entry.label,
        score: entry.score,
        unit,
        avatarColor: entry.avatarColor ?? asAvatarColor(entry.teamColor),
        avatarIcon: entry.avatarIcon ?? DEFAULT_AVATAR_ICON_ID,
        rank: entry.rank,
        badge: entry.badge,
      }));
    }
    const sortedSession = [...sessionLeaderboard].sort(
      (a, b) => a.rank - b.rank || b.sessionPoints - a.sessionPoints,
    );
    return sortedSession.map((entry) => ({
      id: entry.participantId,
      label: entry.nickname,
      score: entry.sessionPoints,
      unit: "pts",
      avatarColor: entry.avatarColor,
      avatarIcon: entry.avatarIcon,
      rank: entry.rank,
    }));
  }, [leaderboard, sessionLeaderboard]);

  const scorelessGame = useMemo(
    () => allEntries.length === 0 || allEntries.every((entry) => entry.score <= 0),
    [allEntries],
  );

  const podiumEntries = useMemo(() => allEntries.slice(0, 3), [allEntries]);
  const rankOneEntries = useMemo(
    () => (scorelessGame ? [] : allEntries.filter((entry) => entry.rank === 1)),
    [allEntries, scorelessGame],
  );
  const extraCoWinners = useMemo(() => {
    if (scorelessGame || rankOneEntries.length <= 3) return [];
    const podiumIds = new Set(podiumEntries.map((entry) => entry.id));
    return rankOneEntries.filter((entry) => !podiumIds.has(entry.id));
  }, [scorelessGame, rankOneEntries, podiumEntries]);

  // A true tie: two or more entries share rank 1 with positive points.
  const tiedWinners = !scorelessGame && rankOneEntries.length >= 2;

  // A real clutch climb needs a distinct positive game score (suppressed when
  // everyone tied at 0 or every score is identical).
  const hasDistinctGameScore = useMemo(() => {
    if (!leaderboard || leaderboard.entries.length === 0) return true;
    const entries = leaderboard.entries;
    const anyPositive = entries.some((entry) => entry.score > 0);
    if (!anyPositive) return false;
    const allSame = entries.every((entry) => entry.score === entries[0]?.score);
    return !allSame;
  }, [leaderboard]);

  const awards = useMemo<AwardCallout[]>(() => {
    const sortedSession = [...sessionLeaderboard].sort(
      (a, b) => a.rank - b.rank || b.sessionPoints - a.sessionPoints,
    );
    const top = sortedSession[0] ?? null;
    const list: AwardCallout[] = [];

    if (top && top.previousRank !== undefined && top.previousRank > 1) {
      list.push({
        id: "leader",
        kind: "leader",
        title: "NEW LEADER!",
        detail: top.nickname + " climbed from #" + top.previousRank + " to #1",
        icon: Crown,
        accent: "#F6C358",
        accentLight: "#885700",
      });
    }

    let streakHolder: SessionLeaderboardEntry | null = null;
    for (const entry of sessionLeaderboard) {
      if ((entry.winStreak ?? 0) < 2) continue;
      if (
        streakHolder === null ||
        (entry.winStreak ?? 0) > (streakHolder.winStreak ?? 0)
      ) {
        streakHolder = entry;
      }
    }
    if (streakHolder) {
      list.push({
        id: "streak",
        kind: "streak",
        title: "HOT STREAK",
        detail: streakHolder.nickname + " · " + (streakHolder.winStreak ?? 0) + "x Streak",
        icon: Flame,
        accent: "#FF7A63",
        accentLight: "#B03A24",
      });
    }

    let climber: SessionLeaderboardEntry | null = null;
    for (const entry of sessionLeaderboard) {
      if (entry.lastGameDelta <= 0) continue;
      if (climber === null || entry.lastGameDelta > climber.lastGameDelta) {
        climber = entry;
      }
    }
    if (climber && hasDistinctGameScore) {
      list.push({
        id: "climber",
        kind: "climber",
        title: "CLUTCH CLIMBER",
        detail: climber.nickname + " +" + formatScore(climber.lastGameDelta) + " pts this game",
        icon: TrendingUp,
        accent: "#7BE0A8",
        accentLight: "#256B45",
      });
    }

    return list;
  }, [sessionLeaderboard, hasDistinctGameScore]);

  const first = podiumEntries[0] ?? null;
  const second = podiumEntries[1] ?? null;
  const third = podiumEntries[2] ?? null;

  const titleColor = dark ? "text-[#FAF6EF]" : "text-ink";
  const mutedColor = dark ? "text-[#B8AEA3]" : "text-stone";
  const waitingMessage = dark
    ? "Host chooses next game on phone"
    : "Waiting for host's next call…";

  const primaryBtn = cn(
    "btn-tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none",
    dark
      ? "border-2 border-[#FAF6EF] bg-terracotta text-white hover:brightness-105"
      : "border border-transparent bg-terracotta text-white hover:brightness-95",
  );
  const secondaryBtn = cn(
    "btn-tactile inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2",
    dark
      ? "border-2 border-[#5A4E44] bg-[#2A221D] text-[#FAF6EF] hover:border-[#FAF6EF]"
      : "border border-line-strong bg-card text-ink hover:bg-card-alt",
  );

  const showSwitchToPlaying = Boolean(
    canSwitchToPlayingToRematch && onSwitchToPlayingAndRematch,
  );
  const rematchDisabled = Boolean(rematchBlockedReason);

  const rankCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const entry of allEntries) {
      counts.set(entry.rank, (counts.get(entry.rank) ?? 0) + 1);
    }
    return counts;
  }, [allEntries]);

  const isTiedCoWinner = (entry: PodiumEntry | null): boolean =>
    tiedWinners && entry !== null && entry.rank === 1;

  const isTiedRank = (entry: PodiumEntry | null): boolean =>
    entry !== null && (rankCounts.get(entry.rank) ?? 0) > 1;

  return (
    <section
      className={cn(
        "relative flex w-full flex-col items-center overflow-hidden px-4 sm:px-6",
        dark ? "bg-stage-felt py-4 text-[#FAF6EF] sm:py-5" : "bg-cream py-3 text-ink sm:py-8",
      )}
    >
      <ConfettiBurst
        trigger={!scorelessGame && burstTrigger !== null && burstTrigger > 0 ? burstTrigger : null}
        dark={dark}
        intensity="celebration"
      />

      {/* Header */}
      <div className="relative z-10 w-full max-w-xl text-center">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold uppercase tracking-[0.16em]",
            scorelessGame
              ? dark
                ? "border-[#5A4E44] bg-[#2A221D] text-[#B8AEA3]"
                : "border-line-strong bg-card-alt text-stone"
              : dark
                ? "border-[#E7B44E]/60 bg-[#E7B44E]/15 text-[#E7B44E]"
                : "border-ochre/40 bg-ochre-soft text-ochre",
          )}
        >
          {scorelessGame ? (
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
          ) : tiedWinners ? (
            <Crown className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
          ) : (
            <Trophy className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
          )}
          {scorelessGame ? "NO POINTS SCORED" : tiedWinners ? "TIED AT THE TOP!" : "Victory"}
        </span>
        <h1
          className={cn(
            "font-display mt-2 text-3xl font-black leading-tight sm:text-4xl",
            titleColor,
          )}
        >
          {gameName}
        </h1>
        <p
          className={cn("mt-1 text-sm font-medium", mutedColor)}
          style={{ overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0, maxWidth: "100%" }}
        >
          {scorelessGame
            ? "All square at zero — nobody landed a point this game!"
            : tiedWinners
              ? "Shared crown — top scores are dead level!"
              : leaderboard?.subtitle ?? leaderboard?.title ?? "Final standings are in!"}
        </p>
      </div>

      {/* Podium: 2nd / 1st / 3rd */}
      <div
        className={cn(
          "relative z-10 mt-2 flex w-full items-end justify-center gap-2 sm:gap-4",
          dark ? "max-w-3xl" : "max-w-lg",
        )}
      >
        <PodiumPedestal
          entry={second}
          place={2}
          dark={dark}
          coWinner={isTiedCoWinner(second)}
          tiedRank={isTiedRank(second)}
          scoreless={scorelessGame}
        />
        <PodiumPedestal
          entry={first}
          place={1}
          dark={dark}
          coWinner={isTiedCoWinner(first)}
          tiedRank={isTiedRank(first)}
          scoreless={scorelessGame}
        />
        <PodiumPedestal
          entry={third}
          place={3}
          dark={dark}
          coWinner={isTiedCoWinner(third)}
          tiedRank={isTiedRank(third)}
          scoreless={scorelessGame}
        />
      </div>

      {/* Extra tied co-winners when 4+ entries share rank 1 */}
      {extraCoWinners.length > 0 ? (
        <div
          className={cn(
            "relative z-10 mt-3 flex w-full flex-wrap items-center justify-center gap-2",
            dark ? "max-w-3xl" : "max-w-lg",
          )}
        >
          {extraCoWinners.map((entry) => (
            <span
              key={entry.id}
              className={cn(
                "animate-pop inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold",
                dark
                  ? "border-[#FAF6EF]/50 bg-[#2A221D] text-[#FAF6EF]"
                  : "border-line bg-card text-ink",
              )}
            >
              <AvatarBadge
                color={entry.avatarColor}
                icon={entry.avatarIcon}
                size="xs"
              />
              <span className="max-w-[140px] truncate">{entry.label}</span>
              <span
                className={cn(
                  "tabular-nums font-black",
                  dark ? "text-[#E7B44E]" : "text-ochre",
                )}
              >
                {formatScore(entry.score)} {entry.unit}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {/* Award callouts */}
      {awards.length > 0 ? (
        <div
          className={cn(
            "relative z-10 mt-3 grid w-full grid-cols-1 gap-1.5",
            dark ? "max-w-3xl sm:grid-cols-3" : "max-w-lg sm:grid-cols-3",
          )}
        >
          {awards.map((award) => {
            const Icon = award.icon;
            const accent = dark ? award.accent : award.accentLight;
            return (
              <div
                key={award.id}
                className={cn(
                  "animate-pop flex min-w-0 items-center gap-2.5 rounded-2xl border px-3 py-1.5",
                  dark ? "border-[#3D332B] bg-[#2A221D]" : "border-line bg-card",
                )}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: accent + "26", color: accent }}
                >
                  <Icon className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block text-xs font-extrabold uppercase tracking-[0.12em]"
                    style={{ color: accent }}
                  >
                    {award.title}
                  </span>
                  <span
                    className={cn(
                      "block whitespace-normal text-sm font-bold leading-snug",
                      titleColor,
                    )}
                    style={{ overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0, maxWidth: "100%" }}
                  >
                    {award.detail}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Actions */}
      <div className="relative z-10 mt-3 w-full max-w-md">
        {isGm ? (
          <div className="flex flex-col gap-2">
            {showSwitchToPlaying ? (
              <button
                type="button"
                onClick={onSwitchToPlayingAndRematch}
                className={primaryBtn}
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                Switch to Playing &amp; Rematch
              </button>
            ) : onRematch ? (
              <button
                type="button"
                onClick={onRematch}
                disabled={rematchDisabled}
                className={primaryBtn}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Rematch!
              </button>
            ) : null}
            {rematchBlockedReason ? (
              <p
                className={cn(
                  "text-center text-xs font-semibold leading-snug",
                  dark ? "text-[#E7B44E]" : "text-ochre",
                )}
              >
                {rematchBlockedReason}
              </p>
            ) : null}
            {onSpinNext ? (
              <button type="button" onClick={onSpinNext} className={secondaryBtn}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Spin Next Game
              </button>
            ) : null}
            {onOpenScores ? (
              <button type="button" onClick={onOpenScores} className={secondaryBtn}>
                <ListOrdered className="h-4 w-4" aria-hidden="true" />
                Full Scores
              </button>
            ) : null}
            {onBackToLobby ? (
              <button type="button" onClick={onBackToLobby} className={secondaryBtn}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Lobby
              </button>
            ) : null}
            {!showSwitchToPlaying && !onRematch && !onSpinNext && !onBackToLobby ? (
              <p
                className={cn(
                  "text-center font-semibold",
                  dark ? "text-[13px]" : "text-sm",
                  mutedColor,
                )}
              >
                {waitingMessage}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <p
              className={cn(
                "text-center font-semibold",
                dark ? "text-[13px]" : "text-sm",
                mutedColor,
              )}
            >
              {waitingMessage}
            </p>
            {onOpenScores && !dark ? (
              <button type="button" onClick={onOpenScores} className={secondaryBtn}>
                <ListOrdered className="h-4 w-4" aria-hidden="true" />
                Full Scores
              </button>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
