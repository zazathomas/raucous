import { getAvatarColor } from "@raucous/shared";
import type { ReactionKind } from "@raucous/shared";
import { Crown, Flame, Laugh, ShieldAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType, CSSProperties, JSX, SVGProps } from "react";

import type { RoomReactionEvent } from "../hooks/useRoomSocket";
import { hapticTap } from "../lib/haptics";
import { AvatarBadge } from "./ui";

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Custom Two-Hands Clapping icon (Lucide stroke-matched)                     */
/* -------------------------------------------------------------------------- */

interface ReactionIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number | string;
  style?: CSSProperties;
}

function ClappingHandsIcon({
  size = 24,
  strokeWidth = 2.2,
  className,
  style,
  ...rest
}: ReactionIconProps): JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      {...rest}
    >
      {/* Bold clap impact rays */}
      <path d="M5 4 7 6.5" />
      <path d="M11 2v3" />
      <path d="M17.5 4 15.5 6.5" />
      {/* Back hand peeking top-right */}
      <path d="m11.5 9.5 3.6-3.6a1.6 1.6 0 0 1 2.3 2.3l-1.9 1.9" />
      <path d="m14.8 10.6 2.6-2.6a1.6 1.6 0 0 1 2.3 2.3l-3.2 3.2" />
      {/* Front clapping hand */}
      <path d="m15.2 13.4 2.1-2.1a1.6 1.6 0 0 1 2.3 2.3l-5.2 5.2a5.5 5.5 0 0 1-7.8 0l-.8-.8a5.5 5.5 0 0 1 0-7.8l3.5-3.5a1.6 1.6 0 0 1 2.3 2.3l-2.2 2.2" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Reaction definitions                                                       */
/* -------------------------------------------------------------------------- */

export interface ReactionDef {
  kind: ReactionKind;
  icon: ComponentType<ReactionIconProps>;
  label: string;
  accent: string;
}

export const REACTION_DEFS: Record<ReactionKind, ReactionDef> = {
  fire: { kind: "fire", icon: Flame, label: "FIRE!", accent: "#E05A47" },
  laugh: { kind: "laugh", icon: Laugh, label: "DEAD!", accent: "#E6A23C" },
  cap: { kind: "cap", icon: ShieldAlert, label: "CAP!", accent: "#3B6FD8" },
  clap: { kind: "clap", icon: ClappingHandsIcon, label: "CLAP!", accent: "#4E9A6F" },
  shock: { kind: "shock", icon: Zap, label: "NO WAY!", accent: "#9B59B6" },
  crown: { kind: "crown", icon: Crown, label: "MVP!", accent: "#D4962A" },
};

export const REACTION_KINDS: readonly ReactionKind[] = [
  "fire",
  "laugh",
  "cap",
  "clap",
  "shock",
  "crown",
];

const REACT_DEBOUNCE_MS = 280;
const REACTION_BURST_LIMIT = 3;
const REACTION_BURST_WINDOW_MS = 1000;
const REACTION_COOLDOWN_HINT_MS = 600;

/* -------------------------------------------------------------------------- */
/* ReactionBar — 6-button pill strip for phones                               */
/* -------------------------------------------------------------------------- */

export interface ReactionBarProps {
  onReact: (kind: ReactionKind) => void;
  compact?: boolean;
  className?: string;
}

