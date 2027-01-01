import { describe, expect, it } from "vitest";

import {
  hasPriorHistoryEntry,
  planLeaveNavigation,
} from "../lib/historyNavigation";

describe("room leave history navigation (WEB-P3-02)", () => {
  it("unwinds one entry back to Home from a lobby reached from Home", () => {
    expect(planLeaveNavigation("/", false, true)).toEqual({ mode: "unwind", steps: 1 });
  });

  it("unwinds guard + room (two entries) back to Home when in-game and reached from Home", () => {
    expect(planLeaveNavigation("/", true, true)).toEqual({ mode: "unwind", steps: 2 });
  });

  it("pops only the guard when in-game from a deep link / fresh tab", () => {
    expect(planLeaveNavigation("/", true, false)).toEqual({ mode: "unwind", steps: 1 });
  });

  it("replaces the room entry when opened directly in a fresh tab", () => {
    expect(planLeaveNavigation("/", false, false)).toEqual({ mode: "replace" });
  });

  it("keeps the existing replace fallback for non-Home leave targets", () => {
    expect(planLeaveNavigation("/join/ABCD", false, true)).toEqual({ mode: "replace" });
    expect(planLeaveNavigation("/join", true, true)).toEqual({ mode: "unwind", steps: 1 });
  });

  it("detects a prior entry from React Router history.state.idx", () => {
    const g = globalThis as unknown as {
      window?: unknown;
      document?: unknown;
    };
    const prevWindow = g.window;
    const prevDocument = g.document;
    try {
      g.window = {
        history: { state: { idx: 2 }, length: 3 },
        location: { origin: "http://localhost" },
      };
      g.document = { referrer: "" };
      expect(hasPriorHistoryEntry()).toBe(true);

      (g.window as { history: { state: unknown } }).history.state = { idx: 0 };
      (g.window as { history: { length: number } }).history.length = 1;
      expect(hasPriorHistoryEntry()).toBe(false);
    } finally {
      g.window = prevWindow;
      g.document = prevDocument;
    }
  });
});
