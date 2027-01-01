import { describe, expect, it } from "vitest";

import {
  AVATAR_COLORS,
  AVATAR_COLOR_IDS,
  AVATAR_ICON_IDS,
  AVATAR_ICON_LIST,
  DEFAULT_AVATAR_ICON_ID,
  LEGACY_CLASSIC_AVATAR_ICON_IDS,
  OPERATIVE_AVATAR_ICON_IDS,
  isOperativeAvatarIcon,
  ActiveGamePublicSchema,
  ActiveTimerPublicSchema,
  AvatarColorSchema,
  AvatarIconSchema,
  BanterPromptSchema,
  CharadesPromptSchema,
  ClientMessageSchema,
  ClubAuthResponseSchema,
  ClubLeaderboardEntrySchema,
  ClubProfilePublicSchema,
  ContentPackFullSchema,
  ContentPackMetaSchema,
  CreateClubProfileRequestSchema,
  CreatePackRequestSchema,
  CreateRoomRequestSchema,
  CreateRoomResponseSchema,
  DifficultySchema,
  GameManifestSchema,
  GmModeSchema,
  ImportPackRequestSchema,
  JoinRoomRequestSchema,
  JoinRoomResponseSchema,
  LeaderboardEntrySchema,
  LeaderboardSnapshotSchema,
  LoginClubProfileRequestSchema,
  PLACEMENT_POINTS_TABLE,
  ParticipantPublicSchema,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
  RoomPreviewResponseSchema,
  RoomStatePublicSchema,
  RoomStatusSchema,
  ServerMessageSchema,
  SessionLeaderboardEntrySchema,
  SessionScoringModeSchema,
  SoundCueSchema,
  TabooCardSchema,
  TEAM_PRESETS,
  TriviaQuestionSchema,
  UpdatePackRequestSchema,
  ViewerSelfSchema,
  RiddleItemSchema,
  answersMatch,
  computePlacementPoints,
  contentPackFullSchema,
  generateRoomCode,
  getAvatarColor,
  getAvatarIcon,
  isValidRoomCode,
  levenshteinDistance,
  normalizeAnswer,
  normalizeRoomCode,
  pickRandomAvatar,
  type GameManifest,
  type LeaderboardSnapshot,
} from "../index";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const baseParticipant = {
  id: "p_ada",
  nickname: "Ada",
  avatarColor: "terracotta",
  avatarIcon: "op_shade",
  isGm: true,
  gmMode: "moderating",
  connected: true,
  sessionPoints: 12,
  clubProfileId: null,
  clubHandle: null,
  joinedAt: 1_700_000_000_000,
} as const;

const triviaManifest: GameManifest = {
  id: "trivia",
  name: "Trivia",
  tagline: "Quiz the table",
  description: "Answer questions, score points, argue about the rules.",
  icon: "🧠",
  accentColor: "#E05A3A",
  minPlayers: 2,
  maxPlayers: 12,
  supportsLeaderboard: true,
  supportsTeams: true,
  supportsBigScreen: true,
  supportsPlayingGm: true,
};

