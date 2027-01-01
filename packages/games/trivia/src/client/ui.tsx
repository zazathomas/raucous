import type {
  ActiveTimerPublic,
  AvatarColorId,
  AvatarIconId,
} from "@raucous/shared";
import {
  getAvatarColor,
  getAvatarIcon,
} from "@raucous/shared";
import { OperativeAvatarSvg } from "@raucous/game-sdk/client";
import { useEffect, useRef, useState } from "react";

import type { CSSProperties, ReactNode } from "react";

/* -------------------------------------------------------------------------- */
/* Warm tactile tabletop tokens                                               */
/* -------------------------------------------------------------------------- */

export const WARM = {
  cream: "var(--g-cream, #FAF6EF)",
  card: "var(--g-card, #FFFDF9)",
  cardAlt: "var(--g-card-alt, #F3ECDF)",
  espresso: "var(--g-ink, #1F1A17)",
  stone: "var(--g-muted, #6E655D)",
  border: "var(--g-border, #E5DDD2)",
  borderStrong: "var(--g-border-strong, #D4C8B8)",
  terracotta: "var(--g-terracotta, #E05A3A)",
  terracottaSoft: "var(--g-terracotta-soft, #FBE8E2)",
  sage: "var(--g-sage, #2D7A5E)",
  sageSoft: "var(--g-sage-soft, #E2F2EC)",
  ochre: "var(--g-ochre, #D99B26)",
  ochreSoft: "var(--g-ochre-soft, #FBF2DD)",
  cobalt: "var(--g-cobalt, #2F5DA8)",
  cobaltSoft: "var(--g-cobalt-soft, #E3ECF8)",
  plum: "var(--g-plum, #8A3B6B)",
  plumSoft: "var(--g-plum-soft, #F4E4EE)",
  rust: "var(--g-rust, #B5442A)",
  dangerSoft: "var(--g-danger-soft, #F8E5E0)",
} as const;

export const STAGE = {
  bg: "var(--g-felt, #1C1815)",
  card: "var(--g-felt-card, #26201C)",
  cardRaised: "var(--g-felt-card-alt, #2E2621)",
  border: "var(--g-felt-border, rgba(247, 241, 232, 0.12))",
  borderStrong: "var(--g-felt-border-strong, rgba(247, 241, 232, 0.24))",
  text: "var(--g-felt-text, #F7F1E8)",
  stone: "var(--g-felt-muted, #B8AEA3)",
  terracotta: "var(--g-stage-terracotta, #E05A3A)",
  sage: "var(--g-stage-sage, #57AE8E)",
  ochre: "var(--g-stage-ochre, #E7B44E)",
  cobalt: "var(--g-stage-cobalt, #7B9FE0)",
  plum: "var(--g-stage-plum, #C27BA4)",
} as const;

export const FONT_BODY =
  'var(--g-font-sans, "DM Sans", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif)';
export const FONT_DISPLAY =
  'var(--g-font-display, "Fraunces", "Iowan Old Style", "Palatino Linotype", Georgia, serif)';

export const ANSWER_PALETTE = [
  {
    key: "A",
    bg: "var(--g-terracotta, #E05A3A)",
    soft: "var(--g-terracotta-soft, #FBE8E2)",
    fg: "#FFFFFF",
  },
  {
    key: "B",
    bg: "var(--g-cobalt, #2F5DA8)",
    soft: "var(--g-cobalt-soft, #E3ECF8)",
    fg: "#FFFFFF",
  },
  {
    key: "C",
    bg: "var(--g-ochre, #D99B26)",
    soft: "var(--g-ochre-soft, #FBF2DD)",
    fg: "var(--g-on-ochre, #ffffff)",
  },
  {
    key: "D",
    bg: "var(--g-sage, #2D7A5E)",
    soft: "var(--g-sage-soft, #E2F2EC)",
    fg: "#FFFFFF",
  },
  {
    key: "E",
    bg: "var(--g-plum, #8A3B6B)",
    soft: "var(--g-plum-soft, #F4E4EE)",
    fg: "#FFFFFF",
  },
  { key: "F", bg: "#49468E", soft: "#E8E7F6", fg: "#FFFFFF" },
] as const;

export function answerPalette(index: number) {
  const base = ANSWER_PALETTE[index % ANSWER_PALETTE.length] ?? ANSWER_PALETTE[0];
  if (index < ANSWER_PALETTE.length) return base;
  return { ...base, key: String.fromCharCode(65 + index) };
}

export const QUESTION_TIMER_ID = "question";

/* -------------------------------------------------------------------------- */
/* Hooks & timer helpers                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Track the server clock locally so countdowns tick smoothly between game
 * updates. Anchors on each `serverNow` prop update to avoid drift.
 */
export function useServerNow(serverNow: number, active: boolean): number {
  const [localNow, setLocalNow] = useState<number>(serverNow);
  const anchorRef = useRef({ serverNow, localAt: Date.now() });

  useEffect(() => {
    anchorRef.current = { serverNow, localAt: Date.now() };
    setLocalNow(serverNow);
  }, [serverNow]);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      const { serverNow: anchorServer, localAt } = anchorRef.current;
      setLocalNow(anchorServer + (Date.now() - localAt));
    }, 100);
    return () => clearInterval(id);
  }, [active]);

  return localNow;
}

