export type LeaveNavigationPlan = { mode: "unwind"; steps: number } | { mode: "replace" };

/**
 * Whether this tab has a prior history entry we can unwind to instead of
 * replacing the current entry with a duplicate. BrowserRouter tracks its stack
 * index in `history.state.idx`; a full-page arrival from another same-origin
 * page can still be detected via `document.referrer`.
 */
export function hasPriorHistoryEntry(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const state = window.history.state as { idx?: unknown } | null;
    if (state && typeof state.idx === "number" && state.idx > 0) return true;
    if (window.history.length <= 1) return false;
    if (!document.referrer) return false;
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return window.history.length > 1;
  }
}

/**
 * Decide how leaving a room should unwind history.
 *
 * - Lobby reached from Home: step back to the existing "/" entry (1 step).
 * - In-game: the guard sits above the room, so reaching Home from Home takes
 *   2 steps; a direct deep link only pops the guard (1 step) and lets the
 *   popstate handler replace the room entry.
 * - Deep link / fresh tab lobby: replace the room entry with the target.
 */
export function planLeaveNavigation(
  target: string,
  hasGuard: boolean,
  hasPriorEntry: boolean,
): LeaveNavigationPlan {
  if (hasGuard) {
    return {
      mode: "unwind",
      steps: target === "/" && hasPriorEntry ? 2 : 1,
    };
  }
  if (target === "/" && hasPriorEntry) {
    return { mode: "unwind", steps: 1 };
  }
  return { mode: "replace" };
}
