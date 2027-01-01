import type { GameViewProps } from "@raucous/game-sdk";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { ActiveTimerPublic } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  Hourglass,
  Layers,
  ListChecks,
  Pause,
  Play,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trophy,
  Type,
  User,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  DOODLEDRIFT_MANIFEST,
  EMPTY_DOODLE_DRAWING,
  type DoodleDriftAction,
  type DoodleDriftAward,
  type DoodleDriftChainEntryView,
  type DoodleDriftDrawTask,
  type DoodleDriftIdentifyTask,
  type DoodleDriftInterpretTask,
  type DoodleDriftPremiereChain,
  type DoodleDriftRedrawTask,
  type DoodleDriftView,
  type DoodleDrawing,
} from "../shared/index.js";
import { DoodleCanvas } from "./DoodleCanvas.js";
import { DoodleSvg } from "./DoodleSvg.js";
import { useDoodleDriftTheme } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Timer hook (server-synced, 100ms tick)                                     */
/* -------------------------------------------------------------------------- */

export interface DoodleTimerState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
}

export function useDoodleDriftTimer(
  timers: ActiveTimerPublic[],
  serverNow: number,
  timerId: string | null,
  fallbackDurationSec: number,
  phaseActive: boolean,
  viewPaused: boolean,
): DoodleTimerState {
  const timer = timerId ? (timers.find((t) => t.timerId === timerId) ?? null) : null;
  const [, setTick] = useState(0);
  const syncedAtRef = useRef<number>(Date.now());
  const syncKey =
    String(serverNow) +
    ":" +
    (timer?.timerId ?? "") +
    ":" +
    String(timer?.startedAt ?? 0) +
    ":" +
    String(timer?.endsAt ?? 0) +
    ":" +
    String(timer?.remainingMs ?? 0) +
    ":" +
    String(timer?.paused ?? false) +
    ":" +
    String(viewPaused);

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

export function formatDoodleSeconds(remainingMs: number): string {
  const secs = Math.max(0, Math.ceil(remainingMs / 1000));
  return String(secs) + "s";
}

/* -------------------------------------------------------------------------- */
/* Shared small primitives                                                    */
/* -------------------------------------------------------------------------- */

export function DoodleAvatar({
  colorId,
  iconId,
  size = 26,
}: {
  colorId: string;
  iconId: string;
  size?: number;
}) {
  const swatch = getAvatarColor(colorId);
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        flexShrink: 0,
        padding: 0,
        lineHeight: 0,
        background: swatch.hex,
        border: "2px solid var(--dd-card)",
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.2)",
      }}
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
        <OperativeAvatarSvg id={iconId} />
      </span>
    </span>
  );
}

function TimerChip({ timer }: { timer: DoodleTimerState }) {
  const urgent =
    timer.active &&
    !timer.paused &&
    (timer.remainingMs <= 3000 ||
      (timer.totalMs > 0 && timer.remainingMs / timer.totalMs <= 0.25));
  const secs = Math.max(0, Math.ceil(timer.remainingMs / 1000));
  return (
    <span
      role="timer"
      aria-label={String(secs) + " seconds remaining"}
      className="dd-hud-chip"
      style={
        urgent
          ? {
              background: "var(--dd-accent-soft)",
              borderColor: "var(--dd-accent-border)",
              color: "var(--dd-accent-strong)",
            }
          : undefined
      }
    >
      <Clock size={13} aria-hidden="true" />
      <span
        className={"dd-tabular dd-hud-timer" + (urgent ? " dd-hud-timer--urgent" : "")}
        style={{ fontSize: 14 }}
      >
        {formatDoodleSeconds(timer.remainingMs)}
      </span>
    </span>
  );
}

export function ConfirmEndMatch({
  dispatch,
  style,
}: {
  dispatch: (action: DoodleDriftAction) => void;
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

  useEffect(() => clearTimer, []);

  const handleClick = () => {
    if (armed) {
      clearTimer();
      setArmed(false);
      dispatch({ type: "gm_end_match" });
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
      className={"dd-btn " + (armed ? "dd-btn-primary" : "dd-btn-ghost")}
      onClick={handleClick}
      aria-live="polite"
      data-armed-confirm={armed ? "gm-end-match" : undefined}
      style={{
        minHeight: 40,
        padding: "7px 11px",
        fontSize: 12,
        borderRadius: 12,
        ...style,
      }}
    >
      {armed ? (
        <X size={14} aria-hidden="true" />
      ) : (
        <ShieldCheck size={14} aria-hidden="true" />
      )}
      {armed ? "Confirm End Match?" : "End Match"}
    </button>
  );
}

function useSubmitGate(resetKey: string, submitted: boolean) {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setPending(false);
  }, [resetKey]);

  useEffect(() => {
    if (submitted) setPending(false);
  }, [submitted]);

  useEffect(() => {
    if (!pending) return undefined;
    const id = window.setTimeout(() => setPending(false), 2500);
    return () => window.clearTimeout(id);
  }, [pending]);

  return [pending, setPending] as const;
}

/* -------------------------------------------------------------------------- */
/* Entry helpers                                                              */
/* -------------------------------------------------------------------------- */

const KIND_LABEL: Record<DoodleDriftChainEntryView["kind"], string> = {
  draw: "Sketch",
  interpret: "Caption",
  redraw: "Redraw",
  identify: "Guess",
};

function stepTitle(kind: string | null): string {
  if (kind === "draw") return "Sketch";
  if (kind === "interpret") return "Caption";
  if (kind === "redraw") return "Redraw";
  if (kind === "identify") return "Spot";
  return "Relay";
}

function captionTextFor(entry: DoodleDriftChainEntryView): string {
  if (entry.hiddenByMod) return "Hidden by the host";
  if (entry.timedOut) return "Ran out of time...";
  const raw = (entry.caption ?? "").trim();
  return raw.length > 0 ? raw : "Ran out of time...";
}

function guessTextFor(entry: DoodleDriftChainEntryView): string {
  if (entry.hiddenByMod) return "Hidden by the host";
  if (entry.timedOut || !entry.guessText) return "No guess locked in";
  return entry.guessText;
}

/* -------------------------------------------------------------------------- */
/* Briefing                                                                   */
/* -------------------------------------------------------------------------- */

function RuleRow({
  icon,
  text,
}: {
  icon: ReactNode;
  text: string;
}) {
  return (
    <div className="dd-row" style={{ alignItems: "flex-start", gap: 7, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          color: "var(--dd-accent-strong)",
          flexShrink: 0,
          marginTop: 1,
          display: "inline-flex",
        }}
      >
        {icon}
      </span>
      <span
        className="dd-wrap"
        style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.35, color: "var(--dd-ink)" }}
      >
        {text}
      </span>
    </div>
  );
}

