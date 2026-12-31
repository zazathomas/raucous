import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import {
  AVATAR_COLORS,
  AVATAR_ICON_LIST,
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import type { AvatarColorId, AvatarIcon, AvatarIconId } from "@raucous/shared";
import {
  Ban,
  Brain,
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  Crosshair,
  Dices,
  Download,
  Flame,
  Gauge,
  Info,
  ListChecks,
  Paintbrush,
  Scale,
  Share,
  Share2,
  Shuffle,
  Smartphone,
  Sparkles,
  Theater,
  TriangleAlert,
  VenetianMask,
  Wine,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import * as QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ComponentType, JSX, ReactNode, SVGProps } from "react";
import { createPortal } from "react-dom";

import { usePwaInstall } from "../hooks/usePwaInstall";
import type { RoomToastItem } from "../hooks/useRoomSocket";

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Avatars                                                                    */
/* -------------------------------------------------------------------------- */

const OPERATIVE_ICONS: readonly AvatarIcon[] = AVATAR_ICON_LIST;

export function JokerIcon({
  size = 24,
  strokeWidth = 2.2,
  className,
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string }): JSX.Element {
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
      aria-hidden="true"
      {...rest}
    >
      <rect x="4.5" y="16.2" width="15" height="3.6" rx="1.3" />
      <path d="M9.2 16.2C9.2 11.4 10.3 7.6 12 6.2c1.7 1.4 2.8 5.2 2.8 10" />
      <path d="M6.2 16.2C5.5 12.6 4.4 10.7 3.2 10.1c2.4-1.5 5.1-.7 6.3 2.1" />
      <path d="M17.8 16.2c.7-3.6 1.8-5.5 3-6.1-2.4-1.5-5.1-.7-6.3 2.1" />
      <circle cx="12" cy="4.3" r="1.4" />
      <circle cx="2.7" cy="10.1" r="1.3" />
      <circle cx="21.3" cy="10.1" r="1.3" />
    </svg>
  );
}
JokerIcon.displayName = "JokerIcon";

export const GAME_ICON_COMPONENTS: Record<
  string,
  LucideIcon | ComponentType<{ className?: string; strokeWidth?: number | string; size?: number | string }>
> = {
  brain: Brain,
  drama: Theater,
  dice: Dices,
  mask: VenetianMask,
  scale: Scale,
  list: ListChecks,
  ban: Ban,
  flame: Flame,
  zap: Zap,
  glass: Wine,
  gauge: Gauge,
  joker: JokerIcon,
  crosshair: Crosshair,
  paintbrush: Paintbrush,
};

export function GameIcon({
  icon,
  className = "h-6 w-6",
}: {
  icon: string;
  className?: string;
}): JSX.Element {
  const IconComp = GAME_ICON_COMPONENTS[icon] ?? Sparkles;
  return <IconComp className={className} strokeWidth={2.2} aria-hidden="true" />;
}

const AVATAR_SIZE_CLASSES = {
  xs: { box: "h-6 w-6", icon: "h-3.5 w-3.5", dot: "h-2 w-2" },
  sm: { box: "h-8 w-8", icon: "h-4 w-4", dot: "h-2.5 w-2.5" },
  md: { box: "h-11 w-11", icon: "h-5 w-5", dot: "h-3 w-3" },
  lg: { box: "h-14 w-14", icon: "h-7 w-7", dot: "h-3.5 w-3.5" },
  xl: { box: "h-20 w-20", icon: "h-10 w-10", dot: "h-4 w-4" },
} as const;