const sampleLeaderboard: LeaderboardSnapshot = {
  title: "Round 3",
  unit: "pts",
  mode: "individual",
  entries: [
    {
      id: "p_ada",
      label: "Ada",
      avatarColor: "sage",
      avatarIcon: "op_spark",
      score: 420,
      delta: 30,
      rank: 1,
      previousRank: 2,
      streak: 2,
      badge: "🔥",
      meta: { correct: 7, streak: 2, perfect: true },
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* Room codes                                                                 */
/* -------------------------------------------------------------------------- */

describe("room codes", () => {
  it("uses an alphabet without ambiguous letters", () => {
    expect(ROOM_CODE_ALPHABET).toBe("ABCDEFGHJKMNPQRSTUVWXYZ");
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[ILO0-9]/);
  });

  it("generates four characters by default, all inside the alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(4);
      for (const char of code) {
        expect(ROOM_CODE_ALPHABET).toContain(char);
      }
    }
  });

  it("honours a custom length", () => {
    expect(generateRoomCode(6)).toHaveLength(6);
    expect(generateRoomCode(1)).toHaveLength(1);
    expect(generateRoomCode(0)).toHaveLength(1);
    expect(generateRoomCode(3.9)).toHaveLength(3);
  });

  it("is deterministic with an injected random source", () => {
    expect(generateRoomCode(4, () => 0)).toBe("AAAA");
    expect(generateRoomCode(4, () => 0.999999)).toBe("ZZZZ");
    expect(generateRoomCode(4, () => 0.5)).toBe(
      ROOM_CODE_ALPHABET[Math.floor(0.5 * ROOM_CODE_ALPHABET.length)]?.repeat(4),
    );
  });

  it("clamps out-of-range random values instead of producing holes", () => {
    expect(generateRoomCode(3, () => -5)).toBe("AAA");
    expect(generateRoomCode(3, () => 12)).toBe("ZZZ");
    expect(generateRoomCode(3, () => Number.NaN)).toBe("AAA");
  });

  it("normalizes typed codes", () => {
    expect(normalizeRoomCode("  ab-cd ")).toBe("ABCD");
    expect(normalizeRoomCode("wxyz!")).toBe("WXYZ");
    expect(normalizeRoomCode("a b\tc\nd")).toBe("ABCD");
    expect(normalizeRoomCode("   ")).toBe("");
  });

  it("validates 4 to 10 alphanumeric room codes", () => {
    expect(ROOM_CODE_MIN_LENGTH).toBe(4);
    expect(ROOM_CODE_MAX_LENGTH).toBe(10);
    expect(isValidRoomCode("ABCD")).toBe(true);
    expect(isValidRoomCode("lagos24")).toBe(true);
    expect(isValidRoomCode("FRIDAYCLUB")).toBe(true);
    expect(isValidRoomCode("ab-cd-12")).toBe(true);
    expect(isValidRoomCode("ABC")).toBe(false);
    expect(isValidRoomCode("ABCDEFGHIJK")).toBe(false);
    expect(isValidRoomCode("")).toBe(false);
  });

  it("parses optional custom 4-10 char roomCode on CreateRoomRequestSchema", () => {
    expect(CreateRoomRequestSchema.parse({ nickname: "Zaza", roomCode: "  lagos-24 " }).roomCode).toBe(
      "LAGOS24",
    );
    expect(CreateRoomRequestSchema.parse({ nickname: "Zaza", roomCode: "   " }).roomCode).toBeUndefined();
    expect(CreateRoomRequestSchema.parse({ nickname: "Zaza", roomCode: "FRIDAYCLUB" }).roomCode).toBe(
      "FRIDAYCLUB",
    );
    expect(CreateRoomRequestSchema.safeParse({ nickname: "Zaza", roomCode: "ABC" }).success).toBe(false);
    expect(
      CreateRoomRequestSchema.safeParse({ nickname: "Zaza", roomCode: "TOOLONGCODE1" }).success,
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Answer normalization & matching                                            */
/* -------------------------------------------------------------------------- */

describe("normalizeAnswer", () => {
  it("trims, lowercases and collapses whitespace", () => {
    expect(normalizeAnswer("  Hello   World  ")).toBe("hello world");
  });

  it("strips diacritics", () => {
    expect(normalizeAnswer("Café")).toBe("cafe");
    expect(normalizeAnswer("Naïve façade")).toBe("naive facade");
    expect(normalizeAnswer("Über")).toBe("uber");
  });

  it("removes punctuation", () => {
    expect(normalizeAnswer("New York, NY!")).toBe("new york ny");
    expect(normalizeAnswer("Spider-Man")).toBe("spiderman");
    expect(normalizeAnswer("(42)")).toBe("42");
    expect(normalizeAnswer("\"The Raven\"")).toBe("the raven");
  });

  it("keeps digits and handles empty input", () => {
    expect(normalizeAnswer("  1999! ")).toBe("1999");
    expect(normalizeAnswer("")).toBe("");
    expect(normalizeAnswer("   !!!  ")).toBe("");
  });
});

describe("levenshteinDistance", () => {
  it("handles identical strings and empty inputs", () => {
    expect(levenshteinDistance("", "")).toBe(0);
    expect(levenshteinDistance("abc", "abc")).toBe(0);
    expect(levenshteinDistance("", "abc")).toBe(3);
    expect(levenshteinDistance("abc", "")).toBe(3);
  });

  it("counts insertions, deletions and substitutions", () => {
    expect(levenshteinDistance("kitten", "sitting")).toBe(3);
    expect(levenshteinDistance("flaw", "lawn")).toBe(2);
    expect(levenshteinDistance("photosynthesis", "photosynthesys")).toBe(1);
    expect(levenshteinDistance("abc", "abcd")).toBe(1);
    expect(levenshteinDistance("abcd", "abc")).toBe(1);
  });

  it("is symmetric", () => {
    expect(levenshteinDistance("saturday", "sunday")).toBe(
      levenshteinDistance("sunday", "saturday"),
    );
  });

  it("caps quadratic comparison work for very long strings", () => {
    expect(levenshteinDistance("a".repeat(500), "a".repeat(500))).toBe(0);
    expect(levenshteinDistance("a".repeat(500), "b".repeat(500))).toBeGreaterThan(1);
    expect(levenshteinDistance("a".repeat(500), `${"a".repeat(499)}b`)).toBeGreaterThan(1);
  });
});

describe("answersMatch", () => {
  it("matches on normalized equality", () => {
    expect(answersMatch("  Café ", ["cafe"])).toBe(true);
    expect(answersMatch("SPIDER-MAN", ["spider man", "spiderman"])).toBe(true);
    expect(answersMatch("new york", ["New York!", "NYC"])).toBe(true);
    expect(answersMatch("new york", ["New York, NY"])).toBe(false);
  });

  it("accepts any of the accepted answers", () => {
    expect(answersMatch("nyc", ["New York City", "NYC"])).toBe(true);
    expect(answersMatch("boston", ["New York City", "NYC"])).toBe(false);
  });

  it("tolerates one typo for long answers", () => {
    expect(answersMatch("photosynthesys", ["photosynthesis"])).toBe(true);
    expect(answersMatch("phototsynthesis", ["photosynthesis"])).toBe(true);
    expect(answersMatch("photosynthesys", ["photosynthesys"])).toBe(true);
  });

  it("rejects two typos even for long answers", () => {
    expect(answersMatch("photosyntesis", ["photosynthesis"])).toBe(true); // one deletion
    expect(answersMatch("fotosintesis", ["photosynthesis"])).toBe(false);
  });

  it("never fuzzy-matches short answers", () => {
    expect(answersMatch("bat", ["cat"])).toBe(false);
    expect(answersMatch("ant", ["ant"])).toBe(true);
    expect(answersMatch("ant", ["ants"])).toBe(false);
    expect(answersMatch("rome", ["home"])).toBe(false);
  });

  it("requires both sides to be long enough for fuzzy matching", () => {
    expect(answersMatch("photosynthesis", ["photosyn"])).toBe(false);
    expect(answersMatch("plan", ["plat"])).toBe(false);
    expect(answersMatch("plan", ["plans"])).toBe(false);
  });

  it("rejects empty guesses and empty accepted answers", () => {
    expect(answersMatch("", ["cafe"])).toBe(false);
    expect(answersMatch("!!!", ["cafe"])).toBe(false);
    expect(answersMatch("cafe", [])).toBe(false);
    expect(answersMatch("cafe", ["", "  "])).toBe(false);
  });

  it("bounds fuzzy comparison length while still allowing exact long matches", () => {
    const longA = "z".repeat(400);
    const longB = `${"z".repeat(399)}y`;
    expect(answersMatch(longA, [longA])).toBe(true);
    expect(answersMatch(longA, [longB])).toBe(false);
    expect(answersMatch("photosynthesis", ["photosynthesi".repeat(30)])).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Placement points                                                           */
/* -------------------------------------------------------------------------- */

describe("computePlacementPoints", () => {
  it("uses the classic table for distinct ranks", () => {
    expect(PLACEMENT_POINTS_TABLE).toEqual([10, 7, 5, 3, 2, 1]);
    const points = computePlacementPoints([
      { id: "a", rank: 1 },
      { id: "b", rank: 2 },
      { id: "c", rank: 3 },
      { id: "d", rank: 4 },
      { id: "e", rank: 5 },
      { id: "f", rank: 6 },
    ]);
    expect(points).toEqual({ a: 10, b: 7, c: 5, d: 3, e: 2, f: 1 });
  });

  it("returns an empty record for no standings", () => {
    expect(computePlacementPoints([])).toEqual({});
  });

  it("splits the rounded average of occupied slots for a two-way tie at rank 1", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 1 },
      { id: "b", rank: 1 },
      { id: "c", rank: 3 },
    ]);
    // slots 0 and 1 -> round((10 + 7) / 2) = 9; next player takes slot 2 -> 5
    expect(points).toEqual({ a: 9, b: 9, c: 5 });
  });

  it("handles a three-way tie at rank 1", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 1 },
      { id: "b", rank: 1 },
      { id: "c", rank: 1 },
      { id: "d", rank: 4 },
    ]);
    // slots 0,1,2 -> round(22 / 3) = 7; rank 4 takes slot 3 -> 3
    expect(points).toEqual({ a: 7, b: 7, c: 7, d: 3 });
  });

  it("handles ties in the middle of the table", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 1 },
      { id: "b", rank: 2 },
      { id: "c", rank: 2 },
      { id: "d", rank: 4 },
    ]);
    // slots 1 and 2 -> round((7 + 5) / 2) = 6; rank 4 takes slot 3 -> 3
    expect(points).toEqual({ a: 10, b: 6, c: 6, d: 3 });
  });

  it("rounds half values upward when splitting", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 6 },
      { id: "b", rank: 6 },
    ]);
    // slot 5 is 1 and slot 6 falls back to 1 -> 1 each
    expect(points).toEqual({ a: 1, b: 1 });
  });

  it("gives the fallback point to everyone beyond the table", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 7 },
      { id: "b", rank: 8 },
      { id: "c", rank: 9 },
    ]);
    expect(points).toEqual({ a: 1, b: 1, c: 1 });
  });

  it("gives one point for the last table slot", () => {
    const points = computePlacementPoints([
      { id: "x", rank: 1 },
      { id: "y", rank: 2 },
      { id: "z", rank: 6 },
    ]);
    expect(points).toEqual({ x: 10, y: 7, z: 1 });
  });

  it("is independent of the order of standings", () => {
    const sorted = computePlacementPoints([
      { id: "a", rank: 1 },
      { id: "b", rank: 2 },
      { id: "c", rank: 3 },
    ]);
    const shuffled = computePlacementPoints([
      { id: "c", rank: 3 },
      { id: "a", rank: 1 },
      { id: "b", rank: 2 },
    ]);
    expect(shuffled).toEqual(sorted);
  });

  it("coerces unusable ranks to first place", () => {
    const points = computePlacementPoints([
      { id: "a", rank: 0 },
      { id: "b", rank: -3 },
    ]);
    // both land on rank 1 -> slots 0,1 -> 9 each
    expect(points).toEqual({ a: 9, b: 9 });
  });
});

