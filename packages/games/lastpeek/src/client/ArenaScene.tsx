/**
 * Last Peek — First-Person Scope Viewport.
 *
 * Pure inline SVG scene (zero heavy dependencies, 60fps on mobile) looking
 * across the arena at the rival's 3-Window Cover Wall, wrapped with a tiny
 * pointer overlay for tap-or-drag aiming and an HTML layer for the rival's
 * operative avatar popping up on reveal.
 */

import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import type { AvatarColorId, AvatarIconId, LastPeekPaletteKey } from "@raucous/shared";
import { getAvatarColor } from "@raucous/shared";
import { Crosshair, Smile, Target, X, Zap } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import {
  DEFAULT_WINDOW_LABELS,
  WINDOW_LETTERS,
  formatWindowShort,
  type ArenaPublic,
  type LastPeekPlayerPublic,
  type WindowIndex,
} from "../shared/index.js";

/* -------------------------------------------------------------------------- */
/* Muted-safe WebAudio tactical SFX                                           */
/* -------------------------------------------------------------------------- */

export type TacticalSfxKind = "snap" | "lock" | "fire" | "hit" | "dodge" | "overcharge";

type AudioContextCtor = typeof AudioContext;

interface TacticalTone {
  freq: number;
  endFreq?: number;
  durationMs: number;
  delayMs?: number;
  type?: OscillatorType;
  gain?: number;
}

const TACTICAL_SFX: Record<TacticalSfxKind, readonly TacticalTone[]> = {
  snap: [{ freq: 920, endFreq: 700, durationMs: 42, type: "triangle", gain: 0.14 }],
  lock: [
    { freq: 520, durationMs: 70, type: "triangle", gain: 0.18 },
    { freq: 784, durationMs: 120, type: "triangle", gain: 0.2, delayMs: 65 },
  ],
  overcharge: [
    { freq: 440, durationMs: 70, type: "sawtooth", gain: 0.12 },
    { freq: 660, durationMs: 70, type: "sawtooth", gain: 0.14, delayMs: 60 },
    { freq: 880, durationMs: 70, type: "triangle", gain: 0.16, delayMs: 120 },
    { freq: 1320, durationMs: 150, type: "triangle", gain: 0.18, delayMs: 180 },
  ],
  fire: [
    { freq: 190, endFreq: 62, durationMs: 140, type: "sawtooth", gain: 0.22 },
    { freq: 1280, endFreq: 420, durationMs: 34, type: "square", gain: 0.1 },
  ],
  hit: [
    { freq: 1046.5, durationMs: 80, type: "sine", gain: 0.22 },
    { freq: 1318.5, durationMs: 90, type: "sine", gain: 0.2, delayMs: 65 },
    { freq: 440, endFreq: 190, durationMs: 170, type: "sawtooth", gain: 0.14, delayMs: 30 },
  ],
  dodge: [
    { freq: 430, endFreq: 250, durationMs: 170, type: "triangle", gain: 0.16 },
    { freq: 260, endFreq: 170, durationMs: 160, type: "triangle", gain: 0.12, delayMs: 110 },
  ],
};

let tacticalAudioCtx: AudioContext | null = null;

function getTacticalAudioContext(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    if (tacticalAudioCtx) return tacticalAudioCtx;
    const w = window as Window & { webkitAudioContext?: AudioContextCtor };
    const Ctor: AudioContextCtor | undefined = window.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    tacticalAudioCtx = new Ctor();
    return tacticalAudioCtx;
  } catch {
    return null;
  }
}

function isTacticalSoundMuted(): boolean {
  try {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem("raucous:v1:sound-muted") === "1";
  } catch {
    return false;
  }
}

/** Tiny synthesised combat SFX. Respects the app's mute key and never throws. */
export function playTacticalSfx(kind: TacticalSfxKind): void {
  try {
    if (isTacticalSoundMuted()) return;
    const ctx = getTacticalAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const tones = TACTICAL_SFX[kind] ?? TACTICAL_SFX.snap;
    const base = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(ctx.destination);

    let maxEndMs = 140;
    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = base + (tone.delayMs ?? 0) / 1000;
      const durationSec = Math.max(0.02, tone.durationMs / 1000);
      const end = start + durationSec;

      osc.type = tone.type ?? "sine";
      osc.frequency.setValueAtTime(Math.max(20, tone.freq), start);
      if (tone.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.endFreq), end);
      }

      const peak = Math.max(0.0001, tone.gain ?? 0.18);
      const attack = Math.min(0.012, durationSec / 3);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(end + 0.03);
      maxEndMs = Math.max(maxEndMs, (tone.delayMs ?? 0) + tone.durationMs + 80);
    }

    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        try {
          master.disconnect();
        } catch {
          /* ignore */
        }
      }, maxEndMs);
    }
  } catch {
    /* Audio is optional — gameplay never throws. */
  }
}

/* -------------------------------------------------------------------------- */
/* Scene geometry & palettes                                                  */
/* -------------------------------------------------------------------------- */

const VIEW_W = 390;
const VIEW_H = 292;
const WINDOW_W = 84;
const WINDOW_H = 92;
const WINDOW_TOP = 66;
const WINDOW_CENTER_Y = WINDOW_TOP + WINDOW_H / 2;

const WINDOW_CENTERS: readonly { x: number; y: number }[] = [
  { x: 92, y: WINDOW_CENTER_Y },
  { x: 195, y: WINDOW_CENTER_Y },
  { x: 298, y: WINDOW_CENTER_Y },
];

function windowCenter(idx: WindowIndex): { x: number; y: number } {
  return WINDOW_CENTERS[idx] ?? { x: 195, y: WINDOW_CENTER_Y };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function nearestWindowIndex(x: number): WindowIndex {
  let best: WindowIndex = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i += 1) {
    const center = WINDOW_CENTERS[i];
    if (!center) continue;
    const dist = Math.abs(x - center.x);
    if (dist < bestDist) {
      bestDist = dist;
      best = i as WindowIndex;
    }
  }
  return best;
}

function cornerBrackets(
  cx: number,
  halfW: number,
  top: number,
  bottom: number,
  arm: number,
): string {
  const left = cx - halfW;
  const right = cx + halfW;
  return [
    `M ${left} ${top + arm} L ${left} ${top} L ${left + arm} ${top}`,
    `M ${right - arm} ${top} L ${right} ${top} L ${right} ${top + arm}`,
    `M ${right} ${bottom - arm} L ${right} ${bottom} L ${right - arm} ${bottom}`,
    `M ${left + arm} ${bottom} L ${left} ${bottom} L ${left} ${bottom - arm}`,
  ].join(" ");
}

