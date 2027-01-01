import { getAvatarColor } from "@raucous/shared";
import type {
  ClubLeaderboardEntry,
  LeaderboardEntry,
  LeaderboardSnapshot,
  SessionLeaderboardEntry,
  SessionScoringMode,
  SessionTeamLeaderboardEntry,
} from "@raucous/shared";
import {
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  LoaderCircle,
  Medal,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { JSX } from "react";

import { fetchClubLeaderboard } from "../lib/api";
import { AvatarBadge, Pill, SheetModal } from "./ui";

export type LeaderboardTab = "game" | "session" | "club";

const TABS: ReadonlyArray<{ id: LeaderboardTab; label: string }> = [
  { id: "game", label: "This Game" },
  { id: "session", label: "Tonight's Session" },
  { id: "club", label: "Club All-Time" },
];

const GAME_LABELS: Record<string, string> = {
  trivia: "Trivia",
  charades: "Charades",
  imposter: "Imposter",
  debate: "Debate",
  npat: "Name · Place · Animal · Thing",
  taboo: "Taboo",
  nawho: "Most Likely To…",
  banter: "Banter Battle",
  doordrink: "Do or Drink",
  wavelength: "On The Dial",
  wordshake: "Word Shake",
  riddles: "Riddle Me This",
  lastpeek: "Last Peek",
  doodledrift: "Doodle Drift",
};

function gameLabel(gameId: string): string {
  const known = GAME_LABELS[gameId];
  if (known) return known;
  return gameId.length > 0 ? gameId.charAt(0).toUpperCase() + gameId.slice(1) : "Game";
}

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function themeFor(dark: boolean) {
  return {
    tabBar: dark ? "border-felt-line bg-felt-card" : "border-line bg-card-alt",
    tabActive: dark
      ? "bg-[#3B3129] text-cream shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
      : "bg-card text-ink shadow-[0_1px_2px_rgba(31,26,23,0.12)]",
    tabIdle: dark ? "text-[#B8AEA3] hover:text-cream" : "text-stone hover:text-ink",
    row: dark ? "border-felt-line bg-felt-card" : "border-line bg-card",
    rowHighlight: dark
      ? "border-terracotta/60 bg-[#2F231D]"
      : "border-terracotta/45 bg-terracotta-soft/70",
    title: dark ? "text-cream" : "text-ink",
    subtitle: dark ? "text-[#B8AEA3]" : "text-stone",
    muted: dark ? "text-[#B8AEA3]/85" : "text-stone",
    score: dark ? "text-cream" : "text-ink",
    empty: dark
      ? "border-felt-line bg-felt-card text-[#B8AEA3]"
      : "border-line-strong bg-card text-stone",
    iconBubble: dark ? "bg-[#322A24] text-[#B8AEA3]" : "bg-card-alt text-stone",
    smallButton: dark
      ? "border-felt-line bg-felt-card text-cream hover:bg-[#322A24]"
      : "border-line-strong bg-card text-ink hover:bg-card-alt",
    note: dark
      ? "border-felt-line bg-[#221C18] text-[#B8AEA3]"
      : "border-line bg-card-alt/70 text-stone",
  };
}

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

function RankMedallion({ rank, dark }: { rank: number; dark: boolean }): JSX.Element {
  const base =
    "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums";
  if (rank === 1) {
    return (
      <span
        className={cn(base, "g-gold-badge shadow-[inset_0_-2px_0_rgba(31,26,23,0.2)]")}
        aria-label="1st place"
      >
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span
        className={cn(base, dark ? "bg-[#514840] text-cream" : "bg-[#D8D0C4] text-ink")}
        aria-label="2nd place"
      >
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span
        className={cn(
          base,
          dark ? "bg-[#8C5A42] text-cream" : "bg-[#E2A98F] text-[#3D1A0C]",
        )}
        aria-label="3rd place"
      >
        3
      </span>
    );
  }
  return (
    <span className={cn(base, dark ? "text-[#B8AEA3]" : "text-stone")} aria-label={String(rank)}>
      {rank}
    </span>
  );
}

function DeltaPill({ delta, dark }: { delta: number; dark: boolean }): JSX.Element | null {
  if (!Number.isFinite(delta) || delta === 0) return null;
  const positive = delta > 0;
  return (
    <span
      className={cn(
        "animate-pop inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums",
        positive
          ? dark
            ? "bg-sage/30 text-[#8FE0BF]"
            : "bg-sage-soft text-sage"
          : dark
            ? "bg-terracotta/30 text-[#F5A38C]"
            : "bg-terracotta-soft text-[#A83B20]",
      )}
    >
      {positive ? "+" : ""}
      {delta}
    </span>
  );
}

function Movement({
  rank,
  previousRank,
  dark,
}: {
  rank: number;
  previousRank?: number;
  dark: boolean;
}): JSX.Element | null {
  if (previousRank === undefined || previousRank === rank) return null;
  const movedUp = rank < previousRank;
  const delta = Math.abs(previousRank - rank);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-bold tabular-nums",
        movedUp ? (dark ? "text-[#57AE8E]" : "text-sage") : dark ? "text-[#F08A6C]" : "text-terracotta",
      )}
      title={movedUp ? "Up " + delta : "Down " + delta}
    >
      {movedUp ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      {delta}
    </span>
  );
}

