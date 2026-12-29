import { ArrowLeft, ArrowRight, Loader2, Lock, QrCode, Users } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  isValidRoomCode,
  normalizeRoomCode,
  pickRandomAvatar,
  ROOM_CODE_MAX_LENGTH,
} from "@raucous/shared";
import type {
  AvatarColorId,
  AvatarIconId,
  RoomPreviewResponse,
} from "@raucous/shared";

import { ClubProfileModal } from "../components/ClubProfileModal";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  AvatarBadge,
  AvatarPicker,
  Button,
  Card,
  Pill,
  RaucousLogo,
} from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import { ApiError, fetchRoomPreview, joinRoom } from "../lib/api";
import { unlockAudio } from "../lib/sound";
import {
  clearRoomSession,
  getRoomSession,
  getSavedIdentity,
  saveIdentity,
  saveRoomSession,
} from "../lib/storage";

const INPUT_CLASS =
  "w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-3 text-base font-semibold text-ink placeholder:font-medium placeholder:text-stone/60 focus:border-terracotta focus:outline-none";

type Phase = "checking" | "reconnecting" | "onboarding" | "not_found";

export function JoinPage() {
  const { code: codeParam } = useParams<{ code: string }>();
  const hasRouteCode = Boolean(codeParam && codeParam.trim().length > 0);
  const code = normalizeRoomCode(codeParam ?? "");
  const navigate = useNavigate();
  const [manualCode, setManualCode] = useState("");
  const { clubAuth, setClubAuth } = useClubAuth();

  const [phase, setPhase] = useState<Phase>("checking");
  const [preview, setPreview] = useState<RoomPreviewResponse | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  const [savedIdentity] = useState(() => getSavedIdentity());
  const [randomAvatar] = useState(() => pickRandomAvatar());
  const [nickname, setNickname] = useState(
    () => clubAuth?.profile.displayName ?? savedIdentity?.nickname ?? "",
  );
  const [avatarColor, setAvatarColor] = useState<AvatarColorId>(
    () =>
      clubAuth?.profile.avatarColor ??
      savedIdentity?.avatarColor ??
      randomAvatar.avatarColor,
  );
  const [avatarIcon, setAvatarIcon] = useState<AvatarIconId>(
    () =>
      clubAuth?.profile.avatarIcon ??
      savedIdentity?.avatarIcon ??
      randomAvatar.avatarIcon,
  );

  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [clubModalOpen, setClubModalOpen] = useState(false);

  const clubProfile = clubAuth?.profile ?? null;
  const clubProfileId = clubProfile?.id ?? null;
  const clubDisplayName = clubProfile?.displayName ?? null;
  const clubAvatarColor = clubProfile?.avatarColor ?? null;
  const clubAvatarIcon = clubProfile?.avatarIcon ?? null;

  // When a Club Profile signs in, bring its identity into the join form.
  useEffect(() => {
    if (clubProfileId === null) return;
    if (clubDisplayName !== null) setNickname(clubDisplayName);
    if (clubAvatarColor !== null) setAvatarColor(clubAvatarColor);
    if (clubAvatarIcon !== null) setAvatarIcon(clubAvatarIcon);
  }, [clubProfileId, clubDisplayName, clubAvatarColor, clubAvatarIcon]);

  /* ------------------------- Preview + seat reconnect ---------------------- */
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!hasRouteCode) {
        if (!cancelled) setPhase("checking");
        return;
      }
      if (!isValidRoomCode(code)) {
        if (!cancelled) setPhase("not_found");
        return;
      }

      const storedSession = getRoomSession(code);
      if (storedSession) {
        if (!cancelled) setPhase("reconnecting");
        try {
          const response = await joinRoom(code, { deviceToken: storedSession.deviceToken });
          if (cancelled) return;
          saveRoomSession(response.roomCode, {
            roomCode: response.roomCode,
            roomId: response.roomId,
            participantId: response.participantId,
            deviceToken: response.deviceToken,
            savedAt: Date.now(),
          });
          unlockAudio();
          navigate(`/room/${code}`, { replace: true });
          return;
        } catch (error: unknown) {
          // Stale seat: drop it if the server rejected it, then fall back to onboarding.
          if (
            error instanceof ApiError &&
            (error.status === 401 || error.status === 403 || error.status === 404)
          ) {
            clearRoomSession(code);
          }
          if (cancelled) return;
        }
      }

      try {
        const response = await fetchRoomPreview(code);
        if (cancelled) return;
        setPreview(response);
        setPhase("onboarding");
      } catch (error: unknown) {
        if (cancelled) return;
        if (error instanceof ApiError && (error.status === 404 || error.code === "ROOM_NOT_FOUND")) {
          setPhase("not_found");
        } else {
          setPreviewFailed(true);
          setPhase("onboarding");
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [code, hasRouteCode, navigate]);

  const handleJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = nickname.trim();
    if (!trimmed) {
      setJoinError("Add a nickname so the table knows who just sat down.");
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const response = await joinRoom(code, {
        nickname: trimmed,
        avatarColor,
        avatarIcon,
        clubProfileToken: clubAuth?.token,
      });
      saveRoomSession(response.roomCode, {
        roomCode: response.roomCode,
        roomId: response.roomId,
        participantId: response.participantId,
        deviceToken: response.deviceToken,
        savedAt: Date.now(),
      });
      saveIdentity({ nickname: trimmed, avatarColor, avatarIcon });
      unlockAudio();
      navigate(`/room/${code}`, { replace: true });
    } catch (error: unknown) {
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.code === "ROOM_NOT_FOUND")
      ) {
        setPhase("not_found");
      } else {
        setJoinError(
          error instanceof Error
            ? error.message
            : "Couldn't join that room. Check your connection and try again.",
        );
      }
    } finally {
      setJoining(false);
    }
  };

  /* ------------------------------ Enter a code ----------------------------- */
  if (!hasRouteCode) {
    const cleanManual = normalizeRoomCode(manualCode).slice(0, ROOM_CODE_MAX_LENGTH);
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 p-6">
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                <QrCode size={26} />
              </div>
              <h1 className="font-display mt-3 text-2xl font-black text-ink">
                Join a Game Night
              </h1>
              <p className="mt-1 text-sm font-medium text-stone">
                Enter the room code from the host&apos;s screen.
              </p>
            </div>
            <form
              className="space-y-3"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                if (isValidRoomCode(cleanManual)) {
                  navigate(`/join/${cleanManual}`);
                }
              }}
            >
              <label
                htmlFor="join-room-code"
                className="sr-only"
              >
                Room code
              </label>
              <input
                id="join-room-code"
                value={cleanManual}
                onChange={(event) =>
                  setManualCode(
                    normalizeRoomCode(event.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
                  )
                }
                placeholder="ABCD"
                maxLength={ROOM_CODE_MAX_LENGTH}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                aria-label="Room code"
                className={`font-display w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-4 text-center font-black uppercase text-ink placeholder:text-stone/40 focus:border-terracotta focus:outline-none ${
                  cleanManual.length > 6
                    ? "text-xl tracking-[0.14em]"
                    : "text-3xl tracking-[0.28em] indent-[0.28em]"
                }`}
              />
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                className="min-h-14 text-base"
                disabled={!isValidRoomCode(cleanManual)}
              >
                Continue <ArrowRight size={18} />
              </Button>
            </form>
            <Button
              type="button"
              variant="ghost"
              size="md"
              fullWidth
              onClick={() => navigate("/")}
            >
              <ArrowLeft size={16} /> Back Home
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  /* ------------------------------- Checking -------------------------------- */
  if (phase === "checking" || phase === "reconnecting") {
    const reconnecting = phase === "reconnecting";
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-10">
          <Card className="animate-pop space-y-4 p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              {reconnecting ? (
                <Loader2 className="animate-spin" size={26} />
              ) : (
                <QrCode size={26} />
              )}
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">
                {reconnecting ? "Reconnecting you..." : "Finding your room..."}
              </h1>
              <p className="mt-1 text-sm font-medium text-stone">
                {reconnecting
                  ? `Slipping back into room ${code} with your saved seat.`
                  : `Looking up game night ${code}.`}
              </p>
            </div>
            <div className="font-display inline-flex items-center justify-center rounded-2xl border-2 border-line-strong bg-cream px-5 py-2 text-2xl font-black tracking-[0.3em] indent-[0.3em] text-ink">
              {code || "????"}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  /* ------------------------------- Not found ------------------------------- */
  if (phase === "not_found") {
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-10">
          <Card className="animate-pop space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <QrCode size={32} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">Room not found</h1>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-stone">
                We couldn't find a game night with code{" "}
                <span className="font-display font-black tracking-[0.16em] text-ink">
                  {code || "????"}
                </span>
                . It may have wrapped up — ask the host for a fresh QR code.
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate("/")}
              className="min-h-14"
            >
              <ArrowLeft size={18} /> Back Home
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  /* ------------------------------ Onboarding ------------------------------- */
  const roomName = preview?.name ?? `Game Night · ${code}`;
  const participantCount = preview?.participantCount ?? null;
  const isClosed = preview?.status === "closed";
  const inProgress = preview?.status === "in_game";
  const activeGameName = preview?.activeGameName ?? null;

  return (
    <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-10">
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="btn-tactile inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 text-xs font-bold text-ink"
          >
            <ArrowLeft size={15} /> Home
          </button>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <RaucousLogo size="sm" subtitle={null} />
          </div>
        </header>

        {/* Room banner */}
        <Card className="animate-pop space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="terracotta">Room {code}</Pill>
            {isClosed ? (
              <Pill tone="neutral">Closed</Pill>
            ) : inProgress ? (
              <Pill tone="ochre">In progress{activeGameName ? ` · ${activeGameName}` : ""}</Pill>
            ) : (
              <Pill tone="sage">Lobby open</Pill>
            )}
            {participantCount !== null ? (
              <Pill tone="neutral">
                <Users size={11} /> {participantCount}{" "}
                {participantCount === 1 ? "player" : "players"}
              </Pill>
            ) : null}
          </div>
          <div>
            <h1
              className="font-display text-3xl font-black leading-tight text-ink"
              style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
            >
              {roomName}
            </h1>
            <p className="mt-1 text-sm font-medium text-stone">
              {isClosed
                ? "This game night has wrapped up — ask the host for a fresh room code."
                : inProgress
                  ? "Jump in — you'll join the action right away."
                  : "Pick a nickname and pull up a chair."}
            </p>
          </div>
          {previewFailed ? (
            <div className="rounded-2xl border border-line bg-card-alt px-3 py-2 text-xs font-semibold text-stone">
              We couldn't load the room preview, but you can still try your seat.
            </div>
          ) : null}
        </Card>

        {/* Join form */}
        {isClosed ? (
          <Card className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-card-alt text-stone">
              <Lock size={22} />
            </div>
            <div>
              <h2 className="font-display text-xl font-black text-ink">Room closed</h2>
              <p className="mt-1 text-sm font-medium text-stone">
                The host wrapped up this game night. Ask them for a new room code to jump back in.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate("/")}
              className="min-h-14"
            >
              <ArrowLeft size={18} /> Back Home
            </Button>
          </Card>
        ) : (
        <Card>
          <form className="space-y-4" onSubmit={handleJoin}>
            <div className="space-y-1.5">
              <label
                htmlFor="join-nickname"
                className="text-xs font-bold uppercase tracking-wider text-stone"
              >
                Your Nickname
              </label>
              <input
                id="join-nickname"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                maxLength={24}
                placeholder="e.g. Maya"
                autoComplete="nickname"
                className={INPUT_CLASS}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-stone">
                Pick Your Avatar
              </div>
              <AvatarPicker
                color={avatarColor}
                icon={avatarIcon}
                onColorChange={setAvatarColor}
                onIconChange={setAvatarIcon}
                compact
              />
            </div>

            {/* Club Profile banner */}
            {clubAuth ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-sage/30 bg-sage-soft px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <AvatarBadge
                    color={clubAuth.profile.avatarColor}
                    icon={clubAuth.profile.avatarIcon}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-ink">
                      Playing as @{clubAuth.profile.handle}
                    </div>
                    <div className="text-[11px] font-semibold text-sage">
                      Wins count toward your club record
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setClubModalOpen(true)}
                >
                  Change
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card-alt px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-stone">
                    <Users size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink">Have a Club Profile?</div>
                    <div className="text-[11px] font-medium text-stone">
                      Sign in to track wins all night.
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setClubModalOpen(true)}
                >
                  Sign in
                </Button>
              </div>
            )}

            {joinError ? (
              <div
                role="alert"
                className="rounded-2xl border border-terracotta/30 bg-terracotta-soft px-4 py-3 text-sm font-semibold text-terracotta"
              >
                {joinError}
              </div>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={joining || nickname.trim().length === 0}
              className="min-h-14 text-base"
            >
              {joining ? (
                <>
                  <Loader2 className="animate-spin" size={18} /> Finding your seat...
                </>
              ) : (
                <>
                  Join Game Night <ArrowRight size={18} />
                </>
              )}
            </Button>
          </form>
        </Card>
        )}
      </div>

      <ClubProfileModal
        open={clubModalOpen}
        onClose={() => setClubModalOpen(false)}
        auth={clubAuth}
        onAuthChange={setClubAuth}
        closeOnAuth
      />
    </div>
  );
}