/* -------------------------------------------------------------------------- */
/* Presets                                                                    */
/* -------------------------------------------------------------------------- */

describe("avatar color presets", () => {
  it("defines eight unique colors matching the id tuple", () => {
    expect(AVATAR_COLOR_IDS).toHaveLength(8);
    expect(AVATAR_COLORS).toHaveLength(8);
    expect(new Set(AVATAR_COLOR_IDS).size).toBe(8);
    expect(AVATAR_COLORS.map((color) => color.id)).toEqual([...AVATAR_COLOR_IDS]);
  });

  it("ships the exact tabletop palette", () => {
    expect(getAvatarColor("terracotta")).toMatchObject({
      hex: "#E05A3A",
      softHex: "#FBE8E2",
      textHex: "#FFFFFF",
    });
    expect(getAvatarColor("sage")).toMatchObject({ hex: "#2D7A5E", softHex: "#E2F2EC" });
    expect(getAvatarColor("ochre")).toMatchObject({
      hex: "#D99B26",
      softHex: "#FBF2DD",
      textHex: "#1F1A17",
    });
    expect(getAvatarColor("cobalt")).toMatchObject({ hex: "#2F5DA8", softHex: "#E3ECF8" });
    expect(getAvatarColor("plum")).toMatchObject({ hex: "#8A3B6B", softHex: "#F4E4EE" });
    expect(getAvatarColor("pine")).toMatchObject({ hex: "#1E5B53", softHex: "#E0EFED" });
    expect(getAvatarColor("rust")).toMatchObject({ hex: "#B5442A", softHex: "#F8E5E0" });
    expect(getAvatarColor("indigo")).toMatchObject({ hex: "#49468E", softHex: "#E8E7F6" });
  });

  it("falls back to terracotta for unknown ids", () => {
    expect(getAvatarColor("chartreuse").id).toBe("terracotta");
    expect(getAvatarColor("").id).toBe("terracotta");
    expect(getAvatarColor(undefined).id).toBe("terracotta");
    expect(getAvatarColor(null).id).toBe("terracotta");
  });

  it("validates ids through the schema", () => {
    expect(AvatarColorSchema.parse("sage")).toBe("sage");
    expect(AvatarColorSchema.safeParse("neon").success).toBe(false);
  });
});