interface ScenePalette {
  variant: LastPeekPaletteKey;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  sun: string;
  sunGlow: string;
  far: string;
  mid: string;
  wall: string;
  wallShadow: string;
  wallTrim: string;
  wallCrack: string;
  frame: string;
  glassTop: string;
  glassBottom: string;
  sill: string;
  foreground: string;
  foregroundHi: string;
  accent: string;
  accent2: string;
  ambient: string;
}

const SCENE_PALETTES: Record<LastPeekPaletteKey, ScenePalette> = {
  rooftop: {
    variant: "rooftop",
    skyTop: "#141A33",
    skyMid: "#5A3A60",
    skyBottom: "#EF9A66",
    sun: "#FFD9A0",
    sunGlow: "#F7A46B",
    far: "#262C4B",
    mid: "#1B2038",
    wall: "#433C52",
    wallShadow: "#2E2839",
    wallTrim: "#6D6082",
    wallCrack: "#2A2438",
    frame: "#9B89A8",
    glassTop: "#1A1F36",
    glassBottom: "#0C0F1D",
    sill: "#2A2439",
    foreground: "#171226",
    foregroundHi: "#2C2440",
    accent: "#F7A45C",
    accent2: "#FFD9A0",
    ambient: "#D9C7F0",
  },
  courtyard: {
    variant: "courtyard",
    skyTop: "#1F3558",
    skyMid: "#8E6A70",
    skyBottom: "#F7C68B",
    sun: "#FFE2B0",
    sunGlow: "#F0AE74",
    far: "#3A4159",
    mid: "#2C2C43",
    wall: "#B9815A",
    wallShadow: "#855C40",
    wallTrim: "#E9C591",
    wallCrack: "#6E4A34",
    frame: "#7B563C",
    glassTop: "#2D2433",
    glassBottom: "#17121F",
    sill: "#6D4C36",
    foreground: "#2A1D18",
    foregroundHi: "#452F26",
    accent: "#FFD58A",
    accent2: "#E98A57",
    ambient: "#F4D9B4",
  },
  arcade: {
    variant: "arcade",
    skyTop: "#0F1B30",
    skyMid: "#244562",
    skyBottom: "#4E8190",
    sun: "#9CE8E0",
    sunGlow: "#4CC6C0",
    far: "#1E334A",
    mid: "#16273B",
    wall: "#293A52",
    wallShadow: "#1A2739",
    wallTrim: "#4E6E8C",
    wallCrack: "#182334",
    frame: "#7CA8C2",
    glassTop: "#12203A",
    glassBottom: "#080F1E",
    sill: "#1A293D",
    foreground: "#0D1626",
    foregroundHi: "#223550",
    accent: "#53E5D6",
    accent2: "#FF6FC8",
    ambient: "#A7E8F2",
  },
  harbor: {
    variant: "harbor",
    skyTop: "#112544",
    skyMid: "#365A82",
    skyBottom: "#F1A26B",
    sun: "#FFD9A4",
    sunGlow: "#F09A5C",
    far: "#2C4464",
    mid: "#1F3350",
    wall: "#3E5169",
    wallShadow: "#2A3A50",
    wallTrim: "#6D86A3",
    wallCrack: "#233248",
    frame: "#93AAC6",
    glassTop: "#16263F",
    glassBottom: "#0A1324",
    sill: "#263750",
    foreground: "#142236",
    foregroundHi: "#2B405C",
    accent: "#FFB66C",
    accent2: "#7FD3E8",
    ambient: "#CFE6F7",
  },
  neon: {
    variant: "neon",
    skyTop: "#0A081B",
    skyMid: "#221243",
    skyBottom: "#3E1C6C",
    sun: "#FF7AE0",
    sunGlow: "#B14FFF",
    far: "#1D1340",
    mid: "#140D2D",
    wall: "#1D1538",
    wallShadow: "#120C26",
    wallTrim: "#4A2F86",
    wallCrack: "#0D081D",
    frame: "#8D63F2",
    glassTop: "#170F36",
    glassBottom: "#070512",
    sill: "#140D2C",
    foreground: "#0A0718",
    foregroundHi: "#261A48",
    accent: "#FF52D9",
    accent2: "#3EF2FF",
    ambient: "#D9C4FF",
  },
  market: {
    variant: "market",
    skyTop: "#241830",
    skyMid: "#7A3A46",
    skyBottom: "#F39C5F",
    sun: "#FFDFA8",
    sunGlow: "#F09355",
    far: "#40293C",
    mid: "#2F1E2E",
    wall: "#6B3C33",
    wallShadow: "#4C2924",
    wallTrim: "#A9654D",
    wallCrack: "#3F211D",
    frame: "#D7A06C",
    glassTop: "#2A1D2B",
    glassBottom: "#160E18",
    sill: "#4A2822",
    foreground: "#22141A",
    foregroundHi: "#3E262F",
    accent: "#FFD166",
    accent2: "#E85D4A",
    ambient: "#FFE3B8",
  },
};

/* -------------------------------------------------------------------------- */
/* Backdrop decor per arena palette                                           */
/* -------------------------------------------------------------------------- */

