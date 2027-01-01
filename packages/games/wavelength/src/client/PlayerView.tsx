import type { ViewerSelf } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import type { GameViewProps } from "@raucous/game-sdk";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FastForward,
  Gauge,
  Lock,
  Megaphone,
  Radio,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Target,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import type {
  WavelengthAction,
  WavelengthBetSide,
  WavelengthGuessDraftView,
  WavelengthRoundResult,
  WavelengthTier,
  WavelengthView,
  WavelengthViewerRole,
} from "../shared/index.js";
import {
  wavelengthActionLatchKey,
  wavelengthActiveTeamChipLabel,
  wavelengthCanFireLatch,
  wavelengthRoleLabel,
  wavelengthSideLabel,
} from "../shared/index.js";
import { DialSvg } from "./DialSvg.js";
import type { DialSvgPin } from "./DialSvg.js";
import {
  AvatarBadge,
  CategoryChip,
  ConfirmButton,
  CountdownPill,
  StandingsBoard,
  TIER_META,
  TierBadge,
  WavelengthStyles,
  useWavelengthTimer,
} from "./primitives.js";
import { FONT_DISPLAY, PALETTE, teamChipInk } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Local scaffolding                                                          */
/* -------------------------------------------------------------------------- */

function Scope({ children }: { children: ReactNode }) {
  return (
    <div
      className="wl-scope"
      style={{
        background: PALETTE.cream,
        borderRadius: 24,
        padding: 8,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minHeight: 320,
      }}
    >
      <WavelengthStyles />
      {children}
    </div>
  );
}

function PlayerCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className="wl-card"
      style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8, ...style }}
    >
      {children}
    </div>
  );
}

const ROLE_META: Record<
  WavelengthViewerRole,
  { label: string; icon: typeof Eye; bg: string; fg: string; border: string }
> = {
  psychic: {
    label: "Psychic",
    icon: Eye,
    bg: PALETTE.ochreSoft,
    fg: PALETTE.rust,
    border: PALETTE.ochreBorder,
  },
  guesser: {
    label: "Guesser",
    icon: Gauge,
    bg: PALETTE.sageSoft,
    fg: PALETTE.sage,
    border: PALETTE.sageBorder,
  },
  opponent: {
    label: "Rival",
    icon: Target,
    bg: PALETTE.cobaltSoft,
    fg: PALETTE.cobalt,
    border: PALETTE.cobaltBorder,
  },
  moderator: {
    label: "Host",
    icon: ShieldAlert,
    bg: PALETTE.cobaltSoft,
    fg: PALETTE.cobalt,
    border: PALETTE.cobaltBorder,
  },
  stage: {
    label: "Stage",
    icon: Sparkles,
    bg: PALETTE.cardAlt,
    fg: PALETTE.muted,
    border: PALETTE.borderStrong,
  },
  spectator: {
    label: "Spectator",
    icon: Users,
    bg: PALETTE.cardAlt,
    fg: PALETTE.muted,
    border: PALETTE.borderStrong,
  },
};

function RoleChip({
  role,
  fallbackGuess = false,
}: {
  role: WavelengthViewerRole;
  fallbackGuess?: boolean;
}) {
  const meta = ROLE_META[role];
  const IconComp = meta.icon;
  const label = wavelengthRoleLabel(role, fallbackGuess);
  return (
    <span
      className="wl-chip"
      style={{
        background: meta.bg,
        color: meta.fg,
        border: `1px solid ${meta.border}`,
        fontSize: 11,
        padding: "4px 10px",
      }}
    >
      <IconComp size={13} /> {label}
    </span>
  );
}

function TopProgress({ view }: { view: WavelengthView }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        fontSize: 12,
        fontWeight: 700,
        color: PALETTE.muted,
        padding: "0 2px",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        <Radio size={14} style={{ flexShrink: 0 }} />
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          Round {view.roundNumber}/{view.totalRounds}
          {view.mode === "teams" && view.activeTeamName ? ` · ${view.activeTeamName}` : ""}
        </span>
      </span>
      <RoleChip role={view.viewerRole} fallbackGuess={view.fallbackGuess} />
    </div>
  );
}