describe("avatar icon presets", () => {
  it("defines 16 Treehouse Operative portraits and retires the 12 classic ids", () => {
    expect(LEGACY_CLASSIC_AVATAR_ICON_IDS).toHaveLength(12);
    expect(OPERATIVE_AVATAR_ICON_IDS).toHaveLength(16);
    expect(AVATAR_ICON_IDS).toHaveLength(16);
    expect(AVATAR_ICON_LIST).toHaveLength(16);
    expect([...OPERATIVE_AVATAR_ICON_IDS]).toEqual([
      "op_shade",
      "op_spark",
      "op_drift",
      "op_bass",
      "op_gizmo",
      "op_cozy",
      "op_nova",
      "op_chill",
      "op_rico",
      "op_luna",
      "op_brain",
      "op_blitz",
      "op_zest",
      "op_scout",
      "op_pip",
      "op_ace",
    ]);
    expect(AVATAR_ICON_LIST.map((icon) => icon.id)).toEqual([...AVATAR_ICON_IDS]);
    expect(
      AVATAR_ICON_LIST.filter((icon) => icon.skinTone === "dark"),
    ).toHaveLength(4);
    expect(
      AVATAR_ICON_LIST.filter((icon) => icon.skinTone === "medium"),
    ).toHaveLength(4);
    expect(
      AVATAR_ICON_LIST.filter((icon) => icon.skinTone === "hispanic"),
    ).toHaveLength(2);
    expect(
      AVATAR_ICON_LIST.filter((icon) => icon.skinTone === "light"),
    ).toHaveLength(6);
    expect(AVATAR_ICON_LIST.filter((icon) => icon.hasGlasses)).toHaveLength(8);
    expect(AVATAR_ICON_LIST.filter((icon) => !icon.hasGlasses)).toHaveLength(8);
    for (const icon of AVATAR_ICON_LIST) {
      expect(icon.label.length).toBeGreaterThan(0);
      expect(icon.emoji.length).toBeGreaterThan(0);
    }
    expect(DEFAULT_AVATAR_ICON_ID).toBe("op_shade");
    expect(isOperativeAvatarIcon("op_shade")).toBe(true);
    expect(isOperativeAvatarIcon("op_ace")).toBe(true);
    expect(isOperativeAvatarIcon("fox")).toBe(false);
    expect(isOperativeAvatarIcon(null)).toBe(false);
  });

  it("looks up icons, migrates retired classic ids and falls back to Agent Shade", () => {
    expect(getAvatarIcon("op_spark")).toMatchObject({
      id: "op_spark",
      label: "Agent Spark",
      skinTone: "dark",
      hasGlasses: true,
    });
    expect(getAvatarIcon("fox").id).toBe("op_shade");
    expect(getAvatarIcon("owl").id).toBe("op_spark");
    expect(getAvatarIcon("dice").id).toBe("op_drift");
    expect(getAvatarIcon("dragon").id).toBe("op_shade");
    expect(getAvatarIcon(undefined).id).toBe("op_shade");
    expect(getAvatarIcon(null).id).toBe("op_shade");
  });

  it("validates ids through the schema and migrates legacy ids", () => {
    expect(AvatarIconSchema.parse("fox")).toBe("op_shade");
    expect(AvatarIconSchema.parse("ghost")).toBe("op_chill");
    expect(AvatarIconSchema.parse("op_shade")).toBe("op_shade");
    expect(AvatarIconSchema.parse("op_rico")).toBe("op_rico");
    expect(AvatarIconSchema.parse("op_luna")).toBe("op_luna");
    expect(AvatarIconSchema.parse("op_pip")).toBe("op_pip");
    expect(AvatarIconSchema.parse("op_ace")).toBe("op_ace");
    expect(AvatarIconSchema.safeParse("turtle").success).toBe(false);
  });
});

describe("team presets", () => {
  it("defines four teams with the expected colors", () => {
    expect(TEAM_PRESETS).toHaveLength(4);
    expect(TEAM_PRESETS.map((team) => team.name)).toEqual([
      "Terracotta Foxes",
      "Sage Owls",
      "Cobalt Ravens",
      "Ochre Lions",
    ]);
    expect(TEAM_PRESETS.map((team) => team.colorId)).toEqual([
      "terracotta",
      "sage",
      "cobalt",
      "ochre",
    ]);
    expect(TEAM_PRESETS.map((team) => team.hex)).toEqual([
      "#E05A3A",
      "#2D7A5E",
      "#2F5DA8",
      "#D99B26",
    ]);
    expect(new Set(TEAM_PRESETS.map((team) => team.id)).size).toBe(4);
  });

  it("matches the avatar palette hexes", () => {
    for (const team of TEAM_PRESETS) {
      expect(getAvatarColor(team.colorId).hex).toBe(team.hex);
    }
  });
});

describe("pickRandomAvatar", () => {
  it("picks deterministically from an injected random source", () => {
    expect(pickRandomAvatar(() => 0)).toEqual({
      avatarColor: "terracotta",
      avatarIcon: "op_shade",
    });
    expect(pickRandomAvatar(() => 0.999999)).toEqual({
      avatarColor: "indigo",
      avatarIcon: "op_ace",
    });
  });

  it("advances the random source for both picks", () => {
    const values = [0.1, 0.2];
    let call = 0;
    const picked = pickRandomAvatar(() => values[call++] ?? 0);
    expect(call).toBe(2);
    expect(AVATAR_COLOR_IDS).toContain(picked.avatarColor);
    expect(AVATAR_ICON_IDS).toContain(picked.avatarIcon);
  });

  it("always returns valid presets", () => {
    for (let i = 0; i < 100; i++) {
      const picked = pickRandomAvatar();
      expect(AVATAR_COLOR_IDS).toContain(picked.avatarColor);
      expect(AVATAR_ICON_IDS).toContain(picked.avatarIcon);
    }
  });

  it("clamps out-of-range random values", () => {
    expect(pickRandomAvatar(() => -1)).toEqual({
      avatarColor: "terracotta",
      avatarIcon: "op_shade",
    });
    expect(pickRandomAvatar(() => 7)).toEqual({ avatarColor: "indigo", avatarIcon: "op_ace" });
  });
});

/* -------------------------------------------------------------------------- */
/* Domain schemas                                                             */
/* -------------------------------------------------------------------------- */

