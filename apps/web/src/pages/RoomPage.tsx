import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleHelp,
  Copy,
  Crown,
  Dices,
  ExternalLink,
  FastForward,
  Flame,
  Loader2,
  LogOut,
  Power,
  QrCode,
  RefreshCw,
  Settings,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Tv,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  DEFAULT_AVATAR_COLOR_ID,
  DEFAULT_AVATAR_ICON_ID,
  normalizeRoomCode,
} from "@raucous/shared";
import type {
  AvatarColorId,
  AvatarIconId,
  ContentPackMeta,
  GmMode,
  SessionScoringMode,
} from "@raucous/shared";

import { ClubProfileModal } from "../components/ClubProfileModal";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { GameWheelModal } from "../components/GameWheelModal";
import { LeaderboardSheet } from "../components/LeaderboardSheet";
import type { LeaderboardTab } from "../components/LeaderboardSheet";
import type { WorkshopGameId } from "../components/PackWorkshopModal";
import { ReactionBar, ReactionStageOverlay } from "../components/Reactions";
import { RoomTeamsCard } from "../components/RoomTeamsCard";
import { ThemePickerGrid, ThemeToggle } from "../components/ThemeToggle";
import { VictoryCeremony } from "../components/VictoryCeremony";
import {
  AvatarBadge,
  AvatarPicker,
  Button,
  Card,
  GameIcon,
  Pill,
  QrCodeCard,
  SheetModal,
  ToastStack,
} from "../components/ui";
import { useClubAuth } from "../context/ClubAuthContext";
import { useRoomSocket } from "../hooks/useRoomSocket";
import { fetchPacks, pairTvWithRoom } from "../lib/api";
import { copyTextToClipboard } from "../lib/clipboard";
import {
  GAME_MANIFESTS,
  getEffectiveManifestCopy,
  getGameManifest,
  useClientGameModule,
} from "../lib/games";
import { hasPriorHistoryEntry, planLeaveNavigation } from "../lib/historyNavigation";
import { advanceRoomControlsSync } from "../lib/roomControlsSync";
import type { RoomControlsSyncCursor } from "../lib/roomControlsSync";
import { clearRoomSession, getRoomSession, saveIdentity, saveRoomSession } from "../lib/storage";
import type { StoredClubAuth, StoredRoomSession } from "../lib/storage";

const PackWorkshopModal = lazy(() =>
  import("../components/PackWorkshopModal").then((m) => ({ default: m.PackWorkshopModal })),
);

const INPUT_CLASS =
  "w-full rounded-2xl border-2 border-line-strong bg-cream px-4 py-3 text-base font-semibold text-ink placeholder:font-medium placeholder:text-stone focus:border-terracotta focus:outline-none";

const SEG_ACTIVE =
  "flex-1 rounded-xl border border-line bg-card px-3 py-2.5 text-sm font-bold text-ink shadow-sm";
const SEG_INACTIVE =
  "flex-1 rounded-xl border border-transparent px-3 py-2.5 text-sm font-semibold text-stone";

/** Games the Pack Workshop editor can open straight into. */
const WORKSHOP_GAME_IDS: readonly string[] = [
  "trivia",
  "charades",
  "imposter",
  "debate",
  "npat",
  "taboo",
  "nawho",
  "banter",
  "doordrink",
  "wavelength",
  "wordshake",
  "riddles",
  "lastpeek",
  "doodledrift",
];

export function RoomPage() {
  const { code: codeParam } = useParams<{ code: string }>();
  const normalizedCode = normalizeRoomCode(codeParam ?? "");
  const [session, setSession] = useState<StoredRoomSession | null>(() =>
    normalizedCode ? getRoomSession(normalizedCode) : null,
  );

  useEffect(() => {
    setSession(normalizedCode ? getRoomSession(normalizedCode) : null);
  }, [normalizedCode]);

  if (!normalizedCode) {
    return <Navigate to="/" replace />;
  }
  if (!session) {
    return <Navigate to={`/join/${normalizedCode}`} replace />;
  }

  return (
    <RoomSessionView
      key={`${normalizedCode}:${session.deviceToken}`}
      code={normalizedCode}
      session={session}
    />
  );
}