function BackdropDecor({ p }: { p: ScenePalette }) {
  switch (p.variant) {
    case "rooftop":
      return (
        <g>
          <rect x={2} y={22} width={36} height={26} fill={p.far} />
          <rect x={44} y={12} width={24} height={36} fill={p.far} />
          <rect x={74} y={28} width={44} height={20} fill={p.far} />
          <rect x={124} y={18} width={30} height={30} fill={p.far} />
          <rect x={248} y={24} width={38} height={24} fill={p.far} />
          <rect x={292} y={14} width={28} height={34} fill={p.far} />
          <rect x={334} y={26} width={44} height={22} fill={p.far} />
          <rect x={50} y={18} width={5} height={6} fill={p.accent} opacity={0.7} />
          <rect x={60} y={26} width={4} height={5} fill={p.accent} opacity={0.5} />
          <rect x={300} y={20} width={5} height={5} fill={p.accent} opacity={0.65} />
          <rect x={132} y={24} width={4} height={5} fill={p.accent} opacity={0.55} />
          <line x1={28} y1={2} x2={28} y2={44} stroke={p.far} strokeWidth={2.5} />
          <line x1={20} y1={10} x2={36} y2={10} stroke={p.far} strokeWidth={2} />
          <line x1={22} y1={17} x2={34} y2={17} stroke={p.far} strokeWidth={2} />
          <line x1={326} y1={20} x2={322} y2={44} stroke={p.far} strokeWidth={2.5} />
          <line x1={350} y1={20} x2={354} y2={44} stroke={p.far} strokeWidth={2.5} />
          <rect x={322} y={6} width={32} height={16} rx={3} fill={p.far} />
          <polygon points="338,0 320,8 356,8" fill={p.far} />
        </g>
      );
    case "courtyard":
      return (
        <g>
          <path d="M148 46 L148 28 Q168 4 188 28 L188 46 Z" fill={p.far} />
          <rect x={200} y={20} width={26} height={26} fill={p.far} />
          <rect x={236} y={14} width={12} height={32} fill={p.far} />
          <polygon points="242,2 235,16 249,16" fill={p.far} />
          <rect x={54} y={24} width={70} height={22} fill={p.far} />
          <polygon points="62,44 72,14 82,44" fill={p.mid} />
          <polygon points="88,44 98,18 108,44" fill={p.mid} />
          <rect x={296} y={22} width={80} height={24} fill={p.far} />
          <path
            d="M0 14 Q90 30 180 18 Q270 6 390 22"
            fill="none"
            stroke={p.mid}
            strokeWidth={1.5}
          />
          {[40, 96, 152, 214, 274, 332, 378].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={i % 2 === 0 ? 19 : 16}
              r={3.1}
              fill={p.accent}
              opacity={0.92}
            />
          ))}
        </g>
      );
    case "arcade":
      return (
        <g>
          <rect x={0} y={18} width={44} height={28} fill={p.far} />
          <rect x={50} y={8} width={30} height={38} fill={p.far} />
          <rect x={86} y={24} width={52} height={22} fill={p.far} />
          <rect x={290} y={12} width={36} height={34} fill={p.far} />
          <rect x={332} y={22} width={58} height={24} fill={p.far} />
          <rect x={58} y={16} width={6} height={6} fill={p.accent} opacity={0.8} />
          <rect x={68} y={26} width={5} height={5} fill={p.accent2} opacity={0.75} />
          <rect x={300} y={20} width={6} height={6} fill={p.accent2} opacity={0.8} />
          <rect x={348} y={28} width={5} height={5} fill={p.accent} opacity={0.65} />
          <rect
            x={228}
            y={4}
            width={54}
            height={22}
            rx={5}
            fill="rgba(8,10,22,0.6)"
            stroke={p.accent2}
            strokeWidth={2}
          />
          <text
            x={255}
            y={19}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={900}
            fill={p.accent2}
            letterSpacing="1.4"
          >
            ARCADE
          </text>
          <rect
            x={132}
            y={10}
            width={40}
            height={16}
            rx={4}
            fill="rgba(8,10,22,0.6)"
            stroke={p.accent}
            strokeWidth={2}
          />
          <text
            x={152}
            y={21.5}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={900}
            fill={p.accent}
            letterSpacing="1.4"
          >
            PLAY
          </text>
        </g>
      );
    case "harbor":
      return (
        <g>
          <rect x={0} y={30} width={390} height={18} fill={p.mid} />
          <line x1={36} y1={2} x2={36} y2={44} stroke={p.far} strokeWidth={4} />
          <line x1={36} y1={8} x2={104} y2={8} stroke={p.far} strokeWidth={3.5} />
          <line x1={36} y1={18} x2={78} y2={8} stroke={p.far} strokeWidth={2} />
          <line x1={94} y1={8} x2={94} y2={26} stroke={p.far} strokeWidth={1.8} />
          <rect x={88} y={26} width={12} height={8} rx={1.5} fill={p.far} />
          <rect x={286} y={26} width={52} height={18} fill={p.far} />
          <rect x={292} y={12} width={44} height={14} fill={p.mid} />
          <rect x={344} y={18} width={44} height={26} fill={p.far} />
          <rect x={300} y={20} width={8} height={3} fill={p.accent} opacity={0.7} />
          <rect x={352} y={28} width={10} height={3} fill={p.accent2} opacity={0.6} />
          <path
            d="M120 38 H260 M138 42 H236"
            stroke={p.accent}
            strokeWidth={1.5}
            opacity={0.45}
            strokeLinecap="round"
          />
        </g>
      );
    case "neon":
      return (
        <g>
          <rect x={6} y={16} width={34} height={30} fill={p.far} />
          <rect x={46} y={4} width={28} height={42} fill={p.far} />
          <rect x={80} y={22} width={42} height={24} fill={p.far} />
          <rect x={252} y={10} width={30} height={36} fill={p.far} />
          <rect x={288} y={2} width={26} height={44} fill={p.far} />
          <rect x={320} y={20} width={64} height={26} fill={p.far} />
          <rect x={52} y={10} width={4} height={26} fill={p.accent2} opacity={0.85} />
          <rect x={62} y={14} width={4} height={20} fill={p.accent} opacity={0.85} />
          <rect x={294} y={8} width={4} height={30} fill={p.accent} opacity={0.9} />
          <rect x={304} y={14} width={4} height={22} fill={p.accent2} opacity={0.85} />
          <line x1={0} y1={38} x2={390} y2={38} stroke={p.accent} strokeWidth={1} opacity={0.35} />
          {[16, 110, 142, 178, 224, 356, 372].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={4 + ((i * 5) % 22)}
              r={1}
              fill="#FFFFFF"
              opacity={0.55}
            />
          ))}
        </g>
      );
    case "market":
      return (
        <g>
          <rect x={0} y={22} width={58} height={24} fill={p.far} />
          <rect x={64} y={12} width={42} height={34} fill={p.far} />
          <rect x={272} y={18} width={48} height={28} fill={p.far} />
          <rect x={326} y={10} width={64} height={36} fill={p.far} />
          <line x1={22} y1={6} x2={22} y2={44} stroke={p.mid} strokeWidth={2.5} />
          <line x1={368} y1={6} x2={368} y2={44} stroke={p.mid} strokeWidth={2.5} />
          <path
            d="M22 12 Q100 30 195 16 Q290 4 368 14"
            fill="none"
            stroke={p.mid}
            strokeWidth={1.5}
          />
          {[58, 96, 134, 172, 214, 252, 292, 330].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={i < 3 ? 20 + i * 2 : i < 6 ? 22 - (i - 3) * 2 : 16}
              r={3.3}
              fill={p.accent}
              opacity={0.92}
            />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <polygon
              key={i}
              points={`${i * 50},44 ${i * 50 + 25},30 ${i * 50 + 50},44`}
              fill={i % 2 === 0 ? p.accent2 : p.accent}
              opacity={0.72}
            />
          ))}
        </g>
      );
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Props                                                                      */
/* -------------------------------------------------------------------------- */

export interface ArenaRevealOutcome {
  aimWindow: WindowIndex;
  targetWindow: WindowIndex;
  hit: boolean;
  overcharged: boolean;
  pointsAwarded: number;
  targetName: string;
  targetAvatarColor: AvatarColorId | string;
  targetAvatarIcon: AvatarIconId | string;
}

