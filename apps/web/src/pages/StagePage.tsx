import {
  Crown,
  Flame,
  Loader2,
  Maximize2,
  Minimize2,
  Power,
  QrCode,
  RefreshCw,
  Tv,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { getAvatarColor, normalizeRoomCode } from "@raucous/shared";

import { ErrorBoundary } from "../components/ErrorBoundary";
import { GameWheelModal } from "../components/GameWheelModal";
import { useFocusTrap } from "../components/focusTrap";
import { LeaderboardPanel } from "../components/LeaderboardSheet";
import { ReactionStageOverlay } from "../components/Reactions";
import { ThemeToggle } from "../components/ThemeToggle";
import { VictoryCeremony } from "../components/VictoryCeremony";
import {
  AvatarBadge,
  GameIcon,
  QrCodeCard,
  RaucousLogo,
  RaucousMark,
  ToastStack,
} from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import { useRoomSocket } from "../hooks/useRoomSocket";
import { useWakeLock } from "../hooks/useWakeLock";
import {
  GAME_MANIFESTS,
  getEffectiveManifestCopy,
  getGameManifest,
  useClientGameModule,
} from "../lib/games";
import { probeAudioUnlocked, subscribeAudioUnlock, unlockAudio } from "../lib/sound";
import { saveLastTvRoomCode } from "../lib/storage";

const TV_BTN =
  "inline-flex h-10 items-center gap-1.5 rounded-xl border border-felt-line bg-felt-card px-3 text-xs font-bold text-[#FAF6EF] transition-colors hover:border-[#6E655D]";

export function StagePage() {
  const { code: codeParam } = useParams<{ code: string }>();
  const normalizedCode = normalizeRoomCode(codeParam ?? "");
  const { soundMuted, toggleSoundMuted } = useClubAuth();
  useWakeLock(true);

  const {
    status,
    errorCode,
    errorMessage,
    roomClosed,
    snapshot,
    toasts,
    dismissToast,
    reactions,
    activeWheelSpin,
    dismissWheelSpin,
    reconnectNow,
  } = useRoomSocket({ code: normalizedCode, mode: "stage" });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [qrOverlayOpen, setQrOverlayOpen] = useState(false);
  const qrOverlayRef = useFocusTrap<HTMLDivElement>(qrOverlayOpen, () => setQrOverlayOpen(false));
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => probeAudioUnlocked());

  useEffect(() => {
    setAudioUnlocked(probeAudioUnlocked());
    const unsub = subscribeAudioUnlock((unlocked) => setAudioUnlocked(unlocked));
    return unsub;
  }, []);

  useEffect(() => {
    if (audioUnlocked) return;
    const handleUnlockGesture = () => {
      unlockAudio();
    };
    window.addEventListener("pointerdown", handleUnlockGesture, { passive: true });
    window.addEventListener("keydown", handleUnlockGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleUnlockGesture);
      window.removeEventListener("keydown", handleUnlockGesture);
    };
  }, [audioUnlocked]);

  const activeGame = snapshot?.activeGame ?? null;
  const {
    module: activeModule,
    loading: activeModuleLoading,
    error: activeModuleError,
  } = useClientGameModule(activeGame?.gameId ?? null);

  useEffect(() => {
    if (snapshot?.room.code) {
      saveLastTvRoomCode(snapshot.room.code);
    }
  }, [snapshot?.room.code]);

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleChange);
    return () => document.removeEventListener("fullscreenchange", handleChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browsers can block fullscreen without a direct gesture; ignore politely.
    }
  };

  if (!normalizedCode) {
    return <Navigate to="/" replace />;
  }

  /* ----------------------------- Error screens ----------------------------- */
  if (roomClosed || errorCode === "ROOM_CLOSED") {
    return (
      <div className="bg-stage-felt flex min-h-dvh flex-col items-center justify-center gap-5 px-6 py-12 text-[#FAF6EF]">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-terracotta text-white">
          <Power size={32} />
        </div>
        <div className="max-w-md text-center">
          <h1 className="font-display text-4xl font-black">Game night wrapped up</h1>
          <p className="mt-2 text-base font-medium text-[#B8AB9C]">
            {errorMessage ?? "The host closed this room for everyone."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/tv"
            className="inline-flex items-center gap-2 rounded-2xl bg-terracotta px-6 py-3 text-sm font-bold text-white"
          >
            <Tv size={16} /> Back to TV Launcher
          </Link>
          <Link to="/" className={TV_BTN}>
            Phone Home
          </Link>
        </div>
      </div>
    );
  }

  if (errorCode === "ROOM_NOT_FOUND" || errorCode === "INVALID_TOKEN") {
    return (
      <div className="bg-stage-felt flex min-h-dvh flex-col items-center justify-center gap-5 px-6 py-12 text-[#FAF6EF]">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-terracotta text-white">
          <RaucousMark className="h-10 w-10" />
        </div>
        <div className="max-w-md text-center">
          <h1 className="font-display text-4xl font-black">Room not found</h1>
          <p className="mt-2 text-base font-medium text-[#B8AB9C]">
            {errorMessage ?? "This game night has wrapped up. Head home and start a fresh table."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/tv"
            className="inline-flex items-center gap-2 rounded-2xl bg-terracotta px-6 py-3 text-sm font-bold text-white"
          >
            <Tv size={16} /> Back to TV Launcher
          </Link>
          <Link to="/" className={TV_BTN}>
            Phone Home
          </Link>
        </div>
      </div>
    );
  }

  /* -------------------------------- Loading -------------------------------- */
  if (!snapshot) {
    return (
      <div className="bg-stage-felt flex min-h-dvh flex-col items-center justify-center gap-4 px-6 py-12 text-[#FAF6EF]">
        <Loader2 className="animate-spin text-terracotta" size={34} />
        <div className="text-center">
          <h1 className="font-display text-3xl font-black">Warming up the big screen...</h1>
          <p className="mt-1.5 text-sm font-medium text-[#B8AB9C]">
            Connecting to room <span className="font-bold tracking-[0.18em] text-[#FAF6EF]">{normalizedCode}</span>
            {status === "reconnecting" ? " — reconnecting." : "."}
          </p>
        </div>
        {status === "error" ? (
          <button type="button" onClick={reconnectNow} className={TV_BTN}>
            <RefreshCw size={15} /> Try Again
          </button>
        ) : null}
      </div>
    );
  }

  const { room, sessionLeaderboard, sessionTeamLeaderboard, serverNow } = snapshot;
  const joinUrl = `${window.location.origin}/?code=${encodeURIComponent(room.code)}`;
  const inGame = room.status === "in_game" && activeGame !== null;
  const StageViewComponent = activeModule?.StageView ?? null;
  const selectedManifest = getGameManifest(room.selectedGameId) ?? GAME_MANIFESTS[0] ?? null;
  const selectedCopy = selectedManifest
    ? getEffectiveManifestCopy(selectedManifest, room.selectedGameConfig)
    : null;
  const sessionTop = [...sessionLeaderboard].sort(
    (a, b) => a.rank - b.rank || b.sessionPoints - a.sessionPoints,
  )[0] ?? null;
  const streakLeader = sessionLeaderboard.reduce<
    (typeof sessionLeaderboard)[number] | null
  >((best, entry) => {
    const streak = entry.winStreak ?? 0;
    if (streak < 2) return best;
    if (best === null || streak > (best.winStreak ?? 0)) return entry;
    return best;
  }, null);
  const showRivalryBar = !inGame && room.gameHistoryCount > 0 && sessionLeaderboard.length > 0;

  return (
    <div
      className="bg-stage-felt flex h-dvh flex-col overflow-hidden text-[#FAF6EF]"
    >
      {/* Top TV bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-felt-line/80 px-5 py-3">
        <div className="flex items-center gap-3">
          <RaucousLogo size="md" tone="stage" subtitle={room.name} />
          {status !== "connected" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-ochre/50 bg-ochre/15 px-2.5 py-1 text-xs font-bold text-[#F5D592]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-ochre" />
              {status === "error" ? "Offline" : "Reconnecting..."}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-2xl border border-felt-line bg-felt-card px-4 py-1.5">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#B8AB9C]">
              Code
            </span>
            <span
              className={`font-display tabular-nums font-black text-[#FAF6EF] ${
                room.code.length > 7
                  ? "text-lg tracking-[0.12em]"
                  : room.code.length > 5
                    ? "text-xl tracking-[0.16em]"
                    : "text-2xl tracking-[0.22em] indent-[0.22em]"
              }`}
            >
              {room.code}
            </span>
          </div>
          <span className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-felt-line bg-felt-card px-3 text-xs font-bold text-[#FAF6EF]">
            <Users size={15} />
            {room.participants.length} {room.participants.length === 1 ? "player" : "players"}
          </span>
          <Link to="/tv" className={TV_BTN} aria-label="Switch room on TV">
            <Tv size={16} />
            <span className="hidden lg:inline">Switch Room</span>
          </Link>
          <button
            type="button"
            onClick={() => setQrOverlayOpen((prev) => !prev)}
            className={TV_BTN}
            aria-label="Toggle QR overlay"
          >
            <QrCode size={16} />
            <span className="hidden md:inline">Toggle QR Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={TV_BTN}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            <span className="hidden sm:inline">
              {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            </span>
          </button>
          <ThemeToggle dark />
          {!soundMuted && !audioUnlocked ? (
            <button
              type="button"
              onClick={() => unlockAudio()}
              aria-label="Tap for TV Sound to enable audio"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#E7B44E] bg-[#E7B44E] px-3 text-xs font-extrabold text-[#241B14] shadow-[0_0_0_2px_rgba(231,180,78,0.25)] transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E7B44E] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1C1714]"
            >
              <Volume2
                size={16}
                className="shrink-0 animate-pulse"
                aria-hidden="true"
              />
              <span>Tap for TV Sound</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              toggleSoundMuted();
            }}
            className={TV_BTN}
            aria-label={soundMuted ? "Unmute sounds" : "Mute sounds"}
          >
            {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </header>

      {/* ----------------------------- Lobby view ----------------------------- */}
      {!inGame ? (
        <div className="mx-auto grid min-h-0 w-full max-w-[1400px] flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-[minmax(320px,420px)_1fr] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 lg:px-8 lg:py-4">
          {/* QR column */}
          <section className="g-stage-card flex min-h-0 flex-col items-center gap-3 p-5">
            <div className="text-center">
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B8AB9C]">
                Scan to join
              </div>
              <h2 className="font-display mt-1 max-w-full break-words text-3xl font-black leading-tight text-[#FAF6EF] [overflow-wrap:anywhere]">
                {room.name}
              </h2>
            </div>
            <QrCodeCard url={joinUrl} roomCode={room.code} dark size={260} showActions={false} />
            <div className="max-w-full break-all text-center text-xs font-medium text-[#B8AB9C]">
              {joinUrl}
            </div>
          </section>

          {/* Roster / game / standings column */}
          <section className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
            {/* Tonight's rivalry & momentum strip */}
            {showRivalryBar ? (
              <div className="g-stage-card flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-ochre/40 bg-gradient-to-r from-[#2E2119] to-[#1F1915] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta/20 text-[#FFB199]">
                    <Flame size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                      Tonight&apos;s Rivalry
                    </div>
                    <div className="font-display tabular-nums text-xl font-black leading-tight text-[#FAF6EF]">
                      {room.gameHistoryCount}{" "}
                      {room.gameHistoryCount === 1 ? "game" : "games"} played
                    </div>
                  </div>
                </div>

                {sessionTop ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Crown
                      className="h-6 w-6 shrink-0 text-[#E7B44E]"
                      strokeWidth={2.4}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                        Reigning Champ
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-display max-w-[240px] truncate text-xl font-black leading-tight text-[#FAF6EF]">
                          {sessionTop.nickname}
                        </span>
                        <span className="font-display tabular-nums text-lg font-black leading-tight text-[#E7B44E]">
                          {sessionTop.sessionPoints}
                          <span className="ml-1 text-xs font-bold uppercase tracking-wide text-[#B8AB9C]">
                            pts
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}

                {streakLeader ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex h-10 min-w-0 shrink items-center gap-1.5 rounded-full border-2 border-[#E05A47]/70 bg-[#E05A47]/20 px-3 text-sm font-black tracking-wide text-[#FFB199] tabular-nums">
                      <Flame size={16} className="shrink-0" strokeWidth={2.5} aria-hidden="true" />
                      <span className="max-w-[200px] truncate">
                        {streakLeader.nickname} · {streakLeader.winStreak ?? 0}x Streak
                      </span>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Live roster chips */}
            <div className="g-stage-card shrink-0 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-terracotta/20 text-[#FFB199]">
                    <Users size={18} />
                  </span>
                  <h3 className="font-display text-xl font-bold text-[#FAF6EF]">At the Table</h3>
                </div>
                <span className="rounded-full border border-felt-line px-2.5 py-1 text-xs font-bold text-[#FAF6EF]">
                  {room.participants.length} here
                </span>
              </div>
              {room.participants.length === 0 ? (
                <p className="text-sm font-medium text-[#B8AB9C]">
                  Waiting for the first players to scan in...
                </p>
              ) : (
                <ul className="flex flex-wrap gap-2.5">
                  {room.participants.map((participant) => (
                    <li
                      key={participant.id}
                      className="animate-pop flex items-center gap-2 rounded-2xl border border-felt-line bg-[#1C1815]/70 px-3 py-2"
                    >
                      <AvatarBadge
                        color={participant.avatarColor}
                        icon={participant.avatarIcon}
                        size="md"
                        showOnline
                        online={participant.connected}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="max-w-[150px] truncate text-sm font-bold text-[#FAF6EF]">
                            {participant.nickname}
                          </span>
                          {participant.isGm ? (
                            <Crown size={13} className="shrink-0 text-ochre" />
                          ) : null}
                          {participant.isGm && participant.gmMode === "moderating" ? (
                            <span className="rounded-full bg-cobalt/25 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-[#B9D0F5]">
                              MOD
                            </span>
                          ) : null}
                        </div>
                        {participant.clubHandle ? (
                          <div className="text-xs font-semibold text-[#B8AB9C]">
                            @{participant.clubHandle}
                          </div>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Room-wide persistent teams preview on TV */}
            {room.roomTeams?.enabled && room.roomTeams.teams.length > 0 ? (
              <div className="g-stage-card shrink-0 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                    Room-Wide Squads
                  </div>
                  <span className="rounded-full border border-cobalt/50 bg-cobalt/20 px-2.5 py-0.5 text-xs font-bold text-[#B9D0F5]">
                    {room.roomTeams.teams.length} teams synced
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {room.roomTeams.teams.map((team) => {
                    const swatch = getAvatarColor(team.color);
                    return (
                      <div
                        key={team.id}
                        className="rounded-2xl border border-felt-line bg-[#1C1815]/70 p-3"
                        style={{ borderTop: `3px solid ${swatch.hex}` }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display truncate text-base font-bold text-[#FAF6EF]">
                            {team.name}
                          </span>
                          <span className="text-xs font-bold text-[#B8AB9C]">
                            {team.memberIds.length}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {team.memberIds.map((id) => {
                            const member = room.participants.find((p) => p.id === id);
                            if (!member) return null;
                            return (
                              <span
                                key={member.id}
                                className="inline-flex items-center gap-1 rounded-full border border-felt-line bg-felt-card px-2 py-0.5 text-xs font-semibold text-[#FAF6EF]"
                              >
                                {member.nickname}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Selected game */}
            {selectedManifest && selectedCopy ? (
              <div className="g-stage-card shrink-0 p-4">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8AB9C]">
                  Up Next
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <span
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: `${selectedManifest.accentColor}33`, color: selectedManifest.accentColor }}
                    aria-hidden="true"
                  >
                    <GameIcon icon={selectedManifest.icon} className="h-7 w-7" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-2xl font-black leading-tight text-[#FAF6EF]">
                      {selectedManifest.name}
                    </div>
                    <div className="text-sm font-medium text-[#B8AB9C]">
                      {selectedCopy.tagline}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                  <span className="rounded-full border border-felt-line px-2.5 py-1 text-[#FAF6EF]">
                    {selectedManifest.minPlayers === selectedManifest.maxPlayers
                      ? `${selectedManifest.minPlayers} players`
                      : `${selectedManifest.minPlayers}–${selectedManifest.maxPlayers} players`}
                  </span>
                  {selectedManifest.supportsBigScreen ? (
                    <span className="rounded-full border border-cobalt/50 bg-cobalt/20 px-2.5 py-1 text-[#B9D0F5]">
                      Big Screen
                    </span>
                  ) : null}
                  {selectedManifest.supportsLeaderboard ? (
                    <span className="rounded-full border border-ochre/50 bg-ochre/20 px-2.5 py-1 text-[#F5D592]">
                      Live Leaderboard
                    </span>
                  ) : null}
                  {selectedManifest.supportsTeams ? (
                    <span className="rounded-full border border-sage/50 bg-sage/20 px-2.5 py-1 text-[#9BE8CB]">
                      Teams
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="g-stage-card shrink-0 p-4 text-sm font-medium text-[#B8AB9C]">
                The host is picking tonight's game...
              </div>
            )}

            {/* Tonight's session standings */}
            {room.gameHistoryCount > 0 ? (
              <div className="g-stage-card min-h-0 overflow-y-auto p-4">
                <LeaderboardPanel
                  defaultTab="session"
                  activeGameLeaderboard={activeGame?.leaderboard ?? null}
                  activeGameName={activeGame?.manifest.name ?? null}
                  sessionLeaderboard={sessionLeaderboard}
                  sessionTeamLeaderboard={sessionTeamLeaderboard}
                  sessionScoringMode={room.sessionScoringMode}
                  currentParticipantId={null}
                  currentClubProfileId={null}
                  dark
                />
              </div>
            ) : (
              <div className="g-stage-card shrink-0 p-4 text-center text-sm font-medium text-[#B8AB9C]">
                Tonight's session standings appear here after the first game wraps.
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* --------------------------- In-game stage ---------------------------- */}
      {inGame && activeGame ? (
        activeGame.isFinished ? (
          <ErrorBoundary
            darkSurface
            resetKey={`${activeGame.gameId}:finished`}
            title="Big Screen hit a snag"
            fallbackActionLabel="Reload Stage"
            onReset={reconnectNow}
          >
            <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden px-3 py-1">
              <VictoryCeremony
                dark
                gameName={activeGame.manifest.name}
                leaderboard={activeGame.leaderboard}
                sessionLeaderboard={sessionLeaderboard}
                isGm={false}
              />
            </div>
          </ErrorBoundary>
        ) : activeModuleLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="animate-spin text-terracotta" size={30} />
            <h2 className="font-display text-3xl font-black">
              Loading {activeGame.manifest.name}...
            </h2>
            <p className="text-sm font-medium text-[#B8AB9C]">
              Warming up the big screen — one moment.
            </p>
          </div>
        ) : StageViewComponent ? (
          <ErrorBoundary
            darkSurface
            resetKey={`${activeGame.gameId}:${(activeGame.view as { phase?: string } | null)?.phase ?? ""}:0`}
            title="Big Screen hit a snag"
            fallbackActionLabel="Reload Stage"
            onReset={reconnectNow}
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden">
              <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden">
                <StageViewComponent
                  view={activeGame.view}
                  participants={room.participants}
                  timers={activeGame.timers}
                  leaderboard={activeGame.leaderboard}
                  serverNow={serverNow}
                  roomCode={room.code}
                  joinUrl={joinUrl}
                />
              </div>
            </div>
          </ErrorBoundary>
        ) : activeModuleError && !activeModule ? (
          <div
            role="alert"
            className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-terracotta">
              <RefreshCw size={32} aria-hidden="true" />
            </span>
            <h2 className="font-display text-3xl font-black">
              Couldn&apos;t load {activeGame.manifest.name}
            </h2>
            <p className="max-w-md text-sm font-medium text-[#B8AB9C]">
              The big-screen view didn&apos;t finish downloading. Check the connection and reload to
              bring the game back.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-tactile inline-flex min-h-[48px] items-center gap-2 rounded-2xl border-2 border-[#FAF6EF] bg-[#B23C22] px-5 py-2.5 text-base font-black text-white"
            >
              <RefreshCw size={18} aria-hidden="true" /> Retry / Reload
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Loader2 className="animate-spin text-terracotta" size={28} />
            <h2 className="font-display text-3xl font-black">
              {activeGame.manifest.name} is live
            </h2>
            <p className="text-sm font-medium text-[#B8AB9C]">
              Waiting for the big-screen view to come through...
            </p>
          </div>
        )
      ) : null}

      {/* Centered dismissible QR overlay (lobby or in-game) toggled from the top TV bar */}
      {qrOverlayOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
          onClick={() => setQrOverlayOpen(false)}
        >
          <div
            ref={qrOverlayRef}
            role="dialog"
            aria-modal="true"
            aria-label="Room QR code"
            tabIndex={-1}
            className="animate-pop relative rounded-3xl border border-felt-line bg-felt-card p-6 outline-none"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQrOverlayOpen(false)}
              aria-label="Close QR overlay"
              className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-felt-line bg-[#1C1815] text-[#FAF6EF]"
            >
              <X size={16} />
            </button>
            <div className="text-center">
              <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B8AB9C]">
                Scan to join
              </div>
              <div className="font-display mt-1 max-w-full break-words text-2xl font-black text-[#FAF6EF] [overflow-wrap:anywhere]">
                {room.name}
              </div>
            </div>
            <div className="mt-4 flex justify-center">
              <QrCodeCard url={joinUrl} roomCode={room.code} dark size={300} />
            </div>
            <div
              className={`font-display tabular-nums mt-4 text-center font-black text-[#FAF6EF] ${
                room.code.length > 7
                  ? "text-2xl tracking-[0.14em]"
                  : "text-4xl tracking-[0.28em] indent-[0.28em]"
              }`}
            >
              {room.code}
            </div>
          </div>
        </div>
      ) : null}

      {/* Live crowd reactions & hype meter — always on across lobby and in-game */}
      <ReactionStageOverlay reactions={reactions} mode="stage" />

      {/* Synchronized game-night wheel — mirrors the GM's spin on the big screen */}
      <GameWheelModal
        dark
        open={Boolean(activeWheelSpin)}
        spin={activeWheelSpin}
        manifests={GAME_MANIFESTS}
        isGm={false}
        onSpin={() => {}}
        onClose={dismissWheelSpin}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