function TeamStrip({ view }: { view: WavelengthView }) {
  if (view.teams.length === 0) return null;
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
      {view.teams.map((team) => {
        const active = team.id === view.activeTeamId;
        const mine = team.id === view.myTeamId;
        return (
          <div
            key={team.id}
            style={{
              flex: "1 1 0",
              minWidth: 104,
              background: PALETTE.card,
              border: `1px solid ${active ? team.hex : PALETTE.border}`,
              borderTop: `3px solid ${team.hex}`,
              borderRadius: 12,
              padding: "5px 8px",
              display: "flex",
              flexDirection: "column",
              gap: 1,
            }}
          >
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: PALETTE.muted,
                minWidth: 0,
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                lineHeight: 1.18,
                display: "-webkit-box",
                WebkitLineClamp: 1,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {team.name}
              {mine ? " · YOU" : ""}
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                minWidth: 0,
              }}
            >
              <span
                className="wl-tabular"
                style={{
                  fontSize: 18,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "baseline",
                  gap: 5,
                  minWidth: 0,
                }}
              >
                {team.score}
                <span style={{ fontSize: 10, fontWeight: 700, color: PALETTE.muted }}>pts</span>
                {team.lastRoundDelta !== 0 ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: team.lastRoundDelta > 0 ? PALETTE.sage : PALETTE.terracotta,
                    }}
                  >
                    {team.lastRoundDelta > 0 ? `+${team.lastRoundDelta}` : team.lastRoundDelta}
                  </span>
                ) : null}
              </span>
              {active ? (
                <span
                  className="wl-chip"
                  style={{
                    flexShrink: 0,
                    fontSize: 9.5,
                    fontWeight: 900,
                    letterSpacing: "0.05em",
                    padding: "1px 6px",
                    background: team.hex,
                    color: teamChipInk(team.hex),
                    border: `1px solid ${team.hex}`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {wavelengthActiveTeamChipLabel(view.fallbackGuess)}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ClueMarquee({ clue }: { clue: string | null }) {
  if (!clue) return null;
  return (
    <div
      className="wl-pop"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        background: PALETTE.ochreSoft,
        border: `1.5px solid ${PALETTE.ochreBorder}`,
        borderRadius: 14,
        padding: "5px 9px",
      }}
    >
      <Megaphone size={14} color={PALETTE.rust} style={{ flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 9,
            fontWeight: 900,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          Psychic&apos;s Clue
        </div>
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: "clamp(13px, 3.6vw, 18px)",
            fontWeight: 900,
            lineHeight: 1.08,
            color: PALETTE.espresso,
            wordBreak: "break-word",
            overflowWrap: "anywhere",
          }}
        >
          “{clue}”
        </div>
      </div>
    </div>
  );
}

function LockStatusList({
  guessers,
  compact = false,
}: {
  guessers: WavelengthGuessDraftView[];
  compact?: boolean;
}) {
  if (guessers.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {guessers.map((g) => (
        <span
          key={g.participantId}
          className="wl-chip"
          style={{
            background: g.locked ? PALETTE.sageSoft : PALETTE.cardAlt,
            color: g.locked ? PALETTE.sage : PALETTE.muted,
            border: `1px solid ${g.locked ? PALETTE.sageBorder : PALETTE.border}`,
            padding: compact ? "3px 9px 3px 4px" : "4px 10px 4px 5px",
            gap: 6,
          }}
        >
          <AvatarBadge color={g.avatarColor} icon={g.avatarIcon} size={compact ? 20 : 22} />
          {g.nickname}
          {g.locked ? <Lock size={12} /> : <Clock size={12} />}
        </span>
      ))}
    </div>
  );
}

function phaseDuration(view: WavelengthView): number {
  if (view.phase === "clue") return view.config.clueTimeSec;
  if (view.phase === "guess") return view.config.guessTimeSec;
  if (view.phase === "bet") return view.config.betTimeSec;
  return 0;
}

/* -------------------------------------------------------------------------- */
/* Dial helpers                                                               */
/* -------------------------------------------------------------------------- */

function pinsFromResult(result: WavelengthRoundResult | null): DialSvgPin[] {
  if (!result) return [];
  return result.guesses.map((g) => ({
    id: g.participantId,
    position: g.position,
    color: getAvatarColor(g.avatarColor).hex,
    label: g.nickname,
  }));
}

function resultAccent(view: WavelengthView): string {
  if (view.mode === "teams") {
    return view.roundResult?.activeTeamColor ?? view.activeTeamColor ?? PALETTE.accent;
  }
  return PALETTE.accent;
}

/* -------------------------------------------------------------------------- */
/* Clue phase                                                                 */
/* -------------------------------------------------------------------------- */

function PsychicCluePanel({
  view,
  dispatch,
  timer,
}: {
  view: WavelengthView;
  dispatch: (action: WavelengthAction) => void;
  timer: { remainingMs: number; totalMs: number };
}) {
  const [clue, setClue] = useState("");
  const [pendingClueKey, setPendingClueKey] = useState<string | null>(null);
  const clueLatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spectrum = view.spectrum;
  const clueLatchKey = wavelengthActionLatchKey(
    view.phase,
    view.roundNumber,
    view.activePsychic?.id ?? null,
  );

  useEffect(() => {
    setClue("");
  }, [view.roundNumber]);

  useEffect(() => {
    setPendingClueKey(null);
  }, [view.phase, view.roundNumber, view.activePsychic?.id]);

  useEffect(() => {
    return () => {
      if (clueLatchTimerRef.current !== null) clearTimeout(clueLatchTimerRef.current);
    };
  }, []);

  if (!spectrum) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          No spectrum available — ask the host to check the packs.
        </div>
      </PlayerCard>
    );
  }

  const trimmed = clue.trim();
  const target = view.targetPos;
  const cluePending = !wavelengthCanFireLatch(pendingClueKey, clueLatchKey);
  const broadcastClue = () => {
    if (!view.canSubmitClue || trimmed.length === 0 || cluePending) return;
    if (!wavelengthCanFireLatch(pendingClueKey, clueLatchKey)) return;
    setPendingClueKey(clueLatchKey);
    dispatch({ type: "submit_clue", clue: trimmed });
    if (clueLatchTimerRef.current !== null) clearTimeout(clueLatchTimerRef.current);
    clueLatchTimerRef.current = setTimeout(() => setPendingClueKey(null), 1200);
  };

  return (
    <>
      <PlayerCard
        style={{
          borderTop: `6px solid ${PALETTE.ochre}`,
          gap: 8,
          padding: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span
            className="wl-chip"
            style={{
              background: PALETTE.ochreSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.ochreBorder}`,
              letterSpacing: "0.08em",
            }}
          >
            <Eye size={13} /> YOU ARE THE PSYCHIC
          </span>
          <CategoryChip label={spectrum.category} compact />
        </div>

        <CountdownPill
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          label="Clue timer"
          accent={PALETTE.ochre}
          size={30}
        />

        <div
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: PALETTE.muted,
            textAlign: "center",
          }}
        >
          Secret target:{" "}
          <strong className="wl-tabular" style={{ color: PALETTE.rust, fontSize: 16 }}>
            {target !== null ? Math.round(target) : "?"}
          </strong>{" "}
          on the dial. Give <strong>one clue</strong> that lands your room right on it — no numbers!
        </div>

        <div style={{ width: "100%", maxWidth: 230, margin: "0 auto" }}>
          <DialSvg
            position={target}
            targetPos={target}
            showTarget
            leftLabel={spectrum.leftLabel}
            rightLabel={spectrum.rightLabel}
            category={spectrum.category}
            accentColor={PALETTE.accent}
            ariaLabel="Secret target dial preview"
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label
            htmlFor="wl-clue-input"
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Your One Clue
          </label>
          <input
            id="wl-clue-input"
            className="wl-input"
            maxLength={100}
            value={clue}
            placeholder="e.g. “Sunday morning after payday”"
            autoComplete="off"
            enterKeyHint="send"
            onChange={(e) => setClue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                broadcastClue();
              }
            }}
            style={{ fontSize: 16, padding: "10px 12px" }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 11,
              fontWeight: 700,
              color: PALETTE.muted,
            }}
          >
            <span>Keep it short, vivid and mysterious.</span>
            <span className="wl-tabular">{clue.length}/100</span>
          </div>
          <button
            type="button"
            className="wl-btn wl-btn-primary"
            disabled={!view.canSubmitClue || trimmed.length === 0 || cluePending}
            onClick={broadcastClue}
            style={{ width: "100%", padding: "12px 14px", fontSize: 15 }}
          >
            <Megaphone size={17} /> Broadcast Clue
          </button>
        </div>
      </PlayerCard>
    </>
  );
}

function WaitingForCluePanel({
  view,
  timer,
}: {
  view: WavelengthView;
  timer: { remainingMs: number; totalMs: number };
}) {
  const spectrum = view.spectrum;
  return (
    <PlayerCard style={{ borderTop: `6px solid ${PALETTE.accent}`, gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <span
          className="wl-chip"
          style={{
            background: PALETTE.terracottaSoft,
            color: PALETTE.rust,
            border: `1px solid ${PALETTE.terracottaBorder}`,
          }}
        >
          <Radio size={13} /> TUNING IN…
        </span>
        {spectrum ? <CategoryChip label={spectrum.category} /> : null}
      </div>

      <CountdownPill
        remainingMs={timer.remainingMs}
        totalMs={timer.totalMs}
        label="Clue timer"
        size={32}
      />

      {spectrum ? (
        <div style={{ width: "100%", maxWidth: 230, margin: "0 auto" }}>
          <DialSvg
            position={null}
            leftLabel={spectrum.leftLabel}
            rightLabel={spectrum.rightLabel}
            category={spectrum.category}
            ariaLabel="Spectrum dial waiting for the clue"
          />
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          textAlign: "center",
          padding: "8px 12px",
        }}
      >
        <div
          className="wl-bob"
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            background: PALETTE.terracottaSoft,
            border: `2px solid ${PALETTE.terracottaBorder}`,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: PALETTE.accent,
          }}
        >
          <Radio size={22} />
        </div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 900, maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere", wordBreak: "break-word", textAlign: "center" }}>
          {view.activePsychic ? `${view.activePsychic.nickname} is the Psychic` : "Waiting for the Psychic"}
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: PALETTE.muted }}>
          They see the secret target and are crafting one clue. Get your dial finger ready!
        </div>
      </div>
    </PlayerCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Guess phase                                                                */
/* -------------------------------------------------------------------------- */

function GuessPanel({
  view,
  dispatch,
  timer,
}: {
  view: WavelengthView;
  dispatch: (action: WavelengthAction) => void;
  timer: { remainingMs: number; totalMs: number };
}) {
  const spectrum = view.spectrum;
  const isTeamShared = view.mode === "teams" && !view.fallbackGuess;
  const serverShared = view.teamGuessPosition;
  const initial =
    view.myGuessPosition ?? (isTeamShared ? (serverShared ?? 50) : 50);
  const [draftPos, setDraftPos] = useState<number>(initial);
  const [pendingLockKey, setPendingLockKey] = useState<string | null>(null);
  const pendingRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const lockLatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockLatchKey = wavelengthActionLatchKey(
    view.phase,
    view.roundNumber,
    view.activePsychic?.id ?? null,
  );

  useEffect(() => {
    // Reset when round changes or phase reopens.
    setDraftPos(initial);
    setPendingLockKey(null);
    pendingRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.roundNumber, view.phase, view.activePsychic?.id]);

  const serverPos = isTeamShared ? serverShared : view.myGuessPosition;
  useEffect(() => {
    if (serverPos === null) return;
    if (pendingRef.current !== null) {
      if (Math.abs(serverPos - pendingRef.current) < 0.2) {
        pendingRef.current = null;
      } else {
        return;
      }
    }
    setDraftPos(serverPos);
  }, [serverPos]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (lockLatchTimerRef.current !== null) clearTimeout(lockLatchTimerRef.current);
    };
  }, []);

  const canAct = view.canSetGuess && !view.myGuessLocked;
  const lockPending = !wavelengthCanFireLatch(pendingLockKey, lockLatchKey);

  const handleMove = (next: number) => {
    setDraftPos(next);
    if (!canAct) return;
    pendingRef.current = next;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      dispatch({ type: "set_guess", position: next });
    }, 140);
  };

  const handleLock = () => {
    if (!canAct || lockPending) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    pendingRef.current = draftPos;
    setPendingLockKey(lockLatchKey);
    dispatch({ type: "set_guess", position: draftPos, locked: true });
    if (lockLatchTimerRef.current !== null) clearTimeout(lockLatchTimerRef.current);
    lockLatchTimerRef.current = setTimeout(() => setPendingLockKey(null), 1200);
  };

  const waitingForOthers = !view.canSetGuess;
  const showOpponentShared =
    waitingForOthers && isTeamShared && view.teamGuessPosition !== null;
  const psychicTarget =
    view.isPsychic && view.targetPos !== null ? view.targetPos : null;

  if (!spectrum) return null;

  return (
    <>
      <ClueMarquee clue={view.clue} />

      <PlayerCard style={{ borderTop: `6px solid ${PALETTE.accent}`, gap: 8, padding: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span
            className="wl-chip"
            style={{
              background: PALETTE.sageSoft,
              color: PALETTE.sage,
              border: `1px solid ${PALETTE.sageBorder}`,
            }}
          >
            <Gauge size={13} />{" "}
            {isTeamShared
              ? view.isMyTeamActive
                ? "TEAM NEEDLE"
                : "RIVALS ARE GUESSING"
              : view.myGuessLocked
                ? "NEEDLE LOCKED"
                : "SLIDE YOUR NEEDLE"}
          </span>
          <span
            className="wl-tabular wl-chip"
            style={{
              background: PALETTE.cardAlt,
              color: PALETTE.muted,
              border: `1px solid ${PALETTE.border}`,
            }}
          >
            {view.guessesLockedCount}/{view.guessersTotal} locked
          </span>
        </div>

        <CountdownPill
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          label="Guess timer"
          accent={PALETTE.sage}
          size={30}
        />

        {canAct ? (
          <>
            <div style={{ width: "100%", maxWidth: 250, margin: "0 auto" }}>
              <DialSvg
                position={draftPos}
                onPositionChange={handleMove}
                interactive
                disabled={!canAct}
                leftLabel={spectrum.leftLabel}
                rightLabel={spectrum.rightLabel}
                category={spectrum.category}
                accentColor={PALETTE.accent}
                ariaLabel={
                  isTeamShared ? "Team needle position" : "Your needle position"
                }
              />
            </div>
            <button
              type="button"
              className="wl-btn wl-btn-sage"
              onClick={handleLock}
              disabled={lockPending}
              style={{ width: "100%", padding: "12px 14px", fontSize: 15 }}
            >
              <Lock size={17} /> {isTeamShared ? "Lock In Team Needle" : "Lock In Needle"}
            </button>
          </>
        ) : view.myGuessLocked && !isTeamShared ? (
          <>
            <div style={{ width: "100%", maxWidth: 230, margin: "0 auto" }}>
              <DialSvg
                position={view.myGuessPosition ?? draftPos}
                leftLabel={spectrum.leftLabel}
                rightLabel={spectrum.rightLabel}
                category={spectrum.category}
                accentColor={PALETTE.sage}
                ariaLabel="Your locked needle"
              />
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontSize: 14,
                fontWeight: 800,
                color: PALETTE.sage,
                background: PALETTE.sageSoft,
                border: `1px solid ${PALETTE.sageBorder}`,
                borderRadius: 14,
                padding: "12px 14px",
              }}
            >
              <CheckCircle2 size={17} /> Needle locked — waiting for the room!
            </div>
          </>
        ) : isTeamShared && !view.isMyTeamActive ? (
          <div
            className="wl-pop"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              textAlign: "center",
              background: PALETTE.terracottaSoft,
              border: `1.5px solid ${PALETTE.terracottaBorder}`,
              borderRadius: 16,
              padding: "18px 16px",
            }}
          >
            <span
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                background: PALETTE.card,
                color: PALETTE.accent,
                border: `1.5px solid ${PALETTE.terracottaBorder}`,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <EyeOff size={24} />
            </span>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 19, fontWeight: 900, lineHeight: 1.15 }}>
              Rivals are dialing in their needle…
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.espresso, lineHeight: 1.35 }}>
              Get ready to bet Left or Right!
            </div>
          </div>
        ) : (
          <>
            <div style={{ width: "100%", maxWidth: 230, margin: "0 auto" }}>
              {showOpponentShared ? (
                <DialSvg
                  position={view.teamGuessPosition ?? 50}
                  targetPos={psychicTarget}
                  showTarget={psychicTarget !== null}
                  leftLabel={spectrum.leftLabel}
                  rightLabel={spectrum.rightLabel}
                  category={spectrum.category}
                  accentColor={view.activeTeamColor ?? PALETTE.cobalt}
                  ariaLabel={
                    psychicTarget !== null
                      ? "Secret target dial while others guess"
                      : "Opponent team needle"
                  }
                />
              ) : (
                <DialSvg
                  position={null}
                  targetPos={psychicTarget}
                  showTarget={psychicTarget !== null}
                  leftLabel={spectrum.leftLabel}
                  rightLabel={spectrum.rightLabel}
                  category={spectrum.category}
                  ariaLabel={
                    psychicTarget !== null
                      ? "Secret target dial while others guess"
                      : "Spectrum dial while others guess"
                  }
                />
              )}
            </div>
            {psychicTarget !== null ? (
              <span
                className="wl-chip wl-tabular"
                style={{
                  alignSelf: "center",
                  background: PALETTE.ochreSoft,
                  color: PALETTE.rust,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                  fontWeight: 800,
                }}
              >
                <Eye size={13} /> Secret target: {Math.round(psychicTarget)}
              </span>
            ) : null}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 700,
                color: PALETTE.muted,
                background: PALETTE.cardAlt,
                border: `1px solid ${PALETTE.border}`,
                borderRadius: 14,
                padding: "10px 12px",
              }}
            >
              {view.isPsychic ? <EyeOff size={16} /> : <Clock size={16} />}
              <span>
                {view.isPsychic
                  ? "Your clue is out there — watch the needles lock in!"
                  : isTeamShared
                    ? `${view.activeTeamName ?? "The active team"} is tuning its shared needle…`
                    : "Waiting for the other players to lock their needles…"}
              </span>
            </div>
          </>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Lock-in Status
          </div>
          <LockStatusList guessers={view.guessers} />
        </div>
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Bet phase                                                                  */
/* -------------------------------------------------------------------------- */

function BetPanel({
  view,
  dispatch,
  timer,
}: {
  view: WavelengthView;
  dispatch: (action: WavelengthAction) => void;
  timer: { remainingMs: number; totalMs: number };
}) {
  const spectrum = view.spectrum;
  const needle = view.teamGuessPosition ?? 50;
  const canBet = view.canSubmitBet;
  const myBet = view.myTeamBet;
  const psychicTarget =
    view.isPsychic && view.targetPos !== null ? view.targetPos : null;

  const betButton = (side: WavelengthBetSide) => {
    const selected = myBet === side;
    const Icon = side === "left" ? ArrowLeft : ArrowRight;
    return (
      <button
        key={side}
        type="button"
        className={`wl-btn ${selected ? "wl-btn-primary" : "wl-btn-ghost"}`}
        disabled={!canBet}
        aria-pressed={selected}
        onClick={() => dispatch({ type: "submit_bet", side })}
        style={{
          flex: "1 1 0",
          minHeight: 80,
          flexDirection: "column",
          gap: 2,
          fontSize: 17,
          borderRadius: 16,
          border: `2px solid ${selected ? PALETTE.accent : PALETTE.borderStrong}`,
        }}
      >
        <Icon size={22} />
        <span style={{ fontWeight: 900, letterSpacing: "0.04em" }}>
          {wavelengthSideLabel(side).toUpperCase()}
        </span>
        <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>
          {side === "left" ? "Target is left of needle" : "Target is right of needle"}
        </span>
      </button>
    );
  };

  return (
    <>
      <ClueMarquee clue={view.clue} />

      <PlayerCard style={{ borderTop: `6px solid ${PALETTE.cobalt}`, gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span
            className="wl-chip"
            style={{
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              border: `1px solid ${PALETTE.cobaltBorder}`,
            }}
          >
            <Target size={13} /> STEAL BET
          </span>
          <CategoryChip label={spectrum?.category ?? "Spectrum"} compact />
        </div>

        <CountdownPill
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          label="Bet timer"
          accent={PALETTE.cobalt}
          size={30}
        />

        {spectrum ? (
          <div style={{ width: "100%", maxWidth: 160, margin: "0 auto" }}>
            <DialSvg
              position={needle}
              targetPos={psychicTarget}
              showTarget={psychicTarget !== null}
              leftLabel={spectrum.leftLabel}
              rightLabel={spectrum.rightLabel}
              category={spectrum.category}
              accentColor={view.activeTeamColor ?? PALETTE.cobalt}
              ariaLabel={
                psychicTarget !== null
                  ? "Secret target dial while others guess"
                  : "Locked team needle"
              }
            />
          </div>
        ) : null}

        {psychicTarget !== null ? (
          <span
            className="wl-chip wl-tabular"
            style={{
              alignSelf: "center",
              background: PALETTE.ochreSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.ochreBorder}`,
              fontWeight: 800,
            }}
          >
            <Eye size={13} /> Secret target: {Math.round(psychicTarget)}
          </span>
        ) : null}

        <div
          className="wl-tabular"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            fontSize: 12.5,
            fontWeight: 800,
            color: PALETTE.espresso,
            background: PALETTE.cardAlt,
            border: `1px solid ${PALETTE.border}`,
            borderRadius: 12,
            padding: "5px 8px",
            textAlign: "center",
          }}
        >
          <Lock size={14} color={view.activeTeamColor ?? PALETTE.cobalt} />
          {view.activeTeamName ?? "Active team"} locked their needle at{" "}
          <strong>{Math.round(needle)}</strong>
        </div>

        {canBet ? (
          <>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 700,
                color: PALETTE.muted,
                textAlign: "center",
                lineHeight: 1.25,
              }}
            >
              Target <strong>LEFT</strong> or <strong>RIGHT</strong> of the needle? Call it for{" "}
              <strong>+1 Steal Bonus</strong> — unless Bullseye!
            </div>
            <div style={{ display: "flex", gap: 8 }}>{betButton("left")}{betButton("right")}</div>
            {myBet ? (
              <div
                style={{
                  textAlign: "center",
                  fontSize: 12,
                  fontWeight: 800,
                  color: PALETTE.cobalt,
                }}
              >
                {view.myTeamName ?? "Your team"} called {wavelengthSideLabel(myBet)}.
              </div>
            ) : null}
          </>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              justifyContent: "center",
              fontSize: 14,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "12px 14px",
              textAlign: "center",
            }}
          >
            <Clock size={16} />
            {view.isMyTeamActive
              ? "Hold tight — rival squads are betting Left or Right against your needle."
              : "Waiting for the rival squads to place their steal bets…"}
          </div>
        )}

        {view.opposingBetStatus.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {view.opposingBetStatus.map((team) => (
              <span
                key={team.teamId}
                className="wl-chip"
                style={{
                  background: team.hasBet ? PALETTE.cobaltSoft : PALETTE.cardAlt,
                  color: team.hasBet ? PALETTE.cobalt : PALETTE.muted,
                  border: `1px solid ${team.hasBet ? PALETTE.cobaltBorder : PALETTE.border}`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: team.teamColor,
                  }}
                />
                {team.teamName} {team.hasBet ? "bet placed" : "thinking…"}
              </span>
            ))}
          </div>
        ) : null}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Sitting out after moderating this round                                    */