export interface ArenaSceneProps {
  arena: ArenaPublic;
  mode: "aim" | "reveal";
  /** Selected rival (their overheated/hot windows are public knowledge). */
  target?: LastPeekPlayerPublic | null;
  /** Currently aimed window (controlled). */
  aimedWindow?: WindowIndex | null;
  /** Player's own cover choice, shown as a tiny HUD tag. */
  peekWindow?: WindowIndex | null;
  overchargeArmed?: boolean;
  interactive?: boolean;
  /** Rival's overheated window: aiming here is blocked with a warning. */
  blockedWindow?: WindowIndex | null;
  onAimWindowChange?: (windowIdx: WindowIndex) => void;
  onBlockedAim?: (windowIdx: WindowIndex) => void;
  reveal?: ArenaRevealOutcome | null;
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function ArenaScene({
  arena,
  mode,
  target = null,
  aimedWindow = null,
  peekWindow = null,
  overchargeArmed = false,
  interactive = true,
  blockedWindow = null,
  onAimWindowChange,
  onBlockedAim,
  reveal = null,
}: ArenaSceneProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const p = SCENE_PALETTES[arena.paletteKey] ?? SCENE_PALETTES.rooftop;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastAimedRef = useRef<WindowIndex | null>(aimedWindow);
  const lastBlockedRef = useRef<WindowIndex | null>(null);

  const [dragging, setDragging] = useState(false);
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);

  const isAim = mode === "aim";
  const canInteract = isAim && interactive;

  useEffect(() => {
    lastAimedRef.current = aimedWindow;
  }, [aimedWindow]);

  useEffect(() => {
    lastBlockedRef.current = null;
  }, [blockedWindow]);

  useEffect(() => {
    if (!canInteract) {
      setDragging(false);
      setDragPoint(null);
    }
  }, [canInteract]);

  const applyAim = useCallback(
    (idx: WindowIndex) => {
      if (!canInteract) return;
      if (blockedWindow !== null && idx === blockedWindow) {
        if (lastBlockedRef.current !== idx) {
          lastBlockedRef.current = idx;
          onBlockedAim?.(idx);
        }
        return;
      }
      lastBlockedRef.current = null;
      if (lastAimedRef.current === idx) return;
      lastAimedRef.current = idx;
      onAimWindowChange?.(idx);
      playTacticalSfx("snap");
    },
    [blockedWindow, canInteract, onAimWindowChange, onBlockedAim],
  );