export function ReactionBar({
  onReact,
  compact = false,
  className,
}: ReactionBarProps): JSX.Element {
  const [popped, setPopped] = useState<ReactionKind | null>(null);
  const [coolingDown, setCoolingDown] = useState(false);
  const lastSentRef = useRef<Map<ReactionKind, number>>(new Map());
  const burstRef = useRef<number[]>([]);
  const popTimerRef = useRef<number | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
      }
    };
  }, []);

  const showCooldown = useCallback(() => {
    setCoolingDown(true);
    if (cooldownTimerRef.current !== null) {
      window.clearTimeout(cooldownTimerRef.current);
    }
    cooldownTimerRef.current = window.setTimeout(() => {
      cooldownTimerRef.current = null;
      setCoolingDown(false);
    }, REACTION_COOLDOWN_HINT_MS);
  }, []);

  const handlePress = useCallback(
    (kind: ReactionKind) => {
      const now = Date.now();
      const recent = burstRef.current.filter((stamp) => now - stamp < REACTION_BURST_WINDOW_MS);
      burstRef.current = recent;
      if (recent.length >= REACTION_BURST_LIMIT) {
        showCooldown();
        return;
      }
      const last = lastSentRef.current.get(kind) ?? 0;
      if (now - last < REACT_DEBOUNCE_MS) return;
      lastSentRef.current.set(kind, now);
      recent.push(now);

      hapticTap();
      setPopped(kind);
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
      popTimerRef.current = window.setTimeout(() => {
        popTimerRef.current = null;
        setPopped((current) => (current === kind ? null : current));
      }, 320);

      onReact(kind);
    },
    [onReact, showCooldown],
  );

  return (
    <div className={cn("w-full space-y-1.5", className)}>
      <div
        role="group"
        aria-label="Send a reaction"
        aria-busy={coolingDown}
        className={cn(
          "grid w-full grid-cols-6 gap-1.5 transition-opacity",
          coolingDown && "opacity-60 saturate-50",
        )}
      >
        {REACTION_KINDS.map((kind) => {
          const def = REACTION_DEFS[kind];
          const Icon = def.icon;
          const isPopped = popped === kind;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => handlePress(kind)}
              aria-label={def.label}
              className={cn(
                "relative flex min-h-[42px] min-w-0 select-none flex-col items-center justify-center gap-0.5 rounded-xl border bg-card px-1 py-1 text-ink transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 active:scale-95",
                compact && "gap-0 rounded-lg",
                isPopped && "animate-pop scale-105",
              )}
              style={{
                borderColor: isPopped ? def.accent : undefined,
                backgroundColor: isPopped ? def.accent + "1F" : undefined,
                boxShadow: isPopped ? "0 0 0 2px " + def.accent + "55" : undefined,
              }}
            >
              <Icon
                className="h-4 w-4 shrink-0"
                style={{ color: def.accent }}
                strokeWidth={2.4}
                aria-hidden="true"
              />
              {!compact ? (
                <span className="max-w-full truncate text-[9px] font-extrabold uppercase leading-none tracking-tight text-stone">
                  {def.label}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <p
        role="status"
        aria-live="polite"
        className={cn(
          "text-center text-xs font-semibold text-stone transition-opacity",
          coolingDown ? "opacity-100" : "h-0 overflow-hidden opacity-0",
        )}
      >
        {coolingDown ? "Easy there — reactions recharging for a second." : ""}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* ReactionStageOverlay — floating chips + crowd hype meter                   */
/* -------------------------------------------------------------------------- */

const STYLE_ELEMENT_ID = "raucous-reaction-styles";

const REACTION_STYLE_CSS = `
@keyframes raucous-reaction-rise {
  0% { opacity: 0; transform: translate3d(0, 26px, 0) scale(0.74); }
  12% { opacity: 1; transform: translate3d(0, 0, 0) scale(1.05); }
  24% { transform: translate3d(0, -6px, 0) scale(1); }
  78% { opacity: 1; transform: translate3d(0, -54px, 0) scale(1); }
  100% { opacity: 0; transform: translate3d(0, -96px, 0) scale(0.88); }
}
@keyframes raucous-hype-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.06); }
}
.raucous-reaction-chip {
  animation: raucous-reaction-rise 4.2s cubic-bezier(0.2, 0.8, 0.3, 1) both;
  will-change: transform, opacity;
}
.raucous-hype-pill {
  animation: raucous-hype-pulse 0.9s ease-in-out infinite;
  will-change: transform;
}
@media (prefers-reduced-motion: reduce) {
  .raucous-reaction-chip {
    animation: none !important;
    opacity: 1;
  }
  .raucous-hype-pill {
    animation: none !important;
  }
}
`;

function ensureReactionStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = REACTION_STYLE_CSS;
  document.head.appendChild(style);
}

function stableLane(id: string, lanes: number): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % lanes;
}

export interface ReactionStageOverlayProps {
  reactions: RoomReactionEvent[];
  mode?: "stage" | "phone";
}

const MAX_VISIBLE_CHIPS = 8;
const LANE_COUNT = 4;

export function ReactionStageOverlay({
  reactions,
  mode = "stage",
}: ReactionStageOverlayProps): JSX.Element | null {
  useEffect(() => {
    ensureReactionStyles();
  }, []);

  if (reactions.length === 0) return null;

  const isStage = mode === "stage";
  const showHype = isStage && reactions.length >= 4;
  const visible = reactions.slice(-MAX_VISIBLE_CHIPS);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-40 overflow-hidden",
        isStage && "text-[#FAF6EF]",
      )}
    >
      {showHype ? (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2">
          <div
            className="raucous-hype-pill font-display inline-flex items-center gap-2 whitespace-nowrap rounded-full border-2 px-4 py-2 text-base font-black uppercase tracking-wide shadow-[0_12px_32px_rgba(0,0,0,0.38)]"
            style={{
              backgroundColor: "#E05A47",
              borderColor: "#FAF6EF",
              color: "#FAF6EF",
            }}
          >
            <Flame className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span className="tabular-nums">CROWD HYPE x{reactions.length}!</span>
          </div>
        </div>
      ) : null}

      {visible.map((event) => {
        const def = REACTION_DEFS[event.reaction];
        const Icon = def.icon;
        const swatch = getAvatarColor(event.avatarColor);
        const lane = stableLane(event.id, LANE_COUNT);
        const bottom = (isStage ? 20 : 12) + lane * (isStage ? 54 : 46);

        return (
          <span
            key={event.id}
            className={cn(
              "raucous-reaction-chip absolute inline-flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border-2 shadow-[0_10px_26px_rgba(0,0,0,0.28)]",
              isStage ? "px-3.5 py-2 text-[15px]" : "px-2.5 py-1.5 text-xs",
            )}
            style={{
              right: isStage ? 20 : 10,
              bottom,
              borderColor: def.accent,
              backgroundColor: isStage ? "rgba(28, 23, 20, 0.9)" : "var(--g-card)",
              color: isStage ? "#FAF6EF" : "var(--g-ink)",
            }}
          >
            {isStage ? (
              <AvatarBadge
                color={event.avatarColor}
                icon={event.avatarIcon}
                size="xs"
              />
            ) : (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: swatch.hex,
                }}
              />
            )}
            <Icon
              className={isStage ? "h-5 w-5 shrink-0" : "h-3.5 w-3.5 shrink-0"}
              style={{ color: def.accent }}
              strokeWidth={2.4}
              aria-hidden="true"
            />
            <span
              className="font-extrabold uppercase tracking-wide"
              style={{ color: isStage ? def.accent : "var(--g-ink)" }}
            >
              {def.label}
            </span>
            {isStage ? (
              <span className="max-w-[140px] truncate text-sm font-semibold text-[#FAF6EF]/85">
                {event.nickname}
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