export function findQuestionTimer(
  timers: readonly ActiveTimerPublic[],
): ActiveTimerPublic | undefined {
  return timers.find((timer) => timer.timerId === QUESTION_TIMER_ID) ?? timers[0];
}

export function remainingMsFor(timer: ActiveTimerPublic | undefined, now: number): number {
  if (!timer) return 0;
  if (timer.paused) return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.endsAt - now);
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function formatSeconds(ms: number): string {
  return Math.max(0, Math.ceil(ms / 1000)).toString();
}

/* -------------------------------------------------------------------------- */
/* Shared presentational pieces                                               */
/* -------------------------------------------------------------------------- */

export function Keyframes() {
  return (
    <style>{`
      @keyframes trivia-fade-up {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes trivia-slide-in {
        from { opacity: 0; transform: translateX(-16px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes trivia-pop {
        0% { transform: scale(0.92); opacity: 0; }
        60% { transform: scale(1.03); opacity: 1; }
        100% { transform: scale(1); opacity: 1; }
      }
      @keyframes trivia-pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(224, 90, 58, 0.42); }
        50% { box-shadow: 0 0 0 9px rgba(224, 90, 58, 0); }
      }
      @keyframes trivia-glow {
        0%, 100% { opacity: 0.55; }
        50% { opacity: 1; }
      }
      .trivia-touch-btn {
        transition: transform 120ms ease, box-shadow 140ms ease, background-color 140ms ease, border-color 140ms ease;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .trivia-touch-btn:hover:not(:disabled) { filter: brightness(0.985); }
      .trivia-touch-btn:active:not(:disabled) { transform: scale(0.985); }
      .trivia-touch-btn:disabled { opacity: 0.52; cursor: default; }
      .trivia-fade-up { animation: trivia-fade-up 260ms ease both; }
      .trivia-slide-in { animation: trivia-slide-in 300ms ease both; }
      .trivia-pop { animation: trivia-pop 320ms cubic-bezier(.2,.9,.3,1.2) both; }
      .trivia-pulse { animation: trivia-pulse 1.8s ease-in-out infinite; }
      .trivia-scroll { scrollbar-width: thin; }
      .trivia-chip-selected { color: var(--g-rust, #B5442A); }
      .trivia-pill-accent { color: var(--g-rust, #B5442A); }
      html[data-theme="riso"] .trivia-chip-selected,
      html[data-theme="riso"] .trivia-pill-accent { color: #9E2606; }
      .trivia-touch-btn:focus-visible,
      .trivia-stage button:focus-visible,
      .trivia-stage a:focus-visible,
      .trivia-stage [tabindex]:focus-visible,
      .trivia-stage input:focus-visible {
        outline: 3px solid var(--g-terracotta, #E05A3A);
        outline-offset: 2px;
      }
      .trivia-stage .trivia-touch-btn:focus-visible,
      .trivia-stage button:focus-visible,
      .trivia-stage a:focus-visible {
        outline-color: var(--g-stage-ochre, #E7B44E);
      }
      @media (prefers-reduced-motion: reduce) {
        .trivia-fade-up,
        .trivia-slide-in,
        .trivia-pop,
        .trivia-pulse {
          animation: none !important;
        }
        .trivia-touch-btn {
          transition: none !important;
        }
        .trivia-touch-btn:active:not(:disabled) {
          transform: none !important;
        }
      }
    `}</style>
  );
}

export function AvatarBadge({
  colorId,
  iconId,
  size = 36,
  dim = false,
  ringColor,
  style,
}: {
  colorId: AvatarColorId;
  iconId: AvatarIconId;
  size?: number;
  dim?: boolean;
  ringColor?: string;
  style?: CSSProperties;
}) {
  const color = getAvatarColor(colorId);
  const icon = getAvatarIcon(iconId);
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        minWidth: size,
        borderRadius: "50%",
        background: color.hex,
        color: color.textHex,
        lineHeight: 1,
        opacity: dim ? 0.35 : 1,
        boxShadow: ringColor ? `0 0 0 2.5px ${ringColor}` : "inset 0 -2px 0 rgba(0,0,0,0.12)",
        transition: "opacity 200ms ease, box-shadow 200ms ease, transform 200ms ease",
        ...style,
      }}
    >
      <span
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "50%",
          overflow: "hidden",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <OperativeAvatarSvg id={icon.id} />
      </span>
    </span>
  );
}

