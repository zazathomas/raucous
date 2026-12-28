/* -------------------------------------------------------------------------- */
/* Haptic feedback — safe wrappers around navigator.vibrate                   */
/* -------------------------------------------------------------------------- */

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

function vibrate(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  if (prefersReducedMotion()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* Haptics are a nice-to-have — never break gameplay. */
  }
}

/** Light tap acknowledgement for selecting pills, cards and buttons. */
export function hapticTap(): void {
  vibrate(12);
}

/** Ultra-short tick for wheel pegs and countdown beats. */
export function hapticTick(): void {
  vibrate(8);
}

/** Positive three-beat pattern for correct answers and wins. */
export function hapticSuccess(): void {
  vibrate([18, 30, 28]);
}

/** Low double-thud for wrong answers and busts. */
export function hapticWrong(): void {
  vibrate([40, 25, 40]);
}

/** Celebratory rollout for fanfares and victory ceremonies. */
export function hapticFanfare(): void {
  vibrate([20, 40, 20, 40, 55]);
}