function BriefingPanel({
  view,
  isPlayingGm,
  isModeratingGm,
  dispatch,
}: {
  view: DoodleDriftView;
  isPlayingGm: boolean;
  isModeratingGm: boolean;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const connectedCount = view.players.filter((p) => p.connected).length;
  const canStart = connectedCount >= 2;
  const relayStepLabels = view.relaySteps.map(
    (kind, index) => `${index + 1}. ${stepTitle(kind)}`,
  );

  return (
    <div className="dd-stack" style={{ gap: 10 }}>
      {isPlayingGm ? (
        <button
          type="button"
          className="dd-btn dd-btn-primary dd-pop"
          disabled={!canStart}
          onClick={() => dispatch({ type: "gm_start" })}
          style={{ width: "100%", minHeight: 52, fontSize: 16 }}
        >
          <Sparkles size={18} aria-hidden="true" /> Start Sketching
        </button>
      ) : isModeratingGm ? (
        <div className="dd-card" role="status" style={{ padding: "10px 12px", gap: 4 }}>
          <span className="dd-eyebrow">Moderating host</span>
          <span className="dd-card-sub" style={{ color: "var(--dd-ink)" }}>
            Manage the relay from the Host Console — the room starts when you say go.
          </span>
        </div>
      ) : (
        <div
          className="dd-card dd-pop"
          role="status"
          style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: "10px 12px" }}
        >
          <Hourglass size={18} aria-hidden="true" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="dd-wrap" style={{ fontSize: 13.5, fontWeight: 800 }}>
              Waiting for the host to start sketching...
            </div>
            <div className="dd-card-sub">Watch the Big Screen — chains launch any second.</div>
          </div>
        </div>
      )}

      {isPlayingGm && !canStart ? (
        <div className="dd-card-sub" role="status" style={{ textAlign: "center" }}>
          Need at least 2 connected players to start.
        </div>
      ) : null}

      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread" style={{ gap: 6, flexWrap: "wrap" }}>
          <h2 className="dd-card-title" style={{ fontSize: 18, flex: "1 1 auto" }}>
            Sketch. Pass blind. Laugh.
          </h2>
          <span className="dd-eyebrow">{view.totalSteps}-beat relay</span>
        </div>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="dd-hud-chip">
            {view.mode === "teams" ? (
              <UsersRound size={12} aria-hidden="true" />
            ) : (
              <User size={12} aria-hidden="true" />
            )}
            {view.mode === "teams" ? "Squad Relay" : "Solo Sketch Relay"}
          </span>
          <span className="dd-hud-chip">
            <Check size={12} aria-hidden="true" /> {connectedCount}{" "}
            {connectedCount === 1 ? "doodler" : "doodlers"}
          </span>
        </div>
        {relayStepLabels.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
              minWidth: 0,
              maxWidth: "100%",
            }}
          >
            {relayStepLabels.map((label, index) => (
              <span
                key={label + ":" + String(index)}
                className="dd-hud-chip dd-wrap"
                style={{
                  whiteSpace: "normal",
                  justifyContent: "flex-start",
                  minWidth: 0,
                  maxWidth: "100%",
                  overflow: "hidden",
                }}
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}
        <div className="dd-stack" style={{ gap: 6 }}>
          <RuleRow
            icon={<Sparkles size={14} />}
            text="Sketch your secret prompt — no letters or words allowed!"
          />
          <RuleRow
            icon={<Type size={14} />}
            text="Caption a mystery doodle, redraw a caption, then spot the original prompt."
          />
          <RuleRow
            icon={<Target size={14} />}
            text="+2 for spotting the prompt, +1 to every author whose chain survives."
          />
        </div>
      </section>

      <section className="dd-card" style={{ gap: 8, padding: 12 }}>
        <div className="dd-spread">
          <span className="dd-eyebrow">Sketchbook roster</span>
          <span className="dd-eyebrow dd-tabular">
            {connectedCount}/{view.players.length} online
          </span>
        </div>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          {view.players.length === 0 ? (
            <span className="dd-card-sub">Waiting for doodlers to join...</span>
          ) : (
            view.players.map((player) => {
              const isMe = player.id === view.myPlayerId;
              const team =
                player.teamIndex !== null
                  ? view.teams.find((t) => t.teamIndex === player.teamIndex)
                  : undefined;
              return (
                <span
                  key={player.id}
                  className={"dd-hud-chip" + (isMe ? " dd-hud-chip--accent" : "")}
                  style={{
                    padding: "3px 9px 3px 4px",
                    fontSize: 12,
                    minWidth: 0,
                    maxWidth: "100%",
                  }}
                >
                  <DoodleAvatar
                    colorId={player.avatarColor}
                    iconId={player.avatarIcon}
                    size={20}
                  />
                  <span className="dd-wrap" style={{ whiteSpace: "normal" }}>
                    {player.nickname}
                    {isMe ? " (you)" : ""}
                    {team ? " · " + team.name : ""}
                  </span>
                  {!player.connected ? (
                    <span style={{ opacity: 0.7 }}>offline</span>
                  ) : null}
                </span>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Draw / Redraw                                                              */
/* -------------------------------------------------------------------------- */

type DrawTask = DoodleDriftDrawTask | DoodleDriftRedrawTask;

function DrawStep({
  task,
  timer,
  paused,
  submittedCount,
  expectedCount,
  dispatch,
}: {
  task: DrawTask;
  timer: DoodleTimerState;
  paused: boolean;
  submittedCount: number;
  expectedCount: number;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const resetKey = task.chainId + ":" + String(task.stepNumber) + ":" + task.kind;
  const [draft, setDraft] = useState<DoodleDrawing>(EMPTY_DOODLE_DRAWING);
  const [pending, setPending] = useSubmitGate(resetKey, task.submitted);
  const flushedRef = useRef(false);

  const strokeCount = draft.strokes.length;

  const seal = useCallback(() => {
    if (task.submitted || paused || pending || flushedRef.current) return;
    flushedRef.current = true;
    setPending(true);
    dispatch({ type: "submit_drawing", drawing: draft });
  }, [task.submitted, paused, pending, setPending, draft, dispatch]);

  // If a dropped submit or rejected pause race clears the pending flag while the step
  // is still unsealed, release the flush latch so DrawStep can never freeze permanently.
  // Declared before the auto-flush effect so a fresh dispatcher always latches last.
  useEffect(() => {
    if (!pending && !task.submitted) {
      flushedRef.current = false;
    }
  }, [pending, task.submitted]);

  // Auto-flush in-progress strokes once per step when the clock drops to <= 1.2s.
  useEffect(() => {
    if (task.submitted || paused || pending) return;
    if (flushedRef.current) return;
    if (strokeCount === 0) return;
    if (!timer.active) return;
    if (timer.remainingMs <= 1200) {
      flushedRef.current = true;
      setPending(true);
      dispatch({ type: "submit_drawing", drawing: draft });
    }
  }, [task.submitted, paused, pending, strokeCount, timer.active, timer.remainingMs, draft, setPending, dispatch]);

  const handleDraftChange = useCallback(
    (next: DoodleDrawing) => {
      if (!pending && !task.submitted) {
        flushedRef.current = false;
      }
      setDraft(next);
    },
    [pending, task.submitted],
  );

  const isRedraw = task.kind === "redraw";
  const promptText = task.kind === "draw" ? task.prompt : "";
  const redrawCaption = task.kind === "redraw" ? task.caption : "";
  const redrawHidden = task.kind === "redraw" ? task.hiddenByMod : false;
  const redrawBlank = task.kind === "redraw" ? task.timedOutBlank : false;

  if (task.submitted) {
    const sealedDrawing = task.submittedDrawing ?? draft;
    return (
      <div className="dd-stack" style={{ gap: 10 }}>
        <StepPromptBanner
          kind={task.kind}
          stepNumber={task.stepNumber}
          totalSteps={task.totalSteps}
          prompt={promptText}
          tag={task.kind === "draw" ? task.tag : undefined}
          caption={redrawCaption}
          hiddenByMod={redrawHidden}
          timedOutBlank={redrawBlank}
        />
        <div style={{ width: "100%", maxWidth: 250, margin: "0 auto", minWidth: 0 }}>
          <DoodleSvg
            drawing={sealedDrawing}
            ariaLabel="Your sealed sketch"
          />
        </div>
        <div
          className="dd-card dd-pop"
          role="status"
          style={{ alignItems: "center", textAlign: "center", gap: 6, padding: 10 }}
        >
          <span className="dd-stamp dd-stamp--jade">
            <Check size={13} aria-hidden="true" /> Sealed
          </span>
          <div className="dd-card-sub">Sketch locked in. Waiting for the room...</div>
          <div className="dd-eyebrow dd-tabular">
            {submittedCount}/{expectedCount} sealed
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dd-stack" style={{ gap: 6 }}>
      <StepPromptBanner
        kind={task.kind}
        stepNumber={task.stepNumber}
        totalSteps={task.totalSteps}
        prompt={promptText}
        tag={task.kind === "draw" ? task.tag : undefined}
        caption={redrawCaption}
        hiddenByMod={redrawHidden}
        timedOutBlank={redrawBlank}
      />

      <div className="dd-canvas-wrap">
        <DoodleCanvas
          value={draft}
          onChange={handleDraftChange}
          disabled={paused || pending}
          ariaLabel={isRedraw ? "Redraw the caption" : "Sketch the secret prompt"}
        />
      </div>

      <button
        type="button"
        className="dd-btn dd-btn-primary"
        disabled={paused || pending}
        onClick={seal}
        style={{ width: "100%", minHeight: 46, fontSize: 15.5 }}
      >
        <CheckCircle2 size={18} aria-hidden="true" />
        {pending ? "Sealing..." : "Seal Sketch"}
      </button>

      <div className="dd-spread" style={{ gap: 6 }}>
        <span className="dd-card-sub dd-wrap">
          {paused
            ? "Paused — wait for the host to resume."
            : strokeCount === 0
              ? "Draw with one finger, then seal your sketch."
              : "Auto-seals in the final second."}
        </span>
        <span className="dd-eyebrow dd-tabular" style={{ flexShrink: 0 }}>
          {submittedCount}/{expectedCount} sealed
        </span>
      </div>
    </div>
  );
}

function StepPromptBanner({
  kind,
  stepNumber,
  totalSteps,
  prompt,
  tag,
  caption,
  hiddenByMod,
  timedOutBlank,
}: {
  kind: "draw" | "interpret" | "redraw" | "identify";
  stepNumber: number;
  totalSteps: number;
  prompt?: string;
  tag?: string;
  caption?: string;
  hiddenByMod?: boolean;
  timedOutBlank?: boolean;
}) {
  if (kind === "interpret") {
    return (
      <div className="dd-spread" style={{ gap: 6 }}>
        <span className="dd-eyebrow">Caption this doodle</span>
        <span className="dd-eyebrow dd-tabular">
          Step {stepNumber}/{totalSteps}
        </span>
      </div>
    );
  }

  if (kind === "identify") {
    return (
      <div className="dd-spread" style={{ gap: 6 }}>
        <span className="dd-eyebrow">Spot the original prompt</span>
        <span className="dd-eyebrow dd-tabular">
          Step {stepNumber}/{totalSteps}
        </span>
      </div>
    );
  }

  if (kind === "redraw") {
    const captionLabel = hiddenByMod
      ? "The host hid this caption — sketch a wild guess!"
      : timedOutBlank || !caption || caption.trim().length === 0
        ? "No caption arrived in time — draw a surprise!"
        : caption;
    return (
      <section className="dd-card" style={{ gap: 4, padding: "6px 10px" }}>
        <div className="dd-spread" style={{ gap: 6 }}>
          <span className="dd-eyebrow">Redraw this caption</span>
          <span className="dd-eyebrow dd-tabular">
            Step {stepNumber}/{totalSteps}
          </span>
        </div>
        <div
          className={
            "dd-wrap dd-display" +
            (hiddenByMod || timedOutBlank ? " dd-speech-bubble--muted" : "")
          }
          style={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.2 }}
        >
          {captionLabel}
        </div>
      </section>
    );
  }

  return (
    <section className="dd-card" style={{ gap: 4, padding: "6px 10px" }}>
      <div className="dd-spread" style={{ gap: 6 }}>
        <span className="dd-eyebrow">Secret prompt · no words!</span>
        <span className="dd-eyebrow dd-tabular">
          Step {stepNumber}/{totalSteps}
        </span>
      </div>
      <div
        className="dd-wrap dd-display"
        style={{ fontSize: 15.5, fontWeight: 900, lineHeight: 1.15 }}
      >
        {prompt}
      </div>
      {tag ? (
        <span className="dd-eyebrow" style={{ letterSpacing: "0.05em" }}>
          {tag}
        </span>
      ) : null}
    </section>
  );
}

/** Zero-width format characters render blank, so strip them before validating (P3-7). */
const ZERO_WIDTH_CHARS = /[\u200B-\u200D\u2060\uFEFF]/g;

function stripZeroWidth(value: string): string {
  return value.replace(ZERO_WIDTH_CHARS, "");
}

/* -------------------------------------------------------------------------- */
/* Interpret                                                                  */
/* -------------------------------------------------------------------------- */

function InterpretStep({
  task,
  paused,
  submittedCount,
  expectedCount,
  dispatch,
}: {
  task: DoodleDriftInterpretTask;
  paused: boolean;
  submittedCount: number;
  expectedCount: number;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const resetKey = task.chainId + ":" + String(task.stepNumber) + ":interpret";
  const [caption, setCaption] = useState("");
  const [pending, setPending] = useSubmitGate(resetKey, task.submitted);

  const trimmed = stripZeroWidth(caption).trim();
  const canSend = !paused && !pending && trimmed.length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (task.submitted || !canSend) return;
    setPending(true);
    dispatch({ type: "submit_caption", caption: trimmed });
  };

  if (task.submitted) {
    const sealedCaption = (task.submittedCaption ?? caption).trim();
    return (
      <div className="dd-stack" style={{ gap: 10 }}>
        <StepPromptBanner
          kind="interpret"
          stepNumber={task.stepNumber}
          totalSteps={task.totalSteps}
        />
        <div style={{ width: "100%", maxWidth: 210, margin: "0 auto", minWidth: 0 }}>
          <DoodleSvg
            drawing={task.drawing}
            hiddenByMod={task.hiddenByMod}
            timedOutBlank={task.timedOutBlank}
            ariaLabel="Mystery doodle"
          />
        </div>
        <div className="dd-speech-bubble dd-speech-bubble--quote dd-pop" style={{ textAlign: "center" }}>
          {sealedCaption.length > 0 ? sealedCaption : "Skipped"}
        </div>
        <div
          className="dd-card"
          role="status"
          style={{ alignItems: "center", textAlign: "center", gap: 6, padding: 10 }}
        >
          <span className="dd-stamp dd-stamp--jade">
            <Check size={13} aria-hidden="true" /> Caption sent
          </span>
          <div className="dd-card-sub">Waiting for the rest of the room...</div>
          <div className="dd-eyebrow dd-tabular">
            {submittedCount}/{expectedCount} sealed
          </div>
        </div>
      </div>
    );
  }

  return (
    <form className="dd-stack" style={{ gap: 8 }} onSubmit={handleSubmit}>
      <StepPromptBanner
        kind="interpret"
        stepNumber={task.stepNumber}
        totalSteps={task.totalSteps}
      />

      <div style={{ width: "100%", maxWidth: 260, margin: "0 auto", minWidth: 0 }}>
        <DoodleSvg
          drawing={task.drawing}
          hiddenByMod={task.hiddenByMod}
          timedOutBlank={task.timedOutBlank}
          ariaLabel="Mystery doodle to caption"
        />
      </div>

      {task.hiddenByMod ? (
        <div className="dd-card-sub" role="status" style={{ textAlign: "center" }}>
          The host hid this doodle — caption the mystery anyway!
        </div>
      ) : null}

      <label
        htmlFor="dd-caption-input"
        className="dd-eyebrow"
        style={{ letterSpacing: "0.06em" }}
      >
        What is this doodle?
      </label>
      <input
        id="dd-caption-input"
        className="dd-tabular"
        type="text"
        value={caption}
        maxLength={100}
        disabled={paused || pending}
        autoComplete="off"
        enterKeyHint="send"
        placeholder="Type a punchy caption..."
        onChange={(event) => setCaption(event.target.value.slice(0, 100))}
        style={{
          fontFamily: "inherit",
          fontSize: 16,
          fontWeight: 700,
          color: "var(--dd-ink)",
          background: "var(--dd-card)",
          border: "1.5px solid var(--dd-border-strong)",
          borderRadius: 12,
          padding: "10px 12px",
          width: "100%",
          minWidth: 0,
          minHeight: 44,
        }}
      />

      <div className="dd-spread" style={{ gap: 6 }}>
        <span className="dd-card-sub dd-wrap">
          {paused ? "Paused — wait for the host to resume." : "Keep it short and snappy."}
        </span>
        <span className="dd-eyebrow dd-tabular" style={{ flexShrink: 0 }}>
          {trimmed.length}/100
        </span>
      </div>

      <button
        type="submit"
        className="dd-btn dd-btn-primary"
        disabled={!canSend}
        style={{ width: "100%", minHeight: 50, fontSize: 16 }}
      >
        <ArrowRight size={18} aria-hidden="true" />
        {pending ? "Sending..." : "Send Caption"}
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Identify                                                                   */
/* -------------------------------------------------------------------------- */

const OPTION_LETTERS = ["A", "B", "C"] as const;

function IdentifyStep({
  task,
  paused,
  submittedCount,
  expectedCount,
  dispatch,
}: {
  task: DoodleDriftIdentifyTask;
  paused: boolean;
  submittedCount: number;
  expectedCount: number;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const resetKey = task.chainId + ":" + String(task.stepNumber) + ":identify";
  const [pending, setPending] = useSubmitGate(resetKey, task.submitted);

  const choose = (choiceIndex: number) => {
    if (task.submitted || paused || pending) return;
    setPending(true);
    dispatch({ type: "submit_guess", choiceIndex });
  };

  return (
    <div className="dd-stack" style={{ gap: 8 }}>
      <StepPromptBanner
        kind="identify"
        stepNumber={task.stepNumber}
        totalSteps={task.totalSteps}
      />

      <div style={{ width: "100%", maxWidth: 250, margin: "0 auto", minWidth: 0 }}>
        <DoodleSvg
          drawing={task.drawing}
          hiddenByMod={task.hiddenByMod}
          timedOutBlank={task.timedOutBlank}
          ariaLabel="Doodle to identify"
        />
      </div>

      <div
        role="group"
        aria-label="Prompt choices"
        className="dd-stack"
        style={{ gap: 8 }}
      >
        {task.options.map((option, index) => {
          const letter = OPTION_LETTERS[index] ?? "A";
          const pressed = task.selectedChoiceIndex === index;
          return (
            <button
              key={String(index) + ":" + option}
              type="button"
              className="dd-option-btn"
              aria-pressed={pressed}
              disabled={task.submitted || paused || pending}
              onClick={() => choose(index)}
              style={{ minHeight: 48 }}
            >
              <span className="dd-option-letter" aria-hidden="true">
                {letter}
              </span>
              <span className="dd-option-text">{option}</span>
              {pressed ? (
                <Check size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>

      {task.submitted ? (
        <div
          className="dd-card dd-pop"
          role="status"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            padding: "8px 10px",
          }}
        >
          <CheckCircle2 size={16} color="var(--g-sage, #287458)" aria-hidden="true" />
          <span className="dd-card-sub dd-wrap" style={{ color: "var(--dd-ink)" }}>
            Guess locked in! Waiting for the room...
          </span>
          <span className="dd-eyebrow dd-tabular" style={{ marginLeft: "auto", flexShrink: 0 }}>
            {submittedCount}/{expectedCount}
          </span>
        </div>
      ) : (
        <div className="dd-card-sub" style={{ textAlign: "center" }}>
          Tap the prompt that started this chain (+2 pts if you nail it).
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Premiere                                                                   */
/* -------------------------------------------------------------------------- */

function OlderBeatRow({ entry }: { entry: DoodleDriftChainEntryView }) {
  const isDrawing = entry.kind === "draw" || entry.kind === "redraw";
  const label = KIND_LABEL[entry.kind];
  return (
    <div
      className="dd-card"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        padding: "7px 9px",
        boxShadow: "none",
      }}
    >
      {isDrawing ? (
        <div style={{ width: 42, flexShrink: 0, minWidth: 0 }}>
          <DoodleSvg
            drawing={entry.drawing ?? EMPTY_DOODLE_DRAWING}
            hiddenByMod={entry.hiddenByMod}
            timedOutBlank={entry.timedOut}
            ariaLabel={entry.authorName + "'s " + label.toLowerCase()}
          />
        </div>
      ) : (
        <span
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            background: "var(--dd-card-alt)",
            border: "1px solid var(--dd-border)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "var(--dd-muted)",
          }}
        >
          {entry.kind === "interpret" ? (
            <Type size={13} />
          ) : (
            <Target size={13} />
          )}
        </span>
      )}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="dd-eyebrow dd-wrap" style={{ fontSize: 9.5 }}>
          {label} · {entry.authorName}
        </div>
        {entry.kind === "interpret" ? (
          <div className="dd-wrap" style={{ fontSize: 12.5, fontWeight: 700 }}>
            {captionTextFor(entry)}
          </div>
        ) : entry.kind === "identify" ? (
          <div className="dd-wrap" style={{ fontSize: 12.5, fontWeight: 700 }}>
            {guessTextFor(entry)}
          </div>
        ) : (
          <div
            className="dd-wrap"
            style={{ fontSize: 11.5, fontWeight: 600, color: "var(--dd-muted)" }}
          >
            {entry.hiddenByMod
              ? "Hidden by host"
              : entry.timedOut
                ? "Ran out of ink"
                : "Sketch revealed"}
          </div>
        )}
      </div>
    </div>
  );
}

function NewestBeatCard({ entry }: { entry: DoodleDriftChainEntryView }) {
  const isDrawing = entry.kind === "draw" || entry.kind === "redraw";
  const label = KIND_LABEL[entry.kind];
  return (
    <div
      className="dd-polaroid dd-polaroid--active dd-pop"
      style={{ width: "100%", maxWidth: 250, margin: "0 auto", minWidth: 0 }}
    >
      {isDrawing ? (
        <DoodleSvg
          drawing={entry.drawing ?? EMPTY_DOODLE_DRAWING}
          animate
          hiddenByMod={entry.hiddenByMod}
          timedOutBlank={entry.timedOut}
          ariaLabel={entry.authorName + "'s " + label.toLowerCase()}
        />
      ) : entry.kind === "interpret" ? (
        <div
          className="dd-speech-bubble dd-speech-bubble--quote"
          style={{ textAlign: "center" }}
        >
          {captionTextFor(entry)}
        </div>
      ) : (
        <div
          className="dd-stack"
          style={{ gap: 6, alignItems: "center", textAlign: "center", padding: "8px 2px" }}
        >
          <Target size={22} aria-hidden="true" />
          <div className="dd-wrap" style={{ fontSize: 15, fontWeight: 800 }}>
            {guessTextFor(entry)}
          </div>
          {entry.guessCorrect === true && !entry.hiddenByMod ? (
            <span className="dd-stamp dd-stamp--jade">
              <Check size={12} aria-hidden="true" /> Correct
            </span>
          ) : entry.guessCorrect === false && !entry.hiddenByMod && !entry.timedOut ? (
            <span className="dd-stamp">
              <X size={12} aria-hidden="true" /> Missed
            </span>
          ) : null}
        </div>
      )}
      <div className="dd-polaroid-meta">
        {label} · {entry.authorName}
      </div>
    </div>
  );
}

function PremierePanel({
  view,
  premiere,
  gmControls,
  dispatch,
}: {
  view: DoodleDriftView;
  premiere: DoodleDriftPremiereChain;
  gmControls: boolean;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const entries = premiere.entries;
  const revealedBeat = premiere.revealedBeat;
  const totalEntries = Math.max(0, premiere.totalBeats - 1);
  const finalBeat = totalEntries > 0 && revealedBeat >= totalEntries;
  const olderEntries = entries.length > 1 ? entries.slice(0, -1) : [];
  const latestEntry = entries.length > 0 ? (entries[entries.length - 1] ?? null) : null;
  const voteArmed = view.myFavoriteChainId === premiere.chainId;

  return (
    <div className="dd-stack" style={{ gap: 8 }}>
      <div className="dd-spread" style={{ flexWrap: "wrap", rowGap: 6 }}>
        <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="dd-hud-chip dd-hud-chip--accent dd-tabular">
            <Layers size={12} aria-hidden="true" /> Chain {premiere.chainNumber}/
            {premiere.totalChains}
          </span>
          {premiere.teamName ? (
            <span className="dd-hud-chip">
              <UsersRound size={12} aria-hidden="true" /> {premiere.teamName}
            </span>
          ) : null}
          <span className="dd-hud-chip">
            <User size={12} aria-hidden="true" /> {premiere.ownerName}
          </span>
        </div>
        <span className="dd-eyebrow dd-tabular">
          Beat {Math.min(revealedBeat + 1, premiere.totalBeats)}/{premiere.totalBeats}
        </span>
      </div>

      <section className="dd-card" style={{ gap: 5, padding: "9px 11px" }}>
        <span className="dd-eyebrow">Original prompt</span>
        <div
          className="dd-display dd-wrap"
          style={{ fontSize: 18, fontWeight: 900, lineHeight: 1.15 }}
        >
          {premiere.originalPrompt}
        </div>
        {premiere.tag ? (
          <span className="dd-hud-chip" style={{ alignSelf: "flex-start" }}>
            {premiere.tag}
          </span>
        ) : null}
      </section>

      {gmControls ? (
        <div
          role="group"
          aria-label="Host premiere controls"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 6,
          }}
        >
          <button
            type="button"
            className="dd-btn dd-btn-primary"
            disabled={view.paused}
            onClick={() =>
              dispatch({
                type: "gm_next_beat",
                expectedChainIndex: premiere.chainNumber - 1,
                expectedBeat: premiere.revealedBeat,
              })
            }
            style={{ minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            <Play size={14} aria-hidden="true" /> Next Beat
          </button>
          <button
            type="button"
            className="dd-btn dd-btn-ghost"
            disabled={view.paused}
            onClick={() =>
              dispatch({
                type: "gm_next_chain",
                expectedChainIndex: premiere.chainNumber - 1,
              })
            }
            style={{ minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            <FastForward size={14} aria-hidden="true" /> Next Chain
          </button>
          <button
            type="button"
            className="dd-btn dd-btn-ghost"
            disabled={latestEntry === null}
            onClick={() => {
              const target = latestEntry;
              if (!target) return;
              dispatch({
                type: "gm_hide_entry",
                chainId: premiere.chainId,
                entryIndex: target.entryIndex,
                hidden: !target.hiddenByMod,
              });
            }}
            style={{ minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            {latestEntry?.hiddenByMod ? (
              <Eye size={14} aria-hidden="true" />
            ) : (
              <EyeOff size={14} aria-hidden="true" />
            )}
            {latestEntry?.hiddenByMod ? "Unhide Entry" : "Hide Entry"}
          </button>
          <button
            type="button"
            className="dd-btn dd-btn-ghost"
            onClick={() => dispatch({ type: "gm_skip_to_podium" })}
            style={{ minHeight: 44, padding: "8px 10px", fontSize: 12.5 }}
          >
            <Trophy size={14} aria-hidden="true" /> Skip to Podium
          </button>
        </div>
      ) : null}

      <div className="dd-spread" style={{ gap: 8 }}>
        <button
          type="button"
          className={"dd-btn " + (voteArmed ? "dd-btn-primary" : "dd-btn-ghost")}
          aria-pressed={voteArmed}
          onClick={() => dispatch({ type: "vote_favorite", chainId: premiere.chainId })}
          style={{ flex: 1, minHeight: 44, padding: "8px 12px", fontSize: 13 }}
        >
          <Star
            size={15}
            fill={voteArmed ? "currentColor" : "none"}
            aria-hidden="true"
          />
          Wildest Drift!
        </button>
        <span className="dd-hud-chip dd-tabular" style={{ flexShrink: 0 }}>
          <Star size={12} aria-hidden="true" /> {premiere.favoriteVoteCount}{" "}
          {premiere.favoriteVoteCount === 1 ? "vote" : "votes"}
        </span>
      </div>

      {olderEntries.map((entry) => (
        <OlderBeatRow key={entry.entryIndex} entry={entry} />
      ))}

      {latestEntry ? <NewestBeatCard entry={latestEntry} /> : null}

      {finalBeat ? (
        <div
          className="dd-card dd-pop"
          role="status"
          style={{
            alignItems: "center",
            textAlign: "center",
            gap: 6,
            padding: "10px 12px",
          }}
        >
          <span className={"dd-stamp" + (premiere.survived ? " dd-stamp--jade" : "")}>
            {premiere.survived ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <X size={13} aria-hidden="true" />
            )}
            {premiere.survived ? "ORIGINAL SURVIVED!" : "TOTAL DRIFT!"}
          </span>
          {premiere.finalGuessText ? (
            <div className="dd-card-sub dd-wrap" style={{ color: "var(--dd-ink)" }}>
              {premiere.identifierName ? premiere.identifierName + " guessed " : "Final guess: "}
              <strong>{premiere.finalGuessText}</strong>
            </div>
          ) : premiere.identifyHidden ? (
            <div className="dd-card-sub dd-wrap">Guess hidden by host</div>
          ) : premiere.identifierName ? (
            <div className="dd-card-sub dd-wrap">
              {premiere.identifierName} ran out of time.
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Podium (shared with ModeratorView)                                         */
/* -------------------------------------------------------------------------- */

function awardIcon(key: DoodleDriftAward["key"]): ReactNode {
  if (key === "mind_reader") return <Sparkles size={14} />;
  if (key === "crowd_favorite") return <Star size={14} />;
  if (key === "chaos_agent") return <Flame size={14} />;
  return <Zap size={14} />;
}

function rankBadgeStyle(rank: number, scoreless = false): CSSProperties {
  if (!scoreless && rank === 1) {
    return {
      background: "var(--dd-gold-soft)",
      color: "var(--dd-gold-ink)",
      borderColor: "var(--dd-border-strong)",
    };
  }
  return {
    background: "var(--dd-card-alt)",
    color: "var(--dd-muted)",
    borderColor: "var(--dd-border)",
  };
}

export function PodiumPanel({
  view,
  isGm,
  myPlayerId,
  dispatch,
}: {
  view: DoodleDriftView;
  isGm: boolean;
  myPlayerId: string | null;
  dispatch: (action: DoodleDriftAction) => void;
}) {
  const playerById = new Map(view.players.map((p) => [p.id, p] as const));
  const activePlayers = view.players.filter((p) => !p.departed);
  const soloPool = activePlayers.length > 0 ? activePlayers : view.players;
  const soloOrdered = [...soloPool].sort(
    (a, b) =>
      b.score - a.score ||
      b.correctGuesses - a.correctGuesses ||
      b.survivedCount - a.survivedCount,
  );

  const squadMode = view.mode === "teams" && view.teams.length > 0;
  const sortedSquads = [...view.teams].sort(
    (a, b) =>
      b.score - a.score ||
      b.rawPoints - a.rawPoints ||
      b.chainsRecovered - a.chainsRecovered,
  );
  const topSquad = sortedSquads[0] ?? null;
  const topScore = squadMode ? (topSquad?.score ?? 0) : (soloOrdered[0]?.score ?? 0);
  const scoreless = topScore <= 0;

  let lastScore: number | undefined;
  let lastRank = 1;
  const soloRanked = scoreless
    ? soloOrdered.map((player, index) => ({ player, rank: index + 1 }))
    : soloOrdered.map((player, index) => {
        const rank =
          lastScore !== undefined && player.score === lastScore ? lastRank : index + 1;
        lastScore = player.score;
        lastRank = rank;
        return { player, rank };
      });

  // Squads tie only when both the displayed score and raw points match.
  let lastSquadScore: number | undefined;
  let lastSquadRaw: number | undefined;
  let lastSquadRank = 1;
  const squadRanks = scoreless
    ? sortedSquads.map((_, index) => index + 1)
    : sortedSquads.map((team, index) => {
        const rank =
          lastSquadScore !== undefined &&
          team.score === lastSquadScore &&
          team.rawPoints === lastSquadRaw
            ? lastSquadRank
            : index + 1;
        lastSquadScore = team.score;
        lastSquadRaw = team.rawPoints;
        lastSquadRank = rank;
        return rank;
      });
  const winningTeam =
    view.winningTeamIndex !== null
      ? (view.teams.find((team) => team.teamIndex === view.winningTeamIndex) ?? null)
      : null;
  const tiedSquads = topSquad
    ? sortedSquads.filter(
        (team) => team.score === topSquad.score && team.rawPoints === topSquad.rawPoints,
      )
    : [];
  const championNames = view.winnerIds
    .map((id) => playerById.get(id)?.nickname)
    .filter((name): name is string => Boolean(name));
  let titleText: string;
  if (scoreless) {
    titleText = "No Points Scored";
  } else if (squadMode) {
    if (winningTeam) {
      titleText = winningTeam.name;
    } else if (tiedSquads.length > 1) {
      titleText = tiedSquads.map((team) => team.name).join(" & ");
    } else {
      titleText = topSquad?.name ?? "No champion yet";
    }
  } else {
    titleText =
      championNames.length > 0 ? championNames.join(" & ") : "No champion yet";
  }
  const rematchMinPlayers = DOODLEDRIFT_MANIFEST.minPlayers;
  const canRematch = view.canRematch;
  const topSolo = soloRanked.slice(0, 3);
  const mySoloRow =
    myPlayerId !== null
      ? soloRanked.slice(3).find(({ player }) => player.id === myPlayerId)
      : undefined;
  const visibleSolo = mySoloRow ? [...topSolo, mySoloRow] : topSolo;
  const visibleSquads = sortedSquads.slice(0, 3);

  const featured = view.featuredChain;
  const featuredDrawing = featured
    ? featured.entries.find(
        (entry) =>
          (entry.kind === "draw" || entry.kind === "redraw") &&
          !entry.hiddenByMod &&
          !entry.timedOut &&
          (entry.drawing?.strokes.length ?? 0) > 0,
      )?.drawing ?? null
    : null;
  const featuredCaption = featured
    ? (featured.entries.find(
        (entry) =>
          entry.kind === "interpret" && !entry.hiddenByMod && !entry.timedOut,
      )?.caption ?? null)
    : null;

  return (
    <div className="dd-stack" style={{ gap: 8 }}>
      <section
        className="dd-card dd-pop"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          padding: "10px 12px",
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 38,
            height: 38,
            borderRadius: "50%",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            background: scoreless
              ? "var(--dd-card-alt)"
              : "var(--dd-gold-soft)",
            color: scoreless ? "var(--dd-muted)" : "var(--dd-gold-ink)",
            border: "2px solid var(--dd-border-strong)",
            flexShrink: 0,
          }}
        >
          <Trophy size={20} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <span className="dd-eyebrow">Final Podium · Doodle Drift</span>
          <h2
            className="dd-display dd-wrap"
            style={{ margin: 0, fontSize: 18, fontWeight: 900, lineHeight: 1.1 }}
          >
            {titleText}
          </h2>
          <div className="dd-card-sub" style={{ fontSize: 11.5 }}>
            {topScore <= 0 ? (
              "Nobody scored this match"
            ) : (
              <>
                {squadMode ? "Winning squad" : "Champion"} ·{" "}
                <strong className="dd-tabular">{topScore} pts</strong>
              </>
            )}
            {view.rematchNumber > 0 ? (
              <span>
                {" "}
                · Match {view.rematchNumber + 1}
              </span>
            ) : null}
          </div>
        </div>
      </section>

      {isGm ? (
        <div className="dd-stack" style={{ gap: 4 }}>
          <button
            type="button"
            className="dd-btn dd-btn-primary"
            disabled={!canRematch}
            onClick={() => dispatch({ type: "gm_rematch" })}
            style={{ width: "100%", minHeight: 44, fontSize: 14.5 }}
          >
            <RotateCw size={16} aria-hidden="true" /> Play Again
          </button>
          {!canRematch ? (
            <div className="dd-card-sub" role="status" style={{ textAlign: "center" }}>
              Need at least {rematchMinPlayers} connected players for a rematch.
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className="dd-card"
          role="status"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            padding: "7px 10px",
          }}
        >
          <Hourglass size={15} aria-hidden="true" />
          <span className="dd-card-sub dd-wrap" style={{ color: "var(--dd-ink)" }}>
            Waiting for the host to start a rematch...
          </span>
        </div>
      )}

      {squadMode ? (
        <section className="dd-card" style={{ gap: 6, padding: "10px 12px" }}>
          <div className="dd-spread">
            <h3 className="dd-card-title" style={{ fontSize: 14 }}>
              Squad Standings
            </h3>
            <span className="dd-eyebrow">Top {Math.min(3, sortedSquads.length)}</span>
          </div>
          <div className="dd-stack" style={{ gap: 4 }}>
            {visibleSquads.map((team, index) => {
              const rank = squadRanks[index] ?? index + 1;
              return (
              <div
                key={team.teamIndex}
                className="dd-card"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  padding: "6px 10px",
                  boxShadow: "none",
                }}
              >
                <span
                  className="dd-tabular"
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 900,
                    border: "1px solid",
                    flexShrink: 0,
                    ...rankBadgeStyle(rank, scoreless),
                  }}
                >
                  {rank}
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 999,
                    background: team.colorHex,
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="dd-wrap" style={{ fontWeight: 800, fontSize: 12.5 }}>
                    {team.name}
                  </div>
                  <div className="dd-eyebrow dd-tabular" style={{ fontSize: 9.5 }}>
                    {team.chainsRecovered}/{team.chainsTotal} chains survived
                  </div>
                </div>
                <span
                  className="dd-display dd-tabular"
                  style={{ fontSize: 16, fontWeight: 900, flexShrink: 0 }}
                >
                  {team.score}
                  <span style={{ fontSize: 9.5, marginLeft: 2 }}>pts</span>
                </span>
              </div>
              );
            })}
            {sortedSquads.length > visibleSquads.length ? (
              <div className="dd-card-sub dd-tabular" style={{ fontSize: 11 }}>
                +{sortedSquads.length - visibleSquads.length} more{" "}
                {sortedSquads.length - visibleSquads.length === 1 ? "squad" : "squads"}
              </div>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="dd-card" style={{ gap: 6, padding: "10px 12px" }}>
          <div className="dd-spread">
            <h3 className="dd-card-title" style={{ fontSize: 14 }}>
              Solo Standings
            </h3>
            <span className="dd-eyebrow">Top {Math.min(3, soloRanked.length)}</span>
          </div>
          <div className="dd-stack" style={{ gap: 4 }}>
            {soloRanked.length === 0 ? (
              <span className="dd-card-sub">No scores recorded this match.</span>
            ) : (
              visibleSolo.map(({ player, rank }) => (
                <PlayerStandingRow
                  key={player.id}
                  player={player}
                  rank={rank}
                  scoreless={scoreless}
                  isMe={player.id === myPlayerId}
                />
              ))
            )}
            {soloRanked.length > topSolo.length && !mySoloRow ? (
              <div className="dd-card-sub dd-tabular" style={{ fontSize: 11 }}>
                +{soloRanked.length - topSolo.length} more{" "}
                {soloRanked.length - topSolo.length === 1 ? "doodler" : "doodlers"}
              </div>
            ) : null}
          </div>
        </section>
      )}

      <section className="dd-card" style={{ gap: 6, padding: "10px 12px" }}>
        <div className="dd-row" style={{ gap: 7 }}>
          <Award size={15} aria-hidden="true" />
          <h3 className="dd-card-title" style={{ fontSize: 14 }}>
            Comedy Awards
          </h3>
        </div>
        {view.awards.length === 0 ? (
          <span className="dd-card-sub">No comedy awards this round.</span>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
              minWidth: 0,
            }}
          >
            {view.awards.map((award) => (
              <div
                key={award.key}
                className="dd-card"
                style={{ padding: "6px 8px", gap: 2, boxShadow: "none" }}
              >
                <div className="dd-row" style={{ gap: 5 }}>
                  <span
                    aria-hidden="true"
                    style={{ color: "var(--dd-accent-strong)", display: "inline-flex", flexShrink: 0 }}
                  >
                    {awardIcon(award.key)}
                  </span>
                  <span
                    className="dd-eyebrow"
                    style={{
                      fontSize: 9,
                      letterSpacing: "0.06em",
                      flexShrink: 1,
                      minWidth: 0,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {award.title}
                  </span>
                </div>
                <div
                  className="dd-display dd-wrap"
                  style={{ fontSize: 13.5, fontWeight: 900, lineHeight: 1.12 }}
                >
                  {award.winnerName}
                </div>
                <div className="dd-card-sub dd-tabular" style={{ fontSize: 10.5 }}>
                  {award.stat}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {featured || view.podiumRecaps.length > 0 ? (
        <details className="dd-card" style={{ gap: 0, padding: "10px 12px" }}>
          <summary
            style={{
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13.5,
              fontWeight: 800,
              color: "var(--dd-ink)",
              listStyle: "none",
              minWidth: 0,
            }}
          >
            <ListChecks size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="dd-wrap">View Chain Recaps</span>
            <span className="dd-eyebrow dd-tabular" style={{ marginLeft: "auto" }}>
              {view.podiumRecaps.length}{" "}
              {view.podiumRecaps.length === 1 ? "chain" : "chains"}
            </span>
          </summary>
          <div className="dd-stack" style={{ gap: 8, marginTop: 8 }}>
      {featured ? (
        <section className="dd-card" style={{ gap: 8, padding: 12 }}>
          <div className="dd-spread" style={{ gap: 6 }}>
            <div className="dd-row" style={{ gap: 6 }}>
              <Star size={15} aria-hidden="true" />
              <h3 className="dd-card-title" style={{ fontSize: 15 }}>
                Featured Chain
              </h3>
            </div>
            <span className="dd-hud-chip dd-tabular">
              <Star size={11} aria-hidden="true" /> {featured.favoriteVoteCount}{" "}
              {featured.favoriteVoteCount === 1 ? "vote" : "votes"}
            </span>
          </div>
          <div className="dd-card-sub">
            Chain {featured.chainNumber}/{featured.totalChains} · started by{" "}
            {featured.ownerName}
          </div>
          {featuredDrawing ? (
            <div style={{ width: "100%", maxWidth: 150, margin: "0 auto", minWidth: 0 }}>
              <DoodleSvg drawing={featuredDrawing} ariaLabel="Featured chain sketch" />
            </div>
          ) : null}
          <div className="dd-speech-bubble" style={{ fontSize: 13 }}>
            <strong>Prompt:</strong> {featured.originalPrompt}
          </div>
          {featuredCaption ? (
            <div className="dd-speech-bubble" style={{ fontSize: 13 }}>
              <strong>Caption:</strong> {featuredCaption}
            </div>
          ) : null}
          <div className="dd-row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className={"dd-stamp" + (featured.survived ? " dd-stamp--jade" : "")}>
              {featured.survived ? (
                <Check size={12} aria-hidden="true" />
              ) : (
                <X size={12} aria-hidden="true" />
              )}
              {featured.survived ? "ORIGINAL SURVIVED!" : "TOTAL DRIFT!"}
            </span>
            {featured.finalGuessText ? (
              <span className="dd-hud-chip dd-wrap" style={{ whiteSpace: "normal" }}>
                Final guess: {featured.finalGuessText}
              </span>
            ) : null}
          </div>
        </section>
      ) : null}

      {view.podiumRecaps.length > 0 ? (
        <section className="dd-card" style={{ gap: 8, padding: 12 }}>
          <div className="dd-row" style={{ gap: 8 }}>
            <ListChecks size={16} aria-hidden="true" />
            <h3 className="dd-card-title" style={{ fontSize: 15 }}>
              Chain Recap
            </h3>
          </div>
          <div className="dd-stack" style={{ gap: 6 }}>
            {view.podiumRecaps.map((recap) => (
              <div
                key={recap.chainId}
                className="dd-card"
                style={{ padding: "8px 10px", gap: 3, boxShadow: "none" }}
              >
                <div className="dd-spread" style={{ gap: 6 }}>
                  <span className="dd-eyebrow dd-tabular">
                    Chain {recap.chainNumber}
                  </span>
                  <span
                    className={
                      "dd-stamp" + (recap.survived ? " dd-stamp--jade" : " dd-stamp--muted")
                    }
                    style={{ fontSize: 9.5, padding: "2px 6px" }}
                  >
                    {recap.survived ? "SURVIVED" : "DRIFTED"}
                  </span>
                </div>
                <div className="dd-wrap" style={{ fontSize: 12.5, fontWeight: 800 }}>
                  {recap.originalPrompt}
                </div>
                {recap.firstCaption ? (
                  <div
                    className="dd-wrap"
                    style={{ fontSize: 11.5, fontWeight: 600, color: "var(--dd-muted)" }}
                  >
                    Caption: {recap.firstCaption}
                  </div>
                ) : null}
                {recap.finalGuessText ? (
                  <div
                    className="dd-wrap"
                    style={{ fontSize: 11.5, fontWeight: 600, color: "var(--dd-muted)" }}
                  >
                    Final guess: {recap.finalGuessText}
                  </div>
                ) : null}
                <div className="dd-eyebrow dd-wrap dd-tabular" style={{ fontSize: 10 }}>
                  {recap.contributorNames.length > 0
                    ? recap.contributorNames.join(" · ")
                    : "No contributors"}
                  {recap.favoriteVoteCount > 0
                    ? " · " +
                      String(recap.favoriteVoteCount) +
                      (recap.favoriteVoteCount === 1 ? " vote" : " votes")
                    : ""}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function PlayerStandingRow({
  player,
  rank,
  isMe,
  scoreless = false,
}: {
  player: DoodleDriftView["players"][number];
  rank: number;
  isMe: boolean;
  scoreless?: boolean;
}) {
  return (
    <div
      className="dd-card"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        padding: "6px 10px",
        boxShadow: "none",
        ...(isMe
          ? {
              borderColor: "var(--dd-accent)",
              background: "var(--dd-accent-soft)",
            }
          : {}),
      }}
    >
      <span
        className="dd-tabular"
        style={{
          width: 22,
          height: 22,
          borderRadius: 7,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 900,
          border: "1px solid",
          flexShrink: 0,
          ...rankBadgeStyle(rank, scoreless),
        }}
      >
        {rank}
      </span>
      <DoodleAvatar
        colorId={player.avatarColor}
        iconId={player.avatarIcon}
        size={22}
      />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="dd-wrap" style={{ fontWeight: 800, fontSize: 12.5 }}>
          {player.nickname}
          {isMe ? " (you)" : ""}
        </div>
        <div className="dd-eyebrow dd-wrap dd-tabular" style={{ fontSize: 9.5 }}>
          {player.survivedCount} survived · {player.correctGuesses} exact
          {player.favoriteVotesReceived > 0
            ? " · " +
              String(player.favoriteVotesReceived) +
              (player.favoriteVotesReceived === 1 ? " vote" : " votes")
            : ""}
        </div>
      </div>
      <span
        className="dd-display dd-tabular"
        style={{ fontSize: 16, fontWeight: 900, flexShrink: 0 }}
      >
        {player.score}
        <span style={{ fontSize: 9.5, marginLeft: 2 }}>pts</span>
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PlayerView                                                                 */
/* -------------------------------------------------------------------------- */

export function PlayerView({
  view,
  self,
  timers,
  dispatch,
  serverNow,
  onOpenLeaderboard,
}: GameViewProps<DoodleDriftView, DoodleDriftAction>) {
  useDoodleDriftTheme();

  const isPlayingGm =
    self.kind === "participant" && self.isGm && self.gmMode === "playing";
  const isModeratingGm =
    self.kind === "participant" && self.isGm && self.gmMode === "moderating";

  const myPlayer =
    view.myPlayerId !== null
      ? (view.players.find((player) => player.id === view.myPlayerId) ?? null)
      : null;

  const activeStepPhase =
    view.phase === "draw" ||
    view.phase === "interpret" ||
    view.phase === "redraw" ||
    view.phase === "identify";

  const stepKind =
    view.currentStepIndex >= 0
      ? (view.relaySteps[view.currentStepIndex] ?? null)
      : null;

  const fallbackSec =
    view.phase === "premiere"
      ? view.config.premiereBeatSeconds
      : stepKind === "interpret"
        ? view.config.interpretSeconds
        : stepKind === "identify"
          ? view.config.identifySeconds
          : view.config.drawSeconds;

  const timerPhaseActive = activeStepPhase || view.phase === "premiere";
  const timer = useDoodleDriftTimer(
    timers,
    serverNow,
    view.activeTimerId,
    fallbackSec,
    timerPhaseActive,
    view.paused,
  );

  const showTimer =
    activeStepPhase || (view.phase === "premiere" && view.config.autoAdvancePremiere);

  const phaseChip =
    view.phase === "briefing"
      ? "Briefing"
      : view.phase === "premiere"
        ? "Premiere"
        : view.phase === "podium"
          ? "Final Podium"
          : String(view.currentStepIndex + 1) +
            "/" +
            String(Math.max(1, view.totalSteps)) +
            " · " +
            stepTitle(stepKind);

  let body: ReactNode;
  if (view.phase === "briefing") {
    body = (
      <BriefingPanel
        view={view}
        isPlayingGm={isPlayingGm}
        isModeratingGm={isModeratingGm}
        dispatch={dispatch}
      />
    );
  } else if (view.phase === "podium") {
    body = (
      <PodiumPanel
        view={view}
        isGm={isPlayingGm}
        myPlayerId={view.myPlayerId}
        dispatch={dispatch}
      />
    );
  } else if (view.phase === "premiere") {
    body = view.premiere ? (
      <PremierePanel
        view={view}
        premiere={view.premiere}
        gmControls={isPlayingGm}
        dispatch={dispatch}
      />
    ) : (
      <div className="dd-card" role="status">
        <span className="dd-card-sub">Warming up the premiere...</span>
      </div>
    );
  } else if (view.myTask) {
    const task = view.myTask;
    if (task.kind === "draw" || task.kind === "redraw") {
      body = (
        <DrawStep
          key={task.chainId + ":" + String(task.stepNumber) + ":" + task.kind}
          task={task}
          timer={timer}
          paused={view.paused}
          submittedCount={view.submittedCount}
          expectedCount={view.expectedCount}
          dispatch={dispatch}
        />
      );
    } else if (task.kind === "interpret") {
      body = (
        <InterpretStep
          key={task.chainId + ":" + String(task.stepNumber) + ":interpret"}
          task={task}
          paused={view.paused}
          submittedCount={view.submittedCount}
          expectedCount={view.expectedCount}
          dispatch={dispatch}
        />
      );
    } else {
      body = (
        <IdentifyStep
          key={task.chainId + ":" + String(task.stepNumber) + ":identify"}
          task={task}
          paused={view.paused}
          submittedCount={view.submittedCount}
          expectedCount={view.expectedCount}
          dispatch={dispatch}
        />
      );
    }
  } else {
    body = (
      <div className="dd-stack" style={{ gap: 10 }}>
        <div
          className="dd-card"
          role="status"
          style={{ alignItems: "center", textAlign: "center", gap: 8, padding: 14 }}
        >
          <Hourglass size={22} aria-hidden="true" />
          <div className="dd-wrap" style={{ fontSize: 14.5, fontWeight: 800 }}>
            {isModeratingGm
              ? "Moderating host — run the relay from the Host Console."
              : "Spectating this relay"}
          </div>
          <div className="dd-card-sub dd-wrap">
            {isModeratingGm
              ? "Players are sketching and sealing on their phones."
              : "Watch the sketches land on the Big Screen, then cheer on the premiere."}
          </div>
          <span className="dd-hud-chip dd-tabular">
            <CheckCircle2 size={12} aria-hidden="true" /> {view.submittedCount}/
            {view.expectedCount} sealed
          </span>
        </div>
        <section className="dd-card" style={{ gap: 8, padding: 12 }}>
          <div className="dd-spread">
            <span className="dd-eyebrow">Live progress</span>
            <span className="dd-eyebrow dd-tabular">
              {view.submittedCount}/{view.expectedCount} sealed
            </span>
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              minWidth: 0,
            }}
          >
            {view.players.map((player) => (
              <span
                key={player.id}
                className={
                  "dd-hud-chip" +
                  (player.submittedCurrentStep ? " dd-hud-chip--accent" : "")
                }
                style={{ padding: "3px 9px 3px 4px", fontSize: 12, maxWidth: "100%" }}
              >
                <DoodleAvatar
                  colorId={player.avatarColor}
                  iconId={player.avatarIcon}
                  size={20}
                />
                <span className="dd-wrap">{player.nickname}</span>
                {player.submittedCurrentStep ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Clock size={12} aria-hidden="true" />
                )}
              </span>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="dd-shell" style={{ gap: 8 }}>
      <header
        className="dd-hud"
        style={{ padding: "6px 10px", flexWrap: "nowrap", gap: 6 }}
      >
        <div
          className="dd-row"
          style={
            {
              gap: 5,
              flex: "1 1 auto",
              flexWrap: "nowrap",
              minWidth: 0,
              overflow: "hidden",
            }
          }
        >
          <span
            className="dd-hud-chip dd-hud-chip--accent dd-tabular"
            style={{ minWidth: 0, flexShrink: 1, overflow: "hidden", padding: "2px 8px" }}
          >
            {view.phase === "briefing" ? (
              <Sparkles size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
            ) : view.phase === "premiere" ? (
              <Layers size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
            ) : view.phase === "podium" ? (
              <Trophy size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
            ) : (
              <Clock size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
            )}
            <span
              style={{
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {phaseChip}
            </span>
          </span>
          {view.paused ? (
            <span className="dd-hud-chip" style={{ padding: "2px 8px", flexShrink: 0 }}>
              <Pause size={12} aria-hidden="true" /> Paused
            </span>
          ) : null}
        </div>
        <div className="dd-row" style={{ gap: 5, flexShrink: 0, flexWrap: "nowrap" }}>
          {showTimer ? (
            <TimerChip timer={timer} />
          ) : view.phase === "premiere" ? (
            <span className="dd-hud-chip" style={{ padding: "2px 8px" }}>
              <Hourglass size={12} aria-hidden="true" /> Manual
            </span>
          ) : null}
          {myPlayer ? (
            <span className="dd-hud-chip dd-tabular">
              <Star size={12} aria-hidden="true" /> {myPlayer.score} pts
            </span>
          ) : null}
          {onOpenLeaderboard ? (
            <button
              type="button"
              className="dd-btn dd-btn-ghost"
              onClick={onOpenLeaderboard}
              aria-label="Open leaderboard"
              title="Leaderboard"
              style={{
                width: 40,
                height: 40,
                minHeight: 40,
                padding: 0,
                flexShrink: 0,
              }}
            >
              <Trophy size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </header>

      {body}

      {isPlayingGm && (activeStepPhase || view.phase === "premiere") ? (
        <div
          className="dd-row"
          style={{
            justifyContent: "flex-end",
            gap: 6,
            flexWrap: "wrap",
            paddingTop: 2,
          }}
        >
          <button
            type="button"
            className="dd-btn dd-btn-ghost"
            disabled={view.phase === "premiere" && !view.config.autoAdvancePremiere}
            onClick={() => dispatch({ type: "gm_toggle_pause" })}
            style={{ minHeight: 40, padding: "7px 11px", fontSize: 12, borderRadius: 12 }}
          >
            {view.paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
            {view.paused ? "Resume" : "Pause"}
          </button>
          {activeStepPhase ? (
            <button
              type="button"
              className="dd-btn dd-btn-primary"
              disabled={view.paused || view.currentStepIndex < 0}
              onClick={() =>
                dispatch({
                  type: "gm_advance_step",
                  expectedStepIndex: view.currentStepIndex,
                })
              }
              style={{ minHeight: 40, padding: "7px 11px", fontSize: 12, borderRadius: 12 }}
            >
              <FastForward size={14} aria-hidden="true" /> Advance Step
            </button>
          ) : null}
          <ConfirmEndMatch dispatch={dispatch} />
        </div>
      ) : null}
    </div>
  );
}

export default PlayerView;

