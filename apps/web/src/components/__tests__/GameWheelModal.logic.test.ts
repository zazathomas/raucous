import { describe, expect, it } from "vitest";

import { resolveWheelSelection, wheelSpinElapsedMs } from "../GameWheelModal";

describe("GameWheelModal · skewed device clock anchoring (WEB-P2-01)", () => {
  it("computes elapsed time from local receipt instead of server startedAt", () => {
    const receivedAtLocal = 5_000_000;
    expect(wheelSpinElapsedMs({ receivedAtLocal }, receivedAtLocal + 250)).toBe(250);
    expect(wheelSpinElapsedMs({ receivedAtLocal }, receivedAtLocal - 250)).toBe(0);
  });

  it("keeps progressing even when server startedAt is far in the past or future", () => {
    const localNow = 1_700_000_000_000;
    const receivedAtLocal = localNow - 400;
    // The helper only sees receivedAtLocal; a skewed server clock cannot stall
    // the spin at 0 or jump it straight to the winner.
    expect(wheelSpinElapsedMs({ receivedAtLocal }, localNow)).toBe(400);
  });
});

describe("GameWheelModal · GM selection preservation (WEB-P3-04)", () => {
  const eligible = ["trivia", "charades", "taboo"];

  it("resets to all eligible games when requested", () => {
    expect(resolveWheelSelection(["trivia"], eligible, "reset")).toEqual(eligible);
  });

  it("prunes ineligible ids while preserving the GM's deselections", () => {
    expect(
      resolveWheelSelection(["trivia", "taboo", "debate"], eligible, "prune"),
    ).toEqual(["trivia", "taboo"]);
  });

  it("falls back to all eligible games when the pruning leaves nothing selected", () => {
    expect(resolveWheelSelection(["debate"], eligible, "prune")).toEqual(eligible);
  });
});