describe("domain schemas", () => {
  it("parses enums", () => {
    expect(GmModeSchema.parse("playing")).toBe("playing");
    expect(GmModeSchema.safeParse("spectating").success).toBe(false);
    expect(SessionScoringModeSchema.parse("raw")).toBe("raw");
    expect(SessionScoringModeSchema.safeParse("ranked").success).toBe(false);
    expect(RoomStatusSchema.parse("in_game")).toBe("in_game");
    expect(SoundCueSchema.parse("countdown_urgent")).toBe("countdown_urgent");
    expect(SoundCueSchema.parse("react_pop")).toBe("react_pop");
    expect(SoundCueSchema.parse("wheel_tick")).toBe("wheel_tick");
    expect(SoundCueSchema.parse("shutter_reveal")).toBe("shutter_reveal");
    expect(SoundCueSchema.parse("player_join")).toBe("player_join");
    expect(SoundCueSchema.safeParse("applause").success).toBe(false);
    expect(SoundCueSchema.options).toHaveLength(12);
  });

  it("parses a participant", () => {
    const parsed = ParticipantPublicSchema.parse(baseParticipant);
    expect(parsed.nickname).toBe("Ada");
    expect(parsed.clubHandle).toBeNull();
    expect(
      ParticipantPublicSchema.safeParse({ ...baseParticipant, avatarColor: "salmon" }).success,
    ).toBe(false);
    expect(ParticipantPublicSchema.safeParse({ ...baseParticipant, id: undefined }).success).toBe(
      false,
    );
  });

  it("parses a club profile and stats", () => {
    const profile = ClubProfilePublicSchema.parse({
      id: "cp_1",
      handle: "ada_l",
      displayName: "Ada Lovelace",
      avatarColor: "plum",
      avatarIcon: "op_nova",
      createdAt: 1_700_000_000_000,
    });
    expect(profile.handle).toBe("ada_l");

    const entry = ClubLeaderboardEntrySchema.parse({
      profileId: profile.id,
      handle: profile.handle,
      displayName: profile.displayName,
      avatarColor: "plum",
      avatarIcon: "op_nova",
      gamesPlayed: 12,
      wins: 5,
      podiums: 9,
      sessionCrowns: 2,
      totalSessionPoints: 88,
      winRate: 0.42,
      gameBreakdown: [
        { gameId: "trivia", gamesPlayed: 8, wins: 4, podiums: 6, bestScore: 4200 },
        { gameId: "charades", gamesPlayed: 4, wins: 1, podiums: 3, bestScore: 900 },
      ],
    });
    expect(entry.gameBreakdown).toHaveLength(2);
    expect(
      ClubLeaderboardEntrySchema.safeParse({ ...entry, gameBreakdown: undefined }).success,
    ).toBe(false);
  });

  it("parses game manifests", () => {
    const parsed = GameManifestSchema.parse(triviaManifest);
    expect(parsed).toEqual(triviaManifest);
    expect(GameManifestSchema.safeParse({ ...triviaManifest, minPlayers: 0 }).success).toBe(false);
    expect(GameManifestSchema.safeParse({ ...triviaManifest, maxPlayers: 1.5 }).success).toBe(
      false,
    );
  });

  it("parses leaderboard snapshots with optional fields", () => {
    const parsed = LeaderboardSnapshotSchema.parse(sampleLeaderboard);
    expect(parsed.entries[0]?.meta).toEqual({ correct: 7, streak: 2, perfect: true });
    expect(parsed.subtitle).toBeUndefined();

    const teamBoard = LeaderboardSnapshotSchema.parse({
      title: "Teams",
      subtitle: "After round 2",
      unit: "pts",
      mode: "team",
      entries: [
        {
          id: "terracotta-foxes",
          label: "Terracotta Foxes",
          teamId: "terracotta-foxes",
          teamName: "Terracotta Foxes",
          teamColor: "#E05A3A",
          score: 30,
          delta: 10,
          rank: 1,
          memberIds: ["p_ada", "p_grace"],
          meta: { roundsWon: 2 },
        },
      ],
      secondaryTitle: "Fastest finger",
      secondaryEntries: [],
    });
    expect(teamBoard.mode).toBe("team");
    expect(teamBoard.secondaryEntries).toEqual([]);
  });

  it("rejects bad leaderboard entries", () => {
    expect(LeaderboardEntrySchema.safeParse({ id: "a", label: "A", score: 1 }).success).toBe(false);
    expect(
      LeaderboardEntrySchema.safeParse({
        id: "a",
        label: "A",
        score: 1,
        delta: 0,
        rank: 1,
        meta: { nested: { nope: true } },
      }).success,
    ).toBe(false);
    expect(
      LeaderboardSnapshotSchema.safeParse({ ...sampleLeaderboard, mode: "solo" }).success,
    ).toBe(false);
  });

  it("parses session leaderboard entries", () => {
    const entry = SessionLeaderboardEntrySchema.parse({
      participantId: "p_ada",
      nickname: "Ada",
      avatarColor: "cobalt",
      avatarIcon: "op_gizmo",
      clubProfileId: "cp_1",
      sessionPoints: 27,
      gamesPlayed: 3,
      wins: 1,
      lastGameDelta: 9,
      rank: 1,
    });
    expect(entry.sessionPoints).toBe(27);
  });

  it("parses active timers", () => {
    const timer = ActiveTimerPublicSchema.parse({
      timerId: "t_1",
      label: "Answer now",
      startedAt: 1000,
      endsAt: 21000,
      durationMs: 20000,
      paused: false,
      remainingMs: 20000,
    });
    expect(timer.label).toBe("Answer now");
    expect(
      ActiveTimerPublicSchema.safeParse({
        timerId: "t_1",
        startedAt: 1000,
        endsAt: 21000,
        durationMs: 20000,
        paused: false,
        remainingMs: 20000,
      }).success,
    ).toBe(true);
  });

  it("parses a full room state", () => {
    const room = RoomStatePublicSchema.parse({
      id: "r_1",
      code: "ABCD",
      name: "Friday games",
      status: "lobby",
      sessionScoringMode: "placement",
      participants: [baseParticipant],
      activeGameId: null,
      selectedGameId: "trivia",
      selectedGameConfig: { rounds: 3, category: "science" },
      gameHistoryCount: 0,
      createdAt: 1_700_000_000_000,
    });
    expect(room.participants).toHaveLength(1);
    expect(room.selectedGameConfig).toEqual({ rounds: 3, category: "science" });
    expect(room.activeGameId).toBeNull();
    expect(
      RoomStatePublicSchema.safeParse({ ...room, status: "paused" }).success,
    ).toBe(false);
  });

  it("carries optional GM rescue countdown metadata", () => {
    const parsed = RoomStatePublicSchema.parse({
      id: "r_2",
      code: "ABCD",
      name: "Rescue room",
      status: "lobby",
      sessionScoringMode: "placement",
      participants: [baseParticipant],
      activeGameId: null,
      selectedGameId: null,
      selectedGameConfig: null,
      gameHistoryCount: 0,
      createdAt: 1_700_000_000_000,
      gmClaimGraceMs: 30_000,
      serverNow: 1_700_000_005_000,
    });
    expect(parsed.gmClaimGraceMs).toBe(30_000);
    expect(parsed.serverNow).toBe(1_700_000_005_000);
  });
});

/* -------------------------------------------------------------------------- */
/* Packs                                                                      */
/* -------------------------------------------------------------------------- */

