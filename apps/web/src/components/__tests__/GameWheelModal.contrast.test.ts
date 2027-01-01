import { describe, expect, it } from "vitest";

import { GAME_MANIFESTS } from "../../lib/games";
import {
  contrastOn,
  contrastRatio,
  relativeLuminance,
  resolveSliceColor,
} from "../GameWheelModal";

describe("GameWheelModal · WCAG slice label contrast (C3)", () => {
  it("uses WCAG 2.x relative luminance for dark vs light label ink", () => {
    expect(relativeLuminance("#1E1814")).toBeCloseTo(0.0098, 4);
    expect(relativeLuminance("#FAF6EF")).toBeCloseTo(0.925, 3);
    expect(contrastOn("#D99B26")).toBe("#1E1814");
    expect(contrastOn("#8A3B6B")).toBe("#FAF6EF");
  });

  it("ensures every manifest wheel slice clears >= 4.5:1 with its chosen label ink", () => {
    expect(GAME_MANIFESTS).toHaveLength(14);
    for (const manifest of GAME_MANIFESTS) {
      const sliceColor = resolveSliceColor(manifest.accentColor);
      const labelInk = contrastOn(sliceColor);
      const ratio = contrastRatio(sliceColor, labelInk);
      expect(
        ratio,
        `${manifest.id} slice ${sliceColor} with label ${labelInk} only clears ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("darkens only the failing manifest accents while keeping identity", () => {
    expect(resolveSliceColor("#D94F2B")).toBe("#B83F20");
    expect(resolveSliceColor("#0F8B6D")).toBe("#0B735A");
    expect(resolveSliceColor("#8A3B6B")).toBe("#8A3B6B");
    expect(resolveSliceColor("#E05A3A")).toBe("#E05A3A");
  });
});
