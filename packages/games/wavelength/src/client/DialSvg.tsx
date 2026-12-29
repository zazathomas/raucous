import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

import { PALETTE, ZONE_COLORS } from "./theme.js";

/* -------------------------------------------------------------------------- */
/* Geometry                                                                   */
/* -------------------------------------------------------------------------- */

const VB_W = 440;
const VB_H = 270;
/** Tighter vertical crop so the dial takes less height on phones and TVs. */
const VB_MIN_X = 0;
const VB_MIN_Y = 18;
const VB_VIEW_W = 440;
const VB_VIEW_H = 226;
const VB_VIEW = `${VB_MIN_X} ${VB_MIN_Y} ${VB_VIEW_W} ${VB_VIEW_H}`;
const CX = 220;
const CY = 230;
const R = 158;

function polar(radius: number, pos: number): { x: number; y: number } {
  const clamped = Math.min(100, Math.max(0, pos));
  const angle = Math.PI * (1 - clamped / 100);
  return {
    x: CX + radius * Math.cos(angle),
    y: CY - radius * Math.sin(angle),
  };
}

function arcPath(radius: number, p0: number, p1: number): string {
  const start = polar(radius, p0);
  const end = polar(radius, p1);
  const largeArc = Math.abs(p1 - p0) > 50 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function arcBandPath(rIn: number, rOut: number, p0: number, p1: number): string {
  const o0 = polar(rOut, p0);
  const o1 = polar(rOut, p1);
  const i1 = polar(rIn, p1);
  const i0 = polar(rIn, p0);
  const largeArc = Math.abs(p1 - p0) > 50 ? 1 : 0;
  return [
    `M ${o0.x.toFixed(2)} ${o0.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${o1.x.toFixed(2)} ${o1.y.toFixed(2)}`,
    `L ${i1.x.toFixed(2)} ${i1.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${i0.x.toFixed(2)} ${i0.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function clampPos(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface DialSvgPin {
  id: string;
  position: number;
  color: string;
  label?: string;
  /** Optional ring accent (used for the active team needle). */
  strong?: boolean;
}

export interface DialSvgProps {
  /** Primary needle position (0-100). Interactive drag updates this. */
  position?: number | null;
  onPositionChange?: (position: number) => void;
  interactive?: boolean;
  disabled?: boolean;
  /** Secret target position; only pass this when the viewer may see it. */
  targetPos?: number | null;
  /** Render the colored scoring wedges around targetPos. */
  showTarget?: boolean;
  /** Sweep the two-wing shutter open (dramatic reveal). */
  reveal?: boolean;
  /** Change to replay the reveal animation. */
  revealKey?: string | number;
  /** Multi-needle pins drawn on top of the dial (e.g. reveal pins). */
  pins?: DialSvgPin[];
  dark?: boolean;
  leftLabel: string;
  rightLabel: string;
  category?: string;
  accentColor?: string;
  ariaLabel?: string;
  /** Hide the built-in endpoint pills when a parent supplies its own cards. */
  hideEndpointPills?: boolean;
  /** Scale factor for the endpoint pills (1 = phone, ~1.5 = TV stage). */
  labelScale?: number;
  /** Hide the interactive controls (range + nudge buttons). */
  hideControls?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export function DialSvg({
  position = 50,
  onPositionChange,
  interactive = false,
  disabled = false,
  targetPos = null,
  showTarget = false,
  reveal = false,
  revealKey = 0,
  pins,
  dark = false,
  leftLabel,
  rightLabel,
  category,
  accentColor,
  ariaLabel = "Spectrum dial needle",
  hideEndpointPills = false,
  labelScale = 1,
  hideControls = false,
}: DialSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const [shutterOpen, setShutterOpen] = useState(false);

  const current = clampPos(position ?? 50);
  const active = interactive && !disabled;
  const accent = accentColor ?? (dark ? PALETTE.stageAccent : PALETTE.accent);

  useEffect(() => {
    if (!reveal) {
      setShutterOpen(false);
      return undefined;
    }
    const id = window.setTimeout(() => setShutterOpen(true), 90);
    return () => window.clearTimeout(id);
  }, [reveal, revealKey]);

  const updateFromClientPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg || !onPositionChange) return;

    let vx: number | null = null;
    let vy: number | null = null;

    // Preferred: invert the SVG's exact screen CTM, which already accounts for
    // the viewBox offset ("0 18 440 226") and xMidYMid meet letterboxing.
    const ctm = typeof svg.getScreenCTM === "function" ? svg.getScreenCTM() : null;
    if (ctm) {
      try {
        const point =
          typeof svg.createSVGPoint === "function"
            ? svg.createSVGPoint()
            : typeof DOMPoint === "function"
              ? new DOMPoint()
              : null;
        if (point) {
          point.x = clientX;
          point.y = clientY;
          const mapped = point.matrixTransform(ctm.inverse());
          if (Number.isFinite(mapped.x) && Number.isFinite(mapped.y)) {
            vx = mapped.x;
            vy = mapped.y;
          }
        }
      } catch {
        /* fall through to the geometric viewBox fallback */
      }
    }

    if (vx === null || vy === null) {
      // Fallback: render the viewBox rect with preserveAspectRatio="xMidYMid meet".
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scale = Math.min(rect.width / VB_VIEW_W, rect.height / VB_VIEW_H);
      if (!Number.isFinite(scale) || scale <= 0) return;
      const renderedWidth = VB_VIEW_W * scale;
      const renderedHeight = VB_VIEW_H * scale;
      const offsetX = rect.left + (rect.width - renderedWidth) / 2;
      const offsetY = rect.top + (rect.height - renderedHeight) / 2;
      vx = VB_MIN_X + (clientX - offsetX) / scale;
      vy = VB_MIN_Y + (clientY - offsetY) / scale;
    }

    if (vx === null || vy === null) return;
    let angle = Math.atan2(CY - vy, vx - CX);
    if (vy > CY) {
      angle = vx < CX ? Math.PI : 0;
    }
    angle = Math.min(Math.PI, Math.max(0, angle));
    const nextPos = ((Math.PI - angle) / Math.PI) * 100;
    onPositionChange(clampPos(nextPos));
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!active) return;
    draggingRef.current = true;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    updateFromClientPoint(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!active || !draggingRef.current) return;
    updateFromClientPoint(event.clientX, event.clientY);
  };

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!active || !onPositionChange) return;
    const step = event.shiftKey ? 5 : 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onPositionChange(clampPos(current - step));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onPositionChange(clampPos(current + step));
    } else if (event.key === "Home") {
      event.preventDefault();
      onPositionChange(0);
    } else if (event.key === "End") {
      event.preventDefault();
      onPositionChange(100);
    }
  };

  const nudge = (delta: number) => {
    if (!active || !onPositionChange) return;
    onPositionChange(clampPos(current + delta));
  };

  const colors = dark
    ? {
        track: "#2C241E",
        trackEdge: "#493C31",
        tick: "#7D6F60",
        tickMajor: "#D4C4B2",
        ink: PALETTE.feltText,
        muted: PALETTE.feltMuted,
        needle: accent,
        glow: "rgba(255, 122, 99, 0.55)",
        pinLabelBg: "#1B1612",
      }
    : {
        track: "#F3EBDD",
        trackEdge: "#E2D5C3",
        tick: "#BBA992",
        tickMajor: "#6F635A",
        ink: PALETTE.espresso,
        muted: PALETTE.muted,
        needle: accent,
        glow: "rgba(224, 90, 71, 0.4)",
        pinLabelBg: "#FFFDF9",
      };

  const zoneNear = dark ? ZONE_COLORS.nearDark : ZONE_COLORS.near;
  const zoneClose = dark ? ZONE_COLORS.closeDark : ZONE_COLORS.close;
  const zoneBull = dark ? ZONE_COLORS.bullseyeDark : ZONE_COLORS.bullseye;

  const ticks = [];
  for (let t = 0; t <= 100; t += 5) {
    const major = t % 10 === 0;
    const inner = polar(R + 12, t);
    const outer = polar(R + (major ? 22 : 17), t);
    ticks.push(
      <line
        key={`tick-${t}`}
        x1={inner.x}
        y1={inner.y}
        x2={outer.x}
        y2={outer.y}
        stroke={major ? colors.tickMajor : colors.tick}
        strokeWidth={major ? 2.4 : 1.4}
        strokeLinecap="round"
        opacity={major ? 0.85 : 0.55}
      />,
    );
  }

  const targetClamped = targetPos !== null ? clampPos(targetPos) : null;
  const wedgeVisible = showTarget && targetClamped !== null;

  const needleAngle = (Math.PI * (1 - current / 100) * 180) / Math.PI;
  const needleTip = polar(R - 22, current);
  const needleTail = polar(22, current);

  const renderPins = pins && pins.length > 0 ? pins : null;

  const widthForLabel = (text: string) => Math.max(32, Math.min(104, text.length * 7.2 + 16));

  const controlsStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    marginTop: 0,
  };

  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
      <svg
        ref={svgRef}
        className="wl-dial-svg"
        viewBox={VB_VIEW}
        role={interactive ? "slider" : "img"}
        aria-label={ariaLabel}
        aria-valuemin={interactive ? 0 : undefined}
        aria-valuemax={interactive ? 100 : undefined}
        aria-valuenow={interactive ? Math.round(current) : undefined}
        aria-valuetext={interactive ? `${Math.round(current)} out of 100` : undefined}
        aria-hidden={interactive ? undefined : false}
        tabIndex={active ? 0 : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        style={{
          cursor: active ? "grab" : "default",
          userSelect: "none",
          touchAction: active ? "none" : "auto",
        }}
      >
        {/* Base arc track */}
        <path
          d={arcBandPath(R - 19, R + 19, 0, 100)}
          fill={colors.track}
          stroke={colors.trackEdge}
          strokeWidth={1.5}
        />
        <path
          d={arcPath(R, 0, 100)}
          fill="none"
          stroke={colors.trackEdge}
          strokeWidth={1.2}
          strokeDasharray="3 7"
          opacity={0.75}
        />

        {/* Scoring wedges (only when target may be shown) */}
        {wedgeVisible && targetClamped !== null ? (
          <g>
            <path
              d={arcBandPath(R - 19, R + 19, Math.max(0, targetClamped - 19.5), Math.min(100, targetClamped + 19.5))}
              fill={zoneNear}
              opacity={0.42}
            />
            <path
              d={arcBandPath(R - 19, R + 19, Math.max(0, targetClamped - 11.5), Math.min(100, targetClamped + 11.5))}
              fill={zoneClose}
              opacity={0.75}
            />
            <path
              d={arcBandPath(R - 19, R + 19, Math.max(0, targetClamped - 4.5), Math.min(100, targetClamped + 4.5))}
              fill={zoneBull}
            />
            <path
              d={arcPath(R, Math.max(0, targetClamped - 19.5), Math.min(100, targetClamped + 19.5))}
              fill="none"
              stroke={zoneBull}
              strokeWidth={2.5}
              opacity={0.5}
            />
          </g>
        ) : null}

        {/* Tick marks */}
        <g>{ticks}</g>

        {/* Target marker */}
        {targetClamped !== null && showTarget && (!reveal || shutterOpen) ? (
          <g>
            {(() => {
              const marker = polar(R + 34, targetClamped);
              const ring = polar(R, targetClamped);
              const inner = polar(R + 22, targetClamped);
              return (
                <>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={marker.x}
                    y2={marker.y}
                    stroke={zoneBull}
                    strokeWidth={3}
                    strokeLinecap="round"
                  />
                  <circle cx={marker.x} cy={marker.y} r={7} fill={zoneBull} stroke={dark ? "#1C1815" : "#FFFDF9"} strokeWidth={2.5} />
                  <circle cx={ring.x} cy={ring.y} r={8} fill={dark ? "#1C1815" : "#FFFDF9"} stroke={zoneBull} strokeWidth={3} />
                  <circle cx={ring.x} cy={ring.y} r={2.6} fill={zoneBull} />
                </>
              );
            })()}
          </g>
        ) : null}

        {/* Center hub */}
        <circle cx={CX} cy={CY} r={13} fill={colors.track} stroke={colors.trackEdge} strokeWidth={2} />

        {/* Main needle */}
        {position !== null ? (
          <g
            className="wl-needle"
            style={{ transformOrigin: `${CX}px ${CY}px` }}
          >
            {active ? (
              <circle
                cx={needleTip.x}
                cy={needleTip.y}
                r={20}
                fill={accent}
                opacity={0.12}
              />
            ) : null}
            <line
              x1={needleTail.x}
              y1={needleTail.y}
              x2={needleTip.x}
              y2={needleTip.y}
              stroke={colors.needle}
              strokeWidth={6}
              strokeLinecap="round"
            />
            <circle
              cx={needleTip.x}
              cy={needleTip.y}
              r={9}
              fill={colors.needle}
              stroke={dark ? "#1C1815" : "#FFFDF9"}
              strokeWidth={2.5}
            />
            <circle cx={CX} cy={CY} r={5} fill={colors.needle} />
          </g>
        ) : null}

        {/* Revealed pins (multi-needle) */}
        {renderPins
          ? renderPins.map((pin) => {
              const p = clampPos(pin.position);
              const tip = polar(R - 26, p);
              const tail = polar(18, p);
              const labelAnchor = polar(R + 26, p);
              const strokeW = pin.strong ? 6 : 4;
              const label = pin.label ? pin.label.slice(0, 9) : "";
              const pillW = label ? widthForLabel(label) : 0;
              return (
                <g key={pin.id} className="wl-pop">
                  <line
                    x1={tail.x}
                    y1={tail.y}
                    x2={tip.x}
                    y2={tip.y}
                    stroke={pin.color}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    opacity={0.95}
                  />
                  <circle
                    cx={tip.x}
                    cy={tip.y}
                    r={pin.strong ? 8 : 6.5}
                    fill={pin.color}
                    stroke={dark ? "#1C1815" : "#FFFDF9"}
                    strokeWidth={2}
                  />
                  {label ? (
                    <g>
                      <rect
                        x={labelAnchor.x - pillW / 2}
                        y={labelAnchor.y - 11}
                        width={pillW}
                        height={22}
                        rx={11}
                        fill={colors.pinLabelBg}
                        stroke={pin.color}
                        strokeWidth={1.5}
                      />
                      <text
                        x={labelAnchor.x}
                        y={labelAnchor.y + 4.2}
                        textAnchor="middle"
                        fontSize={12}
                        fontWeight={800}
                        fill={dark ? PALETTE.feltText : PALETTE.espresso}
                        fontFamily="inherit"
                      >
                        {label}
                      </text>
                    </g>
                  ) : null}
                </g>
              );
            })
          : null}

        {/* Two-wing shutter curtains (reveal only) */}
        {reveal ? (
          <g>
            <path
              className={`wl-shutter-wing ${
                shutterOpen ? "wl-shutter-open-left" : ""
              }`}
              d={arcBandPath(R - 21, R + 21, 0, 50)}
              fill={dark ? "#3A2B22" : "#FFFDF9"}
              stroke={dark ? "#6A5140" : "#D6C7B3"}
              strokeWidth={2}
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
            <path
              className={`wl-shutter-wing ${
                shutterOpen ? "wl-shutter-open-right" : ""
              }`}
              d={arcBandPath(R - 21, R + 21, 50, 100)}
              fill={dark ? "#3A2B22" : "#FFFDF9"}
              stroke={dark ? "#6A5140" : "#D6C7B3"}
              strokeWidth={2}
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
            <line
              x1={CX}
              y1={CY - R - 21}
              x2={CX}
              y2={CY - R + 21}
              stroke={dark ? "#8A6B55" : "#D6C7B3"}
              strokeWidth={2.5}
              opacity={shutterOpen ? 0.2 : 0.9}
              style={{ transition: "opacity 0.4s ease" }}
            />
          </g>
        ) : null}

        {/* Subtle numeric scale labels */}
        <text
          x={polar(R + 30, 0).x}
          y={polar(R + 30, 0).y + 5}
          textAnchor="middle"
          fontSize={12}
          fontWeight={800}
          fill={colors.muted}
          fontFamily="inherit"
        >
          0
        </text>
        <text
          x={CX}
          y={CY - R - 38}
          textAnchor="middle"
          fontSize={12}
          fontWeight={800}
          fill={colors.muted}
          fontFamily="inherit"
        >
          50
        </text>
        <text
          x={polar(R + 30, 100).x}
          y={polar(R + 30, 100).y + 5}
          textAnchor="middle"
          fontSize={12}
          fontWeight={800}
          fill={colors.muted}
          fontFamily="inherit"
        >
          100
        </text>

        {/* Invisible drag hit target for easier touch */}
        {active ? (
          <rect
            x={12}
            y={30}
            width={VB_W - 24}
            height={VB_H - 46}
            fill="transparent"
            pointerEvents="all"
            aria-hidden="true"
          />
        ) : null}

        {/* angle variable kept for clarity of intent */}
        <desc>{`Needle at ${Math.round(current)} of 100. Angle ${Math.round(needleAngle)} degrees.`}</desc>
      </svg>

      {/* Endpoint pills anchored under the dial's left/right ends */}
      {!hideEndpointPills ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            marginTop: -2,
            minWidth: 0,
          }}
        >
          <div
            style={{
              flex: "1 1 0",
              minWidth: 0,
              textAlign: "left",
              padding: labelScale > 1 ? "8px 14px" : "4px 8px",
              borderRadius: labelScale > 1 ? 16 : 12,
              background: dark ? "rgba(255,255,255,0.06)" : PALETTE.cardAlt,
              border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
              borderLeft: `4px solid ${accent}`,
              fontSize: 12 * labelScale,
              fontWeight: 800,
              lineHeight: 1.2,
              color: dark ? PALETTE.feltText : PALETTE.espresso,
              overflow: "hidden",
            }}
          >
            <span
              style={{
                display: "block",
                fontSize: 10 * labelScale,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: dark ? PALETTE.feltMuted : PALETTE.muted,
                lineHeight: 1.15,
              }}
            >
              Left
            </span>
            <span
              style={{
                display: "block",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {leftLabel}
            </span>
          </div>
          {category && category.trim().length > 0 && category.trim().length <= 32 ? (
            <span
              style={{
                flex: "0 1 auto",
                minWidth: 0,
                maxWidth: "36%",
                padding: labelScale > 1 ? "5px 10px" : "4px 8px",
                borderRadius: 999,
                background: dark ? "rgba(224, 90, 71, 0.22)" : PALETTE.terracottaSoft,
                border: `1px solid ${dark ? "rgba(224, 90, 71, 0.45)" : PALETTE.terracottaBorder}`,
                color: dark ? "#FFC4B3" : PALETTE.rust,
                fontSize: 10.5 * Math.min(labelScale, 1.2),
                fontWeight: 800,
                letterSpacing: "0.05em",
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
                textAlign: "center",
                lineHeight: 1.15,
                maxHeight: 44,
                overflow: "hidden",
              }}
            >
              {category}
            </span>
          ) : null}
          <div
            style={{
              flex: "1 1 0",
              minWidth: 0,
              textAlign: "right",
              padding: labelScale > 1 ? "8px 14px" : "6px 10px",
              borderRadius: 16,
              background: dark ? "rgba(255,255,255,0.06)" : PALETTE.cardAlt,
              border: `1px solid ${dark ? PALETTE.feltBorder : PALETTE.border}`,
              borderRight: `4px solid ${accent}`,
              fontSize: 13 * labelScale,
              fontWeight: 800,
              color: dark ? PALETTE.feltText : PALETTE.espresso,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            <span
              style={{
                display: "block",
                fontSize: 11 * labelScale,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: dark ? PALETTE.feltMuted : PALETTE.muted,
                marginBottom: 1,
              }}
            >
              Right
            </span>
            {rightLabel}
          </div>
        </div>
      ) : null}

      {/* Accessible range + nudge controls */}
      {interactive && !hideControls ? (
        <div style={controlsStyle}>
          <input
            type="range"
            className="wl-range"
            min={0}
            max={100}
            step={1}
            value={Math.round(current)}
            disabled={disabled}
            aria-label={`${ariaLabel} (slider)`}
            onChange={(event) => {
              if (!onPositionChange) return;
              onPositionChange(clampPos(Number(event.target.value)));
            }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
              minWidth: 0,
            }}
          >
            {([
              { delta: -5, label: "−5", aria: "Nudge needle left by 5" },
              { delta: -1, label: "−1", aria: "Nudge needle left by 1" },
            ] as const).map((item) => (
              <button
                key={item.delta}
                type="button"
                className="wl-btn wl-btn-ghost"
                disabled={!active}
                aria-label={item.aria}
                onClick={() => nudge(item.delta)}
                style={{
                  flex: "0 0 44px",
                  minWidth: 40,
                  minHeight: 44,
                  padding: "6px 4px",
                  fontSize: 14,
                }}
              >
                <Minus size={13} />
                {item.label.replace("−", "")}
              </button>
            ))}
            <div
              className="wl-tabular"
              aria-live="polite"
              style={{
                flex: 1,
                textAlign: "center",
                fontSize: 22,
                fontWeight: 900,
                color: PALETTE.espresso,
                lineHeight: 1,
              }}
            >
              {Math.round(current)}
              <span style={{ fontSize: 11, fontWeight: 700, color: PALETTE.muted }}> / 100</span>
            </div>
            {([
              { delta: 1, label: "+1", aria: "Nudge needle right by 1" },
              { delta: 5, label: "+5", aria: "Nudge needle right by 5" },
            ] as const).map((item) => (
              <button
                key={item.delta}
                type="button"
                className="wl-btn wl-btn-ghost"
                disabled={!active}
                aria-label={item.aria}
                onClick={() => nudge(item.delta)}
                style={{
                  flex: "0 0 44px",
                  minWidth: 40,
                  minHeight: 44,
                  padding: "6px 4px",
                  fontSize: 14,
                }}
              >
                <Plus size={13} />
                {item.label.replace("+", "")}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