function StreakBadge({ streak, dark }: { streak?: number; dark: boolean }): JSX.Element | null {
  if (streak === undefined || streak < 2) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-bold",
        dark ? "text-[#F5A38C]" : "text-terracotta",
      )}
    >
      <Flame className="h-3.5 w-3.5" />
      {streak}
    </span>
  );
}

/** Fiery session win-streak pill (2x, 3x, …). */
function WinStreakPill({
  streak,
  dark,
}: {
  streak?: number;
  dark: boolean;
}): JSX.Element | null {
  const value = streak ?? 0;
  if (value < 2) return null;
  return (
    <span
      className={cn(
        "animate-pop inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs font-black uppercase leading-none tracking-wide tabular-nums",
        dark
          ? "border-[#E05A47]/60 bg-[#E05A47]/20 text-[#F5A38C]"
          : "border-terracotta/30 bg-terracotta-soft text-[#A83B20]",
      )}
      title={value + "x win streak"}
    >
      <Flame className="h-3 w-3 shrink-0" strokeWidth={2.6} aria-hidden="true" />
      {value}x
    </span>
  );
}

/** Upward climber badge for session rank jumps since the previous game. */
function ClimberPill({
  rank,
  previousRank,
  dark,
}: {
  rank: number;
  previousRank?: number;
  dark: boolean;
}): JSX.Element | null {
  if (previousRank === undefined || previousRank <= rank) return null;
  const label = rank === 1 ? "New #1" : "+" + (previousRank - rank);
  return (
    <span
      className={cn(
        "animate-pop inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs font-black uppercase leading-none tracking-wide tabular-nums",
        dark
          ? "border-sage/50 bg-sage/25 text-[#8FE0BF]"
          : "border-sage/35 bg-sage-soft text-sage",
      )}
      title={"Climbed from #" + previousRank}
    >
      <TrendingUp className="h-3 w-3 shrink-0" strokeWidth={2.6} aria-hidden="true" />
      {label}
    </span>
  );
}

function EmptyState({
  icon,
  title,
  body,
  dark,
}: {
  icon: JSX.Element;
  title: string;
  body: string;
  dark: boolean;
}): JSX.Element {
  const t = themeFor(dark);
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-2xl border border-dashed px-4 py-8 text-center",
        t.empty,
      )}
    >
      <span
        className={cn(
          "inline-flex h-12 w-12 items-center justify-center rounded-full",
          t.iconBubble,
        )}
      >
        {icon}
      </span>
      <p className={cn("font-display text-base font-bold", t.title)}>{title}</p>
      <p className={cn("max-w-xs text-sm leading-relaxed", t.subtitle)}>{body}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Game tab                                                                   */
/* -------------------------------------------------------------------------- */

