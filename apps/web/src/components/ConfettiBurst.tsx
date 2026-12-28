import { useEffect, useRef } from "react";
import type { JSX } from "react";

/* -------------------------------------------------------------------------- */
/* Full-viewport canvas confetti burst                                        */
/* -------------------------------------------------------------------------- */

export interface ConfettiBurstProps {
  trigger: string | number | null;
  dark?: boolean;
  intensity?: "subtle" | "celebration";
}

const RISO_PALETTE = ["#FF3B1F", "#0085FF", "#FFD000", "#00A86B", "#141414"] as const;
const CLUBHOUSE_PALETTE = ["#E05A47", "#E6A23C", "#4E9A6F", "#3B6FD8", "#FAF6EF"] as const;

const MAX_LIFETIME_MS = 2_600;
const GRAVITY = 1_150;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  rotation: number;
  spin: number;
  shape: "rect" | "circle";
  age: number;
  life: number;
  wobble: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function createParticles(
  count: number,
  width: number,
  height: number,
  palette: readonly string[],
  celebration: boolean,
): Particle[] {
  const particles: Particle[] = [];
  for (let i = 0; i < count; i += 1) {
    const color = palette[i % palette.length] ?? "#E05A47";
    const isCenter = celebration && i % 5 === 4;
    const side = i % 2 === 0 ? -1 : 1;

    let originX: number;
    let originY: number;
    let angle: number;
    let speed: number;

    if (isCenter) {
      originX = width * (0.32 + Math.random() * 0.36);
      originY = height * 0.58;
      angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      speed = 380 + Math.random() * 420;
    } else {
      originX = side < 0 ? width * 0.05 : width * 0.95;
      originY = height * 0.95;
      angle =
        (side < 0 ? -Math.PI / 2 - 0.52 : -Math.PI / 2 + 0.52) +
        (Math.random() - 0.5) * 0.68;
      speed = (celebration ? 820 : 640) + Math.random() * 420;
    }

    const isCircle = i % 3 === 1;
    const baseSize = 7 + Math.random() * 6;

    particles.push({
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      width: isCircle ? baseSize : baseSize,
      height: isCircle ? baseSize : baseSize + 4 + Math.random() * 5,
      color,
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 18,
      shape: isCircle ? "circle" : "rect",
      age: Math.random() * 80,
      life: 1_500 + Math.random() * 800,
      wobble: Math.random() * Math.PI * 2,
    });
  }
  return particles;
}

export function ConfettiBurst({
  trigger,
  dark = false,
  intensity = "celebration",
}: ConfettiBurstProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!trigger) return;
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (prefersReducedMotion()) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isRiso = document.documentElement.dataset.theme === "riso";
    const palette = isRiso ? RISO_PALETTE : CLUBHOUSE_PALETTE;
    const celebration = intensity === "celebration";
    const particles = createParticles(
      celebration ? 95 : 45,
      width,
      height,
      palette,
      celebration,
    );

    const outline = isRiso ? "rgba(246, 241, 227, 0.4)" : "rgba(255, 255, 255, 0.35)";
    let raf = 0;
    let stopped = false;
    const startedAt = performance.now();
    let lastFrame = startedAt;

    const frame = (now: number) => {
      if (stopped) return;
      const elapsed = now - startedAt;
      const dt = Math.min(0.033, Math.max(0, (now - lastFrame) / 1_000));
      lastFrame = now;

      ctx.clearRect(0, 0, width, height);

      let alive = 0;
      for (const p of particles) {
        p.age += dt * 1_000;
        if (p.age >= p.life) continue;
        alive += 1;

        p.vy += GRAVITY * dt;
        p.vx *= 1 - 1.1 * dt;
        p.vy *= 1 - 0.22 * dt;
        p.x += (p.vx + Math.sin(p.age / 140 + p.wobble) * 34) * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;

        const lifeRatio = p.age / p.life;
        const alpha = lifeRatio < 0.72 ? 1 : Math.max(0, 1 - (lifeRatio - 0.72) / 0.28);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, p.width * 0.5), 0, Math.PI * 2);
          ctx.fill();
          if (dark) {
            ctx.strokeStyle = outline;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        } else {
          ctx.fillRect(-p.width / 2, -p.height / 2, p.width, p.height);
          if (dark) {
            ctx.strokeStyle = outline;
            ctx.lineWidth = 1;
            ctx.strokeRect(-p.width / 2, -p.height / 2, p.width, p.height);
          }
        }
        ctx.restore();
      }

      if (alive > 0 && elapsed < MAX_LIFETIME_MS) {
        raf = window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    raf = window.requestAnimationFrame(frame);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(raf);
      try {
        ctx.clearRect(0, 0, width, height);
      } catch {
        /* ignore */
      }
    };
  }, [trigger, dark, intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
