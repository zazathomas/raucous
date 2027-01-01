import { describe, expect, it, vi } from "vitest";

import {
  activateFocusTrap,
  activeFocusTrapCount,
  isTopmostFocusTrap,
  nextFocusIndex,
  resetFocusTrapStack,
} from "../focusTrap";

describe("focus trap · Tab index cycling (A1)", () => {
  it("moves from the dialog container into the first/last focusable descendant", () => {
    expect(nextFocusIndex(-1, 3, false)).toBe(0);
    expect(nextFocusIndex(-1, 3, true)).toBe(2);
  });

  it("wraps forward and backward inside the modal", () => {
    expect(nextFocusIndex(0, 3, false)).toBe(1);
    expect(nextFocusIndex(2, 3, false)).toBe(0);
    expect(nextFocusIndex(0, 3, true)).toBe(2);
    expect(nextFocusIndex(2, 3, true)).toBe(1);
  });

  it("returns -1 when there are no focusable elements", () => {
    expect(nextFocusIndex(-1, 0, false)).toBe(-1);
    expect(nextFocusIndex(0, 0, true)).toBe(-1);
  });
});

/* -------------------------------------------------------------------------- */
/* Minimal document/element doubles — enough to drive the trap keydown handler */
/* -------------------------------------------------------------------------- */

interface FakeKeyEvent {
  key: string;
  shiftKey: boolean;
  defaultPrevented: boolean;
  preventDefault: () => void;
}

function keyEvent(key: string, shiftKey = false): FakeKeyEvent {
  const event: FakeKeyEvent = {
    key,
    shiftKey,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

interface FakeElement {
  label: string;
  tabIndex: number;
  focus: () => void;
  hasAttribute: (name: string) => boolean;
  getAttribute: (name: string) => string | null;
  querySelectorAll: () => FakeElement[];
}

interface FakeDocumentEnv {
  doc: {
    activeElement: unknown;
    addEventListener: (type: string, listener: (event: FakeKeyEvent) => void) => void;
    removeEventListener: (type: string, listener: (event: FakeKeyEvent) => void) => void;
  };
  dispatch: (event: FakeKeyEvent) => void;
  listenerCount: () => number;
  focusedLabel: () => string | null;
}

function createFakeDocument(): FakeDocumentEnv {
  const listeners = new Set<(event: FakeKeyEvent) => void>();
  const doc = {
    activeElement: null as unknown,
    addEventListener(type: string, listener: (event: FakeKeyEvent) => void) {
      if (type === "keydown") listeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: FakeKeyEvent) => void) {
      if (type === "keydown") listeners.delete(listener);
    },
  };
  return {
    doc,
    dispatch(event: FakeKeyEvent) {
      for (const listener of [...listeners]) listener(event);
    },
    listenerCount: () => listeners.size,
    focusedLabel() {
      const active = doc.activeElement as FakeElement | null;
      return active ? active.label : null;
    },
  };
}

function createDialog(
  env: FakeDocumentEnv,
  name: string,
  labels: string[],
): { container: HTMLElement; focusables: FakeElement[] } {
  const focusables: FakeElement[] = labels.map((label) => {
    const button: FakeElement = {
      label,
      tabIndex: 0,
      focus() {
        env.doc.activeElement = button;
      },
      hasAttribute: () => false,
      getAttribute: () => null,
      querySelectorAll: () => [],
    };
    return button;
  });

  const container: FakeElement = {
    label: name,
    tabIndex: -1,
    focus() {
      env.doc.activeElement = container;
    },
    hasAttribute: () => false,
    getAttribute: () => null,
    querySelectorAll: () => focusables,
  };

  return { container: container as unknown as HTMLElement, focusables };
}

/* -------------------------------------------------------------------------- */
/* Stacked traps                                                              */
/* -------------------------------------------------------------------------- */

describe("stacked modal focus traps", () => {
  it("routes Tab and Escape only to the topmost dialog", () => {
    resetFocusTrapStack();
    const env = createFakeDocument();
    const doc = env.doc as unknown as Document;
    const lower = createDialog(env, "lower", ["a1", "a2"]);
    const upper = createDialog(env, "upper", ["b1", "b2"]);
    const lowerEscape = vi.fn();
    const upperEscape = vi.fn();

    const lowerId = Symbol("lower-trap");
    const upperId = Symbol("upper-trap");

    const disposeLower = activateFocusTrap({
      trapId: lowerId,
      doc,
      getContainer: () => lower.container,
      onEscape: lowerEscape,
    });
    expect(activeFocusTrapCount()).toBe(1);
    expect(env.focusedLabel()).toBe("lower");
    expect(isTopmostFocusTrap(lowerId)).toBe(true);

    const disposeUpper = activateFocusTrap({
      trapId: upperId,
      doc,
      getContainer: () => upper.container,
      onEscape: upperEscape,
    });
    expect(activeFocusTrapCount()).toBe(2);
    expect(env.focusedLabel()).toBe("upper");
    expect(isTopmostFocusTrap(lowerId)).toBe(false);
    expect(isTopmostFocusTrap(upperId)).toBe(true);

    // Tab enters and cycles the topmost dialog — never the one underneath.
    const tab = keyEvent("Tab");
    env.dispatch(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(env.focusedLabel()).toBe("b1");
    env.dispatch(keyEvent("Tab"));
    expect(env.focusedLabel()).toBe("b2");
    env.dispatch(keyEvent("Tab"));
    expect(env.focusedLabel()).toBe("b1");
    env.dispatch(keyEvent("Tab", true));
    expect(env.focusedLabel()).toBe("b2");

    // Escape reaches only the topmost trap.
    const escape = keyEvent("Escape");
    env.dispatch(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(upperEscape).toHaveBeenCalledTimes(1);
    expect(lowerEscape).not.toHaveBeenCalled();

    // Closing the top dialog hands key handling back to the one beneath it.
    disposeUpper();
    expect(activeFocusTrapCount()).toBe(1);
    expect(isTopmostFocusTrap(lowerId)).toBe(true);

    env.dispatch(keyEvent("Tab"));
    expect(env.focusedLabel()).toBe("a1");
    env.dispatch(keyEvent("Tab"));
    expect(env.focusedLabel()).toBe("a2");
    env.dispatch(keyEvent("Escape"));
    expect(lowerEscape).toHaveBeenCalledTimes(1);
    expect(upperEscape).toHaveBeenCalledTimes(1);

    disposeLower();
    expect(activeFocusTrapCount()).toBe(0);
    expect(env.listenerCount()).toBe(0);
  });

  it("does not fall through to a lower trap's Escape handler when the topmost trap has none", () => {
    resetFocusTrapStack();
    const env = createFakeDocument();
    const doc = env.doc as unknown as Document;
    const lower = createDialog(env, "lower", ["a1"]);
    const upper = createDialog(env, "upper", ["b1"]);
    const lowerEscape = vi.fn();

    const disposeLower = activateFocusTrap({
      doc,
      getContainer: () => lower.container,
      onEscape: lowerEscape,
    });
    const disposeUpper = activateFocusTrap({
      doc,
      getContainer: () => upper.container,
    });

    env.dispatch(keyEvent("Escape"));
    expect(lowerEscape).not.toHaveBeenCalled();
    // Tab still cycles the topmost dialog.
    env.dispatch(keyEvent("Tab"));
    expect(env.focusedLabel()).toBe("b1");

    disposeUpper();
    disposeLower();
    expect(env.listenerCount()).toBe(0);
  });
});