  const pointFromEvent = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * VIEW_W;
    const y = ((clientY - rect.top) / rect.height) * VIEW_H;
    return { x: clamp(x, 6, VIEW_W - 6), y: clamp(y, 6, VIEW_H - 6) };
  }, []);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!canInteract) return;
      const pt = pointFromEvent(event.clientX, event.clientY);
      if (!pt) return;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* pointer capture is best-effort */
      }
      setDragging(true);
      setDragPoint(pt);
      applyAim(nearestWindowIndex(pt.x));
    },
    [applyAim, canInteract, pointFromEvent],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!canInteract || !dragging) return;
      const pt = pointFromEvent(event.clientX, event.clientY);
      if (!pt) return;
      setDragPoint(pt);
      if (pt.y >= 38 && pt.y <= 198) {
        applyAim(nearestWindowIndex(pt.x));
      }
    },
    [applyAim, canInteract, dragging, pointFromEvent],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!canInteract) return;
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        /* ignore */
      }
      const pt = pointFromEvent(event.clientX, event.clientY);
      if (pt) applyAim(nearestWindowIndex(pt.x));
      // Release the blocked-latch on pointer up so the next tap/Enter warns again.
      lastBlockedRef.current = null;
      setDragging(false);
      setDragPoint(null);
    },
    [applyAim, canInteract, pointFromEvent],
  );

  const handlePointerCancel = useCallback(() => {
    lastBlockedRef.current = null;
    setDragging(false);
    setDragPoint(null);
  }, []);

  /* --------------------------- Reticle position --------------------------- */

  const dragInBand =
    dragPoint !== null && dragPoint.y >= 38 && dragPoint.y <= 198;
  const snapWindowWhileDrag =
    dragPoint !== null ? nearestWindowIndex(dragPoint.x) : null;
  const dragBlocked =
    dragging &&
    dragInBand &&
    snapWindowWhileDrag !== null &&
    blockedWindow !== null &&
    snapWindowWhileDrag === blockedWindow;
  const reticle = useMemo(() => {
    if (isAim && dragging && dragPoint) {
      if (dragInBand && snapWindowWhileDrag !== null && !dragBlocked) {
        return windowCenter(snapWindowWhileDrag);
      }
      return dragPoint;
    }
    if (aimedWindow !== null) return windowCenter(aimedWindow);
    return { x: 195, y: 132 };
  }, [
    aimedWindow,
    dragBlocked,
    dragInBand,
    dragPoint,
    dragging,
    isAim,
    snapWindowWhileDrag,
  ]);

  const lockedOn = aimedWindow !== null && !(dragging && (!dragInBand || dragBlocked));
  const parallax = !isAim
    ? 0
    : dragPoint
      ? clamp((reticle.x - VIEW_W / 2) / (VIEW_W / 2), -1, 1)
      : aimedWindow !== null
        ? clamp((windowCenter(aimedWindow).x - VIEW_W / 2) / (VIEW_W / 2), -1, 1)
        : 0;

  /* ------------------------------ Rendering ------------------------------ */

  const labels = arena.windowLabels ?? DEFAULT_WINDOW_LABELS;
  const revealTargetCenter = reveal ? windowCenter(reveal.targetWindow) : null;
  const aimCenter = reveal
    ? windowCenter(reveal.aimWindow)
    : aimedWindow !== null
      ? windowCenter(aimedWindow)
      : null;
  const revealAvatarSwatch = reveal ? getAvatarColor(reveal.targetAvatarColor) : null;

  return (
    <div
      className={`lp-arena-stage${mode === "reveal" && reveal?.hit ? " lp-arena-stage--shake" : ""}`}
      role="group"
      aria-label={`${arena.name} first-person scope view in ${arena.location}`}
      ref={stageRef}
    >
      <svg
        className="lp-arena-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={`lpSky-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.skyTop} />
            <stop offset="52%" stopColor={p.skyMid} />
            <stop offset="100%" stopColor={p.skyBottom} />
          </linearGradient>
          <radialGradient id={`lpSun-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.sun} stopOpacity="0.95" />
            <stop offset="45%" stopColor={p.sunGlow} stopOpacity="0.4" />
            <stop offset="100%" stopColor={p.sunGlow} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`lpWall-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.wall} />
            <stop offset="100%" stopColor={p.wallShadow} />
          </linearGradient>
          <linearGradient id={`lpGlass-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.glassTop} />
            <stop offset="100%" stopColor={p.glassBottom} />
          </linearGradient>
          <radialGradient id={`lpVig-${uid}`} cx="50%" cy="46%" r="72%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <stop offset="62%" stopColor="#000000" stopOpacity="0" />
            <stop offset="100%" stopColor="#05050C" stopOpacity="0.62" />
          </radialGradient>
          <pattern
            id={`lpHazard-${uid}`}
            width="12"
            height="12"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="12" height="12" fill="rgba(24,12,8,0.62)" />
            <line x1="0" y1="0" x2="0" y2="12" stroke="#F5B24A" strokeWidth="5" opacity="0.62" />
          </pattern>
          <clipPath id={`lpClip0-${uid}`}>
            <rect x={windowCenter(0).x - WINDOW_W / 2} y={WINDOW_TOP} width={WINDOW_W} height={WINDOW_H} rx={4} />
          </clipPath>
          <clipPath id={`lpClip1-${uid}`}>
            <rect x={windowCenter(1).x - WINDOW_W / 2} y={WINDOW_TOP} width={WINDOW_W} height={WINDOW_H} rx={4} />
          </clipPath>
          <clipPath id={`lpClip2-${uid}`}>
            <rect x={windowCenter(2).x - WINDOW_W / 2} y={WINDOW_TOP} width={WINDOW_W} height={WINDOW_H} rx={4} />
          </clipPath>
        </defs>

        {/* 1. Sky */}
        <rect x={-12} y={-12} width={VIEW_W + 24} height={VIEW_H + 24} fill={`url(#lpSky-${uid})`} />
        <circle cx={322} cy={26} r={46} fill={`url(#lpSun-${uid})`} />
        <circle cx={322} cy={26} r={13} fill={p.sun} opacity={0.92} />

        {/* 2. Far backdrop silhouettes */}
        <g transform={`translate(${-parallax * 2.4} 0)`}>
          <BackdropDecor p={p} />
        </g>

        {/* 3. Rival's cover wall */}
        <g transform={`translate(${-parallax * 0.8} 0)`}>
          <rect x={-14} y={44} width={VIEW_W + 28} height={178} fill={`url(#lpWall-${uid})`} />
          {/* cornice + roofline */}
          <rect x={-14} y={38} width={VIEW_W + 28} height={11} fill={p.wallTrim} />
          <rect x={-14} y={48} width={VIEW_W + 28} height={3} fill={p.wallShadow} opacity={0.65} />
          {/* pilasters + baseboard */}
          <rect x={0} y={51} width={10} height={171} fill={p.wallShadow} opacity={0.6} />
          <rect x={380} y={51} width={10} height={171} fill={p.wallShadow} opacity={0.6} />
          <rect x={-14} y={203} width={VIEW_W + 28} height={19} fill={p.wallShadow} opacity={0.85} />
          <rect x={-14} y={203} width={VIEW_W + 28} height={2.5} fill={p.wallTrim} opacity={0.4} />

          {/* weathered cracks, drains and facade texture */}
          <g fill="none" stroke={p.wallCrack} strokeWidth={1.6} strokeLinecap="round" opacity={0.75}>
            <path d="M30 54 L36 68 L30 78 L38 92" />
            <path d="M358 96 L350 110 L357 122 L349 136" />
            <path d="M118 54 L124 64 L117 72" />
            <path d="M270 168 L278 178 L272 192" />
            <path d="M60 176 L70 182 L66 196" />
            <path d="M326 54 L333 66" />
          </g>
          <g stroke={p.wallShadow} strokeWidth={4} opacity={0.85}>
            <line x1={143.5} y1={50} x2={143.5} y2={203} />
            <line x1={246.5} y1={50} x2={246.5} y2={203} />
          </g>
          <g fill={p.wallTrim} opacity={0.55}>
            <rect x={140} y={72} width={7} height={4} rx={1} />
            <rect x={140} y={128} width={7} height={4} rx={1} />
            <rect x={243} y={72} width={7} height={4} rx={1} />
            <rect x={243} y={128} width={7} height={4} rx={1} />
          </g>
          {p.variant === "harbor" ? (
            <g opacity={0.14}>
              {Array.from({ length: 21 }, (_, i) => (
                <line
                  key={i}
                  x1={16 + i * 18}
                  y1={52}
                  x2={16 + i * 18}
                  y2={202}
                  stroke={p.wallShadow}
                  strokeWidth={2}
                />
              ))}
            </g>
          ) : null}
          {p.variant === "neon" ? (
            <rect x={-14} y={196} width={VIEW_W + 28} height={3} fill={p.accent} opacity={0.55} />
          ) : null}
          {p.variant === "arcade" ? (
            <rect
              x={-14}
              y={196}
              width={VIEW_W + 28}
              height={2.5}
              fill={p.accent2}
              opacity={0.5}
            />
          ) : null}
          {p.variant === "courtyard" ? (
            <g fill="none" stroke={p.wallTrim} strokeWidth={2} opacity={0.3}>
              <path d="M46 170 Q92 42 138 170" />
              <path d="M149 170 Q195 42 241 170" />
              <path d="M252 170 Q298 42 344 170" />
            </g>
          ) : null}
          {p.variant === "rooftop" ? (
            <g>
              <rect x={20} y={52} width={26} height={14} rx={2} fill={p.wallShadow} opacity={0.85} />
              <line x1={24} y1={56} x2={42} y2={56} stroke={p.wallTrim} strokeWidth={1.4} />
              <line x1={24} y1={60} x2={42} y2={60} stroke={p.wallTrim} strokeWidth={1.4} />
            </g>
          ) : null}
          {p.variant === "market" ? (
            <g opacity={0.5}>
              <rect x={34} y={52} width={4} height={26} fill={p.wallTrim} />
              <polygon points="26,52 46,52 42,76 30,76" fill={p.accent2} opacity={0.55} />
              <rect x={344} y={52} width={4} height={26} fill={p.wallTrim} />
              <polygon points="336,52 356,52 352,76 340,76" fill={p.accent} opacity={0.55} />
            </g>
          ) : null}

          {/* 3 windows */}
          {[0, 1, 2].map((rawIdx) => {
            const idx = rawIdx as WindowIndex;
            const cx = windowCenter(idx).x;
            const letter = WINDOW_LETTERS[idx] ?? "C";
            const labelRaw =
              labels[idx] ?? DEFAULT_WINDOW_LABELS[idx] ?? DEFAULT_WINDOW_LABELS[0];
            const label = labelRaw.length > 13 ? `${labelRaw.slice(0, 12)}…` : labelRaw;
            const isOverheated = isAim && target?.overheatedWindow === idx;
            const isHot = isAim && target?.hotWindow === idx;
            const isAimed = isAim && aimedWindow === idx;

            return (
              <g key={idx}>
                {/* Frame */}
                <rect
                  x={cx - WINDOW_W / 2 - 5}
                  y={WINDOW_TOP - 6}
                  width={WINDOW_W + 10}
                  height={WINDOW_H + 12}
                  rx={7}
                  fill={p.frame}
                />
                <rect
                  x={cx - WINDOW_W / 2 - 5}
                  y={WINDOW_TOP - 6}
                  width={WINDOW_W + 10}
                  height={WINDOW_H + 12}
                  rx={7}
                  fill="none"
                  stroke={p.wallShadow}
                  strokeWidth={2}
                  opacity={0.55}
                />
                {/* Opening */}
                <rect
                  x={cx - WINDOW_W / 2}
                  y={WINDOW_TOP}
                  width={WINDOW_W}
                  height={WINDOW_H}
                  rx={4}
                  fill={`url(#lpGlass-${uid})`}
                />
                {/* Interior hints: blind top, crates, depth */}
                <rect x={cx - WINDOW_W / 2} y={WINDOW_TOP} width={WINDOW_W} height={13} fill={p.wallShadow} opacity={0.78} />
                <line
                  x1={cx - WINDOW_W / 2}
                  y1={WINDOW_TOP + 14}
                  x2={cx + WINDOW_W / 2}
                  y2={WINDOW_TOP + 14}
                  stroke={p.frame}
                  strokeWidth={1}
                  opacity={0.35}
                />
                <rect x={cx - 28} y={WINDOW_TOP + 66} width={22} height={22} rx={2} fill={p.wallShadow} opacity={0.45} />
                <rect x={cx + 8} y={WINDOW_TOP + 72} width={20} height={16} rx={2} fill={p.wallShadow} opacity={0.38} />
                {/* Sill */}
                <rect x={cx - WINDOW_W / 2 - 10} y={WINDOW_TOP + WINDOW_H - 2} width={WINDOW_W + 20} height={8} rx={3} fill={p.sill} />
                <rect x={cx - WINDOW_W / 2 - 10} y={WINDOW_TOP + WINDOW_H - 2} width={WINDOW_W + 20} height={2.2} rx={1} fill={p.ambient} opacity={0.35} />
                {/* Overheated hazard */}
                {isOverheated ? (
                  <>
                    <g clipPath={`url(#lpClip${idx}-${uid})`}>
                      <rect
                        x={cx - WINDOW_W / 2}
                        y={WINDOW_TOP}
                        width={WINDOW_W}
                        height={WINDOW_H}
                        fill={`url(#lpHazard-${uid})`}
                        opacity={0.9}
                      />
                      <rect
                        className="lp-hazard"
                        x={cx - WINDOW_W / 2}
                        y={WINDOW_TOP}
                        width={WINDOW_W}
                        height={WINDOW_H}
                        fill="none"
                        stroke="#F5B24A"
                        strokeWidth={2.4}
                        strokeDasharray="8 6"
                        opacity={0.8}
                      />
                    </g>
                    <rect
                      x={cx - 34}
                      y={104}
                      width={68}
                      height={20}
                      rx={6}
                      fill="rgba(126,32,14,0.94)"
                      stroke="#FFC58F"
                      strokeWidth={1.2}
                    />
                    <text
                      x={cx}
                      y={117.5}
                      textAnchor="middle"
                      fontSize={9.2}
                      fontWeight={900}
                      fill="#FFF1E8"
                      letterSpacing="0.8"
                    >
                      BLOCKED
                    </text>
                    <g fill={p.ambient} opacity={0.34}>
                      <circle className="lp-smoke" cx={cx - 16} cy={60} r={7} />
                      <circle className="lp-smoke lp-smoke--b" cx={cx + 2} cy={56} r={9} />
                      <circle className="lp-smoke lp-smoke--c" cx={cx + 18} cy={59} r={6} />
                    </g>
                  </>
                ) : null}
                {/* Hot Bonus window */}
                {isHot ? (
                  <>
                    <rect
                      className="lp-hot-frame"
                      x={cx - WINDOW_W / 2 - 8}
                      y={WINDOW_TOP - 9}
                      width={WINDOW_W + 16}
                      height={WINDOW_H + 18}
                      rx={9}
                      fill="none"
                      stroke="#F5C24F"
                      strokeWidth={3.2}
                      style={{ filter: "drop-shadow(0 0 6px rgba(245,194,79,0.9))" }}
                    />
                    <rect
                      className="lp-hot-glow"
                      x={cx - WINDOW_W / 2}
                      y={WINDOW_TOP}
                      width={WINDOW_W}
                      height={WINDOW_H}
                      rx={4}
                      fill="none"
                      stroke="#FFD98A"
                      strokeWidth={1.6}
                      opacity={0.75}
                    />
                    <rect
                      x={cx + 8}
                      y={WINDOW_TOP + 4}
                      width={34}
                      height={16}
                      rx={8}
                      fill="#E7B235"
                      stroke="#8A6012"
                      strokeWidth={1.2}
                    />
                    <text
                      x={cx + 25}
                      y={WINDOW_TOP + 15.4}
                      textAnchor="middle"
                      fontSize={8.8}
                      fontWeight={900}
                      fill="#231A08"
                    >
                      +1/+2
                    </text>
                  </>
                ) : null}
                {/* Aim lock corner brackets */}
                {isAimed ? (
                  <path
                    d={cornerBrackets(cx, WINDOW_W / 2 + 12, WINDOW_TOP - 13, WINDOW_TOP + WINDOW_H + 16, 13)}
                    fill="none"
                    stroke={overchargeArmed ? "#FFC45C" : "#FFE7B8"}
                    strokeWidth={3}
                    strokeLinecap="round"
                    className="lp-reticle-lock"
                    style={{
                      filter: overchargeArmed
                        ? "drop-shadow(0 0 6px rgba(255,150,60,0.95))"
                        : "drop-shadow(0 0 4px rgba(255,210,140,0.7))",
                    }}
                  />
                ) : null}
                {/* Window letter + arena label */}
                <rect
                  x={cx - 13}
                  y={170}
                  width={26}
                  height={16}
                  rx={5}
                  fill={p.wallShadow}
                  stroke={p.frame}
                  strokeWidth={1.2}
                />
                <text
                  x={cx}
                  y={182}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={900}
                  fill="#FFF8EC"
                >
                  {letter}
                </text>
                <text
                  x={cx}
                  y={198}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={700}
                  fill={p.ambient}
                >
                  {label}
                </text>
              </g>
            );
          })}
        </g>

        {/* 4. First-person foreground cover + sight silhouette */}
        <g transform={`translate(${parallax * 1.5} 0)`}>
          <rect x={-16} y={220} width={VIEW_W + 32} height={86} fill={p.foreground} />
          <rect x={-16} y={216} width={VIEW_W + 32} height={9} fill={p.foregroundHi} opacity={0.72} />
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse
              key={i}
              cx={12 + i * 53}
              cy={223}
              rx={30}
              ry={12}
              fill={p.foregroundHi}
              opacity={0.85}
            />
          ))}
          <path
            d="M 174 292 L 181 255 L 191 252 L 195 241 L 199 252 L 209 255 L 216 292 Z"
            fill="#0B0912"
            opacity={0.88}
          />
          <rect x={188} y={268} width={14} height={26} rx={3} fill="#1C1724" opacity={0.9} />
          <rect x={191} y={274} width={8} height={14} rx={2} fill="#0B0912" opacity={0.85} />
        </g>

        {/* 5. Reveal tracer, muzzle flash & impact */}
        {mode === "reveal" && reveal && aimCenter ? (
          <g
            key={`reveal-${reveal.aimWindow}-${reveal.targetWindow}-${reveal.hit ? "h" : "m"}-${reveal.overcharged ? "o" : "n"}`}
          >
            <g className="lp-muzzle-flash">
              <circle cx={195} cy={278} r={30} fill={reveal.overcharged ? "#FFB347" : "#FFD37A"} opacity={0.55} />
              <circle cx={195} cy={278} r={16} fill="#FFF8E4" opacity={0.95} />
              <polygon
                points="195,246 202,268 224,260 206,278 222,294 195,286 168,294 184,278 166,260 188,268"
                fill={reveal.overcharged ? "#FFB347" : "#FFD37A"}
              />
            </g>
            <line
              className={`lp-tracer-beam ${reveal.hit ? "lp-tracer-beam--hit" : "lp-tracer-beam--miss"}`}
              x1={195}
              y1={280}
              x2={aimCenter.x}
              y2={aimCenter.y}
              stroke={reveal.hit ? (reveal.overcharged ? "#FFC24D" : "#FFE28A") : "#E6D9C4"}
              strokeWidth={reveal.hit ? 4.5 : 3}
              strokeLinecap="round"
            />
            {reveal.hit ? (
              <g>
                <circle
                  className="lp-impact-ring"
                  cx={aimCenter.x}
                  cy={aimCenter.y}
                  r={38}
                  fill="none"
                  stroke={reveal.overcharged ? "#FFC24D" : "#FFE28A"}
                  strokeWidth={3.5}
                />
                <circle
                  className="lp-impact-ring lp-impact-ring--b"
                  cx={aimCenter.x}
                  cy={aimCenter.y}
                  r={34}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <circle
                  className="lp-impact-ring lp-impact-ring--c"
                  cx={aimCenter.x}
                  cy={aimCenter.y}
                  r={30}
                  fill="none"
                  stroke="#FF8A4C"
                  strokeWidth={2.5}
                />
                <g
                  className="lp-shatter"
                  stroke="#FFF4D8"
                  strokeWidth={2}
                  strokeLinecap="round"
                >
                  <line x1={aimCenter.x - 18} y1={aimCenter.y - 14} x2={aimCenter.x - 36} y2={aimCenter.y - 30} />
                  <line x1={aimCenter.x + 16} y1={aimCenter.y - 18} x2={aimCenter.x + 34} y2={aimCenter.y - 36} />
                  <line x1={aimCenter.x - 22} y1={aimCenter.y + 12} x2={aimCenter.x - 42} y2={aimCenter.y + 26} />
                  <line x1={aimCenter.x + 20} y1={aimCenter.y + 16} x2={aimCenter.x + 40} y2={aimCenter.y + 32} />
                  <line x1={aimCenter.x} y1={aimCenter.y - 22} x2={aimCenter.x - 2} y2={aimCenter.y - 44} />
                  <line x1={aimCenter.x + 12} y1={aimCenter.y + 6} x2={aimCenter.x + 30} y2={aimCenter.y + 12} />
                  <line x1={aimCenter.x - 12} y1={aimCenter.y - 4} x2={aimCenter.x - 30} y2={aimCenter.y - 8} />
                </g>
                <circle
                  className="lp-impact-spark"
                  cx={aimCenter.x}
                  cy={aimCenter.y}
                  r={15}
                  fill="#FFFDF4"
                />
                {reveal.overcharged ? (
                  <g fill="#FFB347">
                    {[
                      [-30, -12],
                      [26, -22],
                      [18, 26],
                      [-24, 20],
                      [-4, -38],
                      [34, 4],
                    ].map((pt, i) => (
                      <circle
                        key={i}
                        className="lp-impact-spark"
                        cx={aimCenter.x + (pt[0] ?? 0)}
                        cy={aimCenter.y + (pt[1] ?? 0)}
                        r={3.2}
                      />
                    ))}
                  </g>
                ) : null}
              </g>
            ) : (
              <g>
                <g className="lp-impact-spark" stroke="#FFE3A6" strokeWidth={2.2} strokeLinecap="round">
                  <line x1={aimCenter.x - 8} y1={aimCenter.y - 10} x2={aimCenter.x - 24} y2={aimCenter.y - 24} />
                  <line x1={aimCenter.x + 10} y1={aimCenter.y - 8} x2={aimCenter.x + 22} y2={aimCenter.y - 26} />
                  <line x1={aimCenter.x - 12} y1={aimCenter.y + 12} x2={aimCenter.x - 28} y2={aimCenter.y + 22} />
                  <line x1={aimCenter.x + 8} y1={aimCenter.y + 14} x2={aimCenter.x + 22} y2={aimCenter.y + 28} />
                </g>
                <circle
                  className="lp-impact-spark"
                  cx={aimCenter.x}
                  cy={aimCenter.y}
                  r={9}
                  fill="rgba(255,245,220,0.55)"
                />
                {revealTargetCenter ? (
                  <rect
                    x={revealTargetCenter.x - WINDOW_W / 2 - 4}
                    y={WINDOW_TOP - 4}
                    width={WINDOW_W + 8}
                    height={WINDOW_H + 8}
                    rx={5}
                    fill="none"
                    stroke="#FFE28A"
                    strokeWidth={2}
                    opacity={0.45}
                  />
                ) : null}
              </g>
            )}
          </g>
        ) : null}

        {/* 6. Scope vignette + frame */}
        <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill={`url(#lpVig-${uid})`} pointerEvents="none" />
        <path
          d="M6 28 L6 6 L28 6 M362 6 L384 6 L384 28 M384 264 L384 286 L362 286 M28 286 L6 286 L6 264"
          fill="none"
          stroke="rgba(255,240,215,0.45)"
          strokeWidth={1.6}
          pointerEvents="none"
        />

        {/* 7. Aim reticle */}
        {isAim ? (
          <g pointerEvents="none">
            <line
              className="lp-laser-line"
              x1={195}
              y1={286}
              x2={reticle.x}
              y2={reticle.y}
              stroke={overchargeArmed ? "#FFB347" : "#FFE8C2"}
              strokeWidth={overchargeArmed ? 2 : 1.2}
              opacity={overchargeArmed ? 0.75 : 0.5}
            />
            <g
              transform={`translate(${reticle.x} ${reticle.y})`}
              className={overchargeArmed ? "lp-reticle-overcharge" : undefined}
            >
              {overchargeArmed ? (
                <>
                  <circle
                    r={27}
                    fill="none"
                    stroke="#FFB347"
                    strokeWidth={1.8}
                    strokeDasharray="4 5"
                    opacity={0.85}
                  />
                  <circle r={21} fill="none" stroke="#FF6B3A" strokeWidth={2.2} opacity={0.9} />
                </>
              ) : null}
              <circle
                className={lockedOn ? "lp-reticle-lock" : undefined}
                r={17}
                fill="none"
                stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                strokeWidth={2}
              />
              <circle r={2.2} fill={overchargeArmed ? "#FF7A3D" : "#FFE8C2"} />
              <line
                x1={0}
                y1={-25}
                x2={0}
                y2={-13}
                stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                strokeWidth={2}
                strokeLinecap="round"
              />
              <line
                x1={0}
                y1={13}
                x2={0}
                y2={25}
                stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                strokeWidth={2}
                strokeLinecap="round"
              />
              <line
                x1={-25}
                y1={0}
                x2={-13}
                y2={0}
                stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                strokeWidth={2}
                strokeLinecap="round"
              />
              <line
                x1={13}
                y1={0}
                x2={25}
                y2={0}
                stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                strokeWidth={2}
                strokeLinecap="round"
              />
              {lockedOn ? (
                <circle
                  r={3.6}
                  fill="none"
                  stroke={overchargeArmed ? "#FFD27A" : "#FFE8C2"}
                  strokeWidth={1.4}
                />
              ) : null}
            </g>
          </g>
        ) : null}
      </svg>

      {/* HTML HUD overlay */}
      <div className="lp-arena-topbar">
        <span className="lp-arena-pill">
          <Crosshair size={12} />
          <span className="lp-ellipsis" style={{ fontWeight: 800 }}>
            {target ? target.nickname : arena.name}
          </span>
        </span>
        <span
          style={{
            display: "inline-flex",
            gap: 5,
            flexWrap: "wrap",
            justifyContent: "flex-end",
            minWidth: 0,
            maxWidth: "100%",
          }}
        >
          {isAim && overchargeArmed ? (
            <span className="lp-arena-pill lp-arena-pill--ember">
              <Zap size={12} /> +4 OVERCHARGE
            </span>
          ) : null}
          {isAim ? (
            dragBlocked ? (
              <span className="lp-arena-pill lp-arena-pill--ember">OVERHEATED · BLOCKED</span>
            ) : (
              <span className="lp-arena-pill">
                {aimedWindow !== null
                  ? `LOCK ${WINDOW_LETTERS[aimedWindow] ?? ""} · ${formatWindowShort(aimedWindow, arena).slice(0, 10)}`
                  : "TAP / DRAG TO AIM"}
              </span>
            )
          ) : null}
          {!isAim && reveal ? (
            <span
              className={`lp-arena-pill ${reveal.hit ? "lp-arena-pill--jade" : "lp-arena-pill--gold"}`}
            >
              {reveal.hit ? "HIT CONFIRMED" : "SHOT RESOLVED"}
            </span>
          ) : null}
        </span>
      </div>

      {isAim && peekWindow !== null ? (
        <span className="lp-arena-cover-tag">
          COVER · {WINDOW_LETTERS[peekWindow] ?? ""}{" "}
          {formatWindowShort(peekWindow, arena).slice(0, 10)}
        </span>
      ) : null}

      {mode === "reveal" && reveal ? (
        <div
          role="status"
          aria-live="polite"
          className={`lp-arena-stamp ${
            reveal.hit
              ? reveal.overcharged
                ? "lp-arena-stamp--overcharge"
                : "lp-arena-stamp--hit"
              : "lp-arena-stamp--miss"
          }`}
        >
          {reveal.hit ? (
            reveal.overcharged ? (
              <Zap size={20} />
            ) : (
              <Target size={20} />
            )
          ) : (
            <X size={20} />
          )}
          {reveal.hit
            ? reveal.overcharged
              ? `OVERCHARGE HIT +${reveal.pointsAwarded > 0 ? reveal.pointsAwarded : 4}`
              : `DIRECT HIT +${reveal.pointsAwarded > 0 ? reveal.pointsAwarded : 2}`
            : "MISSED"}
        </div>
      ) : null}

      {mode === "reveal" && reveal && revealTargetCenter && revealAvatarSwatch ? (
        <div
          className="lp-arena-avatar-slot"
          style={{
            left: `${(revealTargetCenter.x / VIEW_W) * 100}%`,
            top: `${(WINDOW_CENTER_Y / VIEW_H) * 100}%`,
          }}
        >
          <span
            className={`lp-arena-avatar-pop${reveal.hit ? " lp-arena-avatar-pop--hit" : ""}`}
            style={{ background: revealAvatarSwatch.hex }}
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
              <OperativeAvatarSvg id={reveal.targetAvatarIcon} />
            </span>
          </span>
          {!reveal.hit ? (
            <span className="lp-arena-smirk">
              <Smile size={11} /> SAFE
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Interactive pointer layer (aim only) */}
      <div
        className={`lp-arena-overlay${
          canInteract ? "" : isAim ? " lp-arena-overlay--disabled" : " lp-arena-overlay--static"
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        {isAim
          ? [0, 1, 2].map((raw) => {
              const idx = raw as WindowIndex;
              const center = windowCenter(idx);
              const label = formatWindowShort(idx, arena);
              const letter = WINDOW_LETTERS[idx] ?? "";
              const isBlocked = blockedWindow !== null && idx === blockedWindow;
              return (
                <button
                  key={idx}
                  type="button"
                  className="lp-aim-hotspot"
                  disabled={!canInteract}
                  aria-disabled={isBlocked}
                  aria-label={`Aim at ${label} window (${letter})${
                    isBlocked ? " (blocked — overheated)" : ""
                  }`}
                  aria-pressed={aimedWindow === idx}
                  style={{
                    left: `${((center.x - 48) / VIEW_W) * 100}%`,
                    top: `${((WINDOW_TOP - 10) / VIEW_H) * 100}%`,
                    width: `${(96 / VIEW_W) * 100}%`,
                    height: `${((WINDOW_H + 24) / VIEW_H) * 100}%`,
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isBlocked) {
                      // Direct hotspot taps/Enters always re-warn, even on repeated presses.
                      lastBlockedRef.current = idx;
                      onBlockedAim?.(idx);
                      return;
                    }
                    applyAim(idx);
                  }}
                />
              );
            })
          : null}
      </div>
    </div>
  );
}

export const LastPeekArenaScene = ArenaScene;
export default ArenaScene;