export function TimerBar({
  remainingMs,
  durationMs,
  dark = false,
  height = 10,
}: {
  remainingMs: number;
  durationMs: number;
  dark?: boolean;
  height?: number;
}) {
  const ratio = durationMs > 0 ? clamp01(remainingMs / durationMs) : 0;
  const fill = dark
    ? ratio > 0.5
      ? STAGE.sage
      : ratio > 0.25
        ? STAGE.ochre
        : STAGE.terracotta
    : ratio > 0.5
      ? WARM.sage
      : ratio > 0.25
        ? WARM.ochre
        : WARM.terracotta;
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{
        width: "100%",
        height,
        borderRadius: 999,
        background: dark ? "rgba(247,241,232,0.12)" : WARM.border,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${ratio * 100}%`,
          height: "100%",
          borderRadius: 999,
          background: fill,
          transition: "width 120ms linear, background-color 240ms ease",
        }}
      />
    </div>
  );
}

export function Pill({
  children,
  tone = "neutral",
  dark = false,
  style,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "sage" | "ochre" | "cobalt" | "plum" | "danger";
  dark?: boolean;
  style?: CSSProperties;
}) {
  const palette: Record<string, { bg: string; fg: string; border: string }> = dark
    ? {
        neutral: { bg: "rgba(247,241,232,0.08)", fg: STAGE.text, border: STAGE.border },
        accent: { bg: "rgba(224,90,58,0.18)", fg: "#F6B6A5", border: "rgba(224,90,58,0.45)" },
        sage: { bg: "rgba(87,174,142,0.18)", fg: "#9EDBC4", border: "rgba(87,174,142,0.45)" },
        ochre: { bg: "rgba(231,180,78,0.18)", fg: "#F4D593", border: "rgba(231,180,78,0.45)" },
        cobalt: { bg: "rgba(123,159,224,0.18)", fg: "#B9CCF2", border: "rgba(123,159,224,0.45)" },
        plum: { bg: "rgba(194,123,164,0.18)", fg: "#E2B5CF", border: "rgba(194,123,164,0.45)" },
        danger: { bg: "rgba(224,90,58,0.2)", fg: "#F6B6A5", border: "rgba(224,90,58,0.5)" },
      }
    : {
        neutral: { bg: WARM.cream, fg: WARM.stone, border: WARM.border },
        accent: { bg: WARM.terracottaSoft, fg: WARM.rust, border: "#F1C7BA" },
        sage: { bg: WARM.sageSoft, fg: WARM.sage, border: "#BFE1D5" },
        ochre: { bg: WARM.ochreSoft, fg: "#8A6213", border: "#EFDCAE" },
        cobalt: { bg: WARM.cobaltSoft, fg: WARM.cobalt, border: "#C4D5EF" },
        plum: { bg: WARM.plumSoft, fg: WARM.plum, border: "#E3C3D6" },
        danger: { bg: WARM.dangerSoft, fg: WARM.rust, border: "#EDC4BB" },
      };
  const colors = palette[tone] ?? palette.neutral;
  const useRustOnSoft = !dark && (tone === "accent" || tone === "danger");
  return (
    <span
      className={
        dark
          ? undefined
          : useRustOnSoft
            ? "trivia-pill trivia-pill-accent"
            : "trivia-pill"
      }
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: "4px 10px",
        borderRadius: 999,
        background: colors?.bg,
        color: useRustOnSoft ? undefined : colors?.fg,
        border: `1px solid ${colors?.border}`,
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: 0.2,
        lineHeight: 1.2,
        whiteSpace: "normal",
        textAlign: "center",
        maxWidth: "100%",
        minWidth: 0,
        overflowWrap: "anywhere",
        wordBreak: "break-word",
        ...style,
      }}
    >
      {children}
    </span>
  );
}

export function SectionCard({
  children,
  style,
  dark = false,
}: {
  children: ReactNode;
  style?: CSSProperties;
  dark?: boolean;
}) {
  return (
    <div
      className={dark ? "trivia-stage-card" : "trivia-card"}
      style={{
        background: dark ? STAGE.card : WARM.card,
        border: `1px solid ${dark ? STAGE.border : WARM.border}`,
        borderRadius: 20,
        boxShadow: dark ? "none" : "0 10px 28px rgba(31, 26, 23, 0.06)",
        padding: 18,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function ThumbButton({
  children,
  onClick,
  disabled = false,
  variant = "primary",
  style,
  fullWidth = false,
  ariaLabel,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  style?: CSSProperties;
  fullWidth?: boolean;
  ariaLabel?: string;
  type?: "button" | "submit" | "reset";
}) {
  const variants: Record<string, CSSProperties> = {
    primary: { background: WARM.terracotta, color: "#FFFFFF", border: "1px solid transparent" },
    secondary: { background: WARM.card, color: WARM.espresso, border: `1px solid ${WARM.border}` },
    ghost: { background: "transparent", color: WARM.stone, border: `1px solid ${WARM.border}` },
    danger: { background: WARM.rust, color: "#FFFFFF", border: "1px solid transparent" },
    success: { background: WARM.sage, color: "#FFFFFF", border: "1px solid transparent" },
  };
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      className="trivia-touch-btn"
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        minHeight: 44,
        padding: "10px 16px",
        borderRadius: 14,
        fontSize: 14,
        fontWeight: 700,
        fontFamily: FONT_BODY,
        width: fullWidth ? "100%" : undefined,
        boxShadow: variant === "primary" ? "0 4px 0 rgba(181, 68, 42, 0.55)" : "0 2px 0 rgba(31,26,23,0.08)",
        ...variants[variant],
        ...style,
      }}
    >
      {children}
    </button>
  );
}
