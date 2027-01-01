import { describe, expect, it } from "vitest";

import { resolveTeamNameCommit } from "../components/RoomTeamsCard";

describe("RoomTeamsCard · commitTeamName (WEB-P3-02)", () => {
  it("restores the visible draft when clearing falls back to the current name", () => {
    const result = resolveTeamNameCommit([""], 0, "Terracotta Foxes", "Terracotta Foxes");
    expect(result.nextName).toBeNull();
    expect(result.drafts).toEqual(["Terracotta Foxes"]);
  });

  it("trims and commits a real rename", () => {
    const result = resolveTeamNameCommit(
      ["Terracotta Foxes", "  Squad  "],
      1,
      "Sage Owls",
      "Sage Owls",
    );
    expect(result.nextName).toBe("Squad");
    expect(result.drafts).toEqual(["Terracotta Foxes", "Squad"]);
  });
});