function isSelfGameEntry(entry: LeaderboardEntry, participantId?: string | null): boolean {
  if (!participantId) return false;
  if (entry.id === participantId) return true;
  return Boolean(entry.memberIds && entry.memberIds.includes(participantId));
}

function GameEntryRow({
  entry,
  unit,
  highlight,
  dark,
}: {
  entry: LeaderboardEntry;
  unit: string;
  highlight: boolean;
  dark: boolean;
}): JSX.Element {
  const t = themeFor(dark);
  const hasAvatar = Boolean(entry.avatarColor && entry.avatarIcon);
  const firstLetter = (entry.label || "?").slice(0, 1).toUpperCase();

  return (
    <li
      className={cn(
        "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
        t.row,
        highlight && cn("ring-2 ring-terracotta/40", t.rowHighlight),
      )}
    >
      <RankMedallion rank={entry.rank} dark={dark} />

      {hasAvatar && entry.avatarColor && entry.avatarIcon ? (
        <AvatarBadge color={entry.avatarColor} icon={entry.avatarIcon} size="sm" />
      ) : entry.teamColor ? (
        <span
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: entry.teamColor }}
        >
          <Users className="h-4 w-4" />
        </span>
      ) : (
        <span
          className={cn(
            "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold",
            t.iconBubble,
          )}
        >
          {firstLetter}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn("truncate text-sm font-semibold leading-tight", t.title)}>
            {entry.label}
          </p>
          {highlight ? (
            <span
              className={cn(
                "shrink-0 text-xs font-bold uppercase tracking-wide",
                dark ? "text-[#F5A38C]" : "text-terracotta",
              )}
            >
              You
            </span>
          ) : null}
        </div>
        <div className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs", t.muted)}>
          {entry.teamName ? <span className="truncate">{entry.teamName}</span> : null}
          {entry.memberIds && entry.memberIds.length > 0 ? (
            <span>{entry.memberIds.length} players</span>
          ) : null}
          {entry.badge ? (
            <span className={dark ? "font-semibold text-[#E7B44E]" : "font-semibold text-[#8A5F0C]"}>
              {entry.badge}
            </span>
          ) : null}
          <StreakBadge streak={entry.streak} dark={dark} />
          <Movement rank={entry.rank} previousRank={entry.previousRank} dark={dark} />
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <p className={cn("text-base font-bold leading-none tabular-nums", t.score)}>{entry.score}</p>
        <div className="flex items-center gap-1">
          <span className={cn("text-xs font-semibold uppercase tracking-wide", t.muted)}>
            {unit}
          </span>
          <DeltaPill delta={entry.delta} dark={dark} />
        </div>
      </div>
    </li>
  );
}