/* -------------------------------------------------------------------------- */

function SatOutPanel({
  view,
  timer,
}: {
  view: WavelengthView;
  timer: { remainingMs: number; totalMs: number };
}) {
  const spectrum = view.spectrum;
  const timerLabel =
    view.phase === "clue"
      ? "Clue timer"
      : view.phase === "guess"
        ? "Guess timer"
        : "Bet timer";
  return (
    <>
      <ClueMarquee clue={view.clue} />

      <PlayerCard style={{ borderTop: `6px solid ${PALETTE.cobalt}`, gap: 8 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <span
            className="wl-chip"
            style={{
              background: PALETTE.cobaltSoft,
              color: PALETTE.cobalt,
              border: `1px solid ${PALETTE.cobaltBorder}`,
            }}
          >
            <ShieldAlert size={13} /> SITTING OUT THIS ROUND
          </span>
          {spectrum ? <CategoryChip label={spectrum.category} compact /> : null}
        </div>

        <CountdownPill
          remainingMs={timer.remainingMs}
          totalMs={timer.totalMs}
          label={timerLabel}
          accent={PALETTE.cobalt}
          size={30}
        />

        {spectrum ? (
          <div style={{ width: "100%", maxWidth: 230, margin: "0 auto" }}>
            <DialSvg
              position={null}
              leftLabel={spectrum.leftLabel}
              rightLabel={spectrum.rightLabel}
              category={spectrum.category}
              ariaLabel="Spectrum dial while sitting out this round"
            />
          </div>
        ) : null}

        <div
          role="status"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13.5,
            fontWeight: 800,
            color: PALETTE.cobalt,
            background: PALETTE.cobaltSoft,
            border: `1px solid ${PALETTE.cobaltBorder}`,
            borderRadius: 14,
            padding: "12px 14px",
            lineHeight: 1.3,
          }}
        >
          <EyeOff size={17} style={{ flexShrink: 0 }} />
          <span>
            You viewed this round&apos;s target as Moderator — you&apos;ll play again on the
            next round.
          </span>
        </div>

        {view.phase === "guess" && view.guessers.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: PALETTE.muted,
              }}
            >
              Lock-in Status
            </div>
            <LockStatusList guessers={view.guessers} />
          </div>
        ) : null}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Reveal phase                                                               */
