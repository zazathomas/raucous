import { getAvatarColor } from "@raucous/shared";
import type { ReactionKind } from "@raucous/shared";
import { Crown, Flame, ShieldAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType, CSSProperties, JSX, SVGProps } from "react";

import type { RoomReactionEvent } from "../hooks/useRoomSocket";
import { hapticTap } from "../lib/haptics";
import { AvatarBadge } from "./ui";

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Custom Lucide-matched SVG icons for the 12-sound Hype Soundboard           */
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
      <path d="M5 4 7 6.5" />
      <path d="M11 2v3" />
      <path d="M17.5 4 15.5 6.5" />
      <path d="m11.5 9.5 3.6-3.6a1.6 1.6 0 0 1 2.3 2.3l-1.9 1.9" />
      <path d="m14.8 10.6 2.6-2.6a1.6 1.6 0 0 1 2.3 2.3l-3.2 3.2" />
      <path d="m15.2 13.4 2.1-2.1a1.6 1.6 0 0 1 2.3 2.3l-5.2 5.2a5.5 5.5 0 0 1-7.8 0l-.8-.8a5.5 5.5 0 0 1 0-7.8l3.5-3.5a1.6 1.6 0 0 1 2.3 2.3l-2.2 2.2" />
    </svg>
  );
}

/** Playful howling-laughing dog meme icon for DEAD! */
function LaughingDogIcon({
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
      {/* Floppy dog ears */}
      <path d="M7 6.5 3.5 9c-.9.7-1.1 2-.4 2.9l1.4 1.8" />
      <path d="M17 6.5 20.5 9c.9.7 1.1 2 .4 2.9l-1.4 1.8" />
      {/* Head & snout outline */}
      <path d="M6.5 11.5C6.5 7.7 8.9 5 12 5s5.5 2.7 5.5 6.5c0 4.2-2.2 7.5-5.5 7.5s-5.5-3.3-5.5-7.5Z" />
      {/* Squinty >< laughing eyes */}
      <path d="m8.8 10 1.4 1-1.4 1" />
      <path d="m15.2 10-1.4 1 1.4 1" />
      {/* Nose & wide laughing mouth + tongue */}
      <path d="M11.3 13.4h1.4" />
      <path d="M9.4 15.4c.7 1.1 1.6 1.6 2.6 1.6s1.9-.5 2.6-1.6" />
      <path d="M12 17v1.8" />
    </svg>
  );
}

