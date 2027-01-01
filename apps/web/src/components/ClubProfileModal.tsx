import { pickRandomAvatar } from "@raucous/shared";
import type { AvatarColorId, AvatarIconId } from "@raucous/shared";
import {
  Calendar,
  Crown,
  Link2,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  Trophy,
  Unlink,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent, JSX } from "react";

import { ApiError, createClubProfile, fetchClubProfileStats, loginClubProfile } from "../lib/api";
import type { ClubProfileStatsResponse } from "../lib/api";
import { clearClubAuth, saveClubAuth } from "../lib/storage";
import type { StoredClubAuth } from "../lib/storage";
import { AvatarBadge, AvatarPicker, Button, Pill, SheetModal } from "./ui";

const HANDLE_PATTERN = /^[a-zA-Z0-9_-]{2,20}$/;
const PIN_PATTERN = /^\d{4}$/;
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

const INPUT_CLASS =
  "min-h-[48px] w-full rounded-xl border border-line-strong bg-card px-3.5 py-3 text-base text-ink placeholder:text-stone focus:border-terracotta focus:outline-none focus:ring-2 focus:ring-terracotta/25";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

function gameLabel(gameId: string): string {
  const known = GAME_LABELS[gameId];
  if (known) return known;
  return gameId.length > 0 ? gameId.charAt(0).toUpperCase() + gameId.slice(1) : "Game";
}

function ordinal(rank: number): string {
  const rounded = Math.max(1, Math.floor(rank));
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) return rounded + "th";
  switch (rounded % 10) {
    case 1:
      return rounded + "st";
    case 2:
      return rounded + "nd";
    case 3:
      return rounded + "rd";
    default:
      return rounded + "th";
  }
}