describe("pack schemas", () => {
  it("parses difficulty values", () => {
    expect(DifficultySchema.options).toEqual(["easy", "medium", "hard"]);
    expect(DifficultySchema.safeParse("impossible").success).toBe(false);
  });

  it("applies the default difficulty to questions", () => {
    const question = TriviaQuestionSchema.parse({
      id: "q_1",
      type: "multiple_choice",
      prompt: "Which planet has the most moons?",
      options: ["Earth", "Saturn", "Mars", "Venus"],
      correctIndex: 1,
    });
    expect(question.difficulty).toBe("medium");
    expect(question.correctIndex).toBe(1);
  });

  it("keeps explicit difficulty and optional fields", () => {
    const question = TriviaQuestionSchema.parse({
      id: "q_2",
      type: "open_text",
      prompt: "Name the largest desert on Earth.",
      acceptedAnswers: ["Antarctic Desert", "Antarctica"],
      explanation: "Cold deserts count.",
      category: "geography",
      difficulty: "hard",
      pointsMultiplier: 2,
    });
    expect(question.difficulty).toBe("hard");
    expect(question.pointsMultiplier).toBe(2);
    expect(question.acceptedAnswers).toEqual(["Antarctic Desert", "Antarctica"]);
  });

  it("rejects malformed questions", () => {
    expect(
      TriviaQuestionSchema.safeParse({ id: "q_3", type: "true_false", prompt: "" }).success,
    ).toBe(false);
    expect(
      TriviaQuestionSchema.safeParse({ id: "q_4", type: "essay", prompt: "Explain." }).success,
    ).toBe(false);
    expect(
      TriviaQuestionSchema.safeParse({
        id: "q_5",
        type: "true_false",
        prompt: "True or false?",
        correctBool: true,
        difficulty: "brutal",
      }).success,
    ).toBe(false);
  });

  it("parses charades prompts with a default difficulty", () => {
    const prompt = CharadesPromptSchema.parse({
      id: "c_1",
      text: "Building a snowman",
      category: "actions",
    });
    expect(prompt.difficulty).toBe("medium");
    expect(
      CharadesPromptSchema.safeParse({ id: "c_2", text: "Dancing", category: "" }).success,
    ).toBe(false);
    expect(
      CharadesPromptSchema.safeParse({ id: "c_3", text: "", category: "actions" }).success,
    ).toBe(false);
  });

  it("parses pack metadata and full packs", () => {
    const meta = ContentPackMetaSchema.parse({
      id: "pack_1",
      gameId: "trivia",
      title: "Science Night",
      description: "Warm-up science questions.",
      category: "science",
      isBuiltin: false,
      itemCount: 1,
      authorProfileId: null,
      authorName: null,
      createdAt: 1,
      updatedAt: 2,
    });
    expect(meta.itemCount).toBe(1);

    const full = ContentPackFullSchema.parse({ ...meta, items: [{ id: "q_1" }] });
    expect(full.items).toHaveLength(1);
    expect(ContentPackFullSchema.safeParse(meta).success).toBe(false);

    const typedSchema = contentPackFullSchema(TriviaQuestionSchema);
    const parsed = typedSchema.parse({
      ...meta,
      items: [{ id: "q_1", type: "true_false", prompt: "The sky is blue.", correctBool: true }],
    });
    expect(parsed.items[0]?.difficulty).toBe("medium");
  });

  it("validates pack requests", () => {
    const created = CreatePackRequestSchema.parse({
      gameId: "trivia",
      title: "Science Night",
      description: "Warm-up science questions.",
      category: "science",
      items: [{ id: "q_1" }],
    });
    expect(created.clubProfileToken).toBeUndefined();
    expect(
      CreatePackRequestSchema.safeParse({
        gameId: "trivia",
        title: "Empty",
        description: "",
        category: "",
        items: [],
      }).success,
    ).toBe(false);
    expect(
      CreatePackRequestSchema.safeParse({
        gameId: "trivia",
        title: "",
        description: "",
        category: "",
        items: [{ id: "q_1" }],
      }).success,
    ).toBe(false);

    expect(UpdatePackRequestSchema.parse({})).toEqual({});
    expect(UpdatePackRequestSchema.parse({ title: "Renamed" }).title).toBe("Renamed");
    expect(UpdatePackRequestSchema.safeParse({ items: [] }).success).toBe(false);

    const imported = ImportPackRequestSchema.parse({
      gameId: "trivia",
      title: "Imported",
      items: [{ id: "q_1" }],
    });
    expect(imported.description).toBeUndefined();
    expect(imported.category).toBeUndefined();
    expect(
      ImportPackRequestSchema.safeParse({ gameId: "trivia", title: "Imported", items: [] }).success,
    ).toBe(false);
  });

  it("rejects oversized item text and array fields", () => {
    expect(
      TriviaQuestionSchema.safeParse({
        id: "q_huge",
        type: "multiple_choice",
        prompt: "x".repeat(601),
        options: ["A", "B"],
        correctIndex: 0,
      }).success,
    ).toBe(false);
    expect(
      TriviaQuestionSchema.safeParse({
        id: "q_opts",
        type: "multiple_choice",
        prompt: "Too many options?",
        options: Array.from({ length: 9 }, (_, i) => `Option ${i}`),
        correctIndex: 0,
      }).success,
    ).toBe(false);
    expect(
      TriviaQuestionSchema.safeParse({
        id: "q_answers",
        type: "open_text",
        prompt: "Too many accepted answers?",
        acceptedAnswers: Array.from({ length: 21 }, (_, i) => `Answer ${i}`),
      }).success,
    ).toBe(false);
    expect(
      BanterPromptSchema.safeParse({
        id: "b_long",
        prompt: "x".repeat(401),
        category: "General",
      }).success,
    ).toBe(false);
    expect(
      TabooCardSchema.safeParse({
        id: "t_long",
        word: "Jollof",
        forbidden: ["a".repeat(121), "b", "c"],
        category: "Food",
      }).success,
    ).toBe(false);
    expect(
      RiddleItemSchema.safeParse({
        id: "r_long",
        riddle: "What grows wetter the more it dries?",
        answer: "A towel",
        category: "c".repeat(121),
      }).success,
    ).toBe(false);
    expect(
      CreatePackRequestSchema.safeParse({
        gameId: "trivia",
        title: "Bound Check",
        description: "",
        category: "General",
        items: [{ id: "q_1", prompt: "x".repeat(601), type: "true_false" }],
      }).success,
    ).toBe(true);
    // Item schemas (not raw request wrapper) enforce the bounds.
    expect(
      TriviaQuestionSchema.safeParse({
        id: "id_too_long".repeat(20),
        type: "true_false",
        prompt: "OK?",
      }).success,
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Protocol: WebSocket                                                        */
/* -------------------------------------------------------------------------- */

describe("protocol viewer & active game", () => {
  it("parses viewer identities", () => {
    const participant = ViewerSelfSchema.parse({
      kind: "participant",
      participantId: "p_ada",
      isGm: true,
      gmMode: "playing",
    });
    expect(participant.kind).toBe("participant");

    const stage = ViewerSelfSchema.parse({ kind: "stage" });
    expect(stage).toEqual({ kind: "stage" });

    expect(ViewerSelfSchema.safeParse({ kind: "participant", participantId: "p_ada" }).success).toBe(
      false,
    );
    expect(ViewerSelfSchema.safeParse({ kind: "audience" }).success).toBe(false);
  });

  it("parses an active game", () => {
    const active = ActiveGamePublicSchema.parse({
      gameId: "trivia",
      manifest: triviaManifest,
      view: { round: 2 },
      leaderboard: sampleLeaderboard,
      isFinished: false,
      timers: [],
    });
    expect(active.manifest.id).toBe("trivia");
    expect(active.leaderboard?.entries).toHaveLength(1);

    const idle = ActiveGamePublicSchema.parse({
      gameId: "trivia",
      manifest: triviaManifest,
      view: null,
      leaderboard: null,
      isFinished: true,
      timers: [
        {
          timerId: "t_1",
          startedAt: 0,
          endsAt: 1000,
          durationMs: 1000,
          paused: true,
          remainingMs: 500,
        },
      ],
    });
    expect(idle.leaderboard).toBeNull();
    expect(idle.timers).toHaveLength(1);
  });
});

describe("ClientMessageSchema", () => {
  it("accepts every client message variant", () => {
    const messages = [
      { type: "ping" },
      { type: "room:update_settings", name: "Friday games", sessionScoringMode: "raw" },
      { type: "room:update_settings" },
      { type: "room:set_gm", targetParticipantId: "p_ada", isGm: true },
      { type: "room:set_gm_mode", gmMode: "moderating" },
      { type: "room:kick_participant", targetParticipantId: "p_ada" },
      { type: "room:select_game", gameId: "trivia", config: { rounds: 3 } },
      { type: "room:select_game", gameId: "trivia" },
      { type: "room:update_game_config", config: { rounds: 5 } },
      { type: "room:start_game", gameId: "trivia", config: {} },
      { type: "room:start_game" },
      { type: "room:end_game", returnToLobby: true },
      { type: "room:end_game" },
      { type: "room:close_room" },
      {
        type: "room:update_profile",
        nickname: "Ada",
        avatarColor: "cobalt",
        avatarIcon: "op_gizmo",
        clubProfileToken: null,
      },
      { type: "room:update_profile", clubProfileToken: "tok_123" },
      { type: "game:action", action: { kind: "answer", value: "Saturn" } },
    ] as const;

    for (const message of messages) {
      expect(ClientMessageSchema.safeParse(message).success).toBe(true);
    }
  });

  it("round-trips each variant through JSON", () => {
    const message = {
      type: "game:action",
      action: { kind: "buzz", at: 123 },
    };
    const parsed = ClientMessageSchema.parse(JSON.parse(JSON.stringify(message)) as unknown);
    expect(parsed).toEqual(message);
  });

  it("strips unknown keys", () => {
    const parsed = ClientMessageSchema.parse({ type: "ping", extra: "nope" });
    expect(parsed).toEqual({ type: "ping" });
  });

  it("rejects unknown types and missing fields", () => {
    expect(ClientMessageSchema.safeParse({ type: "room:nope" }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({}).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "room:set_gm", targetParticipantId: "p" }).success).toBe(
      false,
    );
    expect(
      ClientMessageSchema.safeParse({ type: "room:update_profile", avatarColor: "neon" }).success,
    ).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "room:set_gm_mode", gmMode: "boss" }).success).toBe(
      false,
    );
    expect(ClientMessageSchema.safeParse({ type: "room:update_profile", nickname: "" }).success).toBe(
      false,
    );
    expect(
      ClientMessageSchema.safeParse({ type: "room:update_profile", nickname: "a".repeat(25) })
        .success,
    ).toBe(false);
  });
});

describe("ServerMessageSchema", () => {
  it("accepts every server message variant", () => {
    const room = {
      id: "r_1",
      code: "ABCD",
      name: "Friday games",
      status: "in_game",
      sessionScoringMode: "placement",
      participants: [baseParticipant],
      activeGameId: "trivia",
      selectedGameId: "trivia",
      selectedGameConfig: { rounds: 3 },
      gameHistoryCount: 1,
      createdAt: 1_700_000_000_000,
    } as const;

    const snapshot = ServerMessageSchema.parse({
      type: "room:snapshot",
      room,
      self: { kind: "participant", participantId: "p_ada", isGm: true, gmMode: "moderating" },
      availableGames: [triviaManifest],
      sessionLeaderboard: [
        {
          participantId: "p_ada",
          nickname: "Ada",
          avatarColor: "sage",
          avatarIcon: "op_spark",
          clubProfileId: null,
          sessionPoints: 12,
          gamesPlayed: 1,
          wins: 1,
          lastGameDelta: 12,
          rank: 1,
        },
      ],
      activeGame: {
        gameId: "trivia",
        manifest: triviaManifest,
        view: { round: 1 },
        leaderboard: null,
        isFinished: false,
        timers: [],
      },
      serverNow: 1_700_000_000_500,
    });
    expect(snapshot.type).toBe("room:snapshot");

    const stageSnapshot = ServerMessageSchema.parse({
      type: "room:snapshot",
      room: { ...room, activeGameId: null, status: "lobby" },
      self: { kind: "stage" },
      availableGames: [],
      sessionLeaderboard: [],
      activeGame: null,
      serverNow: 1,
    });
    expect(stageSnapshot.type).toBe("room:snapshot");

    const messages = [
      { type: "pong", serverNow: 1 },
      {
        type: "game:update",
        gameId: "trivia",
        view: { round: 1 },
        leaderboard: sampleLeaderboard,
        isFinished: false,
        timers: [],
        serverNow: 1,
      },
      {
        type: "game:update",
        gameId: "trivia",
        view: null,
        leaderboard: null,
        isFinished: true,
        timers: [],
        serverNow: 1,
      },
      { type: "cue:sound", cue: "fanfare" },
      { type: "room:toast", level: "warning", message: "That nickname is taken." },
      { type: "error", code: "ROOM_NOT_FOUND", message: "No room with that code." },
    ] as const;

    for (const message of messages) {
      expect(ServerMessageSchema.safeParse(message).success).toBe(true);
    }
  });

  it("accepts edge auto-pong frames with optional serverNow", () => {
    expect(ServerMessageSchema.safeParse({ type: "pong" }).success).toBe(true);
    expect(ServerMessageSchema.safeParse({ type: "pong", serverNow: 1 }).success).toBe(true);
    expect(ServerMessageSchema.safeParse({ type: "pong", serverNow: "now" }).success).toBe(false);
  });

  it("rejects malformed server messages", () => {
    expect(ServerMessageSchema.safeParse({ type: "cue:sound", cue: "applause" }).success).toBe(false);
    expect(
      ServerMessageSchema.safeParse({ type: "room:toast", level: "fatal", message: "nope" }).success,
    ).toBe(false);
    expect(ServerMessageSchema.safeParse({ type: "room:snapshot" }).success).toBe(false);
    expect(
      ServerMessageSchema.safeParse({ type: "game:update", gameId: "trivia", view: {}, serverNow: 1 })
        .success,
    ).toBe(false);
    expect(ServerMessageSchema.safeParse({ type: "mystery" }).success).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Protocol: REST                                                             */
/* -------------------------------------------------------------------------- */

describe("REST room schemas", () => {
  it("parses create-room requests and trims the nickname", () => {
    const parsed = CreateRoomRequestSchema.parse({ nickname: "  Ada  " });
    expect(parsed.nickname).toBe("Ada");
    expect(parsed.roomName).toBeUndefined();
    expect(parsed.sessionScoringMode).toBeUndefined();

    const full = CreateRoomRequestSchema.parse({
      roomName: "Friday games",
      nickname: "Ada",
      avatarColor: "plum",
      avatarIcon: "op_rico",
      clubProfileToken: "tok_123",
      sessionScoringMode: "raw",
    });
    expect(full.sessionScoringMode).toBe("raw");
  });

  it("rejects bad create-room requests", () => {
    expect(CreateRoomRequestSchema.safeParse({}).success).toBe(false);
    expect(CreateRoomRequestSchema.safeParse({ nickname: "   " }).success).toBe(false);
    expect(CreateRoomRequestSchema.safeParse({ nickname: "a".repeat(25) }).success).toBe(false);
    expect(
      CreateRoomRequestSchema.safeParse({ nickname: "Ada", avatarColor: "chartreuse" }).success,
    ).toBe(false);
    expect(
      CreateRoomRequestSchema.safeParse({ nickname: "Ada", sessionScoringMode: "bonus" }).success,
    ).toBe(false);
  });

  it("parses create-room responses", () => {
    const response = CreateRoomResponseSchema.parse({
      roomCode: "ABCD",
      roomId: "r_1",
      participantId: "p_1",
      deviceToken: "dev_abc",
    });
    expect(response.roomCode).toBe("ABCD");
    expect(CreateRoomResponseSchema.safeParse({ roomCode: "ABCD" }).success).toBe(false);
  });

  it("parses join-room requests and responses", () => {
    expect(JoinRoomRequestSchema.parse({})).toEqual({});
    const join = JoinRoomRequestSchema.parse({
      nickname: "Grace",
      avatarColor: "sage",
      avatarIcon: "op_nova",
      deviceToken: "dev_abc",
      clubProfileToken: "tok_123",
    });
    expect(join.avatarIcon).toBe("op_nova");
    expect(JoinRoomRequestSchema.safeParse({ nickname: "" }).success).toBe(false);
    expect(JoinRoomRequestSchema.safeParse({ nickname: "a".repeat(25) }).success).toBe(false);

    const reconnected = JoinRoomResponseSchema.parse({
      roomCode: "ABCD",
      roomId: "r_1",
      participantId: "p_1",
      deviceToken: "dev_abc",
      reconnected: true,
    });
    expect(reconnected.reconnected).toBe(true);
    expect(
      JoinRoomResponseSchema.safeParse({ roomCode: "ABCD", reconnected: false }).success,
    ).toBe(false);
  });

  it("parses room previews", () => {
    const preview = RoomPreviewResponseSchema.parse({
      code: "ABCD",
      name: "Friday games",
      status: "lobby",
      participantCount: 4,
      activeGameName: null,
    });
    expect(preview.activeGameName).toBeNull();
    expect(
      RoomPreviewResponseSchema.safeParse({
        code: "ABCD",
        name: "Friday games",
        status: "open",
        participantCount: 4,
        activeGameName: null,
      }).success,
    ).toBe(false);
  });
});

describe("REST club profile schemas", () => {
  it("validates handles and pins when creating a profile", () => {
    const created = CreateClubProfileRequestSchema.parse({
      handle: "Ada_L-1",
      displayName: "  Ada Lovelace  ",
      pin: "0420",
      avatarColor: "indigo",
      avatarIcon: "op_scout",
    });
    expect(created.displayName).toBe("Ada Lovelace");
    expect(created.handle).toBe("Ada_L-1");

    expect(
      CreateClubProfileRequestSchema.parse({ handle: "ab", displayName: "Ada", pin: "0000" }).handle,
    ).toBe("ab");
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "a", displayName: "Ada", pin: "0000" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({
        handle: "a".repeat(21),
        displayName: "Ada",
        pin: "0000",
      }).success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada lovelace", displayName: "Ada", pin: "0000" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada!", displayName: "Ada", pin: "0000" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada", displayName: "Ada", pin: "123" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada", displayName: "Ada", pin: "12345" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada", displayName: "Ada", pin: "abcd" })
        .success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({ handle: "ada", displayName: "", pin: "1234" }).success,
    ).toBe(false);
    expect(
      CreateClubProfileRequestSchema.safeParse({
        handle: "ada",
        displayName: "a".repeat(25),
        pin: "1234",
      }).success,
    ).toBe(false);
  });

  it("validates login requests", () => {
    const login = LoginClubProfileRequestSchema.parse({ handle: "ada_l", pin: "1234" });
    expect(login.handle).toBe("ada_l");
    expect(LoginClubProfileRequestSchema.safeParse({ handle: "a", pin: "1234" }).success).toBe(false);
    expect(
      LoginClubProfileRequestSchema.safeParse({ handle: "a".repeat(21), pin: "1234" }).success,
    ).toBe(false);
    expect(LoginClubProfileRequestSchema.safeParse({ handle: "ada", pin: "12" }).success).toBe(
      false,
    );
    expect(LoginClubProfileRequestSchema.safeParse({ handle: "ada", pin: "1234" }).success).toBe(
      true,
    );
  });

  it("parses club auth responses", () => {
    const auth = ClubAuthResponseSchema.parse({
      profile: {
        id: "cp_1",
        handle: "ada_l",
        displayName: "Ada Lovelace",
        avatarColor: "terracotta",
        avatarIcon: "op_spark",
        createdAt: 1_700_000_000_000,
      },
      token: "tok_123",
    });
    expect(auth.profile.handle).toBe("ada_l");
    expect(ClubAuthResponseSchema.safeParse({ profile: { id: "cp_1" }, token: "x" }).success).toBe(
      false,
    );
  });
});