/* -------------------------------------------------------------------------- */

function StealResultChips({ result }: { result: WavelengthRoundResult }) {
  if (result.stealResults.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
      {result.stealResults.map((steal) => {
        const good = steal.points > 0;
        const blockedCorrect = steal.blocked && steal.correct;
        return (
          <span
            key={steal.teamId}
            className="wl-chip wl-tabular wl-pop"
            style={{
              background: good
                ? PALETTE.cobaltSoft
                : blockedCorrect
                  ? PALETTE.terracottaSoft
                  : PALETTE.cardAlt,
              color: good ? PALETTE.cobalt : blockedCorrect ? PALETTE.rust : PALETTE.muted,
              border: `1px solid ${
                good
                  ? PALETTE.cobaltBorder
                  : blockedCorrect
                    ? PALETTE.terracottaBorder
                    : PALETTE.border
              }`,
            }}
          >
            {good ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
            {steal.teamName} bet {wavelengthSideLabel(steal.side)}
            {good
              ? " · STEAL +1"
              : blockedCorrect
                ? " · BLOCKED BY BULLSEYE"
                : " · missed"}
          </span>
        );
      })}
    </div>
  );
}

function GuessResultRow({
  guess,
}: {
  guess: WavelengthRoundResult["guesses"][number];
}) {
  const meta = TIER_META[guess.tier as WavelengthTier];
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: meta.lightBg,
        border: `1px solid ${meta.lightBorder}`,
        borderRadius: 14,
        padding: "8px 10px",
      }}
    >
      <AvatarBadge color={guess.avatarColor} icon={guess.avatarIcon} size={30} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 800,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {guess.nickname}
        </div>
        <div className="wl-tabular" style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}>
          Needle {Math.round(guess.position)} · {Math.round(guess.distance)} off target
        </div>
      </div>
      <TierBadge tier={guess.tier} points={guess.points} size="sm" />
    </div>
  );
}

