import { Eraser, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import {
  DOODLE_BRUSH_WIDTHS,
  DOODLE_MAX_POINTS_PER_STROKE,
  DOODLE_MAX_STROKES,
  DOODLE_MAX_TOTAL_COORDS,
  DOODLE_PALETTE,
  countDrawingCoords,
  type DoodleBrushSize,
  type DoodleColorIndex,
  type DoodleDrawing,
  type DoodleStroke,
} from "../shared/index.js";
import { useDoodleDriftTheme } from "./theme.js";

const VIEWBOX = 1000;
/** Minimum movement in 1000-space before another drag sample is captured. */
const MIN_POINT_DISTANCE = 10;
/** Ramer-Douglas-Peucker tolerance in 1000-space on pointer up. */
const SIMPLIFY_TOLERANCE = 5;

const BRUSH_LABELS = ["Fine brush", "Marker brush", "Chunky brush"] as const;
const BRUSH_DOT_PX = [5, 9, 14] as const;

interface Pt {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/* -------------------------------------------------------------------------- */
/* Path simplification (lightweight Ramer-Douglas-Peucker)                    */
/* -------------------------------------------------------------------------- */

function simplifyFlatPath(flat: readonly number[], tolerance: number): number[] {
  const pointCount = Math.floor(flat.length / 2);
  if (pointCount <= 0) return [];

  const points: Pt[] = [];
  for (let i = 0; i < pointCount; i += 1) {
    points.push({
      x: clamp(Math.round(flat[i * 2] ?? 0), 0, VIEWBOX),
      y: clamp(Math.round(flat[i * 2 + 1] ?? 0), 0, VIEWBOX),
    });
  }

  if (points.length <= 2) {
    return points.flatMap((pt) => [pt.x, pt.y]);
  }

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const tolSq = tolerance * tolerance;
  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [start, end] = range;
    if (end - start < 2) continue;
    const a = points[start];
    const b = points[end];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;

    let maxDistSq = -1;
    let maxIndex = -1;
    for (let i = start + 1; i < end; i += 1) {
      const pt = points[i];
      if (!pt) continue;
      let t = lenSq > 0 ? ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq : 0;
      t = clamp(t, 0, 1);
      const projX = a.x + t * dx;
      const projY = a.y + t * dy;
      const distSq = (pt.x - projX) ** 2 + (pt.y - projY) ** 2;
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        maxIndex = i;
      }
    }

    if (maxDistSq > tolSq && maxIndex > start && maxIndex < end) {
      keep[maxIndex] = 1;
      stack.push([start, maxIndex], [maxIndex, end]);
    }
  }

  const out: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) {
      const pt = points[i];
      if (pt) out.push(pt.x, pt.y);
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Canvas rendering (matches DoodleSvg quadratic midpoint curves 1-to-1)      */
/* -------------------------------------------------------------------------- */

function hexForColorIndex(index: number): string {
  return (DOODLE_PALETTE[index] ?? DOODLE_PALETTE[0]).hex;
}

function widthForBrush(index: number): number {
  return DOODLE_BRUSH_WIDTHS[index] ?? DOODLE_BRUSH_WIDTHS[1];
}

function traceStrokePath(ctx: CanvasRenderingContext2D, p: readonly number[]): boolean {
  const pointCount = Math.floor(p.length / 2);
  if (pointCount <= 0) return false;

  const x0 = p[0] ?? 0;
  const y0 = p[1] ?? 0;
  ctx.beginPath();

  if (pointCount === 1) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + 0.1, y0);
    return true;
  }

  const lastX = p[(pointCount - 1) * 2] ?? 0;
  const lastY = p[(pointCount - 1) * 2 + 1] ?? 0;

  if (pointCount === 2) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(lastX, lastY);
    return true;
  }

  ctx.moveTo(x0, y0);
  for (let i = 1; i < pointCount - 1; i += 1) {
    const cx = p[i * 2] ?? 0;
    const cy = p[i * 2 + 1] ?? 0;
    const nextX = p[(i + 1) * 2] ?? 0;
    const nextY = p[(i + 1) * 2 + 1] ?? 0;
    ctx.quadraticCurveTo(cx, cy, (cx + nextX) / 2, (cy + nextY) / 2);
  }
  ctx.lineTo(lastX, lastY);
  return true;
}