function GameTab({
  leaderboard,
  activeGameName,
  currentParticipantId,
  dark,
}: {
  leaderboard?: LeaderboardSnapshot | null;
  activeGameName?: string | null;
  currentParticipantId?: string | null;
  dark: boolean;
}): JSX.Element {
  const t = themeFor(dark);

  if (!leaderboard) {
    return (
      <EmptyState
        dark={dark}
        icon={<Trophy className="h-5 w-5" />}
        title="No game in progress"
        body={
          activeGameName
            ? activeGameName + " hasn't reported standings yet. Once a round is scored, live ranks appear here."
            : "Start a game and live standings will show up right here."
        }
      />
    );
  }

  const entries = [...leaderboard.entries].sort((a, b) => a.rank - b.rank || b.score - a.score);
  const secondary = leaderboard.secondaryEntries
    ? [...leaderboard.secondaryEntries].sort((a, b) => a.rank - b.rank || b.score - a.score)
    : [];

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className={cn("font-display text-lg font-bold leading-tight", t.title)} style={{ overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0, maxWidth: "100%" }}>
              {leaderboard.title}
            </p>
            {leaderboard.subtitle ? (
              <p className={cn("mt-0.5 text-xs leading-snug", t.subtitle)} style={{ overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0, maxWidth: "100%" }}>
                {leaderboard.subtitle}
              </p>
            ) : activeGameName ? (
              <p className={cn("mt-0.5 text-xs leading-snug", t.subtitle)}>{activeGameName}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {leaderboard.mode === "team" ? <Pill tone="cobalt">Teams</Pill> : null}
            <Pill tone="neutral">{leaderboard.unit}</Pill>
          </div>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          dark={dark}
          icon={<Trophy className="h-5 w-5" />}
          title="Waiting for the first scores"
          body="Standings will fill in as players score points."
        />
      ) : (
        <ol className="space-y-2">
          {entries.map((entry) => (
            <GameEntryRow
              key={entry.id}
              entry={entry}
              unit={leaderboard.unit}
              highlight={isSelfGameEntry(entry, currentParticipantId)}
              dark={dark}
            />
          ))}
        </ol>
      )}

      {secondary.length > 0 ? (
        <div className="pt-1">
          <p
            className={cn(
              "mb-2 text-xs font-bold uppercase tracking-[0.12em]",
              t.muted,
            )}
          >
            {leaderboard.secondaryTitle ?? "Highlights"}
          </p>
          <ol className={cn("space-y-1.5 rounded-2xl border p-2.5", t.row)}>
            {secondary.map((entry) => (
              <li key={entry.id} className="flex items-center gap-2.5 px-1 py-1">
                <RankMedallion rank={entry.rank} dark={dark} />
                <p className={cn("min-w-0 flex-1 truncate text-sm font-medium", t.title)}>
                  {entry.label}
                </p>
                <StreakBadge streak={entry.streak} dark={dark} />
                <DeltaPill delta={entry.delta} dark={dark} />
                <p className={cn("shrink-0 text-sm font-bold tabular-nums", t.score)}>
                  {entry.score}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Session tab                                                                */
/* -------------------------------------------------------------------------- */

function scoringNote(mode?: SessionScoringMode): string {
  if (mode === "raw") {
    return "Session points follow raw game scores: top scorer earns the most points each round.";
  }
  return "Session points follow finishing placement: 1st gets 10, 2nd 7, 3rd 5, then 3 · 2 · 1.";
}

function SessionTab({
  entries,
  teamEntries,
  scoringMode,
  currentParticipantId,
  currentClubProfileId,
  dark,
}: {
  entries?: SessionLeaderboardEntry[];
  teamEntries?: SessionTeamLeaderboardEntry[];
  scoringMode?: SessionScoringMode;
  currentParticipantId?: string | null;
  currentClubProfileId?: string | null;
  dark: boolean;
}): JSX.Element {
  const t = themeFor(dark);
  const list = entries ?? [];
  const teams = teamEntries ?? [];
  const hasTeams = teams.length > 0;
  const [subView, setSubView] = useState<"teams" | "players">(() =>
    hasTeams ? "teams" : "players",
  );
  const effectiveView = hasTeams ? subView : "players";

  if (list.length === 0 && teams.length === 0) {
    return (
      <EmptyState
        dark={dark}
        icon={<Crown className="h-5 w-5" />}
        title="No session scores yet"
        body="Finish your first game tonight and the session table will come alive."
      />
    );
  }

  const sorted = [...list].sort((a, b) => a.rank - b.rank || b.sessionPoints - a.sessionPoints);
  const sortedTeams = [...teams].sort(
    (a, b) => a.rank - b.rank || b.sessionPoints - a.sessionPoints,
  );

  return (
    <div className="space-y-3">
      {hasTeams ? (
        <div
          className={cn(
            "grid grid-cols-2 gap-1 rounded-2xl border p-1",
            t.tabBar,
          )}
        >
          <button
            type="button"
            onClick={() => setSubView("teams")}
            className={cn(
              "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors cursor-pointer",
              effectiveView === "teams" ? t.tabActive : t.tabIdle,
            )}
          >
            <Users className="h-3.5 w-3.5" /> Room Teams
          </button>
          <button
            type="button"
            onClick={() => setSubView("players")}
            className={cn(
              "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors cursor-pointer",
              effectiveView === "players" ? t.tabActive : t.tabIdle,
            )}
          >
            <Trophy className="h-3.5 w-3.5" /> Players
          </button>
        </div>
      ) : null}

      <p className={cn("rounded-xl border px-3 py-2 text-xs leading-relaxed", t.note)}>
        {effectiveView === "teams"
          ? "Room-wide team totals use a Fair squad average (pts / player), so uneven squads like 3 vs 2 stay balanced across tonight's games."
          : scoringNote(scoringMode)}
      </p>

      {effectiveView === "teams" ? (
        <ol className="space-y-2">
          {sortedTeams.map((team) => {
            const swatch = getAvatarColor(team.color);
            const highlight =
              Boolean(currentParticipantId) &&
              team.memberIds.includes(currentParticipantId as string);
            return (
              <li
                key={team.teamId}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                  t.row,
                  highlight && cn("ring-2 ring-terracotta/40", t.rowHighlight),
                )}
              >
                <RankMedallion rank={team.rank} dark={dark} />
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                >
                  <Users className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className={cn("truncate text-sm font-bold leading-tight", t.title)}>
                      {team.teamName}
                    </p>
                    {highlight ? (
                      <span
                        className={cn(
                          "shrink-0 text-xs font-bold uppercase tracking-wide",
                          dark ? "text-[#F5A38C]" : "text-terracotta",
                        )}
                      >
                        Your Team
                      </span>
                    ) : null}
                  </div>
                  <p className={cn("mt-0.5 inline-flex items-center gap-1 text-xs", t.muted)}>
                    <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {team.memberIds.length === 1
                        ? "1 player"
                        : team.memberIds.length + " players"}
                      {team.wins > 0
                        ? " · " + (team.wins === 1 ? "1 win" : team.wins + " wins")
                        : ""}
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <p className={cn("text-base font-bold leading-none tabular-nums", t.score)}>
                    {team.sessionPoints}
                  </p>
                  <div className="flex items-center gap-1">
                    <span className={cn("text-xs font-semibold uppercase tracking-wide", t.muted)}>
                      pts
                    </span>
                    <DeltaPill delta={team.lastGameDelta} dark={dark} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
      <ol className="space-y-2">
        {sorted.map((entry) => {
          const isSelfParticipant =
            Boolean(currentParticipantId) && entry.participantId === currentParticipantId;
          const isSelfClub =
            Boolean(currentClubProfileId) &&
            entry.clubProfileId !== null &&
            entry.clubProfileId === currentClubProfileId;
          const highlight = isSelfParticipant || isSelfClub;
          return (
            <li
              key={entry.participantId}
              className={cn(
                "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                t.row,
                highlight && cn("ring-2 ring-terracotta/40", t.rowHighlight),
              )}
            >
              <RankMedallion rank={entry.rank} dark={dark} />
              <AvatarBadge color={entry.avatarColor} icon={entry.avatarIcon} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className={cn("truncate text-sm font-semibold leading-tight", t.title)}>
                    {entry.nickname}
                  </p>
                  {highlight ? (
                    <span
                      className={cn(
                        "shrink-0 text-xs font-bold uppercase tracking-wide",
                        dark ? "text-[#F5A38C]" : "text-terracotta",
                      )}
                    >
                      You
                    </span>
                  ) : null}
                  {isSelfClub && !isSelfParticipant ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide",
                        dark ? "bg-sage/25 text-[#8FE0BF]" : "bg-sage-soft text-sage",
                      )}
                    >
                      Club
                    </span>
                  ) : null}
                </div>
                <p className={cn("mt-0.5 text-xs", t.muted)}>
                  {entry.gamesPlayed === 1 ? "1 game" : entry.gamesPlayed + " games"}
                  {entry.wins > 0 ? " · " + (entry.wins === 1 ? "1 win" : entry.wins + " wins") : ""}
                </p>
                {(entry.winStreak ?? 0) >= 2 ||
                (entry.previousRank !== undefined && entry.previousRank > entry.rank) ? (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <WinStreakPill streak={entry.winStreak} dark={dark} />
                    <ClimberPill rank={entry.rank} previousRank={entry.previousRank} dark={dark} />
                  </div>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5">
                <p className={cn("text-base font-bold leading-none tabular-nums", t.score)}>
                  {entry.sessionPoints}
                </p>
                <div className="flex items-center gap-1">
                  <span className={cn("text-xs font-semibold uppercase tracking-wide", t.muted)}>
                    pts
                  </span>
                  <DeltaPill delta={entry.lastGameDelta} dark={dark} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Club tab                                                                   */
/* -------------------------------------------------------------------------- */

function ClubTab({
  currentClubProfileId,
  dark,
}: {
  currentClubProfileId?: string | null;
  dark: boolean;
}): JSX.Element {
  const t = themeFor(dark);
  const [entries, setEntries] = useState<ClubLeaderboardEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchClubLeaderboard()
      .then((result) => {
        setEntries(result);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error && err.message ? err.message : "Could not load the club leaderboard.");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (entries === null && !loading && error === null) {
      load();
    }
  }, [entries, loading, error, load]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className={cn("text-xs leading-snug", t.muted)}>
          All-time club records across every game night.
        </p>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className={cn(
            "inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors active:scale-95 disabled:opacity-50",
            t.smallButton,
          )}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </button>
      </div>

      {error ? (
        <div
          className={cn(
            "rounded-2xl border px-4 py-4 text-sm",
            dark
              ? "border-terracotta/40 bg-[#2E1D18] text-[#F5A38C]"
              : "border-terracotta/25 bg-terracotta-soft text-[#9E371E]",
          )}
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={load}
            className={cn(
              "mt-2.5 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
              t.smallButton,
            )}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      ) : entries === null || (loading && entries.length === 0) ? (
        <div
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl border px-4 py-8 text-sm",
            t.row,
            t.subtitle,
          )}
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading club standings…
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          dark={dark}
          icon={<Crown className="h-5 w-5" />}
          title="No club records yet"
          body="Create a Club Profile from the menu, play a game night, and your wins will start stacking up here."
        />
      ) : (
        <ol className="space-y-2">
          {entries.map((entry, index) => {
            const rank = index + 1;
            const isSelf = Boolean(currentClubProfileId) && entry.profileId === currentClubProfileId;
            const winPct = Math.round(entry.winRate * 100);
            return (
              <li
                key={entry.profileId}
                className={cn(
                  "flex items-start gap-3 rounded-2xl border px-3 py-2.5",
                  t.row,
                  isSelf && cn("ring-2 ring-terracotta/40", t.rowHighlight),
                )}
              >
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <RankMedallion rank={rank} dark={dark} />
                </div>
                <AvatarBadge color={entry.avatarColor} icon={entry.avatarIcon} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className={cn("truncate text-sm font-semibold leading-tight", t.title)}>
                      {entry.displayName}
                    </p>
                    {isSelf ? (
                      <span
                        className={cn(
                          "shrink-0 text-xs font-bold uppercase tracking-wide",
                          dark ? "text-[#F5A38C]" : "text-terracotta",
                        )}
                      >
                        You
                      </span>
                    ) : null}
                  </div>
                  <p className={cn("truncate text-xs", t.muted)}>@{entry.handle}</p>
                  <div className={cn("mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs", t.muted)}>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Trophy className="h-3.5 w-3.5 text-ochre" />
                      {entry.wins} {entry.wins === 1 ? "win" : "wins"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Medal className="h-3.5 w-3.5 text-terracotta" />
                      {entry.podiums} podiums
                    </span>
                    <span>{entry.gamesPlayed} games</span>
                    <span className="tabular-nums">{winPct}% win rate</span>
                    {entry.sessionCrowns > 0 ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 font-semibold",
                          dark ? "text-[#F5A38C]" : "text-terracotta",
                        )}
                      >
                        <Crown className="h-3.5 w-3.5" />
                        {entry.sessionCrowns}
                      </span>
                    ) : null}
                  </div>
                  {entry.gameBreakdown.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {entry.gameBreakdown.slice(0, 3).map((stat) => (
                        <span
                          key={stat.gameId}
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold",
                            dark
                              ? "border-felt-line bg-[#221C18] text-[#B8AEA3]"
                              : "border-line bg-card-alt text-stone",
                          )}
                        >
                          {gameLabel(stat.gameId)} · {stat.wins}W/{stat.gamesPlayed}G
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 pt-0.5">
                  <p className={cn("text-base font-bold leading-none tabular-nums", t.score)}>
                    {entry.totalSessionPoints}
                  </p>
                  <span className={cn("text-xs font-semibold uppercase tracking-wide", t.muted)}>
                    session pts
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                      */
/* -------------------------------------------------------------------------- */

export function LeaderboardPanel({
  defaultTab,
  activeGameLeaderboard,
  activeGameName,
  sessionLeaderboard,
  sessionTeamLeaderboard,
  sessionScoringMode,
  currentParticipantId,
  currentClubProfileId,
  dark = false,
}: {
  defaultTab?: LeaderboardTab;
  activeGameLeaderboard?: LeaderboardSnapshot | null;
  activeGameName?: string | null;
  sessionLeaderboard?: SessionLeaderboardEntry[];
  sessionTeamLeaderboard?: SessionTeamLeaderboardEntry[];
  sessionScoringMode?: SessionScoringMode;
  currentParticipantId?: string | null;
  currentClubProfileId?: string | null;
  dark?: boolean;
}): JSX.Element {
  const t = themeFor(dark);
  const [tab, setTab] = useState<LeaderboardTab>(
    () => defaultTab ?? (activeGameLeaderboard ? "game" : "session"),
  );

  return (
    <div className="space-y-3.5">
      <div
        role="tablist"
        aria-label="Leaderboard views"
        className={cn("grid grid-cols-3 gap-1 rounded-2xl border p-1", t.tabBar)}
      >
        {TABS.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center rounded-xl px-1.5 text-center text-xs font-semibold leading-tight transition-colors sm:text-sm",
                selected ? t.tabActive : t.tabIdle,
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "game" ? (
        <GameTab
          leaderboard={activeGameLeaderboard}
          activeGameName={activeGameName}
          currentParticipantId={currentParticipantId}
          dark={dark}
        />
      ) : tab === "session" ? (
        <SessionTab
          entries={sessionLeaderboard}
          teamEntries={sessionTeamLeaderboard}
          scoringMode={sessionScoringMode}
          currentParticipantId={currentParticipantId}
          currentClubProfileId={currentClubProfileId}
          dark={dark}
        />
      ) : (
        <ClubTab currentClubProfileId={currentClubProfileId} dark={dark} />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sheet wrapper                                                              */
/* -------------------------------------------------------------------------- */

export function LeaderboardSheet({
  open,
  onClose,
  defaultTab,
  activeGameLeaderboard,
  activeGameName,
  sessionLeaderboard,
  sessionTeamLeaderboard,
  sessionScoringMode,
  currentParticipantId,
  currentClubProfileId,
}: {
  open: boolean;
  onClose: () => void;
  defaultTab?: LeaderboardTab;
  activeGameLeaderboard?: LeaderboardSnapshot | null;
  activeGameName?: string | null;
  sessionLeaderboard?: SessionLeaderboardEntry[];
  sessionTeamLeaderboard?: SessionTeamLeaderboardEntry[];
  sessionScoringMode?: SessionScoringMode;
  currentParticipantId?: string | null;
  currentClubProfileId?: string | null;
}): JSX.Element | null {
  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="Leaderboard"
      subtitle={activeGameName ? "Live standings · " + activeGameName : "Tonight's club standings"}
      maxWidthClass="max-w-lg"
    >
      <LeaderboardPanel
        defaultTab={defaultTab}
        activeGameLeaderboard={activeGameLeaderboard}
        activeGameName={activeGameName}
        sessionLeaderboard={sessionLeaderboard}
        sessionTeamLeaderboard={sessionTeamLeaderboard}
        sessionScoringMode={sessionScoringMode}
        currentParticipantId={currentParticipantId}
        currentClubProfileId={currentClubProfileId}
      />
    </SheetModal>
  );
}
