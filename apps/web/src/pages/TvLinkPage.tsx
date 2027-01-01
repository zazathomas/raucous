import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Crown,
  Loader2,
  PartyPopper,
  Tv,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  isValidRoomCode,
  normalizeRoomCode,
  pickRandomAvatar,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
} from "@raucous/shared";
import type { RoomPreviewResponse } from "@raucous/shared";

import { ThemeToggle } from "../components/ThemeToggle";
import { Button, Card, Pill, RaucousLogo } from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import {
  ApiError,
  createRoom,
  fetchRoomPreview,
  fetchTvStatus,
  pairTvWithRoom,
} from "../lib/api";
import { unlockAudio } from "../lib/sound";
import {
  getSavedIdentity,
  listRecentRoomSessions,
  saveIdentity,
  saveRoomSession,
} from "../lib/storage";

const INPUT_CLASS =
  "w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-3 text-base font-semibold text-ink placeholder:font-medium placeholder:text-stone focus:border-terracotta focus:outline-none";

type LinkPhase = "checking" | "ready" | "sent" | "tv_missing";

export function TvLinkPage() {
  const { tvCode: rawTvCode } = useParams<{ tvCode: string }>();
  const hasRouteTvCode = Boolean(rawTvCode && rawTvCode.trim().length > 0);
  const tvCode = (rawTvCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);
  const navigate = useNavigate();
  const { clubAuth } = useClubAuth();
  const [manualTvCode, setManualTvCode] = useState("");

  const [phase, setPhase] = useState<LinkPhase>("checking");
  const [recentRooms, setRecentRooms] = useState<RoomPreviewResponse[]>([]);
  const [manualRoomCode, setManualRoomCode] = useState("");
  const [sendingCode, setSendingCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sentInfo, setSentInfo] = useState<{ roomCode: string; roomName: string } | null>(null);

  // Quick-host fields (for starting a brand new room directly onto the TV)
  const [savedIdentity] = useState(() => getSavedIdentity());
  const [hostNickname, setHostNickname] = useState(
    () => clubAuth?.profile.displayName ?? savedIdentity?.nickname ?? "",
  );
  const [roomName, setRoomName] = useState("Friday Game Night");
  const [customRoomCode, setCustomRoomCode] = useState("");
  const [creatingAndPairing, setCreatingAndPairing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!hasRouteTvCode) {
        setPhase("checking");
        return;
      }
      if (tvCode.length !== 4) {
        setPhase("tv_missing");
        return;
      }
      try {
        await fetchTvStatus(tvCode);
        if (cancelled) return;
        setPhase("ready");
      } catch {
        if (!cancelled) setPhase("tv_missing");
        return;
      }

      // Check recent rooms saved on this phone so the host gets a 1-tap beam button.
      const saved = listRecentRoomSessions().slice(0, 4);
      if (saved.length === 0) return;
      const results = await Promise.allSettled(
        saved.map((entry) => fetchRoomPreview(entry.roomCode)),
      );
      if (cancelled) return;
      const live: RoomPreviewResponse[] = [];
      for (const item of results) {
        if (item.status === "fulfilled" && item.value.status !== "closed") {
          live.push(item.value);
        }
      }
      setRecentRooms(live);
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [tvCode, hasRouteTvCode]);

  const handleSendRoom = async (roomCode: string) => {
    const clean = normalizeRoomCode(roomCode).slice(0, ROOM_CODE_MAX_LENGTH);
    if (!isValidRoomCode(clean)) return;
    setSendingCode(clean);
    setErrorMsg(null);
    try {
      const result = await pairTvWithRoom(tvCode, clean);
      setSentInfo({ roomCode: result.roomCode, roomName: result.roomName });
      setPhase("sent");
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === "TV_NOT_FOUND") {
        setPhase("tv_missing");
      } else {
        setErrorMsg(
          error instanceof Error ? error.message : "Couldn't pair that room with the TV.",
        );
      }
    } finally {
      setSendingCode(null);
    }
  };

  const handleManualSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSendRoom(manualRoomCode);
  };

  const normalizedCustomCode = normalizeRoomCode(customRoomCode).slice(0, ROOM_CODE_MAX_LENGTH);
  const customCodeInvalid =
    normalizedCustomCode.length > 0 && !isValidRoomCode(normalizedCustomCode);

  const handleCreateAndBeam = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedNickname = hostNickname.trim();
    if (!trimmedNickname) {
      setErrorMsg("Enter your nickname so friends know who's hosting.");
      return;
    }
    if (customCodeInvalid) {
      setErrorMsg(
        `Custom room code must be ${ROOM_CODE_MIN_LENGTH}–${ROOM_CODE_MAX_LENGTH} letters or numbers (or leave blank).`,
      );
      return;
    }
    setCreatingAndPairing(true);
    setErrorMsg(null);
    try {
      const random = pickRandomAvatar();
      const avatarColor =
        clubAuth?.profile.avatarColor ?? savedIdentity?.avatarColor ?? random.avatarColor;
      const avatarIcon =
        clubAuth?.profile.avatarIcon ?? savedIdentity?.avatarIcon ?? random.avatarIcon;

      const created = await createRoom({
        roomName: roomName.trim() || "Friday Game Night",
        roomCode: normalizedCustomCode || undefined,
        nickname: trimmedNickname,
        avatarColor,
        avatarIcon,
        clubProfileToken: clubAuth?.token,
        sessionScoringMode: "placement",
      });
      saveRoomSession(created.roomCode, {
        roomCode: created.roomCode,
        roomId: created.roomId,
        participantId: created.participantId,
        deviceToken: created.deviceToken,
        savedAt: Date.now(),
      });
      saveIdentity({ nickname: trimmedNickname, avatarColor, avatarIcon });
      unlockAudio();

      await pairTvWithRoom(tvCode, created.roomCode);
      navigate(`/room/${created.roomCode}`, { replace: true });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === "TV_NOT_FOUND") {
        setPhase("tv_missing");
      } else {
        setErrorMsg(
          error instanceof Error ? error.message : "Couldn't create and send the room to TV.",
        );
      }
    } finally {
      setCreatingAndPairing(false);
    }
  };

  if (!hasRouteTvCode) {
    const cleanTvCode = manualTvCode.replace(/[^A-Z0-9]/g, "").slice(0, 4);
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 p-6">
            <div className="text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                <Tv size={26} />
              </div>
              <h1 className="font-display mt-3 text-2xl font-black text-ink">Link to Your TV</h1>
              <p className="mt-1 text-sm font-medium text-stone">
                Enter the 4-character TV pairing code shown on the big screen.
              </p>
            </div>
            <form
              className="space-y-3"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                if (cleanTvCode.length === 4) {
                  navigate(`/tv/link/${cleanTvCode}`);
                }
              }}
            >
              <input
                value={cleanTvCode}
                onChange={(event) =>
                  setManualTvCode(
                    event.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 4),
                  )
                }
                placeholder="ABCD"
                maxLength={4}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                aria-label="TV pairing code"
                className="font-display w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-4 text-center text-3xl font-black uppercase tracking-[0.32em] indent-[0.32em] text-ink placeholder:text-stone focus:border-terracotta focus:outline-none"
              />
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                className="min-h-14 text-base"
                disabled={cleanTvCode.length !== 4}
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

  return (
    <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pb-10">
        <header className="flex items-center justify-between gap-2">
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

        {phase === "checking" ? (
          <Card className="animate-pop my-auto space-y-4 p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <Loader2 className="animate-spin" size={26} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">Finding your TV...</h1>
              <p className="mt-1 text-sm font-medium text-stone">
                Connecting to TV code{" "}
                <span className="font-mono font-black tracking-[0.2em] text-ink">{tvCode}</span>.
              </p>
            </div>
          </Card>
        ) : null}

        {phase === "tv_missing" ? (
          <Card className="animate-pop my-auto space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <Tv size={30} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">TV code not active</h1>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-stone">
                We couldn&apos;t find a Big Screen waiting on{" "}
                <span className="font-mono font-black tracking-[0.18em] text-ink">
                  {tvCode || "????"}
                </span>
                . Make sure <code className="font-mono font-bold">/tv</code> is open on the TV and
                scan the fresh QR code.
              </p>
            </div>
            <Button variant="primary" size="lg" fullWidth onClick={() => navigate("/")}>
              <ArrowLeft size={17} /> Back Home
            </Button>
          </Card>
        ) : null}

        {phase === "sent" && sentInfo ? (
          <Card className="animate-pop my-auto space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sage-soft text-sage">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <Pill tone="sage">TV Connected!</Pill>
              <h1 className="font-display mt-2 text-2xl font-black text-ink">
                Look up at the Big Screen
              </h1>
              <p className="mt-1 text-sm font-medium text-stone">
                <strong className="max-w-full break-words text-ink [overflow-wrap:anywhere]">
                  {sentInfo.roomName}
                </strong>{" "}
                (Room{" "}
                <span className="font-mono font-black tracking-[0.18em] text-ink">
                  {sentInfo.roomCode}
                </span>
                ) is now live on your TV.
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate(`/room/${sentInfo.roomCode}`)}
            >
              Return to Room {sentInfo.roomCode} <ArrowRight size={17} />
            </Button>
          </Card>
        ) : null}

        {phase === "ready" ? (
          <>
            <Card className="animate-pop space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Pill tone="sage">
                  <Tv size={12} /> TV {tvCode} Ready
                </Pill>
                <Pill tone="terracotta">Instant Pair</Pill>
              </div>
              <h1 className="font-display text-2xl font-black text-ink">
                Send a Game Night to Your TV
              </h1>
              <p className="text-xs font-medium text-stone">
                Pick an active room below or spin up a fresh table — the Big Screen opens
                automatically.
              </p>
            </Card>

            {errorMsg ? (
              <div
                role="alert"
                className="rounded-2xl border border-terracotta/30 bg-terracotta-soft px-4 py-3 text-sm font-semibold text-terracotta"
              >
                {errorMsg}
              </div>
            ) : null}

            {/* 1-tap send for any live room already on this phone */}
            {recentRooms.length > 0 ? (
              <Card className="space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-stone">
                  Your Active Rooms
                </div>
                <div className="space-y-2">
                  {recentRooms.map((room) => (
                    <div
                      key={room.code}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card-alt/70 px-3.5 py-3"
                    >
                      <div className="min-w-0">
                        <div className="font-display truncate text-base font-bold text-ink">
                          {room.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone">
                          <span className="font-mono font-black tracking-[0.14em] text-ink">
                            {room.code}
                          </span>
                          <span>·</span>
                          <Users size={12} /> {room.participantCount}
                        </div>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={sendingCode !== null}
                        onClick={() => void handleSendRoom(room.code)}
                      >
                        {sendingCode === room.code ? (
                          <Loader2 className="animate-spin" size={15} />
                        ) : (
                          <>
                            <Tv size={14} /> Send to TV
                          </>
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}

            {/* Send any 4–10 character room code */}
            <Card className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-stone">
                Send Any Room Code (4–10 chars)
              </div>
              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <input
                  value={manualRoomCode}
                  onChange={(e) =>
                    setManualRoomCode(
                      normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
                    )
                  }
                  placeholder="ABCD"
                  maxLength={ROOM_CODE_MAX_LENGTH}
                  aria-label="Room code to send to TV"
                  className={`font-display min-w-0 flex-1 rounded-2xl border-2 border-line-strong bg-cream px-3 py-2.5 text-center font-black uppercase text-ink placeholder:text-stone focus:border-terracotta focus:outline-none ${
                    manualRoomCode.length > 6
                      ? "text-lg tracking-[0.14em]"
                      : "text-2xl tracking-[0.24em] indent-[0.24em]"
                  }`}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={!isValidRoomCode(manualRoomCode) || sendingCode !== null}
                >
                  {sendingCode === manualRoomCode ? (
                    <Loader2 className="animate-spin" size={16} />
                  ) : (
                    "Send"
                  )}
                </Button>
              </form>
            </Card>

            {/* Quick-host new room straight onto TV */}
            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ochre-soft text-ochre">
                  <Crown size={18} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold leading-tight text-ink">
                    Host &amp; Cast a New Night
                  </h2>
                  <p className="text-[11px] font-medium text-stone">
                    Creates a room on your phone and opens it on the TV in one tap.
                  </p>
                </div>
              </div>
              <form onSubmit={handleCreateAndBeam} className="space-y-3">
                <input
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={60}
                  placeholder="Friday Game Night"
                  aria-label="Room name"
                  className={INPUT_CLASS}
                />
                <input
                  value={customRoomCode}
                  onChange={(e) =>
                    setCustomRoomCode(
                      normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_MAX_LENGTH),
                    )
                  }
                  maxLength={ROOM_CODE_MAX_LENGTH}
                  placeholder="Custom room code (optional, 4–10 chars)"
                  aria-label="Custom room code"
                  className={`${INPUT_CLASS} font-display uppercase tracking-[0.14em]`}
                />
                <input
                  value={hostNickname}
                  onChange={(e) => setHostNickname(e.target.value)}
                  maxLength={24}
                  placeholder="Your nickname (e.g. Zaza)"
                  aria-label="Your nickname"
                  className={INPUT_CLASS}
                />
                <Button
                  type="submit"
                  variant="sage"
                  size="lg"
                  fullWidth
                  disabled={
                    creatingAndPairing ||
                    hostNickname.trim().length === 0 ||
                    customCodeInvalid
                  }
                >
                  {creatingAndPairing ? (
                    <>
                      <Loader2 className="animate-spin" size={18} /> Opening on TV...
                    </>
                  ) : (
                    <>
                      <PartyPopper size={18} /> Host &amp; Send to TV
                    </>
                  )}
                </Button>
              </form>
            </Card>
          </>
        ) : null}
      </div>
    </div>
  );
}
