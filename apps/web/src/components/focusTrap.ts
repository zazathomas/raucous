import { useEffect, useRef } from "react";
import type { RefObject } from "react";

/* -------------------------------------------------------------------------- */
/* Modal focus trap — initial focus, Tab cycling, and focus restore           */
/* -------------------------------------------------------------------------- */

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "button:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[tabindex]",
  "[contenteditable='true']",
].join(",");

/**
 * Pure focus-order step used by the Tab handler. `currentIndex` is -1 when the
 * dialog container itself holds focus, in which case Tab enters the first item
 * and Shift+Tab jumps to the last.
 */
export function nextFocusIndex(
  currentIndex: number,
  count: number,
  shiftKey: boolean,
): number {
  if (count <= 0) return -1;
  if (currentIndex < 0) return shiftKey ? count - 1 : 0;
  if (shiftKey) return (currentIndex - 1 + count) % count;
  return (currentIndex + 1) % count;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((node) => {
    if (node.tabIndex < 0) return false;
    if (node.hasAttribute("disabled")) return false;
    if (node.getAttribute("aria-hidden") === "true") return false;
    if (node.hasAttribute("hidden")) return false;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Stacked focus traps                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Module-level stack of mounted traps. Only the topmost trap is allowed to act
 * on Tab / Escape, so a dialog opened on top of another (e.g. the game wheel
 * over a sheet) never fights the dialog underneath it for key handling.
 */
const activeTraps: symbol[] = [];

/** True when `id` is the most recently activated trap still mounted. */
export function isTopmostFocusTrap(id: symbol): boolean {
  return activeTraps.length > 0 && activeTraps[activeTraps.length - 1] === id;
}

/** Number of traps currently on the stack (test/diagnostic helper). */
export function activeFocusTrapCount(): number {
  return activeTraps.length;
}

/** Test helper: clear every registered trap. */
export function resetFocusTrapStack(): void {
  activeTraps.length = 0;
}

function pushFocusTrap(id: symbol): void {
  activeTraps.push(id);
}

function popFocusTrap(id: symbol): void {
  const index = activeTraps.lastIndexOf(id);
  if (index >= 0) activeTraps.splice(index, 1);
}

export interface FocusTrapActivationOptions<T extends HTMLElement = HTMLElement> {
  /** Container whose focusable descendants are cycled through. */
  getContainer: () => T | null;
  /** Called when Escape is pressed while this trap is topmost. */
  onEscape?: () => void;
  /** Document to listen on (defaults to the global document). */
  doc?: Document;
  /** Trap identity; defaults to a fresh symbol per activation. */
  trapId?: symbol;
}

/**
 * Register a trap on the global stack, move focus into its container, and
 * route Tab / Shift+Tab / Escape to it only while it is the topmost trap.
 * Returns a disposer that unregisters the trap and drops its listener.
 */
export function activateFocusTrap<T extends HTMLElement>(
  options: FocusTrapActivationOptions<T>,
): () => void {
  const { getContainer, onEscape } = options;
  const trapId = options.trapId ?? Symbol("focus-trap");
  const doc = options.doc ?? (typeof document === "undefined" ? null : document);
  if (!doc) return () => {};

  const focusContainer = () => {
    const node = getContainer();
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
    } catch {
      node.focus();
    }
  };

  focusContainer();
  pushFocusTrap(trapId);

  const handleKeyDown = (event: KeyboardEvent) => {
    // Only the topmost dialog reacts to keys.
    if (!isTopmostFocusTrap(trapId)) return;

    if (event.key === "Escape") {
      if (onEscape) {
        event.preventDefault();
        onEscape();
      }
      return;
    }
    if (event.key !== "Tab") return;

    const node = getContainer();
    if (!node) return;

    const focusables = getFocusableElements(node);
    if (focusables.length === 0) {
      event.preventDefault();
      focusContainer();
      return;
    }

    const activeElement = doc.activeElement as HTMLElement | null;
    const currentIndex = activeElement ? focusables.indexOf(activeElement) : -1;
    const nextIndex = nextFocusIndex(currentIndex, focusables.length, event.shiftKey);
    event.preventDefault();
    const target = focusables[nextIndex];
    if (target) {
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
    }
  };

  doc.addEventListener("keydown", handleKeyDown, true);
  return () => {
    doc.removeEventListener("keydown", handleKeyDown, true);
    popFocusTrap(trapId);
  };
}

/**
 * Captures the trigger element on open, moves focus into the dialog container
 * (`tabIndex={-1}`), traps Tab / Shift+Tab within the dialog's focusable
 * descendants, handles Escape, and restores focus to the trigger on close.
 * When dialogs stack, only the topmost trap handles keys.
 */
export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  onEscape?: () => void,
): RefObject<T | null> {
  const containerRef = useRef<T>(null);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    if (typeof document === "undefined") return;

    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const dispose = activateFocusTrap<T>({
      getContainer: () => containerRef.current,
      onEscape: onEscapeRef.current ? () => onEscapeRef.current?.() : undefined,
    });

    return () => {
      dispose();
      if (previous && document.contains(previous)) {
        try {
          previous.focus({ preventScroll: true });
        } catch {
          previous.focus();
        }
      }
    };
  }, [active]);

  return containerRef;
}
