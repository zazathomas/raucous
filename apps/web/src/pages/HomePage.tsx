import {
  ArrowRight,
  Crown,
  Loader2,
  PartyPopper,
  QrCode,
  RotateCcw,
  Trophy,
  Tv,
  UserRound,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  DEFAULT_AVATAR_COLOR_ID,
  DEFAULT_AVATAR_ICON_ID,
  isValidRoomCode,
  normalizeRoomCode,
  pickRandomAvatar,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
} from "@raucous/shared";
import type {
  AvatarColorId,
  AvatarIconId,
  RoomPreviewResponse,
  SessionScoringMode,
} from "@raucous/shared";

import { ClubProfileModal } from "../components/ClubProfileModal";
import { LeaderboardSheet } from "../components/LeaderboardSheet";
import type { LeaderboardTab } from "../components/LeaderboardSheet";
import type { WorkshopGameId } from "../components/PackWorkshopModal";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  AvatarBadge,
  AvatarPicker,
  Button,
  Card,
  GameIcon,
  Pill,
  PwaInstallBanner,
  RaucousLogo,
  SheetModal,
} from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import { ApiError, createRoom, fetchRoomPreview } from "../lib/api";
import { GAME_MANIFESTS, getGameManifest } from "../lib/games";
import { unlockAudio } from "../lib/sound";
import {
  clearRoomSession,
  getSavedIdentity,
  listRecentRoomSessions,
  saveIdentity,
  saveRoomSession,
} from "../lib/storage";
import type { StoredRoomSession } from "../lib/storage";

const INPUT_CLASS =
  "w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-3 text-base font-semibold text-ink placeholder:font-medium placeholder:text-stone focus:border-terracotta focus:outline-none";

const PackWorkshopModal = lazy(() =>
  import("../components/PackWorkshopModal").then((m) => ({ default: m.PackWorkshopModal })),
);

function scoringOptionClass(active: boolean): string {
  return `rounded-2xl border-2 px-3 py-3 text-left transition-colors ${
    active
      ? "border-terracotta bg-terracotta-soft"
      : "border-line bg-card hover:border-line-strong"
  }`;
}

