import { describe, expect, it } from "vitest";

import { asAvatarColor, podiumRankDisplay } from "../VictoryCeremony";

describe("VictoryCeremony · team podium hex colors (WEB-P3-01)", () => {
  it("maps preset hex colors back to avatar color ids case-insensitively", () => {
    expect(asAvatarColor("#e05a3a")).toBe("terracotta");
    expect(asAvatarColor("#2F5DA8")).toBe("cobalt");
    expect(asAvatarColor("#d99b26")).toBe("ochre");
    expect(asAvatarColor("sage")).toBe("sage");
  });

  it("falls back to the default color for unknown values", () => {
    expect(asAvatarColor("#123456")).toBe("terracotta");
    expect(asAvatarColor(undefined)).toBe("terracotta");
  });
});

describe("VictoryCeremony · tied rank pedestals (WEB-P2-02)", () => {
  it("labels both tied rank-2 entries as 2 / TIED 2ND", () => {
    expect(podiumRankDisplay({ rank: 2, place: 2, tiedRank: true })).toEqual({
      numeral: "2",
      label: "TIED 2ND",
    });
    expect(podiumRankDisplay({ rank: 2, place: 3, tiedRank: true })).toEqual({
      numeral: "2",
      label: "TIED 2ND",
    });
  });

  it("preserves CO-WINNER for tied rank-1 entries and normal labels otherwise", () => {
    expect(
      podiumRankDisplay({ rank: 1, place: 1, tiedRank: true, coWinner: true }),
    ).toEqual({ numeral: "1", label: "CO-WINNER" });
    expect(podiumRankDisplay({ rank: 1, place: 1 })).toEqual({
      numeral: "1",
      label: "WINNER",
    });
    expect(podiumRankDisplay({ rank: 2, place: 2 })).toEqual({
      numeral: "2",
      label: "RUNNER-UP",
    });
    expect(podiumRankDisplay({ rank: 3, place: 3 })).toEqual({
      numeral: "3",
      label: "THIRD",
    });
  });

  it("shows the scoreless dash and label", () => {
    expect(podiumRankDisplay({ rank: 1, place: 1, scoreless: true })).toEqual({
      numeral: "—",
      label: "NO SCORE",
    });
  });
});