function paintStroke(ctx: CanvasRenderingContext2D, stroke: DoodleStroke): void {
  const isEraser = (DOODLE_PALETTE[stroke.c] ?? DOODLE_PALETTE[0]).isEraser;
  ctx.save();
  if (!traceStrokePath(ctx, stroke.p)) {
    ctx.restore();
    return;
  }
  ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
  ctx.strokeStyle = hexForColorIndex(stroke.c);
  ctx.lineWidth = widthForBrush(stroke.w);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

function paintCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  strokes: readonly DoodleStroke[],
  liveStroke: DoodleStroke | null,
): void {
  const width = canvas.width;
  const height = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (width <= 0 || height <= 0) return;

  ctx.setTransform(width / VIEWBOX, 0, 0, height / VIEWBOX, 0, 0);
  for (const stroke of strokes) {
    paintStroke(ctx, stroke);
  }
  if (liveStroke) {
    paintStroke(ctx, liveStroke);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function syncBackingStore(canvas: HTMLCanvasElement): void {
  const dpr =
    typeof window !== "undefined" ? clamp(window.devicePixelRatio || 1, 1, 3) : 1;
  let cssSize = 320;
  try {
    const rect = canvas.getBoundingClientRect();
    cssSize = rect.width || canvas.clientWidth || 320;
  } catch {
    cssSize = canvas.clientWidth || 320;
  }
  const target = Math.max(1, Math.round(cssSize * dpr));
  if (canvas.width !== target || canvas.height !== target) {
    canvas.width = target;
    canvas.height = target;
  }
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export interface DoodleCanvasProps {
  value: DoodleDrawing;
  onChange: (next: DoodleDrawing) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * One-finger mobile & desktop HTML5 canvas drawing studio.
 *
 * Tracks only a single primary pointer so stray palm/second-finger touches
 * never jump strokes across the page, simplifies paths with RDP on release,
 * and keeps ink usage inside the server's coordinate/stroke budgets.
 */
export function DoodleCanvas({
  value,
  onChange,
  disabled = false,
  ariaLabel,
}: DoodleCanvasProps) {
  useDoodleDriftTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const liveStrokeRef = useRef<DoodleStroke | null>(null);
  const lastPointRef = useRef<Pt | null>(null);

  const [colorIndex, setColorIndex] = useState<DoodleColorIndex>(0);
  const [brushIndex, setBrushIndex] = useState<DoodleBrushSize>(1);
  const [inkBlocked, setInkBlocked] = useState(false);

  const strokes = value.strokes;
  const strokeCount = strokes.length;
  const totalCoords = countDrawingCoords(value);
  const inkFull =
    strokeCount >= DOODLE_MAX_STROKES || totalCoords + 2 > DOODLE_MAX_TOTAL_COORDS;
  const inkAlmostFull =
    strokeCount >= DOODLE_MAX_STROKES - 2 ||
    totalCoords >= DOODLE_MAX_TOTAL_COORDS - 80;
  const showInkChip = inkBlocked || inkAlmostFull;

  const redraw = useCallback(
    (liveOverride?: DoodleStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      syncBackingStore(canvas);
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext("2d");
      } catch {
        ctx = null;
      }
      if (!ctx) return;
      const live = liveOverride === undefined ? liveStrokeRef.current : liveOverride;
      paintCanvas(canvas, ctx, value.strokes, live);
    },
    [value],
  );

  // Redraw whenever committed strokes change.
  useEffect(() => {
    redraw(null);
  }, [redraw]);

  // Keep backing store crisp across rotations / layout resizes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleResize = () => redraw();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", handleResize);
      return () => window.removeEventListener("resize", handleResize);
    }
    const observer = new ResizeObserver(handleResize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw]);

  // Clear blocked notice once ink frees up (undo / clear).
  useEffect(() => {
    if (!inkAlmostFull) setInkBlocked(false);
  }, [inkAlmostFull]);

  // Drop any in-flight stroke when the canvas gets locked.
  useEffect(() => {
    if (!disabled) return;
    activePointerRef.current = null;
    liveStrokeRef.current = null;
    lastPointRef.current = null;
    redraw(null);
  }, [disabled, redraw]);

  const getPointerId = (event: ReactPointerEvent<HTMLCanvasElement>): number =>
    typeof event.pointerId === "number" ? event.pointerId : 1;

  const toCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>): Pt => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    let rect: DOMRect;
    try {
      rect = canvas.getBoundingClientRect();
    } catch {
      return { x: 0, y: 0 };
    }
    const width = rect.width || VIEWBOX;
    const height = rect.height || VIEWBOX;
    const nx = (event.clientX - rect.left) / width;
    const ny = (event.clientY - rect.top) / height;
    return {
      x: clamp(Math.round(nx * VIEWBOX), 0, VIEWBOX),
      y: clamp(Math.round(ny * VIEWBOX), 0, VIEWBOX),
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (activePointerRef.current !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    if (inkFull) {
      setInkBlocked(true);
      return;
    }

    const pointerId = getPointerId(event);
    activePointerRef.current = pointerId;
    try {
      if (typeof event.currentTarget.setPointerCapture === "function") {
        event.currentTarget.setPointerCapture(pointerId);
      }
    } catch {
      // Synthetic tests or browsers without pointer capture still work fine.
    }
    if (event.cancelable) event.preventDefault();

    const pt = toCanvasPoint(event);
    const stroke: DoodleStroke = {
      c: colorIndex,
      w: brushIndex,
      p: [pt.x, pt.y],
    };
    liveStrokeRef.current = stroke;
    lastPointRef.current = pt;
    redraw(stroke);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const pointerId = getPointerId(event);
    if (activePointerRef.current !== pointerId) return;
    const stroke = liveStrokeRef.current;
    if (!stroke) return;
    if (event.cancelable) event.preventDefault();

    const pt = toCanvasPoint(event);
    const prevX =
      stroke.p.length >= 2 ? stroke.p[stroke.p.length - 2] ?? pt.x : lastPointRef.current?.x ?? pt.x;
    const prevY =
      stroke.p.length >= 2 ? stroke.p[stroke.p.length - 1] ?? pt.y : lastPointRef.current?.y ?? pt.y;
    if (Math.hypot(pt.x - prevX, pt.y - prevY) < MIN_POINT_DISTANCE) return;
    if (stroke.p.length >= DOODLE_MAX_POINTS_PER_STROKE * 2) return;

    stroke.p.push(pt.x, pt.y);
    lastPointRef.current = pt;
    redraw(stroke);
  };

  const releaseCapture = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    pointerId: number,
  ) => {
    try {
      if (typeof event.currentTarget.releasePointerCapture === "function") {
        event.currentTarget.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const pointerId = getPointerId(event);
    if (activePointerRef.current !== pointerId) return;
    activePointerRef.current = null;
    releaseCapture(event, pointerId);
    if (event.cancelable) event.preventDefault();

    const live = liveStrokeRef.current;
    liveStrokeRef.current = null;
    lastPointRef.current = null;

    if (disabled || !live || live.p.length < 2) {
      redraw(null);
      return;
    }

    if (value.strokes.length >= DOODLE_MAX_STROKES) {
      setInkBlocked(true);
      redraw(null);
      return;
    }

    const remaining = DOODLE_MAX_TOTAL_COORDS - countDrawingCoords(value);
    if (remaining < 2) {
      setInkBlocked(true);
      redraw(null);
      return;
    }

    let simplified = simplifyFlatPath(live.p, SIMPLIFY_TOLERANCE);
    if (simplified.length < 2) {
      simplified = [live.p[0] ?? 0, live.p[1] ?? 0];
    }
    if (simplified.length > remaining) {
      const maxPairs = Math.max(1, Math.floor(remaining / 2));
      simplified = simplified.slice(0, maxPairs * 2);
    }

    const committed: DoodleStroke = { c: live.c, w: live.w, p: simplified };
    redraw(null);
    onChange({ strokes: [...value.strokes, committed] });
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const pointerId = getPointerId(event);
    if (activePointerRef.current !== pointerId) return;
    activePointerRef.current = null;
    liveStrokeRef.current = null;
    lastPointRef.current = null;
    releaseCapture(event, pointerId);
    redraw(null);
  };

  const handleUndo = () => {
    if (disabled || value.strokes.length === 0) return;
    setInkBlocked(false);
    onChange({ strokes: value.strokes.slice(0, -1) });
  };

  const handleClear = () => {
    if (disabled || value.strokes.length === 0) return;
    setInkBlocked(false);
    onChange({ strokes: [] });
  };

  return (
    <div className="dd-canvas-shell">
      <div
        className={`dd-canvas-frame${disabled ? " dd-canvas-frame--disabled" : ""}`}
      >
        <canvas
          ref={canvasRef}
          className={`dd-canvas-el${disabled ? " dd-canvas-el--locked" : ""}`}
          aria-label={ariaLabel ?? "Doodle drawing canvas"}
          aria-disabled={disabled || undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        />
        {!disabled && strokeCount === 0 ? (
          <div className="dd-canvas-hint" aria-hidden="true">
            <span>Sketch here with one finger</span>
          </div>
        ) : null}
      </div>

      <div className="dd-toolbar" role="group" aria-label="Drawing tools">
        <div className="dd-swatch-row" role="group" aria-label="Marker colors">
          {DOODLE_PALETTE.map((swatch) => {
            const active = colorIndex === swatch.id;
            return (
              <button
                key={swatch.id}
                type="button"
                className={`dd-swatch${swatch.isEraser ? " dd-swatch--eraser" : ""}`}
                aria-label={swatch.isEraser ? "Eraser" : `${swatch.name} marker`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setColorIndex(swatch.id)}
              >
                {swatch.isEraser ? (
                  <span className="dd-swatch-dot dd-swatch-dot--eraser" aria-hidden="true">
                    <Eraser size={15} />
                  </span>
                ) : (
                  <span
                    className="dd-swatch-dot"
                    style={{ backgroundColor: swatch.hex }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="dd-tool-row">
          <div className="dd-brush-group" role="group" aria-label="Brush thickness">
            {DOODLE_BRUSH_WIDTHS.map((_, index) => {
              const active = brushIndex === index;
              const dotPx = BRUSH_DOT_PX[index] ?? 9;
              const label = BRUSH_LABELS[index] ?? "Brush";
              return (
                <button
                  key={index}
                  type="button"
                  className="dd-brush-btn"
                  aria-label={label}
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => setBrushIndex(index)}
                >
                  <span
                    className="dd-brush-dot"
                    style={{ width: `${dotPx}px`, height: `${dotPx}px` }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="dd-tool-btn"
            aria-label="Undo last stroke"
            disabled={disabled || strokeCount === 0}
            onClick={handleUndo}
          >
            <Undo2 size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="dd-tool-btn"
            aria-label="Clear drawing"
            disabled={disabled || strokeCount === 0}
            onClick={handleClear}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>

          <span
            className="dd-ink-meter dd-tabular"
            aria-label={`${strokeCount} of ${DOODLE_MAX_STROKES} strokes used`}
          >
            {strokeCount}/{DOODLE_MAX_STROKES}
          </span>
        </div>

        {showInkChip ? (
          <div className="dd-ink-chip dd-tabular" role="status">
            <TriangleAlert size={13} aria-hidden="true" />
            <span>Ink full — undo or seal!</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default DoodleCanvas;