function RoomSessionView({ code, session }: { code: string; session: StoredRoomSession }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clubAuth, setClubAuth, soundMuted, toggleSoundMuted } = useClubAuth();
  const {
    status,
    errorCode,
    errorMessage,
    kicked,
    roomClosed,
    snapshot,
    toasts,
    dismissToast,
    reactions,
    activeWheelSpin,
    dismissWheelSpin,
    send,
    reconnectNow,
  } = useRoomSocket({ code, mode: "participant", token: session.deviceToken });

  /* --------------------------------- State --------------------------------- */
  const [shareOpen, setShareOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [leaderboardTab, setLeaderboardTab] = useState<LeaderboardTab>("session");
  const [packWorkshopOpen, setPackWorkshopOpen] = useState(false);
  const [packWorkshopGameId, setPackWorkshopGameId] = useState<WorkshopGameId | undefined>(
    undefined,
  );
  const [packs, setPacks] = useState<ContentPackMeta[]>([]);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const copyInviteTimerRef = useRef<number | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [kickConfirmId, setKickConfirmId] = useState<string | null>(null);
  const [endGameArmed, setEndGameArmed] = useState(false);
  const [endGameSheetOpen, setEndGameSheetOpen] = useState(false);
  const [closeRoomArmed, setCloseRoomArmed] = useState(false);
  const [gmTick, setGmTick] = useState(() => Date.now());
  const [backSheetOpen, setBackSheetOpen] = useState(false);
  const [forgetSeatArmed, setForgetSeatArmed] = useState(false);
  const [moderatingConfirm, setModeratingConfirm] = useState(false);
  const [showGameBreakdown, setShowGameBreakdown] = useState(false);
  const [optimisticConfig, setOptimisticConfig] = useState<{
    gameId: string | null;
    config: unknown;
    key: string;
  } | null>(null);
  const optimisticConfigTimerRef = useRef<number | null>(null);
  const draftConfigRef = useRef<unknown>(null);
  const draftConfigGameIdRef = useRef<string | null>(null);
  const baseConfigRef = useRef<unknown>(null);
  const historyGuardPushedRef = useRef(false);
  const pendingLeavePathRef = useRef<string | null>(null);

  const [editNickname, setEditNickname] = useState("");
  const [editColor, setEditColor] = useState<AvatarColorId>(DEFAULT_AVATAR_COLOR_ID);
  const [editIcon, setEditIcon] = useState<AvatarIconId>(DEFAULT_AVATAR_ICON_ID);
  const [roomNameDraft, setRoomNameDraft] = useState("");
  const [scoringDraft, setScoringDraft] = useState<SessionScoringMode>("placement");
  const [profileSaved, setProfileSaved] = useState(false);
  const controlsSyncCursorRef = useRef<RoomControlsSyncCursor>({ wasOpen: false, selfId: null });

  const [tvCodeDraft, setTvCodeDraft] = useState("");
  const [tvPairBusy, setTvPairBusy] = useState(false);
  const [tvPairFeedback, setTvPairFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [qrMode, setQrMode] = useState<"autofill" | "direct">("autofill");

  const reloadPacks = useCallback(() => {
    let active = true;
    fetchPacks()
      .then((list) => {
        if (active) setPacks(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        // Packs are optional for the lobby; setup panels can still use builtins.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => reloadPacks(), [reloadPacks]);

  /* --------------------------- Derived snapshot data ------------------------ */
  const room = snapshot?.room ?? null;
  const self = snapshot?.self ?? null;
  const activeGame = snapshot?.activeGame ?? null;
  const sessionLeaderboard = snapshot?.sessionLeaderboard ?? [];

  const selfParticipantId =
    self?.kind === "participant" ? self.participantId : null;
  const isGm = self?.kind === "participant" ? self.isGm : false;
  const selfGmMode: GmMode =
    self?.kind === "participant" ? self.gmMode : "playing";
  const selfParticipant =
    room && selfParticipantId
      ? room.participants.find((participant) => participant.id === selfParticipantId) ?? null
      : null;

  /* --------------------- Lazy games, ?game query & scroll ------------------ */
  const queryGameManifest = getGameManifest(searchParams.get("game"));
  const selectedGameId = room?.selectedGameId ?? GAME_MANIFESTS[0]?.id ?? null;
  const selectedManifest = getGameManifest(selectedGameId) ?? null;
  const {
    module: selectedModule,
    loading: selectedModuleLoading,
    error: selectedModuleError,
  } = useClientGameModule(selectedGameId);
  const {
    module: activeModule,
    loading: activeModuleLoading,
    error: activeModuleError,
  } = useClientGameModule(activeGame?.gameId ?? null);
  const autoSelectedRef = useRef(false);
  const queryGameAppliedRef = useRef(false);

  // Honor ?game=<id> on room entry (GM in lobby, once per mount).
  useEffect(() => {
    if (queryGameAppliedRef.current) return;
    if (!room || room.status !== "lobby" || !isGm) return;
    if (!queryGameManifest) return;
    queryGameAppliedRef.current = true;
    if (room.selectedGameId === queryGameManifest.id) return;
    send({ type: "room:select_game", gameId: queryGameManifest.id });
  }, [room, isGm, queryGameManifest, send]);

  // When a fresh room opens with no game picked yet, preselect the first box for the GM.
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (!room || room.status !== "lobby" || !isGm) return;
    if (room.selectedGameId !== null) return;
    if (queryGameManifest) return;
    const firstManifest = GAME_MANIFESTS[0];
    if (!firstManifest) return;
    autoSelectedRef.current = true;
    send({ type: "room:select_game", gameId: firstManifest.id });
  }, [room, isGm, queryGameManifest, send]);

  // Never leave a player scrolled halfway down when a game starts or a phase flips.
  const activeGamePhase = (activeGame?.view as { phase?: string } | null)?.phase ?? null;
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [room?.status, activeGame?.gameId, activeGamePhase]);

  // Tick every second while the sole GM is offline so players can claim host.
  const gmDisconnectedSince = room?.allGmsDisconnectedSince ?? null;
  const gmClaimGraceMs = room?.gmClaimGraceMs ?? 30_000;
  // Local offset against the server clock so the rescue countdown doesn't drift
  // with a phone's skewed clock (allGmsDisconnectedSince is server time).
  const serverClockNow = room?.serverNow ?? snapshot?.serverNow ?? null;
  const serverClockOffsetRef = useRef(0);
  useEffect(() => {
    if (serverClockNow === null) return;
    serverClockOffsetRef.current = serverClockNow - Date.now();
  }, [serverClockNow]);
  useEffect(() => {
    if (isGm || gmDisconnectedSince === null) return;
    setGmTick(Date.now());
    const interval = window.setInterval(() => setGmTick(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [isGm, gmDisconnectedSince]);

  // Auto-reset two-tap destructive confirmations after 4 seconds or when
  // clicking anywhere outside the armed confirm button.
  useEffect(() => {
    if (!kickConfirmId) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-armed-confirm="kick"]')) return;
      setKickConfirmId(null);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    const timeout = window.setTimeout(() => setKickConfirmId(null), 4000);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.clearTimeout(timeout);
    };
  }, [kickConfirmId]);

  useEffect(() => {
    if (!endGameArmed) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-armed-confirm="end-game"]')) return;
      setEndGameArmed(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    const timeout = window.setTimeout(() => setEndGameArmed(false), 4000);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.clearTimeout(timeout);
    };
  }, [endGameArmed]);

  useEffect(() => {
    if (!closeRoomArmed) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-armed-confirm="close-room"]')) return;
      setCloseRoomArmed(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    const timeout = window.setTimeout(() => setCloseRoomArmed(false), 4000);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.clearTimeout(timeout);
    };
  }, [closeRoomArmed]);

  useEffect(() => {
    if (room?.status === "in_game") return;
    setEndGameArmed(false);
    setBackSheetOpen(false);
    // Leaving in_game (game ended, room closed, etc.) — pop the guard entry we
    // pushed so it never lingers in history and bounces Back into the room.
    if (historyGuardPushedRef.current) {
      historyGuardPushedRef.current = false;
      try {
        window.history.back();
      } catch {
        /* ignore */
      }
    }
  }, [room?.status]);

  // Keep localStorage room session metadata fresh so HomePage shows "Resume Your Room" with Host badge.
  useEffect(() => {
    if (!room || !self || self.kind !== "participant") return;
    saveRoomSession(room.code, {
      roomCode: room.code,
      roomId: room.id,
      participantId: self.participantId,
      deviceToken: session.deviceToken,
      savedAt: Date.now(),
      roomName: room.name,
      isGm: self.isGm,
    });
  }, [room?.code, room?.id, room?.name, self, session.deviceToken]);

  useEffect(() => {
    if (!forgetSeatArmed) return;
    const timeout = window.setTimeout(() => setForgetSeatArmed(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [forgetSeatArmed]);

  // Auto-reset the mid-game "switch to moderating" 2-tap confirmation.
  useEffect(() => {
    if (!moderatingConfirm) return;
    const timeout = window.setTimeout(() => setModeratingConfirm(false), 4000);
    return () => window.clearTimeout(timeout);
  }, [moderatingConfirm]);

  useEffect(() => {
    if (selfGmMode === "moderating" || room?.status !== "in_game") {
      setModeratingConfirm(false);
    }
  }, [selfGmMode, room?.status]);

  // Clear optimistic game config once the matching server echo lands (or if the
  // GM switches games / leaves the lobby).
  const lastServerConfigKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const gid = room?.selectedGameId ?? null;
    const cfg = room?.selectedGameConfig;
    const serverKey = `${gid ?? ""}:${
      cfg !== null && cfg !== undefined ? JSON.stringify(cfg) : ""
    }`;
    if (lastServerConfigKeyRef.current === serverKey) return;
    lastServerConfigKeyRef.current = serverKey;
    setOptimisticConfig((prev) => {
      if (!prev) return null;
      if (prev.gameId !== gid) return null;
      if (prev.key === serverKey) return null;
      return prev;
    });
  }, [room?.selectedGameId, room?.selectedGameConfig]);

  // When no optimistic config is pending, keep the merge draft in sync with the
  // server's config so rapid edits never resurrect stale values.
  useEffect(() => {
    if (optimisticConfig) return;
    draftConfigRef.current = room?.selectedGameConfig ?? null;
    draftConfigGameIdRef.current = room?.selectedGameId ?? null;
  }, [optimisticConfig, room?.selectedGameConfig, room?.selectedGameId]);

  useEffect(() => {
    if (room?.status === "lobby") return;
    setOptimisticConfig(null);
    setSetupOpen(false);
  }, [room?.status]);

  useEffect(() => {
    if (!isGm) {
      setSetupOpen(false);
      setEndGameSheetOpen(false);
    }
  }, [isGm]);

  useEffect(() => {
    if (room?.status !== "in_game") {
      setEndGameSheetOpen(false);
    }
  }, [room?.status]);

  useEffect(() => {
    return () => {
      if (optimisticConfigTimerRef.current !== null) {
        window.clearTimeout(optimisticConfigTimerRef.current);
      }
    };
  }, []);

  const activeGameIdForToggle = activeGame?.gameId ?? null;
  const activeGameFinishedForToggle = activeGame?.isFinished ?? false;
  useEffect(() => {
    setShowGameBreakdown(false);
  }, [activeGameIdForToggle, activeGameFinishedForToggle]);

  // Guard mobile browser Back / left-edge swipe during an active game so users
  // get a clean "Back to Lobby / Keep My Seat" sheet instead of getting kicked out.
  useEffect(() => {
    if (room?.status !== "in_game") return;
    if (!historyGuardPushedRef.current) {
      try {
        const currentState =
          window.history.state && typeof window.history.state === "object"
            ? (window.history.state as Record<string, unknown>)
            : {};
        window.history.pushState({ ...currentState, raucousInGameGuard: true, code }, "");
        historyGuardPushedRef.current = true;
      } catch {
        /* ignore */
      }
    }
  }, [room?.status, code]);

  // Single popstate listener: intercepts in-game Back, and also completes an
  // intentional unwind (history.back()) by replacing the room entry with the
  // target route so Back from Home never bounces into the room again.
  //
  // A foreground takeover (the wheel spin or the mid-game Back sheet) dismisses
  // any open sheets first so only one dialog — and one focus trap — is on top.
  const closeCompetingSheets = useCallback(() => {
    setLeaderboardOpen(false);
    setControlsOpen(false);
    setRulesOpen(false);
    setShareOpen(false);
    setEndGameSheetOpen(false);
    setPackWorkshopOpen(false);
    setClubModalOpen(false);
  }, []);

  useEffect(() => {
    if (!activeWheelSpin) return;
    closeCompetingSheets();
  }, [activeWheelSpin, closeCompetingSheets]);

  useEffect(() => {
    const handlePopState = () => {
      const leaveTarget = pendingLeavePathRef.current;
      if (leaveTarget !== null) {
        pendingLeavePathRef.current = null;
        navigate(leaveTarget, { replace: true });
        return;
      }
      if (!historyGuardPushedRef.current) return;
      try {
        const currentState =
          window.history.state && typeof window.history.state === "object"
            ? (window.history.state as Record<string, unknown>)
            : {};
        window.history.pushState({ ...currentState, raucousInGameGuard: true, code }, "");
      } catch {
        /* ignore */
      }
      closeCompetingSheets();
      setBackSheetOpen(true);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [code, navigate, closeCompetingSheets]);

  const leaveRoomTo = useCallback(
    (target: string) => {
      setBackSheetOpen(false);
      setControlsOpen(false);
      const hadGuard = historyGuardPushedRef.current;
      const plan = planLeaveNavigation(target, hadGuard, hasPriorHistoryEntry());
      if (hadGuard) historyGuardPushedRef.current = false;
      if (plan.mode === "unwind") {
        pendingLeavePathRef.current = target;
        try {
          window.history.go(-plan.steps);
          return;
        } catch {
          pendingLeavePathRef.current = null;
        }
      }
      navigate(target, { replace: true });
    },
    [navigate],
  );

  const handleGoHomeKeepSeat = useCallback(() => {
    leaveRoomTo("/");
  }, [leaveRoomTo]);

  const handleHeaderBackClick = useCallback(() => {
    if (room?.status === "in_game") {
      setBackSheetOpen(true);
      return;
    }
    handleGoHomeKeepSeat();
  }, [room?.status, handleGoHomeKeepSeat]);

  const handleCopyInviteLink = useCallback(async () => {
    const url = `${window.location.origin}/?code=${encodeURIComponent(code)}`;
    const copied = await copyTextToClipboard(url);
    if (!copied) return;
    setCopiedInvite(true);
    if (copyInviteTimerRef.current !== null) {
      window.clearTimeout(copyInviteTimerRef.current);
    }
    copyInviteTimerRef.current = window.setTimeout(() => {
      copyInviteTimerRef.current = null;
      setCopiedInvite(false);
    }, 2000);
  }, [code]);

  useEffect(() => {
    const selfId = selfParticipant?.id ?? null;
    const { cursor, shouldSync } = advanceRoomControlsSync(
      controlsSyncCursorRef.current,
      controlsOpen,
      selfId,
    );
    controlsSyncCursorRef.current = cursor;
    if (!shouldSync || !controlsOpen || !selfParticipant || !room) return;
    setEditNickname(selfParticipant.nickname);
    setEditColor(selfParticipant.avatarColor);
    setEditIcon(selfParticipant.avatarIcon);
    setRoomNameDraft(room.name);
    setScoringDraft(room.sessionScoringMode);
  }, [controlsOpen, selfParticipant, room]);

  useEffect(() => {
    if (controlsOpen) return;
    setProfileSaved(false);
  }, [controlsOpen]);

  useEffect(() => {
    return () => {
      if (copyInviteTimerRef.current !== null) {
        window.clearTimeout(copyInviteTimerRef.current);
        copyInviteTimerRef.current = null;
      }
    };
  }, []);

  const openLeaderboard = useCallback((tab: LeaderboardTab) => {
    setLeaderboardTab(tab);
    setLeaderboardOpen(true);
  }, []);

  const handleAuthChange = useCallback(
    (next: StoredClubAuth | null) => {
      setClubAuth(next);
    },
    [setClubAuth],
  );

  const handleLinkToRoom = useCallback(
    (token: string | null) => {
      send({ type: "room:update_profile", clubProfileToken: token });
    },
    [send],
  );

  const handleClearSeatAndRejoin = () => {
    clearRoomSession(code);
    leaveRoomTo(`/join/${code}`);
  };

  const handleFreshRoomCode = () => {
    clearRoomSession(code);
    leaveRoomTo("/join");
  };

  /* --------------------------- Room closed by host -------------------------- */
  if (roomClosed || errorCode === "ROOM_CLOSED") {
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <Power size={32} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">
                Game night wrapped up
              </h1>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-stone">
                {errorMessage ?? "The host closed this room for everyone."}
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => leaveRoomTo("/")}
            >
              Go Home
            </Button>
          </Card>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  /* --------------------------- Kicked from room ----------------------------- */
  if (kicked) {
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <UserMinus size={32} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">
                You were removed from the room
              </h1>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-stone">
                The host removed you from this room.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => leaveRoomTo("/")}
            >
              Go Home
            </Button>
          </Card>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  /* --------------------------- Fatal socket errors -------------------------- */
  if (errorCode === "ROOM_NOT_FOUND" || errorCode === "INVALID_TOKEN") {
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <QrCode size={32} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">
                {errorCode === "ROOM_NOT_FOUND"
                  ? "This room has closed"
                  : "Your saved seat expired"}
              </h1>
              <p className="mt-1.5 text-sm font-medium leading-relaxed text-stone">
                {errorMessage ??
                  (errorCode === "ROOM_NOT_FOUND"
                    ? "The host wrapped up this game night. Ask for a fresh code!"
                    : "We couldn't find your seat in this room anymore. Grab a new one below.")}
              </p>
            </div>
            {errorCode === "ROOM_NOT_FOUND" ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                onClick={handleFreshRoomCode}
              >
                Enter a Fresh Room Code
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                onClick={handleClearSeatAndRejoin}
              >
                Clear saved seat &amp; rejoin
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              onClick={() => leaveRoomTo("/")}
            >
              Go Home
            </Button>
          </Card>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  /* ------------------------------ Connecting ------------------------------- */
  if (!snapshot || !room || !self) {
    return (
      <div className="bg-tabletop flex min-h-dvh flex-col safe-pt safe-pb">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-10">
          <Card className="animate-pop space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
              <Loader2 className="animate-spin" size={26} />
            </div>
            <div>
              <h1 className="font-display text-2xl font-black text-ink">
                Joining the table...
              </h1>
              <p className="mt-1 text-sm font-medium text-stone">
                Connecting to room <span className="font-bold tracking-widest text-ink">{code}</span>
                {status === "reconnecting" ? " — hang tight, reconnecting." : "."}
              </p>
            </div>
            {status === "error" ? (
              <Button
                type="button"
                variant="primary"
                size="md"
                fullWidth
                onClick={reconnectNow}
              >
                <RefreshCw size={16} /> Try Again
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => leaveRoomTo("/")}
            >
              <ArrowLeft size={15} /> Back Home
            </Button>
          </Card>
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  /* ------------------------------ Lobby derived ----------------------------- */
  const serverSelectedConfig = selectedModule
    ? room.selectedGameId === selectedModule.manifest.id
      ? room.selectedGameConfig ?? selectedModule.defaultConfig
      : selectedModule.defaultConfig
    : undefined;
  const selectedConfig =
    selectedModule && optimisticConfig && optimisticConfig.gameId === selectedModule.manifest.id
      ? optimisticConfig.config
      : serverSelectedConfig;
  baseConfigRef.current = selectedConfig;

  const selectedCopy = selectedManifest
    ? getEffectiveManifestCopy(selectedManifest, selectedConfig ?? room.selectedGameConfig)
    : null;

  // Optimistically apply SetupPanel configs locally so two rapid taps (e.g.
  // Rounds then Timer) never drop the first change before the WS echo returns.
  const handleGameConfigChange = (next: unknown) => {
    const gid = selectedGameId;
    const base = baseConfigRef.current;
    const previousDraft =
      draftConfigGameIdRef.current === gid ? draftConfigRef.current : base;
    let merged = next;
    if (
      previousDraft &&
      typeof previousDraft === "object" &&
      next &&
      typeof next === "object" &&
      base &&
      typeof base === "object"
    ) {
      const prevRecord = previousDraft as Record<string, unknown>;
      const nextRecord = next as Record<string, unknown>;
      // `next` is always generated from the SetupPanel's newest config (full
      // config object), while `prevRecord` may lag one render behind a server
      // broadcast. Overlay `next` on `prevRecord` instead of dropping keys that
      // happen to match `base` (which could resurrect stale values).
      merged = { ...prevRecord, ...nextRecord };
    }
    draftConfigGameIdRef.current = gid;
    draftConfigRef.current = merged;
    const key = `${gid ?? ""}:${merged !== null && merged !== undefined ? JSON.stringify(merged) : ""}`;
    setOptimisticConfig({ gameId: gid, config: merged, key });
    if (optimisticConfigTimerRef.current !== null) {
      window.clearTimeout(optimisticConfigTimerRef.current);
    }
    optimisticConfigTimerRef.current = window.setTimeout(() => {
      setOptimisticConfig((prev) => (prev && prev.key === key ? null : prev));
      optimisticConfigTimerRef.current = null;
    }, 2500);
    send({ type: "room:update_game_config", config: merged });
  };
  const packsForGame = packs.filter((pack) => pack.gameId === selectedGameId);
  const SetupPanel = selectedModule?.SetupPanel ?? null;

  const competingParticipants = room.participants.filter((participant) =>
    participant.isGm ? participant.gmMode === "playing" : true,
  );
  const competingCount = competingParticipants.length;
  const connectedCompetingCount = competingParticipants.filter(
    (participant) => participant.connected,
  ).length;
  // Wheel eligibility prefers connected players, falling back to all competing
  // participants when nobody is currently connected.
  const wheelCompetingCount =
    connectedCompetingCount > 0 ? connectedCompetingCount : competingCount;
  const minPlayers = selectedManifest?.minPlayers ?? 1;
  const canStart = isGm && selectedManifest !== null && competingCount >= minPlayers;

  let startHint: string | null = null;
  if (isGm) {
    if (!selectedManifest) {
      startHint = "Pick a game to get started.";
    } else if (competingCount < minPlayers) {
      const hasModeratingGm = room.participants.some(
        (participant) => participant.isGm && participant.gmMode === "moderating",
      );
      startHint = `${selectedManifest?.name ?? "That game"} needs at least ${minPlayers} competing ${
        minPlayers === 1 ? "player" : "players"
      } — ${competingCount} in play right now.${
        hasModeratingGm ? " Moderating GMs sit out." : ""
      }`;
    }
  }

  const openGameSetup = (gameId?: string) => {
    if (gameId && gameId !== selectedGameId) {
      send({ type: "room:select_game", gameId });
    }
    setSetupOpen(true);
    try {
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch {
      /* ignore */
    }
  };

  const closeGameSetup = () => {
    setSetupOpen(false);
    try {
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch {
      /* ignore */
    }
  };

  const handleSkipSetup = () => {
    if (!canStart || !selectedGameId) return;
    if (optimisticConfigTimerRef.current !== null) {
      window.clearTimeout(optimisticConfigTimerRef.current);
      optimisticConfigTimerRef.current = null;
    }
    setOptimisticConfig(null);
    draftConfigRef.current = null;
    setSetupOpen(false);
    // Empty config instructs the server to reset to fresh defaults while
    // preserving active Room-Wide Teams on team-capable games.
    send({ type: "room:start_game", gameId: selectedGameId, config: {} });
  };

  const inDedicatedSetup =
    room.status === "lobby" && isGm && setupOpen && selectedManifest !== null;

  const standingsPreview = [...sessionLeaderboard]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 5);

  /* --------------------------- Active game derived -------------------------- */
  const PlayerViewComponent = activeModule?.PlayerView ?? null;
  const ModeratorViewComponent = activeModule?.ModeratorView ?? null;
  const useModeratorView =
    self.kind === "participant" && self.isGm && self.gmMode === "moderating";
  const GameViewComponent =
    useModeratorView && ModeratorViewComponent
      ? ModeratorViewComponent
      : PlayerViewComponent;

  const statusDotClass =
    status === "connected"
      ? "bg-sage"
      : status === "error"
        ? "bg-terracotta"
        : "bg-ochre animate-pulse";
  const statusLabel =
    status === "connected"
      ? "Live"
      : status === "error"
        ? "Offline"
        : status === "connecting"
          ? "Connecting"
          : "Reconnecting...";

  const inGame = room.status === "in_game" && activeGame !== null;
  const gameFinished = inGame && activeGame !== null && activeGame.isFinished;
  const npatInReview = Boolean(
    activeGame &&
      activeGame.gameId === "npat" &&
      typeof activeGame.view === "object" &&
      activeGame.view !== null &&
      (activeGame.view as { phase?: string }).phase === "review",
  );
  const activeGameHasScores = Boolean(
    inGame &&
      !gameFinished &&
      activeGame &&
      ((activeGame.leaderboard?.entries.some((entry) => entry.score > 0) ?? false) ||
        npatInReview),
  );
  const activeLeaderboardTop = (activeGame?.leaderboard?.entries ?? []).slice(0, 3);
  const activeMinPlayers = activeGame?.manifest.minPlayers ?? 1;
  const rematchBlockedReason =
    isGm &&
    gameFinished &&
    activeGame &&
    connectedCompetingCount < activeMinPlayers
      ? `${activeGame.manifest.name} needs at least ${activeMinPlayers} competing ${
          activeMinPlayers === 1 ? "player" : "players"
        } — ${connectedCompetingCount} connected right now.`
      : null;
  const canSwitchToPlayingToRematch =
    isGm &&
    gameFinished &&
    selfGmMode === "moderating" &&
    connectedCompetingCount < activeMinPlayers &&
    connectedCompetingCount + 1 >= activeMinPlayers;
  const handleSwitchToPlayingAndRematch = () => {
    if (!activeGame) return;
    const rematchGameId = activeGame.gameId;
    const rematchConfig = room.selectedGameConfig;
    send({ type: "room:set_gm_mode", gmMode: "playing" });
    window.setTimeout(() => {
      send({ type: "room:start_game", gameId: rematchGameId, config: rematchConfig });
    }, 150);
  };
  const activeGameCopy =
    inGame && activeGame
      ? getEffectiveManifestCopy(
          activeGame.manifest,
          room.selectedGameConfig ?? selectedConfig,
        )
      : null;
  const activeGameRules =
    inGame && activeGame
      ? activeGameCopy?.rules && activeGameCopy.rules.length > 0
        ? activeGameCopy.rules
        : activeGame.manifest.rules ?? getGameManifest(activeGame.gameId)?.rules ?? []
      : [];
  const gmElapsedMs =
    gmDisconnectedSince !== null
      ? Math.max(0, gmTick + serverClockOffsetRef.current - gmDisconnectedSince)
      : 0;
  const gmClaimRemainingSeconds = Math.max(
    1,
    Math.ceil((gmClaimGraceMs - gmElapsedMs) / 1000),
  );
  const showGmRescueBanner = !isGm && gmDisconnectedSince !== null;

  return (
    <div className="bg-tabletop flex min-h-dvh flex-col">
      {/* Sticky top bar */}
      <div className="sticky top-0 z-30 border-b border-line/80 bg-cream/95 backdrop-blur safe-pt">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-1.5 px-3 pb-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleHeaderBackClick}
              aria-label={inGame ? "Back to lobby or home" : "Back to home (keeps your seat)"}
              title={inGame ? "Back to lobby or home" : "Home (keeps your seat)"}
              className="btn-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-ink"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share room QR code"
              className={`btn-tactile inline-flex min-w-0 max-w-full items-center overflow-hidden rounded-2xl border border-line-strong bg-card py-1.5 text-left ${
                room.code.length > 7 ? "gap-1.5 px-2" : "gap-2 px-2 sm:px-2.5"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-terracotta-soft text-terracotta sm:h-8 sm:w-8 sm:rounded-xl">
                <QrCode size={16} />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.14em] text-stone">
                  <span
                    title={statusLabel}
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass}`}
                  />
                  <span>Room</span>
                </span>
                <span
                  className={`g-room-code-text font-display block max-w-full truncate font-black leading-tight text-ink ${
                    room.code.length > 6 ? "g-room-code-long" : ""
                  } ${
                    room.code.length > 7
                      ? "text-[11px] tracking-[0.02em]"
                      : room.code.length > 5
                        ? "text-xs tracking-[0.05em]"
                        : "text-sm tracking-[0.08em] sm:text-base sm:tracking-[0.12em]"
                  }`}
                >
                  {room.code}
                </span>
              </span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label="Open leaderboard"
              title="Leaderboard"
              onClick={() =>
                openLeaderboard(room.status === "in_game" ? "game" : "session")
              }
              className="btn-tactile inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-card text-ink"
            >
              <Trophy size={18} />
            </button>
            <ThemeToggle compact />
            <button
              type="button"
              aria-label={soundMuted ? "Unmute sounds" : "Mute sounds"}
              title={soundMuted ? "Unmute sounds" : "Mute sounds"}
              onClick={toggleSoundMuted}
              className="btn-tactile inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-card text-ink"
            >
              {soundMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button
              type="button"
              aria-label="Room and role controls"
              title="Room & role controls"
              onClick={() => setControlsOpen(true)}
              className="btn-tactile inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-card text-ink"
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </div>

      <main
        className={`mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pt-4 ${
          room.status === "lobby" || gameFinished ? "pb-40" : "pb-8"
        }`}
      >
        {showGmRescueBanner ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-ochre/50 bg-ochre-soft px-3.5 py-3 text-[#6E4C0A]">
            {gmElapsedMs >= gmClaimGraceMs ? (
              <span role="status" className="sr-only">
                Game Master disconnected. You can claim host now.
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="tabular-nums text-sm font-bold leading-tight">
                {gmElapsedMs < gmClaimGraceMs
                  ? `Game Master disconnected — you can claim host in ${gmClaimRemainingSeconds}s`
                  : "Game Master disconnected"}
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-snug">
                {gmElapsedMs < gmClaimGraceMs
                  ? "Hang tight — if the host doesn't return, you can take over as GM."
                  : "No GM has come back. Claim host to pick games and keep the night going."}
              </p>
            </div>
            {gmElapsedMs >= gmClaimGraceMs ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => send({ type: "room:claim_gm" })}
              >
                <Crown size={14} /> Claim Host
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* ----------------------- DEDICATED GAME SETUP ------------------------ */}
        {inDedicatedSetup && selectedManifest ? (
          <div data-dedicated-setup="true" className="space-y-3">
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-setup-back-lobby="true"
                  onClick={closeGameSetup}
                  className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                >
                  <ArrowLeft size={14} aria-hidden="true" /> Lobby
                </button>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-sage-soft px-2.5 py-1 text-[10px] font-bold text-sage">
                    GM editable
                  </span>
                  {(selectedCopy?.rules ?? []).length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setRulesOpen(true)}
                      aria-label={`? Rules for ${selectedManifest.name}`}
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                    >
                      <CircleHelp size={14} className="text-terracotta" aria-hidden="true" />
                      ? Rules
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{
                    backgroundColor: `${selectedManifest.accentColor}22`,
                    color: selectedManifest.accentColor,
                  }}
                  aria-hidden="true"
                >
                  <GameIcon icon={selectedManifest.icon} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg font-black leading-tight text-ink">
                    {selectedManifest.name} Setup
                  </h2>
                  {selectedCopy?.tagline ? (
                    <p className="mt-0.5 text-xs font-semibold leading-snug text-stone">
                      {selectedCopy.tagline}
                    </p>
                  ) : null}
                </div>
                <Pill tone="neutral" className="shrink-0 tabular-nums">
                  {competingCount} {competingCount === 1 ? "player" : "players"}
                </Pill>
              </div>

              <div className="flex items-center justify-between gap-2.5 border-t border-line/70 pt-2.5">
                <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-stone">
                  {startHint ?? "Play right away with default settings."}
                </p>
                <button
                  type="button"
                  data-setup-skip="true"
                  disabled={!canStart}
                  onClick={handleSkipSetup}
                  aria-label={`Skip setup and start ${selectedManifest.name} with defaults`}
                  className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-terracotta/40 bg-terracotta-soft px-3.5 py-1.5 text-xs font-extrabold text-terracotta transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FastForward size={14} aria-hidden="true" />
                  Skip Setup
                </button>
              </div>
            </Card>

            {selectedModuleLoading ? (
              <Card className="flex items-center gap-2.5 text-sm font-semibold text-stone">
                <Loader2 className="animate-spin text-terracotta" size={16} />
                Loading {selectedManifest.name} setup…
              </Card>
            ) : SetupPanel && selectedModule ? (
              <ErrorBoundary resetKey={`${selectedModule.manifest.id}:setup`}>
                <SetupPanel
                  key={selectedModule.manifest.id}
                  config={selectedConfig}
                  onChange={handleGameConfigChange}
                  participants={room.participants}
                  packs={packsForGame}
                  isGm={isGm}
                  roomTeams={room.roomTeams}
                  onOpenPackEditor={(gameId: string) => {
                    setPackWorkshopGameId(
                      WORKSHOP_GAME_IDS.includes(gameId)
                        ? (gameId as WorkshopGameId)
                        : "trivia",
                    );
                    setPackWorkshopOpen(true);
                  }}
                  onBackToLobby={closeGameSetup}
                  onStartGame={() => {
                    setSetupOpen(false);
                    send({ type: "room:start_game", gameId: selectedGameId ?? undefined });
                  }}
                  canStart={canStart}
                  startHint={startHint}
                  startLabel={`Start ${selectedManifest.name}`}
                />
              </ErrorBoundary>
            ) : selectedModuleError && !selectedModule ? (
              <Card className="space-y-3 text-center">
                <div role="alert" className="space-y-3">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                    <RefreshCw size={24} />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-ink">
                      Couldn&apos;t load {selectedManifest.name} setup
                    </h2>
                    <p className="mt-1 text-sm font-medium text-stone">
                      The setup panel didn&apos;t finish downloading. Check your connection and
                      reload — your room is still safe.
                    </p>
                    <p className="mt-2 truncate font-mono text-xs text-stone">
                      {selectedModuleError}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw size={16} /> Retry / Reload
                </Button>
              </Card>
            ) : null}
          </div>
        ) : null}

        {/* ------------------------------- LOBBY ------------------------------- */}
        {room.status === "lobby" && !inDedicatedSetup ? (
          <>
            {isGm ? (
              <>
                {room.participants.length <= 1 ? (
                  <Card className="animate-pop space-y-3 border-terracotta/30 bg-terracotta-soft/40">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-bold leading-tight text-ink">
                          Invite Your Table
                        </h2>
                        <p className="text-[11px] font-medium text-stone">
                          Share the code or QR — friends join in seconds.
                        </p>
                      </div>
                      <span className="font-display shrink-0 rounded-xl border border-line-strong bg-card px-2.5 py-1.5 text-base font-black tracking-[0.14em] text-ink">
                        {room.code}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        fullWidth
                        onClick={() => setShareOpen(true)}
                      >
                        <QrCode size={15} /> Share QR
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        fullWidth
                        onClick={handleCopyInviteLink}
                      >
                        {copiedInvite ? (
                          <>
                            <Check size={15} /> Copied!
                          </>
                        ) : (
                          <>
                            <Copy size={15} /> Copy Link
                          </>
                        )}
                      </Button>
                    </div>
                  </Card>
                ) : null}

                {/* Compact GM mode strip */}
                <Card className="animate-pop space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ochre-soft text-ochre">
                        <Crown size={16} />
                      </span>
                      <span className="font-display whitespace-nowrap text-sm font-bold text-ink">
                        GM Mode
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="GM mode"
                      className="inline-flex shrink-0 rounded-xl bg-card-alt p-0.5"
                    >
                      <button
                        type="button"
                        className={
                          selfGmMode === "playing"
                            ? "min-h-[40px] rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink shadow-sm"
                            : "min-h-[40px] rounded-lg border border-transparent px-3 text-xs font-semibold text-stone"
                        }
                        onClick={() => {
                          if (selfGmMode !== "playing") {
                            send({ type: "room:set_gm_mode", gmMode: "playing" });
                          }
                        }}
                      >
                        Playing
                      </button>
                      <button
                        type="button"
                        className={
                          selfGmMode === "moderating"
                            ? "min-h-[40px] rounded-lg border border-line bg-card px-3 text-xs font-bold text-ink shadow-sm"
                            : "min-h-[40px] rounded-lg border border-transparent px-3 text-xs font-semibold text-stone"
                        }
                        onClick={() => {
                          if (selfGmMode !== "moderating") {
                            send({ type: "room:set_gm_mode", gmMode: "moderating" });
                          }
                        }}
                      >
                        Moderating
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] font-medium leading-snug text-stone">
                    {selfGmMode === "moderating"
                      ? "Host dashboard with answers; you sit out scoring."
                      : "You play blind alongside everyone, with GM controls."}
                  </p>
                </Card>
              </>
            ) : selectedManifest && selectedCopy ? (
              <Card className="animate-pop space-y-3">
                <div className="flex items-start gap-3">
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
                    style={{
                      backgroundColor: `${selectedManifest.accentColor}22`,
                      color: selectedManifest.accentColor,
                    }}
                    aria-hidden="true"
                  >
                    <GameIcon icon={selectedManifest.icon} className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-terracotta">
                      Up Next
                    </div>
                    <h2 className="font-display text-xl font-black leading-tight text-ink">
                      {selectedManifest.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-stone">
                      {selectedCopy.tagline}
                    </p>
                  </div>
                </div>
                <p className="text-sm font-medium leading-relaxed text-stone">
                  {selectedCopy.description}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill tone="neutral">
                    {selectedManifest.minPlayers === selectedManifest.maxPlayers
                      ? `${selectedManifest.minPlayers} players`
                      : `${selectedManifest.minPlayers}–${selectedManifest.maxPlayers} players`}
                  </Pill>
                  {selectedManifest.supportsTeams ? <Pill tone="cobalt">Teams</Pill> : null}
                  {selectedManifest.supportsBigScreen ? <Pill tone="plum">Big Screen</Pill> : null}
                </div>
                <div className="rounded-2xl border border-line bg-card-alt/70 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone">
                    How to Play
                  </div>
                  {(selectedCopy.rules ?? []).length > 0 ? (
                    <ol className="mt-2 space-y-1.5">
                      {(selectedCopy.rules ?? []).slice(0, 3).map((rule, idx) => (
                        <li
                          key={idx}
                          className="flex gap-2 text-xs font-medium leading-snug text-ink"
                        >
                          <span className="font-display flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-soft text-[10px] font-black text-terracotta">
                            {idx + 1}
                          </span>
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="mt-1.5 text-xs font-medium text-stone">
                      The Game Master will walk everyone through the rules.
                    </p>
                  )}
                </div>
              </Card>
            ) : (
              <Card className="animate-pop text-center text-sm font-medium text-stone">
                Waiting for the Game Master to pick what&apos;s next...
              </Card>
            )}

            {/* Roster */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                    <Users size={18} />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold leading-tight text-ink">
                      At the Table
                    </h2>
                    <p className="text-[11px] font-medium text-stone">
                      Players, co-GMs &amp; tonight&apos;s points.
                    </p>
                  </div>
                </div>
                <Pill tone="neutral">{room.participants.length} here</Pill>
              </div>
              <ul className="space-y-2">
                {room.participants.map((participant) => {
                  const isSelfRow = participant.id === selfParticipantId;
                  const isModerating =
                    participant.isGm && participant.gmMode === "moderating";
                  return (
                    <li
                      key={participant.id}
                      className={`flex flex-wrap items-center gap-2.5 rounded-2xl border px-3 py-2.5 sm:flex-nowrap ${
                        isSelfRow
                          ? "border-terracotta/40 bg-terracotta-soft/50"
                          : "border-line/70 bg-card"
                      }`}
                    >
                      <AvatarBadge
                        color={participant.avatarColor}
                        icon={participant.avatarIcon}
                        size="md"
                        showOnline
                        online={participant.connected}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-ink">
                            {participant.nickname}
                            {isSelfRow ? " (You)" : ""}
                          </span>
                          {participant.isGm ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-ochre-soft px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-ochre">
                              <Crown size={10} />{" "}
                              {participant.isHost || room.hostParticipantId === participant.id
                                ? "Host"
                                : "Co-GM"}
                            </span>
                          ) : null}
                          {participant.isGm ? (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                isModerating
                                  ? "bg-cobalt-soft text-cobalt"
                                  : "bg-card-alt text-stone"
                              }`}
                            >
                              {isModerating ? "Moderating" : "Playing"}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-stone">
                          {participant.clubHandle ? (
                            <span className="truncate">@{participant.clubHandle}</span>
                          ) : (
                            <span className="text-stone">Guest</span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{participant.sessionPoints} pts</span>
                          {!participant.connected ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-ochre">Away</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      {isGm &&
                      selfParticipantId !== null &&
                      participant.id !== selfParticipantId &&
                      !(
                        participant.isGm &&
                        (participant.isHost || room.hostParticipantId === participant.id)
                      ) ? (
                        <Button
                          type="button"
                          variant={participant.isGm ? "ghost" : "secondary"}
                          size="sm"
                          onClick={() =>
                            send({
                              type: "room:set_gm",
                              targetParticipantId: participant.id,
                              isGm: !participant.isGm,
                            })
                          }
                        >
                          {participant.isGm ? (
                            <>
                              <UserMinus size={13} /> Remove GM
                            </>
                          ) : (
                            <>
                              <UserPlus size={13} /> Co-GM
                            </>
                          )}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Room-Wide Persistent Teams — only for team-capable games or when already on */}
            {selectedManifest?.supportsTeams || room.roomTeams?.enabled ? (
              <RoomTeamsCard
                roomTeams={room.roomTeams}
                participants={room.participants}
                isGm={isGm}
                onUpdateTeams={(payload) => send({ type: "room:update_teams", ...payload })}
              />
            ) : null}

            {/* Live crowd reactions — lights up the TV stage */}
            <Card className="animate-pop space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
                    <Flame size={16} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-bold leading-tight text-ink">
                      Hype the Table
                    </h2>
                    <p className="text-[11px] font-medium text-stone">
                      {room.stageConnected
                        ? (room.reactionAudioMode ?? "tv_only") === "tv_only"
                          ? "TV connected — sounds play on TV only."
                          : "TV connected — sounds play on TV & all phones."
                        : "No TV connected — sounds play on all phones."}
                    </p>
                  </div>
                </div>
                {room.stageConnected ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage/35 bg-sage-soft px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-sage">
                    <Tv size={11} aria-hidden="true" /> TV Live
                  </span>
                ) : null}
              </div>

              {isGm ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card-alt/70 px-2.5 py-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-stone">
                    <Volume2 size={13} aria-hidden="true" />
                    {room.stageConnected ? "Hype Sound" : "When TV Connects"}
                  </span>
                  <div
                    role="group"
                    aria-label="Hype sound output mode"
                    className="grid grid-cols-2 gap-1 rounded-xl bg-card p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={(room.reactionAudioMode ?? "tv_only") === "tv_only"}
                      onClick={() =>
                        send({ type: "room:set_reaction_audio_mode", mode: "tv_only" })
                      }
                      className={`${
                        (room.reactionAudioMode ?? "tv_only") === "tv_only"
                          ? SEG_ACTIVE
                          : SEG_INACTIVE
                      } min-h-[40px] whitespace-nowrap px-2.5 py-1.5 text-[11px]`}
                    >
                      TV Only
                    </button>
                    <button
                      type="button"
                      aria-pressed={room.reactionAudioMode === "all_devices"}
                      onClick={() =>
                        send({ type: "room:set_reaction_audio_mode", mode: "all_devices" })
                      }
                      className={`${
                        room.reactionAudioMode === "all_devices" ? SEG_ACTIVE : SEG_INACTIVE
                      } min-h-[40px] whitespace-nowrap px-2.5 py-1.5 text-[11px]`}
                    >
                      TV + Phones
                    </button>
                  </div>
                </div>
              ) : null}

              <ReactionBar onReact={(reaction) => send({ type: "room:react", reaction })} />
            </Card>

            {isGm ? (
              <>
                {/* Pick a Game + setup */}
                <Card className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
                        <Sparkles size={18} />
                      </span>
                      <div className="min-w-0">
                        <h2 className="font-display text-lg font-bold leading-tight text-ink">
                          Pick a Game
                        </h2>
                        <p className="text-[11px] font-medium text-stone">
                          Tap any game to set up categories, rules &amp; launch.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWheelOpen(true)}
                      aria-label="Spin the Wheel to pick a game"
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-terracotta/40 bg-terracotta px-3.5 py-2 text-xs font-black uppercase tracking-wide text-white shadow-sm transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
                    >
                      <Dices size={15} aria-hidden="true" /> Spin Wheel
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {GAME_MANIFESTS.map((manifest) => {
                      const selected = manifest.id === selectedGameId;
                      return (
                        <button
                          key={manifest.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => openGameSetup(manifest.id)}
                          className={`relative flex items-center gap-2 rounded-2xl border-2 p-2.5 text-left transition-colors ${
                            selected
                              ? "border-terracotta bg-terracotta-soft"
                              : "border-line bg-card hover:border-line-strong"
                          }`}
                        >
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                            style={{
                              backgroundColor: `${manifest.accentColor}22`,
                              color: manifest.accentColor,
                            }}
                            aria-hidden="true"
                          >
                            <GameIcon icon={manifest.icon} className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1 pr-3">
                            <span className="font-display line-clamp-2 text-[13px] font-bold leading-snug text-ink">
                              {manifest.name}
                            </span>
                            <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-wide text-stone">
                              {manifest.minPlayers === manifest.maxPlayers
                                ? `${manifest.minPlayers} players`
                                : `${manifest.minPlayers}–${manifest.maxPlayers} players`}
                            </span>
                          </span>
                          {selected ? (
                            <span
                              className="absolute right-2 top-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-terracotta text-white"
                              aria-hidden="true"
                            >
                              <Check size={11} />
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  {selectedManifest && selectedCopy ? (
                    <div className="flex items-start justify-between gap-2 rounded-2xl bg-card-alt/70 px-3 py-2.5">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-bold leading-snug text-ink">
                          {selectedCopy.tagline}
                        </p>
                        <p className="text-[11px] font-medium leading-relaxed text-stone">
                          {selectedCopy.description}
                        </p>
                      </div>
                      {(selectedCopy.rules ?? []).length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setRulesOpen(true)}
                          aria-label={`? Rules for ${selectedManifest.name}`}
                          className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                        >
                          <CircleHelp size={14} className="text-terracotta" aria-hidden="true" />
                          ? Rules
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </Card>

                {/* Quick share / big screen strip */}
                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => setShareOpen(true)}
                  >
                    <Share2 size={16} /> Share QR
                  </Button>
                  <Link
                    to={`/room/${room.code}/stage`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-tactile inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-line-strong bg-card px-4 py-2.5 text-sm font-bold text-ink"
                  >
                    <Tv size={16} /> Big Screen / TV
                  </Link>
                </div>
              </>
            ) : null}

            {/* Tonight's session standings preview */}
            {room.gameHistoryCount > 0 ? (
              <Card className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-plum-soft text-plum">
                      <Trophy size={18} />
                    </span>
                    <div>
                      <h2 className="font-display text-lg font-bold leading-tight text-ink">
                        Tonight&apos;s Standings
                      </h2>
                      <p className="text-[11px] font-medium text-stone">
                        {room.gameHistoryCount}{" "}
                        {room.gameHistoryCount === 1 ? "game" : "games"} played ·{" "}
                        {room.sessionScoringMode === "placement"
                          ? "Fair placement points"
                          : "Raw game points"}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openLeaderboard("session")}
                  >
                    View all
                  </Button>
                </div>
                {standingsPreview.length === 0 ? (
                  <p className="text-sm font-medium text-stone">
                    Points are landing after the first game wraps.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {standingsPreview.map((entry) => (
                      <li
                        key={entry.participantId}
                        className="flex items-center gap-2.5 rounded-xl bg-card-alt/70 px-2.5 py-2"
                      >
                        <span
                          className={`font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black ${
                            entry.rank === 1
                              ? "g-gold-badge"
                              : entry.rank === 2
                                ? "bg-line-strong text-ink"
                                : entry.rank === 3
                                  ? "bg-terracotta-soft text-terracotta"
                                  : "bg-card text-stone"
                          }`}
                        >
                          {entry.rank}
                        </span>
                        <AvatarBadge
                          color={entry.avatarColor}
                          icon={entry.avatarIcon}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                          {entry.nickname}
                          {entry.participantId === selfParticipantId ? " (You)" : ""}
                        </span>
                        <span className="font-display tabular-nums text-base font-black text-ink">
                          {entry.sessionPoints}
                          <span className="ml-1 text-[10px] font-bold uppercase tracking-wide text-stone">
                            pts
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            ) : null}
          </>
        ) : null}

        {/* ---------------------------- ACTIVE GAME ---------------------------- */}
        {inGame && activeGame ? (
          <div className="space-y-3">
            {gameFinished ? (
              <div className="animate-pop overflow-hidden rounded-3xl border border-line bg-cream shadow-sm">
                <VictoryCeremony
                  gameName={activeGame.manifest.name}
                  leaderboard={activeGame.leaderboard}
                  sessionLeaderboard={sessionLeaderboard}
                  isGm={isGm}
                  onRematch={() =>
                    send({
                      type: "room:start_game",
                      gameId: activeGame.gameId,
                      config: room.selectedGameConfig,
                    })
                  }
                  rematchBlockedReason={rematchBlockedReason}
                  canSwitchToPlayingToRematch={canSwitchToPlayingToRematch}
                  onSwitchToPlayingAndRematch={handleSwitchToPlayingAndRematch}
                  onSpinNext={() => {
                    send({ type: "room:end_game", returnToLobby: true });
                    setWheelOpen(true);
                  }}
                  onBackToLobby={() => send({ type: "room:end_game", returnToLobby: true })}
                  onOpenScores={() => openLeaderboard("session")}
                />
              </div>
            ) : null}

            {/* Finished games collapse the detailed game board so phones never stack two podiums */}
            {gameFinished && GameViewComponent && !activeModuleLoading ? (
              <button
                type="button"
                aria-expanded={showGameBreakdown}
                onClick={() => setShowGameBreakdown((prev) => !prev)}
                className="btn-tactile inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-line-strong bg-card px-4 py-2.5 text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
              >
                <Trophy size={15} className="text-terracotta" aria-hidden="true" />
                {showGameBreakdown
                  ? "Hide Detailed Game Breakdown"
                  : "Show Detailed Game Breakdown"}
              </button>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {isGm ? (
                  gameFinished ? (
                    <button
                      type="button"
                      onClick={() => send({ type: "room:end_game", returnToLobby: true })}
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                    >
                      <ArrowLeft size={14} /> Lobby
                    </button>
                  ) : activeGameHasScores ? (
                    <button
                      type="button"
                      data-open-end-game-sheet="true"
                      onClick={() => setEndGameSheetOpen(true)}
                      aria-label="Back to lobby (choose whether to save or discard scores)"
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                    >
                      <ArrowLeft size={14} /> Lobby
                    </button>
                  ) : endGameArmed ? (
                    <button
                      type="button"
                      data-armed-confirm="end-game"
                      onClick={() => {
                        send({ type: "room:end_game", returnToLobby: true });
                        setEndGameArmed(false);
                      }}
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-terracotta bg-terracotta px-3 py-1.5 text-xs font-bold text-white shadow-sm"
                    >
                      <ArrowLeft size={14} /> Confirm Lobby?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEndGameArmed(true)}
                      aria-label="Back to lobby (keeps your game setup)"
                      className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-xs font-bold text-ink shadow-sm"
                    >
                      <ArrowLeft size={14} /> Lobby
                    </button>
                  )
                ) : null}
                <span className="font-display min-w-0 truncate text-sm font-bold text-ink">
                  {activeGame.manifest.name}
                </span>
              </div>
              {activeGameRules.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setRulesOpen(true)}
                  aria-label={`How to Play ${activeGame.manifest.name}`}
                  className="btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-xs font-bold text-ink shadow-sm"
                >
                  <CircleHelp size={15} className="text-terracotta" /> Rules
                </button>
              ) : null}
            </div>

            {activeModuleLoading ? (
              <Card className="animate-pop space-y-3 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                  <Loader2 className="animate-spin" size={26} />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">
                    Loading {activeGame.manifest.name}...
                  </h2>
                  <p className="mt-1 text-sm font-medium text-stone">
                    Warming up the game board — one moment.
                  </p>
                </div>
              </Card>
            ) : GameViewComponent ? (
              gameFinished && !showGameBreakdown ? null : (
                <ErrorBoundary
                  resetKey={`${activeGame.gameId}:${activeGamePhase ?? ""}:${activeGame.isFinished ? 1 : 0}`}
                  title="Game view hit a snag"
                  fallbackActionLabel="Retry View"
                  onReset={reconnectNow}
                >
                  <GameViewComponent
                    view={activeGame.view}
                    self={self}
                    participants={room.participants}
                    timers={activeGame.timers}
                    leaderboard={activeGame.leaderboard}
                    dispatch={(action: unknown) => send({ type: "game:action", action })}
                    serverNow={snapshot.serverNow}
                    onOpenLeaderboard={() => openLeaderboard("game")}
                  />
                </ErrorBoundary>
              )
            ) : activeModuleError && !activeModule ? (
              <Card className="space-y-3 text-center">
                <div role="alert" className="space-y-3">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                    <RefreshCw size={26} />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-ink">
                      Couldn&apos;t load {activeGame.manifest.name}
                    </h2>
                    <p className="mt-1 text-sm font-medium text-stone">
                      The game board didn&apos;t finish downloading. Check your connection and
                      reload to jump back in — your room and scores are safe.
                    </p>
                    <p className="mt-2 truncate font-mono text-xs text-stone">
                      {activeModuleError}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw size={16} /> Retry / Reload
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => openLeaderboard("game")}
                >
                  <Trophy size={16} /> View Leaderboard
                </Button>
              </Card>
            ) : (
              <Card className="space-y-3 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
                  <Sparkles size={26} />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">
                    {activeGame.manifest.name} is running
                  </h2>
                  <p className="mt-1 text-sm font-medium text-stone">
                    This device doesn&apos;t have the game module for{" "}
                    <span className="font-bold">{activeGame.manifest.name}</span> yet.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => openLeaderboard("game")}
                >
                  <Trophy size={16} /> View Leaderboard
                </Button>
              </Card>
            )}

            {/* Docked crowd reactions — sits below the game board, never over action buttons */}
            <div className="rounded-2xl border border-line bg-card/95 px-2 py-2 shadow-sm">
              <ReactionBar
                compact
                onReact={(reaction) => send({ type: "room:react", reaction })}
              />
            </div>
          </div>
        ) : null}

        {room.status === "closed" ? (
          <Card className="space-y-3 text-center">
            <h2 className="font-display text-xl font-bold text-ink">This room has closed</h2>
            <p className="text-sm font-medium text-stone">
              Thanks for playing! Head back home to start another game night.
            </p>
            <Button
              type="button"
              variant="primary"
              size="md"
              fullWidth
              onClick={() => leaveRoomTo("/")}
            >
              Go Home
            </Button>
          </Card>
        ) : null}
      </main>

      {/* Sticky bottom action bar (lobby — hidden inside Dedicated Setup Flow, where SetupWizard owns the bar) */}
      {room.status === "lobby" && !inDedicatedSetup ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-cream/95 backdrop-blur">
          <div className="mx-auto w-full max-w-2xl px-4 pt-3 safe-pb">
            {isGm ? (
              <>
                {startHint ? (
                  <p className="mb-2 text-center text-xs font-semibold text-stone">{startHint}</p>
                ) : null}
                <div className="flex items-stretch gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={!canStart}
                    data-lobby-quick-start="true"
                    onClick={handleSkipSetup}
                    aria-label={`Quick start ${selectedManifest?.name ?? "game"} with default settings`}
                    className="min-h-14 shrink-0 flex-col gap-0 px-3.5 py-1.5 leading-tight"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                      <FastForward size={14} aria-hidden="true" /> Quick Start
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone">
                      Defaults
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    fullWidth
                    data-open-setup="true"
                    disabled={!selectedManifest}
                    onClick={() => openGameSetup()}
                    className="min-h-14 min-w-0 flex-1 text-sm sm:text-base"
                  >
                    <SlidersHorizontal size={17} aria-hidden="true" />
                    <span className="truncate">Set Up {selectedManifest?.name ?? "Game"}</span>
                    <ChevronRight size={17} aria-hidden="true" className="shrink-0" />
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-card px-4 py-3 text-sm font-semibold text-stone">
                <span className="h-2 w-2 animate-pulse rounded-full bg-terracotta" />
                Waiting for a Game Master to start...
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* VictoryCeremony renders inline Rematch / Spin Next / Lobby / Scores controls when finished */}

      {/* ----------------------------- Share modal ----------------------------- */}
      <SheetModal
        open={shareOpen}
        onClose={() => {
          setShareOpen(false);
          setTvPairFeedback(null);
        }}
        title="Share & Big Screen"
        subtitle="Generate a QR code that opens Raucous with the room code auto-filled, or beam straight to a TV."
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-card-alt p-1">
              <button
                type="button"
                className={qrMode === "autofill" ? SEG_ACTIVE : SEG_INACTIVE}
                onClick={() => setQrMode("autofill")}
              >
                App Auto-Fill
              </button>
              <button
                type="button"
                className={qrMode === "direct" ? SEG_ACTIVE : SEG_INACTIVE}
                onClick={() => setQrMode("direct")}
              >
                Direct Join
              </button>
            </div>
            <p className="text-center text-[11px] font-medium text-stone">
              {qrMode === "autofill"
                ? "Opens Raucous in their browser and auto-fills the join code."
                : "Opens straight to the nickname & avatar screen for this room."}
            </p>
          </div>

          <QrCodeCard
            url={
              qrMode === "autofill"
                ? `${window.location.origin}/?code=${encodeURIComponent(room.code)}`
                : `${window.location.origin}/join/${encodeURIComponent(room.code)}`
            }
            roomCode={room.code}
          />

          <p className="break-all rounded-xl border border-line bg-card-alt/60 px-3 py-2 text-center font-mono text-[11px] font-semibold text-stone">
            {qrMode === "autofill"
              ? `${window.location.origin}/?code=${room.code}`
              : `${window.location.origin}/join/${room.code}`}
          </p>

          {/* Beam to an open /tv screen */}
          <div className="space-y-2 rounded-2xl border border-line bg-card-alt/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Tv size={14} className="text-terracotta" /> Pair an Open TV
              </span>
              <span className="font-mono text-[10px] font-bold text-stone">/tv</span>
            </div>
            <p className="text-xs font-medium text-stone">
              Open <strong className="text-ink">/tv</strong> on your Apple TV (AirPlay) or Smart TV
              and type the 4-character TV code below:
            </p>
            <form
              className="flex gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const cleanTv = tvCodeDraft
                  .trim()
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, "")
                  .slice(0, 4);
                if (cleanTv.length !== 4) return;
                setTvPairBusy(true);
                setTvPairFeedback(null);
                try {
                  await pairTvWithRoom(cleanTv, room.code);
                  setTvCodeDraft("");
                  setTvPairFeedback({
                    kind: "success",
                    text: `Sent Room ${room.code} to TV ${cleanTv}!`,
                  });
                } catch (err: unknown) {
                  setTvPairFeedback({
                    kind: "error",
                    text:
                      err instanceof Error
                        ? err.message
                        : "Couldn't find a TV waiting on that code.",
                  });
                } finally {
                  setTvPairBusy(false);
                }
              }}
            >
              <input
                value={tvCodeDraft}
                onChange={(e) =>
                  setTvCodeDraft(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 4),
                  )
                }
                placeholder="TV CODE"
                aria-label="TV pairing code"
                className="font-display min-w-0 flex-1 rounded-xl border-2 border-line-strong bg-card px-3 py-2 text-center text-base font-black uppercase tracking-[0.22em] text-ink placeholder:text-stone focus:border-terracotta focus:outline-none"
              />
              <Button
                type="submit"
                variant="sage"
                size="sm"
                disabled={tvCodeDraft.length !== 4 || tvPairBusy}
              >
                {tvPairBusy ? <Loader2 className="animate-spin" size={14} /> : "Send to TV"}
              </Button>
            </form>
            {tvPairFeedback ? (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-bold ${
                  tvPairFeedback.kind === "success"
                    ? "bg-sage-soft text-sage"
                    : "bg-terracotta-soft text-terracotta"
                }`}
              >
                {tvPairFeedback.text}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2">
            <Link
              to={`/room/${room.code}/stage`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setShareOpen(false)}
              className="btn-tactile inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3 text-sm font-bold text-white"
            >
              <Tv size={18} /> Open Big Screen on This Device <ExternalLink size={14} />
            </Link>
            <p className="text-center text-xs font-medium text-stone">
              Room code{" "}
              <span className="font-display font-black tracking-[0.18em] text-ink">
                {room.code}
              </span>{" "}
              · {room.participants.length}{" "}
              {room.participants.length === 1 ? "player" : "players"} at the table
            </p>
          </div>
        </div>
      </SheetModal>

      {/* ------------------------ Room & role controls ------------------------ */}
      <SheetModal
        open={controlsOpen}
        onClose={() => setControlsOpen(false)}
        title="Room & Role Controls"
        subtitle={`Room ${room.code} · ${room.name}`}
      >
        <div className="space-y-6">
          {/* In-game rules quick reference */}
          {activeGame && activeGameRules.length > 0 ? (
            <section className="space-y-2 rounded-2xl border border-line bg-card-alt/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone">
                <CircleHelp size={13} /> How to Play · {activeGame.manifest.name}
              </div>
              <ol className="space-y-1.5">
                {activeGameRules.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex gap-2 text-xs font-medium leading-snug text-ink"
                  >
                    <span className="font-display flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-soft text-[10px] font-black text-terracotta">
                      {idx + 1}
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {/* Visual Theme Picker */}
          <ThemePickerGrid />

          {/* Host tools: Pack Workshop shortcut */}
          {isGm ? (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone">
                <Sparkles size={13} /> Host Tools
              </div>
              <Button
                type="button"
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => {
                  setPackWorkshopGameId(
                    selectedGameId !== null && WORKSHOP_GAME_IDS.includes(selectedGameId)
                      ? (selectedGameId as WorkshopGameId)
                      : undefined,
                  );
                  setControlsOpen(false);
                  setPackWorkshopOpen(true);
                }}
              >
                <Sparkles size={16} /> Pack Workshop
              </Button>
            </section>
          ) : null}

          {/* GM mode */}
          {isGm ? (
            <section className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone">
                <Crown size={13} /> GM Mode
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-card-alt p-1">
                <button
                  type="button"
                  className={`${selfGmMode === "playing" ? SEG_ACTIVE : SEG_INACTIVE} min-h-[44px]`}
                  onClick={() => {
                    if (selfGmMode !== "playing") {
                      setModeratingConfirm(false);
                      send({ type: "room:set_gm_mode", gmMode: "playing" });
                    }
                  }}
                >
                  Playing
                </button>
                <button
                  type="button"
                  aria-pressed={selfGmMode === "moderating"}
                  className={`${
                    selfGmMode === "moderating" ? SEG_ACTIVE : SEG_INACTIVE
                  } min-h-[44px] ${
                    moderatingConfirm
                      ? "border-ochre bg-ochre-soft text-ochre ring-2 ring-ochre/50"
                      : ""
                  }`}
                  onClick={() => {
                    if (selfGmMode === "moderating") return;
                    if (inGame && selfGmMode === "playing" && !moderatingConfirm) {
                      setModeratingConfirm(true);
                      return;
                    }
                    setModeratingConfirm(false);
                    send({ type: "room:set_gm_mode", gmMode: "moderating" });
                  }}
                >
                  {moderatingConfirm ? "Confirm Moderating" : "Moderating"}
                </button>
              </div>
              {moderatingConfirm ? (
                <p
                  role="alert"
                  className="rounded-xl border border-ochre/40 bg-ochre-soft px-3 py-2 text-xs font-semibold leading-snug text-ochre"
                >
                  Confirm Moderating? You&apos;ll sit out this round (earned points stay on
                  standings).
                </p>
              ) : null}
            </section>
          ) : null}

          {/* Hype sound output preference (GM-only, works mid-game and in lobby) */}
          {isGm ? (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-stone">
                <span className="flex items-center gap-1.5">
                  <Volume2 size={13} /> Hype Sound Output
                </span>
                <span className="text-[10px] font-semibold normal-case tracking-normal">
                  {room.stageConnected ? "TV connected" : "No TV connected"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-2xl bg-card-alt p-1">
                <button
                  type="button"
                  aria-pressed={(room.reactionAudioMode ?? "tv_only") === "tv_only"}
                  className={`${
                    (room.reactionAudioMode ?? "tv_only") === "tv_only"
                      ? SEG_ACTIVE
                      : SEG_INACTIVE
                  } min-h-[44px]`}
                  onClick={() =>
                    send({ type: "room:set_reaction_audio_mode", mode: "tv_only" })
                  }
                >
                  TV Only
                </button>
                <button
                  type="button"
                  aria-pressed={room.reactionAudioMode === "all_devices"}
                  className={`${
                    room.reactionAudioMode === "all_devices" ? SEG_ACTIVE : SEG_INACTIVE
                  } min-h-[44px]`}
                  onClick={() =>
                    send({ type: "room:set_reaction_audio_mode", mode: "all_devices" })
                  }
                >
                  TV + All Phones
                </button>
              </div>
              <p className="text-[11px] font-medium leading-snug text-stone">
                {room.stageConnected
                  ? (room.reactionAudioMode ?? "tv_only") === "tv_only"
                    ? "Hype sounds play on the connected TV only (phones stay quiet)."
                    : "Hype sounds play on both the connected TV and all unmuted phones."
                  : "No TV is connected right now, so hype sounds play on all unmuted phones automatically."}
              </p>
            </section>
          ) : null}

          {/* Co-GM & kick list */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone">
              <Users size={13} /> Players &amp; Co-GMs
            </div>
            <ul className="space-y-2">
              {room.participants.map((participant) => {
                const isSelfRow = participant.id === selfParticipantId;
                const isOriginalHost =
                  participant.isHost === true || room.hostParticipantId === participant.id;
                const canToggleGm =
                  isGm &&
                  selfParticipantId !== null &&
                  participant.id !== selfParticipantId &&
                  !(isOriginalHost && participant.isGm);
                const canKick =
                  isGm &&
                  selfParticipantId !== null &&
                  participant.id !== selfParticipantId &&
                  !isOriginalHost;
                return (
                  <li
                    key={participant.id}
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-line/70 bg-card px-3 py-2"
                  >
                    <AvatarBadge
                      color={participant.avatarColor}
                      icon={participant.avatarIcon}
                      size="sm"
                      showOnline
                      online={participant.connected}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-ink">
                          {participant.nickname}
                          {isSelfRow ? " (You)" : ""}
                        </span>
                        {participant.isGm ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-ochre-soft px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-ochre">
                            <Crown size={10} /> {isOriginalHost ? "Host" : "Co-GM"}
                          </span>
                        ) : null}
                      </div>
                      {participant.clubHandle ? (
                        <div className="text-[11px] font-semibold text-stone">
                          @{participant.clubHandle}
                        </div>
                      ) : null}
                    </div>
                    {canToggleGm || canKick ? (
                      <div className="flex items-center gap-1.5">
                        {canToggleGm ? (
                          <Button
                            type="button"
                            variant={participant.isGm ? "ghost" : "secondary"}
                            size="sm"
                            onClick={() =>
                              send({
                                type: "room:set_gm",
                                targetParticipantId: participant.id,
                                isGm: !participant.isGm,
                              })
                            }
                          >
                            {participant.isGm ? (
                              <>
                                <UserMinus size={13} /> Remove GM
                              </>
                            ) : (
                              <>
                                <UserPlus size={13} /> Promote
                              </>
                            )}
                          </Button>
                        ) : null}
                        {canKick ? (
                          kickConfirmId === participant.id ? (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              data-armed-confirm="kick"
                              aria-label={`Confirm? Kick ${participant.nickname}`}
                              onClick={() => {
                                send({
                                  type: "room:kick_participant",
                                  targetParticipantId: participant.id,
                                });
                                setKickConfirmId(null);
                              }}
                            >
                              Confirm?
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              aria-label={`Kick ${participant.nickname}`}
                              onClick={() => setKickConfirmId(participant.id)}
                            >
                              Kick
                            </Button>
                          )
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Edit my profile */}
          <section className="space-y-3 border-t border-line pt-5">
            <div className="text-xs font-bold uppercase tracking-wider text-stone">
              Edit My Profile
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="room-edit-nickname"
                className="text-[11px] font-bold uppercase tracking-wider text-stone"
              >
                Nickname
              </label>
              <input
                id="room-edit-nickname"
                value={editNickname}
                onChange={(event) => {
                  setEditNickname(event.target.value);
                  setProfileSaved(false);
                }}
                maxLength={24}
                className={INPUT_CLASS}
              />
            </div>
            <AvatarPicker
              color={editColor}
              icon={editIcon}
              onColorChange={(color) => {
                setEditColor(color);
                setProfileSaved(false);
              }}
              onIconChange={(icon) => {
                setEditIcon(icon);
                setProfileSaved(false);
              }}
              compact
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              disabled={editNickname.trim().length === 0}
              onClick={() => {
                const trimmed = editNickname.trim();
                if (!trimmed) return;
                send({
                  type: "room:update_profile",
                  nickname: trimmed,
                  avatarColor: editColor,
                  avatarIcon: editIcon,
                });
                saveIdentity({ nickname: trimmed, avatarColor: editColor, avatarIcon: editIcon });
                setProfileSaved(true);
              }}
            >
              {profileSaved ? (
                <>
                  <Check size={16} /> Profile Saved
                </>
              ) : (
                "Save My Profile"
              )}
            </Button>

            {/* Club Profile link */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card-alt px-3 py-2.5">
              {clubAuth ? (
                <>
                  <div className="flex min-w-0 items-center gap-2">
                    <AvatarBadge
                      color={clubAuth.profile.avatarColor}
                      icon={clubAuth.profile.avatarIcon}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">
                        @{clubAuth.profile.handle}
                      </div>
                      <div className="text-[11px] font-semibold text-sage">
                        {selfParticipant?.clubProfileId ? "Linked to this seat" : "Club profile signed in"}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setControlsOpen(false);
                      setClubModalOpen(true);
                    }}
                  >
                    Manage
                  </Button>
                </>
              ) : (
                <>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink">Link a Club Profile</div>
                    <div className="text-[11px] font-medium text-stone">
                      Track wins and crowns across game nights.
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setControlsOpen(false);
                      setClubModalOpen(true);
                    }}
                  >
                    Sign in
                  </Button>
                </>
              )}
            </div>
          </section>

          {/* Room settings (GM) */}
          {isGm ? (
            <section className="space-y-3 border-t border-line pt-5">
              <div className="text-xs font-bold uppercase tracking-wider text-stone">
                Room Settings
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="room-edit-name"
                  className="text-[11px] font-bold uppercase tracking-wider text-stone"
                >
                  Room Name
                </label>
                <input
                  id="room-edit-name"
                  value={roomNameDraft}
                  onChange={(event) => setRoomNameDraft(event.target.value)}
                  maxLength={60}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone">
                  Session Scoring
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setScoringDraft("placement")}
                    className={`rounded-2xl border-2 px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                      scoringDraft === "placement"
                        ? "border-terracotta bg-terracotta-soft text-ink"
                        : "border-line bg-card text-stone hover:border-line-strong"
                    }`}
                  >
                    Fair Placement Points
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoringDraft("raw")}
                    className={`rounded-2xl border-2 px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                      scoringDraft === "raw"
                        ? "border-terracotta bg-terracotta-soft text-ink"
                        : "border-line bg-card text-stone hover:border-line-strong"
                    }`}
                  >
                    Raw Game Points
                  </button>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="md"
                fullWidth
                disabled={roomNameDraft.trim().length === 0}
                onClick={() => {
                  const trimmed = roomNameDraft.trim();
                  if (!trimmed) return;
                  send({
                    type: "room:update_settings",
                    name: trimmed,
                    sessionScoringMode: scoringDraft,
                  });
                }}
              >
                Save Room Settings
              </Button>
            </section>
          ) : null}

          {/* End game / leave */}
          <section className="space-y-2 border-t border-line pt-5">
            {isGm && room.status === "in_game" ? (
              gameFinished ? (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  onClick={() => {
                    send({ type: "room:end_game", returnToLobby: true });
                    setControlsOpen(false);
                  }}
                >
                  End Game / Back to Lobby
                </Button>
              ) : activeGameHasScores ? (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  onClick={() => {
                    setControlsOpen(false);
                    setEndGameSheetOpen(true);
                  }}
                >
                  End Game / Back to Lobby
                </Button>
              ) : endGameArmed ? (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  data-armed-confirm="end-game"
                  onClick={() => {
                    send({ type: "room:end_game", returnToLobby: true });
                    setEndGameArmed(false);
                    setControlsOpen(false);
                  }}
                >
                  Tap again to end game
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  onClick={() => setEndGameArmed(true)}
                >
                  End Game / Back to Lobby
                </Button>
              )
            ) : null}
            {isGm ? (
              closeRoomArmed ? (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  data-armed-confirm="close-room"
                  onClick={() => {
                    send({ type: "room:close_room" });
                    setCloseRoomArmed(false);
                    setControlsOpen(false);
                  }}
                >
                  <Power size={16} /> Tap Again to Close Room for Everyone
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  fullWidth
                  onClick={() => setCloseRoomArmed(true)}
                >
                  <Power size={16} /> Close Room for Everyone
                </Button>
              )
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              onClick={handleGoHomeKeepSeat}
            >
              <ArrowLeft size={16} /> Back to Home (Keep My Seat)
            </Button>
            {forgetSeatArmed ? (
              <Button
                type="button"
                variant="danger"
                size="md"
                fullWidth
                onClick={() => {
                  clearRoomSession(code);
                  leaveRoomTo("/");
                }}
              >
                <LogOut size={16} /> Tap Again to Forget Seat &amp; Leave
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="md"
                fullWidth
                onClick={() => setForgetSeatArmed(true)}
              >
                <LogOut size={16} /> Forget Seat &amp; Leave Room
              </Button>
            )}
          </section>
        </div>
      </SheetModal>

      {/* ---------------------- In-game back navigation sheet --------------------- */}
      <SheetModal
        open={backSheetOpen}
        onClose={() => setBackSheetOpen(false)}
        title={isGm ? "Go Back to Lobby?" : "Leave Active Game?"}
        subtitle={
          isGm
            ? "Your game settings and GM crown stay saved when you return to the lobby."
            : "Your seat stays saved if you pop out to Home — you can rejoin anytime."
        }
      >
        <div className="space-y-2.5">
          {isGm && inGame ? (
            activeGameHasScores ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  data-end-game-action="commit"
                  onClick={() => {
                    send({ type: "room:end_game", returnToLobby: true, commitScores: true });
                    setBackSheetOpen(false);
                  }}
                >
                  <Trophy size={17} /> Save Scores &amp; Return to Lobby
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  data-end-game-action="discard"
                  onClick={() => {
                    send({ type: "room:end_game", returnToLobby: true, commitScores: false });
                    setBackSheetOpen(false);
                  }}
                >
                  <ArrowLeft size={16} /> Discard Game &amp; Return to Lobby
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => {
                  send({ type: "room:end_game", returnToLobby: true });
                  setBackSheetOpen(false);
                }}
              >
                <ArrowLeft size={17} /> Return Everyone to Lobby
              </Button>
            )
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            onClick={handleGoHomeKeepSeat}
          >
            Back to Home (Keep My Seat)
          </Button>
          {isGm ? (
            closeRoomArmed ? (
              <Button
                type="button"
                variant="danger"
                size="md"
                fullWidth
                data-armed-confirm="close-room"
                onClick={() => {
                  send({ type: "room:close_room" });
                  setCloseRoomArmed(false);
                  setBackSheetOpen(false);
                }}
              >
                <Power size={16} /> Tap Again to Close Room for Everyone
              </Button>
            ) : (
              <Button
                type="button"
                variant="danger"
                size="md"
                fullWidth
                onClick={() => setCloseRoomArmed(true)}
              >
                <Power size={16} /> Close Room for Everyone
              </Button>
            )
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="md"
            fullWidth
            onClick={() => setBackSheetOpen(false)}
          >
            Keep Playing
          </Button>
        </div>
      </SheetModal>

      {/* -------------------- Mid-game Save / Discard sheet ------------------- */}
      <SheetModal
        open={endGameSheetOpen && isGm && inGame && !gameFinished && activeGame !== null}
        onClose={() => setEndGameSheetOpen(false)}
        title={`End ${activeGame?.manifest.name ?? "Game"} Early?`}
        subtitle="Players already have points on the board. Choose whether to count them toward Tonight's Session."
        footer={
          <div className="space-y-2">
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              data-end-game-action="commit"
              onClick={() => {
                send({ type: "room:end_game", returnToLobby: true, commitScores: true });
                setEndGameSheetOpen(false);
              }}
              className="min-h-12"
            >
              <Trophy size={17} /> Save Scores &amp; Return to Lobby
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              data-end-game-action="discard"
              onClick={() => {
                send({ type: "room:end_game", returnToLobby: true, commitScores: false });
                setEndGameSheetOpen(false);
              }}
              className="min-h-11"
            >
              <ArrowLeft size={16} /> Discard Game &amp; Return to Lobby
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              fullWidth
              onClick={() => setEndGameSheetOpen(false)}
              className="min-h-10"
            >
              Keep Playing
            </Button>
          </div>
        }
      >
        <div className="space-y-2.5">
          {npatInReview ? (
            <div className="rounded-2xl border border-sage/30 bg-sage-soft/60 px-3.5 py-2.5 text-xs font-semibold leading-snug text-sage">
              Saving will also score the current Review round before updating Tonight&apos;s Session.
            </div>
          ) : null}
          {activeLeaderboardTop.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-stone">
                Current Standings
              </p>
              <ul className="space-y-1.5">
                {activeLeaderboardTop.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-card-alt/60 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-black tabular-nums ${
                          entry.rank === 1
                            ? "g-gold-badge"
                            : "bg-card text-stone"
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <span className="truncate text-sm font-bold text-ink">
                        {entry.label}
                      </span>
                    </div>
                    <span className="font-display shrink-0 text-sm font-black tabular-nums text-ink">
                      {entry.score}{" "}
                      <span className="text-[10px] font-bold uppercase text-stone">
                        {activeGame?.leaderboard?.unit ?? "pts"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </SheetModal>

      {/* ---------------------------- Rules sheet ----------------------------- */}
      <SheetModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title="How to Play"
        subtitle={inGame && activeGame ? activeGame.manifest.name : selectedManifest?.name}
      >
        {(() => {
          const lobbyCopy = selectedCopy;
          const rules = inGame ? activeGameRules : lobbyCopy?.rules ?? [];
          const description = inGame && activeGameCopy
            ? activeGameCopy.description
            : lobbyCopy?.description;
          return (
            <div className="space-y-4">
              {description ? (
                <p className="text-sm font-medium leading-relaxed text-stone">
                  {description}
                </p>
              ) : null}
              {rules.length > 0 ? (
                <ol className="space-y-2">
                  {rules.map((rule, idx) => (
                    <li
                      key={idx}
                      className="flex gap-2.5 rounded-2xl border border-line bg-card px-3 py-2.5 text-sm font-medium leading-snug text-ink"
                    >
                      <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-terracotta-soft text-xs font-black text-terracotta">
                        {idx + 1}
                      </span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm font-medium text-stone">
                  The Game Master will walk everyone through the rules.
                </p>
              )}
            </div>
          );
        })()}
      </SheetModal>

      {/* ---------------------------- Pack Workshop --------------------------- */}
      {packWorkshopOpen ? (
        <Suspense fallback={null}>
          <PackWorkshopModal
            key={packWorkshopGameId ?? "all"}
            open={packWorkshopOpen}
            onClose={() => setPackWorkshopOpen(false)}
            initialGameId={packWorkshopGameId}
            clubToken={clubAuth?.token ?? null}
            onPacksChanged={reloadPacks}
          />
        </Suspense>
      ) : null}

      {/* --------------------------- Club Profile ----------------------------- */}
      <ClubProfileModal
        open={clubModalOpen}
        onClose={() => setClubModalOpen(false)}
        auth={clubAuth}
        onAuthChange={handleAuthChange}
        onLinkToRoom={handleLinkToRoom}
        isLinkedInRoom={Boolean(selfParticipant?.clubProfileId)}
      />

      {/* ---------------------------- Leaderboard ----------------------------- */}
      <LeaderboardSheet
        key={`${leaderboardTab}-${leaderboardOpen ? "open" : "closed"}`}
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        defaultTab={leaderboardTab}
        activeGameLeaderboard={activeGame?.leaderboard ?? null}
        activeGameName={activeGame?.manifest.name ?? null}
        sessionLeaderboard={sessionLeaderboard}
        sessionTeamLeaderboard={snapshot.sessionTeamLeaderboard}
        sessionScoringMode={room.sessionScoringMode}
        currentParticipantId={selfParticipantId}
        currentClubProfileId={clubAuth?.profile.id ?? null}
      />

      {/* Live crowd reactions floating on this phone */}
      <ReactionStageOverlay reactions={reactions} mode="phone" />

      {/* Synchronized game-night wheel */}
      <GameWheelModal
        open={wheelOpen || Boolean(activeWheelSpin)}
        spin={activeWheelSpin}
        manifests={GAME_MANIFESTS}
        isGm={isGm}
        competingCount={wheelCompetingCount}
        onSpin={(gameIds) => send({ type: "room:spin_wheel", gameIds })}
        onPlayWinner={() => {
          setWheelOpen(false);
          dismissWheelSpin();
          if (isGm) openGameSetup();
        }}
        onClose={() => {
          setWheelOpen(false);
          dismissWheelSpin();
        }}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
