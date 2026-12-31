import { EyeOff, PencilOff } from "lucide-react";
import { useId } from "react";

import {
  DOODLE_BRUSH_WIDTHS,
  DOODLE_PALETTE,
  doodleStrokeToSvgPath,
  type DoodleDrawing,
} from "../shared/index.js";
import { useDoodleDriftTheme } from "./theme.js";

const PAPER_BG = "#FFFDF7";
const PAPER_DOTS = "#E6DAC6";
const PAPER_FRAME = "#EADFCE";

export interface DoodleSvgProps {
  drawing: DoodleDrawing;
  animate?: boolean;
  hiddenByMod?: boolean;
  timedOutBlank?: boolean;
  className?: string;
  paperTone?: "paper" | "stage";
  ariaLabel?: string;
}

/**
 * Crisp vector renderer for Doodle Drift drawings.
 *
 * Uses the exact same quadratic midpoint Bezier path generator as the server
 * validation helpers (`doodleStrokeToSvgPath`) so sketches drawn on the phone
 * canvas land 1-to-1 on polaroids and the Big Screen Premiere. When `animate`
 * is true, each stroke draws itself progressively across ~1.2s via CSS
 * `pathLength`/`stroke-dasharray` (and respects `prefers-reduced-motion`).
 */
export function DoodleSvg({
  drawing,
  animate = false,
  hiddenByMod = false,
  timedOutBlank = false,
  className,
  paperTone = "paper",
  ariaLabel,
}: DoodleSvgProps) {
  useDoodleDriftTheme();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "") || "dd";
  const patternId = `dd-dots-${uid}`;
  const clipId = `dd-clip-${uid}`;

  const strokes = drawing?.strokes ?? [];
  const isStage = paperTone === "stage";
  const frameClass = ["dd-svg-frame", isStage ? "dd-svg-frame--stage" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  if (hiddenByMod) {
    return (
      <div className={frameClass}>
        <div
          className="dd-svg-shield"
          role="img"
          aria-label={ariaLabel ?? "Drawing hidden by the host"}
        >
          <span className="dd-svg-shield-icon" aria-hidden="true">
            <EyeOff size={isStage ? 42 : 28} />
          </span>
          <span className="dd-svg-shield-title">Hidden by Host</span>
          <span className="dd-svg-shield-sub">
            This doodle was tucked away during moderation.
          </span>
        </div>
      </div>
    );
  }

  if (timedOutBlank || strokes.length === 0) {
    return (
      <div className={frameClass}>
        <div
          className="dd-svg-blank"
          role="img"
          aria-label={
            ariaLabel ??
            (timedOutBlank
              ? "Blank doodle — ran out of ink"
              : "Empty sketchbook page — ran out of ink")
          }
        >
          <span className="dd-svg-blank-icon" aria-hidden="true">
            <PencilOff size={isStage ? 40 : 26} />
          </span>
          <span className="dd-svg-blank-title">Ran out of ink!</span>
          <span className="dd-svg-blank-sub">
            {timedOutBlank
              ? "The timer beat them to the sketch."
              : "No ink landed on the page."}
          </span>
        </div>
      </div>
    );
  }

  const count = strokes.length;
  const staggerMs = count > 1 ? Math.min(110, 780 / (count - 1)) : 0;
  const lastDelayMs = staggerMs * Math.max(0, count - 1);
  const durationMs = Math.max(200, Math.min(360, 1100 - lastDelayMs));
  const signature = strokes
    .map((stroke) => `${stroke.c}.${stroke.w}.${stroke.p.length}.${stroke.p[0] ?? 0}.${stroke.p[1] ?? 0}`)
    .join("|");

  return (
    <div className={frameClass}>
      <svg
        className="dd-svg"
        viewBox="0 0 1000 1000"
        role="img"
        aria-label={ariaLabel ?? "Hand-drawn doodle"}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <pattern id={patternId} width="34" height="34" patternUnits="userSpaceOnUse">
            <circle cx="17" cy="17" r="2.4" fill={PAPER_DOTS} />
          </pattern>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="1000" height="1000" rx="26" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {/* Sketchbook cream paper + delicate dot grid */}
          <rect x="0" y="0" width="1000" height="1000" fill={PAPER_BG} />
          <rect x="0" y="0" width="1000" height="1000" fill={`url(#${patternId})`} />
          <rect
            x="1.5"
            y="1.5"
            width="997"
            height="997"
            fill="none"
            stroke={PAPER_FRAME}
            strokeWidth="3"
          />
          {/* Corner paper tape */}
          <g className="dd-svg-tape" aria-hidden="true">
            <rect
              x="-16"
              y="62"
              width="176"
              height="46"
              rx="8"
              transform="rotate(-36 72 85)"
              fill="rgba(217, 79, 43, 0.18)"
              stroke="rgba(217, 79, 43, 0.3)"
              strokeWidth="2.5"
            />
            <rect
              x="842"
              y="894"
              width="176"
              height="46"
              rx="8"
              transform="rotate(-36 930 917)"
              fill="rgba(232, 163, 23, 0.2)"
              stroke="rgba(232, 163, 23, 0.34)"
              strokeWidth="2.5"
            />
          </g>
          {/* Doodle strokes */}
          <g className="dd-svg-strokes">
            {strokes.map((stroke, index) => {
              const color = DOODLE_PALETTE[stroke.c] ?? DOODLE_PALETTE[0];
              const width = DOODLE_BRUSH_WIDTHS[stroke.w] ?? DOODLE_BRUSH_WIDTHS[1];
              const d = doodleStrokeToSvgPath(stroke.p);
              if (!d) return null;
              const delayMs = animate ? Math.round(index * staggerMs) : 0;
              return (
                <path
                  key={`${signature}-${index}`}
                  className={animate ? "dd-svg-stroke dd-stroke-anim" : "dd-svg-stroke"}
                  d={d}
                  stroke={color.hex}
                  strokeWidth={width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  pathLength={animate ? 1 : undefined}
                  strokeDasharray={animate ? 1 : undefined}
                  style={
                    animate
                      ? {
                          animationDelay: `${delayMs}ms`,
                          animationDuration: `${durationMs}ms`,
                        }
                      : undefined
                  }
                />
              );
            })}
          </g>
        </g>
      </svg>
    </div>
  );
}

export default DoodleSvg;