export function AvatarBadge({
  color,
  icon,
  size = "md",
  className,
  showOnline = false,
  online = false,
}: {
  color: AvatarColorId;
  icon: AvatarIconId;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  showOnline?: boolean;
  online?: boolean;
}): JSX.Element {
  const swatch = getAvatarColor(color);
  const iconMeta = getAvatarIcon(icon);
  const sizing = AVATAR_SIZE_CLASSES[size];

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center rounded-full",
        sizing.box,
        className,
      )}
      style={{
        backgroundColor: swatch.hex,
        color: swatch.textHex,
        boxShadow: "inset 0 0 0 2px " + swatch.softHex + "66, 0 1px 0 rgba(31,26,23,0.14)",
      }}
      role="img"
      aria-label={iconMeta.label}
    >
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
        <OperativeAvatarSvg id={iconMeta.id} className="h-full w-full" />
      </span>
      {showOnline ? (
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-card",
            sizing.dot,
            online ? "bg-sage" : "bg-line-strong",
          )}
          aria-label={online ? "Online" : "Offline"}
        />
      ) : null}
    </span>
  );
}

export function AvatarPicker({
  color,
  icon,
  onColorChange,
  onIconChange,
  compact = false,
}: {
  color: AvatarColorId;
  icon: AvatarIconId;
  onColorChange: (color: AvatarColorId) => void;
  onIconChange: (icon: AvatarIconId) => void;
  compact?: boolean;
}): JSX.Element {
  const [eyewearFilter, setEyewearFilter] = useState<"all" | "glasses" | "noglasses">("all");
  const [popId, setPopId] = useState<string | null>(null);

  const swatch = getAvatarColor(color);
  const activeMeta = getAvatarIcon(icon);

  const visibleOperatives = OPERATIVE_ICONS.filter((item) => {
    if (eyewearFilter === "glasses") return item.hasGlasses;
    if (eyewearFilter === "noglasses") return !item.hasGlasses;
    return true;
  });

  const handleSelectIcon = (nextId: AvatarIconId) => {
    onIconChange(nextId);
    setPopId(null);
    window.requestAnimationFrame(() => setPopId(nextId));
  };

  const handleRandomize = () => {
    const candidates =
      visibleOperatives.length > 1
        ? visibleOperatives.filter((item) => item.id !== activeMeta.id)
        : visibleOperatives;
    const nextIcon = candidates[Math.floor(Math.random() * candidates.length)]?.id ?? activeMeta.id;
    const colorPool = AVATAR_COLORS.filter((c) => c.id !== color);
    const nextColor = colorPool[Math.floor(Math.random() * colorPool.length)]?.id ?? color;
    onColorChange(nextColor);
    handleSelectIcon(nextIcon);
  };

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3.5"}>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
            Color
          </p>
          <button
            type="button"
            onClick={handleRandomize}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-card px-3 text-xs font-bold text-ink transition hover:bg-card-alt active:scale-95"
            aria-label="Randomize avatar color and character"
          >
            <Shuffle className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
            Surprise Me
          </button>
        </div>
        <div className="grid grid-cols-4 justify-items-center gap-2.5 sm:grid-cols-8">
          {AVATAR_COLORS.map((itemSwatch) => {
            const selected = itemSwatch.id === color;
            return (
              <button
                key={itemSwatch.id}
                type="button"
                onClick={() => onColorChange(itemSwatch.id)}
                aria-label={itemSwatch.label}
                aria-pressed={selected}
                className={cn(
                  "flex items-center justify-center rounded-full transition-transform active:scale-95",
                  compact ? "h-10 w-10" : "h-11 w-11",
                  selected
                    ? "ring-2 ring-ink ring-offset-2 ring-offset-card"
                    : "ring-1 ring-line hover:ring-line-strong",
                )}
                style={{ backgroundColor: itemSwatch.hex, color: itemSwatch.textHex }}
              >
                {selected ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone">
            Character
          </p>
          <span className="truncate text-xs font-bold text-stone">
            {activeMeta.label} · {activeMeta.tagline.split(" · ")[0]}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter operative avatars">
          {(
            [
              { id: "all", label: `All (${OPERATIVE_ICONS.length})` },
              { id: "glasses", label: "Specs & Shades" },
              { id: "noglasses", label: "No Glasses" },
            ] as const
          ).map((f) => {
            const active = eyewearFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setEyewearFilter(f.id)}
                className={cn(
                  "min-h-[40px] rounded-full border px-3 text-xs font-bold transition",
                  active
                    ? "border-terracotta bg-terracotta text-white"
                    : "border-line bg-card text-stone hover:bg-card-alt hover:text-ink",
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 justify-items-center gap-2">
          {visibleOperatives.map((item) => {
            const selected = item.id === activeMeta.id;
            const popping = popId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectIcon(item.id)}
                aria-label={item.label}
                aria-pressed={selected}
                title={`${item.label} — ${item.tagline}`}
                className={cn(
                  "group flex w-full flex-col items-center gap-1 rounded-2xl border p-1.5 transition active:scale-95",
                  selected
                    ? "border-ink bg-card-alt ring-2 ring-ink/75"
                    : "border-line bg-card hover:bg-card-alt",
                )}
              >
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center overflow-hidden rounded-full transition-transform group-hover:scale-105",
                    popping && "g-avatar-pop",
                  )}
                  style={{
                    backgroundColor: swatch.hex,
                    boxShadow:
                      "inset 0 0 0 2px " + swatch.softHex + "66, 0 1px 0 rgba(31,26,23,0.16)",
                  }}
                >
                  <OperativeAvatarSvg id={item.id} className="h-full w-full" />
                </span>
                <span className="max-w-full truncate text-[11px] font-bold leading-tight text-ink">
                  {item.label.replace(/^Agent\s+/, "")}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Surfaces & controls                                                        */
/* -------------------------------------------------------------------------- */

export function Card({
  children,
  className,
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}): JSX.Element {
  return (
    <div
      className={cn(
        "g-card",
        padded && "p-4 sm:p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

const BUTTON_VARIANTS = {
  primary:
    "g-btn-primary border border-transparent bg-terracotta text-white hover:brightness-95 active:brightness-90 disabled:bg-terracotta/55",
  secondary:
    "border border-line-strong bg-card text-ink hover:bg-card-alt active:bg-card-alt disabled:text-stone/60",
  sage:
    "g-btn-sage border border-transparent bg-sage text-white hover:brightness-95 active:brightness-90 disabled:bg-sage/55",
  ghost:
    "border border-transparent bg-transparent text-stone hover:bg-card-alt hover:text-ink active:bg-card-alt",
  danger:
    "border border-terracotta/40 bg-card text-[#B8431F] hover:bg-terracotta-soft active:bg-terracotta-soft",
} as const;

const BUTTON_SIZES = {
  sm: "min-h-[40px] gap-1.5 rounded-lg px-3 py-1.5 text-sm",
  md: "min-h-[48px] gap-2 rounded-xl px-4 py-2.5 text-[15px]",
  lg: "min-h-[56px] gap-2.5 rounded-2xl px-5 py-3 text-base",
} as const;

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
  children,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "sage" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
}): JSX.Element {
  return (
    <button
      type={type}
      className={cn(
        "btn-tactile inline-flex select-none items-center justify-center font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/40 focus-visible:ring-offset-2 focus-visible:ring-offset-cream disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

const PILL_TONES = {
  neutral: "border-line bg-card-alt text-stone",
  terracotta: "border-terracotta/25 bg-terracotta-soft text-[#A83B20]",
  sage: "border-sage/25 bg-sage-soft text-sage",
  ochre: "border-ochre/35 bg-ochre-soft text-[#8A5F0C]",
  cobalt: "border-cobalt/25 bg-cobalt-soft text-cobalt",
  plum: "border-plum/25 bg-plum-soft text-plum",
  dark: "g-pill-dark border-ink bg-ink text-cream",
} as const;

export function Pill({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "terracotta" | "sage" | "ochre" | "cobalt" | "plum" | "dark";
  className?: string;
}): JSX.Element {
  return (
    <span
      className={cn(
        "g-pill inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-4",
        PILL_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Raucous Brand Mark & Wordmark ("Bullhorn Blast" — Play Loud)               */
/* -------------------------------------------------------------------------- */

export function RaucousMark({
  className = "h-10 w-10",
}: {
  className?: string;
}): JSX.Element {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn("shrink-0 select-none", className)}
    >
      <rect x="7" y="8" width="52" height="52" rx="11" fill="var(--g-logo-ink, #111111)" />
      <rect
        x="4"
        y="4"
        width="52"
        height="52"
        rx="11"
        fill="var(--g-logo-tile, #FFD400)"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="2.8"
      />
      <path
        d="M18 37L21.5 47.5C22.1 49.2 24.1 49.8 25.6 48.9L28 47.5L24.5 35.5"
        fill="var(--g-logo-handle, #234DF2)"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 29.5C11 30.1 10.3 31.8 10.9 33.4L13.1 38.8C13.7 40.3 15.4 41.1 17 40.5L40.5 39.2L31.5 16.8L12.5 29.5Z"
        fill="var(--g-logo-cone, #FF4D29)"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <ellipse
        cx="36"
        cy="28"
        rx="4.2"
        ry="12.2"
        transform="rotate(-22 36 28)"
        fill="var(--g-logo-paper, #F6F1E3)"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="2.5"
      />
      <path
        d="M44 17.5L51 12.5"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M46.5 26L53.5 25"
        stroke="var(--g-logo-handle, #234DF2)"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle
        cx="48.5"
        cy="35.5"
        r="3.4"
        fill="var(--g-logo-spark, #E33999)"
        stroke="var(--g-logo-ink, #111111)"
        strokeWidth="2"
      />
      <path
        d="M41.5 11.5L43 8.5"
        stroke="var(--g-logo-cone, #FF4D29)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RaucousLogo({
  size = "md",
  tone = "default",
  subtitle = "Play Loud",
  className,
}: {
  size?: "sm" | "md" | "lg";
  tone?: "default" | "stage";
  subtitle?: string | null;
  className?: string;
}): JSX.Element {
  const isStage = tone === "stage";
  const markSize =
    size === "sm"
      ? "h-8 w-8"
      : size === "lg"
        ? "h-12 w-12"
        : isStage
          ? "h-10 w-10 sm:h-11 sm:w-11"
          : "h-9 w-9 sm:h-11 sm:w-11";
  const titleSize =
    size === "sm"
      ? "text-[14px] tracking-[-0.03em] sm:text-lg sm:tracking-[0.01em]"
      : size === "lg"
        ? "text-2xl sm:text-3xl"
        : isStage
          ? "text-xl sm:text-2xl tracking-[0.01em]"
          : "text-[15px] tracking-[-0.03em] sm:text-2xl sm:tracking-[0.01em]";

  return (
    <div className={cn("flex min-w-0 items-center", size === "sm" || !isStage ? "gap-2 sm:gap-2.5" : "gap-2.5", className)}>
      <RaucousMark className={markSize} />
      <div className="min-w-0">
        <div
          className={cn(
            "font-display truncate font-black uppercase leading-none",
            titleSize,
            isStage ? "text-[#FAF6EF]" : "text-ink",
          )}
        >
          Raucous
        </div>
        {subtitle ? (
          <div className="mt-0.5 flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-[3px] w-2.5 shrink-0 rounded-full sm:w-3"
              style={{ backgroundColor: "var(--g-logo-cone, #FF4D29)" }}
            />
            <span
              className={cn(
                "font-mono truncate font-extrabold uppercase",
                size === "sm"
                  ? "text-[9px] tracking-[0.12em]"
                  : "text-[9.5px] tracking-[0.12em] sm:text-[11px] sm:tracking-[0.14em]",
                isStage ? "text-[#C8C2B6]" : "text-stone",
              )}
            >
              {subtitle}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* QR join card                                                               */
/* -------------------------------------------------------------------------- */

export function QrCodeCard({
  url,
  roomCode,
  dark = false,
  size = 180,
  showActions = true,
}: {
  url: string;
  roomCode: string;
  dark?: boolean;
  size?: number;
  showActions?: boolean;
}): JSX.Element {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const codeCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!url) {
      setDataUrl(null);
      return;
    }
    QRCode.toDataURL(url, {
      width: Math.max(160, Math.round(size * 2)),
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1F1A17", light: "#FFFDF9" },
    })
      .then((result) => {
        if (!cancelled) setDataUrl(result);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, size]);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (codeCopyTimerRef.current !== null) {
        window.clearTimeout(codeCopyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = useCallback(async () => {
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    }
  }, [url]);

  const handleCopyCode = useCallback(async () => {
    let ok = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(roomCode);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = roomCode;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCodeCopied(true);
      if (codeCopyTimerRef.current !== null) {
        window.clearTimeout(codeCopyTimerRef.current);
      }
      codeCopyTimerRef.current = window.setTimeout(() => setCodeCopied(false), 2000);
    }
  }, [roomCode]);

  const handleShare = useCallback(async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: "Join room " + roomCode + " on Raucous",
        text: "Join my game night on Raucous — room code " + roomCode,
        url,
      });
    } catch {
      /* user dismissed the share sheet */
    }
  }, [url, roomCode]);

  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3",
        dark ? "text-cream" : "text-ink",
      )}
    >
      <div
        className="flex items-center justify-center rounded-2xl border-4 border-white bg-card p-2 shadow-[0_10px_24px_rgba(31,26,23,0.16)]"
        style={{ width: size, height: size }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={"QR code to join room " + roomCode}
            width={size}
            height={size}
            className="h-full w-full rounded-lg object-contain"
          />
        ) : (
          <div className="h-full w-full animate-pulse rounded-lg bg-card-alt" />
        )}
      </div>

      <div className="max-w-full text-center">
        <p
          className={cn(
            "text-xs font-bold uppercase tracking-[0.18em]",
            dark ? "text-cream/60" : "text-stone",
          )}
        >
          Room code
        </p>
        <p
          className={cn(
            "font-display break-all font-bold tabular-nums",
            roomCode.length > 7
              ? "text-xl tracking-[0.12em]"
              : roomCode.length > 5
                ? "text-2xl tracking-[0.18em]"
                : "text-3xl tracking-[0.26em]",
            dark ? "text-cream" : "text-ink",
          )}
        >
          {roomCode}
        </p>
      </div>

      {showActions ? (
        <div className="flex w-full max-w-[280px] flex-col gap-2">
          <Button
            variant={dark ? "secondary" : "primary"}
            size="md"
            fullWidth
            className="min-h-[44px]"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Link Copied!" : "Copy Join Link"}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              className="min-h-[40px]"
              onClick={() => void handleCopyCode()}
            >
              {codeCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {codeCopied ? "Code Copied!" : "Copy Code"}
            </Button>
            {dataUrl ? (
              <a
                href={dataUrl}
                download={`raucous-${roomCode.toLowerCase()}.png`}
                className="btn-tactile inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 py-2 text-sm font-semibold text-ink hover:bg-card-alt"
              >
                <Download className="h-4 w-4" />
                Save QR
              </a>
            ) : null}
          </div>
          {canShare ? (
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              className="min-h-[40px]"
              onClick={() => void handleShare()}
            >
              <Share2 className="h-4 w-4" />
              Share
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Bottom sheet modal                                                         */
/* -------------------------------------------------------------------------- */

export function SheetModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidthClass?: string;
}): JSX.Element | null {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === "undefined") return null;

  const content = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close dialog"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/55 backdrop-blur-[2px]"
      />
      <div
        className={cn(
          "g-sheet animate-pop relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl bg-cream sm:max-h-[85vh] sm:rounded-3xl",
          maxWidthClass,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line bg-card px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold leading-tight text-ink">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm leading-snug text-stone break-words [overflow-wrap:anywhere]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1.5 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-stone transition-colors hover:bg-card-alt hover:text-ink active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-5",
            footer ? "pb-4" : "safe-pb pb-5",
          )}
        >
          {children}
        </div>
        {footer ? (
          <div className="safe-pb shrink-0 border-t border-line bg-card px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */

const TOAST_TONES: Record<
  RoomToastItem["level"],
  { box: string; icon: JSX.Element }
> = {
  info: {
    box: "border-line bg-card text-ink",
    icon: <Info className="h-4 w-4 shrink-0 text-cobalt" />,
  },
  success: {
    box: "border-sage/30 bg-sage-soft text-[#1F5A45]",
    icon: <CircleCheck className="h-4 w-4 shrink-0" />,
  },
  warning: {
    box: "border-ochre/40 bg-ochre-soft text-[#6E4C0A]",
    icon: <TriangleAlert className="h-4 w-4 shrink-0" />,
  },
  error: {
    box: "border-terracotta/30 bg-terracotta-soft text-[#9E371E]",
    icon: <CircleAlert className="h-4 w-4 shrink-0" />,
  },
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: RoomToastItem[];
  onDismiss: (id: string) => void;
}): JSX.Element {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(76px_+_var(--safe-top))] z-[70] flex flex-col items-center gap-2 px-3 sm:top-[calc(82px_+_var(--safe-top))]"
    >
      {toasts.map((toast) => {
        const tone = TOAST_TONES[toast.level] ?? TOAST_TONES.info;
        return (
          <button
            key={toast.id}
            type="button"
            role="status"
            onClick={() => onDismiss(toast.id)}
            className={cn(
              "animate-pop pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium shadow-[0_10px_28px_rgba(31,26,23,0.18)]",
              tone.box,
            )}
          >
            <span className="mt-0.5 shrink-0">{tone.icon}</span>
            <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
            <X className="mt-0.5 h-4 w-4 shrink-0 opacity-50" />
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PWA install banner                                                         */
/* -------------------------------------------------------------------------- */

export function PwaInstallBanner(): JSX.Element | null {
  const { isStandalone, canNativeInstall, isIosSafari, dismissed, triggerInstall, dismiss } =
    usePwaInstall();

  if (isStandalone || dismissed) return null;
  if (!canNativeInstall && !isIosSafari) return null;

  return (
    <div className="g-card animate-pop relative flex items-start gap-3 p-3.5 pr-10">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta-soft text-terracotta">
        <Smartphone className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        {canNativeInstall ? (
          <>
            <p className="text-sm font-semibold leading-snug text-ink">
              Install Raucous for game night
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-stone">
              Full-screen play, a home screen icon, and faster rejoin next time.
            </p>
            <Button
              size="sm"
              variant="primary"
              className="mt-2.5"
              onClick={() => void triggerInstall()}
            >
              <Download className="h-4 w-4" />
              Install App
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold leading-snug text-ink">
              Add Raucous to your Home Screen
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs leading-relaxed text-stone">
              <span className="inline-flex items-center gap-1 rounded-md border border-line bg-card-alt px-1.5 py-0.5 font-semibold text-ink">
                <Share className="h-3.5 w-3.5" />
                Share
              </span>
              <span aria-hidden="true">→</span>
              <span className="font-semibold text-ink">Add to Home Screen</span>
            </p>
            <p className="mt-1 text-xs leading-relaxed text-stone">
              Play full-screen like a real app.
            </p>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install prompt"
        className="absolute right-1.5 top-1.5 inline-flex h-10 w-10 items-center justify-center rounded-full text-stone transition-colors hover:bg-card-alt hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
