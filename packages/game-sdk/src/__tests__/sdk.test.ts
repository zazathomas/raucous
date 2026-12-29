import type { GameManifest } from "@raucous/shared";
import { describe, expect, it } from "vitest";
import {
  getCompetingParticipants,
  isAnyGm,
  isCompetingParticipant,
  isModeratingGm,
  isStageViewer,
  rankScoreEntries,
  shuffleArray,
} from "../helpers";
import { ServerGameRegistry } from "../registry";
import type { AnyServerGameModule, GameParticipant, StateViewer } from "../types";

function participant(overrides: Partial<GameParticipant> = {}): GameParticipant {
  return {
    id: "p1",
    nickname: "Ada",
    avatarColor: "terracotta",
    avatarIcon: "op_shade",
    isGm: false,
    gmMode: "playing",
    connected: true,
    clubProfileId: null,
    ...overrides,
  };
}

function fakeModule(gameId: string): AnyServerGameModule {
  return {
    manifest: { id: gameId } as unknown as GameManifest,
  } as unknown as AnyServerGameModule;
}

/** Deterministic PRNG (mulberry32) for shuffle tests. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const stageViewer: StateViewer = { kind: "stage" };
const playerViewer: StateViewer = {
  kind: "participant",
  participantId: "p1",
  isGm: false,
  gmMode: "playing",
};
const playingGmViewer: StateViewer = {
  kind: "participant",
  participantId: "gm1",
  isGm: true,
  gmMode: "playing",
};
const moderatingGmViewer: StateViewer = {
  kind: "participant",
  participantId: "gm2",
  isGm: true,
  gmMode: "moderating",
};

describe("viewer helpers", () => {
  it("isModeratingGm is true only for a moderating GM participant", () => {
    expect(isModeratingGm(moderatingGmViewer)).toBe(true);
    expect(isModeratingGm(playingGmViewer)).toBe(false);
    expect(isModeratingGm(playerViewer)).toBe(false);
    expect(isModeratingGm(stageViewer)).toBe(false);
  });

  it("isAnyGm is true for playing and moderating GMs", () => {
    expect(isAnyGm(moderatingGmViewer)).toBe(true);
    expect(isAnyGm(playingGmViewer)).toBe(true);
    expect(isAnyGm(playerViewer)).toBe(false);
    expect(isAnyGm(stageViewer)).toBe(false);
  });

  it("isStageViewer is true only for the stage viewer", () => {
    expect(isStageViewer(stageViewer)).toBe(true);
    expect(isStageViewer(playerViewer)).toBe(false);
    expect(isStageViewer(moderatingGmViewer)).toBe(false);
  });
});

describe("isCompetingParticipant", () => {
  it("non-GMs always compete", () => {
    expect(isCompetingParticipant(participant({ isGm: false, gmMode: "moderating" }))).toBe(true);
    expect(isCompetingParticipant(participant({ isGm: false, gmMode: "playing" }))).toBe(true);
  });

  it("GMs compete only when playing", () => {
    expect(isCompetingParticipant(participant({ isGm: true, gmMode: "playing" }))).toBe(true);
    expect(isCompetingParticipant(participant({ isGm: true, gmMode: "moderating" }))).toBe(false);
  });
});

describe("getCompetingParticipants", () => {
  it("filters out moderating GMs but keeps playing GMs and regular players", () => {
    const players = [
      participant({ id: "p1" }),
      participant({ id: "gm-playing", isGm: true, gmMode: "playing" }),
      participant({ id: "gm-moderating", isGm: true, gmMode: "moderating" }),
      participant({ id: "p2", avatarColor: "sage", avatarIcon: "op_spark" }),
    ];
    expect(getCompetingParticipants(players).map((p) => p.id)).toEqual([
      "p1",
      "gm-playing",
      "p2",
    ]);
  });
});

describe("rankScoreEntries", () => {
  it("sorts descending and assigns standard competition ranks", () => {
    const ranked = rankScoreEntries([
      { id: "a", score: 10 },
      { id: "b", score: 30 },
      { id: "c", score: 20 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
    ]);
  });

  it("handles ties with competition ranks (1, 1, 3) and stable order", () => {
    const ranked = rankScoreEntries([
      { id: "a", score: 10 },
      { id: "b", score: 20 },
      { id: "c", score: 20 },
      { id: "d", score: 5 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ["b", 1],
      ["c", 1],
      ["a", 3],
      ["d", 4],
    ]);
  });

  it("preserves input order among tied entries", () => {
    const ranked = rankScoreEntries([
      { id: "first", score: 7 },
      { id: "second", score: 7 },
      { id: "third", score: 7 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["first", "second", "third"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 1]);
  });

  it("attaches previousRank when present in previousRanks", () => {
    const ranked = rankScoreEntries(
      [
        { id: "a", score: 5 },
        { id: "b", score: 15 },
        { id: "c", score: 9 },
      ],
      { a: 2, b: 3 },
    );
    const byId = Object.fromEntries(ranked.map((r) => [r.id, r]));

    expect(byId["b"]?.rank).toBe(1);
    expect(byId["b"]?.previousRank).toBe(3);
    expect(byId["c"]?.rank).toBe(2);
    expect(byId["c"]?.previousRank).toBeUndefined();
    expect("previousRank" in (byId["c"] ?? {})).toBe(false);
    expect(byId["a"]?.rank).toBe(3);
    expect(byId["a"]?.previousRank).toBe(2);
  });

  it("does not mutate the input array", () => {
    const entries = [
      { id: "a", score: 1 },
      { id: "b", score: 2 },
    ];
    const copy = [...entries];
    rankScoreEntries(entries);
    expect(entries).toEqual(copy);
  });

  it("returns an empty array for empty input", () => {
    expect(rankScoreEntries([])).toEqual([]);
  });
});

describe("shuffleArray", () => {
  it("is deterministic for a fixed seed", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = shuffleArray(items, seededRandom(42));
    const b = shuffleArray(items, seededRandom(42));
    expect(a).toEqual(b);
    expect(a).not.toEqual(items);
  });

  it("produces the same permutation as a reference Fisher-Yates", () => {
    const items = ["a", "b", "c", "d", "e"];
    const random = seededRandom(1234);
    const expected = [...items];
    for (let i = expected.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = expected[i] as string;
      expected[i] = expected[j] as string;
      expected[j] = tmp;
    }
    expect(shuffleArray(items, seededRandom(1234))).toEqual(expected);
  });

  it("does not mutate the input array", () => {
    const items = [1, 2, 3];
    const copy = [...items];
    const shuffled = shuffleArray(items, () => 0);
    expect(items).toEqual(copy);
    expect(shuffled).not.toBe(items);
  });

  it("keeps all items and handles empty/singleton inputs", () => {
    const items = [1, 2, 3, 4, 5];
    expect(shuffleArray(items, seededRandom(7)).sort((x, y) => x - y)).toEqual(items);
    expect(shuffleArray([])).toEqual([]);
    expect(shuffleArray(["only"], () => 0)).toEqual(["only"]);
  });
});

describe("ServerGameRegistry", () => {
  it("registers, looks up, and lists modules", () => {
    const registry = new ServerGameRegistry();
    const trivia = fakeModule("trivia");
    const charades = fakeModule("charades");

    expect(registry.register(trivia)).toBe(registry);
    registry.register(charades);

    expect(registry.has("trivia")).toBe(true);
    expect(registry.has("nope")).toBe(false);
    expect(registry.get("trivia")).toBe(trivia);
    expect(registry.get("nope")).toBeUndefined();
    expect(registry.list()).toEqual([trivia, charades]);
    expect(registry.listManifests().map((m) => m.id)).toEqual(["trivia", "charades"]);
  });

  it("throws when registering a duplicate gameId", () => {
    const registry = new ServerGameRegistry();
    registry.register(fakeModule("trivia"));
    expect(() => registry.register(fakeModule("trivia"))).toThrow(/trivia/);
  });

  it("starts empty", () => {
    const registry = new ServerGameRegistry();
    expect(registry.list()).toEqual([]);
    expect(registry.listManifests()).toEqual([]);
  });
});