function RevealPanel({
  view,
  dispatch,
}: {
  view: WavelengthView;
  dispatch: (action: WavelengthAction) => void;
}) {
  const result = view.roundResult;
  const spectrum = result?.spectrum ?? view.spectrum;
  const target = result?.targetPos ?? view.targetPos;
  const isTeamShared = view.mode === "teams" && result ? !result.fallbackGuess : false;
  const showPins = !isTeamShared;
  const pins = showPins ? pinsFromResult(result) : [];

  if (!result || !spectrum) {
    return (
      <PlayerCard>
        <div style={{ textAlign: "center", fontWeight: 700, color: PALETTE.muted }}>
          Revealing the dial…
        </div>
      </PlayerCard>
    );
  }

  const nextLabel =
    view.roundNumber >= view.totalRounds ? "See Final Podium" : "Next Round";

  return (
    <>
      <PlayerCard
        style={{
          borderTop: `6px solid ${resultAccent(view)}`,
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <span
            className="wl-chip"
            style={{
              background: PALETTE.terracottaSoft,
              color: PALETTE.rust,
              border: `1px solid ${PALETTE.terracottaBorder}`,
              letterSpacing: "0.06em",
            }}
          >
            <Eye size={13} /> SHUTTER OPEN
          </span>
          <CategoryChip label={spectrum.category} />
        </div>

        {view.clue ? <ClueMarquee clue={view.clue} /> : null}

        <DialSvg
          position={isTeamShared ? result.teamGuessPosition : null}
          pins={pins}
          targetPos={target}
          showTarget
          reveal
          revealKey={`${view.roundNumber}-${result.targetPos ?? "x"}`}
          leftLabel={spectrum.leftLabel}
          rightLabel={spectrum.rightLabel}
          category={spectrum.category}
          accentColor={resultAccent(view)}
          ariaLabel="Revealed dial with target and needles"
        />

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          {result.skipped ? (
            <span
              className="wl-chip"
              style={{
                background: PALETTE.cardAlt,
                color: PALETTE.muted,
                border: `1px solid ${PALETTE.border}`,
              }}
            >
              Round skipped
            </span>
          ) : (
            <TierBadge tier={result.tier} points={result.guessPoints} size="lg" />
          )}
          {result.synergyPoints > 0 ? (
            <span
              className="wl-chip wl-tabular wl-pop"
              style={{
                background: PALETTE.ochreSoft,
                color: PALETTE.rust,
                border: `1px solid ${PALETTE.ochreBorder}`,
                fontWeight: 900,
              }}
            >
              <Sparkles size={14} /> PSYCHIC SYNERGY +{result.synergyPoints}
            </span>
          ) : null}
        </div>

        <StealResultChips result={result} />

        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: 17,
            fontWeight: 800,
            lineHeight: 1.3,
            textAlign: "center",
            color: PALETTE.espresso,
          }}
        >
          {result.summary}
        </div>

        {result.guesses.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {result.guesses.map((guess) => (
              <GuessResultRow key={guess.participantId} guess={guess} />
            ))}
          </div>
        ) : null}

        {view.canNextRound ? (
          <button
            type="button"
            className="wl-btn wl-btn-primary"
            onClick={() => dispatch({ type: "next_round", expectedPhase: view.phase })}
            style={{ width: "100%", padding: "14px 16px", fontSize: 16 }}
          >
            <Trophy size={17} /> {nextLabel}
          </button>
        ) : (
          <div
            style={{
              textAlign: "center",
              fontSize: 13,
              fontWeight: 700,
              color: PALETTE.muted,
              background: PALETTE.cardAlt,
              border: `1px solid ${PALETTE.border}`,
              borderRadius: 14,
              padding: "10px 12px",
            }}
          >
            Waiting for {view.activePsychic?.nickname ?? "the Psychic"} or the host to keep the
            dial spinning…
          </div>
        )}
      </PlayerCard>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Podium                                                                     */
/* -------------------------------------------------------------------------- */

function PodiumPanel({
  view,
  leaderboard,
}: {
  view: WavelengthView;
  leaderboard: GameViewProps<WavelengthView, WavelengthAction>["leaderboard"];
}) {
  const podium = view.podium;
  const scoreless =
    (leaderboard?.entries ?? []).length > 0 &&
    (leaderboard?.entries ?? []).every((entry) => entry.score <= 0);
  return (
    <>
      <PlayerCard
        style={{
          borderTop: `6px solid ${scoreless ? PALETTE.border : PALETTE.ochre}`,
          alignItems: "center",
          textAlign: "center",
          gap: 10,
        }}
      >
        <Trophy size={48} color={scoreless ? PALETTE.muted : PALETTE.ochre} />
        <span
          className="wl-chip"
          style={{
            background: scoreless ? PALETTE.cardAlt : PALETTE.ochreSoft,
            color: scoreless ? PALETTE.muted : PALETTE.rust,
            border: `1px solid ${scoreless ? PALETTE.border : PALETTE.ochreBorder}`,
            letterSpacing: "0.14em",
          }}
        >
          FINAL PODIUM
        </span>
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontSize: 34,
            fontWeight: 900,
            lineHeight: 1.05,
          }}
        >
          {podium?.winnerLabel ?? "Game Over"}
        </div>
        {podium?.summary ? (
          <div style={{ fontSize: 15, fontWeight: 700, color: PALETTE.muted }}>
            {podium.summary}
          </div>
        ) : null}
      </PlayerCard>

      {podium && podium.highlights.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: 10,
          }}
        >
          {podium.highlights.map((highlight) => (
            <div key={highlight.label} className="wl-card" style={{ padding: 12 }}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: PALETTE.muted,
                }}
              >
                {highlight.label}
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, marginTop: 3 }}>
                {highlight.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <PlayerCard>
        <StandingsBoard leaderboard={leaderboard} />
      </PlayerCard>

      {view.roundResult ? (
        <PlayerCard style={{ gap: 10 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: PALETTE.muted,
            }}
          >
            Final Round Recap
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: PALETTE.espresso }}>
            {view.roundResult.summary}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <TierBadge tier={view.roundResult.tier} points={view.roundResult.guessPoints} />
            {view.roundResult.clue ? (
              <span
                className="wl-chip"
                style={{
                  background: PALETTE.ochreSoft,
                  color: PALETTE.rust,
                  border: `1px solid ${PALETTE.ochreBorder}`,
                }}
              >
                <Megaphone size={13} /> “{view.roundResult.clue}”
              </span>
            ) : null}
          </div>
        </PlayerCard>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Playing-GM overrides                                                       */
/* -------------------------------------------------------------------------- */

function PlayingGmControls({
  view,
  dispatch,
}: {
  view: WavelengthView;
  dispatch: (action: WavelengthAction) => void;
}) {
  const canSkip =
    (view.phase === "clue" || view.phase === "guess" || view.phase === "bet") &&
    view.canSkipPsychic;
  const canReveal =
    (view.phase === "clue" || view.phase === "guess" || view.phase === "bet") &&
    view.canForceReveal;
  if (!canSkip && !canReveal) return null;

  return (
    <div
      className="wl-card"
      style={{
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        border: `1px dashed ${PALETTE.borderStrong}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <ShieldAlert size={15} color={PALETTE.accent} />
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: PALETTE.muted,
          }}
        >
          GM Controls
        </span>
        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            fontWeight: 700,
            color: PALETTE.muted,
          }}
        >
          Two taps to confirm
        </span>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {canSkip ? (
          <ConfirmButton
            label="Skip Psychic"
            confirmLabel="Tap again to swap"
            icon={<SkipForward size={15} />}
            disabled={!view.canSkipPsychic}
            resetKey={wavelengthActionLatchKey(
              view.phase,
              view.roundNumber,
              view.activePsychic?.id ?? null,
            )}
            onConfirm={() =>
              dispatch({ type: "skip_psychic", expectedPhase: view.phase })
            }
            variant="ghost"
          />
        ) : null}
        {canReveal ? (
          <ConfirmButton
            label="Force Reveal"
            confirmLabel="Tap again to reveal"
            icon={<FastForward size={15} />}
            disabled={!view.canForceReveal}
            resetKey={wavelengthActionLatchKey(
              view.phase,
              view.roundNumber,
              view.activePsychic?.id ?? null,
            )}
            onConfirm={() =>
              dispatch({ type: "force_reveal", expectedPhase: view.phase })
            }
            variant="ghost"
          />
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Root PlayerView                                                            */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  self,
  timers,
  leaderboard,
  dispatch,
  serverNow,
}: GameViewProps<WavelengthView, WavelengthAction>) {
  const phaseActive =
    view.phase === "clue" || view.phase === "guess" || view.phase === "bet";
  const timer = useWavelengthTimer(
    timers,
    serverNow,
    phaseDuration(view),
    phaseActive,
  );
  const showPlayingGmControls =
    self.kind === "participant" &&
    self.isGm &&
    (view.canSkipPsychic || view.canForceReveal);
  const satOutThisRound = view.satOutThisRound === true && phaseActive;

  return (
    <Scope>
      <TopProgress view={view} />
      <TeamStrip view={view} />

      {satOutThisRound ? (
        <SatOutPanel view={view} timer={timer} />
      ) : view.phase === "clue" ? (
        view.canSubmitClue ? (
          <PsychicCluePanel view={view} dispatch={dispatch} timer={timer} />
        ) : (
          <WaitingForCluePanel view={view} timer={timer} />
        )
      ) : view.phase === "guess" ? (
        <GuessPanel view={view} dispatch={dispatch} timer={timer} />
      ) : view.phase === "bet" ? (
        <BetPanel view={view} dispatch={dispatch} timer={timer} />
      ) : view.phase === "reveal" ? (
        <RevealPanel view={view} dispatch={dispatch} />
      ) : (
        <PodiumPanel view={view} leaderboard={leaderboard} />
      )}

      {showPlayingGmControls ? (
        <PlayingGmControls view={view} dispatch={dispatch} />
      ) : null}
    </Scope>
  );
}