export function HomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clubAuth, setClubAuth, soundMuted, toggleSoundMuted } = useClubAuth();

  const manifests = GAME_MANIFESTS;

  /* ------------------------ Resumable active rooms ------------------------ */
  interface ResumableRoom {
    session: StoredRoomSession;
    preview: RoomPreviewResponse;
  }

  const [resumableRooms, setResumableRooms] = useState<ResumableRoom[]>([]);

  useEffect(() => {
    const recent = listRecentRoomSessions().slice(0, 3);
    if (recent.length === 0) return;

    let cancelled = false;
    void Promise.all(
      recent.map(async (session): Promise<ResumableRoom | null> => {
        try {
          const live = await fetchRoomPreview(session.roomCode);
          if (live.status === "closed") {
            clearRoomSession(session.roomCode);
            return null;
          }
          return { session, preview: live };
        } catch (err: unknown) {
          if (err instanceof ApiError && err.status === 404) {
            clearRoomSession(session.roomCode);
          }
          return null;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      setResumableRooms(results.filter((item): item is ResumableRoom => item !== null));
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleDismissResumable = (roomCode: string) => {
    clearRoomSession(roomCode);
    setResumableRooms((prev) => prev.filter((item) => item.session.roomCode !== roomCode));
  };

  /* ------------------------------ Join by code ----------------------------- */
  const queryRoomCode = useMemo(() => {
    const raw =
      searchParams.get("code") ?? searchParams.get("join") ?? searchParams.get("room") ?? "";
    return normalizeRoomCode(raw).slice(0, ROOM_CODE_MAX_LENGTH);
  }, [searchParams]);

  const [code, setCode] = useState(() => queryRoomCode);
  const [autoFilledFromLink, setAutoFilledFromLink] = useState(() => queryRoomCode.length > 0);
  const [preview, setPreview] = useState<RoomPreviewResponse | null>(null);
  const [previewState, setPreviewState] = useState<
    "idle" | "loading" | "found" | "missing" | "error"
  >("idle");

  // Keep input synced if user navigates to /?code=... while Home is mounted.
  useEffect(() => {
    if (queryRoomCode.length > 0) {
      setCode(queryRoomCode);
      setAutoFilledFromLink(true);
    }
  }, [queryRoomCode]);

  const codeValid = isValidRoomCode(code);

  useEffect(() => {
    if (!codeValid) {
      setPreview(null);
      setPreviewState("idle");
      return;
    }
    let cancelled = false;
    setPreviewState("loading");
    const delayMs = autoFilledFromLink ? 0 : 220;
    const timer = window.setTimeout(() => {
      fetchRoomPreview(code)
        .then((response) => {
          if (cancelled) return;
          setPreview(response);
          setPreviewState("found");
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setPreview(null);
          if (error instanceof ApiError && error.status === 404) {
            setPreviewState("missing");
          } else {
            setPreviewState("error");
          }
        });
    }, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, codeValid, autoFilledFromLink]);

  /* ------------------------------ Host a night ----------------------------- */
  const [hostOpen, setHostOpen] = useState(false);
  const [hostGameId, setHostGameId] = useState<string | null>(null);
  const [roomName, setRoomName] = useState("Friday Game Night");
  const [customRoomCode, setCustomRoomCode] = useState("");
  const [hostNickname, setHostNickname] = useState("");
  const [hostColor, setHostColor] = useState<AvatarColorId>(DEFAULT_AVATAR_COLOR_ID);
  const [hostIcon, setHostIcon] = useState<AvatarIconId>(DEFAULT_AVATAR_ICON_ID);
  const [scoringMode, setScoringMode] = useState<SessionScoringMode>("placement");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const hostGameManifest = hostGameId ? getGameManifest(hostGameId) : undefined;

  const openHostModal = (gameId?: string) => {
    const saved = getSavedIdentity();
    const random = pickRandomAvatar();
    setRoomName("Friday Game Night");
    setCustomRoomCode("");
    setHostNickname(clubAuth?.profile.displayName ?? saved?.nickname ?? "");
    setHostColor(clubAuth?.profile.avatarColor ?? saved?.avatarColor ?? random.avatarColor);
    setHostIcon(clubAuth?.profile.avatarIcon ?? saved?.avatarIcon ?? random.avatarIcon);
    setScoringMode("placement");
    setHostGameId(gameId ?? null);
    setCreateError(null);
    setHostOpen(true);
  };

  const normalizedCustomCode = normalizeRoomCode(customRoomCode).slice(0, ROOM_CODE_MAX_LENGTH);
  const customCodeInvalid =
    normalizedCustomCode.length > 0 && !isValidRoomCode(normalizedCustomCode);

  const handleCreateRoom = async () => {
    const trimmedNickname = hostNickname.trim();
    if (!trimmedNickname) {
      setCreateError("Pick a nickname so friends know who's hosting.");
      return;
    }
    if (customCodeInvalid) {
      setCreateError(
        `Custom room code must be ${ROOM_CODE_MIN_LENGTH}–${ROOM_CODE_MAX_LENGTH} letters or numbers (or leave blank to auto-generate).`,
      );
      return;
    }
    const trimmedRoomName = roomName.trim() || "Friday Game Night";
    setCreating(true);
    setCreateError(null);
    try {
      const response = await createRoom({
        roomName: trimmedRoomName,
        roomCode: normalizedCustomCode || undefined,
        nickname: trimmedNickname,
        avatarColor: hostColor,
        avatarIcon: hostIcon,
        clubProfileToken: clubAuth?.token,
        sessionScoringMode: scoringMode,
      });
      saveRoomSession(response.roomCode, {
        roomCode: response.roomCode,
        roomId: response.roomId,
        participantId: response.participantId,
        deviceToken: response.deviceToken,
        savedAt: Date.now(),
        roomName: trimmedRoomName,
        isGm: true,
      });
      saveIdentity({
        nickname: trimmedNickname,
        avatarColor: hostColor,
        avatarIcon: hostIcon,
      });
      unlockAudio();
      setHostOpen(false);
      navigate(
        hostGameId
          ? `/room/${response.roomCode}?game=${encodeURIComponent(hostGameId)}`
          : `/room/${response.roomCode}`,
      );
    } catch (error: unknown) {
      setCreateError(
        error instanceof Error ? error.message : "Couldn't open the room. Give it another try.",
      );
    } finally {
      setCreating(false);
    }
  };

  /* --------------------------------- Modals -------------------------------- */
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardTab>("club");
  const [packOpen, setPackOpen] = useState(false);
  const [packInitialGame, setPackInitialGame] = useState<WorkshopGameId | undefined>(undefined);

  const openClubLeaderboard = () => {
    setLeaderboardTab("club");
    setLeaderboardOpen(true);
  };

  const openPackWorkshop = () => {
    setPackInitialGame(undefined);
    setPackOpen(true);
  };

  return (
    <div className="bg-tabletop min-h-dvh safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-10">
        {/* Top nav */}
        <header className="flex items-center justify-between gap-2">
          <h1 className="sr-only">Raucous — Play Loud</h1>
          <RaucousLogo size="md" subtitle="Play Loud" />
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={toggleSoundMuted}
              aria-label={soundMuted ? "Unmute sounds" : "Mute sounds"}
              title={soundMuted ? "Unmute sounds" : "Mute sounds"}
              className="btn-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink"
            >
              {soundMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button
              type="button"
              onClick={() => setClubModalOpen(true)}
              className="btn-tactile inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-card px-2.5 text-xs font-bold text-ink sm:px-3"
            >
              {clubAuth ? (
                <>
                  <AvatarBadge
                    color={clubAuth.profile.avatarColor}
                    icon={clubAuth.profile.avatarIcon}
                    size="xs"
                  />
                  <span className="max-w-[84px] truncate">@{clubAuth.profile.handle}</span>
                </>
              ) : (
                <>
                  <UserRound size={16} />
                  <span>Club</span>
                  <span className="hidden sm:inline">Profile</span>
                </>
              )}
            </button>
          </div>
        </header>

        <PwaInstallBanner />

        {/* Resume active room(s) where this device already holds a seat */}
        {resumableRooms.length > 0 ? (
          <Card className="animate-pop space-y-3 border-2 border-terracotta/45 bg-terracotta-soft/45">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta text-white">
                  <RotateCcw size={18} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold leading-tight text-ink">
                    Resume Your Room
                  </h2>
                  <p className="text-xs font-medium text-stone">
                    Your seat &amp; GM role are saved — jump straight back in.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {resumableRooms.map(({ session, preview: roomPreview }) => (
                <div
                  key={session.roomCode}
                  className="flex flex-col gap-2.5 rounded-2xl border border-line bg-card p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display truncate text-base font-black text-ink">
                        {roomPreview.name}
                      </span>
                      <span className="font-display rounded-lg border border-line-strong bg-card-alt px-2 py-0.5 text-xs font-black tracking-[0.14em] text-ink">
                        {session.roomCode}
                      </span>
                      {session.isGm ? (
                        <Pill tone="ochre">
                          <Crown size={11} /> Host
                        </Pill>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-stone">
                      <span className="inline-flex items-center gap-1">
                        <Users size={12} />
                        {roomPreview.participantCount}{" "}
                        {roomPreview.participantCount === 1 ? "player" : "players"}
                      </span>
                      {roomPreview.status === "in_game" && roomPreview.activeGameName ? (
                        <span className="text-terracotta">
                          · Playing {roomPreview.activeGameName}
                        </span>
                      ) : (
                        <span className="text-sage">· In Lobby</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={() => {
                        unlockAudio();
                        navigate(`/room/${session.roomCode}`);
                      }}
                      className="min-h-[44px] flex-1 sm:flex-initial"
                    >
                      Rejoin Room <ArrowRight size={16} />
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDismissResumable(session.roomCode)}
                      aria-label={`Forget saved room ${session.roomCode}`}
                      title="Forget saved seat"
                      className="btn-tactile inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-card-alt text-stone hover:text-ink"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Join a Room */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                <QrCode size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold text-ink">Join a Room</h2>
                <p className="text-xs font-medium text-stone">
                  Scan a QR code or type the 4–10 character code.
                </p>
              </div>
            </div>
            {autoFilledFromLink && code.length > 0 ? (
              <Pill tone="sage">Auto-filled</Pill>
            ) : null}
          </div>

          <input
            value={code}
            onChange={(event) => {
              setAutoFilledFromLink(false);
              setCode(
                normalizeRoomCode(event.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
              );
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && codeValid) {
                event.preventDefault();
                navigate(`/join/${code}`);
              }
            }}
            placeholder="ABCD"
            maxLength={ROOM_CODE_MAX_LENGTH}
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            aria-label="Room code"
            className={`font-display w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-4 text-center font-black uppercase text-ink placeholder:text-stone focus:border-terracotta focus:outline-none ${
              code.length > 7
                ? "text-2xl tracking-[0.14em] indent-[0.14em]"
                : code.length > 5
                  ? "text-3xl tracking-[0.22em] indent-[0.22em]"
                  : "text-4xl tracking-[0.32em] indent-[0.32em]"
            }`}
          />

          {previewState === "loading" ? (
            <div className="flex items-center gap-2 text-sm font-medium text-stone">
              <Loader2 className="animate-spin" size={16} /> Checking room {code}...
            </div>
          ) : null}

          {previewState === "found" && preview ? (
            <div className="animate-pop flex items-center justify-between gap-3 rounded-2xl border border-sage/30 bg-sage-soft px-4 py-3">
              <div className="min-w-0">
                <div className="font-display truncate text-base font-bold text-ink">
                  {preview.name}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-sage">
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} />
                    {preview.participantCount}{" "}
                    {preview.participantCount === 1 ? "player" : "players"} in the room
                  </span>
                  {preview.status === "in_game" && preview.activeGameName ? (
                    <span>· Playing {preview.activeGameName}</span>
                  ) : null}
                </div>
              </div>
              {preview.status === "in_game" ? (
                <Pill tone="terracotta">In game</Pill>
              ) : preview.status === "closed" ? (
                <Pill tone="neutral">Closed</Pill>
              ) : (
                <Pill tone="sage">Open</Pill>
              )}
            </div>
          ) : null}

          {previewState === "missing" ? (
            <div className="animate-pop rounded-2xl border border-terracotta/30 bg-terracotta-soft px-4 py-3 text-sm font-semibold text-terracotta">
              No room with code {code}. Double-check the TV!
            </div>
          ) : null}

          {previewState === "error" ? (
            <div className="rounded-2xl border border-line bg-card-alt px-4 py-3 text-sm font-semibold text-stone">
              Couldn't check that code right now — you can still try joining.
            </div>
          ) : null}

          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={!codeValid}
            onClick={() => navigate(`/join/${code}`)}
            className="min-h-14 text-base"
          >
            Join Room <ArrowRight size={18} />
          </Button>
        </Card>

        {/* Host a Game Night */}
        <Card className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ochre-soft text-ochre">
              <Crown size={20} />
            </span>
            <div>
              <h2 className="font-display text-xl font-bold text-ink">Host a Game Night</h2>
              <p className="text-xs font-medium text-stone">
                Grab the GM crown and run the table.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => openHostModal()}
            className="min-h-14 text-base"
          >
            <PartyPopper size={20} /> Host a Game Night
          </Button>
        </Card>

        {/* Club Hub */}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={openClubLeaderboard} className="text-left">
            <Card className="h-full space-y-2 transition-colors hover:border-line-strong">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-plum-soft text-plum">
                <Trophy size={20} />
              </span>
              <div>
                <div className="font-display text-base font-bold leading-tight text-ink">
                  All-Time Club Leaderboard
                </div>
                <div className="mt-0.5 text-xs font-medium text-stone">
                  Club crowns &amp; win rates
                </div>
              </div>
            </Card>
          </button>
          <button type="button" onClick={openPackWorkshop} className="text-left">
            <Card className="h-full space-y-2 transition-colors hover:border-line-strong">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
                <Wrench size={20} />
              </span>
              <div>
                <div className="font-display text-base font-bold leading-tight text-ink">
                  Pack Workshop
                </div>
                <div className="mt-0.5 text-xs font-medium text-stone">
                  Build custom packs &amp; decks for every game
                </div>
              </div>
            </Card>
          </button>
        </div>

        {/* Games in the Box */}
        <section className="space-y-3">
          <div className="g-ticket-divider py-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone">
              Tabletop Lineup
            </span>
          </div>
          <div className="flex items-end justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">Games in the Box</h2>
              <p className="text-xs font-medium text-stone">
                More tabletop modules slide in here as the club grows.
              </p>
            </div>
            <Pill tone="neutral">
              {manifests.length} {manifests.length === 1 ? "game" : "games"}
            </Pill>
          </div>
          <div className="px-1">
            <Pill tone="terracotta">
              <Tv size={11} aria-hidden="true" /> Live TV Reactions &amp; Wheel Spin
            </Pill>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {manifests.map((manifest) => (
              <button
                key={manifest.id}
                type="button"
                onClick={() => openHostModal(manifest.id)}
                aria-label={`Host a game night starting with ${manifest.name}`}
                className="h-full rounded-[20px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
              >
                <Card className="flex h-full flex-col gap-3 transition-colors hover:border-line-strong">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-sm"
                      style={{ backgroundColor: `${manifest.accentColor}22`, color: manifest.accentColor }}
                      aria-hidden="true"
                    >
                      <GameIcon icon={manifest.icon} className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-lg font-bold leading-tight text-ink">
                        {manifest.name}
                      </div>
                      <div className="text-xs font-medium text-stone">{manifest.tagline}</div>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-stone">{manifest.description}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Pill tone="neutral">
                      <Users size={11} />
                      {manifest.minPlayers === manifest.maxPlayers
                        ? `${manifest.minPlayers} players`
                        : `${manifest.minPlayers}–${manifest.maxPlayers} players`}
                    </Pill>
                    {manifest.supportsBigScreen ? <Pill tone="cobalt">Big Screen</Pill> : null}
                    {manifest.supportsLeaderboard ? (
                      <Pill tone="ochre">Live Leaderboard</Pill>
                    ) : null}
                    {manifest.supportsTeams ? <Pill tone="sage">Teams</Pill> : null}
                  </div>
                  <div className="mt-auto inline-flex items-center gap-1 pt-1 text-xs font-bold text-terracotta">
                    Host this game <ArrowRight size={13} aria-hidden="true" />
                  </div>
                </Card>
              </button>
            ))}
          </div>
        </section>

        <footer className="flex flex-col items-center gap-2.5 pt-2 text-center">
          <Link
            to="/tv"
            className="btn-tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-line-strong bg-card px-4 py-2.5 text-xs font-bold text-ink"
          >
            <Tv size={14} className="text-terracotta" /> Open Big Screen TV Launcher (/tv)
          </Link>
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone">
            Pass the phone · Scan the TV · Play together
          </div>
        </footer>
      </div>

      {/* Host modal */}
      <SheetModal
        open={hostOpen}
        onClose={() => {
          if (!creating) setHostOpen(false);
        }}
        title="Host a Game Night"
        subtitle="Set the table, pick a nickname, and share the code."
        footer={
          <div className="space-y-2.5">
            {createError ? (
              <div
                role="alert"
                className="rounded-xl border border-terracotta/30 bg-terracotta-soft px-3 py-2 text-xs font-semibold text-terracotta"
              >
                {createError}
              </div>
            ) : null}
            <Button
              type="submit"
              form="host-room-form"
              variant="primary"
              size="lg"
              fullWidth
              disabled={creating || hostNickname.trim().length === 0 || customCodeInvalid}
              className="min-h-14 text-base"
            >
              {creating ? (
                <>
                  <Loader2 className="animate-spin" size={18} /> Opening the room...
                </>
              ) : (
                <>
                  Create Room <ArrowRight size={18} />
                </>
              )}
            </Button>
          </div>
        }
      >
        <form
          id="host-room-form"
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreateRoom();
          }}
        >
          {hostGameId ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-terracotta/25 bg-terracotta-soft px-3 py-2">
              <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-[#A83B20]">
                {hostGameManifest ? (
                  <GameIcon icon={hostGameManifest.icon} className="h-4 w-4 shrink-0" />
                ) : null}
                <span className="truncate">
                  Starting with {hostGameManifest?.name ?? hostGameId}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setHostGameId(null)}
                className="min-h-[40px] shrink-0 rounded-full border border-terracotta/30 bg-card/70 px-3 py-1 text-[11px] font-bold text-[#A83B20] transition-colors hover:bg-card"
              >
                Change
              </button>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="host-room-name"
              className="text-xs font-bold uppercase tracking-wider text-stone"
            >
              Room Name
            </label>
            <input
              id="host-room-name"
              value={roomName}
              onChange={(event) => setRoomName(event.target.value)}
              maxLength={60}
              placeholder="Friday Game Night"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="host-room-code"
                className="text-xs font-bold uppercase tracking-wider text-stone"
              >
                Custom Room Code
              </label>
              <span className="text-[11px] font-semibold text-stone">
                Optional · 4–10 chars
              </span>
            </div>
            <input
              id="host-room-code"
              value={customRoomCode}
              onChange={(event) =>
                setCustomRoomCode(
                  normalizeRoomCode(event.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
                )
              }
              maxLength={ROOM_CODE_MAX_LENGTH}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="e.g. LAGOS25 (or blank)"
              className={`${INPUT_CLASS} font-display uppercase tracking-[0.14em] placeholder:font-sans placeholder:text-sm placeholder:tracking-normal`}
            />
            {customCodeInvalid ? (
              <p className="text-xs font-semibold text-terracotta">
                Use {ROOM_CODE_MIN_LENGTH}–{ROOM_CODE_MAX_LENGTH} letters or numbers, or leave blank.
              </p>
            ) : normalizedCustomCode.length >= ROOM_CODE_MIN_LENGTH ? (
              <p className="text-[11px] font-medium text-stone">
                QR auto-fill link:{" "}
                <span className="font-mono font-bold text-ink">
                  /?code={normalizedCustomCode}
                </span>
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="host-nickname"
              className="text-xs font-bold uppercase tracking-wider text-stone"
            >
              Your Nickname
            </label>
            <input
              id="host-nickname"
              value={hostNickname}
              onChange={(event) => setHostNickname(event.target.value)}
              maxLength={24}
              placeholder="e.g. Maya"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-stone">
              Your Avatar
            </div>
            <AvatarPicker
              color={hostColor}
              icon={hostIcon}
              onColorChange={setHostColor}
              onIconChange={setHostIcon}
            />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-stone">
              Session Scoring
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScoringMode("placement")}
                className={scoringOptionClass(scoringMode === "placement")}
              >
                <div className="font-display text-sm font-bold text-ink">
                  Fair Placement Points
                </div>
                <div className="mt-0.5 text-[11px] font-medium leading-snug text-stone">
                  Top finishers earn 10 / 7 / 5...
                </div>
              </button>
              <button
                type="button"
                onClick={() => setScoringMode("raw")}
                className={scoringOptionClass(scoringMode === "raw")}
              >
                <div className="font-display text-sm font-bold text-ink">Raw Game Points</div>
                <div className="mt-0.5 text-[11px] font-medium leading-snug text-stone">
                  Session totals match raw game scores.
                </div>
              </button>
            </div>
          </div>

        </form>
      </SheetModal>

      <ClubProfileModal
        open={clubModalOpen}
        onClose={() => setClubModalOpen(false)}
        auth={clubAuth}
        onAuthChange={setClubAuth}
      />

      <LeaderboardSheet
        key={`${leaderboardTab}-${leaderboardOpen ? "open" : "closed"}`}
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        defaultTab={leaderboardTab}
      />

      {packOpen ? (
        <Suspense fallback={null}>
          <PackWorkshopModal
            key={`${packInitialGame ?? "all"}-open`}
            open={packOpen}
            onClose={() => setPackOpen(false)}
            initialGameId={packInitialGame}
            clubToken={clubAuth?.token ?? null}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