/** Dramatic Vine-boom comic impact starburst for FAHH! */
function ShockwaveBoomIcon({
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
      <path d="m12 2.5 2.1 4.4 4.8-1.4-1.6 4.7 4.2 2.3-4.2 2.3 1.6 4.7-4.8-1.4L12 21.5l-2.1-4.4-4.8 1.4 1.6-4.7-4.2-2.3 4.2-2.3-1.6-4.7 4.8 1.4Z" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
}

/** Expressive Naija "EHEE!" snapping / aha-spark hand */
function EheeSparkIcon({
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
      {/* Dramatic exclamation sparks */}
      <path d="M12 2.5v2.8" />
      <path d="m6.5 4.5 1.8 2" />
      <path d="m17.5 4.5-1.8 2" />
      {/* Expressive open speech burst with exclamation */}
      <path d="M5 13.5c0-3.2 3.1-5.8 7-5.8s7 2.6 7 5.8c0 3.2-3.1 5.8-7 5.8-.9 0-1.8-.1-2.6-.4L5.5 21l1-3.3C5.5 16.6 5 15.1 5 13.5Z" />
      <path d="M12 11v3.2" />
      <path d="M12 16.7h.01" />
    </svg>
  );
}

/** Classic shushing finger-to-lips icon for WILL YOU KEEP QUIET! */
function KeepQuietIcon({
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
      {/* Face circle */}
      <path d="M8.5 20.3A9 9 0 1 1 15.5 20.3" />
      {/* Stern eyes */}
      <path d="M9 10h.01" />
      <path d="M15 10h.01" />
      {/* Raised shush finger pressed to lips */}
      <rect x="10.5" y="13.2" width="3" height="8" rx="1.5" />
      <path d="M8.5 15.2h2" />
      <path d="M13.5 15.2h2" />
    </svg>
  );
}

/** Hype bullhorn blasting soundwaves for LET'S HAVE IT! */
function LetsHaveItIcon({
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
      <path d="m3 11 12-5v12L3 13v-2Z" />
      <path d="M6.5 14v4.5a1.5 1.5 0 0 0 3 0V15" />
      <path d="M18.5 8.5c1.2 1 1.8 2.2 1.8 3.5s-.6 2.5-1.8 3.5" />
      <path d="M21 6.5c1.5 1.5 2 3.3 2 5.5s-.5 4-2 5.5" />
    </svg>
  );
}

/** Radiant championship trophy cup for ALL I DO IS WIN! */
function AllIWinIcon({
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
      <path d="M7.5 6h9v4.5a4.5 4.5 0 0 1-9 0V6Z" />
      <path d="M7.5 7.5H5a2 2 0 0 0 0 4h2.5" />
      <path d="M16.5 7.5H19a2 2 0 0 1 0 4h-2.5" />
      <path d="M12 15v4" />
      <path d="M8.5 19h7" />
      {/* Victory rays */}
      <path d="M12 2v1.8" />
      <path d="m7.5 3.2 1 1.3" />
      <path d="m16.5 3.2-1 1.3" />
    </svg>
  );
}

/** Cheeky horned chaos grin for I WANT PROBLEMS! */
function WantProblemsIcon({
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
      {/* Imp horns */}
      <path d="M6.5 7.5C4.5 6 4 4.2 4.5 3c1.6.5 3.2 1.5 4.2 3" />
      <path d="M17.5 7.5C19.5 6 20 4.2 19.5 3c-1.6.5-3.2 1.5-4.2 3" />
      {/* Face */}
      <circle cx="12" cy="13" r="7.5" />
      {/* Mischievous angled brows + smirk */}
      <path d="m8.6 10.6 2 1" />
      <path d="m15.4 10.6-2 1" />
      <path d="M8.8 15.2c1 1.3 2 1.8 3.2 1.8s2.2-.5 3.2-1.8" />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Reaction definitions (12 total: 6 originals + 6 meme soundboard icons)     */
/* -------------------------------------------------------------------------- */

export interface ReactionDef {
  kind: ReactionKind;
  icon: ComponentType<ReactionIconProps>;
  /** Short punchy label for phone pills. */
  label: string;
  /** Fuller iconic catchphrase for Big Screen TV floating callouts. */
  stageLabel: string;
  accent: string;
  /**
   * Brightened accent for the dark stage felt (`#1C1714` / `#1B1714`): every
   * value clears WCAG AA (>= 4.5:1) for callout text, icons and chip borders.
   */
  stageAccent: string;
}

export const REACTION_DEFS: Record<ReactionKind, ReactionDef> = {
  fire: {
    kind: "fire",
    icon: Flame,
    label: "FIRE!",
    stageLabel: "FIRE!",
    accent: "#E05A47",
    stageAccent: "#FCA5A5",
  },
  laugh: {
    kind: "laugh",
    icon: LaughingDogIcon,
    label: "DEAD!",
    stageLabel: "DEAD! HAHA!",
    accent: "#E6A23C",
    stageAccent: "#FDBA74",
  },
  cap: {
    kind: "cap",
    icon: ShieldAlert,
    label: "CAP!",
    stageLabel: "CAP!",
    accent: "#3B6FD8",
    stageAccent: "#93C5FD",
  },
  clap: {
    kind: "clap",
    icon: ClappingHandsIcon,
    label: "CLAP!",
    stageLabel: "CLAP!",
    accent: "#4E9A6F",
    stageAccent: "#6EE7B7",
  },
  shock: {
    kind: "shock",
    icon: Zap,
    label: "NO WAY!",
    stageLabel: "NO WAY!",
    accent: "#9B59B6",
    stageAccent: "#D8B4FE",
  },
  crown: {
    kind: "crown",
    icon: Crown,
    label: "MVP!",
    stageLabel: "MVP!",
    accent: "#D4962A",
    stageAccent: "#FCD34D",
  },
  boom: {
    kind: "boom",
    icon: ShockwaveBoomIcon,
    label: "FAHH!",
    stageLabel: "FAHH! BOOM!",
    accent: "#D9462F",
    stageAccent: "#FF8F7A",
  },
  ehee: {
    kind: "ehee",
    icon: EheeSparkIcon,
    label: "EHEE!",
    stageLabel: "EHEE!!",
    accent: "#C86D1F",
    stageAccent: "#FFB86B",
  },
  quiet: {
    kind: "quiet",
    icon: KeepQuietIcon,
    label: "QUIET!",
    stageLabel: "WILL YOU KEEP QUIET!",
    accent: "#7C3AED",
    stageAccent: "#C4B5FD",
  },
  haveit: {
    kind: "haveit",
    icon: LetsHaveItIcon,
    label: "HAVE IT!",
    stageLabel: "LET'S HAVE IT!",
    accent: "#0F8B6D",
    stageAccent: "#5EEAD4",
  },
  win: {
    kind: "win",
    icon: AllIWinIcon,
    label: "WIN!",
    stageLabel: "ALL I DO IS WIN!",
    accent: "#C98A0E",
    stageAccent: "#FDE047",
  },
  problems: {
    kind: "problems",
    icon: WantProblemsIcon,
    label: "PROBLEMS!",
    stageLabel: "I WANT PROBLEMS!",
    accent: "#BE185D",
    stageAccent: "#F472B6",
  },
};

export const REACTION_KINDS: readonly ReactionKind[] = [
  "fire",
  "laugh",
  "cap",
  "clap",
  "shock",
  "crown",
  "boom",
  "ehee",
  "quiet",
  "haveit",
  "win",
  "problems",
];

const REACT_DEBOUNCE_MS = 280;
const REACTION_BURST_LIMIT = 3;
const REACTION_BURST_WINDOW_MS = 1000;
const REACTION_COOLDOWN_HINT_MS = 600;

/* -------------------------------------------------------------------------- */
/* ReactionBar — 12-button Hype Soundboard grid for phones                    */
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
          "grid w-full grid-cols-4 gap-1.5 sm:grid-cols-6",
          "transition-opacity",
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
              aria-label={def.stageLabel}
              className={cn(
                "relative flex min-h-[44px] min-w-0 select-none flex-col items-center justify-center gap-0.5 rounded-xl border bg-card px-1.5 py-1.5 text-ink transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 active:scale-95",
                compact && "min-h-[42px] rounded-lg px-1 py-1",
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
                strokeWidth={2.3}
                aria-hidden="true"
              />
              <span
                className={cn(
                  "max-w-full whitespace-nowrap font-extrabold uppercase leading-none tracking-tight text-stone",
                  compact ? "text-[8.5px]" : "text-[9.5px]",
                )}
              >
                {def.label}
              </span>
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
              backgroundColor: "#B23A2A",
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
        const accent = isStage ? def.stageAccent : def.accent;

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
              borderColor: accent,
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
              style={{ color: accent }}
              strokeWidth={2.4}
              aria-hidden="true"
            />
            <span
              className="whitespace-nowrap font-extrabold uppercase tracking-wide"
              style={{ color: isStage ? accent : "var(--g-ink)" }}
            >
              {isStage ? def.stageLabel : def.label}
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