function formatShortDate(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function formatMemberSince(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function rankTone(rank: number): "ochre" | "neutral" | "terracotta" {
  if (rank === 1) return "ochre";
  if (rank === 2 || rank === 3) return "terracotta";
  return "neutral";
}

export function ClubProfileModal({
  open,
  onClose,
  auth,
  onAuthChange,
  onLinkToRoom,
  isLinkedInRoom = false,
  closeOnAuth = false,
}: {
  open: boolean;
  onClose: () => void;
  auth: StoredClubAuth | null;
  onAuthChange: (auth: StoredClubAuth | null) => void;
  onLinkToRoom?: (token: string | null) => void;
  isLinkedInRoom?: boolean;
  closeOnAuth?: boolean;
}): JSX.Element | null {
  const [formMode, setFormMode] = useState<"signin" | "create">("signin");
  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [pin, setPin] = useState("");
  const [avatarColor, setAvatarColor] = useState<AvatarColorId>(() => pickRandomAvatar().avatarColor);
  const [avatarIcon, setAvatarIcon] = useState<AvatarIconId>(() => pickRandomAvatar().avatarIcon);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [stats, setStats] = useState<ClubProfileStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsReloadKey, setStatsReloadKey] = useState(0);

  const profileId = auth?.profile.id ?? null;

  /* Reset transient state whenever the sheet opens. */
  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPin("");
    if (!auth) {
      setFormMode("signin");
    }
  }, [open, auth]);

  /* Load club stats when signed in and visible. */
  useEffect(() => {
    if (!open || !profileId) {
      setStats(null);
      setStatsError(null);
      setStatsLoading(false);
      return;
    }
    let cancelled = false;
    setStatsLoading(true);
    setStatsError(null);
    fetchClubProfileStats(profileId)
      .then((result) => {
        if (cancelled) return;
        setStats(result);
        setStatsLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setStatsError(errorMessage(error));
        setStatsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, profileId, statsReloadKey]);

  const handleSignIn = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = handle.trim();
      if (trimmed.length < 2) {
        setFormError("Enter your club handle.");
        return;
      }
      if (!PIN_PATTERN.test(pin)) {
        setFormError("Your PIN must be exactly 4 digits.");
        return;
      }
      setSubmitting(true);
      setFormError(null);
      try {
        const result = await loginClubProfile({ handle: trimmed, pin });
        const next: StoredClubAuth = { profile: result.profile, token: result.token };
        saveClubAuth(next);
        onAuthChange(next);
        setPin("");
        if (closeOnAuth) onClose();
      } catch (error) {
        setFormError(errorMessage(error));
      } finally {
        setSubmitting(false);
      }
    },
    [handle, pin, onAuthChange, closeOnAuth, onClose],
  );

  const handleCreate = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmedHandle = handle.trim();
      const trimmedName = displayName.trim();
      if (!HANDLE_PATTERN.test(trimmedHandle)) {
        setFormError("Handle must be 2-20 letters, numbers, _ or -.");
        return;
      }
      if (trimmedName.length === 0) {
        setFormError("Add a display name for the leaderboard.");
        return;
      }
      if (trimmedName.length > 24) {
        setFormError("Display name must be 24 characters or fewer.");
        return;
      }
      if (!PIN_PATTERN.test(pin)) {
        setFormError("Pick a 4-digit PIN you can remember.");
        return;
      }
      setSubmitting(true);
      setFormError(null);
      try {
        const result = await createClubProfile({
          handle: trimmedHandle,
          displayName: trimmedName,
          pin,
          avatarColor,
          avatarIcon,
        });
        const next: StoredClubAuth = { profile: result.profile, token: result.token };
        saveClubAuth(next);
        onAuthChange(next);
        setPin("");
        if (closeOnAuth) onClose();
      } catch (error) {
        setFormError(errorMessage(error));
      } finally {
        setSubmitting(false);
      }
    },
    [handle, displayName, pin, avatarColor, avatarIcon, onAuthChange, closeOnAuth, onClose],
  );

  const handleSignOut = useCallback(() => {
    if (onLinkToRoom && isLinkedInRoom) {
      onLinkToRoom(null);
    }
    clearClubAuth();
    onAuthChange(null);
    setStats(null);
    setStatsError(null);
    setFormMode("signin");
    setPin("");
    setFormError(null);
  }, [onAuthChange, onLinkToRoom, isLinkedInRoom]);

  const handlePinChange = useCallback((raw: string) => {
    setPin(raw.replace(/\D/g, "").slice(0, 4));
  }, []);

  const statsEntry = stats?.stats ?? null;
  const recentGames = stats?.recentGames ?? [];

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={auth ? "Club Profile" : "Club Profile"}
      subtitle={
        auth
          ? "Your wins and crowns across every game night"
          : "Save your stats across every game night you host"
      }
      maxWidthClass="max-w-md"
    >
      {auth ? (
        <div className="space-y-4">
          {/* Identity card */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-4">
            <AvatarBadge
              color={auth.profile.avatarColor}
              icon={auth.profile.avatarIcon}
              size="xl"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xl font-bold leading-tight text-ink">
                {auth.profile.displayName}
              </p>
              <p className="truncate text-sm font-semibold text-terracotta">@{auth.profile.handle}</p>
              <p className="mt-1 flex items-center gap-1 text-xs text-stone">
                <Calendar className="h-3.5 w-3.5" />
                Member since {formatMemberSince(auth.profile.createdAt)}
              </p>
            </div>
          </div>

          {/* Stats grid */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
                Club record
              </p>
              <button
                type="button"
                onClick={() => setStatsReloadKey((key) => key + 1)}
                disabled={statsLoading}
                aria-label="Refresh stats"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full px-2 text-xs font-semibold text-stone transition-colors hover:bg-card-alt hover:text-ink disabled:opacity-50"
              >
                <RefreshCw className={"h-3.5 w-3.5 " + (statsLoading ? "animate-spin" : "")} />
                Refresh
              </button>
            </div>

            {statsError ? (
              <div className="rounded-xl border border-terracotta/25 bg-terracotta-soft px-3.5 py-3 text-sm text-[#9E371E]">
                <p>{statsError}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2"
                  onClick={() => setStatsReloadKey((key) => key + 1)}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <StatTile
                  label="Wins"
                  value={statsEntry ? String(statsEntry.wins) : statsLoading ? "…" : "0"}
                  icon={<Trophy className="h-4 w-4 text-ochre" />}
                />
                <StatTile
                  label="Podiums"
                  value={statsEntry ? String(statsEntry.podiums) : statsLoading ? "…" : "0"}
                  icon={<Crown className="h-4 w-4 text-terracotta" />}
                />
                <StatTile
                  label="Games"
                  value={statsEntry ? String(statsEntry.gamesPlayed) : statsLoading ? "…" : "0"}
                />
                <StatTile
                  label="Crowns"
                  value={statsEntry ? String(statsEntry.sessionCrowns) : statsLoading ? "…" : "0"}
                />
                <StatTile
                  label="Session pts"
                  value={statsEntry ? String(statsEntry.totalSessionPoints) : statsLoading ? "…" : "0"}
                />
                <StatTile
                  label="Win rate"
                  value={
                    statsEntry
                      ? Math.round(statsEntry.winRate * 100) + "%"
                      : statsLoading
                        ? "…"
                        : "0%"
                  }
                />
              </div>
            )}
          </div>

          {/* Room linking */}
          {onLinkToRoom ? (
            <div className="rounded-2xl border border-line bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">This room</p>
                  <p className="mt-0.5 text-xs leading-snug text-stone">
                    {isLinkedInRoom
                      ? "Your results tonight are counted under this profile."
                      : "Link your profile so tonight's games count toward your club record."}
                  </p>
                </div>
                {isLinkedInRoom ? (
                  <Pill tone="sage">Linked</Pill>
                ) : null}
              </div>
              <Button
                variant={isLinkedInRoom ? "secondary" : "sage"}
                size="md"
                fullWidth
                className="mt-3"
                onClick={() => onLinkToRoom(isLinkedInRoom ? null : auth.token)}
              >
                {isLinkedInRoom ? (
                  <>
                    <Unlink className="h-4 w-4" />
                    Unlink from Room
                  </>
                ) : (
                  <>
                    <Link2 className="h-4 w-4" />
                    Link to This Room
                  </>
                )}
              </Button>
            </div>
          ) : null}

          {/* Recent games */}
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
              Recent games
            </p>
            {statsLoading && recentGames.length === 0 ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-card px-4 py-6 text-sm text-stone">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Loading your record…
              </div>
            ) : recentGames.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card px-4 py-5 text-center text-sm leading-relaxed text-stone">
                No finished games yet. Play a round tonight to put your name on the board.
              </div>
            ) : (
              <ul className="space-y-2">
                {recentGames.slice(0, 6).map((game) => (
                  <li
                    key={game.id}
                    className="flex items-center gap-3 rounded-xl border border-line bg-card px-3.5 py-2.5"
                  >
                    <Pill tone={rankTone(game.rank)} className="shrink-0 tabular-nums">
                      {ordinal(game.rank)}
                    </Pill>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">
                        {gameLabel(game.gameId)}
                        <span className="font-normal text-stone"> · {game.roomName}</span>
                      </p>
                      <p className="truncate text-xs text-stone">
                        {game.rawScore} pts
                        {game.sessionPointsAwarded > 0
                          ? " · +" + game.sessionPointsAwarded + " session"
                          : ""}
                        {game.finishedAt > 0 ? " · " + formatShortDate(game.finishedAt) : ""}
                      </p>
                    </div>
                    {game.rank === 1 ? <Trophy className="h-4 w-4 shrink-0 text-ochre" /> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <Button variant="danger" size="md" fullWidth onClick={handleSignOut}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
            <Button variant="ghost" size="md" fullWidth onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mode switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-line bg-card-alt p-1">
            <button
              type="button"
              onClick={() => {
                setFormMode("signin");
                setFormError(null);
              }}
              aria-pressed={formMode === "signin"}
              className={
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors " +
                (formMode === "signin"
                  ? "bg-card text-ink shadow-[0_1px_2px_rgba(31,26,23,0.1)]"
                  : "text-stone hover:text-ink")
              }
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setFormMode("create");
                setFormError(null);
              }}
              aria-pressed={formMode === "create"}
              className={
                "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors " +
                (formMode === "create"
                  ? "bg-card text-ink shadow-[0_1px_2px_rgba(31,26,23,0.1)]"
                  : "text-stone hover:text-ink")
              }
            >
              <UserPlus className="h-4 w-4" />
              Create Profile
            </button>
          </div>

          {formMode === "signin" ? (
            <form onSubmit={(event) => void handleSignIn(event)} className="space-y-3.5">
              <div>
                <label
                  htmlFor="club-handle"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone"
                >
                  Club handle
                </label>
                <input
                  id="club-handle"
                  name="handle"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                  placeholder="e.g. tabletop_tom"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="club-pin-signin"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone"
                >
                  4-digit PIN
                </label>
                <input
                  id="club-pin-signin"
                  name="pin"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={pin}
                  onChange={(event) => handlePinChange(event.target.value)}
                  placeholder="••••"
                  className={INPUT_CLASS + " tabular-nums tracking-[0.5em]"}
                />
              </div>
              {formError ? <FormError message={formError} /> : null}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    Sign In
                  </>
                )}
              </Button>
              <p className="text-center text-xs leading-relaxed text-stone">
                New here? Switch to{" "}
                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center px-2 font-semibold text-terracotta underline-offset-2 hover:underline"
                  onClick={() => {
                    setFormMode("create");
                    setFormError(null);
                  }}
                >
                  Create Profile
                </button>{" "}
                to claim a handle.
              </p>
            </form>
          ) : (
            <form onSubmit={(event) => void handleCreate(event)} className="space-y-3.5">
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
                <AvatarBadge color={avatarColor} icon={avatarIcon} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-bold leading-tight text-ink">
                    {displayName.trim() || "Your club name"}
                  </p>
                  <p className="truncate text-sm font-semibold text-terracotta">
                    @{handle.trim() || "handle"}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="club-handle-create"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone"
                >
                  Club handle
                </label>
                <input
                  id="club-handle-create"
                  name="handle"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={20}
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                  placeholder="letters, numbers, _ or -"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="club-display-name"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone"
                >
                  Display name
                </label>
                <input
                  id="club-display-name"
                  name="displayName"
                  type="text"
                  autoComplete="nickname"
                  maxLength={24}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Shown on the leaderboard"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label
                  htmlFor="club-pin-create"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone"
                >
                  4-digit PIN
                </label>
                <input
                  id="club-pin-create"
                  name="pin"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={pin}
                  onChange={(event) => handlePinChange(event.target.value)}
                  placeholder="••••"
                  className={INPUT_CLASS + " tabular-nums tracking-[0.5em]"}
                />
                <p className="mt-1.5 text-xs text-stone">
                  Used with your handle to sign back in on any device.
                </p>
              </div>

              <div className="rounded-2xl border border-line bg-card p-3.5">
                <AvatarPicker
                  color={avatarColor}
                  icon={avatarIcon}
                  onColorChange={setAvatarColor}
                  onIconChange={setAvatarIcon}
                  compact
                />
              </div>

              {formError ? <FormError message={formError} /> : null}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Creating profile…
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Create Club Profile
                  </>
                )}
              </Button>
              <p className="text-center text-xs leading-relaxed text-stone">
                Already have a Club Profile? Switch to{" "}
                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center px-2 font-semibold text-terracotta underline-offset-2 hover:underline"
                  onClick={() => {
                    setFormMode("signin");
                    setFormError(null);
                  }}
                >
                  Sign in
                </button>
              </p>
            </form>
          )}
        </div>
      )}
    </SheetModal>
  );
}

function StatTile({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: JSX.Element;
}): JSX.Element {
  return (
    <div className="rounded-xl border border-line bg-card px-2 py-2.5 text-center">
      <p className="flex items-center justify-center gap-1 text-xl font-bold leading-none text-ink tabular-nums">
        {icon}
        {value}
      </p>
      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wide text-stone">{label}</p>
    </div>
  );
}

function FormError({ message }: { message: string }): JSX.Element {
  return (
    <p
      role="alert"
      className="rounded-xl border border-terracotta/30 bg-terracotta-soft px-3.5 py-2.5 text-sm font-medium text-[#9E371E]"
    >
      {message}
    </p>
  );
}
